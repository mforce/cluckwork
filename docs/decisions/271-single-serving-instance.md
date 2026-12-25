# Exactly one serving API instance (#271, #338)

> **Rule** — the one-paragraph version lives in
> [`src/AGENTS.md`](../../src/AGENTS.md#deploy-invariant-exactly-one-serving-api-instance-271);
> this file is the relocated rationale, including how the blocker list was
> derived and why that method matters.

**Status:** accepted — the invariant stands until the remaining blockers close
· **Date:** 2026-07

> **Update (#271 resolved).** The worker double-run this record's subject describes
> is closed: `DurableJobWorker`'s poll and the three sweeps now run only under a
> session-scoped Postgres advisory-lock **leader gate** (`PostgresLeaderLease`,
> `pg_try_advisory_lock` on a dedicated non-pooled connection), so at most one
> instance leads. Contract is at-most-one-leader with at-least-once, idempotent
> handlers — not "exactly once". Single-leader holds on a **session-pinned**
> endpoint; under a **transaction-pooling** proxy it is not guaranteed (a
> backend-PID affinity check narrows but does not close the window) and relies on
> the at-least-once + idempotent contract unless `ConnectionStrings:LeaderLease`
> points the lease at a session-pinned endpoint. The fixed-window auth limits and the
> report concurrency cap now use the shared stores
> (`DistributedIpFixedWindowRateLimiter`, `DistributedReportConcurrencyLimiter`).
> None of this authorizes a second serving instance: the rule linked above still
> requires exactly one. The four-blockers analysis below is the original
> (pre-#338) rationale, kept as history.

## The rule

**Run one serving instance.** More than one breaks four separate things, and
none of them announces itself as "you are running two replicas". This is a
requirement the app imposes on its host, so it lives in this repo; the concrete
replica count and how it is pinned are deploy-side.

The run-then-exit verbs (`migrate`, `seed`, `recover-admin`, `bootstrap-admin`,
`healthcheck`) are unaffected — they do not start the host's hosted services.

## What is exposed today

`AddHostedService<DurableJobWorker>()`
(`Hosting/CluckworkJobServiceCollectionExtensions.cs`) means **every** instance
runs the worker loop. Before the fix, the poll claimed nothing — no
`FOR UPDATE SKIP LOCKED`, no lease, no advisory lock — which exposed **the three
recurring sweeps** (`DailyEntryLockSweep`, `RefreshTokenPurgeSweep`,
`IdempotencyRecordPurgeSweep`), which ride the same poll and would run
unconditionally per instance. The leader gate (see the Update note above) closed
this: the poll and the sweeps now run only while this instance holds the advisory
lock.

The durable-job half is still a scaffold that selects pending rows and logs
them — no handlers are registered — so job double-execution is **latent, not
live**. Registering the first handler makes it live, which is the moment this
invariant stops being about sweeps only.

## What an operator would actually see

Not every double-run is equally bad, and the difference decides what shows up.

The two purge sweeps are idempotent deletes: a second runner wastes work and
reports nothing — genuinely silent.

`DailyEntryLockSweep` is not silent. It reads-then-writes behind an optimistic
`Version` token, so the losing replica's `SaveChangesAsync` throws a concurrency
exception, which its per-account `catch` logs as `Lock sweep failed for account
{AccountId}` (`Jobs/DailyEntryLockSweep.cs`). That is observable — but it reads
as a *database fault*, not as "two replicas are sweeping", which is the sense in
which the duplicate stays invisible.

## The four blockers, all of which must close before scaling

They are **not all in #271**:

- **#271 — background work has no single-runner guarantee** (this record's
  subject). Needs an advisory-lock lease or `FOR UPDATE SKIP LOCKED` with crash
  recovery, **plus** a two-instance test proving each job and each sweep runs
  exactly once.
- **#338 — `IStepUpGrantRegistry` is process-local.**
  `InMemoryStepUpGrantRegistry` is a per-process singleton holding step-up
  replay tracking and logout epochs, and its own header says a multi-instance
  deployment must move it to a shared store. Both #308 guarantees degrade per
  replica: a single-use grant becomes usable **once per replica**, and a logout
  honoured by one replica is invisible to the others. These grants gate
  privileged account-control operations, so this is the blocker with teeth —
  closing #271 alone does not license scaling.
- **The IP-keyed auth limiters (#143) are in-process.** `AddRateLimiter`'s
  partitions live in each process — login, refresh, and client-error reports
  alike — so N replicas allow roughly N times the intended attempts per IP
  before lockout.
- **The per-account report concurrency cap (#311) is in-process.**
  `ReportConcurrencyLimiter` is a singleton owning a
  `PartitionedRateLimiter<Guid>` (`Api/RateLimiting/ReportConcurrencyLimiter.cs`,
  registered at `Hosting/CluckworkRateLimitingServiceCollectionExtensions.cs`),
  so one account can hold up to N × `ReportsConcurrency.PermitLimit` heavyweight
  report queries in flight — the DB/CPU ceiling that cap exists to bound,
  multiplied by the replica count.

The last two have no open issue; they are recorded here rather than left to be
rediscovered.

## How this list was derived, because it was twice derived wrongly

Both misses were the same shape — a process-local limiter — and the second one
lived in a file the first sweep had already opened.

**A third shape appeared in 2026-09 (#786), and it is not a miss of the list —
it is a miss the METHOD cannot catch.** The walk below is scoped to `src/`. A
NuGet package's own `IServiceCollection` extension can register services that
never appear there: only the one-line call site does, and it looks like any other
registration. Designing MCP support (#770) surfaced a concrete case —
`ModelContextProtocol.AspNetCore`'s `WithHttpTransport` registers three
singletons **and an `AddHostedService`**, unconditionally, from one call. Two of
three independent reviewers followed the walk correctly and still concluded "this
adds no hosted service"; only the one who read the package source got it right.

The outcome there was benign — the service is inert under
`SessionMode.Stateless` — so the blocker list did not change. That is luck, not
method. Per this repo's own rule that two misses of the same shape mean the
method is wrong, the defect here is the walk's **scope**, and the fix is to walk
into the package:

```bash
graphify clone <package-repo-url> --branch <tag-matching-packages.lock.json>
cd ~/.graphify/repos/<owner>/<repo> && graphify update . --no-cluster
graphify explain "<ExtensionMethodName>"   # lists its registrations, with line numbers
```

Two caveats that must not be dropped when this is repeated. It graphs the
package's **published source at a tag**, not the restored assembly, so read the
version from `packages.lock.json` rather than typing a branch — otherwise the
graph faithfully describes code that is not what restores. And it needs the
package to have public source at all.

The stronger fix, still open: a test that builds the real service collection and
asserts the `IHostedService` descriptors and singleton lifetimes against a
reviewed inventory. That is the only form that catches a package **upgrade**
changing registrations under an unchanged call site, which neither prose nor an
on-demand graph query will.

**So do not extend this list from memory.** Re-derive it: enumerate **every**
`AddSingleton`/`AddHostedService` under `src/`, plus every in-memory state
primitive (`ConcurrentDictionary`, `IMemoryCache`, `PartitionedRateLimiter`,
`Channel`, `SemaphoreSlim`, mutable statics), then classify each one as safe or
not.

That walk currently finds **13** `AddSingleton` registrations under `src/` plus
1 `AddHostedService`, and the four above are what survives it.

**That number was wrong in `AGENTS.md` until 2026-08-16**, where it read 12 —
carried forward unchecked through the compression that produced this record, and
caught by review. Which is the rule proving itself: a walk that finds 13 against
a documented 12 reads as drift and invites someone to go looking for the
"extra", or to stop at 12 and miss one. **Re-run the count; do not trust this
paragraph either.**

```bash
grep -rn 'AddSingleton' src/ --include='*.cs' | wc -l      # 13 on 2026-08-16
grep -rn 'AddHostedService' src/ --include='*.cs' | wc -l  # 1
```

Excluded deliberately, so the next walk need not re-litigate them:
`TimeProvider.System`, the Serilog diagnostic contexts,
`IValidateOptions`/`IAuthorizationMiddlewareResultHandler` (all stateless), and
`FirstRunProvisioningLatch` — a monotonic one-way cache of "the default account
has an Owner", where a per-replica copy costs at most a few extra reads and
cannot go stale in the unsafe direction.

This is the general lesson recorded in
[`407-writing-a-guard.md`](407-writing-a-guard.md): two misses of the same shape
mean the **method** is wrong, so prefer "walk everything, exclude deliberately"
over "list what I thought of".

Also excluded, and specifically **not** new blockers, are the #543 shared-state
registrations in `SharedStateRegistration`. They are `IConnectionMultiplexer` plus
the two capability ports `IClaimOnceStore` and `IFixedWindowCounter`, each
registered on both the Redis branch and the fallback branch. **There is no
`ILease` registration.** The epic's design named a third port and the report cap
did not take it, because #545 wired that cap to the lease backends directly, for
the reason given below. These registrations are the **shared store** that *closes*
the in-process limiter blockers above rather than extending them. The auth
limiters (#544) moved onto `IFixedWindowCounter`, and step-up grant replay (#338)
moved onto `IClaimOnceStore`.
Redis-backed, they hold their state in the one shared Redis, so they are
multi-replica-safe by construction; `IConnectionMultiplexer` is a shared client.
Their in-process fallbacks (`InProcess*`) are per-process state, but a
**deliberate, alarmed** degradation (`SecurityEvents.SharedStateRedisUnavailable`;
claim-once fails *closed*), reached only when Redis is blank or unreachable — not
a silent single-instance trap. Caveat: #543 only lands the ports, and a port with no caller removes no
blocker. All three callers are now wired. #338 moved step-up grant replay onto
`IClaimOnceStore`, and #544 moved the IP-keyed auth limiters onto
`IFixedWindowCounter`. Both resolve their port from DI. #545 did **not** resolve a
shared `ILease`. `ReportConcurrencyCapRegistration` constructs `RedisLease` and
`InProcessLease` itself and registers the cap, because pinning a permit to the
backend that granted it needs both backends in hand, and a per-call `ILease`
decorator could not express that. So `ILease` is a type the report cap uses, not
a registered port, and a walk of `AddSingleton` under `src/` will not find one.
By contrast, `#1626` registers `IAsyncLease` on the Redis branch only for
`PasswordVerificationGate` (which has no in-process lease backend and leaves
`IAsyncLease` unregistered when Redis is blank or malformed).

Also excluded, as per-process **on purpose**: the cap on bearer authentications in flight
per client address on `oauth-api` endpoints (`/mcp`), a `PartitionedRateLimiter` concurrency
limiter built inside `UseOAuthApiAddressLimits` rather than registered, so a walk of
`AddSingleton` will not find it either. Requests in flight are each instance's own work,
so N replicas each bounding their own is the correct semantics, not N times an intended
budget. The combined per-address budget beside it, refused bearers per minute, is on
`IFixedWindowCounter` like the other limiters.

Also excluded, and specifically **not** a new single-instance blocker, is `#1626`'s
`PasswordVerificationGate` (`AddSingleton<PasswordVerificationGate>()` in
`AccessIdentityServices`): a two-tier per-`(Guid AccountId, string Discriminator)`
serialization gate (using `e:<normalizedEmail>` for email keys and `u:<userId:N>`
when a user-id lookup finds no email). Tier 1 queues same-replica bursts on a
reference-counted `SemaphoreSlim(1, 1)` removed and disposed in `finally` when
its waiter count drops to 0, so memory stays bounded by in-flight keys, distinct
farms or users never collide or block each other, and at most one waiter per
replica per key ever polls Redis. When `SharedState:Redis:ConnectionString` is
configured, Tier 2 acquires a per-key Redis lease via the registered `IAsyncLease`
(`RedisLease`, key `{KeyNamespace}:lease:pwd-verify:{accountId:N}:{sha256Hex}`,
15 s TTL, 5 s background renewal, 15 ms async poll backoff, and compare-and-delete
Lua release in `finally` with `CancellationToken.None` semantics) to provide
best-effort cross-replica serialization of password verification across
`/auth/login`, `/auth/step-up`, and `/auth/change-password` without holding a
Postgres connection across PBKDF2 (closing concurrent lockout bypass, the parallel
serialization-staircase timing oracle on login, and DB connection-pool exhaustion
on the owned HTTP path; accepted new-password hashing on an unenrolled change
still runs inside the short row lock in
`PasswordChangeService.ApplyPasswordChangeAsync`, and a direct in-process
unenrolled caller that already owns an `AmbientTransaction` joins that
transaction, as pinned by
`SecondFactorProofTests.AnUnenrolledChangePassword_JoinsACallersTransaction_AndRollsBackWithIt`).
When `SharedState:Redis:ConnectionString` is blank (deliberate single-instance
mode), `IAsyncLease` is not registered and Tier 1 runs alone with zero Redis calls
or warnings. Known limits of Tier 2's best-effort serialization: a Redis failover
or restart that drops the key, a timed-out acquire whose `SET` landed on Redis
(blocking that key for up to the 15 s TTL because the caller falls back to Tier 1
without renewing or releasing on Redis), a lost lease during renewal (`RenewAsync`
returns `false`, logged as a warning before exiting the renewal loop), an action
that outlives the 15 s TTL after a failed renewal (5 s interval + client timeout +
5 s interval exceeds the 15 s TTL), and during a Redis outage each verification
waits for the client timeout (~6 s per key with default `StackExchange.Redis`
timeouts, serial per key under Tier 1) before logging
`SecurityEvents.SharedStateRedisUnavailable` (`capability=password-verification`)
and proceeding pinned to Tier 1 — matching the deliberate, alarmed degradation of
`#543`/`#544`/`#545`. Release and renewal catch all exceptions (alarming Redis
faults via `SharedState.RedisUnavailable` and logging a warning on unexpected
non-Redis exceptions) so shutdown or client errors never replace a completed
action's result or mask an action exception, while non-Redis exceptions on acquire
propagate fail-closed. In all degraded or lost-lease cases the consequence is
bounded: every DB write still runs under `UserRowLock` and re-checks the row
binding, so at most one extra verification per replica can slip through.

## What does NOT license scaling

**#307 (multi-replica HTTP write idempotency) is CLOSED**, so the request-path
half is genuinely done — do not read that closure, or #271's, as permission to
scale. Documenting the invariant is the interim mitigation, not the close for
any of the four.
