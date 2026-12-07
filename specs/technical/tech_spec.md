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
| KD-5 | Auth | **ASP.NET Core Identity + JWT (access + refresh)** behind an `IIdentityProvider` abstraction | Zero extra infra, free, self-hosted; abstraction preserves swap to Keycloak/Entra for SaaS (see §7) |
| KD-6 | Frontend | **React + TypeScript PWA** with a typed JSON API client | Supports installable browser delivery for field workers (see §8) |
| KD-7 | Mapping/validation | **Mapperly** (source-gen) + **FluentValidation** | Avoids MediatR/AutoMapper commercial licensing; compile-time-checked mapping |
| KD-8 | Hosting reference | One app image behind a TLS reverse proxy | Same-origin delivery keeps the SPA and API on the same version (see §13) |

---

# 2. Architecture Overview

## 2.1 Style

Vertical-slice architecture over a thin Clean Architecture base. Each functional use case (UC-030 "record daily entry," UC-072 "confirm sale," etc.) is a self-contained slice: endpoint + handler + request/response models + validators, co-located in a feature folder. Cross-cutting concerns (auth, tenancy, logging, idempotency) live in shared middleware/pipeline, not in each slice.

Why not heavy CQRS/MediatR ceremony: the build is solo + AI-assisted at modest scale. Slices give organization and testability without a mediator indirection layer (which is also now a commercial dependency). Handlers are plain classes invoked directly from Minimal API endpoints.

## 2.2 Dependency rule

```text
Api  ──►  Application  ──►  Domain
 │             │
 └──►  Infrastructure  ──► (EF Core, Identity, providers, external)
```

- `Domain` depends on nothing. Entities, value objects, domain rules (e.g. withdrawal restriction logic, money value object).
- `Application` depends only on `Domain`. Use-case handlers, port interfaces (per-feature repositories such as `IFlockRepository`, `IIdentityProvider`, `IClock`, `IUnitOfWork`), DTOs.
- `Infrastructure` implements `Application` ports. EF Core, migrations, Identity, provider config, file/PDF/Excel, background jobs.
- `Api` composes everything. Minimal API endpoints, middleware, DI wiring, OpenAPI.

No layer below `Api` references ASP.NET types. No layer references Npgsql except `Infrastructure`.

## 2.3 Solution layout

```text
Cluckwork.slnx
src/
  Cluckwork.Domain/
    Common/            (Entity, AggregateRoot, ValueObject, Money, Result)
    Flocks/  Eggs/  Sales/  Inventory/  Health/  Feed/  Accounts/
  Cluckwork.Application/
    Common/            (ports, behaviors, pagination, errors)
    Features/
      DailyEntries/    (RecordDailyEntry/, EditDailyEntry/, ...)
      Sales/           (ConfirmSale/, ...)
      EggLots/  Inventory/  Feed/  Health/  Reports/  Accounts/
  Cluckwork.Infrastructure/
    Persistence/       (AppDbContext, configurations, interceptors, migrations/)
    Identity/          (IdentityProvider, JWT, token service)
    Providers/         (Postgres configuration and database options)
    Jobs/  Files/  Time/
  Cluckwork.Api/
    Endpoints/         (feature endpoint groups)
    Middleware/        (tenant resolution, idempotency, exception → ProblemDetails)
    Program.cs
tests/
  Cluckwork.Domain.Tests/         (pure unit)
  Cluckwork.Application.Tests/     (handler unit, in-memory ports)
  Cluckwork.Api.IntegrationTests/  (Testcontainers Postgres, full stack)
web/
  (see §8)
deploy/
  (see §13)
```

---

# 3. Backend Stack & Conventions

## 3.1 Libraries (all free / no commercial-license trap)

