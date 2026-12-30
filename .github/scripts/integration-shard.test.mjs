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
  groupMethodsByClass,
  loadAdvisoryWeights,
  parseListedMethods,
  partitionClasses,
} from "./integration-shard.mjs";
import {
  extractJobTopLevelKeys,
  extractMatrixStrategy,
  extractStepMapping,
  extractStepRunScript,
  extractSteps,
  extractStepTopLevelKeys,
  extractTriggerPathBlocks,
  splitWorkflowJobs,
  unquoteYamlScalar,
} from "./workflow-yaml.mjs";

const CLI = fileURLToPath(new URL("./integration-shard.mjs", import.meta.url));
const WEIGHTS_PATH = fileURLToPath(new URL("./integration-shard-weights.json", import.meta.url));

function formatFqnList(methods) {
  return `${methods.join("\n")}\n`;
}

function parseNeedsList(rawNeeds) {
  const m = /^\[([^\]]+)\]$/.exec(rawNeeds.trim());
  assert.ok(m, `expected inline needs array, got ${rawNeeds}`);
  return m[1].split(",").map((s) => unquoteYamlScalar(s)).filter(Boolean);
}

function normalizeShellStatements(script) {
  return script
    .replace(/\\\n[ \t]*/g, " ")
    .split("\n")
    .map((l) => l.trim().replace(/[ \t]+/g, " "))
    .filter(Boolean);
}

function extractFoldedStepRun(stepLines) {
  const runIdx = stepLines.findIndex((line) => /^        run:\s*>-\s*$/.test(line));
  assert.ok(runIdx >= 0, "step missing folded block-scalar run: >-");
  let indent = null;
  let sawBlankAfterBody = false;
  const body = [];
  for (let i = runIdx + 1; i < stepLines.length; i++) {
    const line = stepLines[i];
    if (line.trim() === "") {
      if (body.length > 0) sawBlankAfterBody = true;
      continue;
    }
    const lead = /^ +/.exec(line)?.[0].length ?? 0;
    if (lead <= 8) break;
    assert.equal(sawBlankAfterBody, false, "interior blank line not allowed in run: >- block");
    if (indent === null) indent = lead;
    assert.equal(lead, indent, `ragged indentation in run: >- block: ${line}`);
    body.push(line.trim());
  }
  assert.ok(body.length > 0, "extracted run: >- command is empty");
  return body.join(" ").replace(/[ \t]+/g, " ");
}

