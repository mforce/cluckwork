using Cluckwork.Analyzers;
using Cluckwork.Application.Tests.TenantBypass;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace Cluckwork.Application.Tests.Architecture;

// Three ceilings on the shape of a type in src/, each counted from the compiler's declared symbols: the parameters of
// a non-record class's widest constructor (a primary constructor included); an interface's members (ordinary methods,
// properties and events), its own and those of every interface it inherits that this repo declares, each counted
// once; and the files a type is declared across. #1465 grew IIdentityProvider, IdentityProvider's and AccessModule's
// constructors and IdentityProvider's partial files until an external review found them. A type already over a
// ceiling is listed at its exact count: a count above or below its row fails, so a shrink lowers the row and the
// ratchet never creeps back, and a row at or under the ceiling fails until it is deleted.
//
// Excluded, by design: migrations (each is one generated type across a migration and its Designer file); records,
// which are data carriers here (no record takes a service; the few explicit record constructors take 1 to 3
// parameters); and structs, since no service is a struct. A file-local type is keyed by its file as well, because two
// files may each declare one of the same name.
public sealed class TypeShapeRatchetTests
{
    // The maintainer's ceilings (2026-11-29); moving one needs the maintainer.
    private const int MaxConstructorParameters = 8;
    private const int MaxInterfaceMembers = 10;
    private const int MaxFilesPerType = 1;

    // Fails a walk that silently excludes a project; 526 classes, 86 interfaces and 968 types on 2026-11-29.
    private const int ClassFloor = 400;
    private const int InterfaceFloor = 60;
    private const int TypeFloor = 800;

    // "<assembly>: <type>" → its count when listed.
    private static readonly Dictionary<string, int> LegacyConstructors = new(StringComparer.Ordinal)
    {
        ["Cluckwork.Application: Cluckwork.Application.Modules.Commerce.Sales.CommerceModule"] = 20,
        ["Cluckwork.Application: Cluckwork.Application.Modules.Commerce.Sales.ConfirmSale.ConfirmSaleHandler"] = 10,
        ["Cluckwork.Application: Cluckwork.Application.Modules.EggOperations.DailyEntries.AdjustDailyEntry.AdjustDailyEntryHandler"] = 9,
        ["Cluckwork.Application: Cluckwork.Application.Modules.EggOperations.DailyEntries.SubmitDailyEntry.SubmitDailyEntryHandler"] = 10,
        ["Cluckwork.Application: Cluckwork.Application.Modules.EggOperations.DailyEntries.VoidDailyEntry.VoidDailyEntryHandler"] = 9,
        ["Cluckwork.Application: Cluckwork.Application.Modules.EggOperations.Eggs.EggOperationsModule"] = 13,
        ["Cluckwork.Application: Cluckwork.Application.Modules.Farm.Accounts.FarmModule"] = 9,
        ["Cluckwork.Application: Cluckwork.Application.Modules.GeneralInventory.Inventory.InventoryModule"] = 13,
        ["Cluckwork.Application: Cluckwork.Application.Modules.GeneralInventory.Inventory.RecordFeedUsage.RecordFeedUsageHandler"] = 11,
        ["Cluckwork.Infrastructure: Cluckwork.Infrastructure.Jobs.DurableJobWorker"] = 11,
        ["Cluckwork.Infrastructure: Cluckwork.Infrastructure.Modules.Access.Identity.AccessModule"] = 24,
        ["Cluckwork.Infrastructure: Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider"] = 19,
        ["Cluckwork.Infrastructure: Cluckwork.Infrastructure.Modules.Access.Identity.PasskeyCredentials"] = 10,
        ["Cluckwork.Infrastructure: Cluckwork.Infrastructure.Modules.Access.Identity.StepUpGrantService"] = 9,
        ["Cluckwork.Infrastructure: Cluckwork.Infrastructure.Persistence.DemoDataSeeder"] = 13,
        ["Cluckwork.Infrastructure: Cluckwork.Infrastructure.Persistence.SimulationDataSeeder"] = 24,
    };

