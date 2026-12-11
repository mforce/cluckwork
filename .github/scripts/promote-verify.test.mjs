// Self-tests for release-please.yml's `promote` cosign verification gate,
// workflow-ref refusal, strict step/checkout/env guards, release-notes recipe,
// and cross-workflow cosign pin (#1562).
// Run with `node --test .github/scripts/promote-verify.test.mjs`.

import test from "node:test";
import assert from "node:assert/strict";
import { createPublicKey, generateKeyPairSync } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { checkWorkflowRef, cosignPublicKeyPath, verifyCosignPayloads } from "./release-line.mjs";
import {
  extractStepMapping,
  extractStepRunScript,
  extractSteps,
  extractStepTopLevelKeys,
  extractTriggerPathBlocks,
  splitWorkflowJobs,
  stripShellComments,
} from "./workflow-yaml.mjs";
import { PINNED_COSIGN_SHA256, PINNED_COSIGN_VERSION } from "./cosign-test-stubs.mjs";
import {
  assertVerifyAndRetag,
  baseArtifact,
  baseRun,
  OTHER_SHA,
  RELEASE_SHA,
  REPO,
  runPromoteStep,
  runRecordStep,
  runWorkflowRefStep,
  VALID_DIGEST,
  validCosignPayload,
} from "./promote-harness.mjs";

const CLI = fileURLToPath(new URL("./release-line.mjs", import.meta.url));
const OTHER_DIGEST = `sha256:${"b".repeat(64)}`;
const ALT_DIGEST = `sha256:${"c".repeat(64)}`;
const LITERAL_BLOCK_SCALAR = /^\|(?:[+-][0-9]*|[0-9]+[+-]?)?$/;

const EXPECTED_PROMOTE_STEPS = [
  { name: "Log in to GHCR", keys: ["env", "name", "run"], runKind: "single" },
  { name: "Resolve the release to promote", keys: ["env", "id", "name", "run"], runKind: "literal" },
  {
    name: "Check out the release-line decisions and cosign public keys",
    keys: ["name", "uses", "with"],
    uses: "actions/checkout@v7",
  },
  { name: "Refuse a dispatch from an unsupported ref", keys: ["env", "name", "run"], runKind: "literal" },
  { name: "Derive the ref the image must have been built on", keys: ["env", "id", "name", "run"], runKind: "literal" },
  { name: "Promote the commit image to the version tag", keys: ["env", "id", "name", "run"], runKind: "literal" },
  { name: "Record the digest and publish the release", keys: ["env", "name", "run"], runKind: "literal" },
  { name: "Log out of GHCR", keys: ["if", "name", "run"], ifExpr: "always()", runKind: "single" },
];

function runCli(args, stdin = "") {
  return spawnSync(process.execPath, [CLI, ...args], { input: stdin, encoding: "utf8" });
}

function parsePublicKeyPem(pem, label) {
  const trimmed = pem.trim();
  assert.match(
    trimmed,
    /^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+\r?\n-----END PUBLIC KEY-----$/,
    `${label} must be a single PUBLIC KEY PEM block`,
  );
  assert.equal((trimmed.match(/-----BEGIN /g) ?? []).length, 1, `${label} must contain exactly one PEM block`);
  const key = createPublicKey(trimmed);
  assert.equal(key.type, "public");
  return key.export({ type: "spki", format: "der" });
}

