# App architecture and components

Start with the deployment, then the code layers, then the feature modules.
For implementation detail, jump to the [request pipeline](#the-request-pipeline),
[egg loop](#the-egg-loop), [tenancy and data model](#tenancy-and-data-model), or
[module coupling matrix](../tests/Cluckwork.Application.Tests/Architecture/Data/coupling-matrix.md).
Rules live in [`src/AGENTS.md`](../src/AGENTS.md); their reasoning lives in [`decisions/`](decisions/).

## Deployment

The reference production stack has one serving API container. It serves both
SPA assets and API requests. The React SPA runs in the browser.

```mermaid
flowchart LR
    browser["Browser<br/>React SPA"] -->|HTTPS| proxy["Traefik<br/>TLS routing"]
    apps["AI apps<br/>MCP clients"] -->|HTTPS| proxy
    proxy -->|HTTP| api[".NET API<br/>SPA assets + /api/v1<br/>/mcp + OAuth"]
    api --> db[("Postgres<br/>persistent data")]
    api --> redis[("Redis<br/>shared state")]
```

| Component | Responsibility |
|---|---|
| Browser | Runs the React UI and sends API requests |
| AI apps | Get a token from the OAuth endpoints, then call farm tools at `/mcp` |
| Traefik | Routes HTTPS traffic in Compose's `prod` profile |
| .NET API | Serves the SPA, endpoints, `/mcp` and the OAuth authorization server; runs background jobs and sweeps |
| Postgres | Stores farm data, Identity, audit records and jobs; coordinates the job leader lease |
| Redis | Shares claims, rate-limit counters and report leases |

Before the API starts, a separate `migrate` container applies the schema and
exits. Local Compose access bypasses Traefik at `http://localhost:8080`.
For Vite and Aspire, see the [development runbook](runbooks/aspire-local-development.md).
The [single-instance rule](../src/AGENTS.md#deploy-invariant-exactly-one-serving-api-instance-271) covers Redis fallback behavior.

Sources: [`Compose`](../deploy/docker-compose.yml),
[`Dockerfile`](../src/Cluckwork.Api/Dockerfile),
[`Program.cs`](../src/Cluckwork.Api/Program.cs),
[`DurableJobWorker`](../src/Cluckwork.Infrastructure/Jobs/DurableJobWorker.cs).

## Code layers

Solid arrows are runtime project references; Domain has none. Each project
keeps one folder per module, `Modules/<Module>/`, beside the shared Platform
code. The dashed links are build and development references only.

```mermaid
flowchart LR
    subgraph runtime["Runtime projects"]
        api["Api"] --> application["Application"]
        api --> infrastructure["Infrastructure"]
        api --> domain["Domain"]
        infrastructure --> application
        infrastructure --> domain
        application --> domain
    end
    apphost["AppHost<br/>local dev stack"] -. dev host .-> api
    runtime -. "analyzer (all four)" .-> analyzers["Analyzers<br/>module-edge analyzer"]
```

| Project | Responsibility |
|---|---|
| Api | `Modules/<Module>/` endpoints, Platform-owned adapters that use only the module's contract; middleware, CLI and registration |
| Application | `Modules/<Module>/` handlers, validators and repository interfaces; each module's public types in `Contracts/` |
| Infrastructure | `Modules/<Module>/` repositories, EF configurations and Identity; persistence core, jobs and seeding |
| Domain | `Modules/<Module>/` aggregates and value objects; each module's public enums, value types and shared rules (such as `Roles`, `FarmCode` and `DiscountCeiling`) in `Contracts/`; results and auditing |
| Analyzers | Fails the build on an undeclared module edge (CW1001) or on code that names another module's type outside its contract (CW1004); ships no runtime assembly |
| AppHost | Starts the local Aspire stack; never a deploy path |

Sources: [`Api`](../src/Cluckwork.Api/Cluckwork.Api.csproj),
[`Application`](../src/Cluckwork.Application/Cluckwork.Application.csproj),
[`Infrastructure`](../src/Cluckwork.Infrastructure/Cluckwork.Infrastructure.csproj),
[`Domain`](../src/Cluckwork.Domain/Cluckwork.Domain.csproj),
[`AppHost`](../src/Cluckwork.AppHost/Cluckwork.AppHost.csproj).

## Feature modules

This is a grouped inventory of responsibilities, not a dependency graph. Each
module owns a `Modules/<Module>/` folder in every project it spans. Endpoints
and other modules reach it through its `Contracts/`. Other modules may also use
Farm's seam, a short list of extra Farm types. Platform is the shared hub any
module may use.

```mermaid
flowchart LR
    subgraph administration["Farm administration"]
        direction TB
        Access["Access<br/>users, Identity, connected apps and OAuth"]
        Farm["Farm<br/>account settings and media"]
        Access ~~~ Farm
    end
    subgraph operations["Farm operations"]
        direction TB
        FlockManagement["FlockManagement<br/>flocks and bird movements"]
        EggOperations["EggOperations<br/>daily entries, grades and lots"]
        GeneralInventory["GeneralInventory<br/>inventory, feed and water"]
        FlockManagement ~~~ EggOperations ~~~ GeneralInventory
    end
    subgraph business["Sales and expenses"]
        direction TB
        Commerce["Commerce<br/>catalog, customers and sales"]
        Finance["Finance<br/>expenses and categories"]
        Commerce ~~~ Finance
    end
    subgraph reporting["Reporting"]
        direction TB
        Insights["Insights<br/>audit, reports and exports"]
    end
    Platform["Platform<br/>shared hosting, persistence and common code"]
    administration ~~~ operations ~~~ business ~~~ reporting
    reporting ~~~ Platform
```

The group headings organize the diagram; the module names come from the
[module rules](../src/Cluckwork.Domain/Common/Architecture/Modules/), and
`CouplingMatrixRealTreeTests` fails when this diagram names a different set of
owners. For read/write dependencies, foreign keys and adapter reach, use the
generated [coupling matrix](../tests/Cluckwork.Application.Tests/Architecture/Data/coupling-matrix.md).

## The request pipeline

[One-shot commands](../src/Cluckwork.Api/Hosting/ProcessRole.cs) exit without serving HTTP.
For serving processes, [Program.cs](../src/Cluckwork.Api/Program.cs) registers the
pipeline. [CredentialEpochMiddlewareOrderTests](../tests/Cluckwork.Api.IntegrationTests/CredentialEpochMiddlewareOrderTests.cs)
pins the sequence from authentication through idempotency and checks that the
exception handler wraps flock-scope resolution.

```mermaid
flowchart LR
    EDGE["Request setup and early limits"] --> AUTHN["Authentication"]
    AUTHN --> SCOPE["Principal, tenant and flock scope"]
    SCOPE --> GATES["Credential gates"]
    GATES --> AUTHZ["Authorization"]
    AUTHZ --> REPLAY["Idempotency"]
    REPLAY --> ENDPOINT["Endpoint"]
```

- **Shell and logging.** Serve the SPA shell before static files so the document
  and its CSP header share a nonce. Handle binding failures directly inside
  request logging so malformed input records a 400 completion.
- **MCP ingress.** Validate Origin for the entire `/mcp` path, including unmapped
  methods, before rate limiting and authentication. Apply per-address limits
  after resolving the forwarded client address and before per-token limits and
  token lookup. The per-token key comes from unverified bearer text.
  [MCP design](decisions/806-mcp-endpoint.md)
- **Body caps.** Run the auth and upload caps after request logging and rate
  limiting so oversized requests are logged and use any applicable permit.
  Run the caps before authentication and idempotency buffering.
- **Request scope.** Clear the ambient principal before resolving the tenant on
  routes such as sign-in. Resolve live flock assignments before endpoint queries.
  Skip the assignment read during `/error` re-execution so a database failure
  can still return a problem response.
- **Credential gates.** Check the current credential epoch before authorization
  or replay. Keep the database read uncached so revocation takes effect on the
  next checked request. Logout and error re-execution skip the check. Return the
  OAuth authentication permit after the epoch check so tool work holds no permit.
  [Credential epoch design](decisions/364-credential-epoch-revocation.md)
- **Password change and Owner enrolment.** Run the forced password-change gate
  before authorization to cover every policy tier and before replay so blocked
  writes leave their idempotency keys unused. Run `OwnerTwoFactorGateMiddleware`
  next so an Owner with both requirements can change the password first, then
  enrol. When `TwoFactor:RequireForOwners` is enabled,
  unenrolled Owners past the deadline can still reach the enrolment flow.
  [Owner gate tests](../tests/Cluckwork.Api.IntegrationTests/OwnerTwoFactorGateTests.cs)
- **Authorization before replay.** Idempotency can return a stored response
  without running the endpoint, so policy checks must already have passed.

## The egg loop

`DailyEntry` produces stock and `SalesOrder` consumes it. `EggLot` is its own
aggregate. Changes to lot concurrency or the movement ledger must account for
all four write paths.

| Writer | Effect |
|---|---|
| `SubmitDailyEntryHandler` | Opens lots and records their production movements |
| `AdjustDailyEntryHandler` and `VoidDailyEntryHandler` | Reconcile production while preserving quantities already sold, allocated or written off |
| `ConfirmSaleHandler` and `VoidSaleHandler` | Draw or restore stock through [`IEggStock`](../src/Cluckwork.Application/Modules/EggOperations/Contracts/IEggStock.cs) |
| `RecordEggLotMovementHandler` | Changes availability for a discard, internal use or reconciliation through `/stock` |

### Daily entry

```mermaid
stateDiagram-v2
    [*] --> Draft: Create
    Draft --> Draft: RecordProduction
    Draft --> Submitted: Submit
    Submitted --> Locked: Farm-local lock sweep
    Submitted --> ManagerAdjusted: ManagerAdjust
    Locked --> ManagerAdjusted: ManagerAdjust
    ManagerAdjusted --> ManagerAdjusted: ManagerAdjust
    Submitted --> Voided: Void
    Locked --> Voided: Void
    ManagerAdjusted --> Voided: Void
    Voided --> [*]
```

Drafts can have incomplete grading. Submit and manager adjustments reconcile
manual grade quantities exactly to total eggs minus cracked, dirty and discarded.
Only submitted, locked or adjusted entries can be voided. Adjust and void both
require a reason. The [lock sweep](../src/Cluckwork.Infrastructure/Jobs/DailyEntryLockSweep.cs)
locks submitted entries strictly older than `LockAfterDays` in the farm's time
zone. [Daily entry tests](../tests/Cluckwork.Domain.Tests/Eggs/DailyEntryTests.cs)
cover the transitions and grade rules.

Submit commits the entry, its lots and production movements, any mortality
movement, and the audit event together. It snapshots the saleable condition
grades at submit time. Later corrections use those snapshots so a settings
change cannot reclassify past stock.
[Submit tests](../tests/Cluckwork.Api.IntegrationTests/SubmitDailyEntryTests.cs) ·
[Adjustment and void tests](../tests/Cluckwork.Api.IntegrationTests/DailyEntryAdjustTests.cs)

### Sale

```mermaid
stateDiagram-v2
    [*] --> Draft: Create
    Draft --> Draft: Edit items
    Draft --> Cancelled: Cancel
    Draft --> Confirmed: Confirm and allocate
    Confirmed --> Voided: Void and restore
    Cancelled --> [*]
    Voided --> [*]
```

Confirmation needs a complete allocation plan before drawing stock. The order,
draws and allocation rows commit together. Confirmation and void lock lots
`FOR UPDATE` in `(ProductionDate, Id)` order to avoid deadlocks from opposite lot
lock order. Confirmation draws the oldest eligible lots first. Void restores the exact source lots and
marks allocation rows released for provenance. `IEggStock` uses the caller's
transaction and leaves saving to the caller.
[Atomicity tests](../tests/Cluckwork.Api.IntegrationTests/ConfirmSaleAtomicityTests.cs) ·
[Sale void tests](../tests/Cluckwork.Api.IntegrationTests/VoidSaleTests.cs)

`Shipped` and `Invoiced` are reserved enum values. The FIFO query and
`EggLot.Allocate` enforce `RestrictedUntil`, which current production handlers
leave unset.

## Tenancy and data model

Cluckwork is multi-tenant from the root, so one deployment can host multiple
farms. Today, each farm is one account holding its timezone, locale, currency,
users, and flocks:

```mermaid
flowchart TD
    A["Account (farm: timezone, locale, currency)"] --> U["Users"]
    A --> K["Flocks (farm id, house id)"]
```

Farms and houses do not have their own tables yet; a flock carries a `FarmId`
and a `HouseId`. The [spec hierarchy](../specs/product/specs.md#31-tenantaccount-hierarchy)
plans separate farms and houses tables plus flock classification fields
(`species`, `production_purpose`, `production_model`), none of which are built
yet.

Tenant isolation is enforced in the data layer by default through EF global
query filters and `TenantStampInterceptor`, with explicit `AccountId`
predicates on raw-SQL queries that disable filters (see
[multi-farm tenancy](decisions/530-multi-farm-tenancy.md)).

The built database schema (every column, constraint, and index) is generated
into [`docs/schema/`](schema/) on every migration.
