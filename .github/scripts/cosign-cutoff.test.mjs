// Self-tests for cosign-cutoff.mjs using runtime-generated keys, certificates,
// and a local RFC 3161 authority built with `openssl ts` (#1562).
// Run with `node --test .github/scripts/cosign-cutoff.test.mjs`.

import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { parseStrictUtcRfc3339, verifyCosignCutoff, verifyCosignCutoffBundles } from "./cosign-cutoff.mjs";
import { extractSteps, extractStepTopLevelKeys, extractTriggerPathBlocks, splitWorkflowJobs } from "./workflow-yaml.mjs";
import { OTHER_SHA, RELEASE_SHA, REPO, VALID_DIGEST, validCosignPayload } from "./promote-harness.mjs";

const CLI = fileURLToPath(new URL("./cosign-cutoff.mjs", import.meta.url));
const OTHER_DIGEST = `sha256:${"b".repeat(64)}`;

function runOpenssl(args, opts = {}) {
  const res = spawnSync("openssl", args, { encoding: "utf8", ...opts });
  assert.equal(res.status, 0, `openssl ${args.join(" ")} failed: ${res.stderr}`);
  return res.stdout;
}

function makeSigningKey(dir, name) {
  const priv = join(dir, `${name}.key`);
  const pub = join(dir, `${name}.pub`);
  runOpenssl(["ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", priv]);
  runOpenssl(["pkey", "-in", priv, "-pubout", "-out", pub]);
  return { priv, pub };
}

function makeTsaLeaf(dir, name, caKey, caCert, serial) {
  const key = join(dir, `${name}.key`);
  const csr = join(dir, `${name}.csr`);
  const cert = join(dir, `${name}.pem`);
  const ext = join(dir, `${name}.ext`);
  writeFileSync(ext, "basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=critical,timeStamping\n");
  runOpenssl(["ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", key]);
  runOpenssl(["req", "-new", "-key", key, "-subj", `/O=test-tsa/CN=${name}`, "-out", csr]);
  runOpenssl(["x509", "-req", "-in", csr, "-CA", caCert, "-CAkey", caKey, "-set_serial", `0x${serial}`, "-days", "30", "-extfile", ext, "-out", cert]);
  return { key, cert };
}

function makeLocalTsa(dir, name) {
  const caKey = join(dir, `${name}-root.key`);
  const caCert = join(dir, `${name}-root.pem`);
  runOpenssl(["ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", caKey]);
  runOpenssl(["req", "-new", "-x509", "-key", caKey, "-subj", `/O=test-tsa/CN=${name}-root`, "-days", "365",
    "-addext", "basicConstraints=critical,CA:TRUE", "-addext", "keyUsage=critical,keyCertSign,cRLSign", "-out", caCert]);
  const leaf = makeTsaLeaf(dir, `${name}-leaf`, caKey, caCert, "2001");
  const altLeaf = makeTsaLeaf(dir, `${name}-alt-leaf`, caKey, caCert, "2002");
  return { name, caKey, caCert, leaf, altLeaf };
}

function writeTrustedRoot(path, entries) {
  const derB64 = (pemPath) => spawnSync("openssl", ["x509", "-in", pemPath, "-outform", "DER"]).stdout.toString("base64");
  const doc = {
    mediaType: "application/vnd.dev.sigstore.trustedroot+json;version=0.1",
    timestampAuthorities: entries.map(({ uri = "https://tsa.example.test/api/v1/timestamp", leafCert, rootCert, start, end }) => ({
      uri,
      certChain: { certificates: [{ rawBytes: derB64(leafCert) }, { rawBytes: derB64(rootCert) }] },
      ...(start || end ? { validFor: { ...(start ? { start } : {}), ...(end ? { end } : {}) } } : {}),
    })),
  };
  writeFileSync(path, JSON.stringify(doc, null, 2));
}

