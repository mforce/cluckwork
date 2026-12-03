using Cluckwork.Application.Tests.TenantBypass;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Operations;

namespace Cluckwork.Application.Tests.Architecture;

// #1444 (record 1282 G10.1): single owner of ApplicationUser.PasskeySuggestedAt
// (strict single writer, maintainer decision 2026-12-03). Every reference
// across src/ — property symbol or string token (excluding string-token EF
// schema column names in migrations/snapshots and
// IEntityTypeConfiguration<ApplicationUser>) — must sit in
// PasskeySuggestionService, and every member that reads or writes it must call
// RequireTenant(accountId) as an unconditional top-level statement in the
// member body before its first reference.
//
// Not followed, by design (record 407, exclude deliberately): reflection or
// dynamic with a computed property name, SQL assembled from split or computed
// column strings at runtime, and reassigning accountId before
// RequireTenant(accountId) are not followed statically. Runtime tenant
// enforcement is also held by
// SecondFactorLoginTests.PasskeySuggestion_EnforcesTenantIsolation_AndSessionAuthOnly.
public sealed class PasskeySuggestionOwnershipTests
{
    private const string Identity = "Cluckwork.Infrastructure.Modules.Access.Identity.";
    private const string InInfrastructure = "Cluckwork.Infrastructure: ";
    private const string Owner = InInfrastructure + Identity + "PasskeySuggestionService";
    private const string UserType = Identity + "ApplicationUser";
    private const string PropertyName = "PasskeySuggestedAt";
    private const string TenantCheck = Owner + ".RequireTenant(System.Guid)";

    // Read in ShouldSuggestAsync + filter and SetProperty in MarkSuggestedAsync.
    private const int ReferenceFloor = 3;
    private const int CheckedMemberFloor = 2;

    private sealed record Hit(string Kind, string Container, string Method, string Location, string Target = "", int Position = 0);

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
    public void EveryMemberThatTouchesPasskeySuggestedAt_ChecksTheTenantFirst()
    {
        Assert.Single(RealTree.Value, h => h.Kind == "declares" && h.Method == TenantCheck);
        var touched = FirstTouches(RealTree.Value);
        Assert.True(touched.Count >= CheckedMemberFloor,
            $"the walk found {touched.Count} members that read or write PasskeySuggestedAt, below its floor of {CheckedMemberFloor}");

        var missing = Unchecked(RealTree.Value, TenantCheck);
        Assert.True(missing.Count == 0,
            $"PasskeySuggestedAt is touched without first calling {TenantCheck} with the member's own accountId parameter in:\n  "
            + string.Join("\n  ", missing));
    }

    [Theory]
    [InlineData("Read", "_ = user.PasskeySuggestedAt;")]
    [InlineData("Assign", "user.PasskeySuggestedAt = DateTimeOffset.UtcNow;")]
    [InlineData("CoalesceAssign", "user.PasskeySuggestedAt ??= DateTimeOffset.UtcNow;")]
    [InlineData("SetProperty", "_ = db.Users.Where(u => u.Id == user.Id).ExecuteUpdateAsync(s => s.SetProperty(u => u.PasskeySuggestedAt, DateTimeOffset.UtcNow));")]
    [InlineData("ObjectInitializer", "_ = new ApplicationUser { PasskeySuggestedAt = DateTimeOffset.UtcNow };")]
    [InlineData("EfPropertyByName", "_ = db.Users.Where(u => EF.Property<DateTimeOffset?>(u, \"PasskeySuggestedAt\") == null).ToList();")]
    [InlineData("EntryPropertyByName", "db.Entry(user).Property(\"PasskeySuggestedAt\").CurrentValue = DateTimeOffset.UtcNow;")]
    [InlineData("RawSql", "_ = db.Database.ExecuteSqlRaw(\"UPDATE \\\"AspNetUsers\\\" SET \\\"PasskeySuggestedAt\\\" = now()\");")]
    [InlineData("InterpolatedSql", "_ = db.Database.ExecuteSqlInterpolated($\"UPDATE \\\"AspNetUsers\\\" SET \\\"PasskeySuggestedAt\\\" = {DateTimeOffset.UtcNow}\");")]
    public void AReferenceOutsidePasskeySuggestionService_IsCaught(string shape, string body) =>
        Assert.True(OutsideOwner(WalkFixture(body)).Any(), $"{shape}: the walk did not catch PasskeySuggestedAt");

    [Fact]
    public void AReferenceToAnotherUserProperty_IsNotFlagged() =>
        Assert.Empty(OutsideOwner(WalkFixture("_ = user.DisplayName;")));

