# Releasing & container images

Releasing has two stages: **CI publishes an image for every merge; you decide when
those become a version.**

> This file is the **how-to**. The **invariants** — what not to break, and why
> each step is shaped the way it is — live in the release section of
> [`.github/AGENTS.md`](../.github/AGENTS.md#releases-and-image-publishing-351); the full internal
> mechanism (promotion, the release-please split, the App token, the commit-body
> parser) is in [`docs/decisions/351-releases.md`](decisions/351-releases.md).

## 1. Merging a PR into `main`

CI builds amd64 and arm64 images on native runners. Each build boots against a throwaway database before CI publishes one two-platform index
under the commit it came from. CI runs no vulnerability scan; a weekly scan of the
published image (`image-scan.yml`) reports afterwards, so a published image is
built and boot-tested, not scanned:

```
ghcr.io/mforce/cluckwork:sha-<commit>
```

That image is deployable immediately. It just doesn't have a version yet.

Meanwhile a bot keeps a **"Release vX.Y.Z" pull request** up to date, accumulating a
`CHANGELOG.md` from the commits since the last release and working out the next
version number.

## 2. Merging the Release PR

That's the release. It drafts a GitHub release with the changelog, **promotes** the
already-published image to a version, and — only once that succeeds — publishes the
release and creates the tag:

```
ghcr.io/mforce/cluckwork:v0.4.0          # same image, now with a version
ghcr.io/mforce/cluckwork@sha256:…        # the index digest — what you deploy
```

Promotion adds a name to an image that already exists in the registry. Nothing is
rebuilt, so the bytes carrying `v0.4.0` are provably the bytes that passed CI.

## What decides the version

**The branch you release from, not the commit types.** Each release bumps one
digit, once, however many PRs it collects:

| Released from | Every release bumps | Example |
|---|---|---|
| `main` | the **middle** digit | `v1.0.0` → `v1.1.0` → `v1.2.0` |
| a hotfix line, `release/vX.Y.x` | the **last** digit | `v1.1.0` → `v1.1.1` |

`release-please-config.json` sets this: `"versioning": "always-bump-minor"` on
`main`, and `"always-bump-patch"` in each hotfix line's own copy (see
[Hotfix releases](#hotfix-releases)). **The first digit moves only by hand**,
with `Release-As: 2.0.0` (see [Forcing a version](#forcing-a-version)). A `!` or a breaking change moves no
digit. PR #1130, which introduced this scheme, merged with
`--body "Release-As: 1.0.0"`, so the next release of `main` was `v1.0.0`.

Commit types still choose the **changelog section**. The **PR title** is always
the squashed commit subject, so it is the changelog line. `feat!:` marks a
breaking change in the changelog and changes no digit. `chore`/`ci`/`build`/`test`/
`style` are hidden from the changelog *text*, and a changelog with no entries
opens no release PR. So merges of only hidden types wait; the release PR
appears with the first visible entry (`feat`, `fix`, `perf`, `refactor`,
`docs`, `deps`), and the branch's strategy then chooses the version. A
`BREAKING CHANGE:` footer does nothing here, because the squash commit has no
body (see [Forcing a version](#forcing-a-version)).

That is not as noisy as it sounds, because the bump lands in the **pending
release PR**, not in a release. Merges accumulate into one proposed version, and
nothing is released until you merge that PR.

Commit-message rules — including the parser trap that silently drops a whole
commit from the changelog — are in
[`CONTRIBUTING.md`](../CONTRIBUTING.md#commit-messages).

### Forcing a version

Use this for the first digit (`Release-As: 2.0.0`), or to answer a Release
workflow error. This repository squash-merges with the PR title as the commit
subject and an empty commit body, so a plain `Release-As:` footer in a branch
commit or in the PR description is dropped.

**Write release-please's commit-override block in the PR description when you
open the PR.** release-please reads the block from the merged PR's description
and parses it in place of the commit's message, so it works whichever way the
PR is merged, web button included:

```text
Empty commit that sets the next version.

BEGIN_COMMIT_OVERRIDE
chore: release X.Y.Z as a patch

Release-As: X.Y.Z
END_COMMIT_OVERRIDE
```

For release-please, everything between the markers **replaces the whole
commit message**, so the block MUST start with the full conventional subject
line, normally the PR title. A malformed block makes release-please drop the
commit entirely, with a green run. The git commit itself is not rewritten and
keeps only its subject, so a cherry-pick of it carries no `Release-As`. Never
write the markers in a PR description unless you mean to replace that PR's
message.

The other option is merge-time text, which works only when that exact merge
command or dialog is used:

```bash
gh pr merge <N> -R mforce/cluckwork --squash --body "Release-As: X.Y.Z"
```

or type `Release-As: X.Y.Z` into the extended description box of the
squash-merge dialog. A plain merge with the web button drops it.

If no PR is waiting to merge, open one holding a single empty `chore:` commit
(`git commit --allow-empty`). A hidden `chore:` commit alone opens no release
PR, but one carrying `Release-As` does: the changelog writer keeps a hidden
commit with that footer.

**If the PR already merged without it** (#1328 did), edit that PR's
description to add the block, then re-run the Release workflow run that the
merge started on the PR's base branch (`main`, or `release/vX.Y.x` for a
hotfix):

```bash
BASE=$(gh pr view <N> -R mforce/cluckwork --json baseRefName --jq .baseRefName)
gh run list -R mforce/cluckwork --workflow release-please.yml --branch "$BASE" --limit 5
gh run rerun <Release run id> -R mforce/cluckwork
gh run watch <Release run id> -R mforce/cluckwork --exit-status &&
  gh pr list -R mforce/cluckwork --base "$BASE" --state open --label 'autorelease: pending' --json number,title
```

`gh run rerun` returns before the run finishes, so wait for it before reading
the title. The release PR's title states the version it now proposes (#1320 moved to
1.1.2 this way). Check that version on every release PR before merging it.

## Deploying

**Deploy by the index digest, never by tag.** Tags can be moved; a digest cannot.
Docker selects the amd64 or arm64 manifest from that index on the target host.
The cosign signature names the index digest, so pass the release's full index
reference to `cosign verify`, even when deploying on arm64. A platform manifest
digest identifies only one child and is not the subject this workflow signs.

Verification requires **cosign v3** (`v3.1.6` or a compatible v3 release),
**Node.js**, and the committed public key for the release's source branch
(`.github/keys/cosign-main.pub` for `main`, or `.github/keys/cosign-release.pub`
for `release/vX.Y.x`). Run the commands below from a checkout of this repository
at a trusted commit (or pass explicit paths to `release-line.mjs` and the `.pub`
file). For a release signed before a key rotation, pass the retired `.pub` kept in
the deploy repo (planned rotation step 6 under
[Cosign signing keys: setup and rotation](#cosign-signing-keys-setup-and-rotation));
for a compromised key, only releases whose digest is named on the deploy repo's
reviewed retired-key list stay trusted (see **Compromise rotation** there). The
deploy repo's `keys/README.md`, section "Rotation", covers retired keys at the
deploy gates.

Two steps, answering two different questions: *which* image, and whether it was
signed by this repo's CI key:

```bash
# 0. cosign needs registry credentials for GHCR. The token needs read access
#    to the package (`read:packages` on a PAT); GHCR authenticates the token
#    and ignores the username, so any username value works.
echo "$GITHUB_TOKEN" | docker login ghcr.io -u x-access-token --password-stdin

# 1. Obtain the index digest (machine-readable; no prose to parse) and resolve
#    the release tag's commit from git rather than trusting image.json alone
gh release download vX.Y.Z -p image.json -R mforce/cluckwork || exit 1
REF=$(jq -r .reference image.json)
DIGEST="${REF##*@}"
COMMIT=$(gh api repos/mforce/cluckwork/commits/vX.Y.Z --jq .sha) || exit 1
[ "$COMMIT" = "$(jq -r .commit image.json)" ] || exit 1

# 2. Verify the cosign signature and check every returned JSON payload against
#    the index digest, commit and source ref. For a hotfix release, use
#    .github/keys/cosign-release.pub and refs/heads/release/vX.Y.x
#    (see "Hotfix releases").
SOURCE_REF="refs/heads/main"
VERIFY_OUT=$(cosign verify \
  --key .github/keys/cosign-main.pub \
  --insecure-ignore-tlog \
  -a "commit=$COMMIT" \
  -a "ref=$SOURCE_REF" \
  "$REF") || exit 1
printf '%s' "$VERIFY_OUT" | node .github/scripts/release-line.mjs \
  verify-cosign-claims "$DIGEST" "$COMMIT" "$SOURCE_REF" || exit 1
```

All four options matter and do **different** jobs:
`--key` binds verification to the branch line's public key (`.github/keys/cosign-main.pub`
or `.github/keys/cosign-release.pub`); `--insecure-ignore-tlog` is required because
CI signs with an empty signing config and uploads nothing to the public transparency
log; `-a "commit=$COMMIT"` binds the signature to the release tag's commit; and
`-a "ref=..."` binds it to `refs/heads/main` (or `refs/heads/release/vX.Y.x` for a
hotfix version, see [Hotfix releases](#hotfix-releases)). Automated gates must
always pass both `-a` flags AND parse `cosign verify`'s JSON stdout to compare
`critical.image["docker-manifest-digest"]`, `optional.commit` and `optional.ref`
(because `cosign verify` without `-a` exits 0 for any image signed by the key, and
its error text on an unsigned image is misleading).

Step 2 is the one that matters, and step 1 cannot substitute for it. Knowing a
digest tells you *what* you are deploying but nothing about *where it came from*:
if someone pushed those bytes by hand, the digest is still a perfectly valid,
perfectly immutable digest. A key signature proves that someone holding the line's
private key signed the digest; the GitHub Actions environment rule (`cosign-main`
or `cosign-release`) limits that key to CI on a trusted branch, and the `commit`
and `ref` annotations are claims by the key holder. Bytes **CI never signed** fail
the check. On `push` and same-tip `workflow_dispatch`, `-a "commit=$COMMIT"`
stops an *older commit's* signed image being substituted; on a behind-tip
`workflow_dispatch` (which requires write access to dispatch), CI sets
`COMMIT_SHA` to `github.sha` (the branch tip), so it signs the older commit's
bytes under the tip commit (see [Cosign signing keys](#cosign-signing-keys-setup-and-rotation)).
Step 3 confirms the release tag resolves to the same verified digest.

That covers a credential that can push to the registry, stops a fork or non-CI
artifact from substituting an older signed digest at promotion time, and stops
a branch writer getting *their own* bytes deployed. Also confirm the tag still
agrees with what you verified:

```bash
# 3. Confirm the release's tag still resolves to the digest you just verified.
#    Compare against $REF, NOT against `jq -r .digest`: `image`, `digest` and
#    `reference` are independent fields of one attacker-writable file, so a
#    rewritten asset can point `.reference` at an old digest while leaving
#    `.digest` matching the tag — and a check reading `.digest` would pass while
#    you deploy the old one. $REF is what step 2 verified and what you deploy.
TAGGED=$(docker buildx imagetools inspect ghcr.io/mforce/cluckwork:vX.Y.Z \
  --format '{{json .Manifest.Digest}}' | tr -d '"') || exit 1
[ "$TAGGED" = "$DIGEST" ] || exit 1
```

Step 3 catches an asset rewritten on its own. It does **not** catch someone who
can also push to the registry and move the tag to match, and it says nothing
about a change merged to `main` or to a release branch. **Read the deploy bullet in
[`.github/AGENTS.md`](../.github/AGENTS.md#releases-and-image-publishing-351) before relying on
any of this**: it is the canonical statement of what each step does and does not
prove, and of why each flag is required.

The digest also appears at the bottom of the release notes, for humans.
Deployment configuration itself lives in the separate deploy repo, not here.

**Releases cut before cosign signing existed cannot pass step 2.** Images published
before the first signed `main` build (`0dbe578d`, #1570) carry no cosign signature,
so `cosign verify` refuses them and the current promotion gate refuses any repair
or re-promotion of those versions. (`v0.0.1` also predates `image.json`, so step 1
404s on it as well.)

### Cosign signing keys: setup and rotation

CI uses two separate cosign key pairs: `cosign-main` signs builds from `main`,
and `cosign-release` is shared by all `release/v*.*.x` branches. The key
separates `main` from the release branches, and the signed `ref` annotation
names the particular branch (`refs/heads/main` or `refs/heads/release/vX.Y.x`).
The signed `commit` annotation records `github.sha`, which equals the built
commit on `push` and same-tip `workflow_dispatch`, and names the branch tip on
a behind-tip dispatch (matching promotion's artifact check and commit check). Each private
key lives only in its own GitHub Actions environment, never as a repository
secret:

- `cosign-main`: *Deployment branches and tags* set to *Selected branches and
  tags* with one rule, `main`.
- `cosign-release`: *Deployment branches and tags* set to *Selected branches
  and tags* with one rule, `release/v*.*.x`.

Initial setup happens in two stages:

**Stage 1: Before the first push of the workflow change:** create both
environments (`cosign-main` and `cosign-release`), empty, with their branch
rules above. GitHub's documentation states that running a workflow that
references a nonexistent environment creates that environment with no
protection rules (without exempting skipped jobs). While `COSIGN_PRIVATE_KEY`
is absent, `publish` pushes the commit tag (`:sha-<commit>`) before the sign
step, skips signing with a warning (adding no signature), and still uploads
`published-digest-<sha>`. Promotion and the deploy recipe refuse any digest
with no matching signature until a `publish` re-run signs it with the key
present (see [When a release goes wrong](#when-a-release-goes-wrong)).

**Stage 2: After the merge (run key generation locally outside the repository,
with `umask 077`):**

```bash
# Generate each key pair with cosign v3 (use a strong passphrase for each key;
# the workflow also accepts an empty passphrase if COSIGN_PASSWORD is unset).
cosign generate-key-pair --output-key-prefix cosign-main
cosign generate-key-pair --output-key-prefix cosign-release
```

In each environment, store `COSIGN_PASSWORD` **first** and `COSIGN_PRIVATE_KEY`
**second**, so a publish run that starts between the two writes does not find
an encrypted key without its passphrase:

1. In `cosign-main`, store the passphrase as `COSIGN_PASSWORD`, then store
   `cosign-main.key` as `COSIGN_PRIVATE_KEY`.
2. In `cosign-release`, store the passphrase as `COSIGN_PASSWORD`, then store
   `cosign-release.key` as `COSIGN_PRIVATE_KEY`.
3. Back up the encrypted `.key` files and passphrases in your offline secret
   store, then delete both `.key` files from local disk. Never commit a `.key`
   file.
4. Commit `cosign-main.pub` to `.github/keys/cosign-main.pub` and
   `cosign-release.pub` to `.github/keys/cosign-release.pub`. Promotion reads
   those public keys from the workflow's own ref checkout.
5. Watch the next push to `main` in CI confirm `Sign the published image with
   cosign` succeeds, then verify **that run's** image (never an earlier image,
   so an older build is not mistaken for proof) with the `cosign verify`
   command above: set `COMMIT` to that push run's head SHA, leave `SOURCE_REF`
   at `refs/heads/main`, build `REF` (`ghcr.io/mforce/cluckwork@<digest>`)
   from the digest inside that run's `published-digest-<sha>` artifact
   (`published-digest.txt`), and set `DIGEST="${REF##*@}"`.

**Planned rotation (one line at a time, e.g. `main` or `release`):**

1. Finish promoting any open draft release on the target line and wait for
   in-progress CI runs on that line to finish. Pause merges to the target line
   during the swap.
2. Generate a replacement key pair locally with `cosign generate-key-pair`
   (with `umask 077`).
3. Replace `COSIGN_PRIVATE_KEY` and `COSIGN_PASSWORD` in the target environment
   (`cosign-main` or `cosign-release`). Back up the replacement encrypted `.key`
   file and its passphrase in your offline secret store, then delete the `.key`
   file from local disk. Any `publish` run that starts between the two secret
   writes while the stored key and passphrase do not match fails at the sign
   step after `publish` has already pushed `:sha-<commit>`; see
   [If `publish` failed at the signing step](#failed-signing) to recover once
   both secrets are stored.
4. Immediately open and merge pull requests that replace the rotated `.pub`
   file (`.github/keys/cosign-main.pub` or `.github/keys/cosign-release.pub`)
   on **every branch that may run promotion**: `main` and **every existing
   `release/vX.Y.x` branch**. Promotion reads both public keys from the branch
   the workflow runs on, and the refusal step admits any existing
   `release/vX.Y.x` branch without matching it to the release's own line, so
   leaving an older copy of either key on any existing release branch leaves it
   trusting the retired key or refusing the new one.
   - **Refusal window:** between step 3 and merging the new `.pub` on the branch
     that promotes a release, CI signs new images with the new key while
     promotion still checks the old `.pub`, so promotion refuses those images
     until the new `.pub` lands on that branch.
   - **Unpromoted images signed with the old key:** after the new `.pub` merges,
     promotion refuses any unpromoted image (including an open draft or repair)
     signed with the old key. Re-publish that commit (re-run `publish` within
     the 1-day `runtime-image-*` window, or rebuild with **Re-run all jobs**) so
     it receives a signature from the new key before promoting. Because the
     earlier attempt already uploaded `published-digest-<sha>`, follow the
     digest check and unverified re-run caveat in
     [When a release goes wrong](#when-a-release-goes-wrong) before dispatching
     Release.
5. Run the `cosign verify` step 2 block above by hand against the next push
   run's own image on each rotated branch: set `COMMIT` to that run's head SHA,
   `REF` to `ghcr.io/mforce/cluckwork@<digest>` from that run's
   `published-digest-<sha>` artifact, and `DIGEST="${REF##*@}"`; in the step 2
   block, edit the `SOURCE_REF=` line to that branch's ref (`refs/heads/main`
   or `refs/heads/release/vX.Y.x`) and pass that line's new `.pub` file as
   `--key`, so an earlier image is not mistaken for proof.
6. Update the deploy repo's copy of the public key (keep the retired `.pub` in
   the deploy repo only as long as you still deploy earlier releases signed with
   it).

**Compromise rotation:**

1. Generate a replacement key pair locally with `cosign generate-key-pair`
   (with `umask 077`).
2. Replace `COSIGN_PRIVATE_KEY` and `COSIGN_PASSWORD` in the target
   environment immediately without waiting for in-progress CI runs to drain.
   Any `publish` run that fails at signing between the two secret writes has
   already pushed `:sha-<commit>`; see
   [If `publish` failed at the signing step](#failed-signing) to recover once
   both secrets are stored.
3. Back up the replacement encrypted `.key` file and its passphrase in your
   offline secret store, then delete the `.key` file from local disk.
4. Commit the replacement `.pub` file (whether main or release) on `main`
   and **every existing `release/vX.Y.x` branch**.
5. Update the deploy repo with the replacement `.pub` file, keeping the
   retired `.pub` in the deploy repo only as long as you still deploy or roll
   back to releases listed on its reviewed retired-key list.
6. Cancel every queued or running **Release** run triggered before the key
   update landed (each run checks out its triggering commit and
   `cancel-in-progress: false` lets it finish under the old key).
7. Rebuild any unpromoted commit signed with the compromised key, then
   promote from a **Release** run triggered after the update (by push or by
   dispatch); those runs refuse any unpromoted image signed with the old key
   until it is re-published with the new key.

After a compromise, a release signed with the compromised key is unverified
unless the deploy repo's reviewed retired-key list names its digest; cosign
signatures here carry no timestamp and nothing is uploaded to a public
transparency log. That list is written and reviewed in the deploy repo at
rotation and holds only releases approved before a UTC cutoff time that the
maintainer sets, which must be earlier than the theft of the key and earlier
than the compromise of any credential that can write a release asset in this
repository or an approved row in the deploy repo. Anything approved before the
cutoff is trusted, so a theft earlier than believed lets an attacker's release
pass; see `keys/README.md`, section "Rotation", in the deploy repo for the
rotation and list procedure. A production release that is not on the list is
unverified.

**Optional cross-check (manual):** before adding a release `vX.Y.Z` to that
list, the maintainer may run this optional check by hand on a workstation. It
verifies GitHub's release record for `vX.Y.Z` and the downloaded `image.json`:
non-draft status, exactly one asset named `image.json`, uploaded by
`github-actions[bot]`, pre-cutoff timestamps, matching file SHA-256, and a
single JSON object binding the release's tag, repository, image, digest and
reference. It requires Bash, coreutils (`sha256sum`, `mktemp`, `cut`, `rm`),
`gh` with read access to this repository's releases, and a `jq` build with the
date functions the block uses (`strptime`, `mktime`, `gmtime`, `strftime`) and
`test` (run with GNU Bash 5.3.9, uutils coreutils 0.10.0, `gh` 2.106.1, and
`jq` 1.8.1).

The block exits non-zero on the first failure, refuses any missing or `null`
value in the fields it checks, and on a pass prints `PASS <tag> <reference>`;
compare the printed digest with the row you add to the deploy repo's list, and
treat any non-zero exit as a refusal (a refusal can print nothing). GitHub's
REST API returns fixed-width 20-character UTC timestamps
(`YYYY-MM-DDTHH:MM:SSZ`), so after `jq` validates that exact format and checks
the calendar round-trip on `CUTOFF` and every API timestamp, string comparison
(`<`) matches chronological order in UTC:

```bash
TAG="vX.Y.Z"
CUTOFF="YYYY-MM-DDTHH:MM:SSZ" # UTC cutoff set by the maintainer; see the rule above

(
  set -euo pipefail
  TMP=$(mktemp -d)
  trap 'rm -rf "$TMP"' EXIT

  # 1. Check GitHub's release record.
  RELEASE_JSON=$(gh api "repos/mforce/cluckwork/releases/tags/$TAG")
  ASSET_DIGEST=$(printf '%s' "$RELEASE_JSON" | jq -er --arg tag "$TAG" --arg cutoff "$CUTOFF" '
    def utc:
      type == "string"
      and test("\\A[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z\\z")
      and ((strptime("%Y-%m-%dT%H:%M:%SZ") | mktime | gmtime | strftime("%Y-%m-%dT%H:%M:%SZ")) == .);
    ([.assets[] | select(.name == "image.json")]) as $assets
    | select(
        ($cutoff | utc)
        and .tag_name == $tag
        and .draft == false
        and (.published_at | utc and . < $cutoff)
        and ($assets | length == 1)
      )
    | $assets[0]
    | select(
        .uploader.login == "github-actions[bot]"
        and (.created_at | utc and . < $cutoff)
        and (.updated_at | utc and . < $cutoff)
        and (.digest | type == "string" and test("\\Asha256:[0-9a-f]{64}\\z"))
      )
    | .digest
  ')

  # 2. Download image.json, check its SHA-256 against GitHub's asset digest,
  #    and require a single JSON object binding tag, repository, image, digest
  #    and reference.
  gh release download "$TAG" -p image.json -R mforce/cluckwork -D "$TMP"
  FILE_DIGEST="sha256:$(sha256sum "$TMP/image.json" | cut -d ' ' -f1)"
  [ "$FILE_DIGEST" = "$ASSET_DIGEST" ]
  VERIFIED_REF=$(jq -ser --arg tag "$TAG" '
    select(length == 1 and (.[0] | type == "object"))
    | .[0]
    | select(
        .tag == $tag
        and .repository == "mforce/cluckwork"
        and .image == "ghcr.io/mforce/cluckwork"
        and (.digest | type == "string" and test("\\Asha256:[0-9a-f]{64}\\z"))
        and .reference == (.image + "@" + .digest)
      )
    | .reference
  ' "$TMP/image.json")
  printf 'PASS %s %s\n' "$TAG" "$VERIFIED_REF"
)
```

A pass shows that GitHub recorded this non-draft release and this `image.json`
before the cutoff, uploaded by `github-actions[bot]`, under this version
(binding `tag_name` and `.tag` stops an old release renamed to a newer version
from passing). It does not show anything about a theft earlier than the cutoff,
and it rests on GitHub's API records and on the security of the accounts that
can write releases. A signature made with a stolen key is not evidence after
the theft.

## Hotfix releases

A hotfix ships a fix on top of an earlier release without releasing everything
merged to `main` since. It goes through a **maintenance branch**,
`release/vX.Y.x`, one per minor line: `release/v1.2.x` carries `v1.2.1`,
`v1.2.2` and so on after `main` released `v1.2.0`. Releases from it take the
same draft, promote and publish path as `main`. The steps below use
`release/v0.1.x` from `v0.1.5` as their worked example.

1. **Create the two release rulesets before the first `release/` branch
   exists.** Both are branch rulesets with enforcement *Active*, targeting
   `release/v*.*.x`:

   - **Release lines.** Rules: *Require a pull request before merging*,
     *Block force pushes* and *Restrict deletions*. The bypass list is empty,
     so admins also change the branch only through a pull request.
   - **Release line creation.** Rule: *Restrict creations*. Only the
     *Repository admin* role is on its bypass list, so an admin can cut the
     branch.

   Promotion reads the branch's active rules (`rules/branches/<branch>`) and
   refuses unless creation, force pushes and direct pushes are all
   restricted. `branches/<branch>`'s `protected` field is not enough, because
   any matching rule sets it. A `release/vX.Y.x` name that existed before the
   rulesets is permanently untrusted as a cosign `ref`. Anyone with push
   access could have run their own `ci.yml` on it and kept images signed for
   that ref, and deleting the branch withdraws none of those signatures. So
   that minor line cannot be hotfixed through this flow; ship the fix from
   `main` instead. No `release/` ref existed when hotfix support was added.
2. **Cut the branch from the release tag.** For a fix on top of `v0.1.5`, as a
   repository admin, the only role on the creation ruleset's bypass list:

   ```bash
   gh api repos/mforce/cluckwork/git/refs -f ref=refs/heads/release/v0.1.x \
     -f sha="$(gh api repos/mforce/cluckwork/commits/v0.1.5 --jq .sha)"
   ```

   A branch runs the `ci.yml` and `release-please.yml` it carries, not
   `main`'s. If the tag already has hotfix support, CI runs on this first push
   but publishes nothing: the commit is the release's own, and `main` already
   published it. If the tag predates hotfix support, as `v0.1.5` does, its
   workflows are main-only and nothing runs on the branch at all until step 3.
3. **Set up the line in its first pull request.** Every line's first PR into
   the branch sets `"versioning": "always-bump-patch"` on the `.` package in
   the branch's `release-please-config.json`. Without it the line proposes the
   next minor, as `main` does, and the Release workflow refuses the proposal.

   Before step 4, the branch MUST carry all three of:
   - the cosign signing change in `.github/workflows/ci.yml` (`Sign the
     published image with cosign`),
   - both public keys (`.github/keys/cosign-main.pub` and
     `.github/keys/cosign-release.pub`), byte-identical to `origin/main` at the
     time the branch is cut (regardless of the tag's history, so a tag predating
     a key rotation cannot reintroduce a retired key), and
   - the cosign promotion verification change in
     `.github/workflows/release-please.yml` and
     `.github/scripts/release-line.mjs` (`verify-cosign-claims`, without
     `gh attestation verify`).

   Bring any missing hotfix, signing, key-rotation, or promotion changes onto
   the branch as commits (cherry-pick or merge) in this setup PR, and confirm
   the setup PR passes CI before moving to step 4. The command below checks only
   that both key files match `origin/main`, the signing step name is in `ci.yml`,
   `verify-cosign-claims` is in `release-please.yml` and `release-line.mjs`, and
   `gh attestation verify` is absent from `release-please.yml`; it does not
   replace a green CI run on the setup PR:

   ```bash
   git fetch origin main release/v0.1.x
   git switch -c setup-release-line origin/release/v0.1.x
   # cherry-pick or merge missing hotfix, signing, key, and promotion commits
   # from origin/main, set "versioning": "always-bump-patch", then check:
   git diff --exit-code origin/main -- .github/keys/ \
     && test -f .github/keys/cosign-main.pub \
     && test -f .github/keys/cosign-release.pub \
     && grep -q 'Sign the published image with cosign' .github/workflows/ci.yml \
     && grep -q 'verify-cosign-claims' .github/workflows/release-please.yml \
     && grep -q 'verify-cosign-claims' .github/scripts/release-line.mjs \
     && ! grep -q 'gh attestation verify' .github/workflows/release-please.yml
   ```

   Open it against `release/v0.1.x`. It gets CI because a pull request run
   reads the workflow definitions from the PR's merge commit, which carries
   the new triggers. Merging it is the branch's first push that runs CI and
   publishes a signed image. If cherry-picking conflicts, resolve it so the
   branch's `ci.yml` and `release-please.yml` carry the hotfix-line triggers
   (`release/v*.*.x`), the publish and signing steps, the step that derives the
   source ref, and the cosign promotion check, and so
   `.github/scripts/release-line.mjs` and `.github/keys/*.pub` exist. If the
   hotfix commit brings `"always-bump-minor"` and a `Release-As: 1.0.0` line in
   its message, set `always-bump-patch` anyway, and squash-merge so that
   message stays off the branch. Do not cherry-pick the fix itself before this
   PR merges: it would get no CI and no image. Titled `chore:`, this PR opens
   no release PR, because hidden types make no changelog entry; the line's
   release PR appears once step 4's `fix:` merges.
4. **Cherry-pick the fix through a pull request.** Branch off
   `release/v0.1.x`, `git cherry-pick -x <sha>` the fix as it landed on `main`,
   and open the PR against `release/v0.1.x`. CI runs on it as on any PR, and
   the PR title is the release note.
5. **Merge the release PR on that branch.** release-please keeps a separate
   "Release v0.1.6" PR whose base is `release/v0.1.x`. Merging it drafts
   `v0.1.6` at that branch's commit, promotes the image the branch's CI
   published, and publishes the release.
6. **Verify the deploy against the release key and branch ref.** In step 2 of
   [Deploying](#deploying), set `SOURCE_REF="refs/heads/release/v0.1.x"` and
   pass `--key .github/keys/cosign-release.pub`; edit nothing else.
   Derive the ref from the version you are deploying (`v0.1.6` belongs to
   `release/v0.1.x`). Do not copy it from `image.json`, which is writable. The
   release notes print the key and ref promotion verified, for humans. The deploy
   repo (cluckwork-deploy) must accept that key and ref for a hotfix version;
   this repo does not change it.

**When the Release workflow refuses a proposal.** It checks each release PR's
proposed version before anyone merges it. On a hotfix line it refuses a
version outside that line's `X.Y.x`: the branch's config is not
`always-bump-patch`, or a `Release-As` reached the branch. On any branch it
refuses a version that is already tagged or released. `main` and the hotfix
lines bump different digits, so that happens only when a `Release-As` named a
taken version. Each error names the version to force; force it as in
[Forcing a version](#forcing-a-version).

A **CI repair dispatch** for a hotfix commit must run from its release branch,
for the same reason a repair for a `main` commit must run from `main`.

A release branch keeps its own frozen copies of `ci.yml` and
`release-please.yml`. A later fix to `main`'s workflows, security fixes
included, reaches a live hotfix line only when it is cherry-picked there. A
release line gets cosign signing only when its branch carries this workflow
change, so a line that is cut or revived later needs the change on its branch
before it ships.

## Notes

- **Pull requests publish nothing.** The publish job only runs on `main` and
  `release/` branches.
- **No version files to edit.** `version.txt` and `.release-please-manifest.json` are
  machine-maintained — editing them by hand desynchronises the bot from reality.
- **The Release PR is built and tested like any other PR.** It's opened with a
  GitHub App token rather than the default Actions token, which matters twice.
  The default token can't open a PR at all unless the repo turns on a setting
  that lifts that restriction for *every* workflow — so instead, opening PRs
  stays behind a credential a job has to ask for by name. And PRs opened by the
  default token get no CI run, so you'd only see a problem after merging rather
  than before. (The released image is verified either way: promotion refuses to
  run unless CI recorded a digest for that commit.)
- **The release App force-pushes its own branch.** Every Release run that
  changes a release PR rewrites and force-pushes that PR's branch,
  `release-please--branches--<target>--components--cluckwork`
  (`release-please--branches--main--components--cluckwork` for `main`). That
  is expected. It never pushes `main` or a `release/` branch.

## When a release goes wrong

- **A release that can't find its image never goes public.** It stays a draft, and
  GitHub doesn't create the tag for a draft — so you get no version pointing at a
  missing image. To finish it: Actions → **Release** → *Run workflow*, selecting
  `main` (for a normal release) or the release's own `release/vX.Y.x` branch
  (for a hotfix release) in *Use workflow from*, with the tag. Promotion refuses
  a tag ref and any branch outside `main` and `release/vX.Y.x`; it does not
  check that the dispatched branch is the release's own line, so choose the
  right line yourself.
- **If a commit was never built at all**, run Actions → **CI** → *Run workflow* with
  that commit's sha first, then the Release step above. This happens when a commit
  message contains `[skip ci]` (GitHub matches it anywhere in the message, so it can
  arrive via a changelog entry) — no run is created, so there is nothing to re-run.
  The dispatch only accepts commits already on the branch it runs from, and
  **must itself be run from `main`** (the default branch in the *Run workflow*
  dropdown), or from the release branch for a hotfix commit, **before the next
  merge lands on that branch** (while the branch tip is still the release commit).
  The sha you type names the commit to build, but a `workflow_dispatch` cosign
  signature records `github.sha` and `github.ref` (the dispatched branch's tip
  and ref) in its `commit` and `ref` annotations, so an image dispatched from
  any other branch or after a later commit has landed fails both promotion and
  deploy verification.
- **If `publish` ran while `COSIGN_PRIVATE_KEY` was absent**, `publish` pushed
  the commit tag (`:sha-<commit>`) before the sign step, skipped signing with a
  warning and exited 0 (adding no signature), and still uploaded
  `published-digest-<sha>` (so **Re-run failed jobs** does not apply). Unless an
  earlier attempt or another eligible run of the same commit already signed that
  digest, promotion and the deploy recipe refuse it until the key is stored and
  a new `publish` attempt signs it:
  1. Within the 1-day `runtime-image-*` artifact window, re-run only the
     `publish` job (`gh run rerun --job <publish-job-id>` or the re-run icon
     next to `publish` in the Actions UI). `publish` reloads the image
     tarballs, pushes the child manifests again, and computes the index digest
     from that run's results without comparing it to attempt 1's digest. After
     that window, while the run can still be re-run (available for 30 days),
     use **Re-run all jobs** on the original run to rebuild the image, then
     continue at step 2. When the original run can no longer be re-run, use
     **Re-run all jobs** on another CI run for the release commit on its line
     that can still be re-run, if one exists, then continue at step 2;
     otherwise, if the release commit is still the tip of its branch, dispatch
     a fresh **CI** run as the `[skip ci]` bullet above describes, then
     continue at step 2; the late-repair known limit below applies only once
     another commit has landed on that branch and no CI run for the release
     commit can be re-run.
  2. Confirm that the `Sign the published image with cosign` step ran and
     signed (without the `COSIGN_PRIVATE_KEY is not configured` skip warning),
     then read the signed digest from that attempt's `Publish the commit image`
     log or step summary (that step prints its digest before `Sign` runs, so
     the same value appears even when signing failed or skipped).
  3. Before dispatching **Release**, check the `published-digest-<sha>`
     artifact on every eligible CI run for that commit SHA (a `push` or
     `workflow_dispatch` run of `.github/workflows/ci.yml` in this repo, not a
     fork, whose head branch is the release's line and whose head SHA is the
     release commit, with an unexpired `published-digest-<sha>` artifact). List
     every unexpired artifact (artifact ID, run ID, branch, SHA) without
     truncation via
     `gh api --paginate 'repos/mforce/cluckwork/actions/artifacts?name=published-digest-<sha>&per_page=100' --jq '.artifacts[] | select(.expired == false) | [.id,.workflow_run.id,.workflow_run.head_branch,.workflow_run.head_sha] | @tsv'`,
     and verify each listed run's event, workflow path, branch, SHA and head
     repo with
     `gh api repos/mforce/cluckwork/actions/runs/<run-id> --jq '[.id,.event,.path,.head_branch,.head_sha,.head_repository.full_name] | @tsv'`.
     Start each pass through this step with a new empty `<dir>`, download each
     eligible run's artifact into its own directory so `published-digest.txt`
     does not collide
     (`gh run download <run-id> -R mforce/cluckwork -n published-digest-<sha> --dir <dir>/<run-id>`),
     compare each `<dir>/<run-id>/published-digest.txt` against the signed
     digest from step 2, and proceed only when at least one eligible run has a
     matching artifact and every eligible artifact matches. After dispatching
     **Release**, confirm the run ID reported in the promotion log
     (`CI run <id> recorded a digest for ...`).
  4. If step 3 does not pass:
     1. **Delete conflicts first.** If any eligible run's
        `published-digest-<sha>` artifact differs from the signed digest,
        delete each such artifact using its artifact ID from step 3
        (`gh api -X DELETE repos/mforce/cluckwork/actions/artifacts/<artifact-id>`).
        Do not re-run anything yet.
     2. **Check again.** Repeat step 3. If at least one eligible run now has
        an artifact that matches the signed digest and none differs, step 3
        passes: dispatch **Release** (no re-run is needed).
     3. **Only when no eligible artifact is left** (zero eligible artifacts
        existed, for example because the upload failed, so there is nothing to
        delete; or every one was deleted in sub-step 1), obtain one by ONE of:
        - re-running only `publish` on the run whose attempt signed the
          signed digest, within the 1-day `runtime-image-*` window;
        - using **Re-run all jobs** on that run (available for 30 days), which
          rebuilds the image and can produce a different digest; or
        - dispatching a fresh **CI** run, possible only while the release
          commit is still the tip of its branch (see the `[skip ci]` bullet
          above).

        Then repeat step 2 on that run (its signed digest is now the one to
        compare against) and step 3.
  - **Unverified on GitHub Actions re-runs:** `actions/upload-artifact@v7`
    leaves `overwrite` at its default (`false`,
    [`action.yml`](https://github.com/actions/upload-artifact/blob/v7/action.yml)),
    its bundled `@actions/artifact` 6.3.1 client notes duplicate artifact names
    across re-runs
    ([`client.d.ts`](https://unpkg.com/@actions/artifact@6.3.1/lib/internal/client.d.ts)),
    and `gh run download` takes the first non-expired match by name without
    binding to a run attempt
    ([`download.go`](https://github.com/cli/cli/blob/v2.107.0/pkg/cmd/run/download/download.go#L155-L169)).
    GitHub's re-run documentation does not settle whether a second attempt of
    the same run replaces, duplicates or conflicts on `published-digest-<sha>`
    when attempt 1 already uploaded it. This same caveat applies whenever
    **Re-run all jobs** is used on a run whose earlier attempt already uploaded
    `published-digest-<sha>`: follow steps 2–4 above before promoting.
- <a id="failed-signing"></a>**If `publish` failed at the signing step**,
  `publish` had already pushed `:sha-<commit>` before the signing step ran.
  Because the signing step failed and `Record the published digest` runs after
  it, this attempt added no signature and uploaded no `published-digest-<sha>`
  artifact (an earlier attempt or another eligible run of the same commit can
  still have signed the digest and uploaded an artifact already; promotion and
  the deploy recipe refuse any digest with no matching signature). To recover,
  re-run only `publish` within the 1-day `runtime-image-*` window to sign the
  digest that attempt computes, or use **Re-run all jobs** to rebuild the image
  and sign the new build. After the retry has signed, follow steps 2–4 of the
  absent-key bullet above before dispatching **Release**; they check the
  `published-digest-<sha>` artifact of every eligible run.
- **If the release commit's own CI run failed**, use **Re-run all jobs** on that
  run — it keeps the original `GITHUB_SHA` and `GITHUB_REF` even after later
  commits land on the branch (available for 30 days) and rebuilds the image at
  the release commit. **Re-run failed jobs** works for a failed `publish` job
  only within one day, while the `image` job's hand-off artifacts still exist.
  After the retry has signed, follow steps 2–4 of the absent-key bullet above
  before dispatching **Release**.
- **Known limit (pre-signing versions):** a version whose image was published
  before cosign signing existed (before commit `0dbe578d`, #1570) carries no
  cosign signature. The promotion gate refuses any repair or re-promotion of
  such a version.
- **Known limit — late repair with no re-runnable CI run:** once another commit has
  landed on that branch and no CI run for the release commit can be re-run (for
  example a `[skip ci]` commit that never created a run), there is **no supported
  recovery yet**. Promotion refuses a late repair dispatch, and the unpublished
  draft remains in place and blocks the next release PR.
- **If the `migrate` job fails with SQL state `23514`**, existing rows break a
  constraint the release adds. The migration repaired and recorded nothing, so
  stop the deploy and follow that constraint's remediation rather than editing
  rows to fit. For `CK_AspNetUsers_CredentialEpoch` (#1031), run the preflight
  query in
  [`364-credential-epoch-revocation.md`](decisions/364-credential-epoch-revocation.md#the-stored-epoch-floor-1031)
  before deploying; setting a bad row to 1 revives outstanding credentials.
