using Cluckwork.Application.Tests.TenantBypass;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Operations;

namespace Cluckwork.Application.Tests.Architecture;

// #1284 G7.6: one owner of passkey state (record 1282 "The rule"). A symbol
// walk of src/ finds every reference to Identity's passkey handler and
// options, UserManager's passkey members, IUserPasskeyStore and its members, the passkey
// entity IdentityUserPasskey<TKey> and its members, the ceremony entity
// PasskeyCeremony and its members, the UserPasskeys set, the PasskeyCeremonies
// set and ApplicationUser.PasskeyCount. A typeof counts like any other name,
// except a typeof in PlatformBusinessRecords.Contribution, exempt by that
// field's symbol, which lists the types and reaches no row.
// Each must sit in PasskeyCredentials, an entity configuration of the passkey,
// ceremony or user type, or a member OutsideOwner lists with a reason, keyed by
// assembly and display signature as G3.20 is. Set<PasskeyCeremony>() is refused
// everywhere but the PasskeyCeremonies getter itself, because the tenant-bypass
// legs see the ceremony table only through that set.
//
// Not followed, by design (record 407, exclude deliberately): a passkey held as
// object or IEnumerable<object> (a local, a parameter, an object[] array, a
// non-generic helper), a non-generic ChangeTracker.Entries() loop, reflection
// or dynamic by member name, a type's own type parameter, a generic helper
// more than one call deep, a write method passed as a delegate or method group
// (Func<…> drop = db.Remove, rows.Select(db.Remove)), an EntityEntry local's
// reassignment, a collection made from a set's Local view
// (Local.ToObservableCollection()) or an interface-typed local bound to one
// (ICollection<T> view = db.UserPasskeys.Local; view.Remove(row)), a nested
// deconstruction of State (((entry.State, _), _) = …), and ExecuteUpdate,
// which changes rows rather than adding or deleting them. Review such writes
// by hand. One form is flagged on the safe side: a deconstruction to Detached
// whose value comes from a tuple local counts as a write. The fixture rows
// below are the full list of forms the walk follows; any other form is not
// followed.
public sealed class PasskeyOwnershipTests
{
    private const string Identity = "Cluckwork.Infrastructure.Modules.Access.Identity.";
    private const string InInfrastructure = "Cluckwork.Infrastructure: ";
    private const string Owner = InInfrastructure + Identity + "PasskeyCredentials";
    private const string UserType = Identity + "ApplicationUser";
    private const string CeremonyType = Identity + "PasskeyCeremony";
    private const string TenantCheck = Owner + ".RequireTenant(System.Guid)";
    private const string CeremonyGetter = InInfrastructure + "Cluckwork.Infrastructure.Persistence.AppDbContext.PasskeyCeremonies.get";

    // The owned names, each a kind of reference the walk reports.
    private const string Handler = "PasskeyHandler";
    private const string Options = "IdentityPasskeyOptions";
    private const string ManagerOrStore = "a UserManager passkey member, or IUserPasskeyStore";
    private const string Entity = "IdentityUserPasskey<TKey>";
    private const string CeremonyEntity = "PasskeyCeremony";
    private const string UserPasskeys = "UserPasskeys";
    private const string Ceremonies = "PasskeyCeremonies";
    private const string CeremonySet = "Set<PasskeyCeremony>()";
    private const string Count = "PasskeyCount";

    private sealed record OutsideMember(string Member, string Name, string Reason);

    private static readonly OutsideMember[] OutsideOwner =
    [
        new("Cluckwork.Api: Cluckwork.Api.Hosting.CluckworkPasskeyServiceCollectionExtensions.AddCluckworkPasskeys(Microsoft.Extensions.DependencyInjection.IServiceCollection, Microsoft.Extensions.Configuration.IConfiguration, Microsoft.Extensions.Hosting.IHostEnvironment, Cluckwork.Api.Hosting.ProcessRole)",
            Handler, "AddIdentityCore registers no passkey handler, so the registration adds it (record 1282 decision 2)"),
        new("Cluckwork.Api: Cluckwork.Api.Hosting.CluckworkPasskeyServiceCollectionExtensions.AddCluckworkPasskeys(Microsoft.Extensions.DependencyInjection.IServiceCollection, Microsoft.Extensions.Configuration.IConfiguration, Microsoft.Extensions.Hosting.IHostEnvironment, Cluckwork.Api.Hosting.ProcessRole)",
            Options, "the handler's options are bound in code: attestation none, UV and resident key required, the origin hook (decision 4)"),
        new(InInfrastructure + Identity + "PasskeyCeremonyPurge.DeleteExpiredBatchAsync(System.DateTimeOffset, int, System.Threading.CancellationToken)",
            Ceremonies, "the ceremony sweep deletes expired rows in its own class, as RefreshTokenPurge does (decision 3)"),
        new(InInfrastructure + Identity + "PasskeyCeremonyPurge.DeleteExpiredBatchAsync(System.DateTimeOffset, int, System.Threading.CancellationToken)",
            CeremonyEntity, "the sweep's delete filters and orders by the ceremony's ExpiresAt (decision 3)"),
        new(InInfrastructure + Identity + "AccountUserEditor.ListUsersAsync(System.Guid, System.Threading.CancellationToken)",
            Count, "the Users page shows the count and offers Remove passkeys when it is above 0 (decision 18)"),
        new(InInfrastructure + Identity + "TwoFactorCredentials.SecondFactorsOf(" + Identity + "ApplicationUser)",
            Count, "the proofs a user can give at the second step: login, step-up, change-password, refresh's session cap and the last-factor checks read it, also while passkeys are off (decisions 7, 10 and 18, #1285, #1443)"),
        new(InInfrastructure + Identity + "TwoFactorCredentials.Admits(" + Identity + "ApplicationUser, " + Identity + "ProofBinding, " + Identity + "FactorKind)",
            Count, "a passkey answers only for a user who has one, as a code needs the app (Checking a passkey, step 1, #1285)"),
        new(InInfrastructure + Identity + "JwtTokenService.CreateTokenPair(" + Identity + "ApplicationUser, System.Collections.Generic.IReadOnlyCollection<string>, string)",
            Count, "the passkey claim minted from the row beside two_factor (decision 17, #1443)"),
        new(InInfrastructure + Identity + "CredentialEpochVerifier.VerifyAsync(System.Guid, System.Guid, int, bool, System.Threading.CancellationToken)",
            Count, "the Owner gate's HasSecondFactor projects TwoFactorEnabled || PasskeyCount > 0 in the same per-request statement (decision 18, #1443)"),
        new(InInfrastructure + Identity + "TwoFactorCredentials.GetStatusAsync(System.Guid, System.Guid, System.Threading.CancellationToken)",
            Count, "the status route returns the user's passkey count beside enabled from its untracked projection (decisions 17 and 18, #1443)"),
        new(InInfrastructure + Identity + "PasskeyService.RemovePasskeyAsync(System.Guid, System.Guid, int, byte[], bool, System.Threading.CancellationToken)",
            Count, "the last-factor check under the user-row lock reads the locked row's count (decision 10, #1443)"),
    ];

