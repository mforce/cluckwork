using System.Collections.Concurrent;
using System.Collections.Immutable;
using System.Xml.Linq;
using Cluckwork.Application.Tests.TenantBypass;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;

namespace Cluckwork.Application.Tests.Architecture;

// #850 (epic #514 slice 8) — every DbSet read of a contracted module's table from outside that
// module is either allowed structurally or registered under `compatibilityExceptions`.

public sealed record DbSetRead(string Symbol, string Reaches, string Table, string Allowance, string File, int Line);

public sealed record CompatibilityExceptionReport(
    IReadOnlyList<DbSetRead> Reads,
    IReadOnlyList<DbSetRead> Undeclared,
    IReadOnlyList<DbSetRead> UnlistedTables,
    IReadOnlyList<string> Stale,
    IReadOnlyList<string> Unresolved,
    IReadOnlyList<string> CompileErrors,
    IReadOnlyList<string> RegistryErrors,
    int CompiledFileCount);

public static class CompatibilityExceptionScanner
{
    // Compiled with zero errors tolerated. Projects referencing it compile with errors tolerated.
    internal const string SemanticProject = "Cluckwork.Infrastructure";

    // Below the 156 files src/Cluckwork.Infrastructure held on 2026-10-02.
    internal const int RealTreeFileFloor = 125;

    internal const string Registered = "registered";
    internal const string OwnModule = "own module";
    internal const string DeclaredEdge = "declared edge";
    internal const string DbSetDeclaration = "DbSet declaration";

    private const string DbSetDefinition = "Microsoft.EntityFrameworkCore.DbSet<TEntity>";

    // The implicit usings of Microsoft.NET.Sdk, then the ones Microsoft.NET.Sdk.Web adds.
    internal const string ImplicitUsings = """
        global using System;
        global using System.Collections.Generic;
        global using System.IO;
        global using System.Linq;
        global using System.Net.Http;
        global using System.Threading;
        global using System.Threading.Tasks;
        """;

    internal const string WebImplicitUsings = """
        global using System.Net.Http.Json;
        global using Microsoft.AspNetCore.Builder;
        global using Microsoft.AspNetCore.Hosting;
        global using Microsoft.AspNetCore.Http;
        global using Microsoft.AspNetCore.Routing;
        global using Microsoft.Extensions.Configuration;
        global using Microsoft.Extensions.DependencyInjection;
        global using Microsoft.Extensions.Hosting;
        global using Microsoft.Extensions.Logging;
        """;

    // Keeps type parameters, so ExpenseRepository<T> never shares ExpenseRepository's key, and
    // matches ClrKey, so IdentityUserRole<Guid> finds its model entry.
    private static readonly SymbolDisplayFormat TypeFormat = new(
        typeQualificationStyle: SymbolDisplayTypeQualificationStyle.NameAndContainingTypesAndNamespaces,
        genericsOptions: SymbolDisplayGenericsOptions.IncludeTypeParameters);

    private static readonly string? RealRepoRoot = GuardScanner.FindRepoRoot(AppContext.BaseDirectory);
    private static readonly string? RealSrcRoot = RealRepoRoot is null ? null : Path.GetFullPath(Path.Combine(RealRepoRoot, "src"));
    private static readonly string? RealSrcPrefix = RealSrcRoot is null ? null : RealSrcRoot + Path.DirectorySeparatorChar;
    private static readonly ConcurrentDictionary<string, SyntaxTree> RealSrcTrees = new(StringComparer.Ordinal);
    private static readonly ConcurrentDictionary<string, Lazy<CSharpCompilation>> RealSrcCompilations = new(StringComparer.Ordinal);
    private static readonly ConcurrentDictionary<CSharpCompilation, ConcurrentDictionary<SyntaxTree, Lazy<SemanticModel>>> RealSrcSemanticModels = new();
    private static readonly Lazy<HashSet<string>> RealInfrastructureDependents = new(() =>
        RealSrcRoot is null ? [] : ProjectsReferencing(RealSrcRoot, SemanticProject).ToHashSet(StringComparer.Ordinal));

