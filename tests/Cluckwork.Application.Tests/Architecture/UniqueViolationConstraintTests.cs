using System.Text.RegularExpressions;
using Cluckwork.Application.Tests.TenantBypass;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Operations;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Application.Tests.Architecture;

// A constraint name is a string, so renaming an index would leave a UniqueViolation.IsOn call and its test green
// while the catch quietly stopped matching. Every call in src/ (CW1005 makes each name a constant) must name a unique
// constraint of the database: a unique index or a key of the real EF model, or a CREATE UNIQUE INDEX that exists only
// in raw migration SQL, read from docs/schema, which SchemaDocsTests keeps equal to a migrated database. Calls are
// found by symbol and the name is bound to the constraint parameter. Not followed: a method group passed as a
// delegate, and whether the named constraint is on the table the caller writes.
public sealed partial class UniqueViolationConstraintTests
{
    private const string Helper = "Cluckwork.Infrastructure.Persistence.UniqueViolation.IsOn(Microsoft.EntityFrameworkCore.DbUpdateException, string)";

    // IsSlugConflict, IsUserEmailConflict (two names), the passkey duplicate catch and IsClientIdConflict on 2026-11-29.
    private const int CallFloor = 5;

    // 79 CREATE UNIQUE INDEX rows in docs/schema on 2026-11-29.
    private const int SchemaUniqueIndexFloor = 60;

    // A row of a "## Indexes" section, with the name as the docs write it: Postgres truncates a long one and ends it
    // with "~".
    [GeneratedRegex(@"^\| (?<name>[^|]+?) \| CREATE UNIQUE INDEX ")]
    private static partial Regex SchemaUniqueIndex();

    private static readonly Lazy<(HashSet<string> Model, HashSet<string> Schema)> Constraints = new(() =>
    {
        var model = CompatibilityExceptionScanner.RealModel.Value.GetEntityTypes()
            .SelectMany(e => e.GetIndexes().Where(i => i.IsUnique).Select(i => i.GetDatabaseName())
                .Concat(e.GetKeys().Select(k => k.GetName())))
            .OfType<string>()
            .ToHashSet(StringComparer.Ordinal);
        var docs = Path.Combine(GuardScanner.FindRepoRoot(AppContext.BaseDirectory) ?? throw new InvalidOperationException("repo root not found"),
            "docs", "schema");
        var schema = Directory.EnumerateFiles(docs, "*.md").SelectMany(file => SchemaUniqueIndexes(File.ReadLines(file)))
            .ToHashSet(StringComparer.Ordinal);
        Assert.True(schema.Count >= SchemaUniqueIndexFloor, $"Read {schema.Count} unique indexes from docs/schema, below the floor of {SchemaUniqueIndexFloor}.");
        return (model, schema);
    });

    [Fact]
    public void EveryConstraintNamedToTheHelper_IsAUniqueConstraintOfTheDatabase()
    {
        var (model, schema) = Constraints.Value;
        var (infrastructure, dependents) = CompatibilityExceptionScanner.VerifiedRealTreeInfrastructureAndDependents();
        var calls = dependents.Prepend(infrastructure)
            .SelectMany(c => c.SyntaxTrees.Where(t => t.FilePath.Length > 0).SelectMany(t => Calls(c, t))).ToList();

        Assert.True(calls.Count >= CallFloor, $"Found {calls.Count} calls to {Helper}, below the floor of {CallFloor}.");
        var unknown = calls.Where(c => c.Constraint is null || !model.Contains(c.Constraint) && !schema.Contains(c.Constraint))
            .Select(c => $"{c.Location}: \"{c.Constraint}\" is neither a unique index or key of the EF model nor a CREATE UNIQUE INDEX " +
                "in docs/schema. Name the constraint the save can violate; for a new raw-SQL unique index, regenerate docs/schema.")
            .ToList();
        Assert.True(unknown.Count == 0, "UniqueViolation.IsOn names a constraint the database does not have:\n  " + string.Join("\n  ", unknown));
    }