    // PasskeyCredentials held 15 owned references on 2026-11-23, and three
    // of its members wrote passkey rows.
    private const int OwnerFloor = 10;
    private const int OwnedNameFloor = 3;

    // Position is the node's start in its file, so two hits of one member compare by order in the tree.
    private sealed record Hit(string Kind, string Container, string Method, string Name, string Location, int Position = 0);

    private static readonly Lazy<IReadOnlyList<Hit>> RealTree = new(() => Walk(SourceRoot()));

    [Fact]
    public void OnlyPasskeyCredentials_AndTheListedMembers_ReachPasskeyState()
    {
        var owned = RealTree.Value.Where(h => h.Kind == "owned").ToList();
        var inOwner = owned.Where(h => h.Container == Owner).ToList();
        Assert.True(inOwner.Count >= OwnerFloor,
            $"the walk found {inOwner.Count} owned references in {Owner}, below its floor of {OwnerFloor}");
        var names = owned.Select(h => h.Name).Distinct().Count();
        Assert.True(names >= OwnedNameFloor, $"the walk found {names} owned names, below its floor of {OwnedNameFloor}");

        var offenders = Offenders(RealTree.Value).Select(h => $"{h.Location} {h.Name} in {h.Method}").ToList();
        Assert.True(offenders.Count == 0, "passkey state reached outside PasskeyCredentials and OutsideOwner:\n  "
            + string.Join("\n  ", offenders));
    }

    [Fact]
    public void EveryOutsideOwnerRow_IsUsedOnce_AndNamesOneDeclaredMember()
    {
        var hits = RealTree.Value;
        Assert.All(OutsideOwner, r => Assert.False(string.IsNullOrWhiteSpace(r.Reason), $"{r.Member} {r.Name} has no reason"));
        var used = hits.Where(h => h.Kind == "owned").Select(h => (h.Method, h.Name)).ToHashSet();
        var stale = OutsideOwner.Where(r => !used.Contains((r.Member, r.Name))).Select(r => $"{r.Member} {r.Name}").ToList();
        Assert.True(stale.Count == 0, "OutsideOwner rows no reference uses; delete them:\n  " + string.Join("\n  ", stale));
        var repeated = OutsideOwner.GroupBy(r => (r.Member, r.Name)).Where(g => g.Count() > 1).Select(g => g.Key.ToString()).ToList();
        Assert.True(repeated.Count == 0, "OutsideOwner repeats rows:\n  " + string.Join("\n  ", repeated));
        var declared = hits.Where(h => h.Kind == "declares").GroupBy(h => h.Method).ToDictionary(g => g.Key, g => g.Count());
        var unmatched = OutsideOwner.Where(r => declared.GetValueOrDefault(r.Member) != 1)
            .Select(r => $"{r.Member}: {declared.GetValueOrDefault(r.Member)} declarations").ToList();
        Assert.True(unmatched.Count == 0, "OutsideOwner rows that do not name exactly one declared member:\n  " + string.Join("\n  ", unmatched));
    }

    // The tenant-bypass legs see the ceremony table only through the
    // PasskeyCeremonies set, so Set<PasskeyCeremony>() may appear only in that
    // set's own getter, exempt by its symbol, and exactly once.
    [Fact]
    public void SetOfPasskeyCeremony_AppearsOnlyInThePasskeyCeremoniesGetter()
    {
        var sets = RealTree.Value.Where(h => h.Kind == "set").ToList();
        var outside = sets.Where(h => h.Method != CeremonyGetter).Select(h => $"{h.Location} in {h.Method}").ToList();
        Assert.True(outside.Count == 0, "Set<PasskeyCeremony>() outside the PasskeyCeremonies getter:\n  " + string.Join("\n  ", outside));
        Assert.Single(sets, h => h.Method == CeremonyGetter);
    }

