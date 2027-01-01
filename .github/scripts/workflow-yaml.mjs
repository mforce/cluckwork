// Bounded GitHub Actions workflow job/step walker shared by CI guard tests
// (not a general YAML parser). Strips YAML comments for structural keys while
// keeping raw lines available for `run: |` shell bodies.

import assert from "node:assert/strict";

export const LITERAL_BLOCK_SCALAR = /^\|(?:[+-][0-9]*|[0-9]+[+-]?)?$/;
const BLOCK_SCALAR_OPENER = /^[|>](?:[+-][0-9]*|[0-9]+[+-]?)?$/;
const NESTED_BLOCK_OPENER = /:[ \t]*[|>](?:[+-][0-9]*|[0-9]+[+-]?)?$/;

export function stripYamlComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote === "'") {
      if (ch === "'" && line[i + 1] === "'") {
        i++;
        continue;
      }
      if (ch === "'") quote = null;
    } else if (quote === '"') {
      if (ch === "\\") {
        i++;
        continue;
      }
      if (ch === '"') quote = null;
    } else {
      if (ch === "'" || ch === '"') quote = ch;
      else if (ch === "#" && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i).trimEnd();
    }
  }
  return line.trimEnd();
}

export function splitWorkflowJobs(rawText, { minJobs = 1, label = "workflow" } = {}) {
  assert.ok(
    !/[\r\u0085\u2028\u2029]/.test(rawText),
    `${label} must use LF line endings only (no CR, NEL, LS, or PS)`,
  );
  const rawLines = rawText.split("\n");
  const lines = rawLines.map(stripYamlComment);
  const jobsLine = lines.findIndex((line) => /^jobs:\s*$/.test(line));
  assert.ok(jobsLine >= 0, `${label} missing top-level jobs: key`);
  const preamble = lines.slice(0, jobsLine);
  const jobs = new Map();
  const rawJobs = new Map();
  let current = null;
  let currentRaw = null;
  for (let i = jobsLine + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^\S/.test(line)) break;
    const jobKey = /^  ([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (jobKey) {
      assert.ok(!jobs.has(jobKey[1]), `duplicate job key ${jobKey[1]} in ${label}`);
      current = [];
      currentRaw = [];
      jobs.set(jobKey[1], current);
      rawJobs.set(jobKey[1], currentRaw);
      continue;
    }
    if (current) {
      current.push(line);
      currentRaw.push(rawLines[i]);
    }
  }
  assert.ok(jobs.size >= minJobs, `expected at least ${minJobs} jobs in ${label}, found ${jobs.size}`);
  for (const [name, jobLines] of jobs) {
    assert.ok(jobLines.some((l) => l.trim() !== ""), `job ${name} block is empty`);
  }
  return { preamble, jobs, rawJobs, allLines: lines };
}

function expandParallelStep(stepLines, keys, { preserveBlank }) {
  assert.deepEqual([...keys.keys()], ["parallel"], "parallel: step must not carry sibling keys");
  assert.equal(keys.get("parallel"), "", "parallel: must open a block sequence with no inline value");
  const children = [];
  let current = null;
  for (let i = 1; i < stepLines.length; i++) {
    const rawLine = stepLines[i];
    if (rawLine.trim() === "") {
      if (current && preserveBlank) current.push("");
      continue;
    }
    const lead = /^ */.exec(rawLine)[0].length;
    if (/^          - /.test(rawLine)) {
      current = [rawLine.slice(4)];
      children.push(current);
      continue;
    }
    if (stripYamlComment(rawLine).trim() === "") {
      if (current && lead >= 12) current.push(rawLine.slice(4));
      continue;
    }
    assert.ok(current !== null, `unexpected line before first parallel child step: ${rawLine}`);
    assert.ok(lead >= 12, `unexpected indentation (${lead}) inside parallel: ${rawLine}`);
    current.push(rawLine.slice(4));
  }
  assert.ok(children.length >= 1, "parallel: block is empty");
  for (const child of children) {
    assert.ok(!extractStepTopLevelKeys(child).has("parallel"), "nested parallel: blocks are not allowed");
  }
  return children;
}

// Validates each step's top-level keys strictly. Default `expandParallel: false`
// rejects any `parallel:` step so ordered jobs (publish, promote) cannot hide
// steps inside a parallel wrapper; `expandParallel: true` expands valid blocks.
export function extractSteps(jobLines, { preserveBlank = false, stripDash = false, expandParallel = false } = {}) {
  const stepsIdx = jobLines.findIndex((line) => /^    steps:\s*$/.test(stripYamlComment(line)));
  assert.ok(stepsIdx >= 0, "job missing steps: key");
  const rawSteps = [];
  let current = null;
  for (let i = stepsIdx + 1; i < jobLines.length; i++) {
    const line = jobLines[i];
    const stripped = stripYamlComment(line);
    if (/^    \S/.test(stripped)) break;
    if (/^      - /.test(line)) {
      current = [line];
      rawSteps.push(current);
      continue;
    }
    if (!current) assert.equal(stripped.trim(), "", `unexpected line before first step: ${line}`);
    else if (preserveBlank || line.trim() !== "") current.push(line);
  }
  assert.ok(rawSteps.length >= 1, "steps: block is empty");
  const steps = rawSteps.flatMap((step) => {
    const keys = extractStepTopLevelKeys(step);
    if (!keys.has("parallel")) return [step];
    assert.ok(expandParallel, "parallel: step is not allowed unless expandParallel is true");
    return expandParallelStep(step, keys, { preserveBlank });
  });
  return stripDash ? steps.map((s) => [s[0].slice(8), ...s.slice(1)]) : steps;
}

export function extractStepRunScript(stepLines) {
  const runIdx = stepLines.findIndex((line) => /^        run:\s*\|/.test(stripYamlComment(line)));
  assert.ok(runIdx >= 0, "step missing block-scalar run: |");
  let indent = null;
  const body = [];
  for (let i = runIdx + 1; i < stepLines.length; i++) {
    const line = stepLines[i];
    if (line.trim() === "") {
      body.push("");
      continue;
    }
    const lead = /^ +/.exec(line)?.[0].length ?? 0;
    if (indent === null) {
      assert.ok(lead > 8, "run: | body must be indented deeper than run:");
      indent = lead;
    }
    if (lead < indent) break;
    body.push(line.slice(indent));
  }
  const script = body.join("\n");
  assert.ok(script.trim().length > 0, "extracted run: | script is empty");
  return script;
}

const SINGLE_LINE_STEP_KEYS = new Set(["name", "id", "uses", "if", "run"]);

// Strict top-level key reader for a single step returned by `extractSteps`
// (indent 6 dash + single space, indent 8 keys). Returns a Map of key ->
// raw trimmed rest-of-line value. Rejects wider dash spacing, spaces before
// `:`, quoted keys, tabs, duplicate keys, multiline plain-scalar continuations
// under pinned step fields (`name`, `id`, `uses`, `if`, plain-scalar `run`),
// and any unreadable key-level line instead of skipping them.
export function extractStepTopLevelKeys(stepLines) {
  assert.ok(Array.isArray(stepLines) && stepLines.length >= 1, "step is empty");
  const keys = new Map();

  const first = stripYamlComment(stepLines[0]);
  const firstMatch = /^      - ([A-Za-z0-9_-]+):(?:[ \t]+(.*))?$/.exec(first);
  assert.ok(firstMatch, `unreadable step first line: ${stepLines[0]}`);
  const firstVal = (firstMatch[2] ?? "").trim();
  keys.set(firstMatch[1], firstVal);
  let currentKey = firstMatch[1];
  let inBlockScalar = BLOCK_SCALAR_OPENER.test(firstVal);
  let blockIndent = 8;

  for (let i = 1; i < stepLines.length; i++) {
    const rawLine = stepLines[i];
    if (rawLine.trim() === "") continue;
    const lead = /^ */.exec(rawLine)[0].length;
    assert.notEqual(rawLine[lead], "\t", `tab indentation inside step: ${rawLine}`);

    if (inBlockScalar) {
      if (lead > blockIndent) continue;
      inBlockScalar = false;
    }

    const stripped = stripYamlComment(rawLine);
    if (stripped.trim() === "") continue;
    const sLead = /^ */.exec(stripped)[0].length;
    assert.ok(sLead >= 8, `unexpected indentation < 8 inside step: ${rawLine}`);

    if (sLead > 8) {
      assert.ok(
        !SINGLE_LINE_STEP_KEYS.has(currentKey),
        `unexpected continuation line under step ${currentKey}: ${rawLine}`,
      );
      if (NESTED_BLOCK_OPENER.test(stripped)) {
        inBlockScalar = true;
        blockIndent = sLead;
      }
      continue;
    }

    const keyMatch = /^        ([A-Za-z0-9_-]+):(?:[ \t]+(.*))?$/.exec(stripped);
    assert.ok(keyMatch, `unreadable step key line: ${rawLine}`);
    assert.ok(!keys.has(keyMatch[1]), `duplicate step key '${keyMatch[1]}'`);
    const val = (keyMatch[2] ?? "").trim();
    keys.set(keyMatch[1], val);
    currentKey = keyMatch[1];
    if (BLOCK_SCALAR_OPENER.test(val)) {
      inBlockScalar = true;
      blockIndent = 8;
    }
  }

  assert.ok(keys.size >= 1, "step has no top-level keys");
  return keys;
}

export function unquoteYamlScalar(value) {
  const trimmed = value.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

// Strict parser for a step's nested mapping (`with:` or `env:`) at indent 10.
// Supports single-line scalars, plus literal block scalars (`|`) when
// `allowLiteralBlock` is true (default for `with:`, false for `env:` so
// trailing-newline block scalars cannot silently pass single-line env checks).
// Rejects folded block scalars (`>`), quoted keys, spaces before `:`, tabs,
// duplicate keys, merge keys (`<<`), flow mappings, and unreadable entries.
export function extractStepMapping(stepLines, blockKey, { allowLiteralBlock = blockKey === "with" } = {}) {
  assert.ok(Array.isArray(stepLines) && stepLines.length >= 1, "step is empty");
  const idx = stepLines.findIndex((l) => new RegExp(`^      (?:- |  )${blockKey}:\\s*$`).test(stripYamlComment(l)));
  assert.ok(idx >= 0, `step missing ${blockKey}: block`);

  const entries = new Map();
  let i = idx + 1;
  while (i < stepLines.length) {
    const rawLine = stepLines[i];
    if (rawLine.trim() === "") {
      i++;
      continue;
    }
    const rawLead = /^ */.exec(rawLine)[0].length;
    assert.notEqual(rawLine[rawLead], "\t", `tab indentation inside ${blockKey}: ${rawLine}`);
    const stripped = stripYamlComment(rawLine);
    if (stripped.trim() === "") {
      i++;
      continue;
    }
    const lead = /^ */.exec(stripped)[0].length;
    if (lead <= 8) break;
    assert.equal(lead, 10, `unexpected indentation (${lead}) inside ${blockKey}: ${rawLine}`);

    const m = /^          ([A-Za-z0-9_-]+):(?:[ \t]+(.*))?$/.exec(stripped);
    assert.ok(m, `unreadable ${blockKey}: entry: ${rawLine}`);
    const key = m[1];
    assert.ok(!entries.has(key), `duplicate ${blockKey}.${key} key in step`);
    const rawVal = (m[2] ?? "").trim();

    assert.ok(!/^>/.test(rawVal), `folded block scalar not allowed for ${blockKey}.${key}: ${rawLine}`);

    if (LITERAL_BLOCK_SCALAR.test(rawVal)) {
      assert.ok(allowLiteralBlock, `block scalar not allowed for ${blockKey}.${key}: ${rawLine}`);
      const body = [];
      let blockIndent = null;
      i++;
      while (i < stepLines.length) {
        const bLine = stepLines[i];
        if (bLine.trim() === "") {
          body.push("");
          i++;
          continue;
        }
        const bLead = /^ */.exec(bLine)[0].length;
        assert.notEqual(bLine[bLead], "\t", `tab indentation inside ${blockKey}.${key}: ${bLine}`);
        if (bLead <= 10) break;
        if (blockIndent === null) blockIndent = bLead;
        assert.ok(bLead >= blockIndent, `unexpected dedent inside ${blockKey}.${key}: ${bLine}`);
        body.push(bLine.slice(blockIndent));
        i++;
      }
      const joined = body.join("\n").replace(/\n+$/, "");
      assert.ok(joined.length > 0, `empty block scalar for ${blockKey}.${key}`);
      entries.set(key, joined);
      continue;
    }

    assert.ok(rawVal.length > 0, `missing value for ${blockKey}.${key}: ${rawLine}`);
    assert.ok(!rawVal.startsWith("*") && !rawVal.startsWith("{") && !rawVal.startsWith("["), `unsupported YAML form in ${blockKey}.${key}: ${rawLine}`);
    entries.set(key, unquoteYamlScalar(rawVal));
    i++;
  }

  assert.ok(entries.size > 0, `step ${blockKey}: block is empty`);
  return entries;
}

const SINGLE_LINE_JOB_KEYS = new Set(["name", "needs", "runs-on", "timeout-minutes"]);

// Strict top-level key reader for a job returned by `splitWorkflowJobs`
// (`rawJobs`, indent 4 keys). Rejects tabs, duplicate keys, unreadable indent-4
// lines, multiline continuations under single-line scalar keys (`name`, `needs`,
// `runs-on`, `timeout-minutes`), and multiline continuations under a plain
// (non-block-scalar) job `if:`.
export function extractJobTopLevelKeys(jobLines) {
  assert.ok(Array.isArray(jobLines) && jobLines.length >= 1, "job is empty");
  const keys = new Map();
  let currentKey = null;

  for (let i = 0; i < jobLines.length; i++) {
    const rawLine = jobLines[i];
    if (rawLine.trim() === "") continue;
    const lead = /^ */.exec(rawLine)[0].length;
    assert.notEqual(rawLine[lead], "\t", `tab indentation inside job: ${rawLine}`);

    const stripped = stripYamlComment(rawLine);
    if (stripped.trim() === "") continue;
    const sLead = /^ */.exec(stripped)[0].length;
    assert.ok(sLead >= 4, `unexpected indentation < 4 inside job: ${rawLine}`);

    if (sLead > 4) {
      assert.ok(
        !SINGLE_LINE_JOB_KEYS.has(currentKey),
        `unexpected continuation line under job ${currentKey}: ${rawLine}`,
      );
      if (currentKey === "if") {
        assert.match(
          keys.get("if") ?? "",
          BLOCK_SCALAR_OPENER,
          `unexpected continuation line under plain job if: ${rawLine}`,
        );
      }
      continue;
    }

    const keyMatch = /^    ([A-Za-z0-9_-]+):(?:[ \t]+(.*))?$/.exec(stripped);
    assert.ok(keyMatch, `unreadable job key line: ${rawLine}`);
    assert.ok(!keys.has(keyMatch[1]), `duplicate job key '${keyMatch[1]}'`);
    const val = (keyMatch[2] ?? "").trim();
    keys.set(keyMatch[1], val);
    currentKey = keyMatch[1];
  }

  assert.ok(keys.size >= 1, "job has no top-level keys");
  return keys;
}

// Strict parser for a job-level literal block scalar (e.g. `if: |`) at indent 4.
export function extractJobBlockScalar(jobLines, blockKey) {
  const idx = jobLines.findIndex((l) => new RegExp(`^    ${blockKey}:[ \\t]+`).test(stripYamlComment(l)));
  assert.ok(idx >= 0, `job missing ${blockKey}: block`);
  const opener = stripYamlComment(jobLines[idx]).slice(4 + blockKey.length + 1).trim();
  assert.match(opener, LITERAL_BLOCK_SCALAR, `job ${blockKey}: must use a literal '|' block scalar`);
  const body = [];
  let indent = null;
  for (let i = idx + 1; i < jobLines.length; i++) {
    const line = jobLines[i];
    if (line.trim() === "") {
      body.push("");
      continue;
    }
    const lead = /^ */.exec(line)[0].length;
    assert.notEqual(line[lead], "\t", `tab indentation inside job ${blockKey}: ${line}`);
    if (lead <= 4) break;
    if (indent === null) indent = lead;
    assert.ok(lead >= indent, `unexpected dedent inside job ${blockKey}: ${line}`);
    body.push(line.slice(indent));
  }
  const text = body.join("\n").replace(/\n+$/, "");
  assert.ok(text.length > 0, `empty job ${blockKey}: block scalar`);
  return text;
}

// Strict parser for a job-level single-line mapping (e.g. `env:` at indent 4,
// entries at indent 6). Rejects block scalars, tabs, duplicates, flow forms,
// and unreadable entries.
export function extractJobMapping(jobLines, blockKey) {
  const idx = jobLines.findIndex((l) => new RegExp(`^    ${blockKey}:\\s*$`).test(stripYamlComment(l)));
  assert.ok(idx >= 0, `job missing ${blockKey}: block`);
  const entries = new Map();
  for (let i = idx + 1; i < jobLines.length; i++) {
    const rawLine = jobLines[i];
    if (rawLine.trim() === "") continue;
    const rawLead = /^ */.exec(rawLine)[0].length;
    assert.notEqual(rawLine[rawLead], "\t", `tab indentation inside job ${blockKey}: ${rawLine}`);
    const stripped = stripYamlComment(rawLine);
    if (stripped.trim() === "") continue;
    const lead = /^ */.exec(stripped)[0].length;
    if (lead <= 4) break;
    assert.equal(lead, 6, `unexpected indentation (${lead}) inside job ${blockKey}: ${rawLine}`);
    const m = /^      ([A-Za-z0-9_-]+):(?:[ \t]+(.*))?$/.exec(stripped);
    assert.ok(m, `unreadable job ${blockKey}: entry: ${rawLine}`);
    const key = m[1];
    assert.ok(!entries.has(key), `duplicate job ${blockKey}.${key} key`);
    const rawVal = (m[2] ?? "").trim();
    assert.ok(!/^[|>]/.test(rawVal), `block scalar not allowed for job ${blockKey}.${key}: ${rawLine}`);
    assert.ok(rawVal.length > 0, `missing value for job ${blockKey}.${key}: ${rawLine}`);
    assert.ok(!rawVal.startsWith("*") && !rawVal.startsWith("{") && !rawVal.startsWith("["), `unsupported YAML form in job ${blockKey}.${key}: ${rawLine}`);
    entries.set(key, unquoteYamlScalar(rawVal));
  }
  assert.ok(entries.size > 0, `job ${blockKey}: block is empty`);
  return entries;
}

// Strict parser for a job's `permissions:` mapping (indent 4 key, indent 6 entries).
// Returns sorted `"scope:level"` strings.
export function extractJobPermissions(jobLines) {
  const permsIdx = jobLines.findIndex((line) => /^    permissions:\s*$/.test(stripYamlComment(line)));
  assert.ok(permsIdx >= 0, "job missing permissions block");
  const seen = new Set();
  const permEntries = [];
  for (let i = permsIdx + 1; i < jobLines.length; i++) {
    const stripped = stripYamlComment(jobLines[i]);
    if (stripped.trim() === "") continue;
    if (/^    \S/.test(stripped)) break;
    const m = /^      ([a-z-]+):[ \t]+([a-z]+)$/.exec(stripped);
    assert.ok(m, `unreadable permission entry: ${jobLines[i]}`);
    assert.ok(!seen.has(m[1]), `duplicate permission scope '${m[1]}'`);
    seen.add(m[1]);
    permEntries.push(`${m[1]}:${m[2]}`);
  }
  assert.ok(permEntries.length > 0, "job permissions block is empty");
  return permEntries.sort();
}

// Bounded block-style `strategy:` -> `matrix.include` reader. Rejects non-block
// `strategy:` (such as flow style), tabs, duplicate `fail-fast`/`include`, and
// any matrix key other than `include:`. Returns `{ failFast, rows }`.
export function extractMatrixStrategy(jobLines, label, hasStrategy = false) {
  const stratIdx = jobLines.findIndex((l) => /^    strategy:(?:[ \t]|$)/.test(stripYamlComment(l)));
  if (stratIdx < 0) {
    assert.ok(!hasStrategy, `${label}: unread strategy key`);
    return { failFast: null, rows: [{}] };
  }
  assert.match(
    stripYamlComment(jobLines[stratIdx]),
    /^    strategy:\s*$/,
    `${label}: strategy must be a block mapping: ${jobLines[stratIdx]}`,
  );
  const blockEnd = (start, maxIndent) => {
    for (let i = start + 1; i < jobLines.length; i++) {
      const s = stripYamlComment(jobLines[i]);
      if (s.trim() !== "" && /^ */.exec(s)[0].length <= maxIndent) return i;
    }
    return jobLines.length;
  };
  const stratEnd = blockEnd(stratIdx, 4);
  let failFast = null;
  let matIdx = -1;
  for (let i = stratIdx + 1; i < stratEnd; i++) {
    const raw = jobLines[i];
    if (raw.trim() === "") continue;
    assert.ok(!raw.includes("\t"), `${label}: tab in strategy: ${raw}`);
    const s = stripYamlComment(raw);
    if (s.trim() === "") continue;
    const lead = /^ */.exec(s)[0].length;
    if (lead === 6) {
      const ff = /^      fail-fast:[ \t]+(.+)$/.exec(s);
      if (ff) {
        assert.equal(failFast, null, `${label}: duplicate fail-fast`);
        failFast = unquoteYamlScalar(ff[1]);
      } else if (/^      matrix:\s*$/.test(s)) {
        assert.equal(matIdx, -1, `${label}: duplicate matrix:`);
        matIdx = i;
      }
    }
  }
  assert.ok(matIdx > stratIdx, `${label}: strategy block missing matrix:`);
  const matEnd = Math.min(blockEnd(matIdx, 6), stratEnd);
  let sawInclude = false;
  const rows = [];
  let row = null;
  for (let i = matIdx + 1; i < matEnd; i++) {
    const raw = jobLines[i];
    if (raw.trim() === "") continue;
    const s = stripYamlComment(raw);
    if (s.trim() === "") continue;
    const lead = /^ */.exec(s)[0].length;
    if (lead === 8) {
      assert.match(s, /^        include:\s*$/, `${label}: disallowed matrix key outside include: ${raw}`);
      assert.ok(!sawInclude, `${label}: duplicate matrix.include`);
      sawInclude = true;
      continue;
    }
    assert.ok(sawInclude, `${label}: unexpected matrix line before include: ${raw}`);
    const first = /^          - ([A-Za-z0-9_-]+):[ \t]+(.+)$/.exec(s);
    if (first) {
      row = { [first[1]]: unquoteYamlScalar(first[2]) };
      rows.push(row);
      continue;
    }
    const kv = /^            ([A-Za-z0-9_-]+):[ \t]+(.+)$/.exec(s);
    assert.ok(kv && row, `${label}: unreadable matrix.include line: ${raw}`);
    row[kv[1]] = unquoteYamlScalar(kv[2]);
  }
  assert.ok(sawInclude && rows.length >= 1, `${label}: matrix.include is missing or empty`);
  return { failFast, rows };
}

export function extractMatrixRows(jobLines, label, hasStrategy = false) {
  return extractMatrixStrategy(jobLines, label, hasStrategy).rows;
}

// Strict parser for `paths:` trigger blocks under `on:` (indent 4 `paths:`,
// indent 6 `- <pattern>` entries).
export function extractTriggerPathBlocks(rawText, { expectedBlocks = 2, label = "workflow" } = {}) {
  assert.ok(
    !/[\r\u0085\u2028\u2029]/.test(rawText),
    `${label} must use LF line endings only (no CR, NEL, LS, or PS)`,
  );
  const lines = rawText.split("\n");
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^    paths:\s*$/.test(stripYamlComment(lines[i]))) continue;
    const entries = [];
    let j = i + 1;
    for (; j < lines.length; j++) {
      const stripped = stripYamlComment(lines[j]);
      if (stripped.trim() === "") continue;
      const lead = /^ */.exec(stripped)[0].length;
      if (lead < 6) break;
      const m = /^      - (.+)$/.exec(stripped);
      assert.ok(m, `unreadable paths entry in ${label}: ${lines[j]}`);
      entries.push(unquoteYamlScalar(m[1]));
    }
    assert.ok(entries.length > 0, `empty paths: block in ${label}`);
    blocks.push(entries);
    i = j - 1;
  }
  assert.equal(blocks.length, expectedBlocks, `expected ${expectedBlocks} paths blocks in ${label}, found ${blocks.length}`);
  return blocks;
}

// Strips shell `#` comments from a `run: |` script. Tracks single and double
// quotes (with `\"` escapes) across lines plus unquoted `\` escapes; does not
// support an escaped whitespace character directly before a comment separator,
// unquoted `${...}` containing whitespace before `#`, or heredocs.
export function stripShellComments(script) {
  let quote = null;
  return script
    .split("\n")
    .map((line) => {
      let escapedPrev = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (quote === "'") {
          if (ch === "'") quote = null;
          escapedPrev = false;
        } else if (quote === '"') {
          if (ch === "\\") {
            i++;
            escapedPrev = false;
            continue;
          }
          if (ch === '"') quote = null;
          escapedPrev = false;
        } else {
          if (ch === "\\") {
            i++;
            escapedPrev = true;
            continue;
          }
          if (ch === "'" || ch === '"') {
            quote = ch;
          } else if (ch === "#" && (i === 0 || (!escapedPrev && /\s/.test(line[i - 1])))) {
            return line.slice(0, i).trimEnd();
          }
          escapedPrev = false;
        }
      }
      return line;
    })
    .join("\n");
}