```text
Web:           ASP.NET Core 10 Minimal APIs
ORM:           EF Core 10 (Npgsql provider primary)
Mapping:       Mapperly (source generator)
Validation:    FluentValidation
Auth:          ASP.NET Core Identity + JWT bearer
Logging:       Serilog (structured) → console/file; OTLP exporter optional
Telemetry:     OpenTelemetry (traces + metrics), ASP.NET + EF Core instrumentation
Health:        Microsoft.Extensions.Diagnostics.HealthChecks
Jobs:          BackgroundService + PeriodicTimer + durable job table
               (no scheduler library needed — see §9; Quartz.NET only if
               complex cron or clustered scheduling later emerges)
PDF export:    QuestPDF — FREE under its Community license ONLY for orgs under
               ~$1M USD annual revenue; paid above that. Free-fallback if that
               threshold is ever crossed: PdfSharpCore (MIT), or HTML→PDF via a
               headless browser. (Verify the current revenue threshold at build
               time — vendor terms change.)
Excel export:  ClosedXML (MIT)
Testing:       xUnit, FluentValidation.TestHelper, Testcontainers (Postgres), WebApplicationFactory
API docs:      built-in OpenAPI (Microsoft.AspNetCore.OpenApi)
```

Explicitly avoided: MediatR, AutoMapper, MassTransit, FluentAssertions (all moved to commercial dual-licenses in 2025). Where a mediator is wanted later, a source-generated one or a hand-rolled dispatcher is the substitute.

## 3.2 API conventions

- **Versioning:** URL segment `/api/v1/...`. Additive changes don't bump; breaking changes do.
- **Errors:** RFC 9457 `ProblemDetails` for every non-2xx. Validation failures → 400 with per-field errors, each carrying a stable machine-readable code (FluentValidation `ErrorCode`) so clients can localize (functional §4.5); message text is an English fallback, not a contract. Domain rule violations → 422 with a machine-readable `code`. Other response classes (auth, idempotency, concurrency) carry no localization contract.
- **Pagination:** cursor-based for ledgers/lists (`?cursor=&limit=`); never offset for large tables.
- **Idempotency:** all write endpoints honor an `Idempotency-Key` header (functional §23). Key + account + endpoint hashed → stored result; replays return the original response. This is the backbone of safe offline retry (§6).
- **Concurrency:** optimistic via `version`/row-version token on mutable aggregates (functional §10.9.1 already mandates `egg_lots.version`). Mismatch → 409 with current state.
- **Money:** integer minor units only, carried with `currency_code` + `currency_minor_unit` per row (functional §4.6). A `Money` value object in `Domain` enforces same-currency arithmetic.
- **Time:** UTC at rest for audit timestamps; operational dates in farm timezone (functional §3). `IClock` injected, never `DateTime.Now`.

## 3.3 Transactions & the unit of work

Each command handler runs in one transaction (`IUnitOfWork.SaveChangesAsync`). The sale-confirmation handler implements functional §10.9.1 exactly:

```text
BEGIN
  SELECT candidate egg_lots ... FOR UPDATE     (pessimistic lock)
  re-read quantity_available
  validate allocation still fits
  insert sales_order_item_egg_allocations
  insert egg_inventory_movements
  update egg_lots.quantity_available + version
COMMIT  (on conflict / insufficient stock → rollback, 409)
```

Pessimistic lock here is deliberate: allocation is a correctness-critical, short-lived, contended write. Everywhere else uses optimistic concurrency.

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

A previously-authenticated user keeps a cached, unexpired JWT and can work offline within its window; the refresh token renews on reconnect (§7). **First** login requires connectivity. Access-token lifetime is tuned long enough for a normal field shift; refresh handles the rest.

## 6.6 Phasing note

Recommend Phase 1 ship **online-first** daily entry (queue present but thin: buffer-and-retry), then harden into full local-first cache + conflict UI in Phase 1.5. This de-risks the walking skeleton without changing the architecture — the queue and idempotency are there from day one; the richer local cache and review UI come second.

---

# 7. Authentication & Authorization (KD-5)

## 7.1 Choice

