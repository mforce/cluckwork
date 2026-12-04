using Cluckwork.Application.Modules.Access.Users.AssignFlock;
using Cluckwork.Application.Tests.TenantBypass;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace Cluckwork.Application.Tests.Architecture;

public sealed class FlockHandlerCallerTests
{
    [Fact]
    public void OnlyAccessModuleDependsOnTheFlockAssignmentHandlers()
    {
        var src = Path.Combine(GuardScanner.FindRepoRoot(AppContext.BaseDirectory)!, "src");
        var application = typeof(AssignFlockHandler).Assembly.GetName().Name!;
        var handlers = new[] { typeof(AssignFlockHandler), typeof(UnassignFlockHandler) };
        var parameters = new List<string>();
        foreach (var project in CompatibilityExceptionScanner.ProjectsReferencing(src, application).Prepend(application))
        {
            var compilation = CompatibilityExceptionScanner.Compile(project,
                GuardScanner.EnumerateSourceFiles(Path.Combine(src, project)).Select(CompatibilityExceptionScanner.Parse),
                CompatibilityExceptionScanner.ImplicitUsings + (project == "Cluckwork.Api" ? CompatibilityExceptionScanner.WebImplicitUsings : ""),
                CompatibilityExceptionScanner.References(project));
            var names = handlers.Select(handler => handler.Name).ToHashSet();
            foreach (var alias in compilation.SyntaxTrees.SelectMany(tree => tree.GetCompilationUnitRoot()
                .DescendantNodes().OfType<UsingDirectiveSyntax>()).Where(directive => directive.Alias is not null))
                names.Add(alias.Alias!.Name.Identifier.ValueText);

            foreach (var tree in compilation.SyntaxTrees)
            {
                var model = compilation.GetSemanticModel(tree);
                foreach (var name in tree.GetRoot().DescendantNodes().OfType<IdentifierNameSyntax>())
                {
                    if (!names.Contains(name.Identifier.ValueText) || name.FirstAncestorOrSelf<UsingDirectiveSyntax>() is not null)
                        continue;
                    var type = model.GetTypeInfo(name).Type;
                    if (type is null || !handlers.Any(handler => handler.FullName == type.ToDisplayString()))
                        continue;

                    if (IsScopedRegistration(model, name))
                        continue;

                    var owner = name.FirstAncestorOrSelf<TypeDeclarationSyntax>();
                    Assert.Equal(typeof(AccessModule).FullName, owner is null ? null : model.GetDeclaredSymbol(owner)?.ToDisplayString());
                    if (name.FirstAncestorOrSelf<ParameterSyntax>() is { } parameter
                        && model.GetDeclaredSymbol(parameter) is IParameterSymbol { ContainingSymbol: IMethodSymbol { MethodKind: MethodKind.Constructor } } symbol
                        && SymbolEqualityComparer.Default.Equals(symbol.Type, type))
                        parameters.Add(type.ToDisplayString());
                }
            }
        }

        // Both handler types must bind as constructor parameters in AccessModule.
        Assert.Equal(handlers.Select(handler => handler.FullName).Order(), parameters.Order());
    }

    private static bool IsScopedRegistration(SemanticModel model, IdentifierNameSyntax name) =>
        name.FirstAncestorOrSelf<InvocationExpressionSyntax>() is { } call
        && call.Expression is MemberAccessExpressionSyntax { Name: GenericNameSyntax generic }
        && generic.TypeArgumentList.Span.Contains(name.Span)
        && model.GetSymbolInfo(call).Symbol is IMethodSymbol { ReducedFrom: { Name: "AddScoped", Arity: 1, Parameters.Length: 1 } registration }
        && registration.ContainingType.ToDisplayString() == "Microsoft.Extensions.DependencyInjection.ServiceCollectionServiceExtensions";
}
