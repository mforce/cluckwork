// Recovery cutoff checker for cosign v3 signatures with RFC 3161 timestamps (#1562).
// Verifies a signature with cosign and checks that the verified signature itself
// carries a trusted RFC 3161 timestamp strictly earlier than a UTC cutoff time.
// Every cryptographic check uses `cosign` or `openssl`; no binary parser by hand.
//
// Usage:
//   node .github/scripts/cosign-cutoff.mjs \
//     <image-ref> <digest> <release-sha> <source-ref> <pub-key-file> <trusted-root-file> <cutoff-rfc3339>

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { COMMIT_SHA, IMAGE_DIGEST, trustedSourceBranch, verifyCosignPayloads } from "./release-line.mjs";

const IMAGE_REF_NAME = /^[a-z0-9.-]+(?::\d+)?(?:\/[a-z0-9._-]+)+$/;
const UTC_RFC3339 = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})Z$/;
const OPENSSL_TIME = /^([A-Z][a-z]{2})\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?\s+(\d{4})$/;
const MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const PUBLIC_KEY_PEM = /^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+\r?\n-----END PUBLIC KEY-----$/;
const BUNDLE_MEDIA_TYPE = "application/vnd.dev.sigstore.bundle.v0.3+json";
const IN_TOTO_PAYLOAD_TYPE = "application/vnd.in-toto+json";
const COSIGN_PREDICATE_TYPE = "https://sigstore.dev/cosign/sign/v1";

function utcMsIfValid(y, mo, d, h, mi, s, fracMs = 0) {
  const ms = Date.UTC(y, mo, d, h, mi, s, fracMs);
  const dt = new Date(ms);
  const ok = dt.getUTCFullYear() === y && dt.getUTCMonth() === mo && dt.getUTCDate() === d &&
    dt.getUTCHours() === h && dt.getUTCMinutes() === mi && dt.getUTCSeconds() === s;
  return ok ? { ms, dt } : null;
}

export function parseStrictUtcRfc3339(raw) {
  const m = typeof raw === "string" ? UTC_RFC3339.exec(raw) : null;
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  return utcMsIfValid(y, mo - 1, d, h, mi, s)?.ms ?? null;
}

function parseOpenSslGenTime(tsText) {
  const line = /^Time stamp:\s+(.+?)\s+GMT$/m.exec(tsText)?.[1]?.trim();
  const m = line ? OPENSSL_TIME.exec(line) : null;
  if (!m || !(m[1] in MONTHS)) return null;
  const fracMs = m[6] ? Number(m[6].slice(0, 3).padEnd(3, "0")) : 0;
  const parsed = utcMsIfValid(Number(m[7]), MONTHS[m[1]], Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]), fracMs);
  return parsed ? { ms: parsed.ms, epochSec: Math.floor(parsed.ms / 1000), iso: parsed.dt.toISOString().replace(/\.000Z$/, "Z") } : null;
}

function validateCommon({ digest, releaseSha, sourceRef, cutoffIso }) {
  if (typeof digest !== "string" || !IMAGE_DIGEST.test(digest)) return { error: `image digest '${digest}' is not a sha256 digest` };
  if (typeof releaseSha !== "string" || !COMMIT_SHA.test(releaseSha)) return { error: `release sha '${releaseSha}' is not a 40-hex commit sha` };
  if (!trustedSourceBranch(sourceRef)) return { error: `source ref '${sourceRef}' is neither refs/heads/main nor a release/vX.Y.x ref` };
  const cutoffMs = parseStrictUtcRfc3339(cutoffIso);
  if (cutoffMs === null) return { error: `cutoff '${cutoffIso}' is not a valid UTC RFC 3339 timestamp (YYYY-MM-DDTHH:MM:SSZ)` };
  return { cutoffMs };
}

function loadTsaPems(trustedRootPath, workDir) {
  let root;
  try { root = JSON.parse(readFileSync(trustedRootPath, "utf8")); }
  catch (err) { throw new Error(`could not read trusted root JSON: ${err.message}`); }
  if (!Array.isArray(root?.timestampAuthorities) || root.timestampAuthorities.length === 0) {
    throw new Error("trusted root contains no timestampAuthorities");
  }
  return root.timestampAuthorities.map((entry, idx) => {
    const certs = entry?.certChain?.certificates;
    if (!Array.isArray(certs) || certs.length < 2) throw new Error(`timestampAuthorities[${idx}] must have at least leaf and root certificates`);
    const pems = certs.map((c) => {
      if (typeof c?.rawBytes !== "string" || c.rawBytes.length === 0) throw new Error(`timestampAuthorities[${idx}] contains an empty certificate`);
      const r = spawnSync("openssl", ["x509", "-inform", "DER"], { input: Buffer.from(c.rawBytes, "base64"), encoding: "utf8" });
      if (r.status !== 0) throw new Error(`timestampAuthorities[${idx}] contains invalid DER certificate`);
      return r.stdout;
    });
    const startMs = entry.validFor?.start !== undefined ? parseStrictUtcRfc3339(entry.validFor.start) : null;
    const endMs = entry.validFor?.end !== undefined ? parseStrictUtcRfc3339(entry.validFor.end) : null;
    if (entry.validFor?.start !== undefined && startMs === null) throw new Error(`timestampAuthorities[${idx}] has invalid validFor.start`);
    if (entry.validFor?.end !== undefined && endMs === null) throw new Error(`timestampAuthorities[${idx}] has invalid validFor.end`);
    const leafPem = join(workDir, `tsa-${idx}-leaf.pem`);
    const rootPem = join(workDir, `tsa-${idx}-root.pem`);
    const untrustedPem = join(workDir, `tsa-${idx}-untrusted.pem`);
    const interPem = pems.length > 2 ? join(workDir, `tsa-${idx}-inter.pem`) : null;
    writeFileSync(leafPem, pems[0]);
    writeFileSync(rootPem, pems[pems.length - 1]);
    writeFileSync(untrustedPem, pems.slice(0, -1).join(""));
    if (interPem) writeFileSync(interPem, pems.slice(1, -1).join(""));
    return { startMs, endMs, leafPem, rootPem, untrustedPem, interPem };
  });
}

