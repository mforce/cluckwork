namespace Cluckwork.Application.Common;

// #273 — stable structured security-event identifiers, safe for a deployment
// backend to alert on (brute-force, replay, abnormal rejection rates) without
// parsing free-text log messages. Each name is permanent once shipped — renaming
// one breaks every alert rule built against it — so treat this list like a
// public API: add, never rename or repurpose.
//
// Lives in Application (not Api or Infrastructure) because emission happens on
// both sides of the Api -> Infrastructure boundary: the Access identity services
// (Infrastructure) own login/lockout/refresh-replay/revocation, while the
// rate-limiter's OnRejected callback (Api) owns the rate-limit rejection. Both
// already depend on Application; putting the shared vocabulary here avoids
// either layer reaching sideways into the other's namespace for a handful of
// string constants.
//
// Emitted as the {SecurityEvent} structured property on every event below. See
// docs/security/log-redaction-policy.md for the field contract each one
// carries — and what it deliberately never carries: no password, token,
// cookie, or raw connection string, and (Auth.LoginFailed specifically) no
// signal that would make a failed login for a nonexistent user distinguishable
// from a wrong password for a real one.
public static class SecurityEvents
{
    // Fires on EVERY unsuccessful /auth/login, /auth/step-up, or
    // /auth/change-password current-password check (#1279, #1625) — unknown
    // email/user, disabled or already-locked account, or a genuinely wrong
    // password — with the IDENTICAL field set on every branch. Never carries a
    // user id or email: that would let branches be told apart from the log side
    // even though the HTTP response collapses them into one generic error.
    public const string LoginFailed = "Auth.LoginFailed";

    // Fires exactly once per lockout episode: the specific failed attempt that
    // crosses the configured threshold and transitions the account from
    // unlocked to locked. A later attempt against an already-locked account
    // re-fires LoginFailed but NOT this — the transition already happened.
    public const string AccountLockedOut = "Auth.AccountLockedOut";

    // Fires when a presented refresh token is found already revoked/rotated
    // AND the #176 grace-replacement check rules out a benign concurrent
    // retry — i.e. a genuine reuse of a dead token, treated as possible theft.
    public const string RefreshTokenReplayDetected = "Auth.RefreshTokenReplayDetected";

    // Fires when a presented refresh token is one logout retired (#1277).
    // That fails quietly, revoking nothing: a browser that missed the
    // logout's answer still holds the cookie. An alert can still see a
    // logged-out cookie being presented again.
    public const string RefreshTokenAfterLogout = "Auth.RefreshTokenAfterLogout";

    // Fires when the app's own attempt to revoke a refresh token (or a whole
    // token family, following a replay) THROWS instead of completing — the
    // safety action meant to lock a suspected attacker out failed to run.
    // Distinct from ReplayDetected: replay detection can succeed even when the
    // subsequent revoke attempt fails, and each is worth alerting on
    // separately.
    public const string RefreshRevocationFailed = "Auth.RefreshRevocationFailed";

    // Fires when the fixed-window limiter rejects a request with 429 under any
    // policy except client-errors: login, refresh, the login code step
    // (auth-second-factor, #1278) and the four OAuth policies (#1164). Deliberately excludes the client-errors policy (#217) — that
    // budget guards log-pipeline volume, not a credential, so its rejections
    // carry no security-event line.
    public const string RateLimitRejected = "Auth.RateLimitRejected";

    // Fires once per process for the first request whose X-Forwarded-For arrives from a
    // peer outside a non-empty RateLimiting:TrustedProxies. The header is ignored, so every client
    // behind that peer shares one address in the login limiter and the /mcp failure
    // budget: one caller can spend it for all of them (#806, #260).
    public const string ForwardedHeadersIgnored = "RateLimiting.ForwardedHeadersIgnored";

    // Fires when a shared-state (Redis) operation throws and the caller
    // degrades: grant-replay fails closed (denies), the auth limiter and the
    // report-concurrency lease fall back to their in-process implementations,
    // and password-step serialization (capability=password-verification, #1626)
    // degrades to per-replica local locking. A deployment backend should alert
    // on this — a limiter or password gate silently stuck in fallback is the
    // failure this event exists to make visible (#543).
    public const string SharedStateRedisUnavailable = "SharedState.RedisUnavailable";

    // Fires when a running report's lease lapsed (a reachable backend rejected the
    // renewal) and NO free slot was available to re-count it — the account is over
    // its per-instance report-concurrency ceiling with this report on top. Bounded
    // and self-healing as reports finish, but a deployment backend should alert if it
    // persists: it means the shared store dropped slots under load or during an
    // outage recovery (#545).
    public const string ReportConcurrencyOverCapacity = "ReportConcurrency.OverCapacity";

    // Fires when the database refuses an UPDATE or DELETE under a resolved
    // tenant because zero rows matched. With AccountId a concurrency token
    // (#562) that is what a write aimed at another farm's row looks like from
    // inside the process — and it is also what an ordinary Version race looks
    // like. The interceptor cannot tell them apart without a second round trip
    // and does not try, so a deployment backend should alert on a RUN of these
    // for one tenant, never on a single one.
    public const string TenantWriteRefusedByDatabase = "Tenant.WriteRefusedByDatabase";

    // #1274 decision 20. A wrong authenticator or recovery code at the login
    // code step, step-up or change-password. ClientIp only, like LoginFailed,
    // so a right password with a wrong code stays distinguishable from a wrong
    // password.
    public const string SecondFactorFailed = "Auth.SecondFactorFailed";

    // The code step refused an expired, forged or used challenge, or one whose
    // account changed after it was issued. ClientIp only.
    public const string SecondFactorChallengeExpired = "Auth.SecondFactorChallengeExpired";

    // The wrong code that spent a user's daily budget of 20 (decision 6).
    // Fires once per window. UserId and ClientIp: it follows a correct password.
    public const string SecondFactorBudgetSpent = "Auth.SecondFactorBudgetSpent";

    // A user started an enrolment, or confirmed one (#1277). UserId and
    // ClientIp: each follows a step-up or a session, and they make a
    // first-enrolment takeover visible (#1274 decision 20). Never the key,
    // the URI or a code.
    public const string TwoFactorEnrolmentStarted = "Auth.TwoFactorEnrolmentStarted";
    public const string TwoFactorEnrolled = "Auth.TwoFactorEnrolled";

    // #1282 decision 19 — a refused passkey anywhere, ClientIp only, as
    // SecondFactorFailed; an accepted passkey-alone sign-in (#1285); a
    // registered and a removed passkey, after step-up.
    public const string PasskeyFailed = "Auth.PasskeyFailed";
    public const string PasskeySignIn = "Auth.PasskeySignIn";
    public const string PasskeyRegistered = "Auth.PasskeyRegistered";
    public const string PasskeyRemoved = "Auth.PasskeyRemoved";

    // Operational, no fields: a stored authenticator key or pending payload no
    // longer decrypts (a certificate change that did not keep the old certificate
    // listed, #1338, or a ring deletion, #794).
    public const string SecondFactorKeyUnreadable = "Auth.SecondFactorKeyUnreadable";

    // #1281 (#1274 decision 18) — a warning: setting an Owner's grace start
    // failed, so the request passed and the next one tries again. While it
    // keeps failing that Owner's grace does not end; the rate is the signal.
    // ClientIp only, besides the farm's AccountId from the request log scope.
    public const string OwnerGraceStartFailed = "Auth.OwnerGraceStartFailed";
}
