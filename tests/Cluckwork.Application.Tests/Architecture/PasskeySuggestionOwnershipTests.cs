using Cluckwork.Application.Tests.TenantBypass;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Operations;

namespace Cluckwork.Application.Tests.Architecture;

// #1444: single owner of ApplicationUser.PasskeySuggestedAt (strict single
// writer, maintainer 2026-12-03). Every reference across src/ (excluding
// migrations and ApplicationUser's entity configuration) must sit in
// PasskeySuggestionService, and every writer must call RequireTenant with its
// own farm parameter before writing.
public sealed class PasskeySuggestionOwnershipTests
{
    private const string Identity = "Cluckwork.Infrastructure.Modules.Access.Identity.";
    private const string InInfrastructure = "Cluckwork.Infrastructure: ";
    private const string Owner = InInfrastructure + Identity + "PasskeySuggestionService";
    private const string UserType = Identity + "ApplicationUser";
    private const string PropertyName = "PasskeySuggestedAt";
    private const string TenantCheck = Owner + ".RequireTenant(System.Guid)";

    // Read in ShouldSuggestAsync + read and write in MarkSuggestedAsync.
    private const int ReferenceFloor = 2;
    private const int WriterFloor = 1;

    private sealed record Hit(string Kind, string Container, string Method, string Location, int Position = 0);

    private static readonly Lazy<IReadOnlyList<Hit>> RealTree = new(() => Walk(SourceRoot()));

    [Fact]
    public void OnlyPasskeySuggestionService_ReachesPasskeySuggestedAt()
    {
        var refs = RealTree.Value.Where(h => h.Kind == "ref").ToList();
        var inOwner = refs.Where(h => h.Container == Owner).ToList();
        Assert.True(inOwner.Count >= ReferenceFloor,
            $"the walk found {inOwner.Count} PasskeySuggestedAt references in {Owner}, below its floor of {ReferenceFloor}");

        var offenders = OutsideOwner(RealTree.Value).Select(h => $"{h.Location} in {h.Method}").ToList();
        Assert.True(offenders.Count == 0, "PasskeySuggestedAt reached outside PasskeySuggestionService:\n  "
            + string.Join("\n  ", offenders));
    }

    [Fact]
    public void EveryMemberThatWritesPasskeySuggestedAt_ChecksTheTenantFirst()
    {
        Assert.Single(RealTree.Value, h => h.Kind == "declares" && h.Method == TenantCheck);
        var writers = FirstWrites(RealTree.Value);
        Assert.True(writers.Count >= WriterFloor,
            $"the walk found {writers.Count} members that write PasskeySuggestedAt, below its floor of {WriterFloor}");

        var missing = Unchecked(RealTree.Value, TenantCheck);
        Assert.True(missing.Count == 0,
            $"PasskeySuggestedAt is written without first calling {TenantCheck} with the member's own parameter in:\n  "
            + string.Join("\n  ", missing));
    }

    [Theory]
    [InlineData("Read", "_ = user.PasskeySuggestedAt;")]
    [InlineData("Assign", "user.PasskeySuggestedAt = DateTimeOffset.UtcNow;")]
    [InlineData("CoalesceAssign", "user.PasskeySuggestedAt ??= DateTimeOffset.UtcNow;")]
    [InlineData("SetProperty", "_ = db.Users.Where(u => u.Id == user.Id).ExecuteUpdateAsync(s => s.SetProperty(u => u.PasskeySuggestedAt, DateTimeOffset.UtcNow));")]
    [InlineData("ObjectInitializer", "_ = new ApplicationUser { PasskeySuggestedAt = DateTimeOffset.UtcNow };")]
    public void AReferenceOutsidePasskeySuggestionService_IsCaught(string shape, string body) =>
        Assert.True(OutsideOwner(WalkFixture(body)).Any(), $"{shape}: the walk did not catch PasskeySuggestedAt");

    [Fact]
    public void AReferenceToAnotherUserProperty_IsNotFlagged() =>
        Assert.Empty(OutsideOwner(WalkFixture("_ = user.DisplayName;")));

