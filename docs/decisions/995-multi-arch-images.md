# Publish amd64 and arm64 images (#995)

> **Rule** — the one-paragraph version lives in [`.github/AGENTS.md`](../../.github/AGENTS.md).

**Status:** accepted

**Date:** 2026-09-29

**No incident** — arm64 was unsupported; the prior image was an amd64 manifest.

## Amendment, 2026-12-30: Run `arm64` on `main` / `release/v*.*.x` pushes and `workflow_dispatch` only (#1661)

`image` is split into two non-matrix jobs in `.github/workflows/ci.yml`: `image-amd64` (`Image build + smoke test (amd64)`) and `image-arm64` (`Image build + smoke test (arm64)`), sharing the boot smoke test in `.github/scripts/image-smoke-test.sh`. `image-amd64` keeps the PR `docs_only` / `image_skip` gate, the `--locked-mode` drift guard, the `image-layers-` cache prefix (shared with `e2e-smoke.yml`), and the `CI_USE_SELF_HOSTED` (`cluckwork-image`) routing switch. `image-arm64` runs only when `github.event_name != 'pull_request'` (never on pull requests, so PRs boot zero arm64 runners and `image-arm64` starts on `push`/`workflow_dispatch` without waiting on `changes`), stays pinned to plain GitHub-hosted `ubuntu-26.04-arm`, and keeps its isolated `arm64-image-layers-` cache prefix.

This supersedes the 2026-12-15 self-hosted arm64 PR amendment below: `CI_USE_SELF_HOSTED_ARM64` and `cluckwork-arm64` are retired from active routes in `ci.yml` and `.github/scripts/release-runner-isolation.test.mjs` (retained only as negative fail-closed fixtures in `release-runner-isolation.test.mjs`). `image-summary` (`Image build + smoke test`, ruleset `24852475`) now depends on `[changes, image-amd64, image-arm64]` and accepts a skipped `image-arm64` only on `pull_request` (failing closed on any skip off `pull_request`). `publish.needs` waits directly on both `image-amd64` and `image-arm64`, so `main` and `release/v*.*.x` pushes and repair dispatches still build and boot-test both architectures, push both child images and the multi-arch index, verify both child digests, and sign the index digest when the signing key is present. Accepted trade-offs: a rare arm64-only build or boot regression (including in a Dockerfile or base-image PR) surfaces on the `main` push run (blocking `publish`, never publishing broken bytes) rather than pre-merge; and splitting drops cross-arch `fail-fast: true` on `push`/`workflow_dispatch` (the sibling arch finishes instead of cancelling, while `publish` still blocks).

## Amendment, 2026-12-15: Self-hosted arm64 pull-request builds (#1598)