function extractMatchingPayload(bundle, { digestHex, releaseSha, sourceRef }) {
  const env = bundle?.mediaType === BUNDLE_MEDIA_TYPE ? bundle.dsseEnvelope : null;
  if (env?.payloadType !== IN_TOTO_PAYLOAD_TYPE || typeof env.payload !== "string" || !Array.isArray(env.signatures)) return null;
  const payloadBytes = Buffer.from(env.payload, "base64");
  let stmt;
  try { stmt = JSON.parse(payloadBytes.toString("utf8")); } catch { return null; }
  const subj = stmt?.predicateType === COSIGN_PREDICATE_TYPE && Array.isArray(stmt.subject) && stmt.subject.length === 1 ? stmt.subject[0] : null;
  if (subj?.digest?.sha256 !== digestHex || subj?.annotations?.commit !== releaseSha || subj?.annotations?.ref !== sourceRef) return null;
  const pt = Buffer.from(env.payloadType, "ascii");
  const pae = Buffer.concat([Buffer.from(`DSSEv1 ${pt.length} `), pt, Buffer.from(` ${payloadBytes.length} `), payloadBytes]);
  return { pae, signatures: env.signatures };
}

function verifyTsAgainstTsa({ tsrPath, tokenPath, sigPath, gen, tsa }) {
  if ((tsa.startMs !== null && gen.ms < tsa.startMs) || (tsa.endMs !== null && gen.ms > tsa.endMs)) return false;
  const tsOk = spawnSync("openssl", [
    "ts", "-verify", "-in", tsrPath, "-data", sigPath, "-CAfile", tsa.rootPem,
    "-untrusted", tsa.untrustedPem, "-attime", String(gen.epochSec),
  ], { encoding: "utf8" }).status === 0;
  if (!tsOk) return false;
  // Exact leaf pinning: -nointern ignores embedded certs in the TSR so only
  // trusted-root.json's leaf (certificates[0]) may satisfy CMS verification.
  const cmsArgs = [
    "cms", "-verify", "-inform", "DER", "-in", tokenPath, "-nointern",
    "-certfile", tsa.leafPem, "-CAfile", tsa.rootPem, ...(tsa.interPem ? ["-untrusted", tsa.interPem] : []),
    "-purpose", "timestampsign", "-attime", String(gen.epochSec), "-out", "/dev/null",
  ];
  return spawnSync("openssl", cmsArgs, { encoding: "utf8" }).status === 0;
}

