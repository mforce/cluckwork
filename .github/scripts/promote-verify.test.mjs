// Self-tests for release-please.yml's `promote` cosign verification gate,
// workflow-ref refusal, strict step/checkout/env guards, release-notes recipe,
// and cross-workflow cosign pin (#1562).
// Run with `node --test .github/scripts/promote-verify.test.mjs`.

import test from "node:test";
import assert from "node:assert/strict";
import { createHash, createPublicKey, generateKeyPairSync, X509Certificate } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { cosignPublicKeyPath, trustedSourceBranch, verifyCosignPayloads } from "./release-line.mjs";
import {
  extractJobBlockScalar,
  extractJobMapping,
  extractJobPermissions,
  extractJobTopLevelKeys,
  extractStepMapping,
  extractStepRunScript,
  extractSteps,
  extractStepTopLevelKeys,
  extractTriggerPathBlocks,
  LITERAL_BLOCK_SCALAR,
  splitWorkflowJobs,
  stripShellComments,
} from "./workflow-yaml.mjs";
import { PINNED_COSIGN_SHA256, PINNED_COSIGN_VERSION } from "./cosign-test-stubs.mjs";
import {
  assertNoForbiddenToolCalls,
  assertVerifyAndRetag,
  baseArtifact,
  baseRun,
  OTHER_SHA,
  RELEASE_SHA,
  REPO,
  runDeriveStep,
  runPromoteStep,
  runRecordStep,
  runResolveStep,
  runWorkflowRefStep,
  VALID_DIGEST,
  validCosignPayload,
} from "./promote-harness.mjs";

const CLI = fileURLToPath(new URL("./release-line.mjs", import.meta.url));
const OTHER_DIGEST = `sha256:${"b".repeat(64)}`;
const ALT_DIGEST = `sha256:${"c".repeat(64)}`;
const PUBLIC_KEY_PEM = /^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+\r?\n-----END PUBLIC KEY-----$/;

const EXPECTED_PROMOTE_IF = [
  "always() && (",
  "  needs.release-please.outputs.release_created == 'true'",
  "  || github.event_name == 'workflow_dispatch'",
  ")",
].join("\n");

const EXPECTED_PROMOTE_STEPS = [
  {
    name: "Refuse a dispatch from an unsupported ref",
    keys: ["env", "name", "run"],
    runKind: "literal",
    env: new Map([["WORKFLOW_REF", "${{ github.ref }}"]]),
  },
  {
    name: "Log in to GHCR",
    keys: ["env", "name", "run"],
    runKind: "single",
    env: new Map([["GHCR_TOKEN", "${{ secrets.GITHUB_TOKEN }}"]]),
  },
  {
    name: "Resolve the release to promote",
    id: "target",
    keys: ["env", "id", "name", "run"],
    runKind: "literal",
    env: new Map([
      ["GH_TOKEN", "${{ github.token }}"],
      ["PUSH_TAG", "${{ needs.release-please.outputs.tag_name }}"],
      ["PUSH_SHA", "${{ needs.release-please.outputs.sha }}"],
      ["INPUT_TAG", "${{ inputs.tag }}"],
      ["INPUT_SHA", "${{ inputs.sha }}"],
    ]),
  },
  {
    name: "Check out the release-line decisions and cosign public keys",
    keys: ["name", "uses", "with"],
    uses: "actions/checkout@v7",
  },
  {
    name: "Derive the ref the image must have been built on",
    id: "source",
    keys: ["env", "id", "name", "run"],
    runKind: "literal",
    env: new Map([
      ["GH_TOKEN", "${{ github.token }}"],
      ["TAG", "${{ steps.target.outputs.tag }}"],
      ["RELEASE_SHA", "${{ steps.target.outputs.sha }}"],
    ]),
  },
  {
    name: "Promote the commit image to the version tag",
    id: "promote",
    keys: ["env", "id", "name", "run"],
    runKind: "literal",
    env: new Map([
      ["GH_TOKEN", "${{ github.token }}"],
      ["TAG", "${{ steps.target.outputs.tag }}"],
      ["RELEASE_SHA", "${{ steps.target.outputs.sha }}"],
      ["SOURCE_REF", "${{ steps.source.outputs.ref }}"],
      ["REPO_ID", "${{ github.repository_id }}"],
    ]),
  },
  {
    name: "Record the digest and publish the release",
    keys: ["env", "name", "run"],
    runKind: "literal",
    env: new Map([
      ["GH_TOKEN", "${{ github.token }}"],
      ["TAG", "${{ steps.target.outputs.tag }}"],
      ["RELEASE_SHA", "${{ steps.target.outputs.sha }}"],
      ["IMAGE", "${{ steps.promote.outputs.image }}"],
      ["DIGEST", "${{ steps.promote.outputs.digest }}"],
      ["SOURCE_REF", "${{ steps.source.outputs.ref }}"],
    ]),
  },
  { name: "Log out of GHCR", keys: ["if", "name", "run"], ifExpr: "always()", runKind: "single" },
];

function runCli(args, stdin = "") {
  return spawnSync(process.execPath, [CLI, ...args], { input: stdin, encoding: "utf8" });
}

function parsePublicKeyPem(pem, label) {
  const trimmed = pem.trim();
  assert.ok(PUBLIC_KEY_PEM.test(trimmed), `${label} is not a single PUBLIC KEY PEM block`);
  try {
    return createPublicKey(trimmed).export({ type: "spki", format: "der" });
  } catch {
    assert.fail(`${label} is not a valid SPKI public key`);
  }
}

