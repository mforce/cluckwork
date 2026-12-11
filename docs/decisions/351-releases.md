# Releases and image publishing — internals (#351)

> **Rule** — the one-paragraph version lives in [`.github/AGENTS.md`](../../.github/AGENTS.md); this file is the relocated rationale (what shipped, why the short version was insufficient, what not to break).


Two stages, deliberately separate: **CI publishes, the release PR versions.**

1. **Every merge into main** → the `publish` job in `ci.yml` pushes the image that
   run just built and boot-tested, named by commit:
   `ghcr.io/<owner>/<repo>:sha-<commit>`. No version, no git tag. Idempotent per
   commit, so there is no ordering hazard and nothing to race — two merges publish
   two different names.
2. **Merging the "Release vX.Y.Z" PR** (maintained by release-please) → a **draft**
   release with a generated `CHANGELOG.md`; the already-published image for that
   commit is **promoted** to `:vX.Y.Z`; and only then is the release published.

- **Promotion is a server-side retag of an existing digest** (`docker buildx
  imagetools create`), never a rebuild. **Do not "simplify" it into a build step**:
  a second `docker build` yields different bytes and a different digest, so the
  image carrying a version would be one no smoke test ever examined. That
  is the whole point of #351. **Keep `--prefer-index=false` for older
  single-manifest releases.** With one manifest source, the default wraps it in a
  new index with a different top-level digest. Since #995, CI publishes an index;
  a local registry test found that either setting copies an index source with
  the same digest. The post-retag digest comparison remains mandatory.
- **The release stays a draft until its image is promoted**, and GitHub withholds
  the git tag for a draft. So a failed promotion leaves no tag and no public
  release, instead of a version pointing at nothing. Publishing (`--draft=false`)
  is the last step. Draft is safe for release-please's own bookkeeping because
  manifest mode reads the current version from `.release-please-manifest.json`, a
  committed file, not from tags.