    [Fact]
    public void EntityConfigurationAndMigrationSchema_AreNotFlagged_WhileMigrationSqlIsCaught()
    {
        var configSource = """
            using Cluckwork.Infrastructure.Modules.Access.Identity;
            using Microsoft.EntityFrameworkCore;
            using Microsoft.EntityFrameworkCore.Metadata.Builders;

            namespace Cluckwork.Infrastructure.Fixture;

            internal sealed class UserConfigProbe : IEntityTypeConfiguration<ApplicationUser>
            {
                public void Configure(EntityTypeBuilder<ApplicationUser> builder)
                {
                    builder.Property("PasskeySuggestedAt");
                }
            }
            """;
        Assert.Empty(OutsideOwner(WalkFixtureSource(configSource, Path.Combine("Cluckwork.Infrastructure", "Fixture", "UserConfigProbe.cs"))));

        var schemaMigration = """
            using Microsoft.EntityFrameworkCore.Migrations;

            namespace Cluckwork.Infrastructure.Persistence.Migrations;

            [Migration("20261203000000_AddPasskeySuggestedAtProbe")]
            internal sealed class SchemaProbeMigration : Migration
            {
                protected override void Up(MigrationBuilder migrationBuilder)
                {
                    migrationBuilder.AddColumn<DateTimeOffset>(name: "PasskeySuggestedAt", table: "AspNetUsers", nullable: true);
                }
            }
            """;
        Assert.Empty(OutsideOwner(WalkFixtureSource(schemaMigration, Path.Combine("Cluckwork.Infrastructure", "Persistence", "Migrations", "20261203000000_SchemaProbeMigration.cs"))));

        var sqlMigration = """
            using Microsoft.EntityFrameworkCore.Migrations;

            namespace Cluckwork.Infrastructure.Persistence.Migrations;

            [Migration("20261203000001_AddPasskeySuggestedAtSqlProbe")]
            internal sealed class SqlProbeMigration : Migration
            {
                protected override void Up(MigrationBuilder migrationBuilder)
                {
                    migrationBuilder.Sql("UPDATE \"AspNetUsers\" SET \"PasskeySuggestedAt\" = now()");
                }
            }
            """;
        Assert.NotEmpty(OutsideOwner(WalkFixtureSource(sqlMigration, Path.Combine("Cluckwork.Infrastructure", "Persistence", "Migrations", "20261203000001_SqlProbeMigration.cs"))));

        var nameofSqlMigration = """
            using Cluckwork.Infrastructure.Modules.Access.Identity;
            using Microsoft.EntityFrameworkCore.Migrations;

            namespace Cluckwork.Infrastructure.Persistence.Migrations;

            [Migration("20261203000002_AddPasskeySuggestedAtNameofSqlProbe")]
            internal sealed class NameofSqlProbeMigration : Migration
            {
                protected override void Up(MigrationBuilder migrationBuilder)
                {
                    migrationBuilder.Sql($"UPDATE \"AspNetUsers\" SET \"{nameof(ApplicationUser.PasskeySuggestedAt)}\" = now()");
                }
            }
            """;
        Assert.NotEmpty(OutsideOwner(WalkFixtureSource(nameofSqlMigration, Path.Combine("Cluckwork.Infrastructure", "Persistence", "Migrations", "20261203000002_NameofSqlProbeMigration.cs"))));
    }

