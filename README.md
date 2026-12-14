# Cluckwork

Cluckwork is a poultry egg-farm management system for layer operations. Record
daily egg production, track egg lots from collection to sale, manage customers
and sales orders, and monitor hen-day rate, saleable percentage, and stock on
hand.

Jump to [Quick start](#quick-start) or
[Architecture and technical docs](#architecture-and-technical-docs).

## Inside the app

When the Dashboard flags a house as unreported, you count, grade, and submit
the day. That creates its egg lots and updates the Dashboard totals.

![Recording a day of egg production in Cluckwork: a house flagged as not recorded, its eggs counted and graded, submitted into egg lots, and the Dashboard totals updating](docs/images/egg-loop.gif)

The Dashboard brings the morning brief, collection status, stock by grade,
recent orders, and the Lay rate trend onto one screen (some panels depend on
your role).

![Meadowlark Dashboard with a morning brief, collection status for two houses, stock by grade, recent orders, and a 14-day Lay rate chart](docs/images/dashboard.png)

Daily entry separates collection and grading counts for one flock and day. It
shows the sellable target and whether the graded count balances.

![Daily entry for Sim House A with collection and grading counts, a sellable target, and Save draft and Submit day actions](docs/images/daily-entry.png)

Sales orders move from draft to confirmed, with status and customer filters and
order totals. Role permissions control unpaid filtering, outstanding balances,
and audit history links.

![Sales page with status and customer filters, an Unpaid only checkbox, and draft and confirmed orders with totals, outstanding balances, and audit history links](docs/images/sales.png)

Reports open on the Production tab with daily production and separate totals by
grade and by flock for the selected period. Owners and Managers can switch to
the Money tab for revenue, expenses, and basic profit.

![Reports Production tab for a seven-day submitted period with summary metrics showing changes vs the previous 7 days, daily production and by-flock tables, and Large and Medium grade totals](docs/images/reports-production.png)

![Reports Money tab for a 31-day period with revenue, eggs sold, expenses and basic profit, each with its change vs the previous 31 days, and feed cost per dozen](docs/images/reports-money.png)

## Quick start

- Backend: C# / .NET 10 (ASP.NET Core minimal APIs), PostgreSQL (EF Core), Redis
- Frontend: React 19 and Vite (TypeScript), served by the API in a single app container on one origin

### Local development with Aspire

Aspire is the preferred full-stack development path. Prerequisites: the .NET 10
SDK, Node 26+, Docker, and Aspire CLI 17.0.

1. On a fresh clone, generate a local JWT RSA keypair into `src/Cluckwork.Api`
   user-secrets ([local development setup](CONTRIBUTING.md#local-development)).
   The API refuses to boot without it.
2. Start the stack from the repository root:

   ```bash
   aspire run
   ```

   Aspire starts PostgreSQL, Redis, the API, and Vite, serves the web app at
   `http://localhost:5173` by default, and prints a per-run login link for the
   dashboard (`http://localhost:18888`).
3. On a fresh database, create the first admin user with
   [form 4 of first admin provisioning](docs/runbooks/first-admin-provisioning.md#4-aspire-apphost-stack).

See [Aspire local development](docs/runbooks/aspire-local-development.md) for
startup order, port overrides, persistence, and safe reset.

### Production-like Docker stack

Requires Docker. This runs the combined API and SPA app container alongside
PostgreSQL and Redis instead of split development processes.

1. Create `deploy/.env` and fill in the required secrets:

   ```bash
   cp deploy/.env.example deploy/.env
   # edit deploy/.env: set POSTGRES_PASSWORD, Jwt__*KeyPem, and DataProtection__*Pem
   ```

2. Build and start the stack (the app listens on `http://localhost:8080`):

   ```bash
   docker compose -f deploy/docker-compose.yml up --build
   ```

3. In another terminal while the stack is running, create the first admin user
   (EF migrations include base data, not an admin account):

   ```bash
   docker compose -f deploy/docker-compose.yml run --rm app \
     bootstrap-admin --email admin@example.com
   ```

   Copy the one-time password and farm code (`on farm <slug>`) from stdout to
   sign in; first sign-in requires choosing a new password.

See [first admin provisioning](docs/runbooks/first-admin-provisioning.md) for
production hosts, stdout handling, and recovery steps.

## Architecture and technical docs

Cluckwork is multi-tenant from the root and uses a layered .NET backend (`Api`,
`Application`, `Infrastructure`, `Domain`) with tenant isolation enforced in
the data layer. See [app architecture](docs/architecture.md) for deployment
topology, code layers, feature modules, tenancy, the request pipeline, and
state machines.

### Technical documentation

| Document | Covers |
|---|---|
| [`docs/architecture.md`](docs/architecture.md) | Deployment, code layers, modules, tenancy, request pipeline, and egg loop |
| [`product-model/README.md`](product-model/README.md) | Shipped behavior, capabilities, business rules, and role permissions |
| [`docs/schema/`](docs/schema/) | Generated PostgreSQL schema (tables, columns, constraints, indexes) |
| [`specs/product/specs.md`](specs/product/specs.md) | Canonical product and technical spec, KPI formulas, and planned modules |
| [`specs/product/GLOSSARY.md`](specs/product/GLOSSARY.md) | Domain terms: flocks, daily entries, egg lots, culls, FIFO allocation |
| [`docs/runbooks/`](docs/runbooks/) | Operations: Aspire setup, provisioning, break-glass recovery, backup and restore |
| [`docs/releasing.md`](docs/releasing.md) | Cutting a release and deploying by digest |
| [`SECURITY.md`](SECURITY.md) | Reporting a vulnerability and CI security checks |
| [`CHANGELOG.md`](CHANGELOG.md) | Shipped releases (ongoing work is tracked in GitHub issues) |

### Repository layout

| Path | Contents |
|---|---|
| [`src/`](src/) | .NET backend (`Api`, `Application`, `Infrastructure`, `Domain`, `AppHost`, `Analyzers`) |
| [`web/`](web/) | React and Vite SPA ([`web/README.md`](web/README.md)) |
| [`tests/`](tests/) | Domain, application, AppHost, and API integration tests (Testcontainers) |
| [`deploy/`](deploy/) | Compose stacks, Traefik, `.env.example` ([`deploy/README.md`](deploy/README.md)) |
| [`product-model/`](product-model/) | Current behavior, capabilities, rules, and refusals |
| [`specs/`](specs/) | Product and technical specifications, wireframes, phase plan |
| [`tools/`](tools/) | Simulation, k6 load, Playwright E2E and README screenshots, schema-doc generation |
| [`docs/`](docs/) | Architecture, runbooks, decision records, generated schema docs ([map](docs/README.md)) |

## Contributing

Read [`CONTRIBUTING.md`](CONTRIBUTING.md) for human contributor setup and
[`AGENTS.md`](AGENTS.md) for coding agent rules.

## License

[MIT](LICENSE). Commercial use is allowed; keep the copyright and permission
notices in copies or substantial portions you distribute.

If Cluckwork helps your farm or your product, a link back to this repository is
appreciated. The license does not require it.
