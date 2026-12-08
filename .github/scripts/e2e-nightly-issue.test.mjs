// Self-tests for the nightly E2E failure/recovery issue reporter (#277).
// Run with `node --test .github/scripts/e2e-nightly-issue.test.mjs`.
//
// Uses a local mocked `gh` executable in a scratch directory; never calls the
// live GitHub API or mutates real issues.

import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  ASSIGNEE,
  DEFAULT_REF,
  ISSUE_MARKER,
  ISSUE_TITLE,
  isTrackedIssue,
  parseArgs,
  plan,
  shouldReport,
} from "./e2e-nightly-issue.mjs";

const CLI = fileURLToPath(new URL("./e2e-nightly-issue.mjs", import.meta.url));
const SHA = "b".repeat(40);
const REPO = "mforce/cluckwork";
const RUN_URL = "https://github.com/mforce/cluckwork/actions/runs/987654321";
const LIST_URL = `repos/${REPO}/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100`;

const trackedIssue = (number, over = {}) => ({
  number,
  title: ISSUE_TITLE,
  state: "open",
  body: `Nightly failed.\n\n${ISSUE_MARKER}`,
  user: { login: "github-actions[bot]" },
  assignees: [{ login: ASSIGNEE }],
  html_url: `https://github.com/${REPO}/issues/${number}`,
  ...over,
});

const baseCtx = (over = {}) => ({
  repo: REPO,
  sha: SHA,
  runUrl: RUN_URL,
  event: "schedule",
  ref: DEFAULT_REF,
  result: "failure",
  ...over,
});