    [Theory]
    [InlineData("NoCheckAssign", "user.PasskeySuggestedAt = DateTimeOffset.UtcNow;")]
    [InlineData("NoCheckCoalesceAssign", "user.PasskeySuggestedAt ??= DateTimeOffset.UtcNow;")]
    [InlineData("NoCheckSetProperty", "_ = db.Users.Where(u => u.Id == user.Id).ExecuteUpdateAsync(s => s.SetProperty(u => u.PasskeySuggestedAt, DateTimeOffset.UtcNow));")]
    [InlineData("NoCheckEntryCurrentValue", "db.Entry(user).Property(u => u.PasskeySuggestedAt).CurrentValue = DateTimeOffset.UtcNow;")]
    [InlineData("NoCheckEntryLocalCurrentValue", "var p = db.Entry(user).Property(u => u.PasskeySuggestedAt); p.CurrentValue = DateTimeOffset.UtcNow;")]
    [InlineData("NoCheckDeconstruction", "(user.PasskeySuggestedAt, _) = (DateTimeOffset.UtcNow, 0);")]
    [InlineData("NoCheckObjectInitializer", "_ = new ApplicationUser { PasskeySuggestedAt = DateTimeOffset.UtcNow };")]
    [InlineData("CheckAfterWrite", "user.PasskeySuggestedAt = DateTimeOffset.UtcNow;\nRequireTenant(accountId);")]
    [InlineData("NotAParameter", "RequireTenant(Guid.Empty);\nuser.PasskeySuggestedAt = DateTimeOffset.UtcNow;")]
    [InlineData("InALocalFunction", "void Never() => RequireTenant(accountId);\nuser.PasskeySuggestedAt = DateTimeOffset.UtcNow;")]
    [InlineData("InALambda", "System.Action never = () => RequireTenant(accountId);\nuser.PasskeySuggestedAt = DateTimeOffset.UtcNow;")]
    public void AFixtureWrite_WithoutAnEarlierTenantCheck_IsCaught(string shape, string body) =>
        Assert.True(Unchecked(WalkFixture(body), FixtureTenantCheck).Contains(FixtureMember), $"{shape}: not caught");

    [Theory]
    [InlineData("AssignAfterCheck", "RequireTenant(accountId);\nuser.PasskeySuggestedAt = DateTimeOffset.UtcNow;")]
    [InlineData("SetPropertyAfterCheck", "RequireTenant(accountId);\n_ = db.Users.Where(u => u.Id == user.Id).ExecuteUpdateAsync(s => s.SetProperty(u => u.PasskeySuggestedAt, DateTimeOffset.UtcNow));")]
    [InlineData("ReadOnlyWithoutCheck", "_ = user.PasskeySuggestedAt;")]
    public void AFixtureWrite_AfterTheTenantCheck_OrReadOnly_IsNotFlagged(string shape, string body) =>
        Assert.True(Unchecked(WalkFixture(body), FixtureTenantCheck).Count == 0, $"{shape}: flagged");

    [Fact]
    public void AFixtureThatDoesNotCompile_FailsTheWalk() =>
        Assert.Contains("the fixture does not compile", Assert.IsAssignableFrom<Xunit.Sdk.XunitException>(
            Record.Exception(() => WalkFixture("user.NoSuchProperty = 1;"))).Message, StringComparison.Ordinal);

    private static IEnumerable<Hit> OutsideOwner(IReadOnlyList<Hit> hits) =>
        hits.Where(h => h.Kind == "ref" && h.Container != Owner);

    private static Dictionary<string, int> FirstWrites(IReadOnlyList<Hit> hits) =>
        hits.Where(h => h.Kind == "writes").GroupBy(h => h.Method).ToDictionary(g => g.Key, g => g.Min(h => h.Position));

    private static List<string> Unchecked(IReadOnlyList<Hit> hits, string check)
    {
        var firstWrite = FirstWrites(hits);
        var firstCheck = hits.Where(h => h.Kind == "checks tenant" && h.Location == check)
            .GroupBy(h => h.Method).ToDictionary(g => g.Key, g => g.Min(h => h.Position));
        return firstWrite.Where(w => !firstCheck.TryGetValue(w.Key, out var position) || position >= w.Value)
            .Select(w => w.Key).Order(StringComparer.Ordinal).ToList();
    }

