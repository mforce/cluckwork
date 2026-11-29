using System.Collections.Immutable;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Diagnostics;
using Microsoft.CodeAnalysis.Operations;

namespace Cluckwork.Analyzers;

// A test for a unique violation (SQLSTATE 23505) names the constraint it expects in the same test. Without the name,
// a violation of any other index on the table is handled as the expected one (#1465: PasskeyCredentials.RegisterAsync
// caught every 23505 as a duplicate credential).
//
// The code is PostgresErrorCodes.UniqueViolation, or any constant "23505" (a literal, a const field or local) where
// the same test reads a SqlState. The test is the if, while or ?: condition, the catch filter, the switch section's
// labels or the switch arm's pattern and when clause (with the switch's governing expression for SqlState), or else
// the enclosing statement, expression body or member. Naming the constraint means comparing ConstraintName with a
// constant string in that test: `== "IX"`, `is "IX"`, or a property pattern of constant strings. A read that only
// logs it, `not null`, or a check in another statement or branch does not count. Not followed, by design: SqlState
// copied into a non-const local or passed to a helper (`IsUnique(e.SqlState)`).
[DiagnosticAnalyzer(LanguageNames.CSharp)]
public sealed class UniqueViolationAnalyzer : DiagnosticAnalyzer
{
    private const string UniqueViolation = "23505";
    private const string PostgresException = "Npgsql.PostgresException";

    internal static readonly DiagnosticDescriptor Unnamed = new(
        "CW1005", "Unique violation tested without its constraint",
        "This tests for a unique violation without naming its constraint; compare ConstraintName with the expected constraint's name in the same test, so a violation of another index is not handled as this one",
        "Reliability", DiagnosticSeverity.Error, isEnabledByDefault: true);

    public override ImmutableArray<DiagnosticDescriptor> SupportedDiagnostics => [Unnamed];

    public override void Initialize(AnalysisContext context)
    {
        context.EnableConcurrentExecution();
        context.ConfigureGeneratedCodeAnalysis(GeneratedCodeAnalysisFlags.None);
        context.RegisterOperationAction(Check, OperationKind.FieldReference, OperationKind.Literal, OperationKind.LocalReference);
    }

    private static void Check(OperationAnalysisContext context)
    {
        var operation = context.Operation;
        if (operation.ConstantValue is not { HasValue: true, Value: UniqueViolation })
            return;

        var model = operation.SemanticModel!;
        var (test, gate) = Test(operation.Syntax);
        var isErrorCode = operation is IFieldReferenceOperation { Field: { Name: "UniqueViolation" } field }
            && field.ContainingType.ToDisplayString() == "Npgsql.PostgresErrorCodes";
        if (!isErrorCode && !test.Concat(gate).Any(node => ReadsSqlState(model, node, context.CancellationToken)))
            return;
        if (test.Any(node => NamesConstraint(model, node, context.CancellationToken)))
            return;

        context.ReportDiagnostic(Diagnostic.Create(Unnamed, operation.Syntax.GetLocation()));
    }

    // The test that holds the code, and the switch's governing expression when the test is a switch label or arm.
    private static (IReadOnlyList<SyntaxNode> Test, IReadOnlyList<SyntaxNode> Gate) Test(SyntaxNode node)
    {
        var child = node;
        for (var parent = node.Parent; parent is not null; child = parent, parent = parent.Parent)
        {
            switch (parent)
            {
                case IfStatementSyntax s when child == s.Condition:
                    return ([s.Condition], []);
                case WhileStatementSyntax s when child == s.Condition:
                    return ([s.Condition], []);
                case ConditionalExpressionSyntax c when child == c.Condition:
                    return ([c.Condition], []);
                case CatchFilterClauseSyntax filter:
                    return ([filter.FilterExpression], []);
                case SwitchSectionSyntax section when child is SwitchLabelSyntax:
                    return ([.. section.Labels], [((SwitchStatementSyntax)section.Parent!).Expression]);
                case SwitchExpressionArmSyntax arm when child != arm.Expression:
                    return (arm.WhenClause is null ? [arm.Pattern] : [arm.Pattern, arm.WhenClause],
                        [((SwitchExpressionSyntax)arm.Parent!).GoverningExpression]);
                case StatementSyntax or ArrowExpressionClauseSyntax or MemberDeclarationSyntax:
                    return ([parent], []);
            }
        }

        return ([node.SyntaxTree.GetRoot()], []);
    }

    private static bool ReadsSqlState(SemanticModel model, SyntaxNode node, CancellationToken ct) =>
        node.DescendantNodesAndSelf().OfType<IdentifierNameSyntax>().Any(name =>
            model.GetSymbolInfo(name, ct).Symbol is IPropertySymbol { Name: "SqlState" } property
            && DerivesFrom(property.ContainingType, PostgresException, "System.Data.Common.DbException"));

    private static bool NamesConstraint(SemanticModel model, SyntaxNode node, CancellationToken ct)
    {
        foreach (var name in node.DescendantNodesAndSelf().OfType<IdentifierNameSyntax>())
        {
            if (model.GetSymbolInfo(name, ct).Symbol is not IPropertySymbol { Name: "ConstraintName" } property
                || !DerivesFrom(property.ContainingType, PostgresException))
                continue;
            var reference = name.Parent is MemberAccessExpressionSyntax access && access.Name == name ? access : (ExpressionSyntax)name;
            var named = reference.Parent switch
            {
                BaseExpressionColonSyntax { Parent: SubpatternSyntax subpattern } => ConstantStrings(model, subpattern.Pattern, ct),
                BinaryExpressionSyntax equals when equals.IsKind(SyntaxKind.EqualsExpression) =>
                    ConstantString(model, equals.Left == reference ? equals.Right : equals.Left, ct),
                IsPatternExpressionSyntax isPattern when isPattern.Expression == reference => ConstantStrings(model, isPattern.Pattern, ct),
                _ => false,
            };
            if (named)
                return true;
        }

        return false;
    }

    private static bool ConstantStrings(SemanticModel model, PatternSyntax pattern, CancellationToken ct) => pattern switch
    {
        ConstantPatternSyntax constant => ConstantString(model, constant.Expression, ct),
        BinaryPatternSyntax either when either.IsKind(SyntaxKind.OrPattern) => ConstantStrings(model, either.Left, ct) && ConstantStrings(model, either.Right, ct),
        ParenthesizedPatternSyntax parenthesized => ConstantStrings(model, parenthesized.Pattern, ct),
        _ => false,
    };

    private static bool ConstantString(SemanticModel model, ExpressionSyntax expression, CancellationToken ct) =>
        model.GetConstantValue(expression, ct) is { HasValue: true, Value: string };

    private static bool DerivesFrom(INamedTypeSymbol? type, params string[] names)
    {
        for (; type is not null; type = type.BaseType)
            if (names.Contains(type.ToDisplayString()))
                return true;
        return false;
    }
}