// Stateful mock `gh` backed by a JSON file in a temp directory. Supports
// paginated open-issue lists, issue create/read/patch, comment create/read,
// and injected failures or read-back anomalies.
function withMockGh(initial, fn) {
  const dir = mkdtempSync(join(tmpdir(), "e2e-nightly-issue-"));
  try {
    const stateFile = join(dir, "state.json");
    const mockScript = join(dir, "mock-gh.mjs");
    mkdirSync(join(dir, "bin"));
    writeFileSync(
      stateFile,
      JSON.stringify({
        pages: initial.pages ?? [initial.issues ?? []],
        issues: initial.issues ?? (initial.pages ? initial.pages.flat() : []),
        comments: [],
        calls: [],
        nextIssue: initial.nextIssue ?? 500,
        nextComment: initial.nextComment ?? 9000,
        failOn: initial.failOn ?? null,
        corruptReadBack: initial.corruptReadBack ?? null,
      }),
    );

    writeFileSync(
      mockScript,
      `
import { readFileSync, writeFileSync } from "node:fs";
const statePath = process.env.MOCK_GH_STATE;
const state = JSON.parse(readFileSync(statePath, "utf8"));
const args = process.argv.slice(2);
let method = "GET";
let path = "";
let hasInput = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "-X") method = args[++i];
  else if (args[i] === "--input") { hasInput = true; i++; }
  else if (args[i] === "api" || args[i] === "--paginate" || args[i] === "--slurp") continue;
  else path = args[i];
}
const rawIn = hasInput ? readFileSync(0, "utf8") : "";
const payload = rawIn ? JSON.parse(rawIn) : null;
const op = method + " " + path;
state.calls.push({ method, path, args, payload });
const save = () => writeFileSync(statePath, JSON.stringify(state));
const ok = (obj) => process.stdout.end(JSON.stringify(obj));

if (state.failOn && op.includes(state.failOn)) {
  save();
  process.stderr.write("mock gh api error on " + op + "\\n");
  process.exit(1);
}

if (method === "GET" && path.includes("/issues?state=open")) {
  save();
  ok(state.pages);
} else if (method === "POST" && /\\/issues$/.test(path)) {
  const number = state.nextIssue++;
  const created = {
    number,
    title: payload.title,
    body: payload.body,
    state: "open",
    user: { login: "github-actions[bot]" },
    assignees: (payload.assignees ?? []).map((login) => ({ login })),
    html_url: "https://github.com/mforce/cluckwork/issues/" + number,
  };
  state.issues.push(created);
  save();
  ok(created);
} else if (method === "POST" && /\\/issues\\/(\\d+)\\/comments$/.test(path)) {
  const commentPost = /\\/issues\\/(\\d+)\\/comments$/.exec(path);
  const id = state.nextComment++;
  const comment = { id, issue_number: Number(commentPost[1]), body: payload.body };
  state.comments.push(comment);
  save();
  ok(comment);
} else if (method === "GET" && /\\/issues\\/comments\\/(\\d+)$/.test(path)) {
  const commentGet = /\\/issues\\/comments\\/(\\d+)$/.exec(path);
  const found = state.comments.find((c) => c.id === Number(commentGet[1]));
  save();
  if (!found) { process.stderr.write("comment not found\\n"); process.exit(1); }
  const out = state.corruptReadBack === "comment" ? { ...found, body: "corrupted" } : found;
  ok(out);
} else if (method === "PATCH" && /\\/issues\\/(\\d+)$/.test(path)) {
  const issueMatch = /\\/issues\\/(\\d+)$/.exec(path);
  const found = state.issues.find((x) => x.number === Number(issueMatch[1]));
  if (!found) { save(); process.stderr.write("issue not found\\n"); process.exit(1); }
  Object.assign(found, payload);
  save();
  ok(found);
} else if (method === "GET" && /\\/issues\\/(\\d+)$/.test(path)) {
  const issueMatch = /\\/issues\\/(\\d+)$/.exec(path);
  const found = state.issues.find((x) => x.number === Number(issueMatch[1]));
  save();
  if (!found) { process.stderr.write("issue not found\\n"); process.exit(1); }
  let out = found;
  if (state.corruptReadBack === "create") out = { ...found, assignees: [] };
  if (state.corruptReadBack === "create-body") out = { ...found, body: "Nightly failed without sha or link\\n\\n" + "<!-- cluckwork-nightly-e2e-failure -->" };
  if (state.corruptReadBack === "close") out = { ...found, state: "open" };
  ok(out);
} else {
  save();
  process.stderr.write("unhandled mock gh request: " + op + "\\n");
  process.exit(1);
}
`,
    );

    const ghWrapper = join(dir, "bin", "gh");
    writeFileSync(ghWrapper, `#!/bin/sh\nexec "${process.execPath}" "${mockScript}" "$@"\n`, { mode: 0o755 });

    const run = (overrides = {}) => {
      const ctx = baseCtx(overrides);
      const res = spawnSync(
        process.execPath,
        [
          CLI,
          "--repo", ctx.repo,
          "--sha", ctx.sha,
          "--run-url", ctx.runUrl,
          "--event", ctx.event,
          "--ref", ctx.ref,
          "--result", ctx.result,
        ],
        {
          encoding: "utf8",
          env: {
            ...process.env,
            PATH: `${join(dir, "bin")}:${process.env.PATH}`,
            MOCK_GH_STATE: stateFile,
          },
        },
      );
      return { res, state: JSON.parse(readFileSync(stateFile, "utf8")) };
    };

    return fn(run);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("first failure creates one issue titled 'Nightly E2E failing', assigned to mforce, with run link, SHA, and marker, then reads it back", () => {
  withMockGh({ issues: [] }, (run) => {
    const { res, state } = run({ result: "failure" });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /created #500/);
    assert.equal(state.issues.length, 1);
    const created = state.issues[0];
    assert.equal(created.title, ISSUE_TITLE);
    assert.deepEqual(created.assignees, [{ login: ASSIGNEE }]);
    assert.ok(created.body.includes(RUN_URL));
    assert.ok(created.body.includes(SHA));
    assert.ok(created.body.includes(ISSUE_MARKER));
    assert.deepEqual(
      state.calls.map((c) => `${c.method} ${c.path}`),
      [
        `GET ${LIST_URL}`,
        `POST repos/${REPO}/issues`,
        `GET repos/${REPO}/issues/500`,
      ],
    );
  });
});

test("repeat failure reuses and updates the existing open issue across paginated results without duplicating", () => {
  const prItem = {
    number: 10,
    title: ISSUE_TITLE,
    state: "open",
    body: ISSUE_MARKER,
    user: { login: "github-actions[bot]" },
    pull_request: { url: "https://api.github.com/repos/mforce/cluckwork/pulls/10" },
  };
  const existing = trackedIssue(42);
  withMockGh({ pages: [[prItem], [existing]] }, (run) => {
    const { res, state } = run({ result: "failure" });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /updated #42/);
    assert.equal(state.issues.filter((i) => !i.pull_request).length, 1);
    assert.equal(state.comments.length, 1);
    assert.equal(state.comments[0].issue_number, 42);
    assert.ok(state.comments[0].body.includes(RUN_URL));
    assert.ok(state.comments[0].body.includes(SHA));
    assert.deepEqual(
      state.calls.map((c) => `${c.method} ${c.path}`),
      [
        `GET ${LIST_URL}`,
        `POST repos/${REPO}/issues/42/comments`,
        `GET repos/${REPO}/issues/comments/9000`,
      ],
    );
  });
});

test("actual successful e2e run posts recovery link and closes the open tracking issue, verified by read-back", () => {
  withMockGh({ issues: [trackedIssue(42)] }, (run) => {
    const { res, state } = run({ result: "success" });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /closed #42/);
    assert.equal(state.comments.length, 1);
    assert.equal(state.comments[0].issue_number, 42);
    assert.ok(state.comments[0].body.includes(RUN_URL));
    assert.ok(state.comments[0].body.includes(SHA));
    assert.equal(state.issues[0].state, "closed");
    assert.equal(state.issues[0].state_reason, "completed");
    assert.deepEqual(
      state.calls.map((c) => `${c.method} ${c.path}`),
      [
        `GET ${LIST_URL}`,
        `POST repos/${REPO}/issues/42/comments`,
        `GET repos/${REPO}/issues/comments/9000`,
        `PATCH repos/${REPO}/issues/42`,
        `GET repos/${REPO}/issues/42`,
      ],
    );
  });
});

test("main workflow_dispatch reports both failure and recovery", () => {
  withMockGh({ issues: [] }, (run) => {
    const { res, state } = run({ event: "workflow_dispatch", ref: DEFAULT_REF, result: "failure" });
    assert.equal(res.status, 0, res.stderr);
    assert.equal(state.issues.length, 1);
    assert.equal(state.issues[0].title, ISSUE_TITLE);
    assert.equal(state.issues[0].state, "open");
  });

  withMockGh({ issues: [trackedIssue(42)] }, (run) => {
    const { res, state } = run({ event: "workflow_dispatch", ref: DEFAULT_REF, result: "success" });
    assert.equal(res.status, 0, res.stderr);
    assert.equal(state.issues[0].state, "closed");
  });
});

test("paginated open-issue payload over 1 MiB succeeds without ENOBUFS", () => {
  const filler = "x".repeat(8192);
  const page1 = Array.from({ length: 160 }, (_, idx) => ({
    number: 1000 + idx,
    title: `Unrelated bot issue ${idx}`,
    state: "open",
    body: filler,
    user: { login: "github-actions[bot]" },
  }));
  const existing = trackedIssue(42);
  assert.ok(Buffer.byteLength(JSON.stringify([page1, [existing]]), "utf8") > 1024 * 1024);
  withMockGh({ pages: [page1, [existing]] }, (run) => {
    const { res, state } = run({ result: "failure" });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /updated #42/);
    assert.equal(state.comments.length, 1);
    assert.equal(state.comments[0].issue_number, 42);
  });
});

test("skipped or cancelled e2e is a no-op and makes no GitHub API calls", () => {
  for (const result of ["skipped", "cancelled"]) {
    withMockGh({ issues: [trackedIssue(42)] }, (run) => {
      const { res, state } = run({ result });
      assert.equal(res.status, 0, res.stderr);
      assert.match(res.stdout, /no-op/);
      assert.equal(state.calls.length, 0, `expected zero gh calls for ${result}`);
      assert.equal(state.issues[0].state, "open");
      assert.equal(state.comments.length, 0);
    });
  }
});

test("manual feature-branch dispatch is a no-op for both failure and success and cannot clear a main failure", () => {
  for (const result of ["failure", "success"]) {
    withMockGh({ issues: [trackedIssue(42)] }, (run) => {
      const { res, state } = run({
        event: "workflow_dispatch",
        ref: "refs/heads/feat/experiment",
        result,
      });
      assert.equal(res.status, 0, res.stderr);
      assert.match(res.stdout, /no-op/);
      assert.equal(state.calls.length, 0);
      assert.equal(state.issues[0].state, "open");
      assert.equal(state.comments.length, 0);
    });
  }
});

test("existing unrelated issues are never updated or closed", () => {
  const unrelated = [
    { number: 1, title: "Nightly E2E failing", state: "open", body: "Human report without marker", user: { login: "mforce" } },
    { number: 2, title: "Nightly E2E failing", state: "open", body: `Human quoting ${ISSUE_MARKER}`, user: { login: "mforce" } },
    { number: 3, title: "Other E2E bug", state: "open", body: ISSUE_MARKER, user: { login: "github-actions[bot]" } },
    { number: 4, title: "Nightly E2E failing", state: "closed", body: ISSUE_MARKER, user: { login: "github-actions[bot]" } },
  ];
  for (const u of unrelated) assert.equal(isTrackedIssue(u), false, `issue #${u.number} must not match`);

  // On failure: creates a new tracked issue rather than commenting on unrelated ones.
  withMockGh({ issues: unrelated }, (run) => {
    const { res, state } = run({ result: "failure" });
    assert.equal(res.status, 0, res.stderr);
    assert.equal(state.comments.length, 0);
    assert.equal(state.issues.length, unrelated.length + 1);
    assert.equal(state.issues.at(-1).number, 500);
  });

  // On success: leaves every unrelated issue untouched and open.
  withMockGh({ issues: unrelated }, (run) => {
    const { res, state } = run({ result: "success" });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /no-op/);
    assert.equal(state.calls.length, 1);
    assert.equal(state.comments.length, 0);
    assert.equal(state.issues[0].state, "open");
    assert.equal(state.issues[1].state, "open");
    assert.equal(state.issues[2].state, "open");
  });
});

test("no previous open issue + actual success is a clean no-op with zero writes", () => {
  withMockGh({ issues: [] }, (run) => {
    const { res, state } = run({ result: "success" });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /no-op/);
    assert.deepEqual(
      state.calls.map((c) => `${c.method} ${c.path}`),
      [`GET ${LIST_URL}`],
    );
    assert.equal(state.issues.length, 0);
    assert.equal(state.comments.length, 0);
  });
});

