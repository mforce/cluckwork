using System.Collections.Immutable;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Diagnostics;
using Microsoft.CodeAnalysis.Operations;

namespace Cluckwork.Analyzers;

// Only Cluckwork.Infrastructure.Persistence.UniqueViolation.IsOn reads the unique-violation SQLSTATE, and it takes
// the constraint it expects. #1465's PasskeyCredentials.RegisterAsync caught every 23505 as a duplicate credential;
// two review rounds then found that an analyzer judging the shape of each condition keeps missing forms, so every
// direct read is refused instead (maintainer, 2026-11-29). Refused outside the helper: a reference to
// PostgresErrorCodes.UniqueViolation, or a constant "23505" (a literal, a const field or local, a concatenation, a
// constant interpolated string) in a member that reads a SqlState. A call to any method of the helper's type must pass
// each string as a constant that is not empty or white space. The helper is IsOn(DbUpdateException, string) of that
// type in the Cluckwork.Infrastructure assembly, so a same-named type elsewhere or a second overload is not exempt.
// Attribute arguments are skipped: nothing is checked there. Not followed: a constant "23505" in a member that never
// reads SqlState itself (a helper taking the state), a static readonly field or a property holding the code, the
// helper passed as a method group (its constant-name clause is skipped), a read in a primary constructor's base call,
// and top-level statements that split the read and the constant.
[DiagnosticAnalyzer(LanguageNames.CSharp)]
public sealed class UniqueViolationAnalyzer : DiagnosticAnalyzer
{
    private const string UniqueViolationCode = "23505";
    private const string Helper = "Cluckwork.Infrastructure.Persistence.UniqueViolation";
    private const string HelperAssembly = "Cluckwork.Infrastructure";

    internal static readonly DiagnosticDescriptor Unnamed = new(
        "CW1005", "Unique violation read outside UniqueViolation.IsOn", "{0}",
        "Reliability", DiagnosticSeverity.Error, isEnabledByDefault: true);

    private const string ReadElsewhere = "Only UniqueViolation.IsOn reads the unique-violation code; call UniqueViolation.IsOn(exception, \"<constraint>\") with the constraint you expect";
    private const string UnnamedConstraint = "UniqueViolation.IsOn takes the expected constraint's name as a constant string that is not empty or white space";

    public override ImmutableArray<DiagnosticDescriptor> SupportedDiagnostics => [Unnamed];

    public override void Initialize(AnalysisContext context)
    {
        context.EnableConcurrentExecution();
        context.ConfigureGeneratedCodeAnalysis(GeneratedCodeAnalysisFlags.None);
        context.RegisterCompilationStartAction(start =>
        {
            var helper = start.Compilation.GetTypesByMetadataName(Helper)
                .Where(type => type.ContainingAssembly.Name == HelperAssembly)
                .SelectMany(type => type.GetMembers("IsOn").OfType<IMethodSymbol>())
                .FirstOrDefault(method => method.Parameters.Length == 2
                    && method.Parameters[0].Type.ToDisplayString() == "Microsoft.EntityFrameworkCore.DbUpdateException"
                    && method.Parameters[1].Type.SpecialType == SpecialType.System_String);
            start.RegisterOperationAction(c => CheckCode(c, helper),
                OperationKind.FieldReference, OperationKind.Literal, OperationKind.LocalReference, OperationKind.Binary,
                OperationKind.InterpolatedString);
            start.RegisterOperationAction(c => CheckCall(c, helper?.ContainingType), OperationKind.Invocation);
        });
    }

    private static void CheckCode(OperationAnalysisContext context, IMethodSymbol? helper)
    {
        var operation = context.Operation;
        if (operation.ConstantValue is not { HasValue: true, Value: UniqueViolationCode }
            || SymbolEqualityComparer.Default.Equals(context.ContainingSymbol, helper)
            || operation.Syntax.AncestorsAndSelf().Any(node => node is AttributeSyntax)
            || operation.Parent is IInterpolatedStringTextOperation)
            return;
        var isErrorCode = operation is IFieldReferenceOperation { Field: { Name: "UniqueViolation" } field }
            && field.ContainingType.ToDisplayString() == "Npgsql.PostgresErrorCodes";
        var member = operation.Syntax.AncestorsAndSelf().OfType<MemberDeclarationSyntax>().FirstOrDefault(m => m is not BaseTypeDeclarationSyntax);
        if (isErrorCode || member is not null && ReadsSqlState(operation.SemanticModel!, member, context.CancellationToken))
            context.ReportDiagnostic(Diagnostic.Create(Unnamed, operation.Syntax.GetLocation(), ReadElsewhere));
    }

    private static void CheckCall(OperationAnalysisContext context, INamedTypeSymbol? helperType)
    {
        if (context.Operation is not IInvocationOperation invocation
            || helperType is null
            || !SymbolEqualityComparer.Default.Equals(invocation.TargetMethod.ContainingType, helperType))
            return;
        foreach (var argument in invocation.Arguments.Where(a => a.Parameter?.Type.SpecialType == SpecialType.System_String))
            if (argument.Value.ConstantValue is not { HasValue: true, Value: string constraint } || string.IsNullOrWhiteSpace(constraint))
                context.ReportDiagnostic(Diagnostic.Create(Unnamed, argument.Syntax.GetLocation(), UnnamedConstraint));
    }

    private static bool ReadsSqlState(SemanticModel model, SyntaxNode member, CancellationToken ct) =>
        member.DescendantNodes().OfType<IdentifierNameSyntax>().Any(name =>
            model.GetSymbolInfo(name, ct).Symbol is IPropertySymbol { Name: "SqlState" } property
            && DerivesFrom(property.ContainingType, "Npgsql.PostgresException", "System.Data.Common.DbException"));

    private static bool DerivesFrom(INamedTypeSymbol? type, params string[] names)
    {
        for (; type is not null; type = type.BaseType)
            if (names.Contains(type.ToDisplayString()))
                return true;
        return false;
    }
}
