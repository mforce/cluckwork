# Reach a contracted module only through its contract (#849)

> **Rule** — the one-paragraph version lives in [`src/AGENTS.md`](../../src/AGENTS.md);
> this file records the shape later contract slices copy and the limits of its guards.

**Status:** accepted
**Date:** 2026-10-01
**Mechanism note (2026-10-04, #859):** the ledger rows now live in the `RealModuleLedger.*.cs` files in `tests/Cluckwork.Application.Tests/Architecture`, not in a JSON file. The rule and its checks are unchanged.

## What happened

No incident. This is epic #514, Track C slice 7, the Finance pilot and the first
module behind a contract. The owner accepted the audit's narrowed criterion: the
contract stays inside the `Cluckwork.Application` assembly, and `ExpenseEndpoints`
keeps its Farm currency read, Flock name read and `IAuditEventRepository`.

Before this change, `ExpenseEndpoints` and `SimulationDataSeeder` reached Finance
through 12 parameter crossings of 8 types outside any contract: four handlers, two
repositories and the two aggregates. Neither existing guard could tell that state
from a contracted one. The adapter ratchet (#846) records owners, not types, so
every endpoint row still reaches Finance after the move and the matrix's Finance
adapter count stays at 9. The seam-surface guard (#847) allows concrete aggregates
on purpose and leaves "aggregate or snapshot" to a contract decision. This record is
that decision.

## The rule

A module contract is one `I<Module>Module` interface in the module's own
Application namespace. A public `<Module>Module` class implements it by delegating
to the module's existing handlers and repositories, and
`CluckworkFeatureServiceCollectionExtensions` registers it beside them. Contract types carry ids, values and versions: the existing commands,
`Result`/`Result<T>`, and `*Details` records. They never carry an entity or an
aggregate, at any depth. List every contract type under
the module's `Contract` in `RealModuleLedger.Owners`. An adapter reaches a
contracted module only through those types. It still validates through
`IValidator<TCommand>`, because the commands are contract types. If an endpoint
injects a repository again, every owner-level guard stays green while the
endpoint couples to the module's internals once more.

## Why not the obvious alternative

**A contracts project per module (design §5).** The owner chose option 1: no new
assembly. Inside one assembly, `internal` hides nothing from a peer, so the ledger
list does the hiding instead.

**Make the handlers and repository interfaces internal.** Infrastructure
implements the repository interfaces, and `CurrencyLockRaceTests` resolves
`CreateExpenseHandler` from DI. Both must stay public.

**Declare a contract namespace instead of a type list.** The commands already live
in per-feature namespaces. Moving them into a contract namespace is a namespace
move of existing types, which this slice excludes.

**Validate inside the module.** Endpoints build `ValidationProblem` responses from a
FluentValidation result, and `ExceptionHandlerReExecutionTests` swaps validators in
DI. Moving validation behind the contract changes both.

## What this does NOT cover

- This check covers adapters: the endpoint, CLI and job namespaces, the two seeder
  types and tier namespaces. Peer modules are checked separately since #1023
  ([`1023-peer-contract-guard.md`](1023-peer-contract-guard.md)), by the same walk
  over each module's own namespaces. Finance's one incoming edge,
  `Insights -> Finance` from #856, is an accepted read: `ReportQueries` and
  `ExportQueries` query Finance tables directly, and #850 admits only the types the
  edge names.
- The adapter walk reads parameter types and service resolutions, not method
  bodies. `nameof(Expense)` or an object creation inside a body is invisible, which
  is why `IFinanceModule.ExpenseAuditEntityType` exists for the provenance reads.
  Parameter types are read through aliases, tuple aliases included, and an aliased
  `ActivatorUtilities` receiver still counts as a service resolution.
- The contract walk finds a repository through its signatures. A repository that
  exposes an entity, as every `IRepository<T, TId>` does, fails. An interface that
  exposes only DTOs and values passes, because nothing structural marks it as a repository.
- `SimulationDataSeeder` now calls `IFinanceModule`, but its existence and count
  reads still query `db.Expenses` and `db.ExpenseCategories`. #846 does not count
  persistence types as seeder reach. Those reads, and `CurrencyBoundRowProbe`'s, are
  `compatibilityExceptions` rows guarded by #850. `ReportQueries` and `ExportQueries`
  moved to Insights in #856 and read Finance through a declared edge.
- Finance's own handlers still inject Farm's `IAccountRepository`. The Farm slice
  kept it as the stable account seam peer modules call directly
  ([`851-farm-contract.md`](851-farm-contract.md)). They read flocks through Flock
  Management's `IFlockLookup` port since #852
  ([`852-flock-contract.md`](852-flock-contract.md)).

## How it is enforced

- `AdapterReachRealTreeTests.RealSourceTree_EveryAdapterReachIsDeclared` fails on a
  contract bypass that `AdapterReachScanner` reports. It also fails when a contract
  type is not declared under `src/` or sits outside its owner's namespaces. The
  fixture tests are `AdapterReachTests.Contract*`. Run against `origin/main` at
  05d7e7a7, the check reports all 12 crossings above.
- `ModuleContractRealAssemblyTests` loads every contract type by reflection and
  walks it with `SeamSurfaceScanner.ScanContracts`, which adds the
  entity-or-aggregate rule to #847's persistence rules. It follows public
  properties and fields, static and inherited ones included, at any depth. For any
  interface a contract type exposes, it also walks the interface's method signatures,
  generic constraints included, and the interfaces it inherits. Since #852 it also walks every public type
  deriving from a walked class, in Application, Domain, Infrastructure and the
  contract types' own assemblies, so a closed result hierarchy and a subclass of
  `Result` are covered. The walk checks declared and statically discoverable types
  only: a generic constructed at runtime, such as `Result<Expense>` returned through
  a non-generic `Result` signature, is invisible to it and relies on review. The field walk applies to #847's scan too. Adding
  `Task<Expense?> LeakAsync(Guid id)` to `IFinanceModule` turns it red. The fixture
  tests are `SeamSurfaceTests.Contract_*`.
- `FinanceModuleTests` pins the read paths' field-by-field copy against literals.
  Swapping `FarmId` and `ExpenseCategoryId` in the copy turns it red.

## Amendment, 2026-10-06: the Contracts folder is the contract (#1087)

`[ModuleContract("<Owner>")]` is deleted. A module's contract is every top-level type in its `Modules/<Owner>/Contracts/` folder, in Application and, for enums entities use, in Domain; nested types stay outside it. `RealModuleLedger` reads the contract from the namespace, and `NamespaceFolderAgreementTests` keeps every file's namespace equal to its folder, so a file moved out of `Contracts/` cannot keep its contract namespace. `IReportQueries` and `IExportQueries` stay outside `Contracts/`, so adapters and peers still reach Insights only through `IInsightsModule`. The guards this record describes are unchanged. #1116 later widened the folder's contents: Domain `Contracts/` folders also hold value types and shared rules, and a type nested in a contract type through public types only is contract too. See the CW1004 amendment in [859](859-typed-rule-registries.md).

## Amendment, 2026-11-29: a frozen contract grows beside itself, not in place

`TypeShapeRatchetTests` freezes every interface over 10 members and every class whose constructor takes more than 8 parameters, at its exact count. That freezes five `I<Module>Module` contracts (Access, Commerce, EggOperations, Farm, GeneralInventory) and their five facades. The maintainer chose to keep them frozen and change the rule to match ("Strict"): a frozen contract or facade only shrinks, a new module capability goes on a new small contract interface in the module's `Contracts/` folder, as `IAccessOperations` already sits beside `IAccessModule`, and new endpoints go in a new endpoints class. Since #1087 every guard reads the contract from the folder's namespace, so a new contract that names only its own module's types needs its folder and a DI registration; one that names another module's type also needs the ledger symbol that CW1001 names and a regenerated coupling matrix. A new endpoints class needs one `RealModuleLedger.Adapters` row for each of its methods that reaches a module, helpers included, and a regenerated matrix, and a new Insights read contract joins `InsightsReadOnlyTests.ReadPorts`. The text above, which names one `I<Module>Module` per module, stays as written; this amendment narrows how it grows.

## Amendment · split adapter contracts (#1489)

A module can publish several adapter interfaces in its Application Contracts folder. Access groups operations by actor and workflow. Commerce groups them by catalog, customers, sales and payments. Each adapter takes the interfaces it calls. The namespace and surface guards apply to every interface in the folder.

## Amendment, 2026-12-04: split Egg Operations adapter contracts

Egg Operations adapters now inject the daily-entry, egg-grade and stock contracts they call. Each has its own scoped implementation. Other modules continue to use the existing peer ports.