    private static readonly Lazy<IReadOnlyList<(string AssemblyName, MetadataReference Reference)>> AllMetadataReferences = new(() =>
    {
        var platform = ((string)AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES")!).Split(Path.PathSeparator);
        return platform.Concat(Directory.GetFiles(AppContext.BaseDirectory, "*.dll"))
            .Distinct(StringComparer.Ordinal)
            .Select(p => (Path.GetFileNameWithoutExtension(p), (MetadataReference)MetadataReference.CreateFromFile(p)))
            .ToArray();
    });

    internal static readonly Lazy<(CSharpCompilation Infrastructure, IReadOnlyList<CSharpCompilation> Dependents)>
        RealTreeInfrastructureAndDependents = new(() =>
        {
            var src = RealSrcRoot ?? throw new InvalidOperationException("Cluckwork.slnx not found");
            var infrastructure = RealTreeProjectCompilation(SemanticProject);
            var dependents = ProjectsReferencing(src, SemanticProject)
                .Select(RealTreeProjectCompilation)
                .ToList();
            return (infrastructure, dependents);
        });

    internal static readonly Lazy<ImmutableArray<Diagnostic>> RealTreeInfrastructureErrors = new(() =>
    {
        var infra = RealTreeInfrastructureAndDependents.Value.Infrastructure;
        var declarationErrors = infra.GetDeclarationDiagnostics()
            .Where(d => d.Severity == DiagnosticSeverity.Error);
        var treeErrors = infra.SyntaxTrees
            .AsParallel()
            .SelectMany(tree => SemanticModelFor(infra, tree).GetDiagnostics()
                .Where(d => d.Severity == DiagnosticSeverity.Error))
            .ToList();
        return declarationErrors.Concat(treeErrors)
            .DistinctBy(d => (d.Id, d.Location.SourceTree?.FilePath, d.Location.SourceSpan))
            .ToImmutableArray();
    });

    internal static bool IsRealSrcRoot(string srcRoot) =>
        RealSrcRoot is not null && string.Equals(Path.GetFullPath(srcRoot), RealSrcRoot, StringComparison.Ordinal);

    internal static SemanticModel SemanticModelFor(Compilation compilation, SyntaxTree tree) =>
        compilation is CSharpCompilation cs && RealSrcSemanticModels.TryGetValue(cs, out var models)
            ? models.GetOrAdd(tree, t => new Lazy<SemanticModel>(() => cs.GetSemanticModel(t))).Value
            : compilation.GetSemanticModel(tree);

    internal static CSharpCompilation RealTreeProjectCompilation(string project) =>
        RealSrcCompilations.GetOrAdd(project, static name => new Lazy<CSharpCompilation>(() =>
        {
            var src = RealSrcRoot ?? throw new InvalidOperationException("Cluckwork.slnx not found");
            var trees = GuardScanner.EnumerateSourceFiles(Path.Combine(src, name)).Select(Parse);
            CSharpCompilation compilation;
            if (RealInfrastructureDependents.Value.Contains(name))
            {
                var infrastructure = RealTreeProjectCompilation(SemanticProject);
                compilation = Compile(name, trees, ImplicitUsings + WebImplicitUsings,
                    ReferencesExcluding(name, SemanticProject).Append(infrastructure.ToMetadataReference()));
            }
            else
            {
                var usings = name == "Cluckwork.Api" ? ImplicitUsings + WebImplicitUsings : ImplicitUsings;
                compilation = Compile(name, trees, usings, References(name));
            }

            RealSrcSemanticModels.TryAdd(compilation, new());
            return compilation;
        })).Value;

    internal static (CSharpCompilation Infrastructure, IReadOnlyList<CSharpCompilation> Dependents)
        VerifiedRealTreeInfrastructureAndDependents()
    {
        var errors = RealTreeInfrastructureErrors.Value.Take(5).ToList();
        Assert.True(errors.Count == 0,
            "the Infrastructure compile has errors, so names would bind to nothing:\n" + string.Join("\n", errors));
        return RealTreeInfrastructureAndDependents.Value;
    }

    internal static readonly Lazy<IModel> RealModel = new(() =>
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql("Host=localhost;Database=unreachable;Username=unreachable;Password=unreachable")
            .EnableServiceProviderCaching(false).Options;
        using var context = new AppDbContext(options, new TenantContext(), new FlockScope());
        return context.Model;
    });

