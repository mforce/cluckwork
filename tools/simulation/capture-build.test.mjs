import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";

function checkout(t) {
  const out = mkdtempSync("/tmp/cluckwork-capture.test-");
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const cwd = join(out, "checkout");
  const options = { cwd, encoding: "utf8" };
  const git = (...args) => execFileSync("git", args, options).trim();
  for (const path of [".gitignore", "web/.gitignore", "tools/simulation/build-sha.sh", "tools/verify/capture.sh"]) {
    const target = join(cwd, path);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(new URL(`../../${path}`, import.meta.url), target);
  }
  git("init", "-q", "--template=");
  git("add", ".");
  git("-c", "user.name=Simulation test", "-c", "user.email=sim-test@example.invalid",
    "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", "commit", "-qm", "fixture");
  return { cwd, git, options, out };
}

for (const [path, state] of [
  ["web/src/node_modules/react/index.js", "ignored"],
  ["web/public/coverage/logo.svg", "ignored"],
  ["web/src/App.js", "ignored"],
  ["web/.env.production.local", "ignored"],
  ["src/Cluckwork.Api/Ignored.cs", "ignored"],
  ["src/Cluckwork.Api/New.cs", "untracked"],
  ["web/src/New.tsx", "untracked"],
  ["web/.gitignore", "tracked"],
]) {
  test(`the simulation withholds the build SHA for ${state} input ${path}`, (t) => {
    const { cwd, git, options } = checkout(t);
    const buildSha = () => execFileSync("bash", ["tools/simulation/build-sha.sh"], options).trim();
    for (const scratch of [
      "web/node_modules/dependency", "web/lint/node_modules/dependency", "web/dist/bundle.js",
      "web/dev-dist/sw.js", "web/coverage/report", "web/.vite/cache", "web/tsconfig.app.tsbuildinfo", "web/.env",
      "src/Cluckwork.Api/bin/output.cs", "src/Cluckwork.Api/obj/generated.cs", "src/.vs/cache",
      "tools/simulation/.sim-cast.json", "tools/simulation/out/manifest.json", "tools/scratch",
    ]) {
      mkdirSync(dirname(join(cwd, scratch)), { recursive: true });
      writeFileSync(join(cwd, scratch), "scratch");
    }
    assert.equal(buildSha(), git("rev-parse", "HEAD"));
    mkdirSync(join(cwd, ".git/info"), { recursive: true });
    writeFileSync(join(cwd, ".git/info/exclude"), "/web/src/App.js\n/src/Cluckwork.Api/Ignored.cs\n");
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), "uncommitted input");
    if (state === "ignored") assert.equal(git("check-ignore", "--", path), path);
    assert.equal(buildSha(), "");
  });
}

const keep = "before-1280-light.png";
const frames = ["1280-light", "1280-dark", "390-light", "390-dark"].map((variant) => `after-${variant}.png`);

test("capture clears the attempted prefix even when the cast is missing", (t) => {
  const { options, out } = checkout(t);
  for (const name of [keep, ...frames]) writeFileSync(join(out, name), "prior frame");
  const result = spawnSync("bash", ["tools/verify/capture.sh", basename(out)], options);
  assert.ifError(result.error);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /no \.sim-cast\.json/);
  assert.deepEqual(readdirSync(out).sort(), [keep, "checkout"]);
});

for (const outcome of ["complete", "partial", "failure"]) {
  test(`capture runs just its spec and publishes only complete success (${outcome})`, (t) => {
    const { cwd, options, out } = checkout(t);
    for (const name of [keep, ...frames]) writeFileSync(join(out, name), "prior frame");
    writeFileSync(join(cwd, "tools/simulation/.sim-cast.json"), "{}");
    mkdirSync(join(cwd, "tools/simulation/ui/node_modules"), { recursive: true });
    const specs = join(cwd, "tools/simulation/ui/specs-screenshots");
    mkdirSync(specs);
    const stale = "verify-capture-stale-screenshots.spec.ts";
    writeFileSync(join(specs, stale), 'test("verify-capture stale", () => {});');
    const bin = join(out, "bin");
    mkdirSync(bin);
    writeFileSync(join(bin, "curl"), "#!/usr/bin/env bash\nexit 0\n", { mode: 0o755 });
    writeFileSync(join(bin, "npx"), `#!/usr/bin/env node
const assert = require("node:assert/strict");
const { readdirSync, readFileSync, writeFileSync } = require("node:fs");
const { join, resolve } = require("node:path");
const dir = "specs-screenshots";
const candidates = readdirSync(dir);
const spec = candidates.find((name) => name !== ${JSON.stringify(stale)});
assert.ok(spec, "Error: missing generated spec");
candidates.push(spec.replace("capture.test", "capture-test"), spec.replace("capture.test", "CAPTURE.test"));
const filters = process.argv.slice(2).filter((arg) => arg.startsWith("/")).map((arg) =>
  arg.endsWith("/") ? new RegExp(arg.slice(1, -1)) : new RegExp(arg, "i"));
const selected = candidates.filter((name) => !filters.length || filters.some((filter) => filter.test(resolve(dir, name))));
assert.deepEqual(selected, [spec], "Error: capture selected a stale spec");
const source = readFileSync(join(dir, spec), "utf8");
assert.match(source, /await assertBuildSha\\(page, EXPECTED_SHA\\);\\s+await page\\.screenshot/, "Error: capture skipped the build comparison");
const stage = JSON.parse(source.split("\\n").find((line) => line.startsWith("const OUT = ")).slice(12, -1));
for (const frame of ${JSON.stringify(outcome === "partial" ? frames.slice(0, 1) : frames)}) {
  writeFileSync(join(stage, frame), "new frame");
}
writeFileSync(join(stage, "extra.png"), "unvalidated frame");
console.log(${JSON.stringify(outcome === "failure" ? "Error: failed test" : "passed")});
process.exit(${outcome === "failure" ? 1 : 0});
`, { mode: 0o755 });

    const result = spawnSync("bash", ["tools/verify/capture.sh", basename(out)], {
      ...options,
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
    });
    assert.ifError(result.error);
    assert.match(result.stdout, outcome === "failure" ? /Error: failed test/ : /passed/);
    const published = outcome === "complete" ? frames : [];
    assert.deepEqual(readdirSync(out).sort(), [keep, "bin", "checkout", ...published].sort());
    assert.deepEqual(readdirSync(specs), [stale]);
    if (outcome === "complete") {
      assert.equal(result.status, 0, result.stdout + result.stderr);
    } else {
      assert.equal(result.status, 1, result.stdout + result.stderr);
      assert.match(result.stderr, outcome === "partial" ? /missing evidence/ : /playwright exited 1/);
    }
  });
}