ASP.NET Core Identity (user store in the same Postgres) issuing **JWT access tokens (short-lived) + refresh tokens (rotating)**, all behind an `IIdentityProvider` port in `Application`. Identity provides password hashing, lockout, MFA, email confirmation out of the box.

Why not Keycloak/Entra/Auth0 now: extra infra (Keycloak) or external dependency + per-MAU cost and a cloud tie for barn-side login (Entra/Auth0). For self-host-now at modest scale, Identity is the lowest-friction path.

## 7.2 SaaS-ready escape hatches

```text
- IIdentityProvider abstraction: swapping to an external OIDC IdP (Keycloak realms
  per tenant, or Entra) later means a new implementation, not domain changes.
- If the system must BECOME an OAuth/OIDC server (third-party access, SSO),
  layer OpenIddict on top of Identity — still self-hosted, still free.
```

## 7.3 Authorization model

Maps to the functional permission matrix (§2.2–2.3):

```text
- Roles: Owner, Manager, Worker, ReadOnly (per functional spec), scoped per farm.
- Claims: account_id (tenant), user_id, roles, farm scope.
- Policy-based authorization in the API; handlers receive a scoped principal.
- Tenant claim (account_id) feeds TenantContext (§4.2) — auth and tenancy are linked:
  a token for account A can never resolve a TenantContext for account B.
```

## 7.4 Token handling

```text
- Access token: JWT, short TTL (tuned for a field shift), signed (asymmetric keys).
- Refresh token: rotating, stored hashed server-side, revocable.
- Frontend: access token in memory; refresh token in a secure, httpOnly cookie
  (web) — avoids localStorage token theft. PWA caches the access token for the
  offline window only.
```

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

Functional rules that run on a schedule, not on request:

```text
- Egg-lot withdrawal expiry: clear restricted_until when withdrawal period ends.
- Alert rule evaluation: low stock, production drops, withdrawal nearing, etc.
- Notification dispatch (if/when added).
```

Implementation: a `BackgroundService` driven by a `PeriodicTimer` that sweeps a durable `jobs` table (so work survives restarts and is observable). These are simple periodic sweeps (e.g. hourly/daily), not complex schedules, so **no scheduling library is needed** — plain .NET primitives cover it with zero dependencies. Jobs are tenant-aware (iterate accounts) and idempotent (safe to re-run).

When multiple API instances run (HA or SaaS later), a naive `BackgroundService` fires on every instance, so each sweep would run N times. Handle that with a claim-on-pull pattern — `SELECT … FOR UPDATE SKIP LOCKED` against the `jobs` table so exactly one instance processes each job — rather than reaching for a scheduler.

**Quartz.NET only earns a place** if one of these actually materializes: complex cron expressions, admin-managed/user-editable schedules, or clustered scheduling with misfire recovery. None apply to the Phase 1 workloads above, so it is deliberately *not* a Phase 1 dependency.

---

# 10. Observability

```text
- Logging:   Serilog, structured, with account_id + correlation id on every scope.
- Tracing:   OpenTelemetry (ASP.NET + EF Core + HttpClient instrumentation),
             OTLP export (to a local collector in the homelab).
- Metrics:   request rates/latency, job durations, sync queue depth (if surfaced).
- Health:    /health/live and /health/ready (DB connectivity, migrations applied).
- Audit:     functional audit log is domain data (not telemetry) — written in the
             same transaction as the change it records.
```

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
- Access-token TTL exact value: tune to observed field-shift length.
- Whether Zod schemas are generated from FluentValidation or hand-mirrored.
- Quartz.NET: NOT needed for Phase 1 (BackgroundService + PeriodicTimer +
  FOR UPDATE SKIP LOCKED covers it). Only revisit if complex cron, user-editable
  schedules, or clustered misfire recovery actually emerge.
- Second DB provider: only wire SqlServer/SQLite when an actual need appears —
  keep the seam (§5) clean meanwhile, don't pre-build the implementation.
- Native mobile shell: only if push/hardware needs materialize.
```
