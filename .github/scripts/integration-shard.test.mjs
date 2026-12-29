// Self-tests for integration test sharding and ci.yml wiring (#1653).
// Run with `node --test .github/scripts/integration-shard.test.mjs`.

import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  buildRunSettingsXml,
  escapeXml,
  groupMethodsByClass,
  LIST_MARKER,
  loadAdvisoryWeights,
  parseListedMethods,
  partitionClasses,
} from "./integration-shard.mjs";
import {
  extractJobTopLevelKeys,
  extractStepMapping,
  extractStepRunScript,
  extractSteps,
  extractStepTopLevelKeys,
  extractTriggerPathBlocks,
  splitWorkflowJobs,
  stripYamlComment,
  unquoteYamlScalar,
} from "./workflow-yaml.mjs";

const CLI = fileURLToPath(new URL("./integration-shard.mjs", import.meta.url));
const WEIGHTS_PATH = fileURLToPath(new URL("./integration-shard-weights.json", import.meta.url));

function formatListTests(methods) {
  return [
    "Test run for /tmp/Cluckwork.Api.IntegrationTests.dll (.NETCoreApp,Version=v11.0)",
    LIST_MARKER,
    ...methods.map((m) => `    ${m}`),
    "",
  ].join("\n");
}

function parseNeedsList(rawNeeds) {
  const m = /^\[([^\]]+)\]$/.exec(rawNeeds.trim());
  assert.ok(m, `expected inline needs array, got ${rawNeeds}`);
  return m[1].split(",").map((s) => unquoteYamlScalar(s)).filter(Boolean);
}

function extractStrategyAndMatrixInclude(jobLines, label) {
  const stratIdx = jobLines.findIndex((l) => /^    strategy:\s*$/.test(stripYamlComment(l)));
  assert.ok(stratIdx >= 0, `${label}: missing block strategy:`);
  let stratEnd = jobLines.length;
  for (let i = stratIdx + 1; i < jobLines.length; i++) {
    const s = stripYamlComment(jobLines[i]);
    if (s.trim() !== "" && /^ */.exec(s)[0].length <= 4) {
      stratEnd = i;
      break;
    }
  }
  let failFast = null;
  let matIdx = -1;
  for (let i = stratIdx + 1; i < stratEnd; i++) {
    const s = stripYamlComment(jobLines[i]);
    if (/^      fail-fast:[ \t]+/.test(s)) {
      assert.equal(failFast, null, `${label}: duplicate fail-fast`);
      failFast = unquoteYamlScalar(s.split(":")[1]);
    } else if (/^      matrix:\s*$/.test(s)) {
      matIdx = i;
    }
  }
  assert.ok(matIdx > stratIdx, `${label}: missing matrix: under strategy:`);
  let matEnd = stratEnd;
  for (let i = matIdx + 1; i < stratEnd; i++) {
    const s = stripYamlComment(jobLines[i]);
    if (s.trim() !== "" && /^ */.exec(s)[0].length <= 6) {
      matEnd = i;
      break;
    }
  }
  let sawInclude = false;
  const rows = [];
  let row = null;
  for (let i = matIdx + 1; i < matEnd; i++) {
    const s = stripYamlComment(jobLines[i]);
    if (s.trim() === "") continue;
    const lead = /^ */.exec(s)[0].length;
    if (lead === 8) {
      assert.match(s, /^        include:\s*$/, `${label}: disallowed matrix key: ${jobLines[i]}`);
      sawInclude = true;
      continue;
    }
    assert.ok(sawInclude, `${label}: unexpected matrix line before include: ${jobLines[i]}`);
    const first = /^          - ([A-Za-z0-9_-]+):[ \t]+(.+)$/.exec(s);
    if (first) {
      row = { [first[1]]: unquoteYamlScalar(first[2]) };
      rows.push(row);
      continue;
    }
    const kv = /^            ([A-Za-z0-9_-]+):[ \t]+(.+)$/.exec(s);
    assert.ok(kv && row, `${label}: unreadable matrix.include line: ${jobLines[i]}`);
    row[kv[1]] = unquoteYamlScalar(kv[2]);
  }
  assert.ok(sawInclude && rows.length >= 1, `${label}: empty matrix.include`);
  return { failFast, rows };
}

