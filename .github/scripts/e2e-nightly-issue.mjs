// Syncs one GitHub issue with the nightly E2E smoke outcome on `main` (#277).
//
//   node e2e-nightly-issue.mjs --repo o/r --sha <40 hex> --run-url <url> \
//     --event <event_name> --ref <git_ref> --result <e2e_job_result>
//
// Scope is deliberately narrow:
//   - Only `schedule` or `workflow_dispatch` on `refs/heads/main` may act.
//     A manual dispatch on a feature branch is a no-op so it can never file or
//     clear a `main` failure.
//   - Only an actual `e2e` job outcome (`failure` or `success`) may act.
//     `skipped` (unchanged commit) and `cancelled` leave any open issue alone.
//   - Exactly one bot-authored open issue titled `Nightly E2E failing` carrying
//     the stable HTML marker is managed: created on first failure (assigned to
//     `mforce`), commented on for repeat failures, and commented + closed on an
//     actual successful run. Unrelated issues are never touched.
//   - Every external write is read back from GitHub to confirm it landed; any
//     API error exits 1 so the reporting job fails loudly.

import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const ISSUE_TITLE = "Nightly E2E failing";
export const ISSUE_MARKER = "<!-- cluckwork-nightly-e2e-failure -->";
export const ASSIGNEE = "mforce";
export const DEFAULT_REF = "refs/heads/main";

const ALLOWED_EVENTS = new Set(["schedule", "workflow_dispatch"]);
const BOT_AUTHOR = "github-actions";