test("parseListedMethods parses one-FQN-per-line output, nested classes, generics, and deduplicates overloads", () => {
  const input = formatFqnList([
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

test("parseListedMethods and buildRunSettingsXml reject VSTest filter metacharacters, XML specials, and malformed lines", () => {
  for (const ch of ["|", "&", "~", "=", "!", "(", ")", "\\", "<", ">", '"', "'"]) {
    const badMethod = `Cluckwork.Api.IntegrationTests.BadTests.Case${ch}One`;
    assert.throws(() => parseListedMethods(formatFqnList([badMethod])), `parse rejected ${ch}`);
    assert.throws(() => buildRunSettingsXml([badMethod]), `build rejected ${ch}`);
  }
  for (const [label, badList] of [
    ["empty string", ""],
    ["only blank lines", "\n\n"],
    ["leading whitespace", "    Cluckwork.Api.IntegrationTests.ATests.M1\n"],
    ["console banner line", "The following Tests are available:\nNs.A.M1\n"],
    ["content after trailing blank line", "Ns.A.M1\n\nNs.B.M2\n"],
    ["Unicode NEL", "Ns.A.M1\u0085Ns.B.M2\n"],
    ["bare CR", "Ns.A.M1\rNs.B.M2\n"],
    ["method without class prefix", "BareMethod\n"],
    ["space inside method", "Ns.A.Bad Name\n"],
  ]) {
    assert.throws(() => parseListedMethods(badList), label);
  }
});

test("buildRunSettingsXml sets TreatNoTestsAsError and emits exact FullyQualifiedName filter", () => {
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
      "    <TreatNoTestsAsError>true</TreatNoTestsAsError>",
      "    <TestCaseFilter>FullyQualifiedName=Cluckwork.Api.IntegrationTests.Outer+Inner.First|FullyQualifiedName=Cluckwork.Api.IntegrationTests.Second.Run</TestCaseFilter>",
      "  </RunConfiguration>",
      "</RunSettings>",
      "",
    ].join("\n"),
  );
  assert.throws(() => buildRunSettingsXml([]));
});

test("case-colliding classes and methods stay in one shard and never duplicate across VSTest case-insensitive filters", () => {
  const methods = [
    "Probe.Capital.Case",
    "Probe.CAPITAL.Case",
    "Probe.Capital.Other",
    "Probe.CAPITAL.Second",
    "Probe.Alpha.Run",
    "Probe.Beta.Run",
    "Probe.Gamma.Run",
  ];
  const parsed = parseListedMethods(formatFqnList(methods));
  const grouped = groupMethodsByClass(parsed);
  assert.equal(grouped.size, 4, "Probe.Capital and Probe.CAPITAL must fold into one class group");

  const shards = partitionClasses(grouped, 4, new Map());
  const shardsContainingProbeCapital = shards.filter((s) =>
    s.methods.some((m) => m.toLowerCase().startsWith("probe.capital.")),
  );
  assert.equal(shardsContainingProbeCapital.length, 1, "case-colliding class members must live in exactly one shard");
  assert.deepEqual(
    shardsContainingProbeCapital[0].methods.map((m) => m.toLowerCase()).sort(),
    ["probe.capital.case", "probe.capital.other", "probe.capital.second"],
  );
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
  const committedWeights = loadAdvisoryWeights(WEIGHTS_PATH);
  assert.ok(committedWeights.size >= 10, "weights floor");
  const weights = new Map(committedWeights);
  weights.set("cluckwork.api.integrationtests.deletedlegacytests", 999.0);

  for (const activeWeights of [weights, new Map()]) {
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

  assert.throws(() => partitionClasses(groupMethodsByClass(["Ns.A.M1", "Ns.B.M1"]), 4, new Map()));
});

test("CLI reads --list-file, writes valid .runsettings across all 4 shards, and fails closed on bad inputs", (t) => {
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
  const listPath = join(dir, "fqn-list.txt");
  writeFileSync(listPath, formatFqnList(methods));

  const emittedMethods = [];
  for (let shard = 1; shard <= 4; shard++) {
    const outPath = join(dir, `shard-${shard}.runsettings`);
    const res = spawnSync(
      process.execPath,
      [CLI, "--shard", String(shard), "--total", "4", "--weights", WEIGHTS_PATH, "--list-file", listPath, "--out", outPath],
      { encoding: "utf8" },
    );
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, new RegExp(`^Shard ${shard}/4:`));
    const xml = readFileSync(outPath, "utf8");
    assert.match(xml, /<TreatNoTestsAsError>true<\/TreatNoTestsAsError>/);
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
    [CLI, "--shard", "5", "--total", "4", "--list-file", listPath, "--out", badOut],
    { encoding: "utf8" },
  );
  assert.notEqual(badRes.status, 0);

  const badWeights = join(dir, "bad-weights.json");
  writeFileSync(badWeights, JSON.stringify({ "Ns.ATests": -5 }));
  const badWeightsRes = spawnSync(
    process.execPath,
    [CLI, "--shard", "1", "--total", "4", "--weights", badWeights, "--list-file", listPath, "--out", badOut],
    { encoding: "utf8" },
  );
  assert.notEqual(badWeightsRes.status, 0);

  for (const dupFlag of [
    ["--shard", "1", "--shard", "2", "--total", "4", "--list-file", listPath, "--out", badOut],
    ["--shard", "1", "--total", "4", "--total", "4", "--list-file", listPath, "--out", badOut],
    ["--shard", "1", "--total", "4", "--list-file", listPath, "--list-file", listPath, "--out", badOut],
    ["--shard", "1", "--total", "4", "--list-file", listPath, "--out", badOut, "--out", badOut],
    ["--shard", "1", "--total", "4", "--weights", WEIGHTS_PATH, "--weights", WEIGHTS_PATH, "--list-file", listPath, "--out", badOut],
  ]) {
    const dupRes = spawnSync(process.execPath, [CLI, ...dupFlag], { encoding: "utf8" });
    assert.notEqual(dupRes.status, 0, `duplicate flag must fail closed: ${dupFlag.join(" ")}`);
  }

  const dupCaseWeights = join(dir, "dup-case-weights.json");
  writeFileSync(dupCaseWeights, JSON.stringify({ "Ns.ATests": 10, "Ns.atests": 20 }));
  assert.throws(() => loadAdvisoryWeights(dupCaseWeights));
});

test("ci.yml wires tests, integration-tests (4 shards, fail-fast), integration-summary (Tests (integration)), and publish.needs", () => {
  const raw = readFileSync(new URL("../workflows/ci.yml", import.meta.url), "utf8");
  const { rawJobs } = splitWorkflowJobs(raw, { minJobs: 8, label: "ci.yml" });

  // `tests` runs only the 3 fast projects, fail-fast: true, unconditional, exact project paths.
  const testsLines = rawJobs.get("tests");
  assert.ok(testsLines, "ci.yml missing tests job");
  const testsKeys = extractJobTopLevelKeys(testsLines);
  assert.equal(testsKeys.get("name"), "Tests (${{ matrix.group }})", "tests job name must stay pinned for ruleset 24852475");
  assert.equal(testsKeys.has("needs"), false, "tests job must not depend on skippable jobs");
  assert.equal(testsKeys.has("if"), false, "tests job must not carry job-level if:");
  assert.equal(testsKeys.has("continue-on-error"), false, "tests job must not carry continue-on-error:");
  const testsStrategy = extractMatrixStrategy(testsLines, "ci.yml:tests", testsKeys.has("strategy"));
  assert.equal(testsStrategy.failFast, "true", "tests must set fail-fast: true");
  assert.deepEqual(
    testsStrategy.rows.map((r) => [r.group, r.project]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    [
      ["apphost", "tests/Cluckwork.AppHost.Tests"],
      ["application", "tests/Cluckwork.Application.Tests"],
      ["domain", "tests/Cluckwork.Domain.Tests"],
    ],
    "tests matrix must hold exact group/project pairs for apphost, application, domain",
  );
  const testsSteps = extractSteps(testsLines, { preserveBlank: true });
  const testsTestStep = testsSteps.map(extractStepTopLevelKeys).find((m) => m.get("name") === "Test");
  assert.ok(testsTestStep, "tests missing Test step");
  assert.equal(testsTestStep.has("if"), false, "tests Test step must not carry if:");
  assert.equal(testsTestStep.has("continue-on-error"), false, "tests Test step must not carry continue-on-error:");
  assert.equal(
    testsTestStep.get("run"),
    "dotnet test ${{ matrix.project }} --configuration Release --no-restore --verbosity normal",
    "tests Test step must run the exact matrix.project dotnet test command",
  );

  // `integration-tests` runs 4 shards, fail-fast: true, gated fail-closed on backend_skip (#1654).
  const intLines = rawJobs.get("integration-tests");
  assert.ok(intLines, "ci.yml missing integration-tests job");
  const intKeys = extractJobTopLevelKeys(intLines);
  assert.equal(intKeys.get("needs"), "[changes]", "integration-tests must depend on [changes]");
  assert.equal(
    intKeys.get("if"),
    "${{ !cancelled() && needs.changes.outputs.backend_skip != 'true' }}",
    "integration-tests must gate fail-closed on backend_skip",
  );
  assert.equal(intKeys.has("continue-on-error"), false, "integration-tests must not carry continue-on-error:");
  const intStrategy = extractMatrixStrategy(intLines, "ci.yml:integration-tests", intKeys.has("strategy"));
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
  assert.equal(intMaps[shardStepIdx].has("continue-on-error"), false, "Compute shard test filter must not carry continue-on-error:");
  assert.equal(intMaps[testStepIdx].has("if"), false, "Test step must be unconditional");
  assert.equal(intMaps[testStepIdx].has("continue-on-error"), false, "Test step must not carry continue-on-error:");

  const shardScript = extractStepRunScript(intSteps[shardStepIdx]);
  assert.deepEqual(
    normalizeShellStatements(shardScript),
    [
      "set -euo pipefail",
      'list_file="$RUNNER_TEMP/integration-tests-fqn-${{ matrix.shard }}.txt"',
      'dotnet vstest tests/Cluckwork.Api.IntegrationTests/bin/Release/net11.0/Cluckwork.Api.IntegrationTests.dll --ListFullyQualifiedTests --ListTestsTargetPath:"$list_file" -- xUnit.PreEnumerateTheories=false',
      'node .github/scripts/integration-shard.mjs --shard "${{ matrix.shard }}" --total 4 --weights .github/scripts/integration-shard-weights.json --list-file "$list_file" --out "$RUNNER_TEMP/integration-shard-${{ matrix.shard }}.runsettings"',
    ],
    "Compute shard test filter must run the exact discovery and sharding commands",
  );
  assert.equal(
    extractFoldedStepRun(intSteps[testStepIdx]),
    'dotnet test tests/Cluckwork.Api.IntegrationTests --configuration Release --no-build --verbosity normal --settings "$RUNNER_TEMP/integration-shard-${{ matrix.shard }}.runsettings" --blame-hang-timeout 5m --blame-hang-dump-type mini --results-directory TestResults --logger "trx;LogFileName=integration-shard-${{ matrix.shard }}.trx"',
    "integration-tests Test step must run the exact sharded dotnet test command",
  );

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
  assert.deepEqual(parseNeedsList(summaryKeys.get("needs") ?? ""), ["changes", "integration-tests"]);
  assert.equal(summaryKeys.get("if"), "${{ always() }}");
  assert.equal(summaryKeys.has("continue-on-error"), false);

  const summarySteps = extractSteps(summaryLines, { preserveBlank: true });
  assert.equal(summarySteps.length, 1, "integration-summary must have exactly 1 step");
  const summaryStepKeys = extractStepTopLevelKeys(summarySteps[0]);
  assert.equal(summaryStepKeys.has("if"), false, "integration-summary step must not carry if:");
  assert.equal(summaryStepKeys.has("continue-on-error"), false);
  const summaryEnv = extractStepMapping(summarySteps[0], "env");
  assert.equal(summaryEnv.get("INTEGRATION_RESULT"), "${{ needs.integration-tests.result }}");
  assert.equal(summaryEnv.get("BACKEND_SKIP"), "${{ needs.changes.outputs.backend_skip }}");

  const summaryScript = extractStepRunScript(summarySteps[0]);
  const runSummary = (result, backendSkip) =>
    spawnSync("bash", ["-euo", "pipefail", "-c", summaryScript], {
      encoding: "utf8",
      env: {
        PATH: process.env.PATH ?? "/usr/bin:/bin",
        INTEGRATION_RESULT: result,
        BACKEND_SKIP: backendSkip,
      },
    });
  for (const [result, backendSkip, expected] of [
    ["success", "false", 0],
    ["success", "", 0],
    ["success", "true", 0],
    ["skipped", "true", 0],
    ["skipped", "false", 1],
    ["skipped", "", 1],
    ["skipped", "TRUE", 1],
    ["failure", "false", 1],
    ["failure", "true", 1],
    ["cancelled", "false", 1],
    ["cancelled", "true", 1],
    ["", "false", 1],
    ["", "true", 1],
  ]) {
    assert.equal(
      runSummary(result, backendSkip).status,
      expected,
      `integration-summary (${JSON.stringify(result)}, backend_skip=${JSON.stringify(backendSkip)}) must exit ${expected}`,
    );
  }

  // `publish` waits directly on `tests` AND `integration-tests` (never only on summary).
  const publishLines = rawJobs.get("publish");
  assert.ok(publishLines, "ci.yml missing publish job");
  const publishNeeds = parseNeedsList(extractJobTopLevelKeys(publishLines).get("needs") ?? "");
  assert.ok(publishNeeds.includes("tests"), "publish.needs must include tests");
  assert.ok(publishNeeds.includes("integration-tests"), "publish.needs must include integration-tests");
  assert.ok(!publishNeeds.includes("integration-summary"), "publish.needs must depend on integration-tests, not integration-summary");
});

test("plain-scalar run continuations and ragged or blank-split folded run blocks fail closed", () => {
  for (const [label, stepLines] of [
    [
      "continued --list-tests under plain run:",
      [
        "      - name: Test",
        "        run: dotnet test ${{ matrix.project }} --configuration Release --no-restore --verbosity normal",
        "          --list-tests",
      ],
    ],
    [
      "continued || true under plain run:",
      [
        "      - name: Test",
        "        run: dotnet test ${{ matrix.project }} --configuration Release --no-restore --verbosity normal",
        "          || true",
      ],
    ],
  ]) {
    assert.throws(() => extractStepTopLevelKeys(stepLines), label);
  }

  // Block-scalar `run: |` and `run: >-` continue to parse cleanly.
  assert.equal(
    extractStepTopLevelKeys([
      "      - name: Block",
      "        run: |",
      "          echo ok",
    ]).get("run"),
    "|",
  );
  assert.equal(
    extractFoldedStepRun([
      "      - name: Folded",
      "        run: >-",
      "          dotnet test proj",
      "          --no-build",
      "",
    ]),
    "dotnet test proj --no-build",
  );

  for (const [label, stepLines] of [
    [
      "over-indented --settings inside run: >-",
      [
        "      - name: Test",
        "        run: >-",
        "          dotnet test tests/Cluckwork.Api.IntegrationTests --no-build",
        "            --settings shard.runsettings",
      ],
    ],
    [
      "interior blank line inside run: >-",
      [
        "      - name: Test",
        "        run: >-",
        "          dotnet test tests/Cluckwork.Api.IntegrationTests --no-build",
        "",
        "          --settings shard.runsettings",
      ],
    ],
  ]) {
    assert.throws(() => extractFoldedStepRun(stepLines), label);
  }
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