    // Decision 6: the count is exact under concurrency only if every member
    // that adds or deletes passkey rows also writes PasskeyCount.
    [Fact]
    public void EveryMemberThatAddsOrDeletesPasskeyRows_AlsoWritesPasskeyCount()
    {
        var writers = Writers(RealTree.Value);
        Assert.True(writers.Count >= 3, $"the walk found {writers.Count} members that write passkey rows, below its floor of 3");
        var missing = Uncounted(RealTree.Value).ToList();
        Assert.True(missing.Count == 0, "passkey rows are added or deleted without a PasskeyCount write in:\n  " + string.Join("\n  ", missing));
    }

    // The interceptor stamps a new row's AccountId from the resolved tenant, so
    // every member that adds, deletes or updates passkey rows (an update is an
    // assignment to a stored passkey's or its data's property, or an
    // ExecuteUpdate of passkey rows) checks the farm
    // it was given is that tenant (#1480). Held today: RegisterAsync,
    // RemoveAsync, RemoveAllAsync, RenameAsync and RecordUseAsync. Not held:
    // StartRegistrationAsync, which writes a ceremony through
    // InsertCeremonyAsync, a helper the sign-in starters share before the
    // tenant resolves, and the read-only ListAsync and UsersWithPasskeysAsync. The check is the owner's own method, keyed
    // by its declared signature, called directly in the member (a call inside
    // a lambda or local function does not count) with one of the member's own
    // parameters, before the member's first write in the tree. A private helper
    // that writes rows checks the farm itself, so it takes the farm as a
    // parameter. Not followed: a check in a branch (behind an early return,
    // under if (false), in a try with an empty catch) or with the member's
    // other Guid parameter still counts. A write inside a local function counts where
    // the function is declared, not where it is called: one declared after the
    // check but called before it passes, and the mirror form fails closed. An
    // ExecuteUpdate or ExecuteDelete is read from its first argument in source
    // order, so a static call that names its arguments in reverse
    // (ExecuteUpdateAsync(setPropertyCalls: …, source: db.UserPasskeys)) is not seen.
    [Fact]
    public void EveryMemberThatWritesPasskeyRows_ChecksTheTenantFirst()
    {
        Assert.Single(RealTree.Value, h => h.Kind == "declares" && h.Method == TenantCheck);
        var writers = TenantWriters(RealTree.Value).Count;
        Assert.True(writers >= 5, $"the walk found {writers} members that write passkey rows, below its floor of 5");
        var missing = Unchecked(RealTree.Value, TenantCheck);
        Assert.True(missing.Count == 0, $"passkey rows are written without first calling {TenantCheck} with the member's own parameter in:\n  "
            + string.Join("\n  ", missing));
    }

    [Theory]
    [InlineData("NoCheck", "db.Remove(row);")]
    [InlineData("CheckAfterTheWrite", "db.Remove(row);\nRequireTenant(accountId);")]
    [InlineData("NotAParameter", "RequireTenant(Guid.Empty);\ndb.Remove(row);")]
    [InlineData("InALocalFunction", "void Never() => RequireTenant(accountId);\ndb.Remove(row);")]
    [InlineData("InALambda", "System.Action never = () => RequireTenant(accountId);\ndb.Remove(row);")]
    [InlineData("InALocalFunctionWithItsOwnParameter", "void Check(Guid farm) => RequireTenant(farm);\nCheck(accountId);\ndb.Remove(row);")]
    [InlineData("InALambdaWithItsOwnParameter", "System.Action<Guid> check = farm => RequireTenant(farm);\ncheck(accountId);\ndb.Remove(row);")]
    [InlineData("AnUpdateWithNoCheck", "row.Data.Name = \"x\";")]
    [InlineData("ABulkUpdateWithNoCheck", "_ = db.UserPasskeys.Where(p => p.UserId == row.UserId).ExecuteUpdateAsync(s => s.SetProperty(p => p.Data.Name, \"x\"));")]
    public void AFixtureWrite_WithoutAnEarlierTenantCheck_IsCaught(string shape, string body) =>
        Assert.True(Unchecked(WalkTenantFixture(body), FixtureTenantCheck).Contains(FixtureTenantMember), $"{shape}: not caught");

    [Theory]
    [InlineData("OnTheLineBefore", "RequireTenant(accountId);\ndb.Remove(row);")]
    [InlineData("OnTheSameLine", "RequireTenant(accountId); db.Remove(row);")]
    [InlineData("AnUpdateAfterTheCheck", "RequireTenant(accountId);\nrow.Data.Name = \"x\";")]
    public void AFixtureWrite_AfterTheTenantCheck_IsNotFlagged(string shape, string body) =>
        Assert.True(Unchecked(WalkTenantFixture(body), FixtureTenantCheck).Count == 0, $"{shape}: flagged");

