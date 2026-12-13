# Cluckwork

Cluckwork is a poultry egg-farm management system for layer operations. A farm
can record daily production, track egg lots from collection to sale, manage
sales and customers, and monitor hen-day rate, saleable percentage, and stock
on hand.

When the Dashboard flags a house as unreported, you count, grade, and submit
the day. That creates its egg lots and updates the Dashboard totals.

![Recording a day of egg production in Cluckwork: a house flagged as not recorded, its eggs counted and graded, submitted into egg lots, and the Dashboard totals updating](docs/images/egg-loop.gif)

The Dashboard brings the morning brief, collection status, stock by grade,
recent orders (for roles with sales access), and the Lay rate trend onto one
screen.

![Meadowlark Dashboard with a morning brief, collection status for two houses, stock by grade, recent orders, and a 14-day Lay rate chart](docs/images/dashboard.png)

Daily entry separates collection and grading counts for one flock and day. It
shows the sellable target and whether the graded count balances.

![Daily entry for Sim House A with collection and grading counts, a sellable target, and Save draft and Submit day actions](docs/images/daily-entry.png)

- Backend: C# / .NET 10 (ASP.NET Core minimal APIs), PostgreSQL (EF Core)
- Frontend: React 19 and Vite (TypeScript), served by the API in production

The API and the built SPA ship together in a single app container on one
origin, with no CORS. PostgreSQL and Redis run alongside it as separate
services.

## Run it

### Local development with Aspire

Aspire is the preferred full-stack development path. Prerequisites: the .NET 10
SDK, Node 26+, Docker, and Aspire CLI 17.0.