    // Entity CLR type -> every table it maps to, from the real model, so a read is classified by the
    // table's owner rather than the entity's namespace (UserRoleAssignment is the counterexample).
    private static readonly Lazy<IReadOnlyDictionary<string, string[]>> EntityTables = new(() =>
        RealModel.Value.GetEntityTypes()
            .Where(e => !e.HasSharedClrType && !e.IsOwned())
            .ToDictionary(e => ClrKey(e.ClrType), e => QueriedTables(e).Distinct(StringComparer.Ordinal).ToArray(),
                StringComparer.Ordinal));

    // A query of a set also loads its owned values and, for a base type, its derived types,
    // and EF joins their tables when they are mapped apart from the principal's.
    internal static IEnumerable<string> QueriedTables(IEntityType entity) =>
        TableOwnerScanner.TableStoreObjects(entity).Select(t => TableOwnerScanner.Qualify(t.Name, t.Schema))
            .Concat(entity.GetNavigations().Where(n => n.ForeignKey.IsOwnership && !n.IsOnDependent)
                .SelectMany(n => QueriedTables(n.TargetEntityType)))
            .Concat(entity.GetDirectlyDerivedTypes().SelectMany(QueriedTables));

    public static CompatibilityExceptionReport Scan(string srcRoot, ModuleLedger ledger)
    {
        var srcFull = Path.GetFullPath(srcRoot);
        var repoRoot = Path.GetDirectoryName(srcFull)!;
        var registryErrors = new List<string>(ledger.RegistryErrors);
        var index = ModuleLedgerScanner.BuildNamespaceIndex(ledger, registryErrors);
        var contracted = ledger.Owners.Where(o => o.Contract.Count > 0)
            .ToDictionary(o => o.Name, StringComparer.Ordinal);
        var tableOwners = TableOwnerScanner.Scan(RealModel.Value, ledger).Owners;
        ValidateRows(ledger, contracted, tableOwners, registryErrors);

        string? OwnerOf(INamespaceSymbol ns) =>
            ModuleLedgerScanner.Resolve(index, ns.ToDisplayString(), declared: true)?.Owner;

        var isRealSrc = IsRealSrcRoot(srcFull);
        CSharpCompilation compilation;
        List<string> compileErrors;
        List<CSharpCompilation> lenient;
        int compiledFileCount;
        if (isRealSrc)
        {
            var (infrastructure, dependents) = RealTreeInfrastructureAndDependents.Value;
            compilation = infrastructure;
            compiledFileCount = compilation.SyntaxTrees.Count(t => t.FilePath.Length > 0);
            compileErrors = RealTreeInfrastructureErrors.Value
                .Select(d => $"{Relative(repoRoot, d.Location.SourceTree?.FilePath ?? "")}:{Line(d.Location)}: {d.Id} {d.GetMessage()}")
                .ToList();
            lenient = [.. dependents];
        }
        else
        {
            var files = GuardScanner.EnumerateSourceFiles(Path.Combine(srcFull, SemanticProject));
            compiledFileCount = files.Count;
            compilation = Compile(SemanticProject, files.Select(Parse), ImplicitUsings, References(SemanticProject));
            compileErrors = compilation.GetDiagnostics()
                .Where(d => d.Severity == DiagnosticSeverity.Error)
                .Select(d => $"{Relative(repoRoot, d.Location.SourceTree?.FilePath ?? "")}:{Line(d.Location)}: {d.Id} {d.GetMessage()}")
                .ToList();
            lenient = ProjectsReferencing(srcFull, SemanticProject)
                .Select(p => Compile(p, GuardScanner.EnumerateSourceFiles(Path.Combine(srcFull, p)).Select(Parse),
                    ImplicitUsings + WebImplicitUsings, ReferencesExcluding(p, SemanticProject).Append(compilation.ToMetadataReference())))
                .ToList();
        }

        var entityTables = EntityTables.Value;
        var allTrees = lenient.Prepend(compilation)
            .SelectMany(current => current.SyntaxTrees.Where(t => t.FilePath.Length > 0).Select(tree => (Current: current, Tree: tree)))
            .ToList();

        (List<DbSetRead> Reads, List<string> Unresolved, List<string> Guarded) ScanTree((CSharpCompilation Current, SyntaxTree Tree) item)
        {
            var model = SemanticModelFor(item.Current, item.Tree);
            var file = Relative(repoRoot, item.Tree.FilePath);
            var treeReads = new List<DbSetRead>();
            var treeUnresolved = new List<string>();
            var treeGuarded = new List<string>();
            foreach (var expression in item.Tree.GetRoot().DescendantNodes().OfType<ExpressionSyntax>())
            {
                if (expression is not (MemberAccessExpressionSyntax or InvocationExpressionSyntax or IdentifierNameSyntax)
                    || model.GetTypeInfo(expression).Type is not INamedTypeSymbol { TypeArguments: [var entity] } type
                    || !IsDbSet(type))
                {
                    continue;
                }

                var member = EnclosingMember(model, expression);
                var symbol = member is INamedTypeSymbol named ? Key(named) : $"{Key(member.ContainingType)}.{member.Name}";
                var location = $"{symbol} at {file}:{Line(expression.GetLocation())}";
                if (entity is not INamedTypeSymbol namedEntity)
                {
                    treeUnresolved.Add($"{location} obtains DbSet<{entity.Name}> of a type parameter, so the walk " +
                        "cannot tell which table it reads; obtain the set with a concrete entity type");
                    continue;
                }

                if (!entityTables.TryGetValue(Key(namedEntity), out var tables))
                {
                    treeUnresolved.Add($"{location} obtains DbSet<{Key(namedEntity)}>, " +
                        "which maps to no table in AppDbContext's model");
                    continue;
                }

                foreach (var table in tables)
                {
                    if (!tableOwners.TryGetValue(table, out var module) || !contracted.ContainsKey(module))
                    {
                        continue;
                    }

                    if (member is IPropertySymbol property && IsDbSet(property.Type))
                    {
                        treeGuarded.Add(property.Name);
                    }

                    treeReads.Add(new DbSetRead(symbol, module, table, Allowance(member, module, expression), file,
                        Line(expression.GetLocation())));
                }
            }

            return (treeReads, treeUnresolved, treeGuarded);
        }

        var treeResults = isRealSrc
            ? allTrees.AsParallel().AsOrdered().Select(ScanTree).ToList()
            : allTrees.Select(ScanTree).ToList();

        var reads = new List<DbSetRead>();
        var unresolved = new List<string>();
        var guardedProperties = new HashSet<string>(StringComparer.Ordinal);
        foreach (var result in treeResults)
        {
            reads.AddRange(result.Reads);
            unresolved.AddRange(result.Unresolved);
            guardedProperties.UnionWith(result.Guarded);
        }

        // A name a lenient project cannot bind might be a guarded read the walk cannot see.
        var lenientTrees = lenient
            .SelectMany(current => current.SyntaxTrees.Where(t => t.FilePath.Length > 0).Select(tree => (Current: current, Tree: tree)))
            .ToList();

        List<string> ScanLenientTree((CSharpCompilation Current, SyntaxTree Tree) item)
        {
            var model = SemanticModelFor(item.Current, item.Tree);
            var hits = new List<string>();
            foreach (var node in item.Tree.GetRoot().DescendantNodes().OfType<SimpleNameSyntax>())
            {
                var candidate = node is GenericNameSyntax { Identifier.ValueText: "Set" }
                    || (node.Parent is MemberAccessExpressionSyntax access && access.Name == node
                        && guardedProperties.Contains(node.Identifier.ValueText));
                if (candidate && model.GetSymbolInfo(node).Symbol is null)
                {
                    hits.Add($"{SyntacticKey(node)} at {Relative(repoRoot, item.Tree.FilePath)}:{Line(node.GetLocation())}: " +
                        $"'{node}' does not bind in {item.Current.AssemblyName}, so it could be a DbSet read the walk cannot classify");
                }
            }

            return hits;
        }

        unresolved.AddRange(isRealSrc
            ? lenientTrees.AsParallel().AsOrdered().SelectMany(ScanLenientTree)
            : lenientTrees.SelectMany(ScanLenientTree));


        var distinct = reads
            .GroupBy(r => (r.Symbol, r.Reaches, r.Table))
            .Select(g => g.OrderBy(r => r.Allowance == Registered ? 0 : 1)
                .ThenBy(r => r.File, StringComparer.Ordinal).ThenBy(r => r.Line).First())
            .OrderBy(r => r.Symbol, StringComparer.Ordinal).ThenBy(r => r.Reaches, StringComparer.Ordinal)
            .ThenBy(r => r.Table, StringComparer.Ordinal)
            .ToList();
        var registered = distinct.Where(r => r.Allowance == Registered).ToList();
        var rows = ledger.CompatibilityExceptions.GroupBy(e => (e.Symbol, e.Reaches))
            .ToDictionary(g => g.Key, g => g.First());
        var undeclared = registered.Where(r => !rows.ContainsKey((r.Symbol, r.Reaches))).ToList();
        var unlisted = registered.Where(r => rows.TryGetValue((r.Symbol, r.Reaches), out var row)
            && !row.Tables.Contains(r.Table, StringComparer.Ordinal)).ToList();

        var stale = new List<string>();
        foreach (var row in ledger.CompatibilityExceptions)
        {
            var read = registered.Where(r => r.Symbol == row.Symbol && r.Reaches == row.Reaches)
                .Select(r => r.Table).ToHashSet(StringComparer.Ordinal);
            if (read.Count == 0)
            {
                stale.Add($"stale compatibility exception {row.Symbol} -> {row.Reaches}: no member by that key reads " +
                    $"{row.Reaches}'s tables any more, so delete the row (its trigger was {row.DeleteWhen})");
                continue;
            }

            stale.AddRange(row.Tables.Where(t => !read.Contains(t)).Select(t =>
                $"stale table '{t}' in compatibility exception {row.Symbol} -> {row.Reaches}: the member no longer reads it"));
        }

        return new CompatibilityExceptionReport(distinct, undeclared, unlisted, stale, unresolved.Distinct().ToList(), compileErrors,
            registryErrors, compiledFileCount);

        string Allowance(ISymbol member, string module, ExpressionSyntax expression)
        {
            var type = member as INamedTypeSymbol ?? member.ContainingType;
            var outermost = type;
            while (outermost.ContainingType is { } parent)
            {
                outermost = parent;
            }

            var owner = OwnerOf(outermost.ContainingNamespace);
            if (owner == module)
            {
                return OwnModule;
            }

            if (ledger.Edges.Any(e => e.From == owner && e.To == module && e.Symbols.Contains(Key(outermost), StringComparer.Ordinal)))
            {
                return DeclaredEdge;
            }

            return member is IPropertySymbol property && IsDbSet(property.Type) && DerivesFromDbContext(type)
                && expression is InvocationExpressionSyntax { Expression: GenericNameSyntax { Identifier.ValueText: "Set" }, ArgumentList.Arguments.Count: 0 }
                && expression.Parent is ArrowExpressionClauseSyntax
                ? DbSetDeclaration
                : Registered;
        }
    }