function issueTsr(dir, label, dataPath, { leafKey, leafCert, embedCert = false }) {
  const tsq = join(dir, `${label}.tsq`);
  const tsr = join(dir, `${label}.tsr`);
  const ser = join(dir, `${label}.ts.ser`);
  const cfg = join(dir, `${label}.ts.cnf`);
  writeFileSync(ser, "01\n");
  writeFileSync(cfg, [
    "[tsa]", "default_tsa = tsa_cfg", "[tsa_cfg]", `serial = ${ser}`, "digests = sha256",
    "signer_digest = sha256", "default_policy = 1.2.3.4.1", "accuracy = secs:1", "ess_cert_id_alg = sha256",
  ].join("\n") + "\n");
  runOpenssl(["ts", "-query", "-data", dataPath, "-sha256", "-no_nonce", ...(embedCert ? ["-cert"] : []), "-out", tsq]);
  runOpenssl(["ts", "-reply", "-config", cfg, "-queryfile", tsq, "-signer", leafCert, "-inkey", leafKey, "-out", tsr]);
  const text = runOpenssl(["ts", "-reply", "-in", tsr, "-text"]);
  const rawTime = /^Time stamp:\s+(.+?)\s+GMT$/m.exec(text)?.[1]?.trim();
  const genMs = Date.parse(`${rawTime} GMT`);
  return { tsrB64: readFileSync(tsr).toString("base64"), genMs, genIso: new Date(genMs).toISOString().replace(/\.000Z$/, "Z") };
}

function makeSignedBundle(dir, label, {
  privKey, digest = VALID_DIGEST, commit = RELEASE_SHA, ref = "refs/heads/main",
  tsaLeaf = null, embedCert = false, customTsrB64s = null,
}) {
  const stmt = {
    _type: "https://in-toto.io/Statement/v1",
    subject: [{ name: `ghcr.io/${REPO}`, digest: { sha256: digest.slice("sha256:".length) }, annotations: { commit, ref } }],
    predicateType: "https://sigstore.dev/cosign/sign/v1",
    predicate: {},
  };
  const payloadType = "application/vnd.in-toto+json";
  const payloadBytes = Buffer.from(JSON.stringify(stmt), "utf8");
  const pt = Buffer.from(payloadType, "ascii");
  const pae = Buffer.concat([Buffer.from(`DSSEv1 ${pt.length} `), pt, Buffer.from(` ${payloadBytes.length} `), payloadBytes]);
  const paePath = join(dir, `${label}.pae`);
  const sigPath = join(dir, `${label}.sig`);
  writeFileSync(paePath, pae);
  runOpenssl(["dgst", "-sha256", "-sign", privKey, "-out", sigPath, paePath]);
  const sigBytes = readFileSync(sigPath);

  let tsrs = [];
  let gen = null;
  if (customTsrB64s !== null) {
    tsrs = customTsrB64s.map((signedTimestamp) => ({ signedTimestamp }));
  } else if (tsaLeaf) {
    gen = issueTsr(dir, label, sigPath, { leafKey: tsaLeaf.key, leafCert: tsaLeaf.cert, embedCert });
    tsrs = [{ signedTimestamp: gen.tsrB64 }];
  }
  const bundle = {
    mediaType: "application/vnd.dev.sigstore.bundle.v0.3+json",
    verificationMaterial: {
      publicKey: { hint: "test" },
      ...(tsrs.length > 0 ? { timestampVerificationData: { rfc3161Timestamps: tsrs } } : {}),
    },
    dsseEnvelope: {
      payload: payloadBytes.toString("base64"),
      payloadType,
      signatures: [{ sig: sigBytes.toString("base64") }],
    },
  };
  return { bundle, jsonLine: JSON.stringify(bundle), gen, sigPath };
}

test("parseStrictUtcRfc3339 accepts valid UTC seconds and rejects malformed or rollover dates", () => {
  assert.equal(parseStrictUtcRfc3339("2026-12-11T20:00:00Z"), Date.UTC(2026, 11, 11, 20, 0, 0));
  for (const bad of ["", "2026-02-30T00:00:00Z", "2026-13-01T00:00:00Z", "2026-12-11T20:00:00+00:00", "2026-12-11", null]) {
    assert.equal(parseStrictUtcRfc3339(bad), null, String(bad));
  }
});

