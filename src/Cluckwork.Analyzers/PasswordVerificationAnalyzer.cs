using System.Collections.Immutable;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.Diagnostics;
using Microsoft.CodeAnalysis.Operations;

namespace Cluckwork.Analyzers;

// Only Cluckwork.Infrastructure.Modules.Access.Identity.PasswordVerificationService
// may verify passwords (#1626). Every caller routes password verification through
// PasswordVerificationService so per-key serialization, timing equalization,
// binding re-checks, and lockout accounting stay in one place. Refused outside
// that type: calls and method references (delegates, method groups, aliases) to
// UserManager<T>.CheckPasswordAsync (including subclasses) and
// IPasswordHasher<T>.VerifyHashedPassword (including PasswordHasher<T> and any
// implementation). The exempt type is the one of that name in the
// Cluckwork.Infrastructure assembly; a same-named type elsewhere and a type
// nested in it are not exempt. Generated code and #line hidden spans are not
// analyzed. Runs in projects referencing this analyzer: Domain, Application,
// Infrastructure and Api.
[DiagnosticAnalyzer(LanguageNames.CSharp)]
public sealed class PasswordVerificationAnalyzer : DiagnosticAnalyzer
{
    private const string Exempt = "Cluckwork.Infrastructure.Modules.Access.Identity.PasswordVerificationService";
    private const string ExemptAssembly = "Cluckwork.Infrastructure";

    internal static readonly DiagnosticDescriptor DirectVerification = new(
        "CW1007", "Password verification called outside PasswordVerificationService",
        "{0}.{1} verifies a password outside PasswordVerificationService; route password verification through PasswordVerificationService",
        "Security", DiagnosticSeverity.Error, isEnabledByDefault: true);

    public override ImmutableArray<DiagnosticDescriptor> SupportedDiagnostics => [DirectVerification];

    public override void Initialize(AnalysisContext context)
    {
        context.EnableConcurrentExecution();
        context.ConfigureGeneratedCodeAnalysis(GeneratedCodeAnalysisFlags.None);
        context.RegisterCompilationStartAction(start =>
        {
            var userManager = start.Compilation.GetTypeByMetadataName("Microsoft.AspNetCore.Identity.UserManager`1");
            var passwordHasher = start.Compilation.GetTypeByMetadataName("Microsoft.AspNetCore.Identity.IPasswordHasher`1");
            var checkPasswordMethods = userManager?.GetMembers("CheckPasswordAsync")
                .OfType<IMethodSymbol>()
                .ToImmutableArray() ?? [];
            var verifyHashedMethods = passwordHasher?.GetMembers("VerifyHashedPassword")
                .OfType<IMethodSymbol>()
                .ToImmutableArray() ?? [];

            if (checkPasswordMethods.IsEmpty && verifyHashedMethods.IsEmpty)
                return;

            var exempt = start.Compilation.GetTypesByMetadataName(Exempt)
                .FirstOrDefault(type => type.ContainingAssembly.Name == ExemptAssembly);

            start.RegisterOperationAction(
                c => Check(c, passwordHasher, checkPasswordMethods, verifyHashedMethods, exempt),
                OperationKind.Invocation,
                OperationKind.MethodReference);
        });
    }

    private static void Check(
        OperationAnalysisContext context,
        INamedTypeSymbol? passwordHasher,
        ImmutableArray<IMethodSymbol> checkPasswordMethods,
        ImmutableArray<IMethodSymbol> verifyHashedMethods,
        INamedTypeSymbol? exempt)
    {
        var (method, receiverType) = context.Operation switch
        {
            IInvocationOperation invocation => (invocation.TargetMethod, invocation.Instance?.Type),
            IMethodReferenceOperation reference => (reference.Method, reference.Instance?.Type),
            _ => (null, null),
        };
        if (method is null)
            return;

        if (!IsPasswordVerificationMethod(method, receiverType, passwordHasher, checkPasswordMethods, verifyHashedMethods))
            return;

        var inExempt = exempt is not null
            && SymbolEqualityComparer.Default.Equals(context.ContainingSymbol.ContainingType, exempt);
        if (inExempt)
            return;

        context.ReportDiagnostic(Diagnostic.Create(
            DirectVerification,
            context.Operation.Syntax.GetLocation(),
            method.ContainingType.Name,
            method.Name));
    }

    private static bool IsPasswordVerificationMethod(
        IMethodSymbol method,
        ITypeSymbol? receiverType,
        INamedTypeSymbol? passwordHasher,
        ImmutableArray<IMethodSymbol> checkPasswordMethods,
        ImmutableArray<IMethodSymbol> verifyHashedMethods)
    {
        for (var current = method; current is not null; current = current.OverriddenMethod)
        {
            var original = current.OriginalDefinition;
            if (ContainsSymbol(checkPasswordMethods, original) || ContainsSymbol(verifyHashedMethods, original))
                return true;
        }

        if (passwordHasher is null)
            return false;

        if (method.ContainingType is { } containingType
            && ImplementsPasswordHasherVerify(containingType, method, passwordHasher))
            return true;

        return receiverType is not null
            && !SymbolEqualityComparer.Default.Equals(receiverType, method.ContainingType)
            && ImplementsPasswordHasherVerify(receiverType, method, passwordHasher);
    }

    private static bool ImplementsPasswordHasherVerify(
        ITypeSymbol type,
        IMethodSymbol method,
        INamedTypeSymbol passwordHasher)
    {
        foreach (var iface in type.AllInterfaces)
        {
            if (!SymbolEqualityComparer.Default.Equals(iface.OriginalDefinition, passwordHasher))
                continue;

            foreach (var ifaceMember in iface.GetMembers("VerifyHashedPassword").OfType<IMethodSymbol>())
            {
                if (type.FindImplementationForInterfaceMember(ifaceMember) is IMethodSymbol impl
                    && MatchesOverrideChain(method, impl))
                    return true;
            }
        }

        return false;
    }

    private static bool MatchesOverrideChain(IMethodSymbol candidate, IMethodSymbol target)
    {
        for (var current = candidate; current is not null; current = current.OverriddenMethod)
        {
            if (SymbolEqualityComparer.Default.Equals(current, target))
                return true;
        }

        for (var current = target; current is not null; current = current.OverriddenMethod)
        {
            if (SymbolEqualityComparer.Default.Equals(current, candidate))
                return true;
        }

        return false;
    }

    private static bool ContainsSymbol(ImmutableArray<IMethodSymbol> symbols, IMethodSymbol target)
    {
        foreach (var symbol in symbols)
        {
            if (SymbolEqualityComparer.Default.Equals(symbol, target))
                return true;
        }

        return false;
    }
}
