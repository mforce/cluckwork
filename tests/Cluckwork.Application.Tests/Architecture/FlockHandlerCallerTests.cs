using Cluckwork.Application.Modules.Access.Users.AssignFlock;
using Cluckwork.Application.Tests.TenantBypass;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace Cluckwork.Application.Tests.Architecture;

public sealed class FlockHandlerCallerTests
{
    private static readonly Type[] Handlers = [typeof(AssignFlockHandler), typeof(UnassignFlockHandler)];

    [Fact]
    public void OnlyFlockAssignmentsContractDependsOnTheFlockAssignmentHandlers()
    {
        var src = Path.Combine(GuardScanner.FindRepoRoot(AppContext.BaseDirectory)!, "src");
        var application = typeof(AssignFlockHandler).Assembly.GetName().Name!;
        var parameters = new List<string>();
        foreach (var project in CompatibilityExceptionScanner.ProjectsReferencing(src, application).Prepend(application))
        {
            var compilation = CompatibilityExceptionScanner.Compile(project,
                GuardScanner.EnumerateSourceFiles(Path.Combine(src, project)).Select(CompatibilityExceptionScanner.Parse),
                CompatibilityExceptionScanner.ImplicitUsings + (project == "Cluckwork.Api" ? CompatibilityExceptionScanner.WebImplicitUsings : ""),
                CompatibilityExceptionScanner.References(project));
            var result = Scan(compilation);
            Assert.Empty(result.OtherCallers);
            parameters.AddRange(result.DirectParameters);
        }

        Assert.Equal(Handlers.Select(handler => handler.FullName).Order(), parameters.Order());
    }

    [Fact]
    public void AliasedCollectionsAndArraysExposeTheHandlerDependency()
    {
        const string project = "Fixture";
        var tree = CSharpSyntaxTree.ParseText($$"""
            using AssignmentHandlers = System.Collections.Generic.IEnumerable<{{typeof(AssignFlockHandler).FullName}}>;
            using HandlerArrays = System.Collections.Generic.IEnumerable<{{typeof(UnassignFlockHandler).FullName}}[]>[];
            class CollectionCaller { public CollectionCaller(AssignmentHandlers handlers) {} }
            class ArrayCaller { public ArrayCaller(HandlerArrays handlers) {} }
            """, ModuleLedgerScanner.ParseOptions);
        var compilation = CompatibilityExceptionScanner.Compile(project, [tree], "",
            CompatibilityExceptionScanner.References(project));
        Assert.Empty(compilation.GetDiagnostics().Where(d => d.Severity == DiagnosticSeverity.Error));

        var result = Scan(compilation);
        Assert.Equal(["ArrayCaller", "CollectionCaller"], result.OtherCallers.Order());
        Assert.Empty(result.DirectParameters);
    }

    private static (List<string> OtherCallers, List<string> DirectParameters) Scan(Compilation compilation)
    {
        var handlers = Handlers.Select(handler => Assert.IsAssignableFrom<ITypeSymbol>(
            compilation.GetTypeByMetadataName(handler.FullName!))).ToHashSet<ITypeSymbol>(SymbolEqualityComparer.Default);
        var names = Handlers.Select(handler => handler.Name).ToHashSet();
        foreach (var alias in compilation.SyntaxTrees.SelectMany(tree => tree.GetCompilationUnitRoot()
            .DescendantNodes().OfType<UsingDirectiveSyntax>()).Where(directive => directive.Alias is not null))
            names.Add(alias.Alias!.Name.Identifier.ValueText);

        var otherCallers = new List<string>();
        var directParameters = new List<string>();
        foreach (var tree in compilation.SyntaxTrees)
        {
            var model = compilation.GetSemanticModel(tree);
            foreach (var name in tree.GetRoot().DescendantNodes().OfType<IdentifierNameSyntax>())
            {
                if (!names.Contains(name.Identifier.ValueText) || name.FirstAncestorOrSelf<UsingDirectiveSyntax>() is not null)
                    continue;
                if (model.GetTypeInfo(name).Type is not { } type || !ContainsHandler(type, handlers)
                    || IsScopedRegistration(model, name, handlers))
                    continue;

                var declaration = name.FirstAncestorOrSelf<TypeDeclarationSyntax>();
                var owner = declaration is null ? "<top-level>" : model.GetDeclaredSymbol(declaration)!.ToDisplayString();
                if (owner != typeof(FlockAssignmentsContract).FullName)
                    otherCallers.Add(owner);
                else if (handlers.Contains(type) && name.FirstAncestorOrSelf<ParameterSyntax>() is { } parameter
                    && parameter.Type?.Span.Contains(name.Span) == true
                    && model.GetDeclaredSymbol(parameter) is IParameterSymbol { ContainingSymbol: IMethodSymbol { MethodKind: MethodKind.Constructor } } symbol
                    && SymbolEqualityComparer.Default.Equals(symbol.Type, type))
                    directParameters.Add(type.ToDisplayString());
            }
        }
        return (otherCallers, directParameters);
    }

    private static bool ContainsHandler(ITypeSymbol type, HashSet<ITypeSymbol> handlers) =>
        handlers.Contains(type) || type switch
        {
            IArrayTypeSymbol array => ContainsHandler(array.ElementType, handlers),
            INamedTypeSymbol named => named.TypeArguments.Any(argument => ContainsHandler(argument, handlers)),
            _ => false,
        };

    private static bool IsScopedRegistration(SemanticModel model, IdentifierNameSyntax name, HashSet<ITypeSymbol> handlers) =>
        name.FirstAncestorOrSelf<InvocationExpressionSyntax>() is { } call
        && call.Expression is MemberAccessExpressionSyntax { Name: GenericNameSyntax generic }
        && generic.TypeArgumentList.Span.Contains(name.Span)
        && model.GetSymbolInfo(call).Symbol is IMethodSymbol { TypeArguments: [var service], ReducedFrom: { Name: "AddScoped", Parameters.Length: 1 } registration }
        && handlers.Contains(service)
        && registration.ContainingType.ToDisplayString() == "Microsoft.Extensions.DependencyInjection.ServiceCollectionServiceExtensions";
}