test("verifyCosignCutoffBundles accepts verified timestamp before cutoff and refuses all tamper, TSA, leaf, and cutoff violations", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "cosign-cutoff-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const keyA = makeSigningKey(dir, "key-a");
  const keyB = makeSigningKey(dir, "key-b");
  const tsa1 = makeLocalTsa(dir, "tsa1");
  const tsa2 = makeLocalTsa(dir, "tsa2");
  const tr1 = join(dir, "tr1.json");
  const trBoth = join(dir, "tr-both.json");
  writeTrustedRoot(tr1, [{ leafCert: tsa1.leaf.cert, rootCert: tsa1.caCert, start: "2020-01-01T00:00:00Z" }]);
  writeTrustedRoot(trBoth, [
    { uri: "https://tsa1.test/ts", leafCert: tsa1.leaf.cert, rootCert: tsa1.caCert, start: "2020-01-01T00:00:00Z" },
    { uri: "https://tsa2.test/ts", leafCert: tsa2.leaf.cert, rootCert: tsa2.caCert, start: "2020-01-01T00:00:00Z" },
  ]);

  const good = makeSignedBundle(dir, "good", { privKey: keyA.priv, tsaLeaf: tsa1.leaf });
  const afterIso = new Date(good.gen.genMs + 60_000).toISOString().replace(/\.000Z$/, "Z");
  const beforeIso = new Date(good.gen.genMs - 60_000).toISOString().replace(/\.000Z$/, "Z");
  const equalIso = good.gen.genIso;
  const baseArgs = { digest: VALID_DIGEST, releaseSha: RELEASE_SHA, sourceRef: "refs/heads/main", pubKeyPath: keyA.pub, trustedRootPath: tr1 };

  // Passing cases: genTime < cutoff, untimestamped alongside valid timestamped, multi-TSA root
  assert.deepEqual(
    verifyCosignCutoffBundles({ ...baseArgs, bundlesNdjson: good.jsonLine, cutoffIso: afterIso }),
    { ok: true, genTime: good.gen.genIso, cutoff: afterIso },
  );
  const untimestamped = makeSignedBundle(dir, "no-ts", { privKey: keyA.priv, tsaLeaf: null });
  assert.equal(
    verifyCosignCutoffBundles({ ...baseArgs, bundlesNdjson: `${untimestamped.jsonLine}\n${good.jsonLine}`, cutoffIso: afterIso }).ok,
    true,
  );
  const tsa2Bundle = makeSignedBundle(dir, "tsa2", { privKey: keyA.priv, tsaLeaf: tsa2.leaf });
  assert.equal(
    verifyCosignCutoffBundles({ ...baseArgs, trustedRootPath: trBoth, bundlesNdjson: tsa2Bundle.jsonLine, cutoffIso: afterIso }).ok,
    true,
  );

  // Refusals: no timestamp, wrong TSA, different leaf under SAME root CA embedded in TSR
  assert.equal(verifyCosignCutoffBundles({ ...baseArgs, bundlesNdjson: untimestamped.jsonLine, cutoffIso: afterIso }).ok, false);
  assert.equal(verifyCosignCutoffBundles({ ...baseArgs, bundlesNdjson: tsa2Bundle.jsonLine, cutoffIso: afterIso }).ok, false);
  const sameCaAltLeaf = makeSignedBundle(dir, "alt-leaf", { privKey: keyA.priv, tsaLeaf: tsa1.altLeaf, embedCert: true });
  assert.equal(verifyCosignCutoffBundles({ ...baseArgs, bundlesNdjson: sameCaAltLeaf.jsonLine, cutoffIso: afterIso }).ok, false);

  // Refusals: timestamp == cutoff (strict <) and timestamp > cutoff
  assert.equal(verifyCosignCutoffBundles({ ...baseArgs, bundlesNdjson: good.jsonLine, cutoffIso: equalIso }).ok, false);
  assert.equal(verifyCosignCutoffBundles({ ...baseArgs, bundlesNdjson: good.jsonLine, cutoffIso: beforeIso }).ok, false);

  // Refusals: time taken from a different signature than the one verified
  const wrongKeySigned = makeSignedBundle(dir, "wrong-key", { privKey: keyB.priv, tsaLeaf: tsa1.leaf });
  assert.equal(verifyCosignCutoffBundles({ ...baseArgs, bundlesNdjson: wrongKeySigned.jsonLine, cutoffIso: afterIso }).ok, false);
  const wrongCommit = makeSignedBundle(dir, "wrong-commit", { privKey: keyA.priv, commit: OTHER_SHA, tsaLeaf: tsa1.leaf });
  assert.equal(verifyCosignCutoffBundles({ ...baseArgs, bundlesNdjson: wrongCommit.jsonLine, cutoffIso: afterIso }).ok, false);
  const transplanted = makeSignedBundle(dir, "transplanted", { privKey: keyA.priv, customTsrB64s: [wrongKeySigned.gen.tsrB64] });
  assert.equal(verifyCosignCutoffBundles({ ...baseArgs, bundlesNdjson: transplanted.jsonLine, cutoffIso: afterIso }).ok, false);
  assert.equal(
    verifyCosignCutoffBundles({ ...baseArgs, bundlesNdjson: `${untimestamped.jsonLine}\n${wrongKeySigned.jsonLine}`, cutoffIso: afterIso }).ok,
    false,
  );

  // Refusals: validFor window, wrong digest, wrong ref, malformed JSON, empty input
  const trFutureValidFor = join(dir, "tr-future.json");
  writeTrustedRoot(trFutureValidFor, [{ leafCert: tsa1.leaf.cert, rootCert: tsa1.caCert, start: "2099-01-01T00:00:00Z" }]);
  assert.equal(verifyCosignCutoffBundles({ ...baseArgs, trustedRootPath: trFutureValidFor, bundlesNdjson: good.jsonLine, cutoffIso: afterIso }).ok, false);
  assert.equal(verifyCosignCutoffBundles({ ...baseArgs, digest: OTHER_DIGEST, bundlesNdjson: good.jsonLine, cutoffIso: afterIso }).ok, false);
  assert.equal(verifyCosignCutoffBundles({ ...baseArgs, sourceRef: "refs/heads/release/v1.0.x", bundlesNdjson: good.jsonLine, cutoffIso: afterIso }).ok, false);
  assert.equal(verifyCosignCutoffBundles({ ...baseArgs, bundlesNdjson: "not-json", cutoffIso: afterIso }).ok, false);
  assert.equal(verifyCosignCutoffBundles({ ...baseArgs, bundlesNdjson: "", cutoffIso: afterIso }).ok, false);
});