    private const string FixtureMember = InInfrastructure
        + "Cluckwork.Infrastructure.Fixture.SuggestionProbe.Run(" + UserType + ", System.Guid)";
    private const string FixtureTenantCheck = InInfrastructure
        + "Cluckwork.Infrastructure.Fixture.SuggestionProbe.RequireTenant(System.Guid)";

    private static IReadOnlyList<Hit> WalkFixture(string body)
    {
        var infrastructure = PasskeyOwnershipTests.Compilations.Value.Infrastructure;
        var source = $$"""
            using Cluckwork.Infrastructure.Modules.Access.Identity;
            using Cluckwork.Infrastructure.Persistence;
            using Microsoft.EntityFrameworkCore;

            namespace Cluckwork.Infrastructure.Fixture;

            internal sealed class SuggestionProbe(AppDbContext db)
            {
                public void Run(ApplicationUser user, Guid accountId)
                {
                    {{body}}
                }

                private void RequireTenant(Guid accountId) => _ = accountId;
            }
            """;
        var tree = CSharpSyntaxTree.ParseText(source, (CSharpParseOptions)infrastructure.SyntaxTrees.First().Options,
            Path.Combine(SourceRoot(), "Cluckwork.Infrastructure", "Fixture", "SuggestionProbe.cs"));
        var model = infrastructure.AddSyntaxTrees(tree).GetSemanticModel(tree);
        var errors = model.GetDiagnostics().Where(d => d.Severity == DiagnosticSeverity.Error).ToList();
        Assert.True(errors.Count == 0, "the fixture does not compile:\n" + string.Join("\n", errors));
        return [.. WalkTree(model, tree, SourceRoot())];
    }

    private static string SourceRoot() => Path.Combine(
        GuardScanner.FindRepoRoot(AppContext.BaseDirectory) ?? throw new InvalidOperationException("Cluckwork.slnx not found"), "src");

    private static IReadOnlyList<Hit> Walk(string srcRoot)
    {
        var (infrastructure, dependents) = PasskeyOwnershipTests.Compilations.Value;
        var hits = new List<Hit>();
        foreach (var compilation in dependents.Prepend(infrastructure))
            foreach (var tree in compilation.SyntaxTrees.Where(t => t.FilePath.Length > 0))
                hits.AddRange(WalkTree(compilation.GetSemanticModel(tree), tree, srcRoot));
        return hits;
    }

    private static IEnumerable<Hit> WalkTree(SemanticModel model, SyntaxTree tree, string srcRoot)
    {
        var root = tree.GetRoot();
        var file = Path.GetRelativePath(srcRoot, tree.FilePath).Replace('\\', '/');
        if (GuardScanner.IsMigrationShaped(file)) yield break;

        Hit At(SyntaxNode node, string kind, string? locationOverride = null)
        {
            var method = model.GetEnclosingSymbol(node.SpanStart);
            while (method is IMethodSymbol { MethodKind: MethodKind.AnonymousFunction or MethodKind.LocalFunction })
                method = method.ContainingSymbol;
            var outermost = node.Ancestors().OfType<BaseTypeDeclarationSyntax>().LastOrDefault();
            var container = outermost is null ? null : model.GetDeclaredSymbol(outermost);
            if (method is null or INamespaceSymbol) method = container;
            var line = node.GetLocation().GetLineSpan().StartLinePosition.Line + 1;
            return new Hit(kind, container is null ? "<none>" : Key(container),
                method is null ? "<none>" : Key(method), locationOverride ?? $"{file}:{line}", node.SpanStart);
        }

        foreach (var declaration in root.DescendantNodes().Where(n => n is BaseMethodDeclarationSyntax or AccessorDeclarationSyntax))
            if (model.GetDeclaredSymbol(declaration) is IMethodSymbol declared && declared.PartialImplementationPart is null)
                yield return new Hit("declares", "", Key(declared), file);

        foreach (var name in root.DescendantNodes().OfType<SimpleNameSyntax>())
        {
            if (IsUserEntityConfiguration(name, model)) continue;
            if (model.GetSymbolInfo(name).Symbol is IPropertySymbol { Name: PropertyName } property && IsOnUser(property))
                yield return At(name, "ref");
        }

        foreach (var node in root.DescendantNodes().Where(n => n is AssignmentExpressionSyntax or InvocationExpressionSyntax))
        {
            var operation = model.GetOperation(node);
            if (AssignedProperties(operation).Any(p => p.Name == PropertyName && IsOnUser(p)))
                yield return At(node, "writes");

            if (operation is IInvocationOperation { TargetMethod.Name: "RequireTenant" } invocation
                && model.GetEnclosingSymbol(node.SpanStart) is IMethodSymbol { MethodKind: not (MethodKind.LocalFunction or MethodKind.AnonymousFunction) } member
                && invocation.Arguments is [{ Value: var argument }]
                && Unconverted(argument) is IParameterReferenceOperation { Parameter: var checkedFarm }
                && SymbolEqualityComparer.Default.Equals(checkedFarm.ContainingSymbol, member))
                yield return At(node, "checks tenant", Key(invocation.TargetMethod));
        }
    }