test("parseListedMethods parses clean output, nested classes, generics, and deduplicates overloads", () => {
  const input = formatListTests([
    "Cluckwork.Api.IntegrationTests.ZTests.MethodB",
    "Cluckwork.Api.IntegrationTests.OuterTests+InnerTests.NestedCase",
    "Cluckwork.Api.IntegrationTests.OuterTests+Mid+Leaf.DeepNested",
    "Cluckwork.Api.IntegrationTests.GenericTests`1.GenericCase",
    "Cluckwork.Api.IntegrationTests.ZTests.MethodA",
    "Cluckwork.Api.IntegrationTests.ZTests.MethodA",
  ]);
  const parsed = parseListedMethods(input);
  assert.deepEqual(parsed, [
    "Cluckwork.Api.IntegrationTests.GenericTests`1.GenericCase",
    "Cluckwork.Api.IntegrationTests.OuterTests+InnerTests.NestedCase",
    "Cluckwork.Api.IntegrationTests.OuterTests+Mid+Leaf.DeepNested",
    "Cluckwork.Api.IntegrationTests.ZTests.MethodA",
    "Cluckwork.Api.IntegrationTests.ZTests.MethodB",
  ]);
  const grouped = groupMethodsByClass(parsed);
  assert.deepEqual([...grouped.keys()], [
    "Cluckwork.Api.IntegrationTests.GenericTests`1",
    "Cluckwork.Api.IntegrationTests.OuterTests+InnerTests",
    "Cluckwork.Api.IntegrationTests.OuterTests+Mid+Leaf",
    "Cluckwork.Api.IntegrationTests.ZTests",
  ]);
});

test("parseListedMethods and buildRunSettingsXml reject VSTest filter metacharacters and malformed input", () => {
  for (const ch of ["|", "&", "~", "=", "!", "(", ")", "\\"]) {
    const badMethod = `Cluckwork.Api.IntegrationTests.BadTests.Case${ch}One`;
    assert.throws(() => parseListedMethods(formatListTests([badMethod])), /metacharacter/, `parse ${ch}`);
    assert.throws(() => buildRunSettingsXml([badMethod]), /metacharacter/, `build ${ch}`);
  }
  for (const [label, badStdout] of [
    ["empty string", ""],
    ["missing header", "    Cluckwork.Api.IntegrationTests.ATests.M1\n"],
    ["duplicate header", `${formatListTests(["Ns.A.M1"])}\n${formatListTests(["Ns.B.M2"])}`],
    ["zero methods", `Test run for foo.dll\n${LIST_MARKER}\n`],
    ["unexpected footer line", `${formatListTests(["Ns.A.M1"])}Total tests: 1\n`],
    ["unindented line after marker", `${LIST_MARKER}\nNs.A.M1\n`],
    ["content after trailing blank line", `${LIST_MARKER}\n    Ns.A.M1\n\n    Ns.B.M2\n`],
    ["Unicode NEL", `${LIST_MARKER}\n    Ns.A.M1\u0085    Ns.B.M2\n`],
    ["bare CR", `${LIST_MARKER}\r    Ns.A.M1\n`],
    ["method without class prefix", formatListTests(["BareMethod"])],
    ["space inside method", formatListTests(["Ns.A.Bad Name"])],
  ]) {
    assert.throws(() => parseListedMethods(badStdout), label);
  }
});

test("escapeXml escapes all XML special characters and buildRunSettingsXml emits exact FullyQualifiedName filter", () => {
  assert.equal(escapeXml(`a&b<c>d"e'f`), "a&amp;b&lt;c&gt;d&quot;e&apos;f");
  const xml = buildRunSettingsXml([
    "Cluckwork.Api.IntegrationTests.Outer+Inner.First",
    "Cluckwork.Api.IntegrationTests.Second.Run",
  ]);
  assert.equal(
    xml,
    [
      '<?xml version="1.0" encoding="utf-8"?>',
      "<RunSettings>",
      "  <RunConfiguration>",
      "    <TestCaseFilter>FullyQualifiedName=Cluckwork.Api.IntegrationTests.Outer+Inner.First|FullyQualifiedName=Cluckwork.Api.IntegrationTests.Second.Run</TestCaseFilter>",
      "  </RunConfiguration>",
      "</RunSettings>",
      "",
    ].join("\n"),
  );
  assert.throws(() => buildRunSettingsXml([]), /empty method list/);
});

