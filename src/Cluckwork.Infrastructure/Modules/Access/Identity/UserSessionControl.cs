using System.Security.Cryptography;
using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Farm.Accounts;
using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using OpenIddict.Abstractions;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// The session and Owner checks that IdentityProvider, the passkey service and
// PasswordChangeService share after UserRowLock.LoadLockedAsync: ending a user's sessions
// and connected apps, the acting device's fresh pair, and the Owner re-check under
// the account lock. The caller owns the transaction, saves and commits.
public sealed class UserSessionControl(
    AppDbContext db,
    UserManager<ApplicationUser> userManager,
    IJwtTokenService jwtTokenService,
    IOptions<JwtOptions> jwtOptions,
    TimeProvider timeProvider,
    IAccountRepository accounts,
    ILoggerFactory loggerFactory)
{
    // Keep Auth.RefreshRevocationFailed under the category it used before the split.
    private const string RefreshLogCategory = "Cluckwork.Infrastructure.Modules.Access.Identity.IdentityProvider";
    private readonly ILogger logger = loggerFactory.CreateLogger(RefreshLogCategory);

    // #1280, #1277: turn-off, start and regenerate spend their step-up grant before
    // they take the user-row lock, so a password reset, an enrolment or a disable
    // can land in between. Each bumps the epoch, so the session that asked is then
    // stale: it must not change the factor or receive a key or codes.
    internal static readonly Error CredentialsSuperseded =
        new(CredentialErrorCodes.Superseded, "Your credentials have been superseded. Sign in again.");

    // Re-verify the ACTOR is still authorized, INSIDE the caller's account-
    // locked transaction. ASP.NET's authorization middleware checked their role
    // once, at the START of the request — before the transaction, and before
    // the account lock, ever ran. Without this, an Owner whose own demotion (or
    // disable) committed while their UNRELATED request sat queued behind the
    // lock could still complete it afterwards. A disabled actor retains its
    // Owner ROLE ROW — only authentication is blocked — so DisabledAt is
    // checked here too, not just effective role.
    //
    // MUST be a fresh, untracked read (AsNoTracking + a plain join, not
    // db.Users.FirstOrDefaultAsync/userManager.GetRolesAsync): the step-up
    // paths already ran this actor through StepUpGrantService.ValidateAsync's
    // userManager.FindByIdAsync BEFORE the transaction started, on this SAME
    // scoped DbContext. EF's identity map means any later TRACKED query for the
    // same PK returns that cached instance's property values — NOT a fresh row
    // — silently defeating this whole re-check (codex review, PR #475).
    //
    // Shared by ChangeUserRoleAsync (#355) and DisableUserAsync/
    // EnableUserAsync (#356): "who may remove an Owner's access" is one rule,
    // and three copies of it is three chances to fix only two.
    internal async Task<Result> RequireActiveOwnerAsync(
        Guid accountId, Guid actingUserId, CancellationToken token)
    {
        var actorRow = await db.Users.AsNoTracking()
            .Where(u => u.Id == actingUserId && u.AccountId == accountId)
            .Select(u => new { u.DisabledAt })
            .SingleOrDefaultAsync(token);
        if (actorRow is null || actorRow.DisabledAt is not null)
            return Result.Failure(AppError.Forbidden());

        var actorIsOwner = await (
            from userRole in db.UserRoles
            join r in db.Roles on userRole.RoleId equals r.Id
            where userRole.UserId == actingUserId && r.Name == Cluckwork.Domain.Modules.Farm.Contracts.Roles.Owner
            select r.Name).AnyAsync(token);

        return actorIsOwner ? Result.Success() : Result.Failure(AppError.Forbidden());
    }

    // The two-factor reset and the Owner's passkey removal take the account lock
    // and then re-check the actor, with nothing between. Role, email, disable and
    // enable load their target between the two, so a missing target answers 404
    // before the actor check; they call RequireActiveOwnerAsync themselves.
    internal async Task<Result> LockAccountAsActiveOwnerAsync(
        Guid accountId, Guid actingUserId, CancellationToken token)
    {
        var lockedAccount = await accounts.GetCurrentLockedAsync(token);
        if (lockedAccount is null || lockedAccount.Id != accountId)
            return Result.Failure(Error.NotFound("Accounts", accountId));
        return await RequireActiveOwnerAsync(accountId, actingUserId, token);
    }

    // signedInAt is the lineage's last full sign-in (#1274 decision 8): now at
    // a login mint, copied forward by rotation.
    internal RefreshToken NewToken(ApplicationUser user, string tokenHash, DateTimeOffset? signedInAt = null)
    {
        var now = timeProvider.GetUtcNow();
        return new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            AccountId = user.AccountId,
            TokenHash = tokenHash,
            IssuedEpoch = user.CredentialEpoch,
            CreatedAt = now,
            ExpiresAt = now.AddDays(jwtOptions.Value.RefreshTokenDays),
            SignedInAt = signedInAt
        };
    }

    // Every caller bumps CredentialEpoch in the same transaction. The bump already refuses
    // the user's connected apps; revoking their authorizations and tokens too is what takes
    // them off Connected apps and lets OAuthPurge prune them (#1229). A new ConcurrencyToken
    // fails any in-flight OpenIddict write of a row, which would otherwise put `valid` back.
    internal async Task RevokeAllActiveForUserAsync(
        Guid userId, DateTimeOffset now, CancellationToken ct)
    {
        await RevokeAllActiveForUserAsync(userId, issuedEpoch: null, now, RefreshRevocationReason.CredentialsChanged, ct);
        var subject = userId.ToString();
        var concurrencyToken = Guid.NewGuid().ToString();
        await RunRevocationAsync(userId, async () =>
        {
            await db.OAuthAuthorizations
                .Where(authorization => authorization.Subject == subject
                    && authorization.Status == OpenIddictConstants.Statuses.Valid)
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(authorization => authorization.Status, OpenIddictConstants.Statuses.Revoked)
                    .SetProperty(authorization => authorization.ConcurrencyToken, concurrencyToken), ct);
            await db.OAuthTokens
                .Where(row => row.Subject == subject && (row.Status == OpenIddictConstants.Statuses.Valid
                    || row.Status == OpenIddictConstants.Statuses.Inactive))
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(row => row.Status, OpenIddictConstants.Statuses.Revoked)
                    .SetProperty(row => row.ConcurrencyToken, concurrencyToken), ct);
        });
    }

    internal async Task RevokeAllActiveForUserAsync(
        Guid userId, int? issuedEpoch, DateTimeOffset now, RefreshRevocationReason reason, CancellationToken ct)
    {
        // Bulk update rather than tracked read-modify-save: it never trips the
        // #176 ConcurrencyStamp check (so it is safe to call from the rotation
        // fail path) and revokes the whole family in one statement. It rotates
        // the stamp itself, so a refresh that loaded one of these rows before
        // this commit fails its save instead of minting a live child (#1277).
        // Merge note: #273's RunRevocationAsync wrapper and #364's epoch scoping
        // are independent and BOTH apply. The wrapper only adds an alertable
        // event when the update throws; the filter decides which rows it
        // touches. Losing either half is silent — without the wrapper a failed
        // lock-out goes unreported, and without the filter a revoke reaches a
        // newer epoch's sessions.
        var rotatedStamp = Guid.NewGuid().ToString();
        await RunRevocationAsync(
            userId,
            () => db.RefreshTokens
                .Where(t => t.UserId == userId && t.RevokedAt == null
                    && (!issuedEpoch.HasValue || t.IssuedEpoch == issuedEpoch.Value))
                .ExecuteUpdateAsync(s => s
                    .SetProperty(t => t.RevokedAt, now)
                    .SetProperty(t => t.RevocationReason, reason)
                    .SetProperty(t => t.ConcurrencyStamp, rotatedStamp), ct));
    }

    // #273 — hardening point for the BULK-UPDATE refresh-token revocations
    // IdentityProvider performs (replay-triggered family revocation, logout,
    // password reset/change, break-glass — via RevokeAllActiveForUserAsync and
    // RevokeRefreshTokenAsync): if the bulk update itself throws instead of
    // completing, the safety action meant to lock a suspected attacker out of
    // every session never ran. That is worth its own alertable event
    // (Auth.RefreshRevocationFailed), separate from whatever triggered the
    // revoke attempt (a replay, a logout, a password change, ...) — logging it
    // here once, rather than at each bulk-update call site, is what keeps it
    // from being forgotten at a future one. Logs and RETHROWS: the caller's
    // existing behavior on a DB failure (bubble up, eventually a 500) is
    // unchanged — this only adds observability, never swallows the failure.
    // OperationCanceledException is excluded: a client hangup/cancellation
    // aborting the update is not a security signal worth alerting on.
    //
    // #273 codex review (P2e) — NOT the only revocation IdentityProvider performs:
    // RefreshAsync's own token rotation also revokes (a tracked
    // read-modify-save, not a bulk update — see its own try/catch), and that
    // path cannot funnel through this method's Func<Task> shape without also
    // swallowing the DbUpdateConcurrencyException it must handle differently
    // (a benign race, not a failure worth alerting on). Both paths log through
    // the same LogRevocationFailed helper below, so they stay identical in
    // shape even though they can't share this wrapper's control flow.
    //
    // #273 codex review (round 2, P2c) — the boundary takes the user id as an
    // ACCESSOR, not a value, because RevokeRefreshTokenAsync's boundary now also
    // covers the lookup that discovers who the token belongs to: at the moment
    // the boundary is entered there is no user id yet, and at the moment it
    // catches there may or may not be one. The Guid?-taking overload below keeps
    // the three call sites that do know it up front unchanged.
    internal async Task RunRevocationAsync(Func<Guid?> userId, Func<Task> revoke)
    {
        try
        {
            await revoke();
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            LogRevocationFailed(ex, userId());
            throw;
        }
    }

    private Task RunRevocationAsync(Guid? userId, Func<Task> revoke) =>
        RunRevocationAsync(() => userId, revoke);

    // #273 codex review (P2e) — the actual log call, factored out so
    // RunRevocationAsync's three bulk-update revocations (family revoke,
    // logout, break-glass/password-reset/change's RevokeAllActiveForUserAsync)
    // and RefreshAsync's tracked rotation (which revokes by read-modify-save,
    // not a bulk update, so it cannot go through RunRevocationAsync's
    // Func<Task> shape without also swallowing the DbUpdateConcurrencyException
    // it needs to handle separately) log the IDENTICAL event/shape rather than
    // risking the two call sites drifting apart.
    internal void LogRevocationFailed(Exception ex, Guid? userId) =>
        logger.LogError(ex, "{SecurityEvent} user={UserId}",
            SecurityEvents.RefreshRevocationFailed, userId);

    // #1274 decision 8, #1282 decision 16: after a factor change every other
    // session and connected app ends, and the acting device gets a fresh pair
    // from the new epoch whose lineage starts now. The caller saves and commits.
    internal async Task<TokenPair> ReissueActingSessionAsync(
        ApplicationUser user, bool markSignedIn, CancellationToken ct)
    {
        var now = timeProvider.GetUtcNow();
        await RevokeAllActiveForUserAsync(user.Id, now, ct);
        var (rawToken, tokenHash) = GenerateRefreshToken();
        db.RefreshTokens.Add(NewToken(user, tokenHash, signedInAt: markSignedIn ? now : null));
        var roles = await userManager.GetRolesAsync(user);
        return jwtTokenService.CreateTokenPair(user, [.. roles], rawToken);
    }

    // 256-bit random token; only the SHA-256 hash is persisted.
    internal static (string Raw, string Hash) GenerateRefreshToken()
    {
        var raw = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
        return (raw, Hash(raw));
    }

    internal static string Hash(string value) =>
        Convert.ToHexString(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(value))).ToLowerInvariant();

    // #269 — "did the save I just attempted actually commit?", answered by the
    // one piece of evidence that cannot belong to anybody else: the hash of a
    // 256-bit value THIS attempt generated moments ago and has not yet handed to
    // a single caller. No other request, and no competing consumer of the same
    // refresh token, can have written this row — they mint their own random
    // token. So its presence is proof the attempt's transaction became durable,
    // and its absence is proof nothing of ours did (EF's save is one transaction:
    // the rotation UPDATE and the INSERT land together or not at all).
    //
    // Fails CLOSED by construction: the caller rethrows unless this returns true,
    // so a probe that cannot reach the database reports the original error and
    // the client retries — never a session invented from a failed read.
    internal Task<bool> MintedTokenIsDurableAsync(string mintedHash) =>
        // AnyAsync compiles to SELECT EXISTS (...) — a scalar. It therefore reads
        // the DATABASE and can never be answered from the change tracker's own
        // still-Added copy of the very row it is asking about, which a
        // FirstOrDefaultAsync could be via identity resolution.
        //
        // CancellationToken.None deliberately: a client that has already
        // disconnected must not leave a live token stranded, and this call is
        // what decides whether one was minted. Same reasoning as
        // IdempotencyMiddleware's post-failure claim probe.
        db.RefreshTokens.AnyAsync(t => t.TokenHash == mintedHash, CancellationToken.None);

    // The save threw, so EF still tracks these as Added/Modified even though the
    // database has already accepted them. Detach exactly the entities this call
    // touched, so any later SaveChanges cannot re-flush an already-durable row
    // (a duplicate key or a phantom concurrency conflict, attributed to us).
    //
    // Per-entity, never db.ChangeTracker.Clear(): on the owned/CLI path this same
    // AppDbContext can be shared by a longer-lived caller holding its own pending
    // writes, and clearing drops them silently (the regression that broke
    // SimulationDataSeeder — see SingleAttemptExecution). This is the same
    // surgical detach IdempotencyMiddleware.TryClaimOrInspectAsync uses.
    internal void DetachCommitted(params object[] entities)
    {
        foreach (var entity in entities)
            db.Entry(entity).State = EntityState.Detached;
    }

    // Owners of this account, EXCLUDING `excludingUserId`, who are not disabled.
    // Both callers of the last-Owner guard ask the same question, and the
    // DisabledAt exclusion is the part that is easy to omit: a naive count sees
    // an already-disabled co-Owner as a survivor and lets the only WORKING
    // Owner be removed.
    internal Task<int> CountOtherActiveOwnersAsync(
        Guid accountId, Guid excludingUserId, CancellationToken token) => (
            from userRole in db.UserRoles
            join r in db.Roles on userRole.RoleId equals r.Id
            join u in db.Users on userRole.UserId equals u.Id
            where r.Name == Cluckwork.Domain.Modules.Farm.Contracts.Roles.Owner
                && u.AccountId == accountId
                && u.Id != excludingUserId
                && u.DisabledAt == null
            select u.Id).CountAsync(token);

    internal void LogRefreshRefusal(string securityEvent, Guid userId, string clientIp) =>
        logger.LogWarning("{SecurityEvent} user={UserId} client={ClientIp}", securityEvent, userId, clientIp);

    internal TokenPair CreateTokenPair(ApplicationUser user, string[] roles, string rawToken) =>
        jwtTokenService.CreateTokenPair(user, roles, rawToken);
}