test("verifyCosignCutoff CLI invokes cosign verify with timestamp flags and checks downloaded bundle against cutoff", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "cosign-cutoff-cli-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const keyA = makeSigningKey(dir, "key-a");
  const tsa1 = makeLocalTsa(dir, "tsa1");
  const tr1 = join(dir, "tr1.json");
  writeTrustedRoot(tr1, [{ leafCert: tsa1.leaf.cert, rootCert: tsa1.caCert, start: "2020-01-01T00:00:00Z" }]);
  const good = makeSignedBundle(dir, "good", { privKey: keyA.priv, tsaLeaf: tsa1.leaf });
  const afterIso = new Date(good.gen.genMs + 60_000).toISOString().replace(/\.000Z$/, "Z");
  const beforeIso = new Date(good.gen.genMs - 60_000).toISOString().replace(/\.000Z$/, "Z");
  const imageRef = `ghcr.io/${REPO}@${VALID_DIGEST}`;

  const stubState = join(dir, "state.json");
  const stubLog = join(dir, "log.ndjson");
  const cosignStub = join(dir, "cosign-stub");
  writeFileSync(stubLog, "");
  writeFileSync(stubState, JSON.stringify({
    verifyExit: 0, verifyStdout: JSON.stringify([validCosignPayload()]), dlExit: 0, dlStdout: `${good.jsonLine}\n`,
  }));
  writeFileSync(cosignStub, `#!/usr/bin/env node
import { appendFileSync, readFileSync } from "node:fs";
const st = JSON.parse(readFileSync(${JSON.stringify(stubState)}, "utf8"));
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(stubLog)}, JSON.stringify(args) + "\\n");
if (args[0] === "verify") { process.stdout.write(st.verifyStdout); process.exit(st.verifyExit); }
if (args[0] === "download" && args[1] === "signature") { process.stdout.write(st.dlStdout); process.exit(st.dlExit); }
process.exit(1);
`);
  chmodSync(cosignStub, 0o755);

  const ok = spawnSync(process.execPath, [CLI, imageRef, VALID_DIGEST, RELEASE_SHA, "refs/heads/main", keyA.pub, tr1, afterIso], {
    encoding: "utf8", env: { ...process.env, COSIGN_BIN: cosignStub },
  });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout.trim(), `verified genTime=${good.gen.genIso} < cutoff=${afterIso}`);
  const calls = readFileSync(stubLog, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(calls[0], [
    "verify", "--key", keyA.pub, "--trusted-root", tr1, "--use-signed-timestamps", "--insecure-ignore-tlog",
    "-a", `commit=${RELEASE_SHA}`, "-a", "ref=refs/heads/main", imageRef,
  ]);
  assert.deepEqual(calls[1], ["download", "signature", imageRef]);

  const late = spawnSync(process.execPath, [CLI, imageRef, VALID_DIGEST, RELEASE_SHA, "refs/heads/main", keyA.pub, tr1, beforeIso], {
    encoding: "utf8", env: { ...process.env, COSIGN_BIN: cosignStub },
  });
  assert.equal(late.status, 1);
  assert.equal(late.stdout, "");
  assert.match(late.stderr, /^::error::/);

  const badRef = verifyCosignCutoff({
    imageRef: `ghcr.io/${REPO}@${OTHER_DIGEST}`, digest: VALID_DIGEST, releaseSha: RELEASE_SHA,
    sourceRef: "refs/heads/main", pubKeyPath: keyA.pub, trustedRootPath: tr1, cutoffIso: afterIso, cosignBin: cosignStub,
  });
  assert.equal(badRef.ok, false);

  writeFileSync(stubState, JSON.stringify({ verifyExit: 1, verifyStdout: "", dlExit: 0, dlStdout: `${good.jsonLine}\n` }));
  const verifyFail = verifyCosignCutoff({
    imageRef, digest: VALID_DIGEST, releaseSha: RELEASE_SHA, sourceRef: "refs/heads/main",
    pubKeyPath: keyA.pub, trustedRootPath: tr1, cutoffIso: afterIso, cosignBin: cosignStub,
  });
  assert.equal(verifyFail.ok, false);
});

