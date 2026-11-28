namespace Cluckwork.Application.Tests.TenantBypass;

// One classified filter-free-set site (#632). The key joins the identity fields exactly as written; Reason is
// stored as written and trimmed where it is read.
internal sealed record FilterFreeSetSite(string Symbol, string Set, string Signature, string Reason)
{
    internal string Key => string.Join("\t", Symbol, Set, Signature);
}

// #536 Part 1: the db.<filter-free-set> query-site classifications, the stability baseline for the
// filter-free-set leg. GuardScanner.ScanFilterFreeSet walks EVERY db.<Table> access where <Table> is a
// filter-free entity (no global query filter), in two tracks:
//
//   TENANT track: sets whose entity carries an AccountId property (Users, RefreshTokens,
//     IdempotencyRecord). Candidate = a site whose enclosing statement has no "AccountId" compare.
//   NON-TENANT track: sets whose CLR entity declares no AccountId property (Roles, UserClaims, UserLogins,
//     RoleClaims, DurableJob, and UserRoles and UserTokens, which since #670 and #1276 carry a SHADOW
//     AccountId column the write guards stamp and token, and stay on this stricter track). Candidate =
//     EVERY db.<Table> access, because there is no AccountId to compare.
//
// Review P1-2 added the non-tenant track: the original leg walked only the tenant sets, so a future
// unscoped query against db.UserRoles, db.Roles or db.DurableJobs would have passed silently.
//
// Why a classification list and not a pure shape gate: the shape check cannot tell a by-id, by-hash or
// caller-scoped query (safe) from an unscoped one (a tenant leak). Reviewer M4/F4 named this: the leg
// proves "shape, not provenance". So each candidate is recorded with the REASON it is scoped, and
// TenantBypassRealTreeTests.RealSourceTree_FilterFreeSetSitesAreStableAndClassified fails when a candidate
// is unclassified, a classified site disappears, or a row is malformed, duplicated or still needs-review.
// Nothing is silently un-banned.
//
// Identity (#632): enclosing symbol, db.<Set> and signature, with NO file or line. Keyed by file:line,
// edits that left the queries untouched moved rows in #601 (eight IdentityProvider rows), #609/#606
// (three) and #627 (two db.Roles rows, 457->469 and 500->512). #604 set "revisit after the third
// occurrence"; #632 was that revisit.
//   * Symbol: the method in Roslyn display form, exactly as the scanner reports it. Renaming the method,
//     or moving the query into another one, requires re-pinning: both change which code is asserted safe.
//   * Signature: 8 hex characters of SHA-256 over the enclosing query's Roslyn TOKENS. Comments are trivia
//     and drop out, whitespace between tokens is normalized, and every literal is kept exactly. The scope
//     is the innermost statement, arrow body, accessor, initializer or member declaration containing the
//     query; an expression-bodied property has no statement, and taking one anyway hashed the bare
//     `db.Users` and missed the predicate (#698 review). Editing the query, including a value inside a
//     string literal, changes the signature on purpose: a changed query is a re-review, not a move. A
//     trailing "#N" appears only for a statement that queries the same set more than once.
//   Identities must be unique. Two rows with one identity fail the guard rather than one silently
//   excusing the other.
//
// Classifying a new query: run TenantBypassRealTreeTests. Each unclassified candidate prints its three
// tab-separated identity fields and its file:line. Add a row with those fields copied exactly and a reason
// naming the scoping mechanism (by-id, by-hash, by-key, scoped-by-join, scoped-by-user-id,
// scoped-by-account, global-reference, non-tenant-sweep, or insert-only for an Add that queries
// nothing), or fix the query. The file:line is for finding the code and is not part of the key. The
// reason is a human assertion, not a machine proof; `needs-review` is the sentinel, and a row carrying
// it fails the test until the site is classified or the query is fixed.
internal static class FilterFreeSetSites
{
    internal static IReadOnlyList<FilterFreeSetSite> All { get; } =
    [
        new("Cluckwork.Infrastructure.Modules.Access.Identity.AccessSeedLookup.OwnerRoleExistsAsync(CancellationToken ct)",
            "db.Roles", "36c0e024",
            "global-reference: non-Production simulation fixture port (#858) checks the migration-baked Owner role (AspNetRoles is farm-wide reference data); the seeder calls it at unresolved tenant by design (#279)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.AccountScopedUserValidator.ValidateAsync(UserManager<ApplicationUser> manager, ApplicationUser user)",
            "db.Users", "104f7fd4",
            "by-id: re-reads the current user by primary key (candidate.Id == user.Id) to compare against the persisted row; the user's account is already resolved by the caller. #529 legacy-import guard."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.AccountUserDirectory.FindByAccountRoleAsync(Guid accountId, string roleName, CancellationToken ct)",
            "db.Roles", "f4f82571",
            "global-reference: AspNetRoles has no AccountId column — roles are farm-wide reference data (the four base roles are global); the query is scoped by the join to the tenant's UserRows, not by an account predicate."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.AccountUserDirectory.FindByAccountRoleAsync(Guid accountId, string roleName, CancellationToken ct)",
            "db.UserRoles", "f4f82571",
            "scoped-by-join: the role query joins db.Users (which carries AccountId) on user.Id, and the WHERE names user.AccountId == accountId; the UserRoles join is therefore tenant-scoped transitively."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.AdminRecoveryService.RecoverAsync(string? email, Guid? accountId, string? reason, CancellationToken ct)",
            "db.Users", "59037298",
            "by-id+account: break-glass recovery looks up the user by email within the recovered account; the method takes accountId and the lookup is scoped to it. #265."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.FirstRunStatusService.IsProvisionedAsync(CancellationToken ct)",
            "db.Roles", "fd78330f",
            "global-reference: role lookup by name (AspNetRoles is farm-wide reference data); scoped by the join to the tenant's user rows."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.FirstRunStatusService.IsProvisionedAsync(CancellationToken ct)",
            "db.UserRoles", "fd78330f",
            "scoped-by-join: checks the Owner role by joining db.Users (carries AccountId) on user.Id; tenant-scoped transitively through the user row."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider.CompletePasswordChangeAsync(ApplicationUser user, FactorOutcome.Accepted? accepted, CancellationToken token)",
            "db.RefreshTokens", "85bb8ce6",
            "by-user: db.RefreshTokens.Add of the caller's fresh pair after a password change; NewToken copies AccountId from the changed user's own row (#1279)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider.CountOtherActiveOwnersAsync(Guid accountId, Guid excludingUserId, CancellationToken token)",
            "db.Roles", "7bf2855e",
            "global-reference: Owner-role filter by name in the owner-count (AspNetRoles is farm-wide reference data)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider.CountOtherActiveOwnersAsync(Guid accountId, Guid excludingUserId, CancellationToken token)",
            "db.UserRoles", "7bf2855e",
            "scoped-by-user-id: counts other active Owners by joining UserRoles on the user id (account-unique) and the user's AccountId == accountId."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider.DisableUserAsync(Guid accountId, Guid userId, Guid actingUserId, string? reason, CancellationToken ct)",
            "db.Roles", "70e611c5",
            "global-reference: role lookup by name in the disable path (AspNetRoles is farm-wide reference data)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider.DisableUserAsync(Guid accountId, Guid userId, Guid actingUserId, string? reason, CancellationToken ct)",
            "db.UserRoles", "70e611c5",
            "scoped-by-user-id: DisableUser READS the target's Owner membership by userRole.UserId == userId (account-unique) for the last-Owner check; it writes no role row (it disables the user, rotates the stamp, bumps the epoch, revokes refresh tokens)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.AccessLookup.GetEffectiveRoleAsync(Guid accountId, Guid userId, CancellationToken ct)",
            "db.Roles", "4adcdb84",
            "global-reference: role name resolution in the effective-role routine (#612; IAccessLookup owns it since #857) (AspNetRoles is farm-wide reference data)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.AccessLookup.GetEffectiveRoleAsync(Guid accountId, Guid userId, CancellationToken ct)",
            "db.UserRoles", "4adcdb84",
            "scoped-by-account: the effective-role routine (#612; owned by IAccessLookup since #857) loads the user's roles; the method takes accountId and has already confirmed the user is an ACTIVE member of it via a preceding db.Users AnyAsync(u.Id == userId && u.AccountId == accountId && u.DisabledAt == null) check."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider.GetUserAsync(Guid accountId, Guid userId, CancellationToken ct)",
            "db.Roles", "3696c8d2",
            "global-reference: role name resolution in GetUser (AspNetRoles is farm-wide reference data)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider.GetUserAsync(Guid accountId, Guid userId, CancellationToken ct)",
            "db.UserRoles", "3696c8d2",
            "scoped-by-account: GetUser loads the user's roles; the method takes accountId and the user lookup is scoped to it."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider.InspectGraceReplacementAsync(RefreshToken revoked, DateTimeOffset now, CancellationToken ct)",
            "db.RefreshTokens", "2c93fbd6",
            "by-root-lineage: attaches only the replacement entity projected by the fresh hash + UserId + AccountId parent/child inspection; Attach performs no query and the later CAS save retains the row's AccountId."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider.ListUsersAsync(Guid accountId, CancellationToken ct)",
            "db.Roles", "2eb84bd1",
            "global-reference: role name resolution in ListUsers (AspNetRoles is farm-wide reference data)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider.ListUsersAsync(Guid accountId, CancellationToken ct)",
            "db.UserRoles", "2eb84bd1",
            "scoped-by-account: lists the account's users with their roles; the query carries u.AccountId == accountId (the UserRoles join is scoped by the user rows)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider.LoginAsync(Guid accountId, string email, string password, CancellationToken ct)",
            "db.RefreshTokens", "9d5e17f7",
            "by-hash: login rotates the user's refresh tokens by user id (account-unique); the token hash embeds the account."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider.SignInOwnedAsync(Func<CancellationToken, Task<Result<AcceptedSignIn<T>>>> prove, CancellationToken ct)",
            "db.RefreshTokens", "265fde4a",
            "insert-only: adds the refresh row the login code step or passkey sign-in mints for the user VerifyAsync accepted, after the tenant resolves to that user's account; the interceptor checks its AccountId (#1278, #1285)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider.MintedTokenIsDurableAsync(string mintedHash)",
            "db.RefreshTokens", "737b7a77",
            "by-hash: the post-save durability probe uses the hash of 256-bit random bytes minted by this single attempt and not yet exposed; presence proves this attempt's transaction committed."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider.RefreshAsync(string refreshToken, CancellationToken ct, Guid? expectedAccountId)",
            "db.RefreshTokens", "84591a87",
            "by-hash: refresh-token rotation reads by token hash; the hash is account-scoped by construction."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider.RefreshAsync(string refreshToken, CancellationToken ct, Guid? expectedAccountId)",
            "db.RefreshTokens", "9d5e17f7",
            "by-hash: same rotation path, second read by token hash."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.UserSessionControl.RequireActiveOwnerAsync(Guid accountId, Guid actingUserId, CancellationToken token)",
            "db.Roles", "3436ce6b",
            "global-reference: role lookup by name in the Owner check (AspNetRoles is farm-wide reference data)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.UserSessionControl.RequireActiveOwnerAsync(Guid accountId, Guid actingUserId, CancellationToken token)",
            "db.UserRoles", "3436ce6b",
            "scoped-by-user-id: checks the acting user's Owner role by userRole.UserId == actingUserId (the user id is account-unique); the Role join is to global reference data."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.UserSessionControl.RevokeAllActiveForUserAsync(Guid userId, DateTimeOffset now, CancellationToken ct)",
            "db.OAuthAuthorizations", "1e34f773",
            "scoped-by-user-id: OAuth authorizations carry no AccountId (#795); the subject is the user whose credential epoch the same transaction bumps, already loaded within the caller's account (#1229)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.UserSessionControl.RevokeAllActiveForUserAsync(Guid userId, DateTimeOffset now, CancellationToken ct)",
            "db.OAuthTokens", "9895b22e",
            "scoped-by-user-id: OAuth tokens carry no AccountId (#795); the subject is the user whose credential epoch the same transaction bumps, already loaded within the caller's account (#1229)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.UserSessionControl.RevokeAllActiveForUserAsync(Guid userId, int? issuedEpoch, DateTimeOffset now, RefreshRevocationReason reason, CancellationToken ct)",
            "db.RefreshTokens", "e6f5fdf8",
            "by-user: revokes all active tokens for a user by user id (account-unique)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider.RevokeRefreshTokenAsync(string refreshToken, CancellationToken ct, Guid? expectedAccountId)",
            "db.RefreshTokens", "1a753d3f",
            "by-hash: logout attribution reads by the globally unique opaque credential hash, then immediately compares the projected AccountId when a farm was selected; the projection is part of that scope gate. Review P1-3 surfaced this candidate because the old Contains(\"AccountId\") check mistook a projection for a predicate."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.PersistentStepUpGrantRegistry.IsRevokedByLogoutAsync(Guid userId, int grantEpoch, CancellationToken ct)",
            "db.Users", "5e42ce0b",
            "by-id: checks revocation by the user's StepUpLogoutEpoch (account-unique)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.PersistentStepUpGrantRegistry.RecordLogoutAsync(Guid userId, CancellationToken ct)",
            "db.Users", "8f838564",
            "by-id: records a logout by bumping the user's StepUpLogoutEpoch (account-unique)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.PersistentStepUpGrantRegistry.TryConsumeIfNotLoggedOutAsync(Guid userId, Guid jti, int grantEpoch, DateTimeOffset expiresAt, DateTimeOffset now, CancellationToken ct)",
            "db.Users", "5e42ce0b",
            "by-id: reads the user's StepUpLogoutEpoch by user id (account-unique) to check the grant is not revoked; #338 shared-state."),
        new("Cluckwork.Infrastructure.Modules.Access.OAuth.ConnectedApps.DisconnectAsync(Guid accountId, Guid userId, string clientId, CancellationToken ct)",
            "db.OAuthAuthorizations", "27c45816",
            "caller-scoped: OAuth authorizations carry no AccountId (#795); the subject is a user the same transaction first confirmed is on the caller's farm (db.Users with an AccountId compare), and the client id narrows it to one app (#799)."),
        new("Cluckwork.Infrastructure.Modules.Access.OAuth.ConnectedApps.DisconnectAsync(Guid accountId, Guid userId, string clientId, CancellationToken ct)",
            "db.OAuthTokens", "a590b0ad",
            "caller-scoped: OAuth tokens carry no AccountId (#795); revoked only for the subject and app whose authorizations the same transaction just revoked after confirming the user is on the caller's farm (#799)."),
        new("Cluckwork.Infrastructure.Modules.Access.OAuth.ConnectedApps.RecordUseAsync(Guid authorizationId, CancellationToken ct)",
            "db.OAuthAuthorizations", "401fddaf",
            "by-id: stamps last use on the one authorization the request's own token names, after CredentialEpochMiddleware found its credentials Current (#799, #1229)."),
        new("Cluckwork.Infrastructure.Modules.Access.OAuth.ConnectedApps.RevokeSupersededTokenAsync(Guid tokenId, CancellationToken ct)",
            "db.OAuthTokens", "d7587af8",
            "by-id: revokes the one token the request presented, after OpenIddict validated it and CredentialEpochMiddleware found its epoch superseded (#1229)."),
        new("Cluckwork.Infrastructure.Modules.Access.OAuth.ConnectedApps.ListAsync(Guid userId, CancellationToken ct)",
            "db.OAuthAuthorizations", "655df196",
            "by-id: the signed-in user's own authorizations, by subject; a user id is account-unique (#799)."),
        new("Cluckwork.Infrastructure.Modules.Access.OAuth.ConnectedApps.ListFarmAsync(Guid accountId, CancellationToken ct)",
            "db.OAuthAuthorizations", "29677562",
            "caller-scoped: OAuth authorizations carry no AccountId (#795); the subjects are the farm's users, selected from db.Users by AccountId in the same statement (#799)."),
        new("Cluckwork.Infrastructure.Modules.Access.OAuth.OAuthPurge.PurgeAsync(DateTimeOffset pruneBefore, TimeSpan unapprovedWindow, CancellationToken ct)",
            "db.OAuthApplications", "7aeefcf8",
            "non-tenant table: OAuth applications carry no AccountId (#795); the sweep deletes, across the deployment under the single-leader gate (#271), applications older than the unapproved window with no authorization or token (#797)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.RefreshTokenPurge.DeleteExpiredBatchAsync(DateTimeOffset cutoff, int batchSize, CancellationToken ct)",
            "db.RefreshTokens", "7d79d25a",
            "non-tenant sweep: purges expired refresh tokens across all tenants (single-leader gate #271); scoped by expiry."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.StepUpGrantService.ValidateAsync(Guid accountId, Guid userId, string? stepUpToken, CancellationToken ct)",
            "db.Users", "ed4ecf61",
            "by-id: validates the grant's security stamp by user id (account-unique), then rejects when the persisted user's AccountId does not match the grant account; the read is no-tracking so a later account-locked mutation cannot identity-resolve this pre-lock row."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.TwoFactorCredentials.AddRow(Guid userId, string name, string? value)",
            "db.UserTokens", "7edc5d75",
            "insert-only: adds one Cluckwork token row and queries nothing; the interceptor stamps its shadow AccountId from the resolved tenant, and the composite FK (UserId, AccountId) -> AspNetUsers refuses another farm's user and any add under no tenant (#1276)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.TwoFactorCredentials.RemoveRow(IdentityUserToken<Guid> row)",
            "db.UserTokens", "42194945",
            "by-row: removes one tracked row that Rows() loaded, so UserId, the shadow AccountId and LoginProvider already scope it; the interceptor and the AccountId concurrency token refuse another farm's row (#1278)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.UserSessionControl.ReissueActingSessionAsync(Guid accountId, Guid userId, CancellationToken ct)",
            "db.RefreshTokens", "213c3d99",
            "by-user: db.RefreshTokens.Add of the acting session's fresh pair after a factor change (enrolment confirm, turn-off, a first passkey, a passkey removal); NewToken copies AccountId from the user row read by Id and AccountId (#1277, #1280, #1284)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.PasskeyCredentials.RegisterAsync(ConsumedCeremony ceremony, Guid accountId, Guid userId, string credentialJson, string name, string requestHost, CancellationToken ct)",
            "db.UserPasskeys", "91e438e5",
            "by-user: db.UserPasskeys.Add of the caller's new passkey, under the user-row lock; the interceptor stamps AccountId from the resolved tenant and the composite key refuses another farm's user (#1284)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.PasskeyCeremonyPurge.DeleteExpiredBatchAsync(DateTimeOffset cutoff, int batchSize, CancellationToken ct)",
            "db.PasskeyCeremonies", "fa6ee96d",
            "non-tenant sweep: deletes expired passkey ceremonies across all farms; passkey_ceremonies has no AccountId (#1282 decision 3); scoped by expiry."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.PasskeyCredentials.FindOwnerAsync(string credentialJson, CancellationToken ct)",
            "db.UserPasskeys", "97734a9f",
            "the one passkey lookup made before the farm is known; by credential ID, a routing hint that the signer check after the handler confirms (#1282 decision 11, #1285)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.PasskeyCredentials.CountAllAsync(CancellationToken ct)",
            "db.UserPasskeys", "74256bce",
            "non-tenant count: how many passkeys exist in every farm, for the serving start's Passkeys.OffWithPasskeys warning; returns a number, never a row (#1282 decision 5)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.PasskeyCredentials.InsertCeremonyAsync(CeremonyPurpose purpose, Guid? userId, string state, CancellationToken ct)",
            "db.PasskeyCeremonies", "51edd811",
            "by-key: db.PasskeyCeremonies.Add of one new ceremony with a random Id; the table has no AccountId, and a bound ceremony stores the caller's UserId, which fixes the farm (#1282 decision 3)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.PasskeyCredentials.UsersWithPasskeysAsync(Guid accountId, CancellationToken ct)",
            "db.UserPasskeys", "b2b8c677",
            "scoped-by-account: the users of one farm who have a passkey, for clear-passkeys; filters the shadow AccountId == accountId and returns only user ids (#1284)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.PasskeyCredentials.Rows(Guid accountId, Guid userId)",
            "db.UserPasskeys", "5b1473de",
            "scoped-by-account: the one query root for a user's passkeys; filters UserId == userId and the shadow AccountId == accountId (#1284)."),
        new("Cluckwork.Infrastructure.Modules.Access.Identity.TwoFactorCredentials.Rows(Guid accountId, Guid userId)",
            "db.UserTokens", "7fdf5c57",
            "scoped-by-account: the one query root for two-factor rows; filters UserId == userId, the shadow AccountId == accountId and LoginProvider == Cluckwork (#1276)."),
        new("Cluckwork.Infrastructure.Jobs.DurableJobWorker.ProcessPendingJobsAsync(CancellationToken ct)",
            "db.DurableJobs", "b4b9ba61",
            "non-tenant table: DurableJob has no AccountId column by design (#271 at-most-one-leader lease, single-leader gate); the worker runs with no tenant resolved and polls by status/RunAfter."),
        new("Cluckwork.Infrastructure.Jobs.IdempotencyRecordPurgeSweep.RunAsync(CancellationToken ct)",
            "db.IdempotencyRecords", "dae8fb8e",
            "non-tenant sweep: second purge query in the same sweep; scoped by expiry."),
        new("Cluckwork.Infrastructure.Jobs.IdempotencyRecordPurgeSweep.RunAsync(CancellationToken ct)",
            "db.IdempotencyRecords", "d5b16b0c",
            "non-tenant sweep: purges expired records across all tenants (runs under the single-leader gate #271 with no tenant resolved); scoped by expiry, not by account."),
        new("Cluckwork.Api.Hosting.PlaintextDataProtectionKeyGuard.EnsureNoPlaintextDataProtectionKeysAsync(IServiceScopeFactory scopes, CancellationToken cancellationToken)",
            "db.DataProtectionKeys", "f2781570",
            "non-tenant table: DataProtectionKey has no AccountId because one key ring serves every farm (#794); the Production serving guard reads every key at host start to refuse plaintext ones before any tenant exists."),
        new("Cluckwork.Api.Cli.RewrapKeyRingCliCommand.RunAsync(WebApplication app, string[] args)",
            "db.DataProtectionKeys", "9f790d29",
            "non-tenant table: DataProtectionKey has no AccountId because one key ring serves every farm (#794); the rewrap-key-ring operator verb loads every key to re-encrypt it under the current certificate (#1420)."),
    ];
}
