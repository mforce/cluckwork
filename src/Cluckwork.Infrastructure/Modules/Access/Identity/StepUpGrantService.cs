using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// #308/#360 — THREAT MODEL + MECHANISM (owner-decided; see issues #308 and
// #360).
//
// Threat: a stolen-but-still-valid Owner ACCESS TOKEN (bearer, ~15 min TTL by
// default — JwtOptions.AccessTokenMinutes — with no server-side denylist) is,
// on its own, enough to create ANY user with an attacker-chosen password,
// reset ANY user's password, or change ANY user's role — each of which mints
// or widens a durable credential whose lifetime exceeds the token's own.
// Neither the created role nor the target's role excuses the proof. #283's
// first-run provisioning and #265's break-glass `recover-admin` CLI verb solve
// different problems (initial setup; a locked-out sole Owner with server
// access) and are untouched by this — break-glass in particular stays a CLI
// verb, never reachable from this browser flow.
//
// Mechanism: current-password (with a code when enrolled) or passkey
// re-confirmation. POST /auth/step-up mints a
// SEPARATE, short-lived JWT — the "step-up grant" — that the caller presents
// (as the X-Cluckwork-Step-Up header, never the request body) alongside the
// normal Bearer access token on every gated call — every CreateUser
// regardless of the created role, every SetUserPassword regardless of the
// target's role, every ChangeUserRole (#355) regardless of the requested
// role, every login-email change and disable/re-enable (#356), and every
// AssignFlock/UnassignFlock (#606) — flock scope narrows or widens a
// Worker's durable authorization the same way the others do.
// Properties, and how each failure mode is produced:
//
//   - Lifetime: JwtOptions.StepUpGrantMinutes (default 5) from issuance —
//     long enough to finish one confirm-password step and fire the one
//     sensitive request it unlocks; short enough to bound what a captured
//     grant is worth. EXPIRED → same denial as every other rejection below.
//   - Audience-limited: aud="cluckwork-step-up", a literal never sourced
//     from config, so it can never collide with the real API audience. A
//     captured grant presented as a normal Bearer token is rejected by the
//     standard JWT-bearer handler's own audience check before it ever reaches
//     application code — "unusable as a normal access token" is enforced by
//     the SAME mechanism that already protects every other endpoint, not by
//     bespoke logic here.
//   - Bound to account + user: sub/account_id claims are compared against the
//     CALLER's own resolved identity (from their access token/TenantContext)
//     on every use. A mismatch (a grant minted for a different account, or —
//     structurally impossible for one user to belong to two accounts, but
//     checked regardless — a different user) → WRONG-ACCOUNT denial.
//   - Single-use: the jti is consumed via IStepUpGrantRegistry on the first
//     successful validation. A second presentation of the same token →
//     REPLAYED denial, even before its natural expiry. Consumption is not a
//     step of its own: it is fused with the logout check below into one atomic
//     registry call (TryConsumeIfNotLoggedOut) — see the next bullet.
//   - Revoked by credential rotation: the grant embeds the user's
//     SecurityStamp at issuance. ASP.NET Identity rotates SecurityStamp on
//     every password change/reset (ChangePasswordAsync/ResetPasswordAsync),
//     so a grant issued before such a change no longer matches the user's
//     CURRENT stamp → REVOKED denial.
//   - Revoked by logout: each grant embeds the user's step-up logout epoch
//     (LogoutEpochClaim) as it was when the grant was issued; logout advances
//     that epoch; a grant whose embedded epoch no longer equals the user's
//     current one is refused even if unexpired and unused, so a grant captured
//     before a legitimate logout cannot be used after it → REVOKED denial. An
//     integer compared for equality — never a wall-clock timestamp — so the
//     check is immune to the clock skew between the replica that issued the
//     grant and the one that recorded the logout (#338 review).
//     AuthEndpoints.Logout records the logout along TWO independent axes,
//     because the credentials a logout presents need not name one user: the
//     account header selects a per-farm refresh COOKIE while the SPA holds each
//     ACCESS TOKEN in its own tab's memory. So the cookie
//     owner is recorded via IdentityProvider.RevokeRefreshTokenAsync, AND the
//     authenticated bearer's subject via RecordLogoutAsync. Deriving the owner
//     from the cookie alone (as this shipped) meant a user logging out when the
//     selected cookie named someone else — or was missing/expired — kept their
//     grant alive, which is precisely
//     the person this guarantee is for (#336 review). Neither axis revokes the
//     other's refresh tokens: ending one tab's session must not sign the user
//     out of every device. A missing or unparseable epoch claim FAILS CLOSED
//     into the same denial — it is never guessed.
//     ATOMICITY (#336 review, 3rd round): this check and the single-use
//     consumption above are ONE registry call, not two. As two calls — even
//     with each individually thread-safe — a logout could complete in the gap
//     between them, so a validation already past the epoch check went on to
//     consume its jti and succeed with a grant the logout had just revoked.
//     No lock can span the two stores the registry now uses, so the guarantee
//     is re-established by ORDERING inside that call — consume the claim
//     first, then read the epoch. The full trace, and the rule against
//     re-splitting or re-ordering them, are on
//     IStepUpGrantRegistry.
//   - Non-enumerating failure handling: every one of the above rejection
//     reasons — missing, malformed, expired, replayed, wrong-account/user,
//     stamp-revoked, logout-revoked — maps to the SAME error
//     (StepUpErrorCodes.Required) on the gated endpoints. A caller (or an
//     attacker probing) cannot tell WHY a grant failed. /auth/step-up's OWN
//     failure (wrong current password) is allowed to say so plainly: the
//     caller is already a specific authenticated user re-confirming their
//     OWN credential, so there is nothing left to enumerate — this mirrors
//     ChangeOwnPasswordAsync's "Users.CurrentPasswordIncorrect", and (#336
//     review) carries that flow's 400 rather than a 401: the SPA's apiFetch
//     reads every 401 as an expired access token and transparently refreshes
//     and REPLAYS the request, which would double-count each wrong password
//     against the per-account lockout below. 401 stays reserved for a caller
//     whose session genuinely isn't there.
//   - Rate-limited like login/change-password (the endpoint opts into
//     RateLimitingOptions.LoginPolicyName): an attacker holding a stolen
//     access token still cannot brute-force the password behind unlimited
//     attempts.
//   - Browser storage: the raw grant token lives ONLY in transient JS state
//     on the page that requested it (web/src/routes/UsersPage.tsx) for the
//     single call that consumes it — never localStorage/sessionStorage, and
//     never a longer-lived module-level store (unlike the access token,
//     which the SPA does keep in memory across the tab's lifetime — a step-up
//     grant is single-use, so keeping it around after its one use would buy
//     nothing). The password used to obtain it lives in a controlled input
//     only and is cleared the instant the /auth/step-up call settles
//     (success OR failure); it is sent to that one request and nowhere else,
//     and never persisted.
//   - Storage (#338): replay protection lives in the shared IClaimOnceStore
//     (#543) and logout revocation in the durable ApplicationUser.StepUpLogoutEpoch
//     column (an integer epoch the grant embeds at issue and validation compares
//     for equality). The grant's own signed claims still carry sub/jti/account/
//     security_stamp/epoch; the registry (IStepUpGrantRegistry) is now a thin,
//     stateless facade over those two stores.
//
//   - Two-factor (#1274 decision 11): an enrolled user proves the password
//     AND an authenticator or recovery code, and gets the same grant. The
//     password is checked first, so a wrong one never reveals whether a code
//     was right.
//   - Passkey (#1443, record 1282 decision 9): a passkey alone (from a StepUp
//     ceremony bound to the caller) mints the same grant; a user with a passkey
//     cannot step up with the password alone.
public sealed class StepUpGrantService(
    UserManager<ApplicationUser> userManager,
    AppDbContext db,
    StepUpGrantToken grantToken,
    IStepUpGrantRegistry registry,
    AuthSecurityEventLogger securityEvents,
    ITwoFactorCredentials twoFactor,
    IPasskeyCredentials passkeys,
    IAuditWriter audit,
    ILogger<StepUpGrantService> logger) : IStepUpGrantService
{
    private static readonly Error DeniedError = Error.Validation(
        StepUpErrorCodes.Required, "Recent re-authentication is required for this action.");

    private static readonly Error RetryError = Error.Validation(
        StepUpErrorCodes.Retry, "Your confirmation could not be saved. Step up again.");

    public async Task<Result<StepUpGrant>> IssueAsync(
        Guid accountId, Guid userId, string? currentPassword, string? code,
        SecondFactorInput.Passkey? passkey, CancellationToken ct = default)
    {
        if (passkey is not null)
        {
            if (currentPassword is not null || code is not null)
                throw new ArgumentException("Send either a password or a passkey, not both.", nameof(passkey));

            var passkeyUser = await userManager.FindByIdAsync(userId.ToString());
            if (passkeyUser is null || passkeyUser.AccountId != accountId)
                return Result.Failure<StepUpGrant>(SecondFactorErrors.PasskeyRefused);
            return await IssueWithSecondFactorAsync(accountId, passkeyUser, passkey, ct);
        }

        ArgumentNullException.ThrowIfNull(currentPassword);

        if (await CurrentPasswordCheck.CheckCurrentPasswordAsync(
                userManager, db, securityEvents, accountId, userId, currentPassword) is not { } user)
            return Result.Failure<StepUpGrant>(CurrentPasswordCheck.Incorrect);

        if (TwoFactorCredentials.SecondFactorsOf(user).Count > 0)
            return await IssueWithSecondFactorAsync(accountId, user, new SecondFactorInput.Code(code), ct);

        // ResetFailedAccessCountAsync can reload a concurrently reset/disabled
        // row after an optimistic-concurrency loss. Preserve the exact
        // credential proof we just accepted so the old password cannot issue a
        // grant stamped with credentials that superseded it.
        var verifiedCredentialEpoch = user.CredentialEpoch;
        var verifiedSecurityStamp = user.SecurityStamp;

        // Correct password — clear any accumulated failures, as login does.
        // Shared with login via AccountLockout (#269 review): a discarded
        // IdentityResult here left `user` tracked with a stale ConcurrencyStamp,
        // which any later save on this scoped DbContext would re-flush and throw.
        await AccountLockout.ResetFailedAccessCountAsync(userManager, db, user, ct);
        if (user.DisabledAt is not null
            || user.CredentialEpoch != verifiedCredentialEpoch
            || !string.Equals(user.SecurityStamp, verifiedSecurityStamp, StringComparison.Ordinal))
        {
            return Result.Failure<StepUpGrant>(CurrentPasswordCheck.Incorrect);
        }

        return Result.Success(grantToken.Mint(accountId, user));
    }

    // #1274 decision 11, #1443 (record 1282 decision 9): a passkey alone, or a
    // code after the password was checked. A failed commit hands out no grant,
    // whatever the outcome, because the step may not have been saved.
    private Task<Result<StepUpGrant>> IssueWithSecondFactorAsync(
        Guid accountId, ApplicationUser user, SecondFactorInput input, CancellationToken ct) =>
        SecondFactorProof.ProveAsync(db, twoFactor, passkeys, securityEvents, accountId, user, input,
            async (accepted, token) =>
            {
                await SecondFactorProof.WriteRecoveryCodeUsedAsync(audit, user.Id, accepted, token);
                await db.SaveChangesAsync(token);
                // The proof check locked and reloaded this same tracked user,
                // so the grant reads the row as it stands under the lock.
                return Result.Success(grantToken.Mint(accountId, user));
            },
            commitFailed: exception =>
            {
                logger.LogWarning(exception, "An enrolled user's step-up could not be saved; no grant was issued.");
                return RetryError;
            },
            ct);

    public async Task<Result> ValidateAsync(
        Guid accountId, Guid userId, string? stepUpToken, CancellationToken ct = default)
    {
        if (grantToken.Read(accountId, userId, stepUpToken) is not { } grant)
            return Result.Failure(DeniedError);

        // Validation only compares persisted grant-binding fields. Keep this
        // read out of the shared scoped context's identity map: a privileged
        // handler may wait on an account lock after validation and must not
        // identity-resolve this pre-lock row as its mutation target.
        var user = await db.Users.AsNoTracking()
            .SingleOrDefaultAsync(candidate => candidate.Id == userId, ct);
        if (user is null || user.AccountId != accountId || user.SecurityStamp != grant.SecurityStamp)
            return Result.Failure(DeniedError); // revoked by a security-stamp change

        // ONE registry call, not two — the logout-revocation check and the
        // single-use consumption are ONE indivisible decision. Splitting them lets
        // a concurrent logout land between them and be missed by a validation
        // already in flight; the full race trace is on IStepUpGrantRegistry, and
        // the calls this gate protects are exactly the ones that hand out durable
        // account control. A single bool comes back on purpose: "revoked by logout"
        // and "replayed" are the same non-enumerating denial.
        if (!await registry.TryConsumeIfNotLoggedOutAsync(userId, grant.Jti, grant.LogoutEpoch, grant.ExpiresAt, grant.CheckedAt, ct))
            return Result.Failure(DeniedError); // revoked by logout, or replayed

        return Result.Success();
    }
}