    private static readonly Dictionary<string, int> LegacyInterfaces = new(StringComparer.Ordinal)
    {
        ["Cluckwork.Application: Cluckwork.Application.Modules.Access.Contracts.IAccessModule"] = 44,
        ["Cluckwork.Application: Cluckwork.Application.Modules.Access.Users.IIdentityProvider"] = 28,
        ["Cluckwork.Application: Cluckwork.Application.Modules.Commerce.Contracts.ICommerceModule"] = 27,
        ["Cluckwork.Application: Cluckwork.Application.Modules.EggOperations.Contracts.IEggOperationsModule"] = 18,
        ["Cluckwork.Application: Cluckwork.Application.Modules.Farm.Contracts.IFarmModule"] = 15,
        ["Cluckwork.Application: Cluckwork.Application.Modules.GeneralInventory.Contracts.IInventoryModule"] = 14,
        ["Cluckwork.Infrastructure: Cluckwork.Infrastructure.Modules.Access.Identity.IPasskeyCredentials"] = 14,
    };

    private static readonly Dictionary<string, int> LegacyFiles = new(StringComparer.Ordinal)
    {
        ["Cluckwork.Api: Cluckwork.Api.Modules.Access.Auth.AuthEndpoints"] = 7,
        ["Cluckwork.Api: Cluckwork.Api.Modules.Access.Users.UserEndpoints"] = 2,
        ["Cluckwork.Domain: Cluckwork.Domain.Modules.Farm.Media.ImageSanitizer"] = 5,
        ["Cluckwork.Infrastructure: Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider"] = 13,
        ["Cluckwork.Infrastructure: Cluckwork.Infrastructure.Modules.Access.Identity.TwoFactorCredentials"] = 4,
        ["Cluckwork.Infrastructure: Cluckwork.Infrastructure.Modules.Insights.Repositories.ReportQueries"] = 2,
        ["Cluckwork.Infrastructure: Cluckwork.Infrastructure.Persistence.SimulationDataSeeder"] = 10,
    };

    internal sealed record TypeShape(int? ConstructorParameters, int? InterfaceMembers, int Files);

    // The migrations tree, as FileSizeLimitTests excludes it; a folder named Migrations anywhere else is walked.
    private const string MigrationsTree = "Cluckwork.Infrastructure/Persistence/Migrations/";

    // Each src/ project compiled from source, with the web implicit usings for Api. The test project does not
    // reference Api's or AppHost's packages, so an interface base from one of those packages does not resolve and is not
    // counted: inherited members are counted only for bases the walk resolves, which every interface of this repo is.
    private static readonly Lazy<IReadOnlyList<Compilation>> Compilations = new(() =>
    {
        var src = Path.Combine(GuardScanner.FindRepoRoot(AppContext.BaseDirectory)
            ?? throw new InvalidOperationException("Cluckwork.slnx not found"), "src");
        return Directory.EnumerateDirectories(src).Select(Path.GetFileName).OfType<string>()
            .Where(p => File.Exists(Path.Combine(src, p, p + ".csproj")))
            .AsParallel()
            .Select(project => (Compilation)CompatibilityExceptionScanner.Compile(project,
                GuardScanner.EnumerateSourceFiles(Path.Combine(src, project))
                    .Where(f => !IsMigration(Path.GetRelativePath(src, f).Replace('\\', '/')))
                    .Select(CompatibilityExceptionScanner.Parse),
                CompatibilityExceptionScanner.ImplicitUsings + (project == "Cluckwork.Api" ? CompatibilityExceptionScanner.WebImplicitUsings : ""),
                CompatibilityExceptionScanner.References(project)))
            .ToList();
    });

    private static readonly Lazy<Dictionary<string, TypeShape>> RealTree = new(() =>
    {
        var src = Path.Combine(GuardScanner.FindRepoRoot(AppContext.BaseDirectory)!, "src");
        return Compilations.Value.SelectMany(c => Shapes(src, c)).ToDictionary(StringComparer.Ordinal);
    });

