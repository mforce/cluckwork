# Log redaction + security-event policy

Owns the app-side half of #273 (production log redaction + structured
security events). This is a **host-agnostic** document: it states what this
repo guarantees about what reaches the log pipeline, and what the deployment
side is *required* to provide — never a concrete provider, retention number,
or access-control configuration. Per `AGENTS.md`'s host-agnostic boundary,
choosing an actual log sink/aggregator, a concrete retention window, and who
gets access to it are deployment/ops-repo decisions, tracked separately from
this repo.

## What this repo guarantees (portable, enforced in code)

### 1. Redaction at ingestion

Every log event on every host — regardless of which sink it eventually
reaches — passes through `SensitiveDataRedactionEnricher`
(`src/Cluckwork.Api/Logging/SensitiveDataRedactionEnricher.cs`), wired into
the Serilog pipeline by `RedactingLoggerPipeline`. It operates in two layers:

- **Structural** — a property whose *name* matches a forbidden field
  (`Password`, `CurrentPassword`, `NewPassword`, `Token`, `AccessToken`,
  `RefreshToken`, `StepUpToken`, `Secret`, `ClientSecret`, `ApiKey`,
  `PrivateKey`, `Authorization`, `Cookie`, `ConnectionString`, `Phone`,
  `Address`, …) is replaced outright with `[REDACTED]`, regardless of type or
  content. See the class for the exact, current list — treat it as an
  allow-*more* list: adding a field name is always safe, removing one needs a
  reason.
- **Content** — every string-valued property, whatever its name, is scanned
  for recognizable patterns and the matched substring is replaced: email
  addresses, bearer/JWT-shaped tokens, ADO.NET-style connection-string
  credentials (`Password=...`), libpq URI credentials
  (`postgresql://user:pass@host`), and a conservative phone-number shape.
  This is what protects **caller-controlled free text** — the field name
  (e.g. `Message`) gives no hint about what it contains, which is exactly the
  #273 leak filed against `ClientErrorEndpoints` (the anonymous
  `/api/v1/client-errors` endpoint, #217).

### 1b. Exceptions

An enricher only ever sees an event's *properties*. `LogEvent.Exception` is a
get-only property that Serilog renders **separately** (the `{Exception}`
output token calls `Exception.ToString()`; `Serilog.Formatting.Compact` writes
the same text as `@x`), and no enricher or `ILogEventFilter` can replace it —
the only pipeline element that can decide what the *next* element sees is a
sink. So exception text is covered by `ExceptionRedactingSink`
(`src/Cluckwork.Api/Logging/ExceptionRedactingSink.cs`): it runs the
exception's rendered text through the same content patterns as above and, when
that changes anything, rebuilds the `LogEvent` around a `RedactedException`
stand-in before forwarding. An exception with nothing sensitive in it is
forwarded untouched, keeping its real CLR type, stack trace and inner-exception
chain.

This matters in practice, not only in theory: Npgsql's exception messages
routinely carry the connection string, and the `Auth.RefreshRevocationFailed`
event below is logged *with* the exception that caused it.

**Coverage — exactly what is and is not behind that wrapper.**
`RedactingLoggerPipeline` builds the logger in two stages. Stage one is the
logger callers hold and owns only settings that must be evaluated where an
event is *created* (minimum levels, per-source overrides, destructuring); its
**single sink** is `ExceptionRedactingSink`. Stage two is a sub-logger holding
**every** sink, from both sources the app supports — `Serilog:WriteTo` in
configuration (this is how `appsettings.json` declares Console) and
`ILogEventSink` registrations in DI (`ReadFrom.Services`) — plus the configured
enrichers and then the property redactor. There is no supported way to attach
a sink to stage one, so a sink cannot opt out of either redaction layer, and a
sink added later — by an operator through configuration, or by a future
component through DI — is covered automatically with no further change.

Two things are deliberately **not** covered, and are not claimed to be:

- Anything a component logs through a Serilog logger it built **itself**
  rather than obtaining from this host's DI container. Nothing in this repo
  does that; a future addition that did would bypass the pipeline entirely.
- The **OpenTelemetry** exporter path (`Otlp:*`) carries traces and metrics,
  not Serilog log events. Exception detail recorded on an *activity/span* by
  the ASP.NET Core or EF Core instrumentation does not pass through this
  pipeline and is not redacted by it.

