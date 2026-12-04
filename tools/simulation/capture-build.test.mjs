import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";

function checkout(t) {
  const out = mkdtempSync("/tmp/cluckwork-capture-test-");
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

for (const path of [
  "web/src/node_modules/react/index.js",
  "web/public/coverage/logo.svg",
  "web/src/App.js",
  "web/.env.production.local",
]) {
  test(`the simulation withholds the build SHA for ignored input ${path}`, (t) => {
    const { cwd, git, options } = checkout(t);
    const buildSha = () => execFileSync("bash", ["tools/simulation/build-sha.sh"], options).trim();
    for (const scratch of [
      "web/node_modules/dependency", "web/lint/node_modules/dependency", "web/dist/bundle.js",
      "web/dev-dist/sw.js", "web/coverage/report", "web/.vite/cache", "web/tsconfig.app.tsbuildinfo", "web/.env", "tools/scratch",
    ]) {
      mkdirSync(dirname(join(cwd, scratch)), { recursive: true });
      writeFileSync(join(cwd, scratch), "scratch");
    }
    assert.equal(buildSha(), git("rev-parse", "HEAD"));
    mkdirSync(join(cwd, ".git/info"), { recursive: true });
    writeFileSync(join(cwd, ".git/info/exclude"), "/web/src/App.js\n");
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), "uncommitted input");
    assert.equal(git("check-ignore", "--", path), path);
    assert.equal(buildSha(), "");
  });
}

test("capture clears the attempted prefix even when the cast is missing", (t) => {
  const { options, out } = checkout(t);
  const keep = "before-1280-light.png";
  const frames = ["1280-light", "1280-dark", "390-light", "390-dark"].map((variant) => `after-${variant}.png`);
  for (const name of [keep, ...frames]) writeFileSync(join(out, name), "prior frame");
  const result = spawnSync("bash", ["tools/verify/capture.sh", basename(out)], options);
  assert.ifError(result.error);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /no \.sim-cast\.json/);
  assert.deepEqual(readdirSync(out).sort(), [keep, "checkout"]);
});