    [Theory]
    [InlineData("Cluckwork.Infrastructure/Persistence/Migrations/20250101000000_Init.cs", true)]
    [InlineData("Cluckwork.Infrastructure/Persistence/Migrations/AppDbContextModelSnapshot.cs", true)]
    [InlineData("Cluckwork.Api/Migrations/20250101000000_Handler.cs", false)]
    public void OnlyTheMigrationsTree_IsExcluded(string path, bool excluded) => Assert.Equal(excluded, IsMigration(path));

    private static bool IsMigration(string relativePath) => relativePath.StartsWith(MigrationsTree, StringComparison.Ordinal);

    [Fact]
    public void EveryClassConstructor_StaysWithinTheParameterCeiling()
    {
        var classes = RealTree.Value.Where(t => t.Value.ConstructorParameters is not null).ToDictionary(t => t.Key, t => t.Value.ConstructorParameters!.Value);
        Assert.True(classes.Count >= ClassFloor, $"Walked {classes.Count} classes, below the floor of {ClassFloor}; a project is missing.");
        AssertWithin(Evaluate("parameters on its widest constructor", MaxConstructorParameters, classes, LegacyConstructors,
            type => Advice("constructor", type)));
    }

    [Fact]
    public void EveryInterface_StaysWithinTheMemberCeiling()
    {
        var interfaces = RealTree.Value.Where(t => t.Value.InterfaceMembers is not null).ToDictionary(t => t.Key, t => t.Value.InterfaceMembers!.Value);
        Assert.True(interfaces.Count >= InterfaceFloor, $"Walked {interfaces.Count} interfaces, below the floor of {InterfaceFloor}; a project is missing.");
        AssertWithin(Evaluate("members (methods, properties, events), its own and inherited", MaxInterfaceMembers, interfaces, LegacyInterfaces,
            type => Advice("interface", type)));
    }

    [Fact]
    public void EveryType_StaysWithinTheFileCeiling()
    {
        Assert.True(RealTree.Value.Count >= TypeFloor, $"Walked {RealTree.Value.Count} types, below the floor of {TypeFloor}; a project is missing.");
        AssertWithin(Evaluate("files declaring it", MaxFilesPerType, RealTree.Value.ToDictionary(t => t.Key, t => t.Value.Files), LegacyFiles,
            type => Advice("files", type)));
    }

    [Fact]
    public void Shapes_CountsWhatEachTypeDeclares()
    {
        var shapes = Shapes("/fixture", CSharpCompilation.Create("Fixture",
        [
            CSharpSyntaxTree.ParseText("""
                public sealed class Primary(int a, int b, int c) { public Primary(int a) : this(a, a, a) { } }
                public class Widest { public Widest() { } public Widest(int a, int b) { } static Widest() { } }
                public sealed record Data(int A, int B, int C, int D);
                public interface IBase { void Inherited(); }
                public interface IOwn : IBase { int P { get; set; } event System.Action E; void M(); void M(int x); int this[int i] { get; } }
                public partial class Split { public Split(int a) { } }
                public static class Static { }
                """, path: "/fixture/A.cs"),
            CSharpSyntaxTree.ParseText("public partial class Split { public class Nested { } }", path: "/fixture/B.cs"),
            CSharpSyntaxTree.ParseText("""
                namespace Cluckwork.Fixture;
                public interface IPart1 { void A(); void B(); }
                public interface IPart2 : IPart1 { void C(); }
                public interface ICombined : IPart1, IPart2 { void D(); new void A(); }
                file sealed class Local(int a) { }
                """, path: "/fixture/C.cs"),
            CSharpSyntaxTree.ParseText("namespace Cluckwork.Fixture; file sealed class Local(int a, int b) { }", path: "/fixture/D.cs"),
        ])).ToDictionary(StringComparer.Ordinal);

        Assert.Equal(new TypeShape(3, null, 1), shapes["Fixture: Primary"]);
        Assert.Equal(new TypeShape(2, null, 1), shapes["Fixture: Widest"]);
        Assert.Equal(new TypeShape(null, null, 1), shapes["Fixture: Data"]);
        Assert.Equal(new TypeShape(null, 5, 1), shapes["Fixture: IOwn"]);
        Assert.Equal(new TypeShape(1, null, 2), shapes["Fixture: Split"]);
        Assert.Equal(new TypeShape(0, null, 1), shapes["Fixture: Split.Nested"]);
        Assert.Equal(new TypeShape(0, null, 1), shapes["Fixture: Static"]);
        Assert.Equal(new TypeShape(null, 5, 1), shapes["Fixture: Cluckwork.Fixture.ICombined"]);
        Assert.Equal(new TypeShape(1, null, 1), shapes["Fixture: <file>:C.cs:Cluckwork.Fixture.Local"]);
        Assert.Equal(new TypeShape(2, null, 1), shapes["Fixture: <file>:D.cs:Cluckwork.Fixture.Local"]);
    }

