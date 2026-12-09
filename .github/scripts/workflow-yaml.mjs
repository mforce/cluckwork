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
  assert.ok(!rawText.includes("\r"), `${label} must use LF line endings`);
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