test("partitionClasses is complete, pairwise disjoint, class-cohesive, deterministic, and handles new and stale classes", () => {
  const sampleMethods = [
    "Cluckwork.Api.IntegrationTests.ProcessRoleGuardTests.M1",
    "Cluckwork.Api.IntegrationTests.ProcessRoleGuardTests.M2",
    "Cluckwork.Api.IntegrationTests.OtlpSubprocessExporterTests.M1",
    "Cluckwork.Api.IntegrationTests.AccountLifecycleCommandTests.M1",
    "Cluckwork.Api.IntegrationTests.SeedCommandTests.M1",
    "Cluckwork.Api.IntegrationTests.BrandNewUntrackedTests.A",
    "Cluckwork.Api.IntegrationTests.BrandNewUntrackedTests.B",
    "Cluckwork.Api.IntegrationTests.Outer+NestedTests.N1",
    "Cluckwork.Api.IntegrationTests.Outer+NestedTests.N2",
    "Cluckwork.Api.IntegrationTests.SmallTests.S1",
  ];
  const weights = {
    ...loadAdvisoryWeights(WEIGHTS_PATH),
    "Cluckwork.Api.IntegrationTests.DeletedLegacyTests": 999.0,
  };
  assert.ok(Object.keys(loadAdvisoryWeights(WEIGHTS_PATH)).length >= 10, "weights floor");

  for (const activeWeights of [weights, {}]) {
    const groupedA = groupMethodsByClass(sampleMethods);
    const groupedB = groupMethodsByClass([...sampleMethods].reverse());
    const shardsA = partitionClasses(groupedA, 4, activeWeights);
    const shardsB = partitionClasses(groupedB, 4, activeWeights);
    assert.deepEqual(shardsA, shardsB, "partition must be order-independent");

    const allAssignedClasses = shardsA.flatMap((s) => s.classes);
    const allAssignedMethods = shardsA.flatMap((s) => s.methods);
    assert.equal(allAssignedClasses.length, groupedA.size, "no duplicate or dropped classes");
    assert.deepEqual([...allAssignedClasses].sort(), [...groupedA.keys()].sort());
    assert.equal(allAssignedMethods.length, sampleMethods.length, "no duplicate or dropped methods");
    assert.deepEqual([...allAssignedMethods].sort(), [...sampleMethods].sort());
    assert.ok(
      allAssignedClasses.includes("Cluckwork.Api.IntegrationTests.BrandNewUntrackedTests"),
      "newly added class must be assigned automatically",
    );
    assert.ok(
      !allAssignedClasses.includes("Cluckwork.Api.IntegrationTests.DeletedLegacyTests"),
      "stale weight key must not inject a deleted class",
    );
    for (const shard of shardsA) {
      assert.ok(shard.classes.length >= 1 && shard.methods.length >= 1);
      for (const cls of shard.classes) {
        for (const m of groupedA.get(cls)) {
          assert.ok(shard.methods.includes(m), `class ${cls} must keep all its methods in one shard`);
        }
      }
    }
  }

  assert.throws(
    () => partitionClasses(groupMethodsByClass(["Ns.A.M1", "Ns.B.M1"]), 4, {}),
    /at least 4 test classes/,
  );
});

test("CLI writes valid .runsettings across all 4 shards and fails closed on bad inputs", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "integration-shard-cli-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const methods = [
    "Cluckwork.Api.IntegrationTests.ATests.M1",
    "Cluckwork.Api.IntegrationTests.ATests.M2",
    "Cluckwork.Api.IntegrationTests.BTests.M1",
    "Cluckwork.Api.IntegrationTests.CTests+Nested.M1",
    "Cluckwork.Api.IntegrationTests.DTests.M1",
    "Cluckwork.Api.IntegrationTests.ETests.M1",
  ];
  const stdin = formatListTests(methods);
  const emittedMethods = [];
  for (let shard = 1; shard <= 4; shard++) {
    const outPath = join(dir, `shard-${shard}.runsettings`);
    const res = spawnSync(
      process.execPath,
      [CLI, "--shard", String(shard), "--total", "4", "--weights", WEIGHTS_PATH, "--out", outPath],
      { input: stdin, encoding: "utf8" },
    );
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, new RegExp(`^Shard ${shard}/4:`));
    const xml = readFileSync(outPath, "utf8");
    const m = /<TestCaseFilter>([^<]+)<\/TestCaseFilter>/.exec(xml);
    assert.ok(m, `missing TestCaseFilter in shard ${shard}`);
    for (const clause of m[1].split("|")) {
      assert.ok(clause.startsWith("FullyQualifiedName="));
      emittedMethods.push(clause.slice("FullyQualifiedName=".length));
    }
  }
  assert.deepEqual([...emittedMethods].sort(), [...methods].sort());

  const badOut = join(dir, "bad.runsettings");
  const badRes = spawnSync(
    process.execPath,
    [CLI, "--shard", "5", "--total", "4", "--out", badOut],
    { input: stdin, encoding: "utf8" },
  );
  assert.notEqual(badRes.status, 0);

  const badWeights = join(dir, "bad-weights.json");
  writeFileSync(badWeights, JSON.stringify({ "Ns.ATests": -5 }));
  const badWeightsRes = spawnSync(
    process.execPath,
    [CLI, "--shard", "1", "--total", "4", "--weights", badWeights, "--out", badOut],
    { input: stdin, encoding: "utf8" },
  );
  assert.notEqual(badWeightsRes.status, 0);
});