test("API errors fail the job loudly and never silently close an issue when recovery comment fails", () => {
  // Lookup error
  withMockGh({ issues: [], failOn: "GET repos/" }, (run) => {
    const { res, state } = run({ result: "failure" });
    assert.equal(res.status, 1);
    assert.equal(state.calls.length, 1);
  });

  // Create error
  withMockGh({ issues: [], failOn: "POST repos/mforce/cluckwork/issues" }, (run) => {
    const { res } = run({ result: "failure" });
    assert.equal(res.status, 1);
  });

  // Repeat failure comment error
  withMockGh({ issues: [trackedIssue(42)], failOn: "POST repos/mforce/cluckwork/issues/42/comments" }, (run) => {
    const { res } = run({ result: "failure" });
    assert.equal(res.status, 1);
  });

  // Recovery comment error must NOT close the issue
  withMockGh({ issues: [trackedIssue(42)], failOn: "POST repos/mforce/cluckwork/issues/42/comments" }, (run) => {
    const { res, state } = run({ result: "success" });
    assert.equal(res.status, 1);
    assert.equal(state.issues[0].state, "open");
    assert.ok(!state.calls.some((c) => c.method === "PATCH"));
  });

  // Recovery close error
  withMockGh({ issues: [trackedIssue(42)], failOn: "PATCH repos/mforce/cluckwork/issues/42" }, (run) => {
    const { res } = run({ result: "success" });
    assert.equal(res.status, 1);
  });
});