    // Each branch of the write walk, on a fixture member outside the owner that
    // writes no count. Reverting the branch turns its row red.
    [Theory]
    [InlineData("DbSet", "db.UserPasskeys.Remove(row);", "")]
    [InlineData("Context", "db.Remove(row);", "")]
    [InlineData("RangeOfList", "db.RemoveRange(new List<IdentityUserPasskey<Guid>> { row });", "")]
    [InlineData("RangeOfArray", "var rows = new[] { row }; db.RemoveRange(rows);", "")]
    [InlineData("RangeOfCollectionExpression", "db.RemoveRange([row]);", "")]
    [InlineData("RangeOfParams", "db.RemoveRange(row);", "")]
    [InlineData("RangeOfSpread", "IdentityUserPasskey<Guid>[] rows = [row]; db.RemoveRange([.. rows]);", "")]
    [InlineData("ExplicitTypeArgument", "db.Remove<IdentityUserPasskey<Guid>>(null!);", "")]
    [InlineData("LocalView", "db.UserPasskeys.Local.Remove(row);", "")]
    [InlineData("LocalClear", "db.UserPasskeys.Local.Clear();", "")]
    [InlineData("LocalAsCollection", "((ICollection<IdentityUserPasskey<Guid>>)db.UserPasskeys.Local).Remove(row);", "")]
    [InlineData("NullConditionalEntry", "var entry = db.Entry((object)row); entry?.State = EntityState.Deleted;", "")]
    [InlineData("DeconstructedState", "var entry = db.Entry(row); (entry.State, _) = (EntityState.Deleted, 0);", "")]
    [InlineData("TypedEntries", "foreach (var entry in db.ChangeTracker.Entries<IdentityUserPasskey<Guid>>()) entry.State = EntityState.Deleted;", "")]
    [InlineData("EntryLocal", "var entry = db.Entry((object)row); entry.State = EntityState.Deleted;", "")]
    [InlineData("TrackGraph", "db.ChangeTracker.TrackGraph(row, n => n.Entry.State = EntityState.Deleted);", "")]
    [InlineData("BulkDelete", "await db.UserPasskeys.Where(p => p.UserId == user.Id).ExecuteDeleteAsync();", "")]
    [InlineData("GenericHelper", "Drop(db, row);", "private static void Drop<T>(AppDbContext context, T entity) where T : class => context.Remove(entity);")]
    [InlineData("GenericEntryHelper", "Drop(db, row);", "private static void Drop<T>(AppDbContext context, T entity) where T : class => context.Entry(entity).State = EntityState.Deleted;")]
    [InlineData("GenericSecondTypeParameter", "Drop<ApplicationUser, IdentityUserPasskey<Guid>>(db, user, row);", "private static void Drop<TKeep, TDrop>(AppDbContext context, TKeep keep, TDrop drop) where TDrop : class => context.Remove(drop);")]
    [InlineData("GenericListHelper", "DropAll(db, new List<IdentityUserPasskey<Guid>> { row });", "private static void DropAll<T>(AppDbContext context, T entities) where T : IEnumerable<object> => context.RemoveRange(entities);")]
    [InlineData("Manager", "await userManager.RemovePasskeyAsync(user, row.CredentialId);", "")]
    [InlineData("ManagerAdd", "await userManager.AddOrUpdatePasskeyAsync(user, null!);", "")]
    [InlineData("Store", "await store.RemovePasskeyAsync(user, row.CredentialId, default);", "")]
    [InlineData("ConcreteStore", "await userStore.RemovePasskeyAsync(user, row.CredentialId, default);", "")]
    public void AFixtureWrite_WithNoCount_IsCaught(string shape, string body, string members)
    {
        var missing = Uncounted(WalkFixture(body, members));

        Assert.True(missing.Contains(FixtureMember), $"{shape}: the walk did not see the write in {FixtureMember}");
    }

    // The same rules do not flag a counted write, a read, a detach, an
    // Unchanged state, or a generic call whose entity type argument the helper
    // does not write.
    [Theory]
    [InlineData("Counted", "db.Remove(row); user.PasskeyCount--;", "")]
    [InlineData("Read", "_ = row.Data.Name;", "")]
    [InlineData("Detach", "db.Entry(row).State = EntityState.Detached;", "")]
    [InlineData("Unchanged", "db.Entry(row).State = EntityState.Unchanged;", "")]
    [InlineData("DeconstructedDetach", "var entry = db.Entry(row); (entry.State, _) = (EntityState.Detached, 0);", "")]
    [InlineData("GenericOtherTypeParameter", "Drop<IdentityUserPasskey<Guid>, ApplicationUser>(db, row, user);", "private static void Drop<TKeep, TDrop>(AppDbContext context, TKeep keep, TDrop drop) where TDrop : class => context.Remove(drop);")]
    public void AFixtureWithoutAnUncountedWrite_IsNotFlagged(string shape, string body, string members)
    {
        Assert.False(Uncounted(WalkFixture(body, members)).Contains(FixtureMember), $"{shape}: flagged {FixtureMember}");
    }

    // Reach outside the owner through a typeof, in every position. The
    // fixture names no owned type outside its body, so the whole walk is read.
    [Theory]
    [InlineData("Argument", "_ = db.Find(typeof(IdentityUserPasskey<Guid>), 1);")]
    [InlineData("Local", "var type = typeof(IdentityUserPasskey<Guid>); _ = db.Find(type, 1);")]
    [InlineData("Cast", "_ = db.Find((Type)typeof(PasskeyCeremony), 1);")]
    [InlineData("Reflection", "_ = typeof(IUserPasskeyStore<ApplicationUser>).GetMethod(\"FindByPasskeyIdAsync\");")]
    [InlineData("Service", "_ = services.GetService(typeof(PasskeyHandler<ApplicationUser>));")]
    public void ATypeofOfAnOwnedType_OutsideTheOwner_IsCaught(string shape, string body)
    {
        Assert.True(Offenders(WalkReach(body)).Any(), $"{shape}: the walk did not see the typeof");
    }