    public static IReadOnlyList<string> Evaluate(CompatibilityExceptionReport report)
    {
        var failures = new List<string>();
        failures.AddRange(report.RegistryErrors.Select(e => $"registry: {e}"));
        failures.AddRange(report.CompileErrors.Select(e =>
            $"compile: {e} — the semantic walk cannot bind {SemanticProject}, so it would miss reads"));
        failures.AddRange(report.Unresolved.Select(e => $"unresolved: {e}"));
        failures.AddRange(report.Undeclared.GroupBy(r => (r.Symbol, r.Reaches)).Select(g =>
            $"undeclared compatibility exception {g.Key.Symbol} -> {g.Key.Reaches} at {g.First().File}:{g.First().Line}. " +
            "Read through the module's contract, or add this row to RealModuleLedger.CompatibilityExceptions and fill in " +
            $"owner, reason and deleteWhen:\nnew({RealModuleLedger.Quote(g.Key.Symbol)}, {RealModuleLedger.Quote(g.Key.Reaches)}, " +
            $"{RealModuleLedger.List(g.Select(r => r.Table))}, \"\", \"\", \"#\"),"));
        failures.AddRange(report.UnlistedTables.Select(r =>
            $"compatibility exception {r.Symbol} -> {r.Reaches} reads table '{r.Table}' at {r.File}:{r.Line}, which its " +
            "row does not name. Read it through the contract, or add the table and say why in the row's reason"));
        failures.AddRange(report.Stale);
        return failures;
    }

