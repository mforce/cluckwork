using System.Text;
using System.Text.RegularExpressions;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Infrastructure.Persistence;
using Cluckwork.Infrastructure.Persistence.Interceptors;
using Cluckwork.Infrastructure.Providers;
using Cluckwork.Infrastructure.Providers.Postgres;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Api.IntegrationTests;

// #417 — live-database completeness guard for the generated schema
// documentation under docs/schema/ (produced by tools/schema-docs/generate.sh
// via tbls against an ephemeral migrated Postgres). The non-database image-pin
// and portability sweeps live in Cluckwork.Application.Tests
// (ContainerImagePinTests, SchemaDocsPortabilityTests) so they run on every PR.
public sealed class SchemaDocsTests
{
    private static readonly string RepoRoot = FindRepoRoot();
    private static readonly string DocsDir = Path.Combine(RepoRoot, "docs", "schema");

    private static string FindRepoRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "Cluckwork.slnx")))
            dir = dir.Parent;
        return dir?.FullName
            ?? throw new InvalidOperationException("Cluckwork.slnx not found above the test bin directory.");
    }

    private static AppDbContext BuildContext(string connectionString)
    {
        var options = new DbContextOptionsBuilder<AppDbContext>();
        new PostgresDbContextConfigurator().Configure(options, connectionString, new DatabaseResilienceOptions());
        options.AddInterceptors(new TenantStampInterceptor(new TenantContext()));
        return new AppDbContext(options.Options, new TenantContext(), new FlockScope());
    }

    // Completeness, measured against the real migrated database rather than a
    // hand-kept list: every table, every index (by name AND full definition —
    // expression indexes and partial predicates ride along in
    // pg_get_indexdef's text), and every check constraint present in a virgin
    // migrated schema must appear in the committed docs.
    [Fact]
    public async Task CommittedSchemaDocs_CoverEveryTableIndexAndCheckConstraint()
    {
        Assert.True(Directory.Exists(DocsDir),
            "docs/schema/ does not exist — run tools/schema-docs/generate.sh");

        await using var postgres = new SharedPostgresDatabase();
        await postgres.StartAsync();
        await using var db = BuildContext(postgres.GetConnectionString());
        await db.Database.MigrateAsync();

        var conn = db.Database.GetDbConnection();
        await conn.OpenAsync();

        var missing = new StringBuilder();
        // All checks are scoped to the object's OWNING page, and name+def are
        // required on ONE line (a markdown table row). Whole-docs containment
        // was refutable two ways: a name surviving in the page's Indexes
        // section while its Constraints row is gone, and a generic definition
        // ("PRIMARY KEY (\"Id\")") borrowed from any other table's page.
        var pageLines = new Dictionary<string, string[]>();
        string[] LinesOf(string table)
        {
            var page = Path.Combine(DocsDir, $"public.{table}.md");
            if (!pageLines.TryGetValue(page, out var lines))
                pageLines[page] = lines = File.Exists(page) ? File.ReadAllLines(page) : [];
            return lines;
        }
        // BIDIRECTIONAL per-section comparison (like the column check): the
        // complete row set of the page's section must equal the catalog's
        // set for that table — a live object without its row fails, and so
        // does a phantom or duplicate row PostgreSQL doesn't have, which a
        // per-object existence check could never reject. Rows are matched in
        // the kind's OWN section (a misclassified row is a failure), and the
        // definition must be an exact cell of the name's row.
        void RequireSection(string table, string heading, List<(string Table, string Name, string Def)> catalogRows)
        {
            var lines = LinesOf(table);
            if (lines.Length == 0) return; // missing page already reported
            var inSection = false;
            var docRows = new List<string[]>();
            foreach (var line in lines)
            {
                if (line.StartsWith("## ", StringComparison.Ordinal))
                    inSection = line.TrimEnd().Equals(heading, StringComparison.Ordinal);
                else if (inSection && line.StartsWith("| ", StringComparison.Ordinal))
                    docRows.Add(line.Split('|').Select(c => c.Trim()).ToArray());
            }
            var docNames = docRows.Skip(2).Select(cells => cells[1]).ToList(); // header + separator skipped
            var docSorted = docNames.OrderBy(n => n, StringComparer.Ordinal).ToList();
            var catalogSorted = catalogRows.Select(r => r.Name).OrderBy(n => n, StringComparer.Ordinal).ToList();
            if (!docSorted.SequenceEqual(catalogSorted, StringComparer.Ordinal))
            {
                missing.AppendLine(
                    $"{heading} row set mismatch in public.{table}.md:\n" +
                    $"  docs:    [{string.Join(", ", docSorted)}]\n" +
                    $"  catalog: [{string.Join(", ", catalogSorted)}]");
                return; // per-row checks would just repeat the mismatch
            }
            foreach (var (_, name, def) in catalogRows)
            {
                // The definition must sit in its DESIGNATED column — the
                // last cell of the row in both section shapes — not merely
                // anywhere in the row (a Type/Definition cell swap would
                // otherwise pass).
                var ok = docRows.Skip(2).Any(cells =>
                    cells.Length > 2 && cells[1] == name && cells[^2] == def);
                if (!ok)
                    missing.AppendLine($"row definition mismatch in the {heading} section of public.{table}.md: {name} — {def}");
            }
        }

        var tables = await QueryStringsAsync(conn,
            "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename");

        // Column-level completeness, scoped to the page's "## Columns"
        // section: every page also contains header rows like "| Name | Type |",
        // so a page-wide cell search would accept an omitted column that
        // happens to be named like a header (Customers.Name). Only the data
        // rows of the Columns table count — and the row's METADATA cells are
        // held to the catalog exactly: type, default, and nullability. The
        // type comparison uses format_type with tbls's single observed
        // normalization (character varying → varchar; every other type cell
        // across all 38 tables is format_type verbatim) — a future type this
        // mapping doesn't cover fails loudly and gets added consciously,
        // which beats both silently trusting the cell and mirroring tbls's
        // whole normalizer.
        var columnsByTable = (await QueryColumnsAsync(conn)).GroupBy(c => c.Table).ToList();
        foreach (var tableColumns in columnsByTable)
        {
            var lines = LinesOf(tableColumns.Key);
            if (lines.Length == 0) continue; // missing page already reported
            var inColumns = false;
            var dataRows = new List<string[]>();
            foreach (var line in lines)
            {
                if (line.StartsWith("## ", StringComparison.Ordinal))
                    inColumns = line.StartsWith("## Columns", StringComparison.Ordinal);
                else if (inColumns && line.StartsWith("| ", StringComparison.Ordinal))
                    dataRows.Add(line.Split('|').Select(c => c.Trim()).ToArray());
            }
            // First two pipe rows are the header and its separator; cell 0 is
            // the empty prefix before the leading pipe.
            var docRows = dataRows.Skip(2).Where(cells => cells.Length > 4).ToList();

            // ORDERED sequence comparison, not per-column lookup: physical
            // column order is part of the documented contract (format.sort:
            // false — the catalog shows the real database), so an
            // alphabetized rendering must fail even though every column is
            // still present. SequenceEqual also rejects phantom rows for
            // columns the catalog doesn't have.
            var docOrder = docRows.Select(cells => cells[1]).ToList();
            var catalogOrder = tableColumns.Select(c => c.Column).ToList();
            if (!docOrder.SequenceEqual(catalogOrder, StringComparer.Ordinal))
            {
                missing.AppendLine(
                    $"column sequence mismatch in public.{tableColumns.Key}.md:\n" +
                    $"  docs:    [{string.Join(", ", docOrder)}]\n" +
                    $"  catalog: [{string.Join(", ", catalogOrder)}]");
                continue; // per-cell checks would just repeat the mismatch
            }

            foreach (var (col, row) in tableColumns.Zip(docRows))
            {
                var expectedType = col.Type.Replace("character varying", "varchar");
                if (row[2] != expectedType)
                    missing.AppendLine($"column type mismatch in public.{col.Table}.md: {col.Column} — docs \"{row[2]}\", catalog \"{expectedType}\"");
                if (row[3] != col.Default)
                    missing.AppendLine($"column default mismatch in public.{col.Table}.md: {col.Column} — docs \"{row[3]}\", catalog \"{col.Default}\"");
                if (row[4] != col.Nullable)
                    missing.AppendLine($"column nullability mismatch in public.{col.Table}.md: {col.Column} — docs \"{row[4]}\", catalog \"{col.Nullable}\"");
            }
        }

        var indexesByTable = (await QueryTriplesAsync(conn,
            """
            SELECT tablename, indexname, indexdef FROM pg_indexes
            WHERE schemaname = 'public'
            ORDER BY indexname
            """)).GroupBy(r => r.Table).ToDictionary(g => g.Key, g => g.ToList());

        // EVERY table-backed constraint row, no contype allow-list: a
        // hand-kept type list is the exact shape #407 warns about — an
        // exclusion constraint (or any future kind) added by a migration
        // must fail this test if tbls stops documenting it, not slide
        // through a filter written before it existed. The pg_class join
        // already restricts the sweep to constraints owned by public tables.
        var constraintsByTable = (await QueryTriplesAsync(conn,
            """
            SELECT rel.relname, con.conname, pg_get_constraintdef(con.oid)
            FROM pg_constraint con
            JOIN pg_class rel ON rel.oid = con.conrelid
            JOIN pg_namespace ns ON ns.oid = rel.relnamespace
            WHERE ns.nspname = 'public'
            ORDER BY con.conname
            """)).GroupBy(r => r.Table).ToDictionary(g => g.Key, g => g.ToList());

        // The UNION of catalog owners, not just pg_tables: an indexed
        // materialized view contributes to pg_indexes but not pg_tables, so
        // iterating tables alone would skip its section entirely. (No such
        // relation exists in this schema today — this is the same
        // future-proof shape as the partitioned-table relkind widening.)
        // Page EXISTENCE is checked over the same union — a union-only owner
        // (an indexed materialized view) whose page is entirely omitted must
        // be reported here, since RequireSection's empty-page early return
        // relies on this loop having said so.
        var ownerUnion = tables
            .Union(indexesByTable.Keys, StringComparer.Ordinal)
            .Union(constraintsByTable.Keys, StringComparer.Ordinal)
            // Column owners too: an unindexed, unconstrained relation (a
            // bare materialized view) appears ONLY in the column query, and
            // its omitted page must still be reported here — the column
            // loop's empty-page continue relies on it.
            .Union(columnsByTable.Select(g => g.Key), StringComparer.Ordinal)
            .OrderBy(t => t, StringComparer.Ordinal)
            .ToList();
        foreach (var table in ownerUnion)
        {
            if (!File.Exists(Path.Combine(DocsDir, $"public.{table}.md")))
            {
                missing.AppendLine($"relation without a doc page: {table}");
                continue;
            }
            RequireSection(table, "## Indexes", indexesByTable.GetValueOrDefault(table) ?? []);
            RequireSection(table, "## Constraints", constraintsByTable.GetValueOrDefault(table) ?? []);
        }

        // BIDIRECTIONAL at the page level too: a committed public.<x>.md for
        // a relation the live catalog doesn't have documents a phantom —
        // and --check reproduces it, so only this comparison can see it.
        foreach (var page in Directory.EnumerateFiles(DocsDir, "public.*.md")
            .Select(f => Path.GetFileName(f)!)
            .Select(f => f["public.".Length..^".md".Length])
            .Where(rel => !ownerUnion.Contains(rel, StringComparer.Ordinal))
            .OrderBy(r => r, StringComparer.Ordinal))
        {
            missing.AppendLine($"doc page without a catalog relation: {page}");
        }

        // The README's flagship ERD is held to the catalog too: every
        // relation must appear as an entity block and every FK as an edge
        // (mermaid renders the pg_get_constraintdef text with #quot;
        // entity-escaped quotes) — per-relation pages surviving while the
        // diagram silently drops entities/edges is a drift --check
        // reproduces faithfully.
        // BIDIRECTIONAL multiset comparison for the ERD, like every other
        // level: missing, phantom, AND duplicate entities/edges all fail.
        // Edges are (source entity, label) pairs — identical FK defs exist
        // on sibling tables (AspNetRoleClaims and AspNetUserRoles both
        // reference AspNetRoles via RoleId), so the label alone cannot
        // identify an edge; that surviving mutant forced the pairing.
        var readme = File.ReadAllText(Path.Combine(DocsDir, "README.md"));
        var readmeLines = readme.Split('\n');
        var erdEntities = readmeLines
            .Select(l => Regex.Match(l.TrimEnd(), @"^""public\.([^""]+)""[ \t]*\{$"))
            .Where(m => m.Success).Select(m => m.Groups[1].Value)
            .OrderBy(x => x, StringComparer.Ordinal).ToList();
        if (!erdEntities.SequenceEqual(ownerUnion, StringComparer.Ordinal))
        {
            missing.AppendLine(
                "README ERD entity set does not match the catalog:\n" +
                $"  erd:     [{string.Join(", ", erdEntities)}]\n" +
                $"  catalog: [{string.Join(", ", ownerUnion)}]");
        }
        // The tuple carries source, TARGET, and label: a redirected edge —
        // right label, wrong drawn target — must not pass, so the target
        // parsed from the diagram is compared against the table the
        // definition actually REFERENCES.
        var erdEdges = readmeLines
            .Select(l => Regex.Match(l.TrimEnd(), @"^""public\.([^""]+)""[ \t]+\S+[ \t]+""public\.([^""]+)""[ \t]*:[ \t]*""(.+)""$"))
            .Where(m => m.Success)
            .Select(m => $"{m.Groups[1].Value} :: {m.Groups[2].Value} :: {m.Groups[3].Value}")
            .OrderBy(x => x, StringComparer.Ordinal).ToList();
        var expectedEdges = constraintsByTable
            .SelectMany(kv => kv.Value
                .Where(r => r.Def.StartsWith("FOREIGN KEY", StringComparison.Ordinal))
                .Select(r =>
                {
                    var target = Regex.Match(r.Def, @"REFERENCES ""([^""]+)""").Groups[1].Value;
                    return $"{kv.Key} :: {target} :: {r.Def.Replace("\"", "#quot;")}";
                }))
            .OrderBy(x => x, StringComparer.Ordinal).ToList();
        if (!erdEdges.SequenceEqual(expectedEdges, StringComparer.Ordinal))
        {
            missing.AppendLine(
                "README ERD FK edge multiset does not match the catalog:\n" +
                $"  erd-only:     [{string.Join(" | ", erdEdges.Except(expectedEdges))}]\n" +
                $"  catalog-only: [{string.Join(" | ", expectedEdges.Except(erdEdges))}]\n" +
                $"  (counts: erd {erdEdges.Count}, catalog {expectedEdges.Count})");
        }

        Assert.True(missing.Length == 0,
            "Migrated schema contains objects the committed docs do not:\n" + missing +
            "\nRegenerate with tools/schema-docs/generate.sh");
    }

    private static async Task<List<string>> QueryStringsAsync(
        System.Data.Common.DbConnection conn, string sql)
    {
        var results = new List<string>();
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        await using var reader = await cmd.ExecuteReaderAsync();
        while (await reader.ReadAsync()) results.Add(reader.GetString(0));
        return results;
    }

    private static async Task<List<(string Table, string Column, string Type, string Default, string Nullable)>>
        QueryColumnsAsync(System.Data.Common.DbConnection conn)
    {
        var results = new List<(string, string, string, string, string)>();
        await using var cmd = conn.CreateCommand();
        // Defaults and nullability are rendered by tbls verbatim
        // (pg_get_expr text; "true"/"false"); types via format_type.
        cmd.CommandText =
            """
            SELECT c.relname, a.attname, format_type(a.atttypid, a.atttypmod),
                   COALESCE(pg_get_expr(d.adbin, d.adrelid), ''),
                   CASE WHEN a.attnotnull THEN 'false' ELSE 'true' END
            FROM pg_attribute a
            JOIN pg_class c ON c.oid = a.attrelid
            JOIN pg_namespace n ON n.oid = c.relnamespace
            LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
            WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'm', 'v', 'f')
              AND a.attnum > 0 AND NOT a.attisdropped
            ORDER BY c.relname, a.attnum
            """;
        await using var reader = await cmd.ExecuteReaderAsync();
        while (await reader.ReadAsync())
            results.Add((reader.GetString(0), reader.GetString(1), reader.GetString(2),
                reader.GetString(3), reader.GetString(4)));
        return results;
    }

    private static async Task<List<(string Table, string Name, string Def)>> QueryTriplesAsync(
        System.Data.Common.DbConnection conn, string sql)
    {
        var results = new List<(string, string, string)>();
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        await using var reader = await cmd.ExecuteReaderAsync();
        while (await reader.ReadAsync())
            results.Add((reader.GetString(0), reader.GetString(1), reader.GetString(2)));
        return results;
    }
}