    [Fact]
    public void Evaluate_FailsGrowthShrinkReturnAndStaleRows_AndANewTypeOverTheCeiling()
    {
        var failures = Evaluate("parameters", 8, new Dictionary<string, int>
        {
            ["New"] = 9, ["Fine"] = 8, ["Grew"] = 13, ["Shrank"] = 11, ["Back"] = 8, ["AtCeiling"] = 8, ["Held"] = 12,
        }, new Dictionary<string, int> { ["Grew"] = 12, ["Shrank"] = 12, ["Back"] = 9, ["AtCeiling"] = 8, ["Held"] = 12, ["Gone"] = 10 }, _ => "advice");

        Assert.Equal(["AtCeiling", "Back", "Gone", "Grew", "New", "Shrank"], failures.Select(f => f[..f.IndexOf(':')]).Order(StringComparer.Ordinal));
    }

    // Every class, struct, interface and record declared, keyed by assembly and display name, and a file-local type by
    // its file relative to root too. A second key for one name throws in ToDictionary, so a key never stands for two
    // types.
    internal static IEnumerable<KeyValuePair<string, TypeShape>> Shapes(string root, Compilation compilation)
    {
        var seen = new HashSet<INamedTypeSymbol>(SymbolEqualityComparer.Default);
        foreach (var tree in compilation.SyntaxTrees.Where(t => t.FilePath.Length > 0))
        {
            var model = compilation.GetSemanticModel(tree);
            foreach (var declaration in tree.GetRoot().DescendantNodes().OfType<TypeDeclarationSyntax>())
            {
                if (model.GetDeclaredSymbol(declaration) is not INamedTypeSymbol type || !seen.Add(type))
                    continue;
                var constructor = type is { TypeKind: TypeKind.Class, IsRecord: false }
                    ? type.InstanceConstructors.Select(c => c.Parameters.Length).DefaultIfEmpty(0).Max()
                    : (int?)null;
                var members = type.TypeKind == TypeKind.Interface
                    ? type.AllInterfaces.Where(i => i.ContainingNamespace.ToDisplayString().StartsWith("Cluckwork", StringComparison.Ordinal))
                        .Prepend(type).SelectMany(i => i.GetMembers())
                        .Where(m => m is IPropertySymbol or IEventSymbol or IMethodSymbol { MethodKind: MethodKind.Ordinary })
                        .Distinct(SymbolEqualityComparer.Default).Count()
                    : (int?)null;
                var files = type.DeclaringSyntaxReferences.Select(r => r.SyntaxTree.FilePath).Distinct(StringComparer.Ordinal).Count();
                var file = type.IsFileLocal ? $"<file>:{Path.GetRelativePath(root, tree.FilePath).Replace('\\', '/')}:" : "";
                yield return new($"{compilation.AssemblyName}: {file}{type.ToDisplayString()}", new TypeShape(constructor, members, files));
            }
        }
    }