    private static void ValidateRows(ModuleLedger ledger, IReadOnlyDictionary<string, OwnerDefinition> contracted,
        IReadOnlyDictionary<string, string> tableOwners, List<string> errors)
    {
        var owners = ledger.Owners.Select(o => o.Name).ToHashSet(StringComparer.Ordinal);
        foreach (var row in ledger.CompatibilityExceptions)
        {
            if (!string.IsNullOrWhiteSpace(row.Reaches) && !contracted.ContainsKey(row.Reaches))
            {
                errors.Add($"compatibilityExceptions row '{row.Symbol}' reaches '{row.Reaches}', which declares no " +
                    "contract — only a contracted module's tables are guarded");
            }

            if (!string.IsNullOrWhiteSpace(row.Owner) && !owners.Contains(row.Owner))
            {
                errors.Add($"compatibilityExceptions row '{row.Symbol}' has unknown owner '{row.Owner}'");
            }

            foreach (var table in row.Tables.Where(t => tableOwners.GetValueOrDefault(t) != row.Reaches))
            {
                errors.Add($"compatibilityExceptions row '{row.Symbol}' names table '{table}', whose table owner " +
                    $"is not {row.Reaches}");
            }
        }
    }

    internal static SyntaxTree Parse(string file)
    {
        if (RealSrcPrefix is not null)
        {
            var full = Path.GetFullPath(file);
            if (full.StartsWith(RealSrcPrefix, StringComparison.Ordinal))
            {
                return RealSrcTrees.GetOrAdd(full,
                    static path => CSharpSyntaxTree.ParseText(File.ReadAllText(path), ModuleLedgerScanner.ParseOptions, path));
            }
        }

        return CSharpSyntaxTree.ParseText(File.ReadAllText(file), ModuleLedgerScanner.ParseOptions, file);
    }