test("read-back verification mismatch fails the job", () => {
  withMockGh({ issues: [], corruptReadBack: "create" }, (run) => {
    const { res } = run({ result: "failure" });
    assert.equal(res.status, 1);
    assert.match(res.stderr, /read-back verification failed/);
  });

  withMockGh({ issues: [], corruptReadBack: "create-body" }, (run) => {
    const { res } = run({ result: "failure" });
    assert.equal(res.status, 1);
    assert.match(res.stderr, /read-back verification failed/);
  });

  withMockGh({ issues: [trackedIssue(42)], corruptReadBack: "comment" }, (run) => {
    const { res } = run({ result: "failure" });
    assert.equal(res.status, 1);
    assert.match(res.stderr, /read-back verification failed/);
  });

  withMockGh({ issues: [trackedIssue(42)], corruptReadBack: "close" }, (run) => {
    const { res } = run({ result: "success" });
    assert.equal(res.status, 1);
    assert.match(res.stderr, /read-back verification failed/);
  });
});

test("plan and argument validation reject invalid inputs and unexpected events", () => {
  assert.equal(shouldReport({ event: "pull_request", ref: DEFAULT_REF, result: "failure" }).ok, false);
  assert.equal(shouldReport({ event: "schedule", ref: "refs/tags/v1.0.0", result: "success" }).ok, false);
  assert.deepEqual(plan(baseCtx({ result: "skipped" }), [trackedIssue(42)])[0].kind, "noop");
  assert.throws(() => parseArgs(["--repo", "badrepo", "--sha", SHA, "--run-url", RUN_URL, "--event", "schedule", "--ref", DEFAULT_REF, "--result", "failure"]), /--repo/);
  assert.throws(() => parseArgs(["--repo", REPO, "--sha", "notasha", "--run-url", RUN_URL, "--event", "schedule", "--ref", DEFAULT_REF, "--result", "failure"]), /--sha/);
  assert.throws(() => parseArgs(["--repo", REPO, "--sha", SHA, "--run-url", "http://insecure", "--event", "schedule", "--ref", DEFAULT_REF, "--result", "failure"]), /--run-url/);
});

