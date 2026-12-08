# Cluckwork — Technical Specification (v1)

Initial Phase 1 technical design for the [functional spec](../product/specs.md).
This design records the original choices and subsequent amendments.
Start with the [architecture guide](../../docs/architecture.md), [decision records](../../docs/decisions/README.md)
and [contributor guide](../../CONTRIBUTING.md) for current implementation rules.
The offline queue in §6 describes planned work.

---

# 1. Key Decisions (read this first)

| # | Decision | Choice | Rationale |
|---|---|---|---|
| KD-1 | Backend | .NET 10 (LTS), C#, Minimal APIs, vertical-slice architecture | Stated requirement; LTS; slices map 1:1 to functional use cases |
| KD-2 | Database | PostgreSQL through EF Core | Keep provider-specific persistence behind ports so a future port has a clear boundary (see §5) |
| KD-3 | Tenancy | **Multi-tenant on one shared database, row-level** | Several farm accounts can share one deployment and migration path (see §4) |
| KD-4 | Offline | **Local-first for data capture only**; allocation/financial stay online | Daily entry must work in low-connectivity barns. Allocation needs server row locks and cannot be safely queued offline (see §6) |
| KD-5 | Auth | **ASP.NET Core Identity** with first-party JWT sessions and OAuth for connected apps | Self-hosted identity with a separate authorization path for connected apps (see §7) |
| KD-6 | Frontend | **React + TypeScript PWA** with a typed JSON API client | Supports installable browser delivery for field workers (see §8) |
| KD-7 | Mapping/validation | **Mapperly** (source-gen) + **FluentValidation** | Avoids MediatR/AutoMapper commercial licensing; compile-time-checked mapping |
| KD-8 | Hosting reference | One app image behind a TLS reverse proxy | Same-origin delivery keeps the SPA and API on the same version (see §13) |

---

# 2. Architecture Overview

## 2.1 Style

Keep use-case handlers directly callable, without a mediator. This keeps the
call path visible at the project's scale. Endpoints reach modules through their
contracts. Shared middleware handles request concerns such as authentication,
tenancy, logging and idempotency. See the [architecture guide](../../docs/architecture.md)
for the module boundaries and request pipeline.

## 2.2 Dependency rule