    // A raw-SQL unique index is accepted through docs/schema; a plain index, known to the model, is not.
    [Fact]
    public void TheAcceptedNames_HoldRawSqlUniqueIndexes_AndNotAPlainIndex()
    {
        var (model, schema) = Constraints.Value;
        const string plain = "IX_OpenIddictAuthorizations_ApplicationId_Status_Subject_Type";

        Assert.Contains(CompatibilityExceptionScanner.RealModel.Value.GetEntityTypes().SelectMany(e => e.GetIndexes()),
            i => i.GetDatabaseName() == plain && !i.IsUnique);
        Assert.DoesNotContain(plain, model);
        Assert.DoesNotContain(plain, schema);
        Assert.Contains("IX_Products_AccountId_LowerName", schema);
        Assert.Contains("IX_idempotency_records_AccountId_EndpointHash_IdempotencyKeyHa~", schema);
        Assert.DoesNotContain("IX_Products_AccountId_LowerName", model);
        Assert.Contains("IX_Accounts_Slug", model);
    }

    [Fact]
    public void SchemaUniqueIndexes_ReadsOnlyTheIndexesSection_AndNamesAsWritten() =>
        Assert.Equal(["IX_Long~"], SchemaUniqueIndexes(
        [
            "## Constraints",
            "| IX_InConstraints | CREATE UNIQUE INDEX \"IX_InConstraints\" ON public.t USING btree (a) |",
            "## Indexes",
            "| IX_Long~ | CREATE UNIQUE INDEX \"IX_Long~\" ON public.t USING btree (b) |",
            "| IX_Plain | CREATE INDEX \"IX_Plain\" ON public.t USING btree (c) |",
            "## Triggers",
            "| IX_InTriggers | CREATE UNIQUE INDEX \"IX_InTriggers\" ON public.t USING btree (d) |",
        ]));

    // The unique index names of one docs/schema file's "## Indexes" section.
    private static IEnumerable<string> SchemaUniqueIndexes(IEnumerable<string> lines)
    {
        var inIndexes = false;
        foreach (var line in lines)
        {
            if (line.StartsWith("## ", StringComparison.Ordinal))
                inIndexes = line == "## Indexes";
            else if (inIndexes && SchemaUniqueIndex().Match(line) is { Success: true } match)
                yield return match.Groups["name"].Value;
        }
    }

    [Fact]
    public void Calls_BindTheConstraintParameter_ThroughEveryCallForm()
    {
        var infrastructure = CompatibilityExceptionScanner.VerifiedRealTreeInfrastructureAndDependents().Infrastructure;
        var tree = CSharpSyntaxTree.ParseText("""
            using Cluckwork.Infrastructure.Persistence;
            using Microsoft.EntityFrameworkCore;
            using static Cluckwork.Infrastructure.Persistence.UniqueViolation;
            using U = Cluckwork.Infrastructure.Persistence.UniqueViolation;

            namespace Cluckwork.Infrastructure.Fixture;

            internal static class Probe
            {
                internal static bool A(DbUpdateException e) => UniqueViolation.IsOn(e, "A");
                internal static bool B(DbUpdateException e) => UniqueViolation.IsOn(constraint: "B", exception: e);
                internal static bool C(DbUpdateException e) => IsOn(e, "C");
                internal static bool D(DbUpdateException e) => U.IsOn(e, "D");
            }

            internal static class Unrelated
            {
                internal static bool IsOn(int code) => code > 0;
                internal static bool E() => IsOn(1);
            }
            """, (CSharpParseOptions)infrastructure.SyntaxTrees.First().Options, "/fixture/Probe.cs");

        Assert.Equal(["A", "B", "C", "D"], Calls(infrastructure.AddSyntaxTrees(tree), tree).Select(c => c.Constraint));
    }

    private static IEnumerable<(string? Constraint, string Location)> Calls(Compilation compilation, SyntaxTree tree)
    {
        var invocations = tree.GetRoot().DescendantNodes().OfType<InvocationExpressionSyntax>()
            .Where(i => i.Expression is MemberAccessExpressionSyntax { Name.Identifier.ValueText: "IsOn" } or IdentifierNameSyntax { Identifier.ValueText: "IsOn" })
            .ToList();
        if (invocations.Count == 0)
            yield break;
        var model = CompatibilityExceptionScanner.SemanticModelFor(compilation, tree);
        foreach (var invocation in invocations)
        {
            if (model.GetOperation(invocation) is not IInvocationOperation call || call.TargetMethod.OriginalDefinition.ToDisplayString() != Helper)
                continue;
            var constraint = call.Arguments.Single(a => a.Parameter?.Name == "constraint").Value.ConstantValue.Value as string;
            yield return (constraint, $"{Path.GetFileName(tree.FilePath)}:{invocation.GetLocation().GetLineSpan().StartLinePosition.Line + 1}");
        }
    }
}