    private static IEnumerable<IPropertySymbol> AssignedProperties(IOperation? operation) => operation switch
    {
        IAssignmentOperation assignment => Targets(assignment.Target),
        IInvocationOperation { TargetMethod.Name: "SetProperty" } setter =>
            setter.Arguments.Where(a => a.Parameter?.Name == "propertyExpression").SelectMany(a => Selected(a.Value)),
        _ => [],
    };

    private static IEnumerable<IPropertySymbol> Targets(IOperation target) => target switch
    {
        IPropertyReferenceOperation { Property.Name: "CurrentValue", Instance: { } entry } => EntryOf(entry),
        IPropertyReferenceOperation reference => [reference.Property],
        ITupleOperation tuple => tuple.Elements.SelectMany(Targets),
        _ => [],
    };

    private static IEnumerable<IPropertySymbol> EntryOf(IOperation entry) => entry switch
    {
        IInvocationOperation invocation => EntrySelection(invocation),
        ILocalReferenceOperation local => local.Local.DeclaringSyntaxReferences
            .Select(reference => local.SemanticModel?.GetOperation(reference.GetSyntax()))
            .OfType<IVariableDeclaratorOperation>()
            .Select(declarator => Unconverted(declarator.Initializer?.Value))
            .OfType<IInvocationOperation>()
            .SelectMany(EntrySelection),
        _ => [],
    };

    private static IEnumerable<IPropertySymbol> EntrySelection(IInvocationOperation invocation) =>
        invocation.TargetMethod is { Name: "Property" } method
        && method.ContainingType.OriginalDefinition.ToDisplayString() == "Microsoft.EntityFrameworkCore.ChangeTracking.EntityEntry<TEntity>"
            ? invocation.Arguments.Where(a => a.Parameter?.Name == "propertyExpression").SelectMany(a => Selected(a.Value))
            : [];

    private static IEnumerable<IPropertySymbol> Selected(IOperation selector) =>
        selector.DescendantsAndSelf().OfType<IPropertyReferenceOperation>().Take(1).Select(reference => reference.Property);

    private static IOperation? Unconverted(IOperation? operation)
    {
        while (operation is IConversionOperation { OperatorMethod: null } conversion) operation = conversion.Operand;
        return operation;
    }

    private static bool IsOnUser(IPropertySymbol property) =>
        property.ContainingType.ToDisplayString() == UserType;

    private static bool IsUserEntityConfiguration(SyntaxNode node, SemanticModel model) =>
        node.Ancestors().OfType<TypeDeclarationSyntax>().Any(t => model.GetDeclaredSymbol(t) is INamedTypeSymbol type
            && type.AllInterfaces.Any(i => i.OriginalDefinition.ToDisplayString() == "Microsoft.EntityFrameworkCore.IEntityTypeConfiguration<TEntity>"
                && i.TypeArguments.Single().ToDisplayString() == UserType));

    private static string Key(ISymbol symbol) => $"{symbol.ContainingAssembly.Name}: {symbol.ToDisplayString()}";
}