    [Theory]
    [InlineData("NoCheckRead", "_ = user.PasskeySuggestedAt;")]
    [InlineData("NoCheckAssign", "user.PasskeySuggestedAt = DateTimeOffset.UtcNow;")]
    [InlineData("NoCheckCoalesceAssign", "user.PasskeySuggestedAt ??= DateTimeOffset.UtcNow;")]
    [InlineData("NoCheckSetProperty", "_ = db.Users.Where(u => u.Id == user.Id).ExecuteUpdateAsync(s => s.SetProperty(u => u.PasskeySuggestedAt, DateTimeOffset.UtcNow));")]
    [InlineData("NoCheckEntryCurrentValue", "db.Entry(user).Property(u => u.PasskeySuggestedAt).CurrentValue = DateTimeOffset.UtcNow;")]
    [InlineData("NoCheckEntryLocalCurrentValue", "var p = db.Entry(user).Property(u => u.PasskeySuggestedAt); p.CurrentValue = DateTimeOffset.UtcNow;")]
    [InlineData("NoCheckDeconstruction", "(user.PasskeySuggestedAt, _) = (DateTimeOffset.UtcNow, 0);")]
    [InlineData("NoCheckObjectInitializer", "_ = new ApplicationUser { PasskeySuggestedAt = DateTimeOffset.UtcNow };")]
    [InlineData("NoCheckEfPropertyByName", "_ = db.Users.Where(u => EF.Property<DateTimeOffset?>(u, \"PasskeySuggestedAt\") == null).ToList();")]
    [InlineData("NoCheckEntryPropertyByName", "db.Entry(user).Property(\"PasskeySuggestedAt\").CurrentValue = DateTimeOffset.UtcNow;")]
    [InlineData("NoCheckRawSql", "_ = db.Database.ExecuteSqlRaw(\"UPDATE \\\"AspNetUsers\\\" SET \\\"PasskeySuggestedAt\\\" = now()\");")]
    [InlineData("CheckAfterWrite", "user.PasskeySuggestedAt = DateTimeOffset.UtcNow;\nRequireTenant(accountId);")]
    [InlineData("NotAParameter", "RequireTenant(Guid.Empty);\nuser.PasskeySuggestedAt = DateTimeOffset.UtcNow;")]
    [InlineData("WrongGuidParameter", "RequireTenant(userId);\nuser.PasskeySuggestedAt = DateTimeOffset.UtcNow;")]
    [InlineData("InAnIfBranch", "if (accountId != Guid.Empty) RequireTenant(accountId);\nuser.PasskeySuggestedAt = DateTimeOffset.UtcNow;")]
    [InlineData("InATryCatch", "try { RequireTenant(accountId); } catch { }\nuser.PasskeySuggestedAt = DateTimeOffset.UtcNow;")]
    [InlineData("InALocalFunction", "void Never() => RequireTenant(accountId);\nuser.PasskeySuggestedAt = DateTimeOffset.UtcNow;")]
    [InlineData("InALambda", "System.Action never = () => RequireTenant(accountId);\nuser.PasskeySuggestedAt = DateTimeOffset.UtcNow;")]
    public void AFixtureAccess_WithoutAnEarlierTenantCheck_IsCaught(string shape, string body) =>
        Assert.True(Unchecked(WalkFixture(body), FixtureTenantCheck).Contains(FixtureMember), $"{shape}: not caught");

    [Theory]
    [InlineData("ReadAfterCheck", "RequireTenant(accountId);\n_ = user.PasskeySuggestedAt;")]
    [InlineData("AssignAfterCheck", "RequireTenant(accountId);\nuser.PasskeySuggestedAt = DateTimeOffset.UtcNow;")]
    [InlineData("SetPropertyAfterCheck", "RequireTenant(accountId);\n_ = db.Users.Where(u => u.Id == user.Id).ExecuteUpdateAsync(s => s.SetProperty(u => u.PasskeySuggestedAt, DateTimeOffset.UtcNow));")]
    [InlineData("OtherPropertyWithoutCheck", "_ = user.DisplayName;")]
    public void AFixtureAccess_AfterTheTenantCheck_OrOtherProperty_IsNotFlagged(string shape, string body) =>
        Assert.True(Unchecked(WalkFixture(body), FixtureTenantCheck).Count == 0, $"{shape}: flagged");

    [Fact]
    public void AFixtureThatDoesNotCompile_FailsTheWalk() =>
        Assert.Contains("the fixture does not compile", Assert.IsAssignableFrom<Xunit.Sdk.XunitException>(
            Record.Exception(() => WalkFixture("user.NoSuchProperty = 1;"))).Message, StringComparison.Ordinal);

    private static IEnumerable<Hit> OutsideOwner(IReadOnlyList<Hit> hits) =>
        hits.Where(h => h.Kind == "ref" && h.Container != Owner);

    private static Dictionary<string, int> FirstTouches(IReadOnlyList<Hit> hits) =>
        hits.Where(h => h.Kind == "ref").GroupBy(h => h.Method).ToDictionary(g => g.Key, g => g.Min(h => h.Position));

    private static List<string> Unchecked(IReadOnlyList<Hit> hits, string check)
    {
        var firstTouch = FirstTouches(hits);
        var firstCheck = hits.Where(h => h.Kind == "checks tenant" && h.Target == check)
            .GroupBy(h => h.Method).ToDictionary(g => g.Key, g => g.Min(h => h.Position));
        return firstTouch.Where(t => !firstCheck.TryGetValue(t.Key, out var position) || position >= t.Value)
            .Select(t => t.Key).Order(StringComparer.Ordinal).ToList();
    }

    private const string FixtureMember = InInfrastructure
        + "Cluckwork.Infrastructure.Fixture.SuggestionProbe.Run(" + UserType + ", System.Guid, System.Guid)";
    private const string FixtureTenantCheck = InInfrastructure
        + "Cluckwork.Infrastructure.Fixture.SuggestionProbe.RequireTenant(System.Guid)";

