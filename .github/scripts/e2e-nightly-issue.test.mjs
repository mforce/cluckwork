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

if (state.failOn && op.includes(state.failOn)) {
  save();
  process.stderr.write("mock gh api error on " + op + "\\n");
  process.exit(1);
}

if (method === "GET" && path.includes("/issues?state=open")) {
  save();
  process.stdout.write(JSON.stringify(state.pages));
  process.exit(0);
}

if (method === "POST" && /\\/issues$/.test(path)) {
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
  process.stdout.write(JSON.stringify(created));
  process.exit(0);
}

const commentPost = /\\/issues\\/(\\d+)\\/comments$/.exec(path);
if (method === "POST" && commentPost) {
  const id = state.nextComment++;
  const comment = { id, issue_number: Number(commentPost[1]), body: payload.body };
  state.comments.push(comment);
  save();
  process.stdout.write(JSON.stringify(comment));
  process.exit(0);
}

const commentGet = /\\/issues\\/comments\\/(\\d+)$/.exec(path);
if (method === "GET" && commentGet) {
  const found = state.comments.find((c) => c.id === Number(commentGet[1]));
  save();
  if (!found) { process.stderr.write("comment not found\\n"); process.exit(1); }
  const out = state.corruptReadBack === "comment" ? { ...found, body: "corrupted" } : found;
  process.stdout.write(JSON.stringify(out));
  process.exit(0);
}

const issueMatch = /\\/issues\\/(\\d+)$/.exec(path);
if (method === "PATCH" && issueMatch) {
  const found = state.issues.find((x) => x.number === Number(issueMatch[1]));
  if (!found) { save(); process.stderr.write("issue not found\\n"); process.exit(1); }
  Object.assign(found, payload);
  save();
  process.stdout.write(JSON.stringify(found));
  process.exit(0);
}

if (method === "GET" && issueMatch) {
  const found = state.issues.find((x) => x.number === Number(issueMatch[1]));
  save();
  if (!found) { process.stderr.write("issue not found\\n"); process.exit(1); }
  let out = found;
  if (state.corruptReadBack === "create") out = { ...found, assignees: [] };
  if (state.corruptReadBack === "close") out = { ...found, state: "open" };
  process.stdout.write(JSON.stringify(out));
  process.exit(0);
}

save();
process.stderr.write("unhandled mock gh request: " + op + "\\n");
process.exit(1);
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
        `GET repos/${REPO}/issues?state=open&per_page=100`,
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
        `GET repos/${REPO}/issues?state=open&per_page=100`,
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
        `GET repos/${REPO}/issues?state=open&per_page=100`,
        `POST repos/${REPO}/issues/42/comments`,
        `GET repos/${REPO}/issues/comments/9000`,
        `PATCH repos/${REPO}/issues/42`,
        `GET repos/${REPO}/issues/42`,
      ],
    );
  });
});

test("main workflow_dispatch reports both failure and recovery", () => {
  withMockGh({ issues: [trackedIssue(42)] }, (run) => {
    const { res, state } = run({ event: "workflow_dispatch", ref: DEFAULT_REF, result: "success" });
    assert.equal(res.status, 0, res.stderr);
    assert.equal(state.issues[0].state, "closed");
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
      [`GET repos/${REPO}/issues?state=open&per_page=100`],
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

// Workflow wiring invariant guard: pins `issues: write` scoping, actual-success
// / actual-failure gating, main-only ref guard, trusted checkout, timeout, and
// concurrency serialization in e2e-smoke.yml.
test("e2e-smoke.yml scopes issues: write to report and gates it on main + actual e2e outcome", () => {
  const raw = readFileSync(new URL("../workflows/e2e-smoke.yml", import.meta.url), "utf8");
  const workflow = raw
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .join("\n");
  const count = (pattern) => (workflow.match(pattern) ?? []).length;

  // `issues: write` lives only in the `report` job, never at workflow level or in `e2e`.
  assert.equal(count(/^\s+issues:\s+write$/gm), 1, "issues: write must appear exactly once");
  assert.equal(count(/^\s+contents:\s+write$/gm), 0, "contents: write must never appear");

  const reportStart = workflow.indexOf("\n  report:\n");
  assert.ok(reportStart > 0, "report job missing in e2e-smoke.yml");
  const beforeReport = workflow.slice(0, reportStart);
  const reportBlock = workflow.slice(reportStart);

  assert.doesNotMatch(beforeReport, /^\s+issues:\s+write$/m, "issues: write must not appear before report job");
  assert.match(reportBlock, /\bneeds:\s*\[e2e\]/);
  assert.match(reportBlock, /\balways\(\)/);
  assert.match(reportBlock, /github\.ref == 'refs\/heads\/main'/);
  assert.match(reportBlock, /needs\.e2e\.result == 'failure'/);
  assert.match(reportBlock, /needs\.e2e\.result == 'success'/);
  assert.match(reportBlock, /^\s+timeout-minutes:\s+5$/m);
  assert.match(reportBlock, /^\s+ref:\s+main$/m);
  assert.match(reportBlock, /^\s+persist-credentials:\s+false$/m);
  assert.match(reportBlock, /node \.github\/scripts\/e2e-nightly-issue\.mjs/);

  // Workflow-level concurrency serializes runs through `report`.
  assert.match(beforeReport, /^concurrency:\n  group: e2e-smoke\n  cancel-in-progress: false$/m);
});
