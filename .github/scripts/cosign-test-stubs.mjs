// Shared cosign pin expectations and curl/sha256sum stub builders for
// publish-sign.test.mjs and promote-harness.mjs (#1562).

import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const PINNED_COSIGN_VERSION = "v3.1.6";
export const PINNED_COSIGN_SHA256 = "318a99ade4156a0c4113aa983b46c0a0830fa7896a096c63121ee47b610a94c6";

export function installStubWrappers(binDir, entries) {
  for (const [name, target] of entries) {
    const wrapper = join(binDir, name);
    writeFileSync(wrapper, `#!/bin/sh\nexec "${process.execPath}" "${target}" "$@"\n`);
    chmodSync(wrapper, 0o755);
  }
}

// Writes curl and sha256sum stub scripts into `dir` and installs executable
// wrappers into `binDir`. When `scanModuleUrl` is provided, each stub scans
// `state.scanDirs` for `state.sentinels` and records `leakedToDisk` on its log
// event (used by publish-sign.test.mjs to prove private keys stay off disk).
export function writeCosignDownloadStubs({ dir, binDir, scanModuleUrl = null }) {
  const curlImpl = join(dir, "curl-stub.mjs");
  const sha256Impl = join(dir, "sha256sum-stub.mjs");

  const scanImport = scanModuleUrl
    ? `import { scanDirsForSentinels } from ${JSON.stringify(scanModuleUrl)};\n`
    : "";
  const scanLine = scanModuleUrl
    ? "const leakedToDisk = scanDirsForSentinels(state.scanDirs, state.sentinels);\n"
    : "";
  const leakField = scanModuleUrl ? ", leakedToDisk" : "";

  writeFileSync(
    curlImpl,
    `
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
${scanImport}const state = JSON.parse(readFileSync(process.env.STUB_STATE, "utf8"));
const args = process.argv.slice(2);
const outIdx = args.indexOf("-o");
const outPath = outIdx >= 0 ? args[outIdx + 1] : "";
const url = args.find((a) => a.startsWith("https://")) ?? "";
${scanLine}appendFileSync(process.env.STUB_LOG, JSON.stringify({ cmd: "curl", url, outPath${leakField} }) + "\\n");
if (state.curlExitCode !== 0) process.exit(state.curlExitCode);
writeFileSync(outPath, "#!/bin/sh\\nexec \\"" + process.execPath + "\\" \\"" + state.cosignImpl + "\\" \\"$@\\"\\n");
process.exit(0);
`,
  );

  writeFileSync(
    sha256Impl,
    `
import { appendFileSync, existsSync, readFileSync } from "node:fs";
${scanImport}const state = JSON.parse(readFileSync(process.env.STUB_STATE, "utf8"));
const stdin = readFileSync(0, "utf8");
const args = process.argv.slice(2);
const match = /^([0-9a-f]{64})  (.+)$/.exec(stdin.trim());
const targetExists = match ? existsSync(match[2]) : false;
${scanLine}appendFileSync(process.env.STUB_LOG, JSON.stringify({ cmd: "sha256sum", args, stdin: stdin.trim(), targetExists${leakField} }) + "\\n");
if (!match || !targetExists) process.exit(1);
process.exit(state.sha256ExitCode);
`,
  );

  installStubWrappers(binDir, [
    ["curl", curlImpl],
    ["sha256sum", sha256Impl],
  ]);
}