**Known limitation, stated rather than hidden:** content-pattern redaction is
best-effort. It cannot reliably find every phone/address shape in
unstructured prose, and — more fundamentally — a value baked directly into a
message via C# string interpolation (`logger.LogWarning($"... {email}")`)
rather than a structured template hole (`logger.LogWarning("... {Email}",
email)`) has no *property* for the enricher to touch; Serilog exposes no API
to rewrite an already-rendered template. **Structured logging discipline —
every value that might be sensitive rides as a named template hole, never
baked into the message string — is therefore the primary control.** The
enricher is the safety net that catches what a call site forgot, not a
substitute for writing structured log calls in the first place.

**Connection-string credentials specifically.** `Password=` / `Pwd=` values are
located by regex but their *extent* is decided in code
(`SensitiveDataRedactionEnricher.EndOfCredentialValue`), following ADO.NET's
own quoting rules — including that a quote inside a quoted value is escaped by
**doubling** it, which a `"[^"]*"` pattern terminates on early and so leaks the
remainder of the credential. An unterminated quoted value redacts to the end of
the string (fail closed). The scan is a single forward pass with a cursor that
never moves backwards, deliberately avoiding nested quantifiers: this code runs
on caller-controlled free text from the **anonymous** `/api/v1/client-errors`
endpoint, where a pattern with pathological backtracking would be a CPU
denial-of-service vector.

### 2. Stable structured security events

Defined once in `Cluckwork.Application.Common.SecurityEvents` (shared by the
`Cluckwork.Api` and `Cluckwork.Infrastructure` layers that emit them) and
carried as the `{SecurityEvent}` structured property on every line below. The
names are permanent once shipped — a deployment backend's alert rules key on
them, so renaming one silently breaks every rule built against it.