export function verifyCosignCutoffBundles({ bundlesNdjson, digest, releaseSha, sourceRef, pubKeyPath, trustedRootPath, cutoffIso }) {
  const common = validateCommon({ digest, releaseSha, sourceRef, cutoffIso });
  if (common.error) return { ok: false, error: common.error };
  let pubPem;
  try { pubPem = readFileSync(pubKeyPath, "utf8").trim(); }
  catch (err) { return { ok: false, error: `could not read public key: ${err.message}` }; }
  if (!PUBLIC_KEY_PEM.test(pubPem)) return { ok: false, error: "public key file is not a single PUBLIC KEY PEM block" };
  const lines = String(bundlesNdjson ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { ok: false, error: "no signature bundles found" };

  const digestHex = digest.slice("sha256:".length);
  const workDir = mkdtempSync(join(tmpdir(), "cosign-cutoff-"));
  try {
    const tsaPems = loadTsaPems(trustedRootPath, workDir);
    const verifiedTimes = [];
    for (let bIdx = 0; bIdx < lines.length; bIdx++) {
      let bundle;
      try { bundle = JSON.parse(lines[bIdx]); }
      catch (err) { return { ok: false, error: `bundle[${bIdx}] is not valid JSON: ${err.message}` }; }
      const matched = extractMatchingPayload(bundle, { digestHex, releaseSha, sourceRef });
      const timestamps = bundle.verificationMaterial?.timestampVerificationData?.rfc3161Timestamps;
      if (!matched || !Array.isArray(timestamps) || timestamps.length === 0) continue;
      const paePath = join(workDir, `pae-${bIdx}.bin`);
      writeFileSync(paePath, matched.pae);

      for (let sIdx = 0; sIdx < matched.signatures.length; sIdx++) {
        const sigB64 = matched.signatures[sIdx]?.sig;
        if (typeof sigB64 !== "string" || sigB64.length === 0) continue;
        const sigPath = join(workDir, `sig-${bIdx}-${sIdx}.bin`);
        writeFileSync(sigPath, Buffer.from(sigB64, "base64"));
        if (spawnSync("openssl", ["dgst", "-sha256", "-verify", pubKeyPath, "-signature", sigPath, paePath], { encoding: "utf8" }).status !== 0) continue;
        for (let tIdx = 0; tIdx < timestamps.length; tIdx++) {
          const tsrB64 = timestamps[tIdx]?.signedTimestamp;
          if (typeof tsrB64 !== "string" || tsrB64.length === 0) continue;
          const tsrPath = join(workDir, `ts-${bIdx}-${sIdx}-${tIdx}.der`);
          const tokenPath = join(workDir, `tok-${bIdx}-${sIdx}-${tIdx}.der`);
          writeFileSync(tsrPath, Buffer.from(tsrB64, "base64"));
          const txt = spawnSync("openssl", ["ts", "-reply", "-in", tsrPath, "-text"], { encoding: "utf8" });
          const gen = txt.status === 0 ? parseOpenSslGenTime(txt.stdout) : null;
          if (!gen || spawnSync("openssl", ["ts", "-reply", "-in", tsrPath, "-token_out", "-out", tokenPath], { encoding: "utf8" }).status !== 0) continue;
          if (tsaPems.some((tsa) => verifyTsAgainstTsa({ tsrPath, tokenPath, sigPath, gen, tsa }))) verifiedTimes.push(gen);
        }
      }
    }
    if (verifiedTimes.length === 0) return { ok: false, error: "no verified RFC 3161 timestamp bound to a valid signature" };
    verifiedTimes.sort((a, b) => a.ms - b.ms);
    if (verifiedTimes[0].ms < common.cutoffMs) return { ok: true, genTime: verifiedTimes[0].iso, cutoff: cutoffIso };
    return { ok: false, error: `earliest verified timestamp ${verifiedTimes[0].iso} is not before cutoff ${cutoffIso}` };
  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

export function verifyCosignCutoff({ imageRef, digest, releaseSha, sourceRef, pubKeyPath, trustedRootPath, cutoffIso, cosignBin = process.env.COSIGN_BIN || "cosign", extraCosignArgs = [] }) {
  const common = validateCommon({ digest, releaseSha, sourceRef, cutoffIso });
  if (common.error) return { ok: false, error: common.error };
  if (typeof imageRef !== "string" || !imageRef.endsWith(`@${digest}`)) return { ok: false, error: `image ref '${imageRef}' does not end with '@${digest}'` };
  if (!IMAGE_REF_NAME.test(imageRef.slice(0, -(digest.length + 1)))) return { ok: false, error: `image ref '${imageRef}' has an invalid repository name` };

  const verifyRes = spawnSync(cosignBin, [
    "verify", "--key", pubKeyPath, "--trusted-root", trustedRootPath, "--use-signed-timestamps", "--insecure-ignore-tlog",
    ...extraCosignArgs, "-a", `commit=${releaseSha}`, "-a", `ref=${sourceRef}`, imageRef,
  ], { encoding: "utf8" });
  if (verifyRes.status !== 0) return { ok: false, error: `cosign verify failed (exit ${verifyRes.status ?? "null"})` };
  let payloads;
  try { payloads = JSON.parse(verifyRes.stdout); }
  catch (err) { return { ok: false, error: `could not parse cosign verify output JSON: ${err.message}` }; }
  const claims = verifyCosignPayloads({ payloads, digest, releaseSha, sourceRef });
  if (!claims.ok) return { ok: false, error: claims.error };

  const dlRes = spawnSync(cosignBin, ["download", "signature", ...extraCosignArgs, imageRef], { encoding: "utf8" });
  if (dlRes.status !== 0) return { ok: false, error: `cosign download signature failed (exit ${dlRes.status ?? "null"})` };
  return verifyCosignCutoffBundles({ bundlesNdjson: dlRes.stdout, digest, releaseSha, sourceRef, pubKeyPath, trustedRootPath, cutoffIso });
}

function main(args) {
  if (args.length !== 7) {
    console.error("::error::usage: node .github/scripts/cosign-cutoff.mjs <image-ref> <digest> <release-sha> <source-ref> <pub-key-file> <trusted-root-file> <cutoff-rfc3339>");
    process.exit(1);
  }
  const [imageRef, digest, releaseSha, sourceRef, pubKeyPath, trustedRootPath, cutoffIso] = args;
  const res = verifyCosignCutoff({ imageRef, digest, releaseSha, sourceRef, pubKeyPath, trustedRootPath, cutoffIso });
  if (!res.ok) { console.error(`::error::${res.error}`); process.exit(1); }
  console.log(`verified genTime=${res.genTime} < cutoff=${res.cutoff}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