On a fresh clone, generate a local JWT RSA keypair and store both keys in
`src/Cluckwork.Api` user-secrets (see
[local development setup](CONTRIBUTING.md#local-development)). The API refuses
to boot without them. Then run from the repository root:

```bash
aspire run
```

Aspire starts PostgreSQL and Redis, waits until both are healthy, then starts
the API. Vite starts after the API is healthy and its packages finish
installing. Aspire prints the web URL (`http://localhost:5173` by default) and
a per-run login link for the dashboard (`http://localhost:18888`). Default
resource ports are pinned in `src/Cluckwork.AppHost/appsettings.json`; clear a
key for dynamic assignment. A fresh database has no admin user. Create one with
[form 4 of first admin provisioning](docs/runbooks/first-admin-provisioning.md#4-aspire-apphost-stack).
For full setup, observation, persistence, and safe reset, see
[Aspire local development](docs/runbooks/aspire-local-development.md).

### Production-like Docker stack

Requires Docker. This builds the combined API and SPA app container alongside
PostgreSQL and Redis instead of the split development processes:

```bash
cp deploy/.env.example deploy/.env
# edit deploy/.env: set POSTGRES_PASSWORD, a JWT RSA keypair (Jwt__*KeyPem) and the Data Protection certificate pair (DataProtection__*Pem)

docker compose -f deploy/docker-compose.yml up --build
```

The app listens on `http://localhost:8080`. EF migrations include the base
data: the default account, roles, and default egg grades. Migrations create no
admin user:

```bash
docker compose -f deploy/docker-compose.yml run --rm app \
  bootstrap-admin --email admin@example.com
```

That prints a one-time password and the farm code (`on farm <slug>`) to stdout
rather than the application logger or telemetry; protect stdout if a host log
collector captures it. You need both values to sign in, and first sign-in
forces you to replace the password. Production hosts, the IDE workflow, and
recovery steps are in
[first admin provisioning](docs/runbooks/first-admin-provisioning.md).

## Where things are

| Path | What |
|---|---|
| [`src/`](src/) | .NET solution: `Api` depends on `Application` and `Infrastructure`, which depend on `Domain` (no dependencies) |
| [`web/`](web/) | React and Vite SPA ([`web/README.md`](web/README.md)) |
| [`tests/`](tests/) | Domain, application, and API integration tests (Testcontainers) |
| [`deploy/`](deploy/) | Compose stacks, Traefik, `.env.example` ([`deploy/README.md`](deploy/README.md)) |
| [`specs/`](specs/) | Product and technical spec, wireframes, phase plan |
| [`product-model/`](product-model/) | Current behavior, capabilities, rules, and refusals ([`product-model/README.md`](product-model/README.md)) |
| [`tools/`](tools/) | Simulation, k6 load, Playwright E2E, schema-doc generation |
| [`docs/`](docs/) | Runbooks, decision records, generated schema docs ([map](docs/README.md)) |

| Document | For |
|---|---|
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Local development, tests, branches, commit messages |
| [`AGENTS.md`](AGENTS.md) | Rules for coding agents, split into scoped files by path |
| [`SECURITY.md`](SECURITY.md) | Reporting a vulnerability; what CI enforces |
| [`docs/releasing.md`](docs/releasing.md) | Cutting a release; deploying by digest |
| [`docs/architecture.md`](docs/architecture.md) | The request pipeline and the egg-loop state machine, drawn |
| [`docs/runbooks/`](docs/runbooks/) | Operating it: provisioning, break-glass recovery, backup and restore |
| [`specs/product/GLOSSARY.md`](specs/product/GLOSSARY.md) | The domain: flocks, daily entries, egg lots, culls, FIFO allocation |

## Sales and reports

Sales orders move from draft to confirmed, with status and customer filters.
Each row shows the order total. Owners, Managers, and Sales users can also
filter by unpaid orders and see outstanding amounts; Owners and Managers see a
link to each order's audit history.

![Sales page with status and customer filters, an Unpaid only checkbox, and draft and confirmed orders with totals, outstanding balances, and audit history links](docs/images/sales.png)

Reports open on the Production tab, which shows daily production for a selected
date range plus grade and flock totals. Owners and Managers can switch to the
Money tab for revenue, expenses, and basic profit; Workers and Sales users see
Production only.

![Reports Production tab for a seven-day submitted period with summary metrics showing changes vs the previous 7 days, daily production and by-flock tables, and Large and Medium grade totals](docs/images/reports-production.png)

![Reports Money tab for a 31-day period with revenue, eggs sold, expenses and basic profit, each with its change vs the previous 31 days, and feed cost per dozen](docs/images/reports-money.png)

The Dashboard and Sales screenshots use the demo-seeded `readme-farm`. Daily
entry and Reports use the simulation fixture. Those five PNGs come from the
built SPA via [`tools/simulation/ui/specs-screenshots/`](tools/simulation/ui/specs-screenshots/)
and are refreshed by running `npm run screenshots` in `tools/simulation/ui`
against a freshly reset simulation fixture, before running the smoke suite
(see [`tools/simulation/ui/README.md`](tools/simulation/ui/README.md)). The
animated egg-loop GIF is stored in [`docs/images/egg-loop.gif`](docs/images/egg-loop.gif).

## Architecture

Cluckwork is multi-tenant from the root, so one deployment can host multiple
farms. Today, each farm is one account holding its timezone, locale, currency,
users, and flocks:

```mermaid
flowchart TD
    A["Account (farm: timezone, locale, currency)"] --> U["Users"]
    A --> K["Flocks (farm id, house id)"]
```

Farms and houses do not have their own tables yet; a flock carries a `FarmId`
and a `HouseId`. The [spec hierarchy](specs/product/specs.md#31-tenantaccount-hierarchy)
plans separate farms and houses tables plus flock classification fields
(`species`, `production_purpose`, `production_model`), none of which are built
yet.

Dependencies point inward: `Api` depends on `Application` and `Infrastructure`,
and both depend on `Domain`. `Domain` depends on nothing. Tenant isolation is
enforced in the data layer by default through EF global query filters and an
insert-time tenant stamp, with explicit `AccountId` predicates on raw-SQL
queries that disable filters.

The built database schema (every column, constraint, and index) is generated
into [`docs/schema/`](docs/schema/) on every migration.

## Specs and roadmap

[`specs/product/specs.md`](specs/product/specs.md) is the canonical product and
technical specification. It covers the data model, business rules, transaction
boundaries, KPI formulas, and the phase plan for later modules (pullets,
broilers, meat products, breeders, and hatcheries). For domain terms, see the
[glossary](specs/product/GLOSSARY.md). For shipped behavior, see
[`product-model/`](product-model/README.md).

Current work is tracked in GitHub issues (epics and slices), and shipped
releases are in [`CHANGELOG.md`](CHANGELOG.md).

## Contributing

Read [`CONTRIBUTING.md`](CONTRIBUTING.md) for human contributor setup and
[`AGENTS.md`](AGENTS.md) for coding agent rules.

## License

[MIT](LICENSE). Commercial use is allowed; keep the copyright and permission
notices in copies or substantial portions you distribute.

If Cluckwork helps your farm or your product, a link back to this repository is
appreciated. The license does not require it.
