# Follow every .NET major once core providers ship GA targets (#1435, #1583)

> **Rule.** The one-paragraph version lives in [`AGENTS.md`](../../AGENTS.md).
> This file holds the rationale, the alternatives considered, and the boundaries.

**Status:** accepted
**Date:** 2026-12-29
**No incident.** Accepted-risk and policy record with no shipped defect.

## What happened

Nothing broke. Two dependency choices required a standing policy rather than a one-off upgrade:

1. [#1435](https://github.com/mforce/cluckwork/issues/1435) evaluated whether Cluckwork should stay on `.NET 10` LTS until `.NET 12` or follow `.NET 11` STS. Microsoft extended Standard Term Support from 18 months to 24 months, giving `.NET 11` and `.NET 10` the same end-of-support date of `2028-11-14`. Staying on `.NET 10` bought no extra support runway, while `.NET 11` and EF Core 11 delivered runtime and query improvements and cleared pending package holds such as [#1641](https://github.com/mforce/cluckwork/issues/1641).
2. Before the move, Dependabot opened individual `11.0.0` major pull requests against `net10.0`: [#1430](https://github.com/mforce/cluckwork/pull/1430) for `dotnet-ef` `11.0.0` and [#1431](https://github.com/mforce/cluckwork/pull/1431) for `Microsoft.Extensions.Logging.Abstractions` `11.0.0`. At the same time, [#1583](https://github.com/mforce/cluckwork/issues/1583) found that `OpenTelemetry.Api` `1.21.0` already pulled `System.Diagnostics.DiagnosticSource` `11.0.0` transitively into the `net10.0` lock files with green CI and no runtime defect.

## The rule

Follow every `.NET` major release, both STS and LTS, in one coordinated backend pull request once `Npgsql.EntityFrameworkCore.PostgreSQL`, `OpenIddict.*`, and `Aspire.Hosting.*` ship stable GA targets for the new framework. Pin the minimum SDK feature band in root `global.json` with `rollForward: "latestFeature"`, pin exact container base-image digests in `src/Cluckwork.Api/Dockerfile`, and move `Directory.Build.props`, `Directory.Packages.props`, `.config/dotnet-tools.json`, CI `dotnet-version` inputs, and all ten `packages.lock.json` files together. While waiting on the next `.NET` major, keep `version-update:semver-major` Dependabot holds on direct `.NET` release-train package families so mixed-major runtime assemblies do not land one package at a time, and allow transitive next-major `System.*` and `Microsoft.Extensions.*` packages when upstream supports the current target framework, vulnerability gates pass, and CI stays green.

## Why not the obvious alternative

**Move only between LTS releases.** Under the former 18-month STS policy, an STS release expired six months before the prior LTS release, forcing an extra upgrade on a tighter schedule. With 24-month STS support, `.NET 11` and `.NET 10` reach end of support on the same day, `2028-11-14`. Skipping `.NET 11` accumulates two years of runtime, EF Core, C#, and base-image changes into one jump without extending the support deadline.

**Merge next-major `.NET` Dependabot pull requests onto the current target framework as they arrive.** Several `Microsoft.Extensions.*` packages target downlevel frameworks, so a standalone `11.0.0` bump compiles on `net10.0`, as [#1431](https://github.com/mforce/cluckwork/pull/1431) did. Merging it ships app-local next-major framework assemblies over the current shared runtime for no functional benefit, while sibling packages such as EF Core cannot move until `TargetFramework` moves. Moving direct `.NET` packages with `TargetFramework` avoids piecemeal mixed-major direct dependencies.

**Pin or hold transitive `System.*` and `Microsoft.Extensions.*` majors on the current target framework.** Multi-targeted libraries such as `OpenTelemetry.Api` reference the newest `System.Diagnostics.DiagnosticSource` release across downlevel frameworks ([#1583](https://github.com/mforce/cluckwork/issues/1583)). Microsoft builds those out-of-band packages to run on supported downlevel runtimes. Forcing a transitive downgrade through Central Package Management triggers `NU1605` downgrade failures or blocks upstream bug and security updates.

## What this does NOT cover

- **Roslyn analyzer compiler ceiling ([#859](859-typed-rule-registries.md)).** `Cluckwork.Analyzers` targets `netstandard2.0` and runs inside the C# compiler. A compiler refuses an analyzer built against a newer `Microsoft.CodeAnalysis.CSharp` version than itself with `CS9057`, and `Microsoft.EntityFrameworkCore.Design` pins `Microsoft.CodeAnalysis.Workspaces.Common` to its own Roslyn version with `NU1608`. Both Roslyn packages keep separate Dependabot holds bounded by the compiler in `global.json`'s minimum SDK and by `Microsoft.EntityFrameworkCore.Design`.
- **Deployment host CPU baselines.** `.NET 11` raises the Linux x86-64 hardware baseline to `x86-64-v2`, including `SSE4.2` and `POPCNT`. Container builds and CI smoke tests run on CI runners and cannot verify deployment hosts. Operators must verify host CPU flags in the deployment environment before deploying the first image on a new `.NET` major.
- **Database major upgrades.** PostgreSQL and Redis image pins follow their own compatibility checks and do not move automatically with a `.NET` major.

## How it is enforced

- `global.json` sets the minimum `.NET` SDK version locally, in CI, and in `src/Cluckwork.Api/Dockerfile` (`RUN test -s global.json && dotnet restore src/Cluckwork.Api/Cluckwork.Api.csproj --locked-mode`).
- `.githooks/pre-commit` runs Domain and Application unit tests when `global.json`, `Directory.Build.props`, `Directory.Packages.props`, `.csproj`, `.cs`, or `.slnx` files are staged, tested in `tools/agent-guard/git_hooks_test.py`.
- `.github/workflows/ci.yml` restores every job with `--locked-mode`, runs the blocking transitive NuGet advisory gate (`vuln-gate.mjs --ecosystem nuget --level high`), checks lock-file drift in the Docker build stage, and boot-smokes both `amd64` and `arm64` images.
- `.github/dependabot.yml` holds `version-update:semver-major` on direct `.NET` release-train package families (`Microsoft.AspNetCore.*`, `Microsoft.EntityFrameworkCore*`, `Microsoft.Extensions.*`, `Npgsql.EntityFrameworkCore.PostgreSQL`, `dotnet-ef`) and holds version updates on `Microsoft.CodeAnalysis.CSharp` and `Microsoft.CodeAnalysis.CSharp.Workspaces`.
- Nothing enforces when to start the next `.NET` major migration once core providers ship GA targets; starting that pull request relies on review.