test("extracted inline workflow-ref step runs without repo files and agrees with trustedSourceBranch on every ref", (t) => {
  const utf8LocaleEnv = { LC_ALL: "en_US.UTF-8", LANG: "en_US.UTF-8" };
  const localeProbe = spawnSync("bash", ["-c", '[[ "$1" =~ ^[0-9]$ ]]', "--", "\u0661"], {
    encoding: "utf8",
    env: { PATH: process.env.PATH ?? "/usr/bin:/bin", ...utf8LocaleEnv },
  });
  assert.ok(
    localeProbe.status === 0 && localeProbe.stderr === "",
    `locale ${utf8LocaleEnv.LC_ALL} is required for the non-ASCII digit parity check (generate it with: sudo locale-gen en_US.UTF-8); bash exited ${localeProbe.status}: ${localeProbe.stderr.trim()}`,
  );

  const cases = [
    ["refs/heads/main", true],
    ["refs/heads/release/v1.2.x", true],
    ["refs/heads/release/v12.34.x", true],
    ["refs/heads/feat/x", false],
    ["refs/heads/master", false],
    ["refs/heads/mainx", false],
    ["refs/heads/Main", false],
    ["refs/heads/Release/v1.2.x", false],
    ["refs/heads/release/v.2.x", false],
    ["refs/heads/release/v1..x", false],
    ["refs/heads/release/v1a2.x", false],
    ["refs/heads/release/v1.2ax", false],
    ["refs/heads/release/v1.2.3", false],
    ["refs/heads/release/v1.2.x/extra", false],
    ["refs/heads/x/release/v1.2.x", false],
    ["x/refs/heads/main", false],
    ["refs/tags/v1.2.0", false],
    ["refs/heads/release/v1.2.x ", false],
    ["refs/heads/main\n", false],
    ["refs/heads/release/v1.2.x\n", false],
    ["main", false],
    ["", false],
    ["refs/heads/release/v\u0661.2.x", false, utf8LocaleEnv],
  ];

  for (const [ref, expectedOk, extraEnv] of cases) {
    const label = JSON.stringify(ref);
    const jsOk = trustedSourceBranch(ref) !== null;
    assert.equal(jsOk, expectedOk, `trustedSourceBranch(${label})`);

    const res = runWorkflowRefStep(t, ref, { extraEnv });
    const stepOk = res.status === 0;
    assert.equal(stepOk, jsOk, `workflow-ref step disagreed with trustedSourceBranch on ${label}: ${res.stderr}`);
    assert.deepEqual(res.events, [], `${label}: unexpected external tool invocation`);
    assert.equal(res.stdout, "", `${label}: unexpected stdout`);
    if (expectedOk) {
      assert.equal(res.stderr, "", `${label}: unexpected stderr`);
    } else {
      assert.equal(res.status, 1, label);
      assert.match(res.stderr, /^::error::/, label);
      assert.match(res.stderr, /refs\/heads\/main/, label);
      assert.match(res.stderr, /release\/vX\.Y\.x/, label);
      assert.match(res.stderr, /docs\/releasing\.md#when-a-release-goes-wrong/, label);
    }
  }
});

test("release-please.yml promote pins job keys, if, env, permissions, step table, ids, run kinds, and all step env maps", () => {
  const rpRaw = readFileSync(new URL("../workflows/release-please.yml", import.meta.url), "utf8");
  const { rawJobs } = splitWorkflowJobs(rpRaw, { minJobs: 3, label: "release-please.yml" });
  const promoteLines = rawJobs.get("promote");

  const jobKeys = extractJobTopLevelKeys(promoteLines);
  assert.deepEqual(
    [...jobKeys.keys()].sort(),
    ["env", "if", "name", "needs", "permissions", "runs-on", "steps", "timeout-minutes"],
    "promote job top-level keys drifted",
  );
  assert.equal(jobKeys.get("needs"), "release-please");
  assert.equal(jobKeys.get("runs-on"), "ubuntu-26.04");
  assert.equal(jobKeys.get("timeout-minutes"), "50");
  assert.equal(extractJobBlockScalar(promoteLines, "if"), EXPECTED_PROMOTE_IF);
  assert.deepEqual(extractJobMapping(promoteLines, "env"), new Map([["GH_REPO", "${{ github.repository }}"]]));
  assert.deepEqual(extractJobPermissions(promoteLines), ["actions:read", "contents:write", "packages:write"]);

  const steps = extractSteps(promoteLines, { preserveBlank: true });
  const maps = steps.map(extractStepTopLevelKeys);

  assert.equal(
    steps.length,
    EXPECTED_PROMOTE_STEPS.length,
    `expected ${EXPECTED_PROMOTE_STEPS.length} steps in promote, found ${steps.length}`,
  );

  for (let i = 0; i < EXPECTED_PROMOTE_STEPS.length; i++) {
    const expected = EXPECTED_PROMOTE_STEPS[i];
    const actual = maps[i];
    assert.equal(actual.get("name"), expected.name, `promote step[${i}] name drifted`);
    assert.deepEqual([...actual.keys()].sort(), expected.keys, `promote step '${expected.name}' top-level keys drifted`);
    if (expected.id !== undefined) {
      assert.equal(actual.get("id"), expected.id, `promote step '${expected.name}' id drifted`);
    }
    if (expected.uses !== undefined) {
      assert.equal(actual.get("uses"), expected.uses, `promote step '${expected.name}' uses drifted`);
    }
    if (expected.ifExpr !== undefined) {
      assert.equal(actual.get("if"), expected.ifExpr, `promote step '${expected.name}' if drifted`);
    }
    if (expected.env !== undefined) {
      assert.deepEqual(
        extractStepMapping(steps[i], "env"),
        expected.env,
        `promote step '${expected.name}' env wiring drifted`,
      );
    }
    if (expected.runKind === "literal") {
      const runVal = actual.get("run") ?? "";
      assert.match(runVal, LITERAL_BLOCK_SCALAR, `promote step '${expected.name}' must use a literal '|' run block`);
      extractStepRunScript(steps[i]);
    } else if (expected.runKind === "single") {
      const runVal = actual.get("run") ?? "";
      assert.ok(
        runVal.length > 0 && !/^[|>]/.test(runVal),
        `promote step '${expected.name}' must be a single-line run command, not a folded/block scalar`,
      );
      const runIdx = steps[i].findIndex((l) => /^      (?:- |  )run:/.test(l));
      assert.ok(runIdx >= 0, `promote step '${expected.name}' missing run: line`);
      for (let j = runIdx + 1; j < steps[i].length; j++) {
        const next = steps[i][j];
        if (next.trim() === "" || next.trim().startsWith("#")) continue;
        const lead = /^ */.exec(next)[0].length;
        assert.equal(lead, 8, `promote step '${expected.name}' has multiline continuation under single-line run: ${next}`);
        break;
      }
    }
  }

  const names = maps.map((m) => m.get("name") ?? "");
  const refGuardIdx = names.indexOf("Refuse a dispatch from an unsupported ref");
  const loginIdx = names.indexOf("Log in to GHCR");
  const checkoutIdx = names.indexOf("Check out the release-line decisions and cosign public keys");
  assert.equal(refGuardIdx, 0, "workflow-ref refusal must be the first step of promote");
  assert.ok(refGuardIdx < loginIdx && refGuardIdx < checkoutIdx, "workflow-ref refusal must precede login and checkout");
});

test("Resolve the release to promote handles push, dispatch, draft SHA binding, and branch-draft fallback without forbidden tools", (t) => {
  const pushRes = runResolveStep(t, {
    eventName: "push",
    pushTag: "v1.2.0",
    pushSha: RELEASE_SHA,
    isDraft: true,
    targetCommitish: RELEASE_SHA,
  });
  assert.equal(pushRes.status, 0, pushRes.stderr);
  assert.equal(pushRes.outputs, `tag=v1.2.0\nsha=${RELEASE_SHA}\n`);
  assert.deepEqual(pushRes.events, [{ cmd: "gh-release-view", tag: "v1.2.0" }]);

  const dispatchRes = runResolveStep(t, {
    eventName: "workflow_dispatch",
    inputTag: "v2.3.4",
    inputSha: "",
    isDraft: true,
    targetCommitish: RELEASE_SHA,
  });
  assert.equal(dispatchRes.status, 0, dispatchRes.stderr);
  assert.equal(dispatchRes.outputs, `tag=v2.3.4\nsha=${RELEASE_SHA}\n`);
  assert.deepEqual(dispatchRes.events, [{ cmd: "gh-release-view", tag: "v2.3.4" }]);

  const branchDraftRes = runResolveStep(t, {
    eventName: "workflow_dispatch",
    inputTag: "v2.4.0",
    inputSha: RELEASE_SHA,
    isDraft: true,
    targetCommitish: "main",
  });
  assert.equal(branchDraftRes.status, 0, branchDraftRes.stderr);
  assert.equal(branchDraftRes.outputs, `tag=v2.4.0\nsha=${RELEASE_SHA}\n`);
  assert.match(branchDraftRes.stdout, /::warning::.*cannot be cross-checked against the draft/);
  assert.deepEqual(branchDraftRes.events, [{ cmd: "gh-release-view", tag: "v2.4.0" }]);

  const mismatchDispatchRes = runResolveStep(t, {
    eventName: "workflow_dispatch",
    inputTag: "v2.5.0",
    inputSha: OTHER_SHA,
    isDraft: true,
    targetCommitish: RELEASE_SHA,
  });
  assert.notEqual(mismatchDispatchRes.status, 0);
  assert.equal(mismatchDispatchRes.outputs, "");
  assert.deepEqual(mismatchDispatchRes.events, [{ cmd: "gh-release-view", tag: "v2.5.0" }]);

  const mismatchPushRes = runResolveStep(t, {
    eventName: "push",
    pushTag: "v2.5.1",
    pushSha: OTHER_SHA,
    isDraft: true,
    targetCommitish: RELEASE_SHA,
  });
  assert.notEqual(mismatchPushRes.status, 0);
  assert.equal(mismatchPushRes.outputs, "");
  assert.deepEqual(mismatchPushRes.events, [{ cmd: "gh-release-view", tag: "v2.5.1" }]);

  const missingShaRes = runResolveStep(t, {
    eventName: "workflow_dispatch",
    inputTag: "v2.6.0",
    inputSha: "",
    isDraft: true,
    targetCommitish: "main",
  });
  assert.notEqual(missingShaRes.status, 0);
  assert.equal(missingShaRes.outputs, "");
  assert.deepEqual(missingShaRes.events, [{ cmd: "gh-release-view", tag: "v2.6.0" }]);

  const publishedRes = runResolveStep(t, {
    eventName: "workflow_dispatch",
    inputTag: "v2.7.0",
    inputSha: RELEASE_SHA,
    isDraft: false,
    targetCommitish: RELEASE_SHA,
  });
  assert.notEqual(publishedRes.status, 0);
  assert.equal(publishedRes.outputs, "");
  assert.deepEqual(publishedRes.events, [{ cmd: "gh-release-view", tag: "v2.7.0" }]);
});

test("Derive the ref the image must have been built on outputs main and release-line refs without forbidden tools", (t) => {
  for (const status of ["identical", "behind"]) {
    const mainRes = runDeriveStep(t, {
      tag: "v1.2.0",
      releaseSha: RELEASE_SHA,
      responses: {
        [`compare/main...${RELEASE_SHA}`]: status,
      },
    });
    assert.equal(mainRes.status, 0, `${status}: ${mainRes.stderr}`);
    assert.equal(mainRes.outputs, "ref=refs/heads/main\n", status);
    assert.deepEqual(
      mainRes.events.map((e) => e.path),
      [`compare/main...${RELEASE_SHA}`],
      status,
    );
    assertNoForbiddenToolCalls(mainRes.events);
  }

  const aheadRes = runDeriveStep(t, {
    tag: "v1.2.1",
    releaseSha: RELEASE_SHA,
    responses: {
      [`compare/main...${RELEASE_SHA}`]: "ahead",
      [`compare/release/v1.2.x...${RELEASE_SHA}`]: "diverged",
      "rules/branches/release/v1.2.x": "creation,non_fast_forward,pull_request",
    },
  });
  assert.notEqual(aheadRes.status, 0);
  assert.equal(aheadRes.outputs, "");
  assertNoForbiddenToolCalls(aheadRes.events);

  const lineRes = runDeriveStep(t, {
    tag: "v1.2.1",
    releaseSha: RELEASE_SHA,
    responses: {
      [`compare/main...${RELEASE_SHA}`]: "diverged",
      [`compare/release/v1.2.x...${RELEASE_SHA}`]: "identical",
      "rules/branches/release/v1.2.x": "creation,non_fast_forward,pull_request",
    },
  });
  assert.equal(lineRes.status, 0, lineRes.stderr);
  assert.equal(lineRes.outputs, "ref=refs/heads/release/v1.2.x\n");
  assert.deepEqual(
    lineRes.events.map((e) => e.path),
    [
      `compare/main...${RELEASE_SHA}`,
      `compare/release/v1.2.x...${RELEASE_SHA}`,
      "rules/branches/release/v1.2.x",
    ],
  );
  assertNoForbiddenToolCalls(lineRes.events);

  const apiErrRes = runDeriveStep(t, {
    tag: "v1.2.0",
    releaseSha: RELEASE_SHA,
    responses: {
      [`compare/main...${RELEASE_SHA}`]: { error: "gh: API rate limit exceeded (HTTP 403)", code: 1 },
    },
  });
  assert.notEqual(apiErrRes.status, 0);
  assert.equal(apiErrRes.outputs, "");
  assertNoForbiddenToolCalls(apiErrRes.events);
});

test("cosignPublicKeyPath maps main and release/vX.Y.x refs to their committed keys and rejects everything else", () => {
  assert.equal(cosignPublicKeyPath("refs/heads/main"), ".github/keys/cosign-main.pub");
  assert.equal(cosignPublicKeyPath("refs/heads/release/v1.0.x"), ".github/keys/cosign-release.pub");
  assert.equal(cosignPublicKeyPath("refs/heads/release/v12.34.x"), ".github/keys/cosign-release.pub");
  for (const bad of [
    "main",
    "release/v1.0.x",
    "refs/heads/feat/x",
    "refs/heads/release/v1.x",
    "refs/heads/release/v1.0.x/extra",
    "refs/tags/v1.0.0",
    "",
    null,
    undefined,
  ]) {
    assert.equal(cosignPublicKeyPath(bad), null, String(bad));
  }
});

test("verifyCosignPayloads accepts one or more payloads when every payload matches digest, commit and ref", () => {
  const mainPayload = validCosignPayload({ digest: VALID_DIGEST, commit: RELEASE_SHA, ref: "refs/heads/main" });
  assert.deepEqual(
    verifyCosignPayloads({
      payloads: [mainPayload],
      digest: VALID_DIGEST,
      releaseSha: RELEASE_SHA,
      sourceRef: "refs/heads/main",
    }),
    { ok: true, count: 1 },
  );

  // Policy A: re-running publish on the same digest attaches a second valid
  // signature with identical claims; accept >= 1 when every payload matches.
  assert.deepEqual(
    verifyCosignPayloads({
      payloads: [mainPayload, { ...mainPayload }],
      digest: VALID_DIGEST,
      releaseSha: RELEASE_SHA,
      sourceRef: "refs/heads/main",
    }),
    { ok: true, count: 2 },
  );

  const linePayload = validCosignPayload({
    digest: VALID_DIGEST,
    commit: RELEASE_SHA,
    ref: "refs/heads/release/v1.0.x",
  });
  assert.deepEqual(
    verifyCosignPayloads({
      payloads: [linePayload],
      digest: VALID_DIGEST,
      releaseSha: RELEASE_SHA,
      sourceRef: "refs/heads/release/v1.0.x",
    }),
    { ok: true, count: 1 },
  );
});

test("verifyCosignPayloads refuses empty, malformed, mismatched, case-variant, mixed, or invalid-context inputs", () => {
  const good = validCosignPayload();
  const cases = [
    ["not an array (object)", { payloads: good }],
    ["not an array (null)", { payloads: null }],
    ["empty array", { payloads: [] }],
    ["null entry", { payloads: [null] }],
    ["array entry", { payloads: [[]] }],
    ["missing critical", { payloads: [{ optional: good.optional }] }],
    ["missing critical.image", { payloads: [{ critical: {}, optional: good.optional }] }],
    ["wrong digest", { payloads: [validCosignPayload({ digest: OTHER_DIGEST })] }],
    ["missing optional", { payloads: [{ critical: good.critical }] }],
    ["optional is array", { payloads: [{ critical: good.critical, optional: [] }] }],
    ["wrong commit", { payloads: [validCosignPayload({ commit: OTHER_SHA })] }],
    ["missing commit", { payloads: [{ critical: good.critical, optional: { ref: "refs/heads/main" } }] }],
    ["wrong ref", { payloads: [validCosignPayload({ ref: "refs/heads/release/v1.0.x" })] }],
    ["case-variant main ref", { payloads: [validCosignPayload({ ref: "refs/heads/Main" })] }],
    [
      "case-variant release ref",
      {
        sourceRef: "refs/heads/release/v1.0.x",
        payloads: [validCosignPayload({ ref: "refs/heads/Release/v1.0.x" })],
      },
    ],
    ["missing ref", { payloads: [{ critical: good.critical, optional: { commit: RELEASE_SHA } }] }],
    ["mixed valid + wrong commit", { payloads: [good, validCosignPayload({ commit: OTHER_SHA })] }],
    ["mixed valid + wrong ref", { payloads: [good, validCosignPayload({ ref: "refs/heads/release/v1.0.x" })] }],
    ["mixed valid + wrong digest", { payloads: [good, validCosignPayload({ digest: OTHER_DIGEST })] }],
    ["invalid expected digest", { digest: "not-a-digest", payloads: [good] }],
    ["invalid expected sha", { releaseSha: "not-a-sha", payloads: [good] }],
    ["invalid expected ref", { sourceRef: "refs/heads/feat/x", payloads: [good] }],
  ];

  for (const [label, over] of cases) {
    const res = verifyCosignPayloads({
      payloads: over.payloads,
      digest: over.digest ?? VALID_DIGEST,
      releaseSha: over.releaseSha ?? RELEASE_SHA,
      sourceRef: over.sourceRef ?? "refs/heads/main",
    });
    assert.equal(res.ok, false, label);
    assert.ok(typeof res.error === "string" && res.error.length > 0, label);
  }
});

test("CLI cosign-key and verify-cosign-claims enforce exit codes and ::error:: stderr on refusal", () => {
  const mainKey = runCli(["cosign-key", "refs/heads/main"]);
  assert.equal(mainKey.status, 0);
  assert.equal(mainKey.stdout, ".github/keys/cosign-main.pub\n");

  const lineKey = runCli(["cosign-key", "refs/heads/release/v2.3.x"]);
  assert.equal(lineKey.status, 0);
  assert.equal(lineKey.stdout, ".github/keys/cosign-release.pub\n");

  const badKey = runCli(["cosign-key", "refs/heads/feat/x"]);
  assert.equal(badKey.status, 1);
  assert.equal(badKey.stdout, "");
  assert.match(badKey.stderr, /^::error::/);

  const validJson = JSON.stringify([validCosignPayload()]);
  const okClaims = runCli(["verify-cosign-claims", VALID_DIGEST, RELEASE_SHA, "refs/heads/main"], validJson);
  assert.equal(okClaims.status, 0, okClaims.stderr);

  for (const [label, stdin] of [
    ["malformed JSON", "not json"],
    ["empty stdout", ""],
    ["empty array", "[]"],
    ["wrong commit", JSON.stringify([validCosignPayload({ commit: OTHER_SHA })])],
    ["wrong ref", JSON.stringify([validCosignPayload({ ref: "refs/heads/release/v1.0.x" })])],
    ["case-variant ref", JSON.stringify([validCosignPayload({ ref: "refs/heads/Main" })])],
    ["wrong digest", JSON.stringify([validCosignPayload({ digest: OTHER_DIGEST })])],
  ]) {
    const badClaims = runCli(["verify-cosign-claims", VALID_DIGEST, RELEASE_SHA, "refs/heads/main"], stdin);
    assert.equal(badClaims.status, 1, label);
    assert.equal(badClaims.stdout, "", label);
    assert.match(badClaims.stderr, /^::error::/, label);
  }
});

test("release-please.yml stops before retagging when cosign verify exits nonzero (unsigned image, wrong key, or nonzero with JSON stdout)", (t) => {
  const realArt = baseArtifact({ id: 1 }, { id: 48202066476 });
  for (const [label, cosignStdout] of [
    ["empty stdout (unsigned image)", ""],
    ["matching JSON stdout with nonzero exit", JSON.stringify([validCosignPayload()])],
  ]) {
    const res = runPromoteStep(t, {
      pages: [{ total_count: 1, artifacts: [realArt] }],
      runs: { 48202066476: baseRun({ id: 48202066476 }) },
      cosignExitCode: 1,
      cosignStdout,
      cosignStderr: "Error: expected key signature, not certificate\n",
    });

    assert.notEqual(res.status, 0, label);
    assert.equal(res.events.filter((e) => e.cmd === "gh-download").length, 1, label);
    assert.equal(res.events.filter((e) => e.cmd === "cosign-verify").length, 1, label);
    assert.equal(res.events.filter((e) => e.cmd === "docker").length, 0, label);
    assert.equal(res.outputs, "", label);
    assert.equal(existsSync(res.cosignBinPath), false, `${label}: cosign binary must be removed on exit`);
    assert.equal(existsSync(res.verifyOutPath), false, `${label}: verify output must be removed on exit`);
  }
});

test("release-please.yml stops before retagging when cosign exits 0 but JSON claims disagree or payload shape is invalid", (t) => {
  const realArt = baseArtifact({ id: 1 }, { id: 48202066476 });
  const good = validCosignPayload();
  const cases = [
    ["empty stdout", ""],
    ["wrong commit", JSON.stringify([validCosignPayload({ commit: OTHER_SHA })])],
    ["wrong ref", JSON.stringify([validCosignPayload({ ref: "refs/heads/release/v1.0.x" })])],
    ["case-variant ref", JSON.stringify([validCosignPayload({ ref: "refs/heads/Main" })])],
    ["wrong digest", JSON.stringify([validCosignPayload({ digest: OTHER_DIGEST })])],
    ["empty array", "[]"],
    ["non-array object", JSON.stringify(good)],
    ["malformed JSON", "not-json"],
    ["mixed valid and mismatched commit", JSON.stringify([good, validCosignPayload({ commit: OTHER_SHA })])],
  ];

  for (const [label, cosignStdout] of cases) {
    const res = runPromoteStep(t, {
      pages: [{ total_count: 1, artifacts: [realArt] }],
      runs: { 48202066476: baseRun({ id: 48202066476 }) },
      cosignExitCode: 0,
      cosignStdout,
    });
    assert.notEqual(res.status, 0, label);
    assert.equal(res.events.filter((e) => e.cmd === "cosign-verify").length, 1, label);
    assert.equal(res.events.filter((e) => e.cmd === "docker").length, 0, label);
    assert.equal(res.outputs, "", label);
    assert.equal(existsSync(res.cosignBinPath), false, `${label}: cosign binary must be removed`);
    assert.equal(existsSync(res.verifyOutPath), false, `${label}: verify output must be removed`);
  }
});

test("release-please.yml verifies and promotes a non-default digest and accepts multiple identical matching payloads (Policy A)", (t) => {
  const realArt = baseArtifact({ id: 1 }, { id: 48202066476 });
  const p = validCosignPayload({ digest: ALT_DIGEST });
  const res = runPromoteStep(t, {
    digest: ALT_DIGEST,
    pages: [{ total_count: 1, artifacts: [realArt] }],
    runs: { 48202066476: baseRun({ id: 48202066476 }) },
    cosignExitCode: 0,
    cosignStdout: JSON.stringify([p, p]),
  });

  assert.equal(res.status, 0, res.stderr);
  assertVerifyAndRetag(res, { sourceRef: "refs/heads/main", tag: "v1.0.1", digest: ALT_DIGEST });
  assert.match(res.outputs, new RegExp(`^digest=${ALT_DIGEST}$`, "m"));
});

test("release-please.yml refuses unknown SOURCE_REF and missing public key before downloading cosign", (t) => {
  const realArt = baseArtifact({ id: 1 }, { id: 48202066476 });

  for (const badRef of ["refs/heads/feat/x", "main", "refs/tags/v1.0.1"]) {
    const res = runPromoteStep(t, {
      sourceRef: badRef,
      pages: [{ total_count: 1, artifacts: [realArt] }],
      runs: { 48202066476: baseRun({ id: 48202066476 }) },
    });
    assert.notEqual(res.status, 0, badRef);
    assert.equal(res.events.filter((e) => e.cmd === "curl").length, 0, badRef);
    assert.equal(res.events.filter((e) => e.cmd === "cosign-verify").length, 0, badRef);
    assert.equal(res.events.filter((e) => e.cmd === "docker").length, 0, badRef);
    assert.equal(res.outputs, "", badRef);
  }

  for (const [label, scenario] of [
    ["missing public key", { missingKey: true }],
    ["missing trusted root", { missingTrustedRoot: true }],
  ]) {
    const missing = runPromoteStep(t, {
      ...scenario,
      pages: [{ total_count: 1, artifacts: [realArt] }],
      runs: { 48202066476: baseRun({ id: 48202066476 }) },
    });
    assert.notEqual(missing.status, 0, label);
    assert.equal(missing.events.filter((e) => e.cmd === "curl").length, 0, label);
    assert.equal(missing.events.filter((e) => e.cmd === "cosign-verify").length, 0, label);
    assert.equal(missing.events.filter((e) => e.cmd === "docker").length, 0, label);
    assert.equal(missing.outputs, "", label);
  }
});

test("release-please.yml fails closed on cosign download error or SHA-256 mismatch before running cosign or retagging", (t) => {
  const realArt = baseArtifact({ id: 1 }, { id: 48202066476 });
  for (const [label, scenario, expectedShaCount] of [
    ["curl failure", { curlExitCode: 22 }, 0],
    ["SHA-256 mismatch", { sha256ExitCode: 1 }, 1],
  ]) {
    const res = runPromoteStep(t, {
      pages: [{ total_count: 1, artifacts: [realArt] }],
      runs: { 48202066476: baseRun({ id: 48202066476 }) },
      ...scenario,
    });
    assert.notEqual(res.status, 0, label);
    assert.equal(res.events.filter((e) => e.cmd === "curl").length, 1, label);
    assert.equal(res.events.filter((e) => e.cmd === "sha256sum").length, expectedShaCount, label);
    assert.equal(res.events.filter((e) => e.cmd === "cosign-verify").length, 0, label);
    assert.equal(res.events.filter((e) => e.cmd === "docker").length, 0, label);
    assert.equal(res.outputs, "", label);
    assert.equal(existsSync(res.cosignBinPath), false, `${label}: cosign binary must be removed`);
  }
});

test("Record the digest and publish the release renders valid cosign verify recipes for main and release lines", (t) => {
  for (const [sourceRef, tag, expectedKey] of [
    ["refs/heads/main", "v1.2.0", ".github/keys/cosign-main.pub"],
    ["refs/heads/release/v1.2.x", "v1.2.1", ".github/keys/cosign-release.pub"],
  ]) {
    const res = runRecordStep(t, { sourceRef, tag, releaseSha: RELEASE_SHA, digest: ALT_DIGEST });
    assert.equal(res.status, 0, `${sourceRef}: ${res.stderr}`);
    assertNoForbiddenToolCalls(res.events);
    assert.doesNotMatch(res.notes, /gh attestation verify/, sourceRef);

    const blocks = [...res.notes.matchAll(/```\n([\s\S]*?)\n```/g)].map((m) => m[1]);
    assert.equal(blocks.length, 2, `${sourceRef}: expected image reference and verify command blocks`);
    assert.equal(blocks[0], `ghcr.io/${REPO}@${ALT_DIGEST}`);

    const verifyBlock = blocks[1];
    const syntax = spawnSync("bash", ["-n"], { input: `${verifyBlock}\n`, encoding: "utf8" });
    assert.equal(syntax.status, 0, `${sourceRef} rendered verify block has bash syntax error: ${syntax.stderr}`);

    const verifyLines = verifyBlock.split("\n");
    assert.equal(verifyLines[0], '# Full recipe: docs/releasing.md, "Deploying".');
    const joinedCmd = verifyLines.slice(1).join("\n").replace(/[ \t]*\\\n[ \t]*/g, " ");
    assert.equal(
      joinedCmd,
      `cosign verify --key ${expectedKey} --trusted-root .github/keys/cosign-trusted-root.json --use-signed-timestamps --insecure-ignore-tlog -a "commit=${RELEASE_SHA}" -a "ref=${sourceRef}" "ghcr.io/${REPO}@${ALT_DIGEST}"`,
    );
    assert.equal(res.imageJson?.reference, `ghcr.io/${REPO}@${ALT_DIGEST}`);
    assert.equal(res.imageJson?.commit, RELEASE_SHA);
  }
});

function extractCosignPin(script, label) {
  const clean = stripShellComments(script);
  const versions = [...clean.matchAll(/^cosign_version="([^"]+)"$/gm)].map((m) => m[1]);
  const hashes = [...clean.matchAll(/^cosign_sha256="([0-9a-f]{64})"$/gm)].map((m) => m[1]);
  assert.equal(versions.length, 1, `expected exactly one cosign_version declaration in ${label}, found ${versions.length}`);
  assert.equal(hashes.length, 1, `expected exactly one cosign_sha256 declaration in ${label}, found ${hashes.length}`);
  return { version: versions[0], sha256: hashes[0] };
}

test("ci.yml publish and release-please.yml promote share the exact same pinned cosign version and SHA-256", () => {
  const ciRaw = readFileSync(new URL("../workflows/ci.yml", import.meta.url), "utf8");
  const { rawJobs: ciJobs } = splitWorkflowJobs(ciRaw, { minJobs: 6, label: "ci.yml" });
  const signSteps = extractSteps(ciJobs.get("publish"), { preserveBlank: true }).filter(
    (s) => extractStepTopLevelKeys(s).get("name") === "Sign the published image with cosign",
  );
  assert.equal(signSteps.length, 1, "expected exactly one Sign the published image with cosign step");
  const ciPin = extractCosignPin(extractStepRunScript(signSteps[0]), "ci.yml publish");

  const rpRaw = readFileSync(new URL("../workflows/release-please.yml", import.meta.url), "utf8");
  const { rawJobs: rpJobs } = splitWorkflowJobs(rpRaw, { minJobs: 3, label: "release-please.yml" });
  const promoteSteps = extractSteps(rpJobs.get("promote"), { preserveBlank: true }).filter(
    (s) => extractStepTopLevelKeys(s).get("name") === "Promote the commit image to the version tag",
  );
  assert.equal(promoteSteps.length, 1, "expected exactly one Promote the commit image to the version tag step");
  const rpPin = extractCosignPin(extractStepRunScript(promoteSteps[0]), "release-please.yml promote");

  assert.deepEqual(ciPin, rpPin, "cosign pin drifted between ci.yml and release-please.yml");
  assert.equal(ciPin.version, PINNED_COSIGN_VERSION);
  assert.equal(ciPin.sha256, PINNED_COSIGN_SHA256);
});

test("committed cosign public keys are single PUBLIC KEY PEM blocks with distinct SPKI DER and promote sparse-checks them out strictly", () => {
  const mainPem = readFileSync(new URL("../keys/cosign-main.pub", import.meta.url), "utf8");
  const relPem = readFileSync(new URL("../keys/cosign-release.pub", import.meta.url), "utf8");
  const mainDer = parsePublicKeyPem(mainPem, ".github/keys/cosign-main.pub");
  const relDer = parsePublicKeyPem(relPem, ".github/keys/cosign-release.pub");
  assert.equal(mainDer.equals(relDer), false, "main and release public keys must be cryptographically distinct");

  // Run harmless marker checks first so a regressed helper fails here before
  // generating any ephemeral private key, and rejected input text never appears
  // in the thrown AssertionError or its actual field.
  const marker = "harmless-marker-must-not-appear-in-error";
  const base64Marker = Buffer.from(marker).toString("base64");
  for (const [label, badInput, needle, expectedMsg] of [
    [
      "marker in non-public PEM",
      `-----BEGIN PRIVATE KEY-----\n${marker}\n-----END PRIVATE KEY-----`,
      marker,
      /is not a single PUBLIC KEY PEM block/,
    ],
    [
      "marker in malformed SPKI body",
      `-----BEGIN PUBLIC KEY-----\n${base64Marker}\n-----END PUBLIC KEY-----`,
      base64Marker,
      /is not a valid SPKI public key/,
    ],
  ]) {
    let caught = null;
    try {
      parsePublicKeyPem(badInput, label);
    } catch (err) {
      caught = err;
    }
    assert.ok(caught, `${label}: expected rejection`);
    assert.match(caught.message, expectedMsg, label);
    assert.equal(String(caught).includes(needle), false, `${label}: error string leaked input`);
    assert.equal(String(caught.actual ?? "").includes(needle), false, `${label}: actual field leaked input`);
  }

  // Ephemeral in-memory private key (never written to disk or printed) must be rejected.
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const privatePem = privateKey.export({ type: "pkcs8", format: "pem" });
  const sec1PrivatePem = privateKey.export({ type: "sec1", format: "pem" });
  const publicPem = publicKey.export({ type: "spki", format: "pem" });
  assert.throws(() => parsePublicKeyPem(privatePem, "in-memory pkcs8"), /is not a single PUBLIC KEY PEM block/);
  assert.throws(() => parsePublicKeyPem(sec1PrivatePem, "in-memory sec1"), /is not a single PUBLIC KEY PEM block/);
  assert.throws(
    () => parsePublicKeyPem(`${publicPem}\n${publicPem}`, "concatenated public PEMs"),
    /is not a single PUBLIC KEY PEM block/,
  );

  const rpRaw = readFileSync(new URL("../workflows/release-please.yml", import.meta.url), "utf8");
  const { rawJobs } = splitWorkflowJobs(rpRaw, { minJobs: 3, label: "release-please.yml" });
  const promoteSteps = extractSteps(rawJobs.get("promote"), { preserveBlank: true });
  const checkoutSteps = promoteSteps.filter((s) =>
    (extractStepTopLevelKeys(s).get("uses") ?? "").startsWith("actions/checkout@"),
  );
  assert.equal(checkoutSteps.length, 1, "expected exactly one actions/checkout step in promote");

  const topKeys = extractStepTopLevelKeys(checkoutSteps[0]);
  assert.deepEqual([...topKeys.keys()].sort(), ["name", "uses", "with"]);

  const withMap = extractStepMapping(checkoutSteps[0], "with");
  assert.equal(withMap.has("ref"), false, "promote checkout must not specify ref:");
  assert.deepEqual([...withMap.keys()].sort(), [
    "persist-credentials",
    "sparse-checkout",
    "sparse-checkout-cone-mode",
  ]);
  const sparsePaths = withMap
    .get("sparse-checkout")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .sort();
  assert.deepEqual(sparsePaths, [
    ".github/keys/cosign-main.pub",
    ".github/keys/cosign-release.pub",
    ".github/keys/cosign-trusted-root.json",
    ".github/scripts/release-line.mjs",
  ]);
  assert.equal(withMap.get("sparse-checkout-cone-mode"), "false");
  assert.equal(withMap.get("persist-credentials"), "false");
});

test("committed cosign-trusted-root.json holds only the single Sigstore TSA entry with its exact two pinned certificates", () => {
  const raw = readFileSync(new URL("../keys/cosign-trusted-root.json", import.meta.url), "utf8");
  const tr = JSON.parse(raw);
  assert.deepEqual(Object.keys(tr).sort(), ["mediaType", "timestampAuthorities"], "trusted root must contain only mediaType and timestampAuthorities (no tlogs, CAs, or ctlogs)");
  assert.equal(tr.mediaType, "application/vnd.dev.sigstore.trustedroot+json;version=0.1");
  assert.ok(Array.isArray(tr.timestampAuthorities) && tr.timestampAuthorities.length === 1, "expected exactly 1 timestamp authority");

  const tsa = tr.timestampAuthorities[0];
  assert.equal(tsa.uri, "https://timestamp.sigstore.dev/api/v1/timestamp");
  assert.deepEqual(tsa.validFor, { start: "2025-07-04T00:00:00Z" });
  const certs = tsa.certChain?.certificates;
  assert.ok(Array.isArray(certs) && certs.length === 2, "expected leaf and root certificates");

  const expectedHashes = [
    "85f927bc07ab62cac3b44356c10efc81b2c6883fda7ab9e6d870d9d13acd05b7",
    "2aca8fea5d3ce48b01cc77076293c280e6c23ffe44034757ee7833ca9f45d633",
  ];
  const parsed = certs.map((entry, idx) => {
    const der = Buffer.from(entry.rawBytes, "base64");
    const hash = createHash("sha256").update(der).digest("hex");
    assert.equal(hash, expectedHashes[idx], `TSA cert[${idx}] DER SHA-256 drifted`);
    return new X509Certificate(der);
  });
  assert.equal(parsed[0].ca, false, "TSA cert[0] must be a non-CA leaf");
  assert.equal(parsed[1].ca, true, "TSA cert[1] must be a CA root");
  assert.equal(parsed[0].verify(parsed[1].publicKey), true, "TSA leaf must be signed by TSA root");
  assert.equal(parsed[1].verify(parsed[1].publicKey), true, "TSA root must be self-signed");
});

test("extractStepMapping rejects malformed with: entries and block-scalar env: entries alongside a valid entry", () => {
  const withBase = ["      - name: Checkout", "        uses: actions/checkout@v7", "        with:", "          persist-credentials: false"];
  const badWithSteps = [
    ["quoted ref key", [...withBase, '          "ref": main'], /unreadable with: entry/],
    ["single-quoted ref key", [...withBase, "          'ref': main"], /unreadable with: entry/],
    ["space before colon", [...withBase, "          ref : main"], /unreadable with: entry/],
    ["folded block scalar", [...withBase, "          sparse-checkout: >", "            .github/scripts/release-line.mjs"], /folded block scalar/],
    ["folded strip scalar", [...withBase, "          sparse-checkout: >-", "            .github/scripts/release-line.mjs"], /folded block scalar/],
    ["duplicate key", [...withBase, "          persist-credentials: true"], /duplicate with\.persist-credentials/],
    ["tab indent", [...withBase, "\t\tsparse-checkout-cone-mode: false"], /tab indentation/],
    ["merge key", [...withBase, "          <<: *defaults"], /unreadable with: entry/],
    ["flow mapping", [...withBase, "          sparse-checkout: { a: b }"], /unsupported YAML form/],
  ];
  for (const [label, lines, pattern] of badWithSteps) {
    assert.throws(() => extractStepMapping(lines, "with"), pattern, label);
  }

  const envBase = ["      - name: Record", "        env:", "          TAG: v1.2.0"];
  const badEnvSteps = [
    ["literal block in env", [...envBase, "          SOURCE_REF: |", "            refs/heads/main"], /block scalar not allowed for env\.SOURCE_REF/],
    ["literal strip block in env", [...envBase, "          SOURCE_REF: |-", "            refs/heads/main"], /block scalar not allowed for env\.SOURCE_REF/],
    ["folded block in env", [...envBase, "          SOURCE_REF: >", "            refs/heads/main"], /folded block scalar not allowed for env\.SOURCE_REF/],
  ];
  for (const [label, lines, pattern] of badEnvSteps) {
    assert.throws(() => extractStepMapping(lines, "env"), pattern, label);
  }

  const jobBase = ["    name: Promote", "    needs: release-please", "    runs-on: ubuntu-26.04", "    timeout-minutes: 50"];
  for (const [label, lines] of [
    ["multiline needs continuation", ["    name: Promote", "    needs: release-please", "      build", "    runs-on: ubuntu-26.04"]],
    ["multiline runs-on continuation", ["    name: Promote", "    runs-on: ubuntu-26.04", "      extra", "    timeout-minutes: 50"]],
    ["multiline timeout-minutes continuation", [...jobBase, "      60"]],
  ]) {
    assert.throws(() => extractJobTopLevelKeys(lines), /unexpected continuation line under job/, label);
  }

  for (const [label, lines] of [
    ["multiline step name continuation", ["      - name: First line", "          continued", "        run: echo ok"]],
    ["multiline step id continuation", ["      - name: Step", "        id: target", "          extra", "        run: echo ok"]],
    ["multiline step uses continuation", ["      - name: Checkout", "        uses: actions/checkout@v7", "          extra"]],
    ["multiline step if continuation", ["      - name: Logout", "        if: always()", "          || true", "        run: echo ok"]],
  ]) {
    assert.throws(() => extractStepTopLevelKeys(lines), /unexpected continuation line under step/, label);
  }
});

test("stripShellComments strips comments while preserving single/double quotes (including multiline), escapes, and word-internal hashes", () => {
  const input = [
    "# leading comment",
    "  # indented comment",
    "echo 'a # single-quoted' # trailing comment",
    'echo "a # double-quoted" # another comment',
    'echo "escaped \\" # still inside double quotes"',
    "echo \\' # comment after escaped single quote",
    "printf '<%s>\\n' a\\ #b # comment after escaped space",
    'printf "%s %s" foo#bar "${digest#sha256:}"',
    "echo 'single line 1",
    "# still single-quoted' # after single quote",
    'echo "double line 1',
    '# still double-quoted" # after double quote',
  ].join("\n");
  const expected = [
    "",
    "",
    "echo 'a # single-quoted'",
    'echo "a # double-quoted"',
    'echo "escaped \\" # still inside double quotes"',
    "echo \\'",
    "printf '<%s>\\n' a\\ #b",
    'printf "%s %s" foo#bar "${digest#sha256:}"',
    "echo 'single line 1",
    "# still single-quoted'",
    'echo "double line 1',
    '# still double-quoted"',
  ].join("\n");
  assert.equal(stripShellComments(input), expected);
});

test("ci-scripts-tests.yml triggers on .github/keys/** and runs promote-verify.test.mjs", () => {
  const raw = readFileSync(new URL("../workflows/ci-scripts-tests.yml", import.meta.url), "utf8");
  const pathBlocks = extractTriggerPathBlocks(raw, { expectedBlocks: 2, label: "ci-scripts-tests.yml" });
  for (const entries of pathBlocks) {
    assert.ok(entries.includes(".github/keys/**"), "paths block missing .github/keys/**");
  }
  const { rawJobs } = splitWorkflowJobs(raw, { minJobs: 1, label: "ci-scripts-tests.yml" });
  const scriptSteps = extractSteps(rawJobs.get("scripts-tests"), { preserveBlank: true }).map(extractStepTopLevelKeys);
  const verifyTestSteps = scriptSteps.filter((m) => m.get("name") === "Run the promote cosign verification self-tests");
  assert.equal(verifyTestSteps.length, 1, "expected exactly one Run the promote cosign verification self-tests step");
  assert.deepEqual([...verifyTestSteps[0].keys()].sort(), ["name", "run"]);
  assert.equal(verifyTestSteps[0].get("run"), "node --test .github/scripts/promote-verify.test.mjs");
});
