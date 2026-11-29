using System.Collections.Immutable;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Diagnostics;
using Microsoft.CodeAnalysis.Operations;

namespace Cluckwork.Analyzers;

// A test for a unique violation (SQLSTATE 23505) names the constraint it expects in the same test. Without the name,
// a violation of any other index on the table is handled as the expected one (#1465: PasskeyCredentials.RegisterAsync
// caught every 23505 as a duplicate credential). The test is the catch filter, switch arm or statement that holds
// the code; ConstraintName must be read there, so a check in a later statement does not count.
[DiagnosticAnalyzer(LanguageNames.CSharp)]
public sealed class UniqueViolationAnalyzer : DiagnosticAnalyzer
{
    private const string UniqueViolation = "23505";
    private const string PostgresException = "Npgsql.PostgresException";

    internal static readonly DiagnosticDescriptor Unnamed = new(
        "CW1005", "Unique violation tested without its constraint",
        "This tests for a unique violation without naming its constraint; add ConstraintName: \"<name>\" to the same test, so a violation of another index is not handled as this one",
        "Reliability", DiagnosticSeverity.Error, isEnabledByDefault: true);

    public override ImmutableArray<DiagnosticDescriptor> SupportedDiagnostics => [Unnamed];

    public override void Initialize(AnalysisContext context)
    {
        context.EnableConcurrentExecution();
        context.ConfigureGeneratedCodeAnalysis(GeneratedCodeAnalysisFlags.None);
        context.RegisterOperationAction(Check, OperationKind.FieldReference, OperationKind.Literal);
    }

    private static void Check(OperationAnalysisContext context)
    {
        var isCode = context.Operation switch
        {
            IFieldReferenceOperation { Field: { Name: "UniqueViolation" } field } =>
                field.ContainingType.ToDisplayString() == "Npgsql.PostgresErrorCodes",
            ILiteralOperation { ConstantValue: { HasValue: true, Value: UniqueViolation } } => true,
            _ => false,
        };
        if (!isCode)
            return;

        var model = context.Operation.SemanticModel!;
        var properties = Test(context.Operation.Syntax).DescendantNodesAndSelf().OfType<IdentifierNameSyntax>()
            .Select(name => model.GetSymbolInfo(name, context.CancellationToken).Symbol)
            .OfType<IPropertySymbol>()
            .ToList();

        // A bare "23505" is a unique-violation code only where the same test reads a SqlState.
        if (context.Operation is ILiteralOperation
            && !properties.Any(p => p.Name == "SqlState" && DerivesFrom(p.ContainingType, PostgresException, "System.Data.Common.DbException")))
            return;
        if (properties.Any(p => p.Name == "ConstraintName" && DerivesFrom(p.ContainingType, PostgresException)))
            return;

        context.ReportDiagnostic(Diagnostic.Create(Unnamed, context.Operation.Syntax.GetLocation()));
    }

    private static SyntaxNode Test(SyntaxNode node) =>
        node.AncestorsAndSelf().FirstOrDefault(a => a is CatchFilterClauseSyntax or SwitchExpressionArmSyntax
            or SwitchSectionSyntax or StatementSyntax or ArrowExpressionClauseSyntax or MemberDeclarationSyntax)
        ?? node.SyntaxTree.GetRoot();

    private static bool DerivesFrom(INamedTypeSymbol? type, params string[] names)
    {
        for (; type is not null; type = type.BaseType)
            if (names.Contains(type.ToDisplayString()))
                return true;
        return false;
    }
}