    internal static CSharpCompilation Compile(string assembly, IEnumerable<SyntaxTree> trees, string implicitUsings,
        IEnumerable<MetadataReference> references) =>
        CSharpCompilation.Create(assembly,
            trees.Append(CSharpSyntaxTree.ParseText(implicitUsings, ModuleLedgerScanner.ParseOptions)),
            references,
            new CSharpCompilationOptions(OutputKind.DynamicallyLinkedLibrary, nullableContextOptions: NullableContextOptions.Enable));

    internal static IEnumerable<string> ProjectsReferencing(string srcFull, string target)
    {
        var references = Directory.EnumerateDirectories(srcFull)
            .Select(Path.GetFileName)
            .OfType<string>()
            .Where(p => File.Exists(Path.Combine(srcFull, p, p + ".csproj")))
            .ToDictionary(p => p, p => XDocument.Load(Path.Combine(srcFull, p, p + ".csproj"))
                .Descendants("ProjectReference")
                .Select(r => Path.GetFileNameWithoutExtension(r.Attribute("Include")?.Value.Replace('\\', '/') ?? ""))
                .ToList(), StringComparer.Ordinal);

        bool Reaches(string project, HashSet<string> seen) =>
            seen.Add(project) && references.TryGetValue(project, out var direct)
            && direct.Any(d => d == target || Reaches(d, seen));

        return references.Keys.Where(p => Reaches(p, [])).OrderBy(p => p, StringComparer.Ordinal).ToList();
    }

