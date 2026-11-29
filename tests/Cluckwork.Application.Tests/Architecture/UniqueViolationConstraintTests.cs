using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Application.Tests.Architecture;

// A constraint name is a string, so renaming an index would leave a UniqueViolation.IsOn call and its test green
// while the catch quietly stopped matching. Every call in src/ (CW1005 makes each name a constant) must name a unique
// index or a key of the real model. Calls are found by symbol; a method group passed as a delegate is not followed.
public sealed class UniqueViolationConstraintTests
{
    private const string Helper = "Cluckwork.Infrastructure.Persistence.UniqueViolation.IsOn(Microsoft.EntityFrameworkCore.DbUpdateException, string)";

    // IsSlugConflict, IsUserEmailConflict (two names), the passkey duplicate catch and IsClientIdConflict on 2026-11-29.
    private const int CallFloor = 5;

    [Fact]
    public void EveryConstraintNamedToTheHelper_IsAUniqueIndexOrKeyOfTheModel()
    {
        var model = CompatibilityExceptionScanner.RealModel.Value;
        var constraints = model.GetEntityTypes()
            .SelectMany(e => e.GetIndexes().Where(i => i.IsUnique).Select(i => i.GetDatabaseName())
                .Concat(e.GetKeys().Select(k => k.GetName())))
            .OfType<string>()
            .ToHashSet(StringComparer.Ordinal);

        var (infrastructure, dependents) = PasskeyOwnershipTests.Compilations.Value;
        var calls = dependents.Prepend(infrastructure).SelectMany(Calls).ToList();

        Assert.True(calls.Count >= CallFloor, $"Found {calls.Count} calls to {Helper}, below the floor of {CallFloor}.");
        var unknown = calls.Where(c => c.Constraint is null || !constraints.Contains(c.Constraint))
            .Select(c => $"{c.Location}: \"{c.Constraint}\" is no unique index or key of the model").ToList();
        Assert.True(unknown.Count == 0, "UniqueViolation.IsOn names a constraint the model does not have:\n  " + string.Join("\n  ", unknown));
    }

    private static IEnumerable<(string? Constraint, string Location)> Calls(Compilation compilation)
    {
        foreach (var tree in compilation.SyntaxTrees.Where(t => t.FilePath.Length > 0))
        {
            var invocations = tree.GetRoot().DescendantNodes().OfType<InvocationExpressionSyntax>()
                .Where(i => i.Expression is MemberAccessExpressionSyntax { Name.Identifier.ValueText: "IsOn" } or IdentifierNameSyntax { Identifier.ValueText: "IsOn" })
                .ToList();
            if (invocations.Count == 0)
                continue;
            var model = compilation.GetSemanticModel(tree);
            foreach (var invocation in invocations)
            {
                if (model.GetSymbolInfo(invocation).Symbol is not IMethodSymbol method || method.OriginalDefinition.ToDisplayString() != Helper)
                    continue;
                var constraint = model.GetConstantValue(invocation.ArgumentList.Arguments[1].Expression).Value as string;
                yield return (constraint, $"{Path.GetFileName(tree.FilePath)}:{invocation.GetLocation().GetLineSpan().StartLinePosition.Line + 1}");
            }
        }
    }
}