test("ci.yml wires tests, integration-tests (4 shards, fail-fast), integration-summary (Tests (integration)), and publish.needs", () => {
  const raw = readFileSync(new URL("../workflows/ci.yml", import.meta.url), "utf8");
  const { rawJobs } = splitWorkflowJobs(raw, { minJobs: 8, label: "ci.yml" });

  // `tests` runs only the 3 fast projects, fail-fast: true, unconditional.
  const testsLines = rawJobs.get("tests");
  assert.ok(testsLines, "ci.yml missing tests job");
  const testsKeys = extractJobTopLevelKeys(testsLines);
  assert.equal(testsKeys.has("if"), false, "tests job must not carry job-level if:");
  assert.equal(testsKeys.has("continue-on-error"), false, "tests job must not carry continue-on-error:");
  const testsStrategy = extractStrategyAndMatrixInclude(testsLines, "ci.yml:tests");
  assert.equal(testsStrategy.failFast, "true", "tests must set fail-fast: true");
  assert.deepEqual(
    testsStrategy.rows.map((r) => r.group).sort(),
    ["apphost", "application", "domain"],
    "tests matrix must hold only apphost, application, domain",
  );

  // `integration-tests` runs 4 shards, fail-fast: true, unconditional.
  const intLines = rawJobs.get("integration-tests");
  assert.ok(intLines, "ci.yml missing integration-tests job");
  const intKeys = extractJobTopLevelKeys(intLines);
  assert.equal(intKeys.has("if"), false, "integration-tests must not carry job-level if:");
  assert.equal(intKeys.has("continue-on-error"), false, "integration-tests must not carry continue-on-error:");
  const intStrategy = extractStrategyAndMatrixInclude(intLines, "ci.yml:integration-tests");
  assert.equal(intStrategy.failFast, "true", "integration-tests must set fail-fast: true");
  assert.deepEqual(
    intStrategy.rows.map((r) => r.shard),
    ["1", "2", "3", "4"],
    "integration-tests matrix.include must declare shards 1..4",
  );

  const intSteps = extractSteps(intLines, { preserveBlank: true });
  const intMaps = intSteps.map(extractStepTopLevelKeys);
  const shardStepIdx = intMaps.findIndex((m) => m.get("name") === "Compute shard test filter");
  const testStepIdx = intMaps.findIndex((m) => m.get("name") === "Test");
  assert.ok(shardStepIdx >= 0, "integration-tests missing 'Compute shard test filter' step");
  assert.ok(testStepIdx > shardStepIdx, "Test step must run after Compute shard test filter");
  assert.equal(intMaps[shardStepIdx].has("if"), false, "Compute shard test filter must be unconditional");
  assert.equal(intMaps[testStepIdx].has("if"), false, "Test step must be unconditional");
  const shardScript = extractStepRunScript(intSteps[shardStepIdx]);
  assert.match(shardScript, /--list-tests\s+--\s+xUnit\.PreEnumerateTheories=false/);
  assert.match(shardScript, /node \.github\/scripts\/integration-shard\.mjs/);
  assert.match(shardScript, /--total 4/);
  assert.match(shardScript, /--weights \.github\/scripts\/integration-shard-weights\.json/);
  const testStepText = intSteps[testStepIdx].join("\n");
  assert.match(testStepText, /--settings\s+"\$RUNNER_TEMP\/integration-shard-\$\{\{\s*matrix\.shard\s*\}\}\.runsettings"/);

  const uploadArtifacts = intSteps
    .map((step, i) => ({ step, map: intMaps[i] }))
    .filter(({ map }) => (map.get("uses") ?? "").startsWith("actions/upload-artifact@"));
  assert.equal(uploadArtifacts.length, 2, "expected 2 upload-artifact steps in integration-tests");
  for (const { step } of uploadArtifacts) {
    const withMap = extractStepMapping(step, "with");
    assert.match(
      withMap.get("name") ?? "",
      /\$\{\{\s*matrix\.shard\s*\}\}/,
      `upload artifact name must include matrix.shard: ${withMap.get("name")}`,
    );
  }

  // `integration-summary` holds the required check name `Tests (integration)` and fails closed.
  const summaryLines = rawJobs.get("integration-summary");
  assert.ok(summaryLines, "ci.yml missing integration-summary job");
  const summaryKeys = extractJobTopLevelKeys(summaryLines);
  assert.equal(summaryKeys.get("name"), "Tests (integration)");
  assert.equal(summaryKeys.get("runs-on"), "ubuntu-26.04");
  assert.deepEqual(parseNeedsList(summaryKeys.get("needs") ?? ""), ["integration-tests"]);
  assert.equal(summaryKeys.get("if"), "${{ always() }}");
  assert.equal(summaryKeys.has("continue-on-error"), false);

  const summarySteps = extractSteps(summaryLines, { preserveBlank: true });
  assert.equal(summarySteps.length, 1, "integration-summary must have exactly 1 step");
  const summaryStepKeys = extractStepTopLevelKeys(summarySteps[0]);
  assert.equal(summaryStepKeys.has("if"), false, "integration-summary step must not carry if:");
  assert.equal(summaryStepKeys.has("continue-on-error"), false);
  const summaryEnv = extractStepMapping(summarySteps[0], "env");
  assert.equal(summaryEnv.get("INTEGRATION_RESULT"), "${{ needs.integration-tests.result }}");

  const summaryScript = extractStepRunScript(summarySteps[0]);
  const runSummary = (result) =>
    spawnSync("bash", ["-euo", "pipefail", "-c", summaryScript], {
      encoding: "utf8",
      env: { PATH: process.env.PATH ?? "/usr/bin:/bin", INTEGRATION_RESULT: result },
    });
  assert.equal(runSummary("success").status, 0, "summary must pass when integration-tests succeeded");
  for (const nonSuccess of ["failure", "cancelled", "skipped", ""]) {
    const res = runSummary(nonSuccess);
    assert.notEqual(res.status, 0, `summary must fail closed on INTEGRATION_RESULT=${JSON.stringify(nonSuccess)}`);
  }

  // `publish` waits directly on `tests` AND `integration-tests` (never only on summary).
  const publishLines = rawJobs.get("publish");
  assert.ok(publishLines, "ci.yml missing publish job");
  const publishNeeds = parseNeedsList(extractJobTopLevelKeys(publishLines).get("needs") ?? "");
  assert.ok(publishNeeds.includes("tests"), "publish.needs must include tests");
  assert.ok(publishNeeds.includes("integration-tests"), "publish.needs must include integration-tests");
  assert.ok(!publishNeeds.includes("integration-summary"), "publish.needs must depend on integration-tests, not integration-summary");
});

test("ci-scripts-tests.yml triggers on ci.yml and scripts and runs integration-shard.test.mjs", () => {
  const raw = readFileSync(new URL("../workflows/ci-scripts-tests.yml", import.meta.url), "utf8");
  for (const entries of extractTriggerPathBlocks(raw, { expectedBlocks: 2, label: "ci-scripts-tests.yml" })) {
    assert.ok(entries.includes(".github/workflows/ci.yml"), "paths block missing ci.yml");
    assert.ok(entries.includes(".github/scripts/**"), "paths block missing .github/scripts/**");
  }
  const { rawJobs } = splitWorkflowJobs(raw, { minJobs: 1, label: "ci-scripts-tests.yml" });
  const steps = extractSteps(rawJobs.get("scripts-tests"), { preserveBlank: true, expandParallel: true })
    .map(extractStepTopLevelKeys)
    .filter((m) => m.get("name") === "Run the integration sharding self-tests");
  assert.equal(steps.length, 1, "expected exactly one Run the integration sharding self-tests step");
  assert.deepEqual([...steps[0].keys()].sort(), ["name", "run"]);
  assert.equal(steps[0].get("run"), "node --test .github/scripts/integration-shard.test.mjs");
});
