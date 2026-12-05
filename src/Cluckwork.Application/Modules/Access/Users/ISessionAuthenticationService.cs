using Cluckwork.Application.Modules.Access.Contracts;

namespace Cluckwork.Application.Modules.Access.Users;

public interface ISessionAuthenticationService
{
    // #532/#851 — the farm a sign-in names, found by its farm code with NO
    // ambient tenant (login is anonymous). Null when no farm has that code.
    // Lives on this port, not the Farm contract: it establishes identity, and
    // IFarmModule runs only after TenantContext is resolved.
    Task<FarmSignIn?> ResolveFarmCodeAsync(string farmCode, CancellationToken ct = default);

    // #532 — the account is resolved from the farm code BEFORE this call, and
    // is an INPUT, not something login discovers. Previously the account fell
    // out of whichever row a global email lookup happened to return, so nothing
    // ever CHOSE a farm.
    // #1274 — a correct password signs an unenrolled user in, and answers an
    // enrolled user with a challenge for the code step.
    Task<Result<LoginStep>> LoginAsync(
        Guid accountId, string email, string password, CancellationToken ct = default);

    // #1274 — the login code step: reads the challenge, then parses the code.
    // #1285 — or checks a passkey, under the same lock and binding.
    Task<Result<TokenPair>> CompleteSecondFactorLoginAsync(
        string challenge, SecondFactorInput input, CancellationToken ct = default);

    // #1285 (record 1282 decision 3): a ceremony bound to the challenge's
    // user, read without spending the challenge.
    Task<Result<PasskeyCeremonyStart>> StartSecondFactorPasskeyAsync(
        string? challenge, string requestHost, CancellationToken ct = default);

    // #1285: a sign-in ceremony with no farm and no user (decision 11).
    Task<PasskeyCeremonyStart> StartPasskeySignInAsync(string requestHost, CancellationToken ct = default);

    // #1285: a passkey alone signs in; the passkey names the farm. farmCode is
    // the typed or prefilled code, or null; an unknown one, or another farm's,
    // is refused, the unknown one before the ceremony is consumed.
    Task<Result<PasskeySignIn>> PasskeyLoginAsync(
        Guid ceremony, string credentialJson, string? farmCode, string requestHost, CancellationToken ct = default);

    // #547 — expectedAccountId is the farm the tab told the endpoint it is
    // refreshing, sent as the X-Cluckwork-Account header. The server compares
    // it against the STORED token's AccountId and refuses (Auth.SessionChanged)
    // BEFORE anything rotates when they differ. Per-farm cookie names make a
    // normal mismatch impossible; the comparison remains defence-in-depth
    // against a malformed or misplaced cookie. Absent (null) is reserved for
    // headerless legacy migration and is not a mismatch.
    Task<RefreshOutcome> RefreshAsync(
        string refreshToken, CancellationToken ct = default, Guid? expectedAccountId = null);

    // When expectedAccountId is present, resolve the stored token's account and
    // do nothing unless it matches. The outcome reflects the durable owner
    // lookup, not the number of rows changed: an already-revoked retained row
    // is still in scope, while an unknown or foreign row is not. Logout uses
    // that distinction to decide whether its temporary legacy cookie belongs
    // to the selected farm and may be cleared. Null preserves unconditional
    // legacy-only revocation.
    Task<RefreshTokenRevocationOutcome> RevokeRefreshTokenAsync(
        string refreshToken, CancellationToken ct = default, Guid? expectedAccountId = null);

    // #308/#336 review — record that THIS user logged out, independently of any
    // refresh token. RevokeRefreshTokenAsync already records a logout for the
    // cookie's owner, but the selected cookie and caller's access token can name
    // different users: the account header routes the per-farm cookie while the
    // SPA keeps each access token in its own tab's memory.
    // So the user who actually clicked logout is the bearer's subject, and only
    // this call reaches them — see AuthEndpoints.Logout.
    //
    // Deliberately narrower than RevokeRefreshTokenAsync: it invalidates the
    // user's outstanding step-up grants WITHOUT revoking their refresh tokens.
    // Ending one tab's session must not sign the user out of every other device,
    // which revoking the whole token family would do.
    Task RecordLogoutAsync(Guid userId, CancellationToken ct = default);
}
