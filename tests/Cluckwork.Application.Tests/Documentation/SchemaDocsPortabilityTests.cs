using System.Text;
using System.Text.RegularExpressions;

namespace Cluckwork.Application.Tests.Documentation;

// #417 / #1654 — non-database portability guard for docs/schema/, moved from
// SchemaDocsTests into Application.Tests so it runs on every PR without
// needing a Postgres container.
public sealed class SchemaDocsPortabilityTests
{
    // 46 files on 2026-12-30; floor prevents a silent empty-dir pass.
    private const int ScannedFileFloor = 30;

    private static readonly string RepoRoot = TenancyDocsFreshnessTests.RepoRoot();
    private static readonly string DocsDir = Path.Combine(RepoRoot, "docs", "schema");

    // The committed docs must be machine-independent: any absolute path,
    // timestamp, or credential-bearing DSN in them means the generator leaked
    // its environment, and the CI regen-diff would fail as an unexplainable
    // byte mismatch instead of this named assertion (#407: prove portability,
    // not repetition).
    [Fact]
    public void CommittedSchemaDocs_CarryNoEnvironmentSpecificContent()
    {
        Assert.True(Directory.Exists(DocsDir),
            "docs/schema/ does not exist — run tools/schema-docs/generate.sh");

        // The path rule is deliberately BROAD (any /-leading token, not a
        // list of known prefixes): the generator's own /work container mount
        // is identical on every machine, so a leak of it would survive the
        // CI byte-diff — this guard is the only thing that can catch that
        // class. Verified against the real tbls output: legitimate content
        // contains no /-leading tokens at all.
        var leaks = new (string Name, Regex Pattern)[]
        {
            // The preceder class includes ':' so URI-wrapped paths
            // (source:/work/...) are caught; https:// URLs stay clean
            // because their second slash breaks the segment charset.
            ("absolute unix path", new Regex(@"(?m)(?:^|[\s(""'`=:])/[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]*)*")),
            // file:// URIs always wrap a local path — a leak regardless of
            // how many slashes follow the scheme.
            ("file URI", new Regex(@"(?i)file://")),
            ("absolute windows path", new Regex(@"(?i)[a-z]:\\")),
            ("timestamp", new Regex(@"\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}")),
            ("connection URI (would carry the ephemeral password)", new Regex(@"postgres(?:ql)?://")),
            // Same portability class MigrationSecurityReviewTests fences on
            // the migration digest: an assembly file name is stable across
            // machines, so the byte-diff can't catch it either.
            ("assembly artifact", new Regex(@"[\w.-]+\.(?:dll|pdb)\b", RegexOptions.IgnoreCase)),
        };

        var files = Directory.EnumerateFiles(DocsDir, "*", SearchOption.AllDirectories).ToList();
        Assert.True(files.Count >= ScannedFileFloor,
            $"Scanned {files.Count} files under docs/schema/, below the floor of {ScannedFileFloor}.");

        var failures = new StringBuilder();
        foreach (var file in files)
        {
            var text = File.ReadAllText(file);
            foreach (var (name, pattern) in leaks)
            {
                var m = pattern.Match(text);
                if (m.Success)
                    failures.AppendLine(
                        $"{Path.GetRelativePath(RepoRoot, file)}: {name}: \"{m.Value}\"");
            }
        }

        Assert.True(failures.Length == 0, "Environment leaked into generated docs:\n" + failures);
    }
}