    private static ISymbol EnclosingMember(SemanticModel model, SyntaxNode node)
    {
        var symbol = model.GetEnclosingSymbol(node.SpanStart)!;
        while (symbol is IMethodSymbol { MethodKind: MethodKind.AnonymousFunction or MethodKind.LocalFunction })
        {
            symbol = symbol.ContainingSymbol;
        }

        return symbol is IMethodSymbol { AssociatedSymbol: { } associated } ? associated : symbol;
    }

    private static bool IsDbSet(ITypeSymbol type) => type.OriginalDefinition.ToDisplayString() == DbSetDefinition;

    private static bool DerivesFromDbContext(INamedTypeSymbol type)
    {
        for (var current = type.BaseType; current is not null; current = current.BaseType)
        {
            if (current.ToDisplayString() == "Microsoft.EntityFrameworkCore.DbContext")
            {
                return true;
            }
        }

        return false;
    }

    private static string SyntacticKey(SyntaxNode node)
    {
        var types = node.Ancestors().OfType<BaseTypeDeclarationSyntax>().Reverse().Select(t => t.Identifier.ValueText);
        var member = node.Ancestors().FirstOrDefault(a => a is MemberDeclarationSyntax and not BaseTypeDeclarationSyntax) switch
        {
            MethodDeclarationSyntax method => method.Identifier.ValueText,
            ConstructorDeclarationSyntax => ".ctor",
            PropertyDeclarationSyntax property => property.Identifier.ValueText,
            FieldDeclarationSyntax field => field.Declaration.Variables[0].Identifier.ValueText,
            _ => null,
        };
        var type = string.Join(".", types.Prepend(ModuleLedgerScanner.NamespaceOf(node, "<global>")));
        return member is null ? type : $"{type}.{member}";
    }

    internal static IEnumerable<MetadataReference> References(string compiled) =>
        AllMetadataReferences.Value
            .Where(r => !string.Equals(r.AssemblyName, compiled, StringComparison.Ordinal))
            .Select(r => r.Reference);

    private static IEnumerable<MetadataReference> ReferencesExcluding(string first, string second) =>
        AllMetadataReferences.Value
            .Where(r => !string.Equals(r.AssemblyName, first, StringComparison.Ordinal)
                && !string.Equals(r.AssemblyName, second, StringComparison.Ordinal))
            .Select(r => r.Reference);

    private static string Key(INamedTypeSymbol type) => type.ToDisplayString(TypeFormat);

    private static string ClrKey(Type type) => type.IsGenericType
        ? $"{(type.DeclaringType is { } outer ? ClrKey(outer) : type.Namespace)}.{type.Name[..type.Name.IndexOf('`')]}" +
          $"<{string.Join(", ", type.GetGenericArguments().Select(ClrKey))}>"
        : type.FullName!.Replace('+', '.');

    private static int Line(Location location) => location.GetLineSpan().StartLinePosition.Line + 1;

    private static string Relative(string root, string file) => Path.GetRelativePath(root, file).Replace('\\', '/');
}