// Strips YAML comments outside single/double quotes so inline comments such as
// `issues: write # note` cannot hide a permission line and comments cannot fake
// required clauses. Bounded to the workflow layout below, not a general parser.
function stripYamlComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote === "'") {
      if (ch === "'" && line[i + 1] === "'") { i++; continue; }
      if (ch === "'") quote = null;
    } else if (quote === '"') {
      if (ch === "\\") { i++; continue; }
      if (ch === '"') quote = null;
    } else {
      if (ch === "'" || ch === '"') quote = ch;
      else if (ch === "#" && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i).trimEnd();
    }
  }
  return line.trimEnd();
}

function splitWorkflowJobs(rawText) {
  assert.ok(!rawText.includes("\r"), "workflow must use LF line endings");
  const lines = rawText.split("\n").map(stripYamlComment);
  const jobsLine = lines.findIndex((line) => /^jobs:\s*$/.test(line));
  assert.ok(jobsLine >= 0, "workflow missing top-level jobs: key");
  const preamble = lines.slice(0, jobsLine);
  const jobs = new Map();
  let current = null;
  for (let i = jobsLine + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^\S/.test(line)) break;
    const jobKey = /^  ([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (jobKey) {
      assert.ok(!jobs.has(jobKey[1]), `duplicate job key ${jobKey[1]}`);
      current = [];
      jobs.set(jobKey[1], current);
      continue;
    }
    if (current) current.push(line);
  }
  assert.ok(jobs.size >= 3, `expected at least 3 jobs in e2e-smoke.yml, found ${jobs.size}`);
  for (const [name, jobLines] of jobs) {
    assert.ok(jobLines.some((l) => l.trim() !== ""), `job ${name} block is empty`);
  }
  return { preamble, jobs, allLines: lines };
}

function extractJobScalar(jobLines, key) {
  const header = new RegExp(`^    ${key}:\\s*(.*)$`);
  const matches = jobLines.flatMap((line, idx) => (header.test(line) ? [idx] : []));
  assert.equal(matches.length, 1, `expected exactly one job-level ${key}: key, found ${matches.length}`);
  const idx = matches[0];
  const rest = header.exec(jobLines[idx])[1].trim();
  if (!/^[|>][-+]?$/.test(rest)) return rest;
  const body = [];
  for (let i = idx + 1; i < jobLines.length; i++) {
    const line = jobLines[i];
    if (line.trim() === "") continue;
    if (!/^ {6,}/.test(line)) break;
    body.push(line.trim());
  }
  return body.join(" ");
}

function extractSteps(jobLines) {
  const stepsIdx = jobLines.findIndex((line) => /^    steps:\s*$/.test(line));
  assert.ok(stepsIdx >= 0, "job missing steps: key");
  const steps = [];
  let current = null;
  for (let i = stepsIdx + 1; i < jobLines.length; i++) {
    const line = jobLines[i];
    if (/^    \S/.test(line)) break;
    if (/^      - /.test(line)) {
      current = [line.slice(8)];
      steps.push(current);
      continue;
    }
    if (current && line.trim() !== "") current.push(line);
  }
  assert.ok(steps.length >= 1, "steps: block is empty");
  return steps;
}

const EXPECTED_REPORT_IF =
  "${{ always() && !cancelled() && (github.event_name == 'schedule' || github.event_name == 'workflow_dispatch') && github.ref == 'refs/heads/main' && (needs.e2e.result == 'failure' || needs.e2e.result == 'success') }}";

// Bounded structural guard for e2e-smoke.yml (not a general YAML parser):
// walks every job block, rejects broad/extra write permissions, pins the full
// normalized report.if expression, and verifies `e2e` and `Run the smoke suite`
// cannot swallow failures or skip silently.
test("e2e-smoke.yml scopes issues: write to report, pins report.if, and keeps e2e smoke unconditional", () => {
  const raw = readFileSync(new URL("../workflows/e2e-smoke.yml", import.meta.url), "utf8");
  const { preamble, jobs, allLines } = splitWorkflowJobs(raw);
  const fullText = allLines.join("\n");

  // Reject broad or unintended write permissions everywhere in the workflow.
  assert.doesNotMatch(fullText, /\bwrite-all\b/, "write-all must never appear");
  assert.doesNotMatch(fullText, /^\s+contents:\s*write\b/m, "contents: write must never appear");
  assert.doesNotMatch(preamble.join("\n"), /^\s+issues:\s*write\b/m, "issues: write must not appear at workflow level");

  // Walk every job block: only `report` may declare `issues: write`.
  for (const [name, jobLines] of jobs) {
    const text = jobLines.join("\n");
    if (name === "report") {
      assert.match(text, /^      issues:\s*write$/m, "report job must declare issues: write");
    } else {
      assert.doesNotMatch(text, /^\s+issues:\s*write\b/m, `job '${name}' must not declare issues: write`);
    }
  }

  // Pin the full normalized `report.if` expression and bounded job settings.
  const reportLines = jobs.get("report");
  assert.ok(reportLines, "report job missing");
  const reportText = reportLines.join("\n");
  const actualReportIf = extractJobScalar(reportLines, "if").replace(/\s+/g, " ").trim();
  assert.equal(actualReportIf, EXPECTED_REPORT_IF);
  assert.equal(extractJobScalar(reportLines, "needs"), "[e2e]");
  assert.equal(extractJobScalar(reportLines, "timeout-minutes"), "5");
  assert.match(reportText, /^\s+ref:\s*main$/m);
  assert.match(reportText, /^\s+persist-credentials:\s*false$/m);
  assert.match(reportText, /node \.github\/scripts\/e2e-nightly-issue\.mjs/);

  // `e2e` job and its `Run the smoke suite` step must not swallow failures or skip.
  const e2eLines = jobs.get("e2e");
  assert.ok(e2eLines, "e2e job missing");
  const e2eStepsIdx = e2eLines.findIndex((line) => /^    steps:\s*$/.test(line));
  assert.ok(e2eStepsIdx > 0, "e2e job missing steps:");
  const e2eHeader = e2eLines.slice(0, e2eStepsIdx).join("\n");
  assert.doesNotMatch(e2eHeader, /^    continue-on-error:/m, "e2e job must not set continue-on-error");

  const e2eSteps = extractSteps(e2eLines);
  assert.ok(e2eSteps.length >= 10, `expected at least 10 steps in e2e, found ${e2eSteps.length}`);
  const smokeSteps = e2eSteps.filter((step) => step.some((line) => /^\s*name:\s*Run the smoke suite$/.test(line)));
  assert.equal(smokeSteps.length, 1, `expected exactly one 'Run the smoke suite' step, found ${smokeSteps.length}`);
  const smokeStepText = smokeSteps[0].join("\n");
  assert.doesNotMatch(smokeStepText, /^\s*continue-on-error:/m, "Run the smoke suite must not set continue-on-error");
  assert.doesNotMatch(smokeStepText, /^\s*if:/m, "Run the smoke suite must be unconditional (no if:)");
  assert.match(smokeStepText, /^\s*run:\s*bash in-playwright-image\.sh npm test$/m);

  // Workflow-level concurrency serializes runs through `report`.
  assert.match(preamble.join("\n"), /^concurrency:\n  group: e2e-smoke\n  cancel-in-progress: false$/m);
});
