// Bounded GitHub Actions workflow job/step walker shared by CI guard tests
// (not a general YAML parser). Strips YAML comments for structural keys while
// keeping raw lines available for `run: |` shell bodies.

import assert from "node:assert/strict";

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

export function extractSteps(jobLines, { preserveBlank = false, stripDash = false } = {}) {
  const stepsIdx = jobLines.findIndex((line) => /^    steps:\s*$/.test(stripYamlComment(line)));
  assert.ok(stepsIdx >= 0, "job missing steps: key");
  const steps = [];
  let current = null;
  for (let i = stepsIdx + 1; i < jobLines.length; i++) {
    const line = jobLines[i];
    if (/^    \S/.test(stripYamlComment(line))) break;
    if (/^      - /.test(line)) {
      current = [stripDash ? line.slice(8) : line];
      steps.push(current);
      continue;
    }
    if (current && (preserveBlank || line.trim() !== "")) current.push(line);
  }
  assert.ok(steps.length >= 1, "steps: block is empty");
  return steps;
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

// Strict top-level key reader for a single step returned by `extractSteps`
// (indent 6 dash + single space, indent 8 keys). Returns a Map of key ->
// raw trimmed rest-of-line value. Rejects wider dash spacing, spaces before
// `:`, quoted keys, tabs, duplicate keys, multiline continuations under
// `uses:`, and any unreadable key-level line instead of skipping them.
export function extractStepTopLevelKeys(stepLines) {
  assert.ok(Array.isArray(stepLines) && stepLines.length >= 1, "step is empty");
  const keys = new Map();
  const blockScalarOpener = /^[|>](?:[+-][0-9]*|[0-9]+[+-]?)?$/;
  const nestedBlockOpener = /:[ \t]*[|>](?:[+-][0-9]*|[0-9]+[+-]?)?$/;

  const first = stripYamlComment(stepLines[0]);
  const firstMatch = /^      - ([A-Za-z0-9_-]+):(?:[ \t]+(.*))?$/.exec(first);
  assert.ok(firstMatch, `unreadable step first line: ${stepLines[0]}`);
  const firstVal = (firstMatch[2] ?? "").trim();
  keys.set(firstMatch[1], firstVal);
  let currentKey = firstMatch[1];
  let inBlockScalar = blockScalarOpener.test(firstVal);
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
      assert.notEqual(currentKey, "uses", `unexpected continuation line under uses: ${rawLine}`);
      if (nestedBlockOpener.test(stripped)) {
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
    if (blockScalarOpener.test(val)) {
      inBlockScalar = true;
      blockIndent = 8;
    }
  }

  assert.ok(keys.size >= 1, "step has no top-level keys");
  return keys;
}

function unquoteYamlScalar(value) {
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
// Supports single-line scalars and literal block scalars (`|`), and rejects
// folded block scalars (`>`), quoted keys, spaces before `:`, tabs, duplicate
// keys, merge keys (`<<`), flow mappings, and unreadable entries.
export function extractStepMapping(stepLines, blockKey) {
  assert.ok(Array.isArray(stepLines) && stepLines.length >= 1, "step is empty");
  const idx = stepLines.findIndex((l) => new RegExp(`^      (?:- |  )${blockKey}:\\s*$`).test(stripYamlComment(l)));
  assert.ok(idx >= 0, `step missing ${blockKey}: block`);

  const entries = new Map();
  const literalBlockOpener = /^\|(?:[+-][0-9]*|[0-9]+[+-]?)?$/;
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

    if (literalBlockOpener.test(rawVal)) {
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

// Strips shell `#` comments from a `run: |` script while preserving `#` inside
// single quotes, double quotes, and `${...}` parameter expansions.
export function stripShellComments(script) {
  return script
    .split("\n")
    .map((line) => {
      let quote = null;
      let paramDepth = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (quote === "'") {
          if (ch === "'") quote = null;
        } else if (quote === '"') {
          if (ch === "\\") {
            i++;
            continue;
          }
          if (ch === '"') quote = null;
        } else {
          if (ch === "\\") {
            i++;
            continue;
          }
          if (ch === "'" || ch === '"') {
            quote = ch;
          } else if (ch === "$" && line[i + 1] === "{") {
            paramDepth++;
            i++;
          } else if (ch === "}" && paramDepth > 0) {
            paramDepth--;
          } else if (ch === "#" && paramDepth === 0 && (i === 0 || /\s/.test(line[i - 1]))) {
            return line.slice(0, i).trimEnd();
          }
        }
      }
      return line;
    })
    .join("\n");
}