const isBotAuthor = (login) =>
  typeof login === "string" && login.replace(/^app\//, "").replace(/\[bot\]$/, "") === BOT_AUTHOR;

export function isTrackedIssue(issue) {
  return (
    issue != null &&
    !issue.pull_request &&
    issue.state === "open" &&
    issue.title === ISSUE_TITLE &&
    typeof issue.body === "string" &&
    issue.body.includes(ISSUE_MARKER) &&
    isBotAuthor(issue.author ?? issue.user?.login)
  );
}

export function shouldReport({ event, ref, result }) {
  if (!ALLOWED_EVENTS.has(event)) return { ok: false, why: `event '${event}' is not reportable` };
  if (ref !== DEFAULT_REF) return { ok: false, why: `ref '${ref}' is not ${DEFAULT_REF}` };
  if (result !== "failure" && result !== "success") {
    return { ok: false, why: `e2e result '${result}' is neither failure nor success` };
  }
  return { ok: true };
}

function failureBody({ sha, runUrl, event }) {
  return [
    `The nightly E2E smoke suite failed on \`main\` at \`${sha}\` (${event}).`,
    "",
    `Failed run: ${runUrl}`,
    "",
    "This is the single tracking issue for nightly E2E failures on `main`. Subsequent failures comment here; the next actual passing `e2e` run on `main` posts the recovery run link and closes this issue.",
    "",
    ISSUE_MARKER,
  ].join("\n");
}

function failureComment({ sha, runUrl, event }) {
  return [
    `Nightly E2E smoke suite is still failing on \`main\` at \`${sha}\` (${event}).`,
    "",
    `Failed run: ${runUrl}`,
  ].join("\n");
}

function recoveryComment({ sha, runUrl, event }) {
  return [
    `Nightly E2E smoke suite recovered on \`main\` at \`${sha}\` (${event}). Closing.`,
    "",
    `Recovery run: ${runUrl}`,
  ].join("\n");
}

// Pure decision logic over the open issues returned by GitHub.
export function plan(ctx, openIssues) {
  const gate = shouldReport(ctx);
  if (!gate.ok) return [{ kind: "noop", why: gate.why }];

  const matches = openIssues.filter(isTrackedIssue).sort((a, b) => a.number - b.number);

  if (ctx.result === "failure") {
    if (matches.length === 0) {
      return [
        {
          kind: "create",
          title: ISSUE_TITLE,
          body: failureBody(ctx),
          assignees: [ASSIGNEE],
        },
      ];
    }
    return [{ kind: "comment", number: matches[0].number, body: failureComment(ctx) }];
  }

  // ctx.result === "success"
  if (matches.length === 0) {
    return [{ kind: "noop", why: "e2e passed and no open nightly failure issue exists" }];
  }
  return matches.map((issue) => ({
    kind: "recover",
    number: issue.number,
    body: recoveryComment(ctx),
  }));
}

const MAX_BUFFER = 16 * 1024 * 1024;

function ghJson(args, bodyObj) {
  const input = bodyObj === undefined ? undefined : JSON.stringify(bodyObj);
  const fullArgs = bodyObj === undefined ? args : [...args, "--input", "-"];
  const stdout = execFileSync("gh", fullArgs, {
    encoding: "utf8",
    input,
    maxBuffer: MAX_BUFFER,
    stdio: ["pipe", "pipe", "inherit"],
  });
  return JSON.parse(stdout);
}

function listOpenIssues(repo) {
  const pages = ghJson([
    "api",
    "--paginate",
    "--slurp",
    `repos/${repo}/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100`,
  ]);
  if (!Array.isArray(pages)) throw new Error("unexpected response from paginated issues lookup");
  return pages.flat();
}

function readIssue(repo, number) {
  return ghJson(["api", `repos/${repo}/issues/${number}`]);
}

function readComment(repo, commentId) {
  return ghJson(["api", `repos/${repo}/issues/comments/${commentId}`]);
}

function applyAction(repo, action, { sha, runUrl }) {
  if (action.kind === "create") {
    const created = ghJson(["api", "-X", "POST", `repos/${repo}/issues`], {
      title: action.title,
      body: action.body,
      assignees: action.assignees,
    });
    if (!Number.isInteger(created?.number)) throw new Error("issue create response missing issue number");
    const verified = readIssue(repo, created.number);
    const assigneeLogins = (verified.assignees ?? []).map((a) => a.login);
    if (
      verified.number !== created.number ||
      verified.state !== "open" ||
      verified.title !== ISSUE_TITLE ||
      typeof verified.body !== "string" ||
      !verified.body.includes(ISSUE_MARKER) ||
      !verified.body.includes(runUrl) ||
      !verified.body.includes(sha) ||
      !assigneeLogins.includes(ASSIGNEE)
    ) {
      throw new Error(`read-back verification failed for created issue #${created.number}`);
    }
    return `created #${verified.number} (${verified.html_url ?? `issues/${verified.number}`})`;
  }

  if (action.kind === "comment") {
    const comment = ghJson(["api", "-X", "POST", `repos/${repo}/issues/${action.number}/comments`], {
      body: action.body,
    });
    if (!Number.isInteger(comment?.id)) throw new Error(`comment response missing id for #${action.number}`);
    const verified = readComment(repo, comment.id);
    if (verified.id !== comment.id || typeof verified.body !== "string" || !verified.body.includes(runUrl)) {
      throw new Error(`read-back verification failed for comment ${comment.id} on #${action.number}`);
    }
    return `updated #${action.number} with comment ${verified.id}`;
  }

  if (action.kind === "recover") {
    // Comment before closing so a comment API failure leaves the issue open
    // rather than closing it without the recovery run link.
    const comment = ghJson(["api", "-X", "POST", `repos/${repo}/issues/${action.number}/comments`], {
      body: action.body,
    });
    if (!Number.isInteger(comment?.id)) throw new Error(`recovery comment response missing id for #${action.number}`);
    const verifiedComment = readComment(repo, comment.id);
    if (
      verifiedComment.id !== comment.id ||
      typeof verifiedComment.body !== "string" ||
      !verifiedComment.body.includes(runUrl)
    ) {
      throw new Error(`read-back verification failed for recovery comment ${comment.id} on #${action.number}`);
    }
    ghJson(["api", "-X", "PATCH", `repos/${repo}/issues/${action.number}`], {
      state: "closed",
      state_reason: "completed",
    });
    const verifiedIssue = readIssue(repo, action.number);
    if (verifiedIssue.number !== action.number || verifiedIssue.state !== "closed") {
      throw new Error(`read-back verification failed: #${action.number} state is '${verifiedIssue.state}'`);
    }
    return `closed #${action.number} with recovery comment ${verifiedComment.id}`;
  }

  throw new Error(`unknown action kind: ${action.kind}`);
}

export function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (["--repo", "--sha", "--run-url", "--event", "--ref", "--result"].includes(k)) {
      const value = argv[++i];
      if (value === undefined) throw new Error(`${k} requires a value`);
      o[k.slice(2).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = value;
    } else {
      throw new Error(`unknown argument ${k}`);
    }
  }
  for (const k of ["repo", "sha", "runUrl", "event", "ref", "result"]) {
    if (!o[k]) throw new Error(`--${k} is required`);
  }
  if (!/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(o.repo)) throw new Error("--repo must be owner/name");
  if (!/^[0-9a-f]{40}$/.test(o.sha)) throw new Error("--sha must be a full commit sha");
  if (!/^https:\/\/[^\s<>]+$/.test(o.runUrl)) throw new Error("--run-url must be an https URL");
  return o;
}

function main() {
  const ctx = parseArgs(process.argv.slice(2));
  const gate = shouldReport(ctx);
  if (!gate.ok) {
    console.log(`e2e-nightly-issue: no-op (${gate.why})`);
    return;
  }

  const openIssues = listOpenIssues(ctx.repo);
  const actions = plan(ctx, openIssues);
  for (const action of actions) {
    if (action.kind === "noop") {
      console.log(`e2e-nightly-issue: no-op (${action.why})`);
      continue;
    }
    const summary = applyAction(ctx.repo, action, ctx);
    console.log(`e2e-nightly-issue: ${summary}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (err) {
    console.error(`e2e-nightly-issue: ${err.message}`);
    process.exit(1);
  }
}