test("checkWorkflowRef and the extracted workflow-ref step admit main and release/vX.Y.x only", () => {
  for (const good of ["refs/heads/main", "refs/heads/release/v1.2.x"]) {
    assert.equal(checkWorkflowRef(good), null, good);
    const res = runWorkflowRefStep(good);
    assert.equal(res.status, 0, `${good}: ${res.stderr}`);
  }

  for (const bad of [
    "refs/heads/feat/x",
    "refs/heads/Main",
    "refs/heads/Release/v1.2.x",
    "refs/heads/release/v1.2.x/extra",
    "refs/tags/v1.2.0",
    "main",
    "",
  ]) {
    const err = checkWorkflowRef(bad);
    assert.ok(err && typeof err.error === "string", bad);
    assert.match(err.error, /refs\/heads\/main/);
    assert.match(err.error, /release\/vX\.Y\.x/);
    assert.match(err.error, /docs\/releasing\.md#when-a-release-goes-wrong/);

    const res = runWorkflowRefStep(bad);
    assert.notEqual(res.status, 0, bad);
    assert.equal(res.stdout, "", bad);
    assert.match(res.stderr, /^::error::/, bad);
  }
});

test("release-please.yml promote keeps an exact step table, adjacent ref refusal, literal run blocks, and exact env wiring", () => {
  const rpRaw = readFileSync(new URL("../workflows/release-please.yml", import.meta.url), "utf8");
  const { rawJobs } = splitWorkflowJobs(rpRaw, { minJobs: 3, label: "release-please.yml" });
  const steps = extractSteps(rawJobs.get("promote"), { preserveBlank: true });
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
    if (expected.uses !== undefined) {
      assert.equal(actual.get("uses"), expected.uses, `promote step '${expected.name}' uses drifted`);
    } else {
      assert.equal(actual.has("uses"), false, `promote step '${expected.name}' must not declare uses:`);
    }
    if (expected.ifExpr !== undefined) {
      assert.equal(actual.get("if"), expected.ifExpr, `promote step '${expected.name}' if drifted`);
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
  const checkoutIdx = names.indexOf("Check out the release-line decisions and cosign public keys");
  const refGuardIdx = names.indexOf("Refuse a dispatch from an unsupported ref");
  const promoteIdx = names.indexOf("Promote the commit image to the version tag");
  const recordIdx = names.indexOf("Record the digest and publish the release");
  assert.equal(refGuardIdx, checkoutIdx + 1, "workflow-ref refusal must run immediately after checkout");

  assert.deepEqual(
    extractStepMapping(steps[refGuardIdx], "env"),
    new Map([["WORKFLOW_REF", "${{ github.ref }}"]]),
  );
  assert.deepEqual(
    extractStepMapping(steps[promoteIdx], "env"),
    new Map([
      ["GH_TOKEN", "${{ github.token }}"],
      ["TAG", "${{ steps.target.outputs.tag }}"],
      ["RELEASE_SHA", "${{ steps.target.outputs.sha }}"],
      ["SOURCE_REF", "${{ steps.source.outputs.ref }}"],
      ["REPO_ID", "${{ github.repository_id }}"],
    ]),
  );
  assert.deepEqual(
    extractStepMapping(steps[recordIdx], "env"),
    new Map([
      ["GH_TOKEN", "${{ github.token }}"],
      ["TAG", "${{ steps.target.outputs.tag }}"],
      ["RELEASE_SHA", "${{ steps.target.outputs.sha }}"],
      ["IMAGE", "${{ steps.promote.outputs.image }}"],
      ["DIGEST", "${{ steps.promote.outputs.digest }}"],
      ["SOURCE_REF", "${{ steps.source.outputs.ref }}"],
    ]),
  );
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

  const missingKey = runPromoteStep(t, {
    missingKey: true,
    pages: [{ total_count: 1, artifacts: [realArt] }],
    runs: { 48202066476: baseRun({ id: 48202066476 }) },
  });
  assert.notEqual(missingKey.status, 0);
  assert.equal(missingKey.events.filter((e) => e.cmd === "curl").length, 0);
  assert.equal(missingKey.events.filter((e) => e.cmd === "cosign-verify").length, 0);
  assert.equal(missingKey.events.filter((e) => e.cmd === "docker").length, 0);
  assert.equal(missingKey.outputs, "");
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
      `cosign verify --key ${expectedKey} --insecure-ignore-tlog -a "commit=${RELEASE_SHA}" -a "ref=${sourceRef}" "ghcr.io/${REPO}@${ALT_DIGEST}"`,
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

  // Ephemeral in-memory private key (never written to disk or printed) must be rejected.
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const privatePem = privateKey.export({ type: "pkcs8", format: "pem" });
  const sec1PrivatePem = privateKey.export({ type: "sec1", format: "pem" });
  const publicPem = publicKey.export({ type: "spki", format: "pem" });
  assert.throws(() => parsePublicKeyPem(privatePem, "in-memory pkcs8"), /single PUBLIC KEY PEM block/);
  assert.throws(() => parsePublicKeyPem(sec1PrivatePem, "in-memory sec1"), /single PUBLIC KEY PEM block/);
  assert.throws(
    () => parsePublicKeyPem(`${publicPem}\n${publicPem}`, "concatenated public PEMs"),
    /single PUBLIC KEY PEM block|exactly one PEM block/,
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
    ".github/scripts/release-line.mjs",
  ]);
  assert.equal(withMap.get("sparse-checkout-cone-mode"), "false");
  assert.equal(withMap.get("persist-credentials"), "false");
});

test("extractStepMapping rejects quoted, spaced, folded, duplicate, tabbed, and flow-mapping with: entries alongside a valid entry", () => {
  const base = ["      - name: Checkout", "        uses: actions/checkout@v7", "        with:", "          persist-credentials: false"];
  const badSteps = [
    ["quoted ref key", [...base, '          "ref": main'], /unreadable with: entry/],
    ["single-quoted ref key", [...base, "          'ref': main"], /unreadable with: entry/],
    ["space before colon", [...base, "          ref : main"], /unreadable with: entry/],
    ["folded block scalar", [...base, "          sparse-checkout: >", "            .github/scripts/release-line.mjs"], /folded block scalar/],
    ["folded strip scalar", [...base, "          sparse-checkout: >-", "            .github/scripts/release-line.mjs"], /folded block scalar/],
    ["duplicate key", [...base, "          persist-credentials: true"], /duplicate with\.persist-credentials/],
    ["tab indent", [...base, "\t\tsparse-checkout-cone-mode: false"], /tab indentation/],
    ["merge key", [...base, "          <<: *defaults"], /unreadable with: entry/],
    ["flow mapping", [...base, "          sparse-checkout: { a: b }"], /unsupported YAML form/],
  ];
  for (const [label, lines, pattern] of badSteps) {
    assert.throws(() => extractStepMapping(lines, "with"), pattern, label);
  }
});

test("stripShellComments strips leading and inline comments while preserving quoted, escaped, and parameter-expansion hashes", () => {
  const input = [
    "# leading comment",
    "  # indented comment",
    "echo '# single-quoted hash' # trailing comment",
    'echo "double-quoted # hash" # another comment',
    'echo "escaped \\" # still inside double quotes"',
    'printf "%s" "${digest#sha256:}" "${SOURCE_REF#refs/heads/}"',
    "echo foo#bar baz\\#qux",
  ].join("\n");
  const expected = [
    "",
    "",
    "echo '# single-quoted hash'",
    'echo "double-quoted # hash"',
    'echo "escaped \\" # still inside double quotes"',
    'printf "%s" "${digest#sha256:}" "${SOURCE_REF#refs/heads/}"',
    "echo foo#bar baz\\#qux",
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