    // The way out a failure names, by what the type is: a module contract (ModuleContracts.OwnerOf, the rule every
    // guard reads) grows by a new contract beside it, any other interface by a new interface beside it in its module,
    // an endpoints class by a new endpoints class, any other type by a new type that takes the new responsibility.
    // Only a worker who believes the type should grow anyway takes the decision to the maintainer.
    internal static string Advice(string kind, string type)
    {
        var name = type[(type.IndexOf(": ", StringComparison.Ordinal) + 2)..];
        var way = kind switch
        {
            "constructor" => "Move the new responsibility into a new class that takes the new dependency. Do not wrap dependencies in a " +
                "parameter object or inject a service locator (IServiceProvider) to get under the number.",
            "interface" when ModuleContracts.OwnerOf(name[..Math.Max(0, name.LastIndexOf('.'))], false) is not null =>
                "Put the new members on a new small contract interface in the module's Contracts folder, as IAccessOperations sits beside IAccessModule.",
            "interface" => "Put the new members on a new small interface beside this one, in the same module; moving a type into a " +
                "Contracts folder is a reviewed policy change.",
            "files" when type.StartsWith("Cluckwork.Api: ", StringComparison.Ordinal) && name.EndsWith("Endpoints", StringComparison.Ordinal) =>
                "Put new endpoints in a new endpoints class.",
            "files" => "Move the new responsibility into a new type.",
            _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, null),
        };
        var trick = kind switch
        {
            "interface" => " Do not move members into another interface it inherits to get under the number: inherited members count.",
            "files" => " Do not move code into a base class or a helper type only to get under the number.",
            _ => "",
        };
        return way + trick + " If you believe this type should grow instead, take the decision to the maintainer.";
    }

    [Theory]
    [InlineData("constructor", "Cluckwork.Infrastructure: Cluckwork.Infrastructure.Modules.Access.Identity.AccessModule", "a new class that takes the new dependency")]
    [InlineData("interface", "Cluckwork.Application: Cluckwork.Application.Modules.Access.Contracts.IAccessModule", "a new small contract interface in the module's Contracts folder")]
    [InlineData("interface", "Cluckwork.Infrastructure: Cluckwork.Infrastructure.Modules.Access.Identity.IPasskeyCredentials", "a new small interface beside this one, in the same module")]
    [InlineData("interface", "Cluckwork.Infrastructure: Cluckwork.Infrastructure.Modules.Farm.Contracts.IFarmLookAlike", "a new small interface beside this one, in the same module")]
    [InlineData("interface", "Cluckwork.Api: IGlobalNamespace", "a new small interface beside this one, in the same module")]
    [InlineData("files", "Cluckwork.Api: Cluckwork.Api.Modules.Access.Auth.AuthEndpoints", "a new endpoints class")]
    [InlineData("files", "Cluckwork.Infrastructure: Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider", "into a new type")]
    public void Advice_FitsWhatTheTypeIs(string kind, string type, string way) => Assert.Contains(way, Advice(kind, type), StringComparison.Ordinal);

    internal static List<string> Evaluate(string rule, int ceiling, IReadOnlyDictionary<string, int> counts, IReadOnlyDictionary<string, int> legacy,
        Func<string, string> advice)
    {
        var failures = new List<string>();
        foreach (var (type, count) in counts.OrderBy(c => c.Key, StringComparer.Ordinal))
        {
            if (!legacy.TryGetValue(type, out var row))
            {
                if (count > ceiling)
                    failures.Add($"{type}: {count} {rule}, over the ceiling of {ceiling}. {advice(type)}");
            }
            else if (count <= ceiling)
                failures.Add($"{type}: now {count} {rule}, within the ceiling of {ceiling}. Delete its legacy row.");
            else if (count > row)
                failures.Add($"{type}: {count} {rule}, frozen at {row}. A listed type may not grow. {advice(type)}");
            else if (count < row)
                failures.Add($"{type}: {count} {rule}, frozen at {row}. Lower its row to {count}.");
        }
        foreach (var type in legacy.Keys.Where(k => !counts.ContainsKey(k)).Order(StringComparer.Ordinal))
            failures.Add($"{type}: listed, but no such type was walked. Delete its row.");
        return failures;
    }

    private static void AssertWithin(List<string> failures) =>
        Assert.True(failures.Count == 0, "Type-shape ceiling violations:\n  " + string.Join("\n  ", failures));
}