The [code-layer diagram](../../docs/architecture.md#code-layers) follows the
runtime project references. Domain stays independent of application frameworks.
Application depends on Domain, not Infrastructure. Infrastructure implements
Application ports, and Api composes the runtime projects. Keep ASP.NET, EF Core
and Npgsql types out of Domain and Application.

Follow the [backend boundary rules](../../src/AGENTS.md#application-shape)
when adding a module dependency or changing a contract. The
[assembly checks](../../tests/Cluckwork.Application.Tests/Architecture/SeamSurfaceRealAssemblyTests.cs)
reject Application references to EF, Npgsql or Infrastructure and persistence types on
public Application interfaces. Those checks do not cover every boundary rule.

## 2.3 Solution layout

Use the [solution](../../Cluckwork.slnx) for project membership and the
[root guide](../../AGENTS.md#layout) for project responsibilities. Feature code
lives under `Modules/<Module>/` in the layers it uses. The
[generated coupling matrix](../../tests/Cluckwork.Application.Tests/Architecture/Data/coupling-matrix.md)
records module dependencies and adapter reach.

---

# 3. Backend Stack & Conventions

## 3.1 Libraries

Package choices live in the project files. [Central package versions](../../Directory.Packages.props)
set the version policy. Each project's `packages.lock.json` pins resolved versions.
Follow the [dependency workflow](../../CONTRIBUTING.md#dependencies) when changing them.
Keep MediatR, AutoMapper, MassTransit and FluentAssertions out of the stack.
Check license eligibility before adding a dependency, including a PDF or spreadsheet exporter.
The current [export endpoints](../../src/Cluckwork.Api/Modules/Insights/Export/ExportEndpoints.cs)
stream CSV datasets and ZIP backups.

## 3.2 API conventions

- **Versioning:** use `/api/v1/...`. Additive changes keep the version. Breaking changes need a new version.
- **Errors:** use RFC 9457 `ProblemDetails` for every non-2xx response. Validation failures return 400 through [ValidationResponse](../../src/Cluckwork.Api/Validation/ValidationResponse.cs). Keep stable per-field codes for client localization and domain-rule codes on 422 responses (functional §4.5). English messages are fallbacks, not contracts. Auth, idempotency and concurrency responses have no localization contract.
- **Pagination:** use [cursor pagination types](../../src/Cluckwork.Application/Common/PagedResult.cs) for ledgers and lists. Do not use offsets for large tables.
- **Idempotency:** tracked writes require `Idempotency-Key` (functional §23). [The middleware](../../src/Cluckwork.Api/Middleware/IdempotencyMiddleware.cs) defines the tracked requests, credential-response exclusions and account or user scope. Retrying the same key and request replays the stored successful response. This supports offline retry (§6).
- **Concurrency:** use aggregate `Version` tokens for optimistic concurrency. Conflicts return 409. Clients reload current state before retrying. See the [exception mapping](../../src/Cluckwork.Api/Program.cs) and the explicit row-locking paths in §3.3.
- **Money:** store integer minor units with `currency_code` and `currency_minor_unit` (functional §4.6). [Money](../../src/Cluckwork.Domain/Common/Money.cs) checks same-currency arithmetic.
- **Time:** store audit timestamps in UTC and use the farm's time zone for operational dates (functional §3). Inject [IClock](../../src/Cluckwork.Application/Common/IClock.cs) and use [IFarmClock](../../src/Cluckwork.Application/Common/IFarmClock.cs) for the tenant's date. Do not read `DateTime.Now`.

## 3.3 Transactions & the unit of work

Keep each mutation and its audit event atomic. [UnitOfWork](../../src/Cluckwork.Infrastructure/Persistence/UnitOfWork.cs)
saves changes and runs explicit transaction delegates. It joins an existing
request transaction instead of nesting or committing that transaction.
The idempotency protocol commits the mutation and completed replay record together.
[Protocol tests](../../tests/Cluckwork.Api.IntegrationTests/AtomicIdempotencyProtocolTests.cs)
cover key conflicts and lease recovery. [Sale atomicity tests](../../tests/Cluckwork.Api.IntegrationTests/ConfirmSaleAtomicityTests.cs)
exercise rollback after movement, allocation or audit failures.

[Sale confirmation](../../src/Cluckwork.Application/Modules/Commerce/Sales/ConfirmSale/ConfirmSaleHandler.cs)
locks the account, order and candidate lots before applying a complete allocation
plan. Lots lock `FOR UPDATE` in `(ProductionDate, Id)` order to avoid deadlocks
from opposite lot lock order. Pessimistic locking prevents competing sales from overselling stock
(functional §10.9.1). See the [egg-loop guide](../../docs/architecture.md#the-egg-loop)
for confirmation and void, and the
[race tests](../../tests/Cluckwork.Api.IntegrationTests/EggLotConcurrencyTests.cs).
Other operations also use row locks, including inventory consumption.

---

# 4. Multi-Tenancy (self-host now, SaaS-ready)

## 4.1 Model

A deployment can host several farm accounts in one Postgres schema. Tenant-owned
rows carry `AccountId`. The shared schema keeps one migration path and one
connection pool per database configuration. Separate databases would need
migration fan-out and per-tenant pools. See the
[tenancy decision](../../docs/decisions/530-multi-farm-tenancy.md) for tradeoffs,
including tenant-level backups and isolation.

One farm is presented per account. The [account](../../src/Cluckwork.Domain/Modules/Farm/Accounts/Account.cs)
holds localization settings. The farm clock reads its time zone. New sales orders
and expenses snapshot its currency. Store logo bytes in `FarmLogos`, at most one
row per account and farm, so routine account reads stay small.
The [logo repository](../../src/Cluckwork.Infrastructure/Modules/Farm/Repositories/FarmLogoRepository.cs)
has separate metadata and content reads.

## 4.2 Enforcement (the important part)

1. [Tenant resolution middleware](../../src/Cluckwork.Api/Middleware/TenantResolutionMiddleware.cs)
   sets the request tenant from the authenticated principal's `account_id` before
   endpoint handling.
2. [EF query filters](../../src/Cluckwork.Infrastructure/Persistence/AppDbContext.cs)
   scope tenant-owned entities to that account. Register a tenant `HasQueryFilter`
   for every new tenant-owned entity. Include an explicit tenant predicate in
   custom SQL that accesses tenant-owned rows. Review filter bypasses under the
   [backend rules](../../src/AGENTS.md).
3. When a tenant is resolved, the
   [interceptor](../../src/Cluckwork.Infrastructure/Persistence/Interceptors/TenantStampInterceptor.cs)
   fills an empty account ID on tracked inserts and rejects mismatches. It verifies
   both original and current IDs on update, and the original ID on delete.
   The EF model uses non-key `AccountId` as a concurrency token, so the database
   also checks account ownership on updates and deletes. With no resolved tenant,
   the interceptor skips checks. Seeders and CLI paths that write in this mode
   supply the intended account ID. Preserve tenant scope in bulk updates and
   deletes, which bypass `SaveChanges`.
4. Keep the integration checks for
   [read isolation](../../tests/Cluckwork.Api.IntegrationTests/TenantIsolationTests.cs),
   [tracked writes](../../tests/Cluckwork.Api.IntegrationTests/TenantWriteGuardTests.cs),
   [detached writes](../../tests/Cluckwork.Api.IntegrationTests/DetachedTenantWriteTests.cs)
   and [concurrency token mappings](../../tests/Cluckwork.Api.IntegrationTests/AccountIdConcurrencyTokenModelTests.cs).

## 4.3 What is deferred (do not build in Phase 1)

Tenant self-signup, host-based resolution, per-tenant billing, plan quotas and
per-tenant config overrides. Keep tenant scope in the application and data layers
when adding new ways to resolve the tenant.

---

# 5. Data Access & Provider-Agnostic Strategy

## 5.1 Rules to stay portable

Keep EF Core and provider-specific SQL behind Infrastructure implementations.
Use portable column types in domain mappings. Use EF owned types or value
conversions for structured values and avoid provider-only types such as `jsonb`,
Postgres arrays and `hstore`. Use EF conventions for booleans, dates and enums,
explicit aggregate `Version` tokens for concurrency, and integer minor units
for money (§3.2).

## 5.2 Migrations are the real boundary

The [Postgres configurator](../../src/Cluckwork.Infrastructure/Providers/Postgres/PostgresDbContextConfigurator.cs)
selects the Postgres migrations. Adding a second provider requires its own
migrations and implementations of provider-specific queries and locking.

## 5.3 Provider selection shape

The [persistence registration](../../src/Cluckwork.Api/Hosting/CluckworkPersistenceServiceCollectionExtensions.cs)
defaults `Database:Provider` to `Postgres`. Other values fail when EF configures
`AppDbContext`.

## 5.4 Testing implication

Use real Postgres through Testcontainers for database integration tests.
SQLite has different collation, concurrency and type semantics. A second provider
needs to pass the same scenarios on its own database engine.

---

# 6. Offline-First / Sync Architecture (KD-4)

The decision: **data capture works offline; shared-state mutation does not.**

## 6.1 What is offline vs online

```text
OFFLINE-CAPABLE (queue + sync):
  - Daily production entry: eggs by grade, cracked/dirty/discard, mortality,
    feed usage, water usage, weight samples
  - Draft daily entries
  - Reading recently-cached reference data (farms/houses/flocks/grades)

ONLINE-ONLY (require live server):
  - Sales order confirmation + egg-lot FIFO allocation (needs FOR UPDATE lock)
  - Inventory reconciliation
  - Manual egg-lot adjustments
  - Payments / financial confirmation
  - Medication events that set withdrawal (safety-critical)
  - User/role administration
```

This split is not arbitrary — it mirrors functional §8.5, which already scopes the fast daily-entry path to exclude medication, reconciliation, and manual adjustments. Anything that allocates shared inventory or touches money cannot be optimistically applied offline because two devices could allocate the same physical eggs; that conflict can only be resolved by a server holding a lock.

## 6.2 Pattern: application-layer mutation queue (not a DB sync engine)

Sync happens at the **application layer through the existing idempotent API**, not by replicating Postgres to the client. Reason: all domain rules (withdrawal enforcement, KPI calc, validation, allocation) live in the .NET API. A Postgres-direct sync engine (ElectricSQL, PowerSync) would stream rows past that logic and bypass it. So the client treats the API as the sync target.

```text
Client (React PWA)
  ├─ Local store: IndexedDB (via Dexie)
  │    ├─ cache:  reference data needed offline (read-optimized)
  │    └─ queue:  pending mutations (the outbox)
  ├─ Write path (offline-capable forms only):
  │    1. validate locally (same Zod schema as online)
  │    2. write optimistically to local cache  → UI shows "pending sync"
  │    3. enqueue mutation { clientId(UUID=Idempotency-Key),
  │                          naturalKey(account/farm/house/flock/date),
  │                          baseVersion, payload, timestamp }
  ├─ Sync engine (foreground queue):
  │    - flush FIFO on: `online` event, app focus, periodic timer
  │    - each item POSTed with its Idempotency-Key header
  │    - exponential backoff on failure; Background Sync API as enhancement
  └─ on success: mark local record synced; on conflict: see §6.4
```

Alternatives considered and rejected for Phase 1: **ElectricSQL/PGlite** and **PowerSync** (bypass server domain logic; add infra); **CRDTs (Yjs/Automerge)** (daily entry is single-writer per natural key — no collaborative-editing problem to justify the complexity); **RxDB** (heavier than needed for a scoped offline surface — revisit only if the offline surface grows beyond daily capture).

## 6.3 Why this is safe: idempotency + natural key

- The client generates the `Idempotency-Key` (a UUID) *before* the first send attempt and reuses it on every retry. A flushed-but-unacked mutation that resends is deduplicated server-side (functional §23). No double-posted daily entries from flaky reconnects.
- The daily-entry **uniqueness constraint** `UNIQUE(account_id, farm_id, house_id, flock_id, date)` (functional spec) is the server's backstop: even two *different* devices creating the same logical entry collide deterministically at the DB, not silently.

## 6.4 Conflict resolution

Keyed on entry state (reuses the functional daily-entry state machine: draft / submitted / locked / manager_adjusted / voided):

```text
- Same natural key, server has no entry yet      → accept (normal case).
- Same natural key, server entry is DRAFT,
  client baseVersion == server version           → accept, bump version.
- Same natural key, server entry is DRAFT,
  client baseVersion < server version (another
  device synced first)                           → last-write-wins on the entry,
                                                    surface the superseded values
                                                    to the user for review (do not
                                                    silently discard).
- Same natural key, server entry SUBMITTED/LOCKED → reject the offline mutation,
                                                    flag for manager review →
                                                    manager_adjusted path.
```

Field workers get a clear per-record status: Pending / Synced / Needs review. No silent data loss; contested entries route to the manager flow the functional spec already defines.

## 6.5 Offline auth

First sign-in requires connectivity. Planned offline capture starts from an
authenticated session with an in-memory token (§7.4). The client needs an
online session for the same account before syncing queued writes.

## 6.6 Phasing note

Recommend Phase 1 ship **online-first** daily entry (queue present but thin: buffer-and-retry), then harden into full local-first cache + conflict UI in Phase 1.5. This de-risks the walking skeleton without changing the architecture — the queue and idempotency are there from day one; the richer local cache and review UI come second.

---

# 7. Authentication & Authorization (KD-5)

## 7.1 Choice

Postgres-backed Identity keeps sign-in self-hosted. Other modules use
[Access contracts](../../docs/decisions/857-access-contract.md). The
[auth rules](../../src/AGENTS.md#auth-and-credentials) cover two-factor
authentication and passkeys where enabled.

## 7.2 OAuth for connected apps

When enabled, OpenIddict issues reference tokens via authorization code with
PKCE. Protected business endpoints require session JWTs. See
[consent](../../docs/decisions/798-oauth-consent.md) and
[token validation](../../docs/decisions/796-oauth-fail-closed.md).

## 7.3 Authorization model

[API policies](../../src/Cluckwork.Api/AuthPolicies.cs) apply
[farm roles](../../src/Cluckwork.Domain/Modules/Farm/Contracts/Roles.cs).
Owner is stored as `Admin`. No assigned role means Worker.
Tenant scope comes from the authenticated `account_id` claim (§4.2). An
authenticated request with a missing or malformed account claim gets 401.

## 7.4 Token handling

The SPA keeps the short-lived, asymmetrically signed access JWT in memory.
Refresh uses an account-scoped HttpOnly cookie with `Secure` outside Development.
The server stores only the refresh token hash, rotates the token on use and
revokes it on logout. Reload needs an online refresh to recover the session.
See the [web auth flow](../../web/README.md#auth-flow) and
[refresh tests](../../tests/Cluckwork.Api.IntegrationTests/RefreshTokenFlowTests.cs).
The [credential epoch](../../docs/decisions/364-credential-epoch-revocation.md)
lets a credential change invalidate the session before the JWT expires.

---

# 8. Frontend Architecture (KD-6)

## 8.1 Stack

The [web package manifest](../../web/package.json) lists the dependencies. The
[lockfile](../../web/package-lock.json) fixes their resolved versions. Vite builds
the React and TypeScript app. React Router handles navigation.
[MUI](../../docs/decisions/674-ui-component-library.md) uses the farm palette from
[the CSS tokens](../../web/src/styles/tokens.css).

## 8.2 Typed API client

The [fetch client](../../web/src/api/client.ts) handles authenticated requests and refresh.
Feature [endpoint wrappers and their DTO types](../../web/src/api/cluckwork/)
are handwritten. TypeScript checks consumers of these types. When an API response changes,
update the affected TypeScript types and verify the HTTP behavior.
The API exposes [OpenAPI in Development](../../src/Cluckwork.Api/Program.cs) for inspection.

## 8.3 Offline-first frontend specifics

The [Vite PWA configuration](../../web/vite.config.ts) defines service-worker caching.
It caches static assets and leaves application data on the network. CI checks the
[built worker's cache policy](../../web/scripts/verify-sw.mjs).
For the planned daily-entry queue (§6), read cached data first and sync in the
background. Show connectivity and the per-record status from §6.4. Use the same
local validation online and offline. Keep allocation, financial confirmation and
other shared-state mutations online (§6.1). Explain why these actions are
unavailable when disconnected.

## 8.4 Mobile

The PWA gives field workers an installable app without an app-store release.

---

# 9. Background Jobs

The [worker](../../src/Cluckwork.Infrastructure/Jobs/DurableJobWorker.cs) runs the
[registered sweeps](../../src/Cluckwork.Api/Hosting/CluckworkJobServiceCollectionExtensions.cs).
The pending `durable_jobs` rows are a scaffold awaiting handlers.

The [leader lease](../../src/Cluckwork.Infrastructure/Jobs/PostgresLeaderLease.cs)
requires a dedicated session-pinned connection for at most one active leader.
Set `ConnectionStrings:LeaderLease` to a session-pinned endpoint when
`ConnectionStrings:Default` uses transaction pooling. Lease loss can overlap work
in flight. Sweeps and future handlers must be idempotent, safe to run concurrently
and preserve tenant isolation. Follow the
[serving-instance rule](../../docs/decisions/271-single-serving-instance.md) before scaling.

Tests cover [lease recovery](../../tests/Cluckwork.Api.IntegrationTests/PostgresLeaderLeaseTests.cs),
[worker gating](../../tests/Cluckwork.Api.IntegrationTests/DurableJobWorkerLeaderGateTests.cs),
[sweep registration](../../tests/Cluckwork.Api.IntegrationTests/DurableJobWorkerSweepTests.cs)
and [failure recovery](../../tests/Cluckwork.Api.IntegrationTests/DurableJobWorkerResilienceTests.cs).

Keep `RestrictedUntil` as recorded. The
[stock queries](../../src/Cluckwork.Infrastructure/Modules/EggOperations/Repositories/EggLotRepository.cs)
evaluate withdrawal eligibility against the farm-local date.
Alert evaluation and notification dispatch remain future work.

Revisit a scheduler when complex cron expressions, user-editable schedules or
clustered misfire recovery require one.

---

# 10. Observability

[Telemetry registration](../../src/Cluckwork.Api/Hosting/CluckworkTelemetryServiceCollectionExtensions.cs)
defines structured logging, tracing, metrics and config-gated OTLP export.
Request logs carry `TraceId` and, once the tenant resolves, `AccountId`.

`/health/live` checks that the process responds. In
[readiness checks](../../src/Cluckwork.Api/Hosting/CluckworkHealthServiceCollectionExtensions.cs),
an unreachable database or pending migrations fail `/health/ready`. A stale worker
heartbeat reports `Degraded`, which keeps HTTP 200.

Keep [domain audit events](../../src/Cluckwork.Infrastructure/Repositories/AuditWriter.cs)
in the same transaction as their mutation.

---

# 11. Testing Strategy

Use the [contributor test commands](../../CONTRIBUTING.md#tests) for .NET and Vitest.
The [CI workflow](../../.github/workflows/ci.yml) defines the test matrix and the
SPA typecheck, lint, coverage and build steps. The
[Playwright suite](../../tools/simulation/ui/README.md) exercises the served app.

Use real Postgres for database integration tests (§5.4). Keep coverage for
[daily-entry replay](../../tests/Cluckwork.Api.IntegrationTests/IdempotencyReplayTests.cs),
[concurrent egg allocation](../../tests/Cluckwork.Api.IntegrationTests/EggLotConcurrencyTests.cs),
[withdrawal restrictions](../../tests/Cluckwork.Api.IntegrationTests/WithdrawalRestrictedLotTests.cs)
and [tenant isolation](../../tests/Cluckwork.Api.IntegrationTests/TenantIsolationTests.cs).
When offline capture lands, test a mid-write disconnect, replay after reconnect
and conflict handling.

---

# 12. Security

```text
- Transport: HTTPS everywhere; TLS terminated at Traefik.
- Secrets:   not in source. .env / user-secrets locally; a secrets store
             (e.g. Docker secrets / vault) in deployment.
- AuthN/Z:   per §7; least-privilege roles; policies enforced at the endpoint.
- Tenant:    isolation enforced by query filter + interceptor + tested (§4.2).
- Input:     validated (FluentValidation server-side, Zod client-side).
- Output:    ProblemDetails leak no internals; stack traces never returned.
- Dependencies: scanned (dotnet list package --vulnerable; npm audit) in CI.
- Audit:     who/what/when on all mutations (functional spec).
```

---

# 13. CI/CD & Deployment

## 13.1 Pipeline

[CI](../../.github/workflows/ci.yml) builds, tests and checks dependencies.
[Publishing and promotion](../../docs/releasing.md) describe how tested commit images
become versioned releases. The [Dockerfile](../../src/Cluckwork.Api/Dockerfile)
includes the built SPA in the API image so both ship together.

## 13.2 Reference deployment

The [deployment guide](../../deploy/README.md) describes the
[Compose stack](../../deploy/docker-compose.yml), including the TLS proxy, Postgres and Redis.
The serving app waits for the one-shot `migrate` service to succeed. The same app
image can connect to an external Postgres instance through its connection string.
Keep `Database:MigrateOnStartup` disabled in production and run the
[one-shot migration command](../../docs/decisions/263-migrate-command.md) before serving traffic.

---

# 14. Phase Alignment

Tech capabilities mapped to the functional Unified Phase Plan (§6):

```text
Phase 1 (egg walking skeleton):
  - 4-project solution, EF Core + Postgres, Identity + JWT, tenancy enforcement,
    Minimal API slices for: auth, account/farm/house/flock, daily entry,
    egg production→lots, egg inventory, feed/water usage, mortality,
    basic sales + allocation (ONLINE), basic expenses, dashboard, core reports.
  - Idempotency + concurrency from day one.
  - Offline: thin buffer-and-retry queue (online-first).

Phase 1.5 (operational hardening):
  - Full local-first daily-entry cache + conflict-review UI (§6.4).
  - Inventory reconciliation, audit log surfacing, alert jobs.

Phase 2+ (per functional spec):
  - Pullet, broiler, meat, breeder modules reuse the same slice/tenant/offline
    patterns; product-generic sales model already supports them.

SaaS readiness (when triggered, not Phase 1):
  - Tenant resolution from host/subdomain, account onboarding, billing/quotas.
    Preserve the tenant isolation rules in §4.2.
```

---

# 15. Open Technical Decisions (revisit, don't block)

```text
- Whether offline capture continues after access-token expiry or an offline reload (§6.5).
- Whether Zod schemas are generated from FluentValidation or hand-mirrored.
- Second DB provider: only wire SqlServer/SQLite when an actual need appears —
  keep the seam (§5) clean meanwhile, don't pre-build the implementation.
- Native mobile shell: only if push/hardware needs materialize.
```