    private static IReadOnlyList<Hit> WalkFixture(string body) =>
        WalkFixtureSource($$"""
            using Cluckwork.Infrastructure.Modules.Access.Identity;
            using Cluckwork.Infrastructure.Persistence;
            using Microsoft.EntityFrameworkCore;

            namespace Cluckwork.Infrastructure.Fixture;

            internal sealed class SuggestionProbe(AppDbContext db)
            {
                public void Run(ApplicationUser user, Guid accountId, Guid userId)
                {
                    {{body}}
                }

                private void RequireTenant(Guid accountId) => _ = accountId;
            }
            """, Path.Combine("Cluckwork.Infrastructure", "Fixture", "SuggestionProbe.cs"));

    private static IReadOnlyList<Hit> WalkFixtureSource(string source, string relativePath)
    {
        var infrastructure = PasskeyOwnershipTests.Compilations.Value.Infrastructure;
        var tree = CSharpSyntaxTree.ParseText(source, (CSharpParseOptions)infrastructure.SyntaxTrees.First().Options,
            Path.Combine(SourceRoot(), relativePath));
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
        var migration = GuardScanner.IsMigrationShaped(file);

        Hit At(SyntaxNode node, string kind, string target = "")
        {
            var method = model.GetEnclosingSymbol(node.SpanStart);
            while (method is IMethodSymbol { MethodKind: MethodKind.AnonymousFunction or MethodKind.LocalFunction })
                method = method.ContainingSymbol;
            var outermost = node.Ancestors().OfType<BaseTypeDeclarationSyntax>().LastOrDefault();
            var container = outermost is null ? null : model.GetDeclaredSymbol(outermost);
            if (method is null or INamespaceSymbol) method = container;
            var line = node.GetLocation().GetLineSpan().StartLinePosition.Line + 1;
            return new Hit(kind, container is null ? "<none>" : Key(container),
                method is null ? "<none>" : Key(method), $"{file}:{line}", target, node.SpanStart);
        }

        // String-named column access (EF.Property, Entry.Property, raw/interpolated SQL,
        // or migration Sql/UpdateData) across all trees; EF schema calls and entity config are exempt.
        foreach (var text in root.DescendantTokens().Where(t => t.IsKind(SyntaxKind.StringLiteralToken)
                || t.IsKind(SyntaxKind.InterpolatedStringTextToken) || t.IsKind(SyntaxKind.SingleLineRawStringLiteralToken)
                || t.IsKind(SyntaxKind.MultiLineRawStringLiteralToken)))
        {
            if (migration ? TwoFactorOwnershipTests.IsSchemaColumnName(text.Parent!, model) : TwoFactorOwnershipTests.IsEntityConfiguration(text.Parent!, model)) continue;
            if (text.ValueText.Contains(PropertyName, StringComparison.Ordinal))
                yield return At(text.Parent!, "ref");
        }

        foreach (var declaration in root.DescendantNodes().Where(n => n is BaseMethodDeclarationSyntax or AccessorDeclarationSyntax))
            if (model.GetDeclaredSymbol(declaration) is IMethodSymbol declared && declared.PartialImplementationPart is null)
                yield return new Hit("declares", "", Key(declared), file);

        foreach (var name in root.DescendantNodes().OfType<SimpleNameSyntax>())
        {
            if (model.GetSymbolInfo(name).Symbol is IPropertySymbol { Name: PropertyName } property && IsOnUser(property))
                yield return At(name, "ref");
        }

        foreach (var node in root.DescendantNodes().OfType<InvocationExpressionSyntax>())
        {
            if (node.Parent is ExpressionStatementSyntax stmt
                && stmt.Parent is BlockSyntax block
                && block.Parent is BaseMethodDeclarationSyntax or AccessorDeclarationSyntax
                && model.GetOperation(node) is IInvocationOperation { TargetMethod.Name: "RequireTenant", Arguments: [{ Value: var argument }] } invocation
                && model.GetEnclosingSymbol(node.SpanStart) is IMethodSymbol { MethodKind: not (MethodKind.LocalFunction or MethodKind.AnonymousFunction) } member
                && Unconverted(argument) is IParameterReferenceOperation { Parameter: var checkedFarm }
                && SymbolEqualityComparer.Default.Equals(checkedFarm.ContainingSymbol, member)
                && checkedFarm.Name == "accountId"
                && checkedFarm.Type.ToDisplayString() == "System.Guid")
                yield return At(node, "checks tenant", Key(invocation.TargetMethod));
        }
    }

    private static IOperation? Unconverted(IOperation? operation)
    {
        while (operation is IConversionOperation { OperatorMethod: null } conversion) operation = conversion.Operand;
        return operation;
    }

    private static bool IsOnUser(IPropertySymbol property) =>
        property.ContainingType.ToDisplayString() == UserType;

    private static string Key(ISymbol symbol) => $"{symbol.ContainingAssembly.Name}: {symbol.ToDisplayString()}";
}
