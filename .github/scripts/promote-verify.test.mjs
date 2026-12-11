// Self-tests for release-please.yml's `promote` cosign verification gate,
// public key checkout, release-notes recipe, and cross-workflow cosign pin (#1562).
// Run with `node --test .github/scripts/promote-verify.test.mjs`.

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { cosignPublicKeyPath, verifyCosignPayloads } from "./release-line.mjs";
import {
  extractStepRunScript,
  extractSteps,
  extractStepTopLevelKeys,
  splitWorkflowJobs,
  stripYamlComment,
} from "./workflow-yaml.mjs";
import {
  assertVerifyAndRetag,
  baseArtifact,
  baseRun,
  OTHER_SHA,
  PINNED_COSIGN_SHA256,
  PINNED_COSIGN_VERSION,
  RELEASE_SHA,
  runPromoteStep,
  VALID_DIGEST,
  validCosignPayload,
} from "./promote-harness.mjs";

const CLI = fileURLToPath(new URL("./release-line.mjs", import.meta.url));
const OTHER_DIGEST = `sha256:${"b".repeat(64)}`;

function runCli(args, stdin = "") {
  return spawnSync(process.execPath, [CLI, ...args], { input: stdin, encoding: "utf8" });
}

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

test("verifyCosignPayloads refuses empty, malformed, mismatched, mixed, or invalid-context inputs", () => {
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
    ["empty array", "[]"],
    ["wrong commit", JSON.stringify([validCosignPayload({ commit: OTHER_SHA })])],
    ["wrong ref", JSON.stringify([validCosignPayload({ ref: "refs/heads/release/v1.0.x" })])],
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
    ["wrong commit", JSON.stringify([validCosignPayload({ commit: OTHER_SHA })])],
    ["wrong ref", JSON.stringify([validCosignPayload({ ref: "refs/heads/release/v1.0.x" })])],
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

test("release-please.yml accepts multiple identical matching payloads from cosign verify (Policy A)", (t) => {
  const realArt = baseArtifact({ id: 1 }, { id: 48202066476 });
  const p = validCosignPayload();
  const res = runPromoteStep(t, {
    pages: [{ total_count: 1, artifacts: [realArt] }],
    runs: { 48202066476: baseRun({ id: 48202066476 }) },
    cosignExitCode: 0,
    cosignStdout: JSON.stringify([p, p]),
  });

  assert.equal(res.status, 0, res.stderr);
  assertVerifyAndRetag(res, { sourceRef: "refs/heads/main", tag: "v1.0.1" });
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

function extractCosignPin(script, label) {
  const versions = [...script.matchAll(/^cosign_version="([^"]+)"$/gm)].map((m) => m[1]);
  const hashes = [...script.matchAll(/^cosign_sha256="([0-9a-f]{64})"$/gm)].map((m) => m[1]);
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

test("release-please.yml sparse-checks out both committed public keys from the workflow ref and both keys exist", () => {
  const mainPub = readFileSync(new URL("../keys/cosign-main.pub", import.meta.url), "utf8").trim();
  const relPub = readFileSync(new URL("../keys/cosign-release.pub", import.meta.url), "utf8").trim();
  assert.match(mainPub, /^-----BEGIN PUBLIC KEY-----\n[\s\S]+\n-----END PUBLIC KEY-----$/);
  assert.match(relPub, /^-----BEGIN PUBLIC KEY-----\n[\s\S]+\n-----END PUBLIC KEY-----$/);
  assert.notEqual(mainPub, relPub, "main and release public keys must differ");

  const rpRaw = readFileSync(new URL("../workflows/release-please.yml", import.meta.url), "utf8");
  const { rawJobs } = splitWorkflowJobs(rpRaw, { minJobs: 3, label: "release-please.yml" });
  const promoteSteps = extractSteps(rawJobs.get("promote"), { preserveBlank: true });
  const checkoutSteps = promoteSteps.filter((s) =>
    (extractStepTopLevelKeys(s).get("uses") ?? "").startsWith("actions/checkout@"),
  );
  assert.equal(checkoutSteps.length, 1, "expected exactly one actions/checkout step in promote");

  const checkoutText = checkoutSteps[0].map(stripYamlComment).join("\n");
  assert.doesNotMatch(checkoutText, /^\s+ref:/m, "promote checkout must use the workflow ref, never an explicit ref:");
  assert.match(checkoutText, /\.github\/scripts\/release-line\.mjs/);
  assert.match(checkoutText, /\.github\/keys\/cosign-main\.pub/);
  assert.match(checkoutText, /\.github\/keys\/cosign-release\.pub/);
  assert.match(checkoutText, /sparse-checkout-cone-mode:\s*false/);
  assert.match(checkoutText, /persist-credentials:\s*false/);
});

test("ci-scripts-tests.yml triggers on workflows, scripts and keys and runs promote-verify.test.mjs", () => {
  const raw = readFileSync(new URL("../workflows/ci-scripts-tests.yml", import.meta.url), "utf8");
  const pathBlocks = [...raw.matchAll(/^    paths:\r?\n((?:      - .+\r?\n)+)/gm)];
  assert.equal(pathBlocks.length, 2, `expected 2 paths blocks in ci-scripts-tests.yml, found ${pathBlocks.length}`);
  for (const block of pathBlocks) {
    assert.match(block[1], /^\s+-\s+"\.github\/workflows\/ci\.yml"$/m);
    assert.match(block[1], /^\s+-\s+"\.github\/workflows\/release-please\.yml"$/m);
    assert.match(block[1], /^\s+-\s+"\.github\/scripts\/\*\*"$/m);
    assert.match(block[1], /^\s+-\s+"\.github\/keys\/\*\*"$/m);
  }
  const { rawJobs } = splitWorkflowJobs(raw, { minJobs: 1, label: "ci-scripts-tests.yml" });
  const scriptSteps = extractSteps(rawJobs.get("scripts-tests"), { preserveBlank: true }).map(extractStepTopLevelKeys);
  const verifyTestSteps = scriptSteps.filter((m) => m.get("name") === "Run the promote cosign verification self-tests");
  assert.equal(verifyTestSteps.length, 1, "expected exactly one Run the promote cosign verification self-tests step");
  assert.deepEqual([...verifyTestSteps[0].keys()].sort(), ["name", "run"]);
  assert.equal(verifyTestSteps[0].get("run"), "node --test .github/scripts/promote-verify.test.mjs");
});