| Event ID | Fires when | Fields |
|---|---|---|
| `Auth.LoginFailed` | Every unsuccessful `/auth/login` or `/auth/step-up` password check — unknown email, an already-locked account, or a genuinely wrong password — and, since #1279, an enrolled user's unsuccessful `/auth/change-password` current-password check. An unenrolled user's change-password without a passkey does not fire it; sending a passkey runs the enrolled check order, so a wrong current password charges lockout and fires `Auth.LoginFailed` (#1443). | `ClientIp` only, besides the farm's `AccountId` on signed-in routes. **Never** a user id or email — see "No identity-existence oracle" below. |
| `Auth.AccountLockedOut` | The specific failed attempt that crosses the configured lockout threshold (#128) and transitions the account from unlocked to locked. Fires **once** per lockout episode — a later attempt against an already-locked account re-fires `LoginFailed` but not this. | `UserId`, `ClientIp`. |
| `Auth.RefreshTokenReplayDetected` | A presented refresh token is found already revoked/rotated *and* the #176 grace-replacement check rules out a benign concurrent retry — a genuine reuse of a dead token. | `UserId`, `ClientIp`. |
| `Auth.RefreshTokenAfterLogout` | A presented refresh token is one logout retired (#1277). The refresh fails quietly and revokes nothing, because a browser that missed the logout's answer still holds the cookie. | `UserId`, `ClientIp`. |
| `Auth.RefreshRevocationFailed` | The app's own attempt to revoke a refresh token (or a whole token family, following a replay) throws instead of completing — the safety action meant to lock a suspected attacker out failed to run. Covers the whole attempt, including the prerequisite lookup of the token's owner: a failure anywhere in it means the revoke did not happen. Emitted **once** per failed attempt. | `UserId` (when known — a failure in the owner lookup itself has no user id to report, and says so rather than staying silent). |
| `Auth.SecondFactorFailed` | A wrong authenticator code or a wrong recovery code at the login code step (#1278), at step-up or at change-password (#1279). It follows a correct password, so it stays apart from `LoginFailed`, and alert rules can tell a wrong password from a right password with a wrong code. | `ClientIp` only, besides the farm's `AccountId` on signed-in routes. |
| `Auth.SecondFactorChallengeExpired` | The login code step refused its challenge: expired, forged, already used, or issued before the account changed (#1278). | `ClientIp` only. Never the challenge, which is a credential until it is used. |
| `Auth.SecondFactorBudgetSpent` | The wrong authenticator code that spends a user's daily budget of 20 (#1274 decision 6). Fires **once** per 24-hour window. | `UserId`, `ClientIp`: it fires only after a correct password, like `AccountLockedOut`. |
| `Auth.TwoFactorEnrolmentStarted` | A user started turning on two-factor authentication, or replacing their authenticator, after step-up (#1277). With `Auth.TwoFactorEnrolled` it makes a first-enrolment takeover visible (#1274 decision 20). | `UserId`, `ClientIp`: it follows a step-up, like `AccountLockedOut` follows a correct password. Never the key or the `otpauth://` URI, which are credentials. |
| `Auth.PasskeyFailed` | A refused passkey anywhere (#1284 registration; #1285 adds sign-in; #1443 adds step-up and change-password): a missing, spent or expired ceremony, a failed attestation or assertion, or a locked user at the passkey step. At step-up and change-password it fires only when the passkey step refused the proof — a wrong current password logs `Auth.LoginFailed` only, and a weak new password logs neither. Identity's reason is logged at debug level only. | `ClientIp` only, besides the farm's `AccountId` on signed-in routes (as `Auth.OwnerGraceStartFailed`). Never the credential JSON, the credential id, the ceremony or its state. |
| `Auth.PasskeySignIn` | A user signed in with a passkey alone (#1285). The passkey named the farm; a passkey that answers the second sign-in step logs no event of its own. | `UserId`, `ClientIp`. Never the credential JSON, the credential id or the ceremony. |
| `Auth.PasskeyRegistered` | A user registered a passkey after step-up (#1284). A first passkey with no authenticator app also ended every other session and connected app. | `UserId`, `ClientIp`. Never the credential id or key. |
| `Auth.PasskeyRemoved` | A user removed one of their own passkeys after step-up (#1284); every other session and connected app ended. | `UserId`, `ClientIp`. Never the credential id. |
| `Auth.TwoFactorEnrolled` | A user confirmed an enrolment or a replacement with a code from the new key (#1277); every other session and connected app ended. | `UserId`, `ClientIp`. Never the code or a recovery code. |
| `Auth.OwnerGraceStartFailed` | A warning: setting an Owner's two-factor grace start failed, so the request passed and the next one tries again (#1281, #1274 decision 18). While it keeps failing, that Owner's grace does not end; alert on the rate. | `ClientIp` only, besides the farm's `AccountId`, which the request log scope puts on every signed-in event. Never the user id or the exception, which can quote the row. |
| `Auth.RateLimitRejected` | The fixed-window limiter rejects a request with 429 under the login, refresh, `auth-second-factor`, `oauth-authorize`, `oauth-token`, `oauth-register` or `oauth-api` policy (#1164, #1278). Deliberately excludes the client-errors policy (#217) — that budget guards log-pipeline volume, not a credential. | `Policy`, `ClientIp`, `Path` (no query string). `oauth-api` is keyed per bearer, but the event carries the client IP, never the token. |
| `RateLimiting.ForwardedHeadersIgnored` | The first request in a process whose `X-Forwarded-For` arrives from a peer outside a non-empty `RateLimiting:TrustedProxies`; an empty list honours no forwarded header, so it never fires. The header is ignored, so every client behind that peer shares one address in the login limiter and the `/mcp` failure budget (#806, #260). Fires **once** per process. | `Peer` (the socket peer's address). |

### Operational (non-credential) security events

These do not signal a credential attack — they signal that a shared-state
(Redis) dependency is degraded, or that the per-account report-concurrency
capacity ceiling has been breached. They carry no identity fields and are safe
to forward unredacted. A deployment backend **should** alert on a sustained rate
of either: each means the app is running in a degraded mode that a green health
check does not reveal.

| Event ID | Fires when | Fields |
|---|---|---|
| `SharedState.RedisUnavailable` | A shared-state (Redis) operation throws and the caller degrades: grant-replay fails closed, and the auth limiter and the report-concurrency lease fall back to their in-process implementations (#543/#544/#545). A sustained rate means a limiter is silently stuck in per-instance fallback. | `capability` (which port degraded). |
| `Auth.SecondFactorKeyUnreadable` | A stored authenticator key or a pending enrolment cannot be used: it no longer decrypts, after a certificate change that did not keep the old certificate listed (#1338), a key-ring deletion (#794), or the stored key is missing, not base32 or shorter than 128 bits, or the pending payload decodes to nothing, has no usable key or lacks its stamp hash (#1278). The user can still sign in with a recovery code. A sustained rate means the ring changed under enrolled users; a single one can also be a data fault, which the event does not tell apart. | None. |
| `ReportConcurrency.OverCapacity` | A running report's lease lapsed (a reachable backend rejected the renewal) and no free slot was available to re-count it — the account is over its per-instance report-concurrency ceiling with this report on top (#545). Bounded and self-healing as reports finish; a persistent rate means the shared store is dropping slots under load or during outage recovery. | `capability`. |

### Tenant-isolation events

One event, from the write side's second layer (#562): `AccountId` is an EF concurrency token
on every entity that carries one, so an `UPDATE`/`DELETE` aimed at a row another farm owns
matches zero rows and fails as `DbUpdateConcurrencyException`. Inside the process that is
indistinguishable from an ordinary optimistic-concurrency race, and the interceptor does not
spend a second round trip telling them apart — so a **single** event is usually a race, and a
**run** of them for one tenant is the signal. Carries the tenant's account id (never a user id,
email or row contents) and the row's key values.

| Event ID | Fires when | Fields |
|---|---|---|
| `Tenant.WriteRefusedByDatabase` | `SaveChanges` under a resolved tenant fails with `DbUpdateConcurrencyException`, once per failed entry. The `AccountId` conjunct (or `Version`) matched no row. | `EntityType` (EF display name), `KeyValues` (comma-joined primary key), `TenantAccountId`. |

### No identity-existence oracle

The API already collapses "no such user", "account locked", and "wrong
password" into one generic 401 (`Identity.InvalidCredentials`) so a caller
can't enumerate accounts. `Auth.LoginFailed` preserves that at the log layer
too: **all three branches emit the identical event with the identical field
set** — no user id, no email, ever, on this event. `Auth.AccountLockedOut` is
a separate event that only ever fires on the "wrong password, and this
attempt crossed the threshold" branch, so its mere presence can't be used to
tell a nonexistent email apart from a real, wrong-passworded one.

### Never-logged invariant: generated one-time passwords

`bootstrap-admin` (#283), `recover-admin` (#265), and `provision-account`
(#533) print a freshly generated temporary password to **stdout only** — never
through `ILogger`/Serilog, never OTLP. This is a stronger guarantee than
redaction: the value never reaches the logging pipeline at all.
`BootstrapAdminCommandTests`, `RecoverAdminCommandTests`, and
`ProvisionAccountCommandTests` capture each real subprocess's raw stdout and
assert the password appears exactly once and never in a Serilog-formatted line.
`SecretCliLoggingGuardTests` is the source-level proof that the property is
referenced exactly once in each command, on a `Console.Out` line. That static
half is load-bearing: redaction could make a forbidden logged-then-redacted
value invisible to subprocess capture.

## What the deployment/ops repo must provide (requirement, not configuration)

This repo does not choose or configure any of the following — it only
guarantees the events above exist and are safe to forward. A deploying
operator must:

- **Pick a log sink** with defined **retention** (how long events are kept)
  and **access control** (who can read them) appropriate to the environment.
- **Bound cost/volume** — a sampling or budget policy so a hostile or
  malfunctioning caller (the anonymous `/client-errors` endpoint is the
  obvious vector, already rate-limited and byte-capped at the app layer, #217)
  can't run up an unbounded aggregation bill.
- **Alert on the five authentication event IDs above** for brute-force
  (`LoginFailed` rate, `AccountLockedOut`), replay/theft
  (`RefreshTokenReplayDetected`, `RefreshRevocationFailed`), and abnormal
  rejection rates (`RateLimitRejected`); and on the two **operational** events
  (`SharedState.RedisUnavailable`, `ReportConcurrency.OverCapacity`) for a
  degraded shared-state dependency or a breached per-account capacity ceiling.
- **Alert on a run of `Tenant.WriteRefusedByDatabase` for one `TenantAccountId`** — a
  lone event is an optimistic-concurrency race; a burst on rows the tenant does not own is a
  write-side isolation probe the database refused (#562).
- **Treat `ClientIp`/`UserId` per its own retention policy** — they are
  legitimate correlation fields (the amendment to #273 requires them for
  alerting), not something this repo omits, but a deployment's retention and
  access-control posture governs how long they persist and who can query them.

None of the above is expressed in this repo's code, config, or committed
docs — see `AGENTS.md`'s "Host-agnostic repo" section.