Eligible same-repository `pull_request` runs can now also route the `image` `arm64` leg to a self-hosted arm64 runner (`cluckwork-arm64`) instead of `ubuntu-26.04-arm` when repository variable `CI_USE_SELF_HOSTED_ARM64` matches `'true'`, independent of `CI_USE_SELF_HOSTED` (superseding the earlier amendment's arm64 restriction below); see [1598-ci-self-hosted-runners.md](1598-ci-self-hosted-runners.md) for the routing switches and isolation rules. Both legs remain native (`amd64` and `arm64`), and every `push`, `workflow_dispatch`, and `publish` run stays on GitHub-hosted runners (`ubuntu-26.04` / `ubuntu-26.04-arm`).

## Amendment, 2026-12-15: Self-hosted amd64 pull-request builds (#1598)

The pinned `ubuntu-26.04` and `ubuntu-26.04-arm` GitHub runner pair in the Decision section now applies to GitHub-hosted builds, including every `push` and `workflow_dispatch` run; see [1598-ci-self-hosted-runners.md](1598-ci-self-hosted-runners.md) for which pull requests route the `amd64` leg to a self-hosted Linux x64 runner (`cluckwork-image`) instead of `ubuntu-26.04` and for the routing switches and isolation rules. Both legs remain native (`amd64` and `arm64`), `image` `arm64` stayed on `ubuntu-26.04-arm` until superseded by the arm64 amendment above, and `publish` stays pinned to `ubuntu-26.04`.

## Decision

Run `image` as a two-leg matrix on native `ubuntu-26.04` and
`ubuntu-26.04-arm` GitHub runners. Each leg builds one local image and boots the app on
its native runner until `/health/ready` and the image's health check pass.
The smoke test's existing database image already supports both runners. Each
leg saves its image and local image Id in a distinct artifact. `publish` loads
both artifacts, checks each Id and architecture, pushes
two platform manifests, and captures their pushed digests. It assembles the
`:sha-<commit>` index from those digest references, then checks that the index
contains exactly those two children. It computes the index digest locally from
`imagetools create --dry-run` and verifies the pushed index by that immutable
reference before recording and attesting it.
`release-please.yml` retags that digest to the version without rebuilding.
The separate `publish` job is pinned to `ubuntu-26.04`: its Docker push output
supplies both child digests, and its buildx dry-run JSON supplies the index
digest. Those tool versions are part of the publication check.

The amd64 cache prefix remains `image-layers-`, which matches
`e2e-smoke.yml`. The arm64 prefix is `arm64-image-layers-`. It must not start
with `image-layers-`, because that is amd64's broadest restore key and cache
lookup matches prefixes. The #315 lock-drift check runs on amd64 only. It
changes a NuGet pin and asks whether locked restore fails, which has the same
answer on either architecture. The #782 job condition stays
`!cancelled() && needs.changes.outputs.docs_only != 'true'`. GitHub waits for
every successful matrix leg before satisfying `publish.needs: image`.

## Evidence

GitHub [made both Ubuntu 26.04 runner labels generally available](https://github.com/actions/runner-images/issues/14747)
in September 2026. It [plans to move `ubuntu-latest` to 26.04](https://github.com/actions/runner-images/issues/14748)
in November 2026. Pinning both legs prevents that alias move from changing
only amd64's build host. GitHub's [workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)
says a dependent job waits for every matrix leg and warns
that colliding matrix outputs have no guaranteed winner. The image Id therefore
travels inside each leg's artifact, beside the image it identifies.

With a local `registry:2`, I retagged a two-platform index by digest with both
the default `imagetools create` setting and `--prefer-index=false`; both kept
its digest. A single-manifest source changed digest with the default and kept
it with `--prefer-index=false`. The [buildx v0.31.1 implementation](https://github.com/docker/buildx/blob/v0.31.1/util/imagetools/create.go)
returns an index source's original bytes regardless of `preferIndex`, which
explains both observations. The existing flag remains for older
single-manifest releases, and the post-retag digest comparison stays a gate.

In the same registry, the SHA-256 of `imagetools create --dry-run` JSON, with
its CLI newline removed, matched the digest of the pushed index. Buildx
v0.37.1 emitted the same JSON for both operations. A tag-built index after I
moved the amd64 tag failed the exact-child assertion; the index built from
digest references still passed. Adding a third child with `platform.os` set to
`windows` passed the former Linux-filtered architecture predicate and failed
the exact-child assertion. An index pushed with different bytes would fail the
immutable digest lookup before any digest is recorded.

The [current Ubuntu 26.04 runner image](https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2604-Readme.md)
lists Docker client/server 29.4.2 and buildx 0.37.1; `publish` is the job
whose tool versions matter for these digest operations. The OS label still
receives image updates, so the immutable-digest lookup remains a fail-closed
check if buildx output changes. I used `docker push`'s digest line for each
platform manifest; Docker 29.4.2
emits `tag: digest: <digest> size: <bytes>` from both its
[containerd image store](https://github.com/moby/moby/blob/docker-v29.4.2/daemon/containerd/image_push.go#L138)
and [legacy store](https://github.com/moby/moby/blob/docker-v29.4.2/daemon/internal/distribution/push_v2.go#L207).
On a local Docker 29.8.1 client and daemon using the containerd store, I pushed
an amd64 image to `registry:2`; the workflow's anchored parser extracted the
pushed manifest digest. The CLI also printed a multi-platform notice after the
digest line. `docker image inspect`'s `RepoDigests` still named the source
index, so local image inspection would have supplied the wrong child digest.

I also saved an arm64 image to a tarball, removed its local tag, and loaded the
tarball on an amd64 Docker daemon. Its image Id and `arm64` architecture were
unchanged. Pushing that loaded image to the local registry produced the same
arm64 manifest digest.

## Alternatives and accepted costs

QEMU builds were rejected. Native runners let the arm64 smoke test execute on arm64.
(Amended 2026-10-02, [#267](267-container-hardening.md): the legs also ran a
per-architecture Trivy gate on the locally loaded bytes. It is gone; the weekly
`image-scan.yml` scans both published architectures after the push, so
unscanned bytes can reach the registry.) The two native legs run concurrently, but
each consumes runner time, cache storage, and an image artifact. Build timings
from this branch are recorded below.

Each platform manifest has a durable tag containing its full manifest digest,
`:sha-<commit>-<arch>-<manifest-hex>`. The workflow creates it from the pushed
digest, so a repair build of the same commit creates a new tag if its bytes
change. These tags protect released index children from untagged-manifest
cleanup. The plain `:sha-<commit>-<arch>` tags are convenience names used for
the initial push. They can move on a repair and do not protect retention. The
index uses digest references, not either tag. Operators use the attested index
reference from `image.json`.

> **Superseded (2026-12-11, [#1562](https://github.com/mforce/cluckwork/issues/1562)):**
> The two present-tense attestation statements in this section ("Operators use
> the attested index reference from `image.json`" above and "The workflow
> attests the index digest once" below) are superseded by the
> [cosign promotion amendment in 351-releases.md](351-releases.md#amendment-2026-12-11-cosign-verification-in-promotion-and-attestation-removal-1562-slice-2).
> CI now signs the index digest with cosign and operators verify the cosign
> signature on the index reference from `image.json`. The `gh attestation verify`
> measurements that follow are historical.

Both matrix legs must pass before `publish` runs: `needs: image` causes this
coupling even without `fail-fast`. An arm64 failure can leave a merge without a
`:sha-<commit>` image, where the former amd64-only pipeline might have
published one. `fail-fast: true` also cancels an unfinished sibling after a
failure; runner shortage delays publication. Publishing a half-architecture
index would break the promised platform set, so the release stays blocked.
For a transient failure, dispatch CI from `main` for that exact commit after
the problem clears. A real pinned-image CVE needs a fix commit; rebuilding the
same source cannot clear it.

The workflow attests the index digest once. Docker selects a platform child
when pulling, so the child's digest differs from the attestation subject.
With `gh` 2.101.0, I ran `gh attestation verify` with `--repo soit-ai/soit`
and `--bundle-from-oci` against the public index-only attestation at
`oci://ghcr.io/soit-ai/soit/server@sha256:96b80ae141000adde27cf3dedb27935b5f5d0085d69025cffb4bbb63276d5929`.
It exited 0. The same command against its amd64 child
(`sha256:84e7f539421515654b83f1d2c8fe00eaa3f291bc86a476d93e35e52409c1d32f`)
exited 1 with `no attestations found in the OCI registry`. This tests the CLI's
digest-specific behavior on the same attestation shape the new workflow uses.
Deployers verify the index reference, compare the version tag to that index,
and deploy the index reference. This does not add a separate attestation to
each child. The smoke gate covers both children before publication. No scan does (#267).

No required configuration key changes. The #370 simulation harness and #565
AppHost config do not need changes. Base pins stay multi-platform indexes; the
runtime remains the full glibc image with tzdata and ICU (#264, #267).

## Build time

The `Build runtime image` step includes the build and local cache rotation.
The [Ubuntu 24.04 cold run](https://github.com/mforce/cluckwork/actions/runs/36510334345) used
`--no-cache` on both native runners. The
[Ubuntu 24.04 warm run](https://github.com/mforce/cluckwork/actions/runs/36510573616) removed
that temporary flag and restored the previous run's architecture-specific
cache through the shared dependency-hash prefix. All four builds passed.
On Ubuntu 26.04, same-commit reruns restored exact cache keys and BuildKit
marked all build layers cached: [amd64](https://github.com/mforce/cluckwork/actions/runs/36610454419/attempts/3)
and [arm64](https://github.com/mforce/cluckwork/actions/runs/36610454419/attempts/2).
The first 26.04 run rebuilt the API layer, so the reruns are the comparable
warm measurement. No cache-cold 26.04 build was measured. One further
same-commit rerun of each leg took [35 seconds on amd64](https://github.com/mforce/cluckwork/actions/runs/36612407360/attempts/2)
and [34 seconds on arm64](https://github.com/mforce/cluckwork/actions/runs/36612407360/attempts/3),
with exact cache hits. The amd64 57-second sample did not repeat. These
measurements show run-to-run variation and do not isolate the runner OS as a
cause.

| Runner image | Architecture | Cold | Warm |
| --- | --- | ---: | ---: |
| Ubuntu 24.04 | amd64 | 63 s | 33 s |
| Ubuntu 24.04 Arm64 | arm64 | 66 s | 32 s |
| Ubuntu 26.04 | amd64 | — | 57 s |
| Ubuntu 26.04 Arm64 | arm64 | — | 28 s |