    // A fixture that does not compile fails, so a typo cannot pass a row.
    [Fact]
    public void AFixtureThatDoesNotCompile_FailsTheWalk()
    {
        Assert.Contains("the fixture does not compile", Assert.IsAssignableFrom<Xunit.Sdk.XunitException>(
            Record.Exception(() => WalkFixture("db.NoSuchMember(row);", ""))).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void ATypeofOfAnotherType_IsNotReach()
    {
        Assert.Empty(Offenders(WalkReach("_ = db.Find(typeof(string), 1);")));
    }

    private static IEnumerable<Hit> Offenders(IReadOnlyList<Hit> hits)
    {
        var listed = OutsideOwner.Select(r => (r.Member, r.Name)).ToHashSet();
        return hits.Where(h => h.Kind == "owned" && h.Container != Owner && !listed.Contains((h.Method, h.Name)));
    }

    // A generic method (a local function included) that writes one of its own
    // type parameters writes passkey rows for each caller that passes the
    // entity, or a sequence of it, as that type argument. One level only.
    private static HashSet<string> Writers(IReadOnlyList<Hit> hits)
    {
        var genericWriters = hits.Where(h => h.Kind == "writes a type parameter").Select(h => h.Name).ToHashSet();
        return hits.Where(h => h.Kind == "writes rows" || h.Kind == "calls with the entity" && genericWriters.Contains(h.Name))
            .Select(h => h.Method).ToHashSet();
    }

    // Each member that adds, deletes or updates passkey rows, with the position of its first such write.
    private static Dictionary<string, int> TenantWriters(IReadOnlyList<Hit> hits)
    {
        var genericWriters = hits.Where(h => h.Kind == "writes a type parameter").Select(h => h.Name).ToHashSet();
        return hits.Where(h => h.Kind is "writes rows" or "updates rows" || h.Kind == "calls with the entity" && genericWriters.Contains(h.Name))
            .GroupBy(h => h.Method).ToDictionary(g => g.Key, g => g.Min(h => h.Position));
    }

    // Writers whose first call to the check does not come before their first write in the tree.
    private static List<string> Unchecked(IReadOnlyList<Hit> hits, string check)
    {
        var firstWrite = TenantWriters(hits);
        var firstCheck = hits.Where(h => h.Kind == "checks tenant" && h.Name == check)
            .GroupBy(h => h.Method).ToDictionary(g => g.Key, g => g.Min(h => h.Position));
        return firstWrite.Where(w => !firstCheck.TryGetValue(w.Key, out var position) || position >= w.Value)
            .Select(w => w.Key).Order(StringComparer.Ordinal).ToList();
    }

    private static HashSet<string> Uncounted(IReadOnlyList<Hit> hits)
    {
        var counting = hits.Where(h => h.Kind == "writes count").Select(h => h.Method).ToHashSet();
        return Writers(hits).Where(w => !counting.Contains(w)).ToHashSet();
    }

    private const string FixtureMember = InInfrastructure
        + "Cluckwork.Infrastructure.Fixture.Probe.Run(Microsoft.AspNetCore.Identity.IdentityUserPasskey<System.Guid>, " + UserType + ")";

    // One member, Probe.Run, compiled into the real Infrastructure compilation.
    private static IReadOnlyList<Hit> WalkFixture(string body, string members) => WalkSource($$"""
            internal sealed class Probe(AppDbContext db, UserManager<ApplicationUser> userManager,
                IUserPasskeyStore<ApplicationUser> store, IServiceProvider services,
                Microsoft.AspNetCore.Identity.EntityFrameworkCore.UserStore<ApplicationUser, ApplicationRole, AppDbContext, Guid> userStore)
            {
                public async Task Run(IdentityUserPasskey<Guid> row, ApplicationUser user)
                {
                    {{body}}
                    await Task.CompletedTask;
                }

                {{members}}
            }
            """);

    private const string FixtureTenantMember = InInfrastructure
        + "Cluckwork.Infrastructure.Fixture.Probe.Run(Microsoft.AspNetCore.Identity.IdentityUserPasskey<System.Guid>, System.Guid)";
    private const string FixtureTenantCheck = InInfrastructure + "Cluckwork.Infrastructure.Fixture.Probe.RequireTenant(System.Guid)";

    // A probe with its own tenant check; the body runs one statement per line.
    private static IReadOnlyList<Hit> WalkTenantFixture(string body) => WalkSource($$"""
            internal sealed class Probe(AppDbContext db)
            {
                public void Run(IdentityUserPasskey<Guid> row, Guid accountId)
                {
                    {{body}}
                }

                private void RequireTenant(Guid accountId) => _ = accountId;
            }
            """);

    // A probe whose only owned names are in its body.
    private static IReadOnlyList<Hit> WalkReach(string body) => WalkSource($$"""
            internal sealed class Probe(AppDbContext db, IServiceProvider services)
            {
                public void Run()
                {
                    {{body}}
                }
            }
            """);

    // The fixture must compile, or names would bind to nothing.
    private static IReadOnlyList<Hit> WalkSource(string type)
    {
        var infrastructure = CompatibilityExceptionScanner.VerifiedRealTreeInfrastructureAndDependents().Infrastructure;
        var source = $"""
            using Cluckwork.Infrastructure.Modules.Access.Identity;
            using Cluckwork.Infrastructure.Persistence;
            using Microsoft.AspNetCore.Identity;
            using Microsoft.EntityFrameworkCore;

            namespace Cluckwork.Infrastructure.Fixture;

            {type}
            """;
        var tree = CSharpSyntaxTree.ParseText(source, (CSharpParseOptions)infrastructure.SyntaxTrees.First().Options,
            Path.Combine(SourceRoot(), "Cluckwork.Infrastructure", "Fixture", "Probe.cs"));
        var model = infrastructure.AddSyntaxTrees(tree).GetSemanticModel(tree);
        var errors = model.GetDiagnostics().Where(d => d.Severity == DiagnosticSeverity.Error).ToList();
        Assert.True(errors.Count == 0, "the fixture does not compile:\n" + string.Join("\n", errors));
        return [.. WalkTree(model, tree, SourceRoot())];
    }

    private static string SourceRoot() => Path.Combine(
        GuardScanner.FindRepoRoot(AppContext.BaseDirectory) ?? throw new InvalidOperationException("Cluckwork.slnx not found"), "src");

    private static IReadOnlyList<Hit> Walk(string srcRoot)
    {
        var (infrastructure, dependents) = CompatibilityExceptionScanner.VerifiedRealTreeInfrastructureAndDependents();
        return dependents.Prepend(infrastructure)
            .SelectMany(compilation => compilation.SyntaxTrees
                .Where(t => t.FilePath.Length > 0)
                .Select(tree => (Compilation: compilation, Tree: tree)))
            .AsParallel()
            .AsOrdered()
            .SelectMany(item => WalkTree(
                CompatibilityExceptionScanner.SemanticModelFor(item.Compilation, item.Tree),
                item.Tree, srcRoot))
            .ToList();
    }

    private static IEnumerable<Hit> WalkTree(SemanticModel model, SyntaxTree tree, string srcRoot)
    {
        var root = tree.GetRoot();
        var file = Path.GetRelativePath(srcRoot, tree.FilePath).Replace('\\', '/');
        if (GuardScanner.IsMigrationShaped(file)) yield break;

        // The outermost type declaration is the container, so a primary
        // constructor's parameter, which has no enclosing member, still has one.
        Hit At(SyntaxNode node, string kind, string name)
        {
            var method = model.GetEnclosingSymbol(node.SpanStart);
            while (method is IMethodSymbol { MethodKind: MethodKind.AnonymousFunction or MethodKind.LocalFunction })
                method = method.ContainingSymbol;
            var outermost = node.Ancestors().OfType<BaseTypeDeclarationSyntax>().LastOrDefault();
            var container = outermost is null ? null : model.GetDeclaredSymbol(outermost);
            if (method is null or INamespaceSymbol) method = container;
            var line = node.GetLocation().GetLineSpan().StartLinePosition.Line + 1;
            return new Hit(kind, container is null ? "<none>" : Key(container), method is null ? "<none>" : Key(method), name, $"{file}:{line}", node.SpanStart);
        }

        foreach (var declaration in root.DescendantNodes().Where(n => n is BaseMethodDeclarationSyntax or AccessorDeclarationSyntax))
            if (model.GetDeclaredSymbol(declaration) is IMethodSymbol declared && declared.PartialImplementationPart is null)
                yield return new Hit("declares", "", Key(declared), "", file);

        foreach (var name in root.DescendantNodes().OfType<SimpleNameSyntax>())
        {
            if (IsEntityConfiguration(name, model) || IsCeremonySetDeclaration(name, model) || IsBusinessRecordList(name, model)) continue;
            var symbol = model.GetSymbolInfo(name).Symbol;
            if (symbol is null || OwnedName(symbol) is not { } owned) continue;
            yield return At(name, "owned", owned);
        }

        foreach (var node in root.DescendantNodes().Where(n => n is AssignmentExpressionSyntax
                     or PrefixUnaryExpressionSyntax or PostfixUnaryExpressionSyntax or InvocationExpressionSyntax))
        {
            var operation = model.GetOperation(node);
            if (Assigned(operation) is IPropertySymbol { Name: Count } target && Declares(target.ContainingType, UserType))
                yield return At(node, "writes count", Count);
            // A change to a stored passkey: an assignment to the entity's or its data's property. Only the tenant
            // fact reads it; an update writes no count.
            if (Assigned(operation) is IPropertySymbol updated
                && (IsPasskey(updated.ContainingType) || updated.ContainingType.ToDisplayString() == PasskeyData))
                yield return At(node, "updates rows", updated.Name);
            var invocation = operation as IInvocationOperation;
            var written = (invocation is null ? [] : WrittenEntities(invocation)).Concat(EntryStateEntities(operation)).ToList();
            if (written.Any(IsPasskey))
                yield return At(node, "writes rows", invocation?.TargetMethod.Name ?? "State");
            foreach (var parameter in written.OfType<ITypeParameterSymbol>().Where(t => t.DeclaringMethod is not null).Distinct(SymbolEqualityComparer.Default))
                yield return At(node, "writes a type parameter", TypeParameterKey(((ITypeParameterSymbol)parameter!).DeclaringMethod!, ((ITypeParameterSymbol)parameter).Ordinal));
            if (invocation is null) continue;
            if (invocation.TargetMethod.Name is "ExecuteUpdate" or "ExecuteUpdateAsync"
                && (invocation.Arguments.FirstOrDefault()?.Value.Type as INamedTypeSymbol)?.TypeArguments.FirstOrDefault() is { } bulk && IsPasskey(bulk))
                yield return At(node, "updates rows", invocation.TargetMethod.Name);
            if (invocation.TargetMethod.Name == "RequireTenant"
                && model.GetEnclosingSymbol(node.SpanStart) is IMethodSymbol { MethodKind: not (MethodKind.LocalFunction or MethodKind.AnonymousFunction) } member
                && invocation.Arguments is [{ Value: var argument }]
                && Unconverted(argument) is IParameterReferenceOperation { Parameter: var checkedFarm }
                && SymbolEqualityComparer.Default.Equals(checkedFarm.ContainingSymbol, member))
                yield return At(node, "checks tenant", Key(invocation.TargetMethod));
            var arguments = invocation.TargetMethod.TypeArguments;
            for (var i = 0; i < arguments.Length; i++)
                if (IsPasskey(arguments[i]) || ElementTypes(arguments[i]).Any(IsPasskey))
                    yield return At(node, "calls with the entity", TypeParameterKey(invocation.TargetMethod.OriginalDefinition, i));
            if (invocation.TargetMethod is { Name: "Set", TypeArguments: [var entity] }
                && entity.ToDisplayString() == CeremonyType)
                yield return At(node, "set", CeremonySet);
        }
    }

    private static string? OwnedName(ISymbol symbol)
    {
        var type = symbol as INamedTypeSymbol ?? symbol.ContainingType;
        var definition = type?.OriginalDefinition.ToDisplayString();
        return symbol switch
        {
            _ when definition is "Microsoft.AspNetCore.Identity.PasskeyHandler<TUser>" or "Microsoft.AspNetCore.Identity.IPasskeyHandler<TUser>" => Handler,
            _ when definition is "Microsoft.AspNetCore.Identity.IdentityPasskeyOptions" => Options,
            _ when definition is PasskeyEntity => Entity,
            _ when definition is CeremonyType => CeremonyEntity,
            IMethodSymbol method when definition is "Microsoft.AspNetCore.Identity.UserManager<TUser>" && method.Name.Contains("Passkey", StringComparison.Ordinal) => ManagerOrStore,
            _ when definition is "Microsoft.AspNetCore.Identity.IUserPasskeyStore<TUser>" => ManagerOrStore,
            IMethodSymbol method when ImplementsPasskeyStore(method) => ManagerOrStore,
            IPropertySymbol { Name: UserPasskeys } when type!.ContainingNamespace.ToDisplayString() == "Microsoft.AspNetCore.Identity.EntityFrameworkCore" => UserPasskeys,
            IPropertySymbol { Name: Ceremonies } when Declares(type, "Cluckwork.Infrastructure.Persistence.AppDbContext") => Ceremonies,
            IPropertySymbol { Name: Count } when Declares(type, UserType) => Count,
            _ => null,
        };
    }

    // A store class's own passkey methods count as the interface's.
    private static bool ImplementsPasskeyStore(IMethodSymbol method) =>
        method.ContainingType.AllInterfaces
            .Where(i => i.OriginalDefinition.ToDisplayString() == "Microsoft.AspNetCore.Identity.IUserPasskeyStore<TUser>")
            .SelectMany(i => i.GetMembers().OfType<IMethodSymbol>())
            .Any(member => SymbolEqualityComparer.Default.Equals(method.ContainingType.FindImplementationForInterfaceMember(member), method));

    private const string PasskeyEntity = "Microsoft.AspNetCore.Identity.IdentityUserPasskey<TKey>";
    private const string PasskeyData = "Microsoft.AspNetCore.Identity.IdentityPasskeyData";

    // The entity types a write adds or deletes rows of: UserManager's or the
    // store's add and remove (the passkey), a bulk delete, an Add, Remove,
    // Attach or Update (and their Range forms) on a set, a set's Local view or
    // the context, a Local view's Clear, or a change tracker's TrackGraph. Each argument is read by
    // its type: the entity, or any array, collection expression or
    // IEnumerable<> of it.
    private static IEnumerable<ITypeSymbol> WrittenEntities(IInvocationOperation invocation)
    {
        var method = invocation.TargetMethod;
        if (OwnedName(method) == ManagerOrStore)
            return method.Name.StartsWith("AddOrUpdate", StringComparison.Ordinal) || method.Name.StartsWith("Remove", StringComparison.Ordinal)
                ? [invocation.SemanticModel!.Compilation.GetTypeByMetadataName("Microsoft.AspNetCore.Identity.IdentityUserPasskey`1")!] : [];
        if (method.Name is "ExecuteDelete" or "ExecuteDeleteAsync")
            return (invocation.Arguments.FirstOrDefault()?.Value.Type as INamedTypeSymbol)?.TypeArguments.Take(1) ?? [];
        if (method.Name == "TrackGraph" && Declares(method.ContainingType, "Microsoft.EntityFrameworkCore.ChangeTracking.ChangeTracker"))
            return invocation.Arguments.Take(1).SelectMany(a => EntitiesOf(a.Value));
        if (method.Name is not ("Add" or "AddAsync" or "AddRange" or "AddRangeAsync" or "Attach" or "AttachRange"
            or "Update" or "UpdateRange" or "Remove" or "RemoveRange" or "Clear"))
            return [];
        // The set or view by its declaring type, or by the receiver's own type
        // when the call goes through an interface such as ICollection<T>.
        foreach (var set in new[] { method.ContainingType, Unconverted(invocation.Instance)?.Type as INamedTypeSymbol })
            if (set?.OriginalDefinition.ToDisplayString()
                is "Microsoft.EntityFrameworkCore.DbSet<TEntity>" or "Microsoft.EntityFrameworkCore.ChangeTracking.LocalView<TEntity>")
                return [set.TypeArguments[0]];
        return Declares(method.ContainingType, "Microsoft.EntityFrameworkCore.DbContext")
            ? method.TypeArguments.Concat(invocation.Arguments.SelectMany(a => EntitiesOf(a.Value)))
            : [];
    }

    // The entity types of db.Entry(row).State = …, through the generic entry
    // or the object one, given inline or as a local initialized from Entry(…),
    // also as entry?.State = … or as one element of a deconstruction. Detached
    // and Unchanged add or delete nothing. A local's reassignment is not
    // followed.
    private static IEnumerable<ITypeSymbol> EntryStateEntities(IOperation? operation) => operation switch
    {
        IDeconstructionAssignmentOperation { Target: ITupleOperation targets } deconstruction =>
            targets.Elements.SelectMany((target, i) => StateEntities(target,
                Unconverted(deconstruction.Value) is ITupleOperation values && values.Elements.Length == targets.Elements.Length
                    ? values.Elements[i] : null)),
        IAssignmentOperation assignment => StateEntities(assignment.Target, assignment.Value),
        _ => [],
    };

    private static IEnumerable<ITypeSymbol> StateEntities(IOperation target, IOperation? value)
    {
        if (target is not IPropertyReferenceOperation { Property.Name: "State" } reference
            || !Declares(reference.Property.ContainingType, "Microsoft.EntityFrameworkCore.ChangeTracking.EntityEntry")
            || Unconverted(value) is IFieldReferenceOperation { Field.Name: "Detached" or "Unchanged" })
            return [];
        var instance = Receiver(reference.Instance);
        if (instance?.Type is INamedTypeSymbol { TypeArguments: [var entity] })
            return [entity];
        return Initializer(instance) is IInvocationOperation { TargetMethod.Name: "Entry" } entry
            ? entry.Arguments.SelectMany(a => EntitiesOf(a.Value))
            : [];
    }

    // The value a null-conditional access reads: entry in entry?.State.
    private static IOperation? Receiver(IOperation? instance)
    {
        if (instance is not IConditionalAccessInstanceOperation) return instance;
        for (var parent = instance.Parent; parent is not null; parent = parent.Parent)
            if (parent is IConditionalAccessOperation access) return access.Operation;
        return null;
    }

    private static string TypeParameterKey(IMethodSymbol method, int ordinal) => $"{Key(method)} #{ordinal}";

    private static IOperation? Initializer(IOperation? operation) => operation is ILocalReferenceOperation local
        ? local.Local.DeclaringSyntaxReferences
            .Select(reference => local.SemanticModel?.GetOperation(reference.GetSyntax()))
            .OfType<IVariableDeclaratorOperation>()
            .Select(declarator => Unconverted(declarator.Initializer?.Value))
            .FirstOrDefault()
        : operation;

    private static IOperation? Unconverted(IOperation? operation)
    {
        while (operation is IConversionOperation conversion) operation = conversion.Operand;
        return operation;
    }

    private static IEnumerable<ITypeSymbol> EntitiesOf(IOperation value) => Unconverted(value) switch
    {
        IArrayCreationOperation { Initializer: { } items } => items.ElementValues.SelectMany(EntitiesOf),
        ICollectionExpressionOperation collection => collection.Elements.SelectMany(e => EntitiesOf(e is ISpreadOperation spread ? spread.Operand : e)),
        { Type: { } type } => ElementTypes(type).Prepend(type),
        _ => [],
    };

    private static IEnumerable<ITypeSymbol> ElementTypes(ITypeSymbol type) => type is IArrayTypeSymbol array
        ? [array.ElementType]
        : type.AllInterfaces.Prepend(type as INamedTypeSymbol).OfType<INamedTypeSymbol>()
            .Where(i => i.OriginalDefinition.SpecialType == SpecialType.System_Collections_Generic_IEnumerable_T)
            .Select(i => i.TypeArguments[0]);

    private static bool IsPasskey(ITypeSymbol? type) => type?.OriginalDefinition.ToDisplayString() == PasskeyEntity;

    private static IPropertySymbol? Assigned(IOperation? operation) => operation switch
    {
        IAssignmentOperation { Target: IPropertyReferenceOperation reference } => reference.Property,
        IIncrementOrDecrementOperation { Target: IPropertyReferenceOperation reference } => reference.Property,
        _ => null,
    };

    private static bool Declares(INamedTypeSymbol? type, string name)
    {
        for (var current = type; current is not null; current = current.BaseType)
            if (current.ToDisplayString() == name) return true;
        return false;
    }

    // A typeof in PlatformBusinessRecords.Contribution, which lists the passkey
    // and ceremony types; it reaches no row.
    private static bool IsBusinessRecordList(SyntaxNode node, SemanticModel model) =>
        node.Ancestors().Any(a => a is TypeOfExpressionSyntax)
        && node.Ancestors().OfType<VariableDeclaratorSyntax>().Any(v => model.GetDeclaredSymbol(v) is IFieldSymbol { Name: "Contribution" } field
            && field.ContainingType.ToDisplayString() == "Cluckwork.Infrastructure.Persistence.PlatformBusinessRecords");

    // The PasskeyCeremonies set's own declaration names the ceremony type; the
    // set test holds its getter to the one Set<PasskeyCeremony>().
    private static bool IsCeremonySetDeclaration(SyntaxNode node, SemanticModel model) =>
        node.Ancestors().OfType<PropertyDeclarationSyntax>().Any(p => model.GetDeclaredSymbol(p) is IPropertySymbol { Name: Ceremonies } set
            && Declares(set.ContainingType, "Cluckwork.Infrastructure.Persistence.AppDbContext"));

    // The entity configurations of the passkey, the ceremony and the user,
    // which map the table and set the count's default and check constraint.
    private static bool IsEntityConfiguration(SyntaxNode node, SemanticModel model) =>
        node.Ancestors().OfType<TypeDeclarationSyntax>().Any(t => model.GetDeclaredSymbol(t) is INamedTypeSymbol type
            && type.AllInterfaces.Any(i => i.OriginalDefinition.ToDisplayString() == "Microsoft.EntityFrameworkCore.IEntityTypeConfiguration<TEntity>"
                && i.TypeArguments.Single().ToDisplayString() is UserType or CeremonyType or "Microsoft.AspNetCore.Identity.IdentityUserPasskey<System.Guid>"));

    private static string Key(ISymbol symbol) => $"{symbol.ContainingAssembly?.Name}: {symbol.ToDisplayString()}";
}