- **release-please runs twice per push, split around promotion.** Versioning is
  tag-independent (above); the **changelog boundary is not** — it resolves through
  the previous release's **git tag**, and a draft has no tag. So one invocation
  that cuts `vX.Y.Z` *and* computes the next PR computes it while `vX.Y.Z` is
  unresolvable: the boundary falls through to the full search depth and the PR
  restates every earlier release. Seen on the v0.0.2 cut (#409 proposed 0.0.3 with
  0.0.1's *and* 0.0.2's changelog) on a **green** run, because the version comes
  from the manifest and was right. It self-heals on the next push, which is why
  v0.0.1 passed unnoticed. Hence `skip-github-pull-request: true` on the cut job
  and a `groom` job with `skip-github-release: true` after `promote`.

  Two things on `groom` are not the obvious default:

  - `always() && !cancelled()` — `promote` is **skipped** on an ordinary push, and
    a skipped dependency would otherwise skip grooming on every non-release merge.
  - **The guarantee is a probe for the boundary release, not an inference from
    job results. Do not "simplify" it back to a `needs` predicate.**
    `needs.promote.result != 'failure'` looks sufficient and covers only the run
    that failed: on the *next* push the cut job succeeds with
    `release_created: false`, so `promote` is *skipped*, the predicate passes, and
    the still-untagged draft produces the duplicate one run later (#411 review).
    The predicate is kept only as a cheap fence.

    The probe is **scoped to `v<version from .release-please-manifest.json>`** —
    the one release release-please will try to resolve — and asks only whether
    *that* release is still an unpublished draft. Blocking on **any** draft was
    the first version and is wrong in the other direction: a hand-made draft
    under an unrelated tag would wedge grooming shut forever (#411 review,
    second round). It **skips rather than fails**, since an unrelated merge
    should not go red because a release is stuck, but warns and names the draft
    in the step summary.

    **It must probe with the App token, not `GITHUB_TOKEN`.** GitHub lists draft
    releases only to a caller with **push** access, and the job's own token is
    `contents: read` — so probing with it returns no drafts at all, the boundary
    draft looks absent, and the guard passes and grooms against the missing tag.
    A guard that silently never fires is worse than none (#411 review, third
    round). That is why the App token is minted *before* the guard and why
    `permission-contents: write` on it is not only for the changelog commit.

    A **404** on the manifest **proceeds** rather than skips: there is no
    previous release to resolve against, so nothing can be got wrong, and it is
    the state a repo is in before its first release — skipping there would
    deadlock it, since no grooming means no release PR, ever. But **a 404 and a
    rate-limit are not the same answer**: any other failure fails the step, so a
    transient API error cannot masquerade as "never released" and groom with no
    boundary check. Swallowing both into an empty version is a fail-open, and a
    guard that passes when it should block is the one outcome worse than having
    no guard.

  `groom` mints its own App token and **must** keep the `permission-*` downscoping
  — omitting those mints the union of every grant the App holds, silently (see the
  release-PR-token bullet below).
- **Repair path, in two parts.** Re-running the push event never helps —
  release-please reports `release_created: false` for an already-created release,
  so promotion would be skipped forever.
  1. *If the commit has no image at all* — a `[skip ci]` anywhere in a commit
     message suppresses the push run entirely, and GitHub matches those keywords
     **anywhere** in the message, so one can reach the squashed release commit via
     a changelog entry. There is then no run to re-run. Dispatch **CI** with the
     exact sha; it rebuilds through the same gates and publishes. It refuses any
     commit that is not already an ancestor of `main`, so it cannot be used to
     publish arbitrary branch content.

     **Dispatch it from `main`** (the default ref selector; `gh workflow run`
     without `--ref`). The *sha input* names the commit to build, but the *ref*
     you dispatch from decides which `ci.yml` definition runs — and promotion
     verifies the attestation with `--source-ref refs/heads/main`. Dispatched
     from a branch, the rebuild succeeds and publishes, then refuses to promote,
     and the only clue is the error at promote time. That strictness is the
     point (see the provenance bullet below); just don't trip over it mid-incident.
     *(Amended 2026-12-09: promotion and deploy verification also require the
     attested source commit to equal the release commit, so a repair dispatch
     works only before the next merge lands on that branch — see the
     [2026-12-09 amendment](#amendment-2026-12-09-artifact-origin-filtering-and---source-digest-1531)
     and [`docs/releasing.md`](../releasing.md#when-a-release-goes-wrong).)*
  2. Then dispatch **Release** with the tag (and the exact sha if the release's
     `target_commitish` is a branch name rather than a commit) to promote and
     publish the draft. It refuses a tag whose release is **already published** —
     promotion retags and rewrites notes, so aiming it at a live version would
     repoint it — and when the release records a real commit, that commit is
     authoritative: a supplied sha may only agree with it, never override it.
- **The bump comes from the branch, not from commit types** (see
  [the 2026-10-07 amendment](#amendment-2026-10-07-hotfix-release-lines-and-one-digit-per-release)).
  `release-please-config.json` sets `"versioning": "always-bump-minor"`, so
  every release from `main` bumps the middle digit whatever its commits say; a
  hotfix line's own copy sets `always-bump-patch`. Commit types choose only the
  changelog section. PR titles stay load-bearing for that, because squash-merge
  puts the title on the branch as the commit subject. The damped pre-1.0 mapping
  this bullet used to describe (`bump-minor-pre-major` with
  `bump-patch-for-minor-pre-major`) is gone.

  **`initial-version` is a separate lever, and the versioning strategy does not
  cover it.** The *first* release computes no bump at all —
  `Strategy.initialReleaseVersion()` returns `Version.parse(this.initialVersion)`
  or, absent that, a hardcoded `1.0.0`. So a fresh repo proposes **1.0.0** no
  matter what the strategy says. That happened here twice: PR #372 proposed
  `release 1.0.0`, adding the bump settings of the time changed nothing, and PR
  #374 proposed `1.0.0` again. `"initial-version": "0.0.1"` is what fixes the
  first release; the strategy governs every release after it. Don't diagnose
  one as the other.

  **The first digit moves only by hand**, with a `Release-As: X.0.0` footer.
  Squash commits here carry only the PR title, so a plain footer in a branch
  commit or PR description is dropped; the footer must come from merge-time
  text or a commit-override block (the watch-the-version bullet below).

  Note that `hidden: true` in `changelog-sections` suppresses a type in the
  changelog *text*, and a changelog with no entries opens no release PR
  (`BaseStrategy.buildReleasePullRequest` returns nothing for it). So merges of
  only `chore`/`ci`/`test`/`style` wait; the strategy chooses the version once a
  visible entry exists. A hidden commit carrying a merge-time `Release-As` is
  the exception: the changelog preset keeps it, so it opens a release PR.
- **The commit *body* is parsed too, and a parse error drops the whole commit** —
  it loses its changelog entry, and the run reports success. It no longer
  changes which digit moves; it prevents a release only when it was the only
  commit since the last release. **Never start a line
  with `something(` that has another `(` inside it**; indent it, bullet it, or put
  a word in front. Backticks do not protect it: the parser lexes such a line as a
  nested `type(scope)` header, and the scope admits no `(`. Only line *starts*
  matter, so `see foo(x) and bar(y())` mid-sentence is fine, as are `foo(bar)` and
  `(a(b))`. **Any** leading whitespace defuses it, tab as well as space — the
  hook's character class has to exclude all whitespace, not just the literal
  space, or it rejects tab-indented prose the real parser accepts (#411 review).

  ```text
  fix(x): summary                                    <- the whole commit is dropped

  The fence is the test:
  Assert.Single(AllMigrations()) fails when a second appears.
  ^^^^^^^^^^^^^^             ^
  │                          └─ a second "(" before the first one closes
  └─ line STARTS with  word(     ... so the parser reads it as type(scope):

  Pins(Shape()) covers the SQL.                      <- same shape, same problem
  ```

  ```text
  fix(x): summary                                    <- parses

  The fence is the test:

    Assert.Single(AllMigrations())                   <- indented off column 1

  fails when a second appears.

  - Pins(Shape()) covers the SQL.                    <- or a list marker
  ```

  `.githooks/commit-msg` catches this, and it is the right layer — **local commit
  messages are what lands**. It judges the message **as written**, not a
  comment-stripped view of it: git is not obliged to remove `#` lines or the
  scissors tail, a hook is never told which cleanup mode applies, and measuring
  `git commit -F` showed content below the scissors marker surviving under
  *every* mode including `--cleanup=strip` (#411 review). The only part always
  dropped is the `git commit -v` diff, and identifying it by a bare `diff --git `
  line is not good enough: that discards an **authored** patch excerpt, which git
  stores and the parser rejects (`+Assert.Single(AllMigrations())` fails exactly
  like the undecorated line). What distinguishes git's own section is its
  framing — `commit -v` emits the scissors marker, then its notes, then the diff
  — so the tail is dropped only when `diff --git ` is **preceded by a scissors
  line, with no blank line between them**. Match that marker **structurally —
  dashes, `>8`, dashes — never as a literal `#` string**: the surrounding notes
  are translated, and `core.commentChar` changes the prefix outright. With `;`
  configured, a literal `#` match missed git's own marker, so its verbose diff
  read as authored text and an ordinary commit was rejected.

  **Two of these findings compound to one accepted limit, stated plainly rather
  than chased further.** "Seen a scissors line, then *eventually* a `diff --git`
  line" was itself a gap — an unrelated later mention of `diff --git` truncated
  everything after it, including a genuine offender placed past that mention
  (#411 review). Tightened to require no blank line in between, which matches
  git's real template and closes that. But git strips a `-v` diff
  **unconditionally, regardless of cleanup mode** — measured true even under
  `--cleanup=whitespace` — so the message a real `-v` commit hands this hook is
  **byte-identical** to one where an author typed the same scissors-plus-diff
  shape on purpose. No check over content alone can tell those apart, and this
  hook does not try further: it is local and `--no-verify`-skippable already,
  exists to catch **accidental** breakage, and deliberately reproducing git's
  shape to smuggle a line past it takes the same intent as `--no-verify` — not
  something to keep patching around. With
  `squash_merge_commit_message=COMMIT_MESSAGES`
  and `squash_merge_commit_title=COMMIT_OR_PR_TITLE` (and merge/rebase also
  enabled), what release-please parses is:

  | part of the squash commit | comes from | hook sees it |
  |---|---|---|
  | body | every branch commit message, concatenated | **yes** |
  | subject, one-commit PR | that commit's subject | yes |
  | subject, multi-commit PR | **the PR title** | **no** |

  Both 2026-08 casualties sit in that table. `ef9a64b` (#407): a body line, from
  one of 17 concatenated commit messages — the hook covers that class. `b39e8fb`
  (#399): subject `Credential epoch: …` across 15 commits, so it came from the PR
  title, which no local hook sees — that half is the "PR title is the release
  note" rule plus reviewers.

  **Recovery is manual and not durable pre-merge**: editing the release PR's body
  does not touch the branch's `CHANGELOG.md`, and release-please force-updates
  both whenever its computed content changes. Repair with a follow-up PR against
  `CHANGELOG.md` plus `gh release edit <tag> --notes` **after** the release is cut.
- **Deploy by digest, never by tag**, and treat *obtaining* the digest and
  *verifying* it as two separate problems — the deploy side needs both, and one
  does not imply the other.
  - **Obtain:** every release carries an **`image.json` asset**
    (`gh release download <tag> -p image.json -R <owner>/<repo>`) with `image`,
    `digest`, `reference`, `tag`, `commit`, `repository`. A release asset, not a workflow
    artifact — it never expires and needs no `actions:read` on this repo. The
    digest is also in the notes for humans. **Do not make the deploy side parse
    prose, and do not have it resolve a tag.**
  - **Verify:** `ci.yml`'s publish job writes a **build-provenance attestation**
    (#354) against the pushed digest, stored as an OCI referrer beside the image
    (`push-to-registry: true`). The deploy side runs:

    ```bash
    # oci:// needs registry credentials; GHCR ignores the username
    echo "$GITHUB_TOKEN" | docker login ghcr.io -u x-access-token --password-stdin
    gh attestation verify oci://<image>@<digest> \
      --repo <owner>/<repo> \
      --signer-workflow <owner>/<repo>/.github/workflows/ci.yml \
      --source-ref refs/heads/main \
      --bundle-from-oci
    ```

    **All three flags are load-bearing and none is the default**, and each is
    easy to drop without noticing anything break — a missing one weakens the
    check silently rather than failing it.
    - `--bundle-from-oci` makes `gh` read the registry copy; without it the
      bundle is fetched from the **GitHub API**, so `push-to-registry` goes
      unused and the "no GitHub access needed" property is lost.
    - `--signer-workflow` binds the identity to the *workflow*; with `--repo`
      alone, **any** workflow here holding `attestations: write` satisfies the
      check.
    - `--source-ref` binds it to the *ref*, and this is the subtle one:
      `--signer-workflow` pins the workflow's **path**, and `workflow_dispatch`
      runs the workflow **definition** from whatever ref is selected. So without
      it, anyone able to push a branch could edit `ci.yml` there, dispatch it,
      publish and attest arbitrary bytes, and still match a path-only check.

    *(Amended 2026-12-09: `--source-digest <release commit>` is now a fourth
    load-bearing flag on both promotion and deploy verification, and a CI
    repair dispatch is promotable only while the dispatched branch's tip is
    still that commit; see the
    [2026-12-09 amendment](#amendment-2026-12-09-artifact-origin-filtering-and---source-digest-1531)
    and [`docs/releasing.md`](../releasing.md#deploying).)*

    Consequence worth knowing: **a CI repair dispatch must run from `main`.**
    Dispatched from a branch it produces an image that will not promote, on
    purpose. Note also the consumer still authenticates to the **registry** for
    an `oci://` subject; the saving is no GitHub API access to this repo, not no
    credentials at all.

  **Holding a digest is not the same as knowing where it came from.** A digest
  identifies bytes exactly and cannot be moved — but bytes pushed by hand have a
  perfectly valid digest too, and a gate that checks digest *syntax* accepts
  them. Only the attestation distinguishes CI's bytes from anything pushed with
  `packages: write` (realistically a leaked token). That is why obtaining and
  verifying are listed as two steps and not one.

  **Where the fail-closed actually comes from.** `ci.yml` attests *before*
  uploading the digest artifact, so a failed attestation leaves no artifact —
  but that is a **within-a-run** property only, and it is easy to overclaim.
  Promotion finds the artifact by **name**, walking every page and accepting
  only an unexpired match from this repo's CI on the derived source ref at the
  release commit (see the [2026-12-09 amendment](#amendment-2026-12-09-artifact-origin-filtering-and---source-digest-1531)),
  so an artifact from an earlier trusted CI run of the same commit would still
  satisfy it. What makes it fail closed at *release* level is that
  `release-please.yml` **verifies the attestation before it retags**. Keep both;
  never let the ordering stand in for the check. And do not make either
  `continue-on-error` — an attestation nobody can rely on is worse than none,
  because it reads as coverage.

  **There are two gates, and they do not have the same strength — don't conflate
  them.**

  - **Promotion's check** (the verify in `release-please.yml`) is *inside a
    branch-editable workflow*. `workflow_dispatch` runs a workflow's definition
    from the selected ref, so someone who can push a branch can dispatch a copy
    with the verify deleted, running with that job's `contents: write` +
    `packages: write`. No check written inside a branch-editable workflow closes
    that — the attacker edits the check. The controls there are repo-level: who
    may push branches, who may run workflows, branch protection on `main`.
  - **Deploy-side verification** is *not* subject to that, and is the stronger
    of the two. It runs outside this repo, against the registry, and a
    branch-built image carries an attestation naming **that branch** as its
    source ref — which `--source-ref refs/heads/main` rejects. So a branch writer
    cannot get *their own bytes* deployed.

    But it proves **origin, not currency**, and that gap is reachable: the
    verify command answers "did this repo's CI on `main` build these bytes",
    **not** "are these the bytes this release promoted". Anyone able to rewrite
    a published release's `image.json` can point it at an **older, genuinely
    attested** digest. The deploy side reads `.reference` from that file,
    verifies it, and it passes — a **downgrade**, using bytes that really were
    CI's. Nothing in an attestation binds a digest to a release.
    *(Amended 2026-12-09: with `--source-digest` pinned to the release tag's
    commit — see the [2026-12-09 amendment](#amendment-2026-12-09-artifact-origin-filtering-and---source-digest-1531) —
    an older commit's attested digest no longer passes verification; what
    remains true is that two builds attested for the same release commit are
    still indistinguishable without the tag/digest check below, and an actor
    who can move the git tag, rewrite `image.json`, and retag the registry
    image is still bounded by repository controls.)*

    A tag/digest comparison narrows that and is worth doing: check that
    `:vX.Y.Z` in the registry resolves to the digest **you verified**, and refuse
    if they differ. Compare against the digest in `reference` — the one the
    `oci://` subject named — and **never** against the asset's separate `digest`
    field. CI writes `reference` as `image + "@" + digest`, but nothing forces a
    *rewritten* asset to keep them equal: an attacker sets `reference` to an old
    attested digest and leaves `digest` matching the current tag, and a check
    reading `digest` compares the current digest to itself, passes, and deploys
    the old one. **Be precise about who that stops.** It defeats an
    attacker who can rewrite the release asset *and nothing else* — a leaked
    `contents: write` credential. It does **not** defeat the branch-dispatch
    actor above, who holds `contents: write` **and `packages: write`** (both are
    on the `promote` job, and a dispatched copy declares its own permissions).
    That actor moves the tag onto the older digest with the same
    `imagetools create` promotion itself uses, and the two then agree. Moving a
    tag is an ordinary registry operation — this bullet's own heading says so.

    So that actor is bounded by repo-level controls, exactly as promotion's
    check is: who may push branches, and who may run workflows. The registry
    half is separately closable with **immutable tags for `v*`** on the package —
    #354's third acceptance criterion, deliberately not in this PR because it is
    a registry setting rather than code.

  For the **canonical one-paragraph statement** of exactly what these gates do
  and do not prove — the summary that `docs/releasing.md` and the `ci.yml` comment point
  at — see the **"Deploy by the index digest" bullet in [`.github/AGENTS.md`](../../.github/AGENTS.md)**. It
  is kept there as the single source so the three summaries cannot drift; do not
  restate it here.
- **Promotion reads the digest from CI's own run artifact, never by resolving
  `:sha-<commit>`.** That tag is mutable by anyone holding `packages: write`, and
  the merge commit is public seconds after merge while CI needs minutes to push —
  so resolving the tag would accept the first manifest to appear under that name,
  and a forged push in that window would be promoted and written into the release
  notes as the thing to deploy. **Do not "simplify" the promote step back into a
  registry tag lookup.** (That closed "there is no digest to deploy"; the
  provenance half — proving the digest is CI's — is the attestation above, #354.)
- **Adding a CI job that should gate a release? Add it to `publish.needs`.** The
  digest artifact is what promotion accepts as proof, and it proves exactly what
  `publish.needs` in `ci.yml` covers — no more. Since 2026-10-02 that is **built
  and boot-tested**: CI runs no vulnerability scan, so the artifact does not prove
  the image was scanned ([#267](267-container-hardening.md)). A job outside that list can be
  **red while publish still records a digest**, and promotion will then certify
  bytes that failed it. Nothing enforces the list: `needs` is hand-kept, and a new
  job defaults to *not* gating, which is the dangerous default. Treat "is it in
  `publish.needs`?" as part of adding any gating job.
- **Watch the version on the release PR, not just the changelog.** A
  `Release-As: X.Y.Z` footer on any commit reaching the branch overrides the
  computed version. Squash commits here carry the PR title and an empty body
  (`squash_merge_commit_message=BLANK`), so a plain footer in a PR description
  or a branch commit is dropped. release-please replaces a squash commit's
  message with a `BEGIN_COMMIT_OVERRIDE` ... `END_COMMIT_OVERRIDE` block from
  the PR description (`preprocessCommitMessage` in `src/commit.ts`), so a
  contributor can set `Release-As` through one. That block, written when the PR
  opens, is the recommended way to force a version, because it works whatever
  merges the PR; merge-time text is lost to a plain web-button merge (#1328,
  recovered by editing the description and re-running Release). The control is
  review of the version the release PR proposes; its title states it, and the
  human merging it decides.
- **Config lives in three files**, all machine-maintained — `release-please-config.json`,
  `.release-please-manifest.json`, and `version.txt`. **Never hand-edit the manifest
  or `version.txt`**; release-please owns them and a manual edit desynchronises the
  version it believes from the tags that exist.
- **`extra-files` (#458) extends that ownership to `web/.env.production`'s
  `VITE_APP_VERSION`** — release-please's `generic` updater bumps it in the same
  release PR as `version.txt`/the manifest. **The `x-release-please-version` marker
  must be a trailing comment on the same line as the value**
  (`VITE_APP_VERSION=0.0.3 # x-release-please-version`), never on the line above —
  the updater only matches a semver pattern on the marker's own line, so a marker
  on its own line finds nothing and silently no-ops (shipped once: v0.0.4/#461
  bumped `version.txt` but left this file at `0.0.3`, caught by review, #458/#523).
  The original placement was avoiding a trailing comment on a mistaken assumption
  that dotenv-style parsers keep inline `#` comments as part of the value — dotenv
  (which Vite's env loading uses) strips an inline `#` comment on an **unquoted**
  value by default (v15+), so the trailing marker is safe and loads clean. Vite
  loads `.env.production` automatically for a production build; no Dockerfile/CI
  plumbing needed beyond the file itself. Same "never hand-edit" rule applies to
  the value — only the marker's presence and the file's existence are this repo's
  to maintain.
- **The release PR is opened with a GitHub App token, not `GITHUB_TOKEN`** — and
  both reasons are load-bearing, so do not "simplify" it back.
  1. `GITHUB_TOKEN` **cannot open a pull request at all** unless the repo-wide
     *"Allow GitHub Actions to create and approve pull requests"* setting is on.
     That is how this first shipped, and the first real run failed with
     `GitHub Actions is not permitted to create or approve pull requests` after
     release-please had already pushed its branch.

     **Do not describe the off setting as the safeguard** — that setting governs
     `GITHUB_TOKEN` *only*, and does not constrain an App installation token,
     which is the whole reason this fix works. The trade is about **what a job
     must hold** to reach PR-write, not about capability existing at all:

     - **Setting on** removes a repo-wide *policy gate* on `GITHUB_TOKEN`. It
       grants nothing by itself — a job must still declare `pull-requests:
       write`, and the repo default is `read`. From then on any job that
       declares it can create and approve PRs with the ambient token and **no
       secret**. Scope that to runs whose `GITHUB_TOKEN` is write-capable at
       all: pushes, and `pull_request` runs from **same-repository** branches. A
       **fork** PR (this repo is public and allows forking) or a **Dependabot**
       PR receives a read-only token whatever the workflow declares, unless the
       separate fork / Dependabot write-token policies are turned on.

       That carve-out keys on the **event**, not on who triggered it — it covers
       the *direct* `pull_request` run only. A **`workflow_run`** fired off the
       back of a fork or Dependabot PR runs from the default branch with a
       normal writable-per-`permissions` token and full secret access, which is
       precisely what `dependabot-lockfix.yml` depends on to read the App key
       (see the design doc). So if that workflow — or any future privileged
       follow-on — ever declared `pull-requests: write`, turning the checkbox on
       would make it PR-write-capable with **no** fork/Dependabot policy
       involved. The exposure is not "any contributor can approve"; it is every
       job, present and future, that asks for the scope on a write-capable
       event.
     - **App token** leaves that gate closed, so no `GITHUB_TOKEN` anywhere can
       do it, and PR-write is reachable only by a job that explicitly references
       the App private key.

     **Do not restate this as "the capability lives in one job".** `permission-*`
     caps the returned token, not the private key, so **any** job that can read
     the key can mint the App's full grant. Since #1131 the key is an
     `app-token` environment secret, readable only by a job that declares that
     environment and runs on `main` or a `release/v*.*.x` branch (see the
     2026-10-08 amendment). Three such jobs exist today: `release-please`,
     `groom`, and lockfix's `commit`. What makes that safe is that none of them
     executes PR-controlled code; it is not a function of job count.

     `Pull requests: write` is indivisible — opening and approving a PR are the
     same scope — so **the release token can approve a PR**, and only the pinned
     action's behaviour stops it. Currently inert: `main` requires **zero**
     approving reviews (verified against the live repo, 2026-08-02 and
     2026-10-10), so there is nothing for a rogue approval to satisfy. `main`
     has required status checks since #1182, but only a CI run can satisfy a
     status check, never an approval. It stops being inert the day required
     reviews are enabled, which is
     why that capability belongs behind a secret rather than behind a declared
     permission any workflow can ask for.
  2. GitHub does not trigger workflows for anything `GITHUB_TOKEN` opens or
     pushes (recursion prevention), so a `GITHUB_TOKEN` release PR carries no
     `pull_request` checks. An App identity is exempt, so the release PR is
     built and tested like any other.

     **Do not inflate this into "the version commit would ship unverified".** It
     would not, and the gate that prevents it is elsewhere in this design:
     merging the release PR is a *human* action, so it produces an ordinary
     `push` to `main` that runs CI in full, and `promote` refuses to run without
     `published-digest-<sha>`, which `publish` records only after
     `tests`, `build-and-test`, `web` and `image` have all passed. **Release verification
     rests on that artifact gate, not on PR checks.** What this reason buys is
     narrower and still worth having: seeing red *before* the merge rather than
     after, and not deadlocking releases now that `main` requires status
     checks (#1182): the App-opened release PR gets CI and can satisfy them,
     where a checkless PR never could.

  The token is **downscoped per permission** (`permission-contents`,
  `permission-pull-requests`, `permission-issues`) rather than taking whatever the
  installation holds. `issues: write` is not incidental — it is what creates and
  applies the `autorelease: *` labels release-please uses to recognise its own
  merged PR. The **same App also backs `dependabot-lockfix.yml`**, so that
  workflow pins `permission-contents: write` on its own mint: without the cap, the
  PR/issue grants added here would ride along into the token held by the job that
  pushes to a Dependabot branch. **Any new consumer of this App must downscope the
  same way** — the installation's permissions are a ceiling, not the intended
  grant. Note the failure mode: omitting `permission-*` entirely does not mint a
  *narrow* token, it mints the **union of everything the App holds**, silently and
  with no warning. Nothing enforces the cap today, which is #368.

  Setup: the App needs **Contents: RW, Pull requests: RW, Issues: RW**, and the
  `app-token` environment needs `LOCKFIX_APP_CLIENT_ID` / `LOCKFIX_APP_PRIVATE_KEY`
  (shared with lockfix; see the 2026-10-08 amendment). Fails closed — a missing
  secret fails the mint step, so no release is cut with a fallback token.

  **`client-id`, not `app-id`.** `create-github-app-token` v3 deprecated `app-id`
  (`deprecationMessage: "Use 'client-id' instead."`), so every run annotated a
  warning until both mints moved over. They are *different values* for the same
  App — the App ID is a number, the Client ID a string (`Iv23li…`), both on the
  App's General page — so this needed a new secret rather than editing the old
  one. Neither is a credential; only the private key is. Don't "fix" a future
  deprecation by pointing `client-id` at `LOCKFIX_APP_ID`: the mint fails.
- Package visibility and the host's pull credential are **deploy-side** concerns
  (cluckwork-deploy#6), not this repo's.

## Amendment, 2026-10-07: hotfix release lines and one digit per release

Until this amendment only `main` could be released, so a fix for a deployed
version shipped with everything merged since. Two changes landed together in
PR #1130. A **maintenance branch**, `release/vX.Y.x`, now carries a hotfix
line: it is cut from a release tag, receives cherry-picked fixes by pull
request, and releases through the same draft, promote and publish path
described above. And the version now comes from the branch a release is cut
from, not from its commit types (owner policy, 2026-10-07). The how-to is
[`docs/releasing.md`](../releasing.md#hotfix-releases).

### What changed

- **Versions.** Every release from `main` bumps the middle digit
  (`1.0.0` → `1.1.0`): `release-please-config.json` sets
  `"versioning": "always-bump-minor"`. Every release from a hotfix line bumps
  the last digit (`1.1.0` → `1.1.1`): the line's first PR sets
  `"always-bump-patch"` in the branch's own copy. For a tag that predates
  this amendment, that PR also cherry-picks this one, which brings
  `always-bump-minor` with it, so the line-setup PR sets `always-bump-patch`
  either way. The first digit moves only by a `Release-As` (see the bump
  bullet above). PR #1130 merges with `--body "Release-As: 1.0.0"`, so
  `main`'s next release is `1.0.0`. Commit types only choose the changelog
  section, and a `!` in the PR title marks a breaking change there.
- **CI builds and publishes `release/v*.*.x` like `main`.** No other
  `release/` name triggers CI's push run or the Release workflow. The repair
  dispatch checks ancestry against the branch it runs from and refuses any
  branch other than `main` or exactly `release/v<number>.<number>.x`.
- **Both release-please passes take `target-branch: ${{ github.ref_name }}`.**
  Without it the action targets the default branch whatever was pushed
  (`release-please-action` v5.0.0, `src/index.ts`, passes the input as
  `defaultBranch` to `GitHub.create`). release-please then reads that branch's
  manifest, finds the release whose tag matches it, and keeps a separate
  release PR whose head is
  `release-please--branches--<branch>--components--cluckwork`. `groom`'s
  boundary probe reads the manifest from the pushed branch for the same reason.
- **`--source-ref` is derived, not fixed to `refs/heads/main`.** A commit on
  `main` gives `refs/heads/main`; the workflow settles that with one compare
  probe and asks nothing about any other branch. Otherwise
  `maintenanceSourceRef` in `.github/scripts/release-line.mjs` gives the
  `release/v<major>.<minor>.x` branch taken from the tag, and refuses
  anything else. The ref is never read from `image.json`, which anyone with
  `contents: write` can rewrite, and is never a wildcard, so a `v0.1.6` image
  built on `release/v0.2.x` does not verify. The release notes' verify command
  prints the exact ref used.
- **A release branch runs its own frozen workflows.** Push and pull request
  runs read `ci.yml` and `release-please.yml` from the branch's commit, or from
  a pull request's merge commit, never from `main`. A branch cut from a tag
  that predates this amendment, such as `v0.1.5`, carries main-only triggers,
  so its first PR must cherry-pick this amendment's commit; that PR runs CI
  because its merge commit carries the new triggers. A later fix to `main`'s
  workflows, security fixes included, reaches a live hotfix line only when it
  is cherry-picked there.
- **The deploy side must accept the release branch's ref for a hotfix
  version**, derived from the version it deploys as promotion does. That change
  belongs in cluckwork-deploy. The bullet in
  [`.github/AGENTS.md`](../../.github/AGENTS.md) stays the canonical statement
  of what verification proves; it now names the release branch alongside
  `main`.

### Why each guard exists

- **Promotion requires the release rulesets' rules.** An attestation naming
  `refs/heads/main` means something because `main` only changes through a
  merged pull request. A release branch earns the same meaning only under the
  same restrictions. Without them, anyone with push access could edit
  `ci.yml` on that branch, push, and get an attestation naming a ref promotion
  trusts. Promotion reads `rules/branches/<branch>` and requires `creation`,
  `non_fast_forward` and `pull_request` among the active rule types.
  `creation` is the one that stops a writer pushing a new `release/vX.Y.x` of
  unreviewed commits. The rules API lists ruleset rules only, so the hotfix
  line needs rulesets even though `main` uses classic protection. They are
  split in two on `release/v*.*.x` so the one bypass needed reaches nothing
  else: *Release lines* (pull request, no force pushes, no deletions) has an
  empty bypass list, stricter than `main`, whose protection does not enforce
  admins; *Release line creation* (restrict creations) bypasses only the
  Repository admin role. GitHub's REST documentation says the endpoint returns
  "all active rules that apply", so both rulesets' types arrive in one list.
  It does not say explicitly that bypass actors are ignored when listing; only
  a live run confirms that.
- **A `release/vX.Y.x` name that existed before the rulesets is permanently
  untrusted** as a `--source-ref`, and that minor line ships its fix from
  `main`. Deleting a branch withdraws no attestation issued under its ref: a
  writer who ran their own `ci.yml` on the early branch keeps an image
  attested to that ref, and the writer's pre-existing ability to retag and
  rewrite `image.json` (see the deploy bullets above) can put it behind a
  hotfix version. So the rulesets must exist before the first `release/`
  branch. When this amendment was written,
  `git ls-remote origin 'refs/heads/release/*'` returned nothing.
- **`groom` checks the release PR's proposal before anyone merges it.** It
  reads the proposed version from the manifest on the open release PR's head
  branch; release-please writes it there, and the action's `pr` output is
  absent whenever the PR body did not change. On `release/vX.Y.x` it refuses
  a version outside `X.Y.x`, which means the line's config is not
  `always-bump-patch` or a `Release-As` reached the branch. Promotion would
  refuse that release later anyway, because the branch derived from the tag
  would not hold the commit. On any branch it refuses a version already tagged
  or released (drafts included, listed with the App token). `main` and the
  lines bump different digits, so in normal use that means a `Release-As`
  named a taken version. Each error names the next free version for that
  branch and how to force it.
- **A release branch's creation push publishes nothing.** It carries the
  tag's commit, which `main` already published, and republishing would move
  that commit's `:sha-` tags onto bytes attested to the new branch.

### What release-please 17.6.0 confirms

release-please-action v5.0.0's `package-lock.json` pins release-please
17.6.0. In that version:

- `src/factories/versioning-strategy-factory.ts` maps `always-bump-minor` to
  `AlwaysBumpMinor` and `always-bump-patch` to `AlwaysBumpPatch`. The config's
  `versioning` key reaches it through `src/factory.ts` `buildStrategy`, which
  the `simple` release type uses.
- `src/versioning-strategies/always-bump-minor.ts` and `always-bump-patch.ts`
  override `determineReleaseType` with an unconditional `MinorVersionUpdate`
  or `PatchVersionUpdate`, so breaking changes and features are ignored.
  `MinorVersionUpdate` resets the patch to 0.
- `bump-minor-pre-major` and `bump-patch-for-minor-pre-major` are read only in
  `DefaultVersioningStrategy.determineReleaseType`, which those classes
  override, so they were removed from the config.
- `BaseStrategy.buildNewVersion` in `src/strategies/base.ts` returns the
  version from a `RELEASE AS` note before it calls the versioning strategy,
  so `Release-As` still wins.
- `BaseStrategy.buildReleasePullRequest` returns no release PR when the
  changelog is empty, so merges of only hidden types wait. The changelog
  preset (`conventional-changelog-conventionalcommits` 6, `writer-opts.js`)
  keeps a hidden commit whose footer carries `Release-As`, which is why an
  empty `chore:` commit merged with one does open a release PR.
- `preprocessCommitMessage` in `src/commit.ts` replaces a commit's message
  with a `BEGIN_COMMIT_OVERRIDE` ... `END_COMMIT_OVERRIDE` block from its
  pull request's description, so a description can still set `Release-As`
  that way (see the watch-the-version bullet above).

### Considered and rejected

- Reading the branches API's `protected` field: any matching rule sets it,
  including a ruleset that lets anyone create the branch.
- Deleting a pre-ruleset branch and cutting it again: it leaves that ref's
  earlier attestations valid.
- Pinning `--source-digest` to the release commit: a repair dispatch attests
  the branch tip rather than the commit it built, so the pin would reject
  legitimate repairs. *(Reversed in the [2026-12-09 amendment](#amendment-2026-12-09-artifact-origin-filtering-and---source-digest-1531):
  the verification that the separate deployment repo runs before deploying an
  image already requires `sourceRepositoryDigest` to equal the release commit,
  so a behind-tip repair never deployed.)*
- One ruleset with an admin bypass: it would let admins push to a release
  branch directly.
- Keeping the damped commit-type mapping, which made `main` and a hotfix line
  both propose the next patch and needed a `Release-As` on `main` after every
  hotfix.

### Known limit, pre-existing and not widened here

Anyone with push access can edit a workflow on a branch of their own and run
it with the App secrets (`LOCKFIX_APP_CLIENT_ID`, `LOCKFIX_APP_PRIVATE_KEY`),
because those are repository secrets rather than environment-scoped ones. The
hotfix line adds no new path to them: the Release workflow triggers only on
`main` and ruleset-restricted `release/v*.*.x` branches, which a push-access
user cannot create. Closing it means moving the secrets into an environment
limited to those branches, which is separate work. The 2026-10-08 amendment
below closes it.

## Amendment, 2026-10-08: the App secrets live in the `app-token` environment (#1131)

`LOCKFIX_APP_CLIENT_ID` and `LOCKFIX_APP_PRIVATE_KEY` were repository secrets,
so any branch could read them by running an edited workflow on itself. They now
live in one environment, `app-token`, whose deployment-branch policy admits only
`main` and `release/v*.*.x`. A secret stored in an environment is available only
to a job that declares the environment, and GitHub matches the branch policy
against the run's `GITHUB_REF`. A workflow edited on any other branch can still
declare `app-token`, but its job fails the branch check before it gets the
secrets.

The name is neutral on purpose. Dependabot lockfix uses the same App, so the
environment is not a release environment.

- **Every job that mints the App token declares the environment.** Today these
  are `release-please` and `groom` in `release-please.yml`, and `commit` in
  `dependabot-lockfix.yml`. A new workflow or job that needs the App token MUST
  declare it the same way, or its mint step fails with empty secrets:

  ```yaml
  environment:
    name: app-token
    deployment: false
  ```

  `deployment: false` uses the environment's secrets and branch policy without
  creating a deployment record, so the environment's history does not fill with
  a "deployment" per merge. GitHub documents it as incompatible only with custom
  deployment protection rules, which this environment does not use.
- **Lockfix needs no extra branch rule.** It runs `on: workflow_run`, which
  always runs the default branch's workflow file with `GITHUB_REF` set to the
  default branch. The `main` rule therefore admits it, whatever the Dependabot
  branch is called. Dependabot's read-only, no-secrets treatment covers `push`,
  `pull_request`, `pull_request_review` and `pull_request_review_comment` runs,
  not `workflow_run`.
- **A hotfix line runs its own frozen `release-please.yml`.** A `release/v*.*.x`
  branch cut from a tag that predates this change has no `environment:` on its
  App-token jobs, so once the repository secrets are deleted its release PR
  cannot be maintained. Cherry-pick this change onto the line in its first PR,
  alongside the hotfix support itself.

### Rollout

The rollout rotates the App's private key instead of copying it. Deleting a
repository secret affects only runs queued after the deletion: GitHub reads
repository secrets when a run is queued and environment secrets when a job that
references the environment starts
([when GitHub Actions reads secrets](https://docs.github.com/en/actions/reference/security/secrets#when-github-actions-reads-secrets)).
A run queued earlier from any branch keeps the old key, and so does any copy a
workflow already took. Revoking the old key on the App is what cuts both off.
Installation tokens already minted with it are not revoked with it; they expire
on their own within an hour
([installation token lifetime](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app)).

1. Create the `app-token` environment. Set *Deployment branches and tags* to
   *Selected branches and tags* with two branch rules, `main` and
   `release/v*.*.x`.
2. Generate a **new** private key for the App and add it, with the Client ID, to
   the environment as `LOCKFIX_APP_PRIVATE_KEY` and `LOCKFIX_APP_CLIENT_ID`.
   Nowhere else. GitHub documents the path as Settings, *Developer settings*,
   *GitHub Apps*, *Edit* next to the App, *Credentials*, *Key pairs*, *New key*
   ([generating private keys](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/managing-private-keys-for-github-apps#generating-private-keys)).
   That page is the authority if the UI moves. The Client ID is on the App's
   *General* page. It is not a credential.
3. Merge the change that adds `environment:` to the three jobs.
4. Watch one Release run (any merge to `main`) and one lockfix run (the next
   Dependabot NuGet PR) mint the App token successfully.
5. Delete both repository secrets. The leftover `LOCKFIX_APP_ID` repository
   secret is unused since the `client-id` move and can go too.
6. Revoke the **old** private key on the App, from the same *Key pairs* list
   ([deleting private keys](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/managing-private-keys-for-github-apps#deleting-private-keys)).

A job that declares the environment uses the environment secret when one of
that name exists, and the repository secret otherwise. So a workflow version
that declares the environment keeps working at every step. A version that does
not, such as an older commit's copy, loses the App token at step 5. After the
cutover, repair a release with a fresh *Run workflow* dispatch, not a re-run of
an old run: a re-run keeps the original run's commit and ref, and so its
workflow definition
([re-run semantics](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs)).

## Amendment, 2026-12-09: artifact-origin filtering and `--source-digest` (#1531)

`promote` previously queried `actions/artifacts?name=published-digest-<RELEASE_SHA>&per_page=100`
with no pagination, took the `first` unexpired match, checked only that the
producing run's display `name` was `CI`, and ran `gh attestation verify`
without `--source-digest`. A fork `pull_request` run (or another workflow in
this repository carrying `name: CI`) could upload an artifact of that name
pointing to an older digest that `main`'s CI really attested; promotion would
verify that older attestation and move `:vX.Y.Z` onto the older image.

### What changed

- **Paginated, origin-filtered selection in `release-line.mjs`.** `promote`
  now fetches every page with `gh api --paginate --slurp` and calls
  `release-line.mjs` (`candidate-runs` and `select-artifact`) to walk every
  unexpired artifact across all pages. It accepts an artifact only when:
  - `artifact.expired === false` and `artifact.name === "published-digest-" + RELEASE_SHA`;
  - both `artifact.workflow_run` and the fetched run belong to this repository
    by numeric ID (`repository.id` and `head_repository.id` equal
    `github.repository_id`) and case-insensitive `full_name`;
  - `run.event` is `push` or `workflow_dispatch`;
  - `run.path` is `.github/workflows/ci.yml`;
  - `run.head_branch` and `artifact.workflow_run.head_branch` match the branch
    stripped from `SOURCE_REF` (already derived from the commit and tag in
    `Derive the ref`);
  - `run.head_sha` and `artifact.workflow_run.head_sha` both equal
    `RELEASE_SHA`.
- **Select past untrusted artifacts, never fail-open.** Planted artifacts are
  pre-filtered on `artifact.workflow_run` repo IDs, `head_branch`, and
  `head_sha` before any `/actions/runs/{id}` fetch, so flooding page 1 neither
  exhausts API calls nor blocks a valid artifact on page 2+. If no artifact
  passes, polling continues within the existing 80-attempt budget and then
  fails closed with `::error::` naming what was refused and why, alongside the
  `[skip ci]` hint.
- **`--source-digest "$RELEASE_SHA"` added to `gh attestation verify`.** This
  reverses the 2026-10-07 "Considered and rejected" entry above. The
  verification that the separate deployment repo runs before deploying an image
  already requires the attestation certificate's `sourceRepositoryDigest` to
  equal the release tag's commit and `image.json.commit`, so a
  `workflow_dispatch` repair run dispatched after another commit merged onto
  the branch already failed that deploy check. Requiring
  `head_sha === RELEASE_SHA` for both `push` and `workflow_dispatch` and
  pinning `--source-digest "$RELEASE_SHA"` keeps promotion and deploy
  consistent: a repair dispatch works only before the next merge lands on that
  branch. Re-running all jobs of the release commit's own CI run still works
  after later merges, because a re-run keeps the original `GITHUB_SHA` and
  `GITHUB_REF` (see [the release runbook](../releasing.md#when-a-release-goes-wrong)
  for retention windows).
- **Known limit — abandoned draft after a later merge.** Once another commit
  has landed on that branch and no CI run for the release commit can be re-run
  (such as a `[skip ci]` commit that never created a run), there is no
  supported recovery yet: promotion refuses a late repair dispatch, and the
  unpublished draft remains in place and causes `groom`'s boundary guard to
  block the next release PR. Leaving the draft guard intact and documenting
  the limit plainly is deliberate; recovery is deferred to a follow-up issue.
- **Guard wiring.** `.github/scripts/release-line.test.mjs` covers the pure
  selection logic, CLI exit contracts, pagination across 100 planted artifacts,
  execution tests of the extracted `promote` step shell against stubbed `gh`,
  `docker`, and `sleep`, and structural checks over `release-please.yml` and
  `ci-scripts-tests.yml`. `.github/workflows/ci-scripts-tests.yml` now triggers
  on `.github/workflows/release-please.yml`.
- **Release lines.** Active maintenance branches (such as `release/v1.0.x`) run
  their own frozen `release-please.yml` and need this fix cherry-picked from
  `main`.

## Amendment, 2026-12-09: cosign image signing in CI (#1562, slice 1)

The release gate previously relied on one proof of origin: GitHub's artifact
attestation written by `actions/attest-build-provenance` in `ci.yml`'s `publish`
job. Because the gate should not depend on one feature whose availability can
change, `publish` now also signs the published index digest with cosign and a
key pair. Per the maintainer's 2026-12-09 decision on #1562, there is no
multi-release overlap period: this slice adds signing only (the existing
attestation gate in `release-please.yml` stays unchanged), and a later change
(slice 2) will replace the attestation check in promotion with cosign
verification in one step once the signing keys and committed public keys are in
place.

### What changed

- **Two branch-scoped environments on `publish`.** `publish` now declares
  `environment: { name: ${{ github.ref == 'refs/heads/main' && 'cosign-main' || 'cosign-release' }}, deployment: false }`.
  `cosign-main` admits only `main`, and `cosign-release` admits only
  `release/v*.*.x`, following the same `deployment: false` and selected-branch
  policy pattern as `app-token` (#1131). Pull request runs never reach `publish`
  (`publish.if` excludes `pull_request`), and any `workflow_dispatch` from an
  untrusted branch is rejected by GitHub's environment branch policy before the
  job starts. Both environments MUST be created with their branch policies
  before this workflow change reaches the repository: GitHub's environment
  documentation (`manage-environments.md`) states that running a workflow that
  references a nonexistent environment creates it with no protection rules, and
  does not state that a skipped job avoids creation.
- **No change to job permissions or OIDC attestation checks.** Key-pair signing
  needs no new token permission beyond the job's existing `packages: write`
  (used through `Log in to GHCR`). Adding `environment:` changes the OIDC
  token's `sub` and `environment` claims, but leaves `job_workflow_ref`,
  `repository`, `repository_owner`, `ref`, `sha` and `iss` unchanged. Sigstore
  Fulcio builds the certificate SAN from `job_workflow_ref` and the checked
  extensions from those separate claims (`config/identity/config.yaml` and
  `pkg/identity/ciprovider/principal.go`), and `gh attestation verify` checks
  only the SAN, `SourceRepositoryURI`, `SourceRepositoryOwnerURI`,
  `SourceRepositoryRef`, `SourceRepositoryDigest` and `Issuer`
  (`cli/cli` `pkg/cmd/attestation/verify/policy.go` and
  `pkg/cmd/attestation/verification/extensions.go`). Today's attestation checks
  read neither `sub` nor `DeploymentEnvironment`, so the attestation gate is
  unaffected.
- **Pinned cosign v3.1.6 binary, no third-party Action.** The `Sign the
  published image with cosign` step runs after `Attest the published image's
  build provenance` and before `Record the published digest`. It downloads
  `cosign-linux-amd64` `v3.1.6` directly to `$RUNNER_TEMP/cosign`, checks its
  SHA-256 (`318a99ade4156a0c4113aa983b46c0a0830fa7896a096c63121ee47b610a94c6`)
  with `sha256sum -c -`, and removes the temporary binary and signing config on
  exit. Keeping the download inside the step avoids running a third-party Action
  in a job that holds signing private keys.
- **Cosign v3 bundle format without a public transparency log.** In cosign
  `v3.1.6`, `--new-bundle-format` and `--use-signing-config` default to `true`,
  and `--tlog-upload=false` is deprecated and rejected when
  `--use-signing-config` is active (`cmd/cosign/cli/signcommon/common.go`). The
  step therefore generates an empty signing config with
  `cosign signing-config create --out "$signing_config"`
  (`{"mediaType":"application/vnd.dev.sigstore.signingconfig.v0.2+json","rekorTlogConfig":{},"tsaConfig":{}}`)
  and runs `cosign sign --key env://COSIGN_PRIVATE_KEY --signing-config "$signing_config" --yes -a "commit=$COMMIT_SHA" -a "ref=$SOURCE_REF" "$IMAGE@$DIGEST"`.
  That stores a Sigstore v0.3 bundle (DSSE envelope over an in-toto v1
  statement with predicate type `https://sigstore.dev/cosign/sign/v1`) as an OCI
  1.1 referrer beside the image, with zero Rekor uploads and zero TUF fetches.
  Verification requires **cosign v3** (`cosign verify --key <pub> --insecure-ignore-tlog -a "commit=$COMMIT" -a "ref=$SOURCE_REF" "$IMAGE@$DIGEST"`).
- **Private key input and passphrase.** The key stays in `env://COSIGN_PRIVATE_KEY`
  and never touches disk. `COSIGN_PASSWORD` is passed from the environment's
  secret (passphrase recommended; empty/unset also works without blocking on
  stdin).
- **`commit` and `ref` annotations agree with the attestation.** `COMMIT_SHA`
  comes from `github.sha` (not `steps.target.outputs.sha`) and `SOURCE_REF` from
  `github.ref` (`refs/heads/main` or `refs/heads/release/vX.Y.x`). On `push` and
  same-tip `workflow_dispatch`, `github.sha` equals the built commit; on a
  behind-tip `workflow_dispatch`, both the attestation and the cosign `commit`
  annotation name the branch tip (`github.sha`), so both proofs always agree
  (#1564).
- **Non-blocking rollout before secrets exist.** While slice 1 rolls out, an
  absent `COSIGN_PRIVATE_KEY` prints a `::warning::` naming the environment,
  writes nothing to the registry, and exits 0 so `Record the published digest`
  still runs and releases are never blocked. Once `COSIGN_PRIVATE_KEY` is
  populated, every validation, download, checksum or signing failure exits
  non-zero before `Record the published digest`. Public keys are not committed
  in slice 1; the maintainer generates the key pairs after merge, stores the
  private keys in the two environments, and commits `.github/keys/cosign-main.pub`
  and `.github/keys/cosign-release.pub` before slice 2 lands.
- **Guard tests and release lines.** `.github/scripts/publish-sign.test.mjs`
  (run by `.github/workflows/ci-scripts-tests.yml`) pins `publish`'s exact
  permissions, environment mapping, `deployment: false`, step order, env wiring,
  and executes the extracted sign step against stubbed `curl`, `sha256sum` and
  `cosign`. No hotfix branch is active when this lands (maintainer, 2026-12-09),
  so no cherry-pick is planned; a release line gets signing only when its branch
  carries this workflow change, so any line cut or revived later needs the
  change on its branch before it ships.

## Amendment, 2026-12-11: cosign verification in promotion and attestation removal (#1562, slice 2)

Promotion now relies on the cosign signature in place of GitHub's artifact
attestation. Per the maintainer's 2026-12-09 decision on #1562, the switchover
happens in one step with no multi-release overlap period. Per the maintainer's
2026-12-11 decision, `actions/attest-build-provenance` is removed from `ci.yml`'s
`publish` job in the same change.

### What changed

- **Promotion verifies the cosign signature before retagging.**
  `release-please.yml`'s `promote` job replaces `gh attestation verify` with
  pinned `cosign` `v3.1.6` (downloaded to `$RUNNER_TEMP/cosign`, checked against
  its SHA-256 via `sha256sum -c -` before execution, and removed on exit along
  with its JSON output file). Per the maintainer's 2026-12-11 decision
  ("Refuse and document"), `promote`'s first step (before registry login and
  before any checkout) runs an inline bash check on `WORKFLOW_REF`
  (`${{ github.ref }}`) using no repo files and refuses any dispatch of this
  workflow file from a ref other than `refs/heads/main` or
  `refs/heads/release/vX.Y.x`; this does not protect against a branch that
  changes the workflow file itself, which rests on who may push branches and
  dispatch workflows. `promote` then widens its existing sparse checkout
  (which checks out the commit that triggered the workflow run, i.e. the pushed
  or dispatched branch tip; `RELEASE_SHA` comes from the `target` step, either
  the draft's commit-valued `targetCommitish`, or, when `targetCommitish` is a
  branch name, the supplied SHA (`release-please`'s `sha` output on a push, or
  the operator's `sha` input on a dispatch) with a warning that it cannot be
  cross-checked against the draft) to include `.github/keys/cosign-main.pub`,
  `.github/keys/cosign-release.pub` and `.github/keys/cosign-trusted-root.json`.
  `promote`'s job permissions stay unchanged (`actions: read`, `contents: write`,
  `packages: write`; it never held `attestations: read`).
- **RFC 3161 trusted timestamps and recovery cutoff checker.** Per the
  maintainer's 2026-12-11 decisions (`"Add a timestamp authority now"`,
  `"Sigstore public service (Recommended)"`, `"One PR: hold #1580"`,
  `"Trust releases before a cutoff (Recommended)"`),
  `.github/keys/cosign-trusted-root.json` pins only the Sigstore public RFC 3161
  timestamp service (`https://timestamp.sigstore.dev/api/v1/timestamp`, leaf +
  self-signed root, `validFor.start = 2025-07-04T00:00:00Z`, no transparency log
  or certificate authority). `ci.yml`'s `publish` job sparse-checks out only
  `.github/keys/cosign-trusted-root.json` (with `persist-credentials: false`,
  before `Download the verified images` so downloaded tarballs stay intact),
  generates a signing config naming that TSA with `EXACT:1`, and passes
  `--trusted-root .github/keys/cosign-trusted-root.json` to `cosign sign` (a
  TSA outage fails signing before `Record the published digest`). For
  compromise recovery, `.github/scripts/cosign-cutoff.mjs` verifies a release
  with `cosign verify --use-signed-timestamps`, downloads its Sigstore v0.3
  bundle(s), cryptographically binds the DSSE signature and claims to the
  retired `.pub`, checks the RFC 3161 token with `openssl ts -verify -attime`
  plus exact leaf pinning via `openssl cms -verify -nointern -certfile`, and
  exits 0 only when at least one verified signature on the immutable digest has
  `genTime < cutoff`. Promotion does not call the cutoff checker; deploy gates
  call it during compromise recovery only.
- **Per-line key selection and independent claim checks in `release-line.mjs`.**
  `release-line.mjs` adds `cosign-key <source-ref>` (maps `refs/heads/main` to
  `.github/keys/cosign-main.pub` and `refs/heads/release/vX.Y.x` to
  `.github/keys/cosign-release.pub`, refusing any other ref before cosign is
  downloaded) and `verify-cosign-claims <digest> <release-sha> <source-ref>`.
  `promote` runs `cosign verify --key "$pub_key" --trusted-root "$trusted_root" --use-signed-timestamps --insecure-ignore-tlog -a "commit=$RELEASE_SHA" -a "ref=$SOURCE_REF" "$image@$digest"`
  and then pipes stdout JSON into `verify-cosign-claims`, which requires at
  least one verified payload and requires every returned payload to match
  `critical.image["docker-manifest-digest"]`, `optional.commit` and
  `optional.ref` (Policy A). Because `cosign verify --use-signed-timestamps`
  filters out untimestamped bundles before printing JSON stdout, Policy A stays
  unchanged when one digest carries both an untimestamped and a timestamped
  signature. Checking the JSON claims independently protects
  against `cosign verify` exiting 0 when `-a` flags are absent, and refusing on
  exit code and claims avoids relying on cosign error text. Accepting at least
  one payload (with every payload matching) supports a re-run of `publish`
  signing the same index digest a second time: `sigstore/cosign` `v3.1.6`
  (`cmd/cosign/cli/verify/verify.go`) emits one JSON payload per verified OCI
  1.1 referrer bundle without deduplicating.
- **Release notes and deploy recipe.** `Record the digest and publish the
  release` derives the release's public key with `release-line.mjs cosign-key`
  and prints the `cosign verify` command in the `### Container image` block,
  pointing to `docs/releasing.md, "Deploying"`.
- **Attestation step removed from `ci.yml`, absent-key warning kept.**
  `publish` removes `actions/attest-build-provenance@v4` together with
  `id-token: write` and `attestations: write`, leaving `contents: read` and
  `packages: write`. Per the maintainer's 2026-12-11 decision ("Keep the
  warning"), an absent `COSIGN_PRIVATE_KEY` still prints a warning and exits 0
  so `Record the published digest` runs, while the warning, step summary and
  runbook now state plainly that promotion refuses unsigned images until
  `publish` is re-run with the key present.
- **Cross-workflow cosign pin guard.** `cosign_version` and `cosign_sha256`
  stay inline in `ci.yml` and `release-please.yml` (so `ci.yml`'s `publish` job
  checks out only `.github/keys/cosign-trusted-root.json`).
  `.github/scripts/promote-verify.test.mjs` and `.github/scripts/cosign-cutoff.test.mjs`
  (run by `ci-scripts-tests.yml`, which triggers on `.github/keys/**`) assert
  that both workflows declare the exact same version and SHA-256, check the
  sparse checkout, public keys and trusted root file, test the cutoff checker
  against a runtime `openssl ts` authority, and execute the extracted `promote`
  script through shared `promote-harness.mjs` against stubbed `curl`,
  `sha256sum`, `cosign`, `gh` and `docker`.
- **Known limits.**
  - Versions whose images were published before cosign signing existed (before
    commit `0dbe578d`, [#1570](https://github.com/mforce/cluckwork/pull/1570))
    carry no cosign signature, and images signed before RFC 3161 timestamping
    landed ([#1580](https://github.com/mforce/cluckwork/pull/1580)) carry no
    trusted timestamp. The promotion gate and deploy `cosign verify` recipe
    refuse both.
  - `cosign-release.pub` remains unproven against a real hotfix-line build
    until the first `release/v*.*.x` branch publishes ([#1568](https://github.com/mforce/cluckwork/issues/1568)).