test("ci-scripts-tests.yml triggers on .github/scripts/** and .github/keys/** and runs cosign-cutoff.test.mjs", () => {
  const raw = readFileSync(new URL("../workflows/ci-scripts-tests.yml", import.meta.url), "utf8");
  const pathBlocks = extractTriggerPathBlocks(raw, { expectedBlocks: 2, label: "ci-scripts-tests.yml" });
  for (const entries of pathBlocks) {
    assert.ok(entries.includes(".github/scripts/**"), "paths block missing .github/scripts/**");
    assert.ok(entries.includes(".github/keys/**"), "paths block missing .github/keys/**");
  }
  const { rawJobs } = splitWorkflowJobs(raw, { minJobs: 1, label: "ci-scripts-tests.yml" });
  const steps = extractSteps(rawJobs.get("scripts-tests"), { preserveBlank: true }).map(extractStepTopLevelKeys);
  const cutoffSteps = steps.filter((m) => m.get("name") === "Run the cosign cutoff checker self-tests");
  assert.equal(cutoffSteps.length, 1, "expected exactly one Run the cosign cutoff checker self-tests step");
  assert.deepEqual([...cutoffSteps[0].keys()].sort(), ["name", "run"]);
  assert.equal(cutoffSteps[0].get("run"), "node --test .github/scripts/cosign-cutoff.test.mjs");
});
