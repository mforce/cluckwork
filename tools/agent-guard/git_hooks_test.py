#!/usr/bin/env python3
"""Table test for .githooks/pre-commit and .githooks/pre-push (#1171), run with real git
against local bare repositories. No network.

Run: python3 tools/agent-guard/git_hooks_test.py
"""
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HOOKS = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), ".githooks")
# Hook-exported variables (GIT_DIR and friends) must not leak in when this runs under a hook itself.
ENV = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}


def run(cwd, *args, check=False):
    result = subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True, env=ENV)
    if check and result.returncode != 0:
        raise AssertionError(f"git {' '.join(args)} failed: {result.stderr}")
    return result


def head(bare, ref):
    return run(bare, "rev-parse", "--verify", "--quiet", ref).stdout.strip()


def refs_of(bare):
    return run(bare, "for-each-ref", "--format=%(refname) %(objectname)", check=True).stdout


class Repo:
    """A clone of a bare remote with the repo's hooks on, on branch feat/x, main one commit ahead."""

    def __init__(self, root):
        self.root = root
        self.bare = os.path.join(root, "remote.git")
        self.work = os.path.join(root, "work")
        run(root, "init", "-q", "--bare", "-b", "main", self.bare, check=True)
        run(root, "init", "-q", "-b", "main", self.work, check=True)
        for key, value in (("user.name", "t"), ("user.email", "t@t"), ("core.hooksPath", HOOKS),
                           ("cluckwork.hookTests", "false")):
            run(self.work, "config", key, value, check=True)
        run(self.work, "remote", "add", "origin", self.bare, check=True)
        self.commit("base", hooks=False)
        run(self.work, "push", "-q", "--no-verify", "origin", "main", check=True)
        run(self.work, "push", "-q", "--no-verify", "origin", "main:refs/heads/feat/old", check=True)
        run(self.work, "tag", "v1", check=True)
        self.commit("main ahead", hooks=False)
        run(self.work, "switch", "-q", "-c", "feat/x", check=True)
        self.commit("feature", hooks=False)

    def commit(self, message, hooks=True, cwd=None):
        cwd = cwd or self.work
        path = os.path.join(cwd, "notes.txt")
        with open(path, "a") as f:
            f.write(message + "\n")
        run(cwd, "add", "notes.txt", check=True)
        return run(cwd, "commit", "-q", "-m", f"chore: {message}", *([] if hooks else ["--no-verify"]))


class PrePushTest(unittest.TestCase):
    # (setup, push arguments, expected). Setup names a method that prepares the clone first.
    CASES = [
        (None, ["origin", "feat/x"], "allow"),
        (None, ["-u", "origin", "HEAD"], "allow"),
        ("pushed_then_ahead", ["origin", "feat/x"], "allow"),
        (None, ["origin", "v1"], "allow"),
        (None, ["origin", "--delete", "feat/old"], "allow"),
        ("paseo_remote", ["paseo"], "allow"),
        (None, ["origin", "main"], "refuse"),
        (None, ["origin", "feat/x:main"], "refuse"),
        (None, ["origin", "HEAD:refs/heads/main"], "refuse"),
        (None, ["origin", "--delete", "main"], "refuse"),
        (None, ["origin", ":main"], "refuse"),
        (None, ["origin", "feat/x:feat/y"], "refuse"),
        (None, ["origin", "HEAD:feat/y"], "refuse"),
        (None, ["origin", "HEAD~0:refs/heads/feat/x"], "refuse"),
        ("paseo_remote", ["paseo", "HEAD:refs/heads/feat/z"], "refuse"),
        ("paseo_pushed", ["paseo"], "allow"),  # attached control for the detached rows below
        ("paseo_pushed_detached", ["paseo"], "refuse"),
        ("paseo_pushed", ["paseo", "feat/unrelated:refs/heads/feat/y"], "refuse"),
        ("push=feat/x:feat/y", ["origin"], "allow"),
        ("push=+refs/heads/feat/x:refs/heads/feat/y", ["origin"], "allow"),
        ("push=refs/heads/feat/*:refs/heads/review/*", ["origin"], "refuse"),  # wildcards: unsupported
        ("rewritten_with_plus_mapping", ["origin"], "refuse"),
        ("pushed_then_rewritten", ["--force", "origin", "feat/x"], "refuse"),
        ("pushed_then_rewritten", ["origin", "+feat/x"], "refuse"),
        ("pushed_then_rewritten", ["--force-with-lease", "origin", "feat/x"], "refuse"),
        ("on_main", ["origin", "HEAD"], "refuse"),
        ("on_main", [], "refuse"),
        ("tag_moved", ["--force", "origin", "v1"], "refuse"),
        ("annotated_tag_replaced", ["--force", "origin", "v2"], "refuse"),
        ("annotated_tag_replaced", ["origin", "v3"], "allow"),
    ]

    @staticmethod
    def pushed_then_ahead(repo):
        run(repo.work, "push", "-q", "--no-verify", "origin", "feat/x", check=True)
        repo.commit("more", hooks=False)

    @staticmethod
    def pushed_then_rewritten(repo):
        run(repo.work, "push", "-q", "--no-verify", "origin", "feat/x", check=True)
        run(repo.work, "commit", "-q", "--amend", "--no-verify", "-m", "rewritten", check=True)

    @staticmethod
    def rewritten_with_plus_mapping(repo):
        PrePushTest.pushed_then_rewritten(repo)
        run(repo.work, "config", "remote.origin.push", "+refs/heads/feat/x:refs/heads/feat/x", check=True)

    @staticmethod
    def paseo_remote(repo):
        run(repo.work, "switch", "-q", "-c", "feat/y-1", check=True)
        run(repo.work, "remote", "add", "paseo", repo.bare, check=True)
        run(repo.work, "config", "remote.paseo.push", "HEAD:refs/heads/feat/y", check=True)

    @staticmethod
    def paseo_pushed(repo):
        PrePushTest.paseo_remote(repo)
        run(repo.work, "push", "-q", "--no-verify", "paseo", check=True)
        run(repo.work, "switch", "-q", "-c", "feat/unrelated", check=True)
        repo.commit("unrelated", hooks=False)
        run(repo.work, "switch", "-q", "feat/y-1", check=True)
        repo.commit("next", hooks=False)  # so plain `git push paseo` is a forward update

    @staticmethod
    def paseo_pushed_detached(repo):
        PrePushTest.paseo_pushed(repo)
        run(repo.work, "switch", "-q", "--detach", check=True)
        repo.commit("detached", hooks=False)

    def test_detached_linked_worktree_gets_no_head_mapping(self):
        with tempfile.TemporaryDirectory() as root:
            repo = Repo(root)
            self.paseo_pushed(repo)
            detached = os.path.join(root, "wt-detached")
            run(repo.work, "worktree", "add", "-q", "--detach", detached, "feat/y-1", check=True)
            repo.commit("detached in worktree", hooks=False, cwd=detached)
            before = refs_of(repo.bare)
            result = run(detached, "push", "-q", "paseo")
            print("pre-push   refuse? [detached linked worktree] git push paseo -> exit", result.returncode)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("pre-push: refusing", result.stderr)
            self.assertEqual(refs_of(repo.bare), before)

    def test_unreadable_branch_refuses(self):
        with tempfile.TemporaryDirectory() as root:
            repo = Repo(root)
            self.paseo_pushed(repo)
            shim = os.path.join(root, "bin")
            os.mkdir(shim)
            with open(os.path.join(shim, "git"), "w") as f:
                f.write(f'#!/bin/sh\n[ "$1" = symbolic-ref ] && exit 128\nexec {shutil.which("git")} "$@"\n')
            os.chmod(os.path.join(shim, "git"), 0o755)
            env = {**ENV, "PATH": shim + os.pathsep + ENV["PATH"]}
            sha = run(repo.work, "rev-parse", "HEAD", check=True).stdout.strip()
            remote_sha = run(repo.bare, "rev-parse", "feat/y", check=True).stdout.strip()
            # Called directly: git puts its exec-path first in a hook's PATH, which would bypass the shim.
            result = subprocess.run([os.path.join(HOOKS, "pre-push"), "paseo", repo.bare], cwd=repo.work,
                                    input=f"HEAD {sha} refs/heads/feat/y {remote_sha}\n",
                                    capture_output=True, text=True, env=env)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("pre-push: refusing: cannot read the current branch", result.stderr)

    @staticmethod
    def tag_moved(repo):
        run(repo.work, "push", "-q", "--no-verify", "origin", "v1", check=True)
        run(repo.work, "tag", "-f", "v1", "HEAD", check=True)  # a descendant of the pushed commit

    @staticmethod
    def annotated_tag_replaced(repo):
        run(repo.work, "tag", "-a", "v2", "-m", "first", check=True)
        run(repo.work, "push", "-q", "--no-verify", "origin", "v2", check=True)
        run(repo.work, "tag", "-f", "-a", "v2", "-m", "second", check=True)  # same commit, new tag object
        run(repo.work, "tag", "-a", "v3", "-m", "new", check=True)

    @staticmethod
    def on_main(repo):
        run(repo.work, "switch", "-q", "main", check=True)
        run(repo.work, "branch", "-q", "--set-upstream-to=origin/main", check=True)

    def test_table(self):
        for setup, args, expected in self.CASES:
            with tempfile.TemporaryDirectory() as root, self.subTest(push=" ".join(args), setup=setup):
                repo = Repo(root)
                if setup and setup.startswith("push="):
                    run(repo.work, "config", "remote.origin.push", setup[len("push="):], check=True)
                elif setup:
                    getattr(self, setup)(repo)
                before = refs_of(repo.bare)
                result = run(repo.work, "push", "-q", *args)
                verdict = "allow" if result.returncode == 0 else "refuse"
                print(f"pre-push   {verdict:6} [{setup or 'feat/x':40}] git push {' '.join(args)}"
                      + (f"\n{'':58}{result.stderr.strip().splitlines()[0]}" if verdict == "refuse" else ""))
                self.assertEqual(verdict, expected, result.stderr)
                if expected == "refuse":
                    self.assertIn("pre-push: refusing", result.stderr)
                    self.assertEqual(refs_of(repo.bare), before, "a refused push changed the remote")


@unittest.skipUnless(shutil.which("node"), "node not installed")
class DocsImpactWarningTest(unittest.TestCase):
    """pre-push runs .github/scripts/docs-impact.mjs once per branch push and only warns.
    A stub stands in for the script and logs its arguments; a `fail` file makes it exit 1."""

    STUB = """import { appendFileSync, existsSync } from "node:fs";
appendFileSync("../docs-impact.log", process.argv.slice(2).join(" ") + "\\n");
if (existsSync("../fail")) { console.error("stub finding"); process.exit(1); }
"""

    def push(self, setup, *args):
        with tempfile.TemporaryDirectory() as root:
            repo = Repo(root)
            os.makedirs(os.path.join(repo.work, ".github", "scripts"))
            with open(os.path.join(repo.work, ".github", "scripts", "docs-impact.mjs"), "w") as f:
                f.write(self.STUB)
            # Upstream moves past the merge base, and HEAD is not the branch pushed, so the
            # expected arguments differ from `origin/main` and from HEAD.
            upstream = run(repo.work, "commit-tree", "origin/main^{tree}", "-p", "origin/main", "-m", "upstream",
                           check=True).stdout.strip()
            run(repo.work, "push", "-q", "--no-verify", "origin", f"{upstream}:refs/heads/main", check=True)
            run(repo.work, "fetch", "-q", "origin", check=True)
            run(repo.work, "switch", "-q", "main", check=True)
            head = run(repo.work, "rev-parse", "feat/x", check=True).stdout.strip()
            base = run(repo.work, "merge-base", "origin/main", "feat/x", check=True).stdout.strip()
            setup(repo)
            result = run(repo.work, "push", "-q", *args)
            log = os.path.join(root, "docs-impact.log")
            calls = []
            if os.path.exists(log):
                with open(log) as f:
                    calls = f.read().splitlines()
            print(f"pre-push   docs-impact [{setup.__name__:14}] git push {' '.join(args)} -> exit {result.returncode},"
                  f" {len(calls)} run(s)")
            return result, calls, f"--base {base} --head {head}"

    @staticmethod
    def passing(repo):
        pass

    @staticmethod
    def failing(repo):
        open(os.path.join(repo.root, "fail"), "w").close()

    @staticmethod
    def two_branches(repo):
        DocsImpactWarningTest.failing(repo)
        run(repo.work, "branch", "feat/y", "main", check=True)

    @staticmethod
    def no_origin_main(repo):
        DocsImpactWarningTest.failing(repo)
        run(repo.work, "update-ref", "-d", "refs/remotes/origin/main", check=True)

    def test_failure_warns_and_pushes(self):
        result, calls, expected = self.push(self.failing, "origin", "feat/x")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls, [expected])
        self.assertIn("pre-push: warning: the Docs impact check would fail", result.stderr)
        self.assertIn("stub finding", result.stderr)

    def test_pass_is_silent(self):
        result, calls, expected = self.push(self.passing, "origin", "feat/x")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls, [expected])
        self.assertNotIn("pre-push: warning", result.stderr)

    def test_once_for_two_branches(self):
        result, calls, expected = self.push(self.two_branches, "origin", "feat/x", "feat/y")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls, [expected])  # the first branch pushed, feat/x

    def test_skipped(self):
        for setup, args in ((self.failing, ["origin", "--delete", "feat/old"]),
                            (self.failing, ["origin", "v1"]),
                            (self.failing, ["origin", "main"]),  # refused before the check
                            (self.no_origin_main, ["origin", "feat/x"])):
            with self.subTest(setup=setup.__name__, push=" ".join(args)):
                result, calls, _ = self.push(setup, *args)
                self.assertEqual(calls, [])
                self.assertNotIn("pre-push: warning", result.stderr)


class KnownLimitTest(unittest.TestCase):
    def test_mirror_deletion_of_main_sends_the_hook_no_record(self):
        """Pins a documented limit: if this fails, git now sends the record, so make it a refusal row."""
        with tempfile.TemporaryDirectory() as root:
            repo = Repo(root)
            run(repo.bare, "config", "receive.denyDeleteCurrent", "ignore", check=True)
            run(repo.work, "branch", "-q", "-D", "main", check=True)
            result = run(repo.work, "push", "-q", "--mirror", "origin")
            print("known limit: git push --mirror from a clone without main ->",
                  "exit", result.returncode, "| remote main", head(repo.bare, "refs/heads/main") or "deleted")
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertNotIn("pre-push: refusing", result.stderr)
            self.assertEqual(head(repo.bare, "refs/heads/main"), "")


class PreCommitTest(unittest.TestCase):
    def check(self, label, result, expected):
        verdict = "allow" if result.returncode == 0 else "refuse"
        print(f"pre-commit {verdict:6} [{label}]" + (f"\n{'':58}{result.stderr.strip()}" if verdict == "refuse" else ""))
        self.assertEqual(verdict, expected, result.stderr)
        if expected == "refuse":
            self.assertIn("pre-commit: refusing", result.stderr)

    def test_branches(self):
        with tempfile.TemporaryDirectory() as root:
            repo = Repo(root)
            self.check("feat/x", repo.commit("on feature"), "allow")
            run(repo.work, "switch", "-q", "main", check=True)
            on_main = repo.commit("on main")
            self.check("main", on_main, "refuse")
            self.assertIn("--no-verify", on_main.stderr)
            ENV["SKIP_HOOKS"] = "1"
            try:
                self.check("main, SKIP_HOOKS=1", repo.commit("skip"), "refuse")
            finally:
                del ENV["SKIP_HOOKS"]
            run(repo.work, "reset", "-q", "--hard", check=True)  # drop the refused commits' staged notes
            run(repo.work, "switch", "-q", "--detach", "feat/x", check=True)
            self.check("detached HEAD", repo.commit("detached"), "allow")

    def test_linked_worktrees_see_their_own_branch(self):
        with tempfile.TemporaryDirectory() as root:
            repo = Repo(root)  # main checkout on feat/x
            on_main = os.path.join(root, "wt-main")
            run(repo.work, "worktree", "add", "-q", on_main, "main", check=True)
            self.check("linked worktree on main", repo.commit("wt main", cwd=on_main), "refuse")
            self.check("main checkout on feat/x beside it: the shared checkout", repo.commit("checkout feature"), "refuse")
            ENV["GIT_GUARD_ALLOW_SHARED"] = "1"
            try:
                self.check("shared checkout, GIT_GUARD_ALLOW_SHARED=1", repo.commit("maintainer"), "allow")
            finally:
                del ENV["GIT_GUARD_ALLOW_SHARED"]
            run(on_main, "switch", "-q", "-c", "feat/wt", check=True)
            run(repo.work, "switch", "-q", "main", check=True)
            self.check("linked worktree on feat/wt, main checkout on main", repo.commit("wt feature", cwd=on_main), "allow")
            self.check("main checkout on main", repo.commit("checkout main"), "refuse")

    def test_unreadable_branch_refuses(self):
        with tempfile.TemporaryDirectory() as root:
            repo = Repo(root)
            shim = os.path.join(root, "bin")
            os.mkdir(shim)
            with open(os.path.join(shim, "git"), "w") as f:
                f.write(f'#!/bin/sh\n[ "$1" = symbolic-ref ] && exit 128\nexec {shutil.which("git")} "$@"\n')
            os.chmod(os.path.join(shim, "git"), 0o755)
            env = {**ENV, "PATH": shim + os.pathsep + ENV["PATH"]}
            result = subprocess.run([os.path.join(HOOKS, "pre-commit")], cwd=repo.work, capture_output=True, text=True, env=env)
            self.check("feat/x, symbolic-ref exits 128", result, "refuse")

    def test_unreadable_worktree_layout_refuses(self):
        for failing in ("--git-dir", "worktree list"):
            with tempfile.TemporaryDirectory() as root:
                repo = Repo(root)
                shim = os.path.join(root, "bin")
                os.mkdir(shim)
                with open(os.path.join(shim, "git"), "w") as f:  # fails only the named lookup
                    f.write(f'#!/bin/sh\ncase " $* " in *" {failing} "*) exit 128;; esac\nexec {shutil.which("git")} "$@"\n')
                os.chmod(os.path.join(shim, "git"), 0o755)
                env = {**ENV, "PATH": shim + os.pathsep + ENV["PATH"]}
                result = subprocess.run([os.path.join(HOOKS, "pre-commit")], cwd=repo.work, capture_output=True,
                                        text=True, env=env)
                self.check(f"feat/x, `{failing}` lookup exits 128", result, "refuse")
                self.assertIn("cannot read the worktree layout", result.stderr)

    def test_tests_skipped_when_hook_tests_off(self):
        with tempfile.TemporaryDirectory() as root:
            repo = Repo(root)
            with open(os.path.join(repo.work, "Thing.cs"), "w") as f:
                f.write("class Thing {}\n")
            run(repo.work, "add", "Thing.cs", check=True)
            result = run(repo.work, "commit", "-q", "-m", "chore: cs change")
            self.check("feat/x, .cs staged, cluckwork.hookTests=false", result, "allow")
            self.assertNotIn(".NET unit tests", result.stdout + result.stderr)

    def test_global_json_triggers_dotnet_unit_tests_only_at_root(self):
        with tempfile.TemporaryDirectory() as root:
            repo = Repo(root)
            run(repo.work, "config", "cluckwork.hookTests", "true", check=True)
            shim = os.path.join(root, "bin")
            os.mkdir(shim)
            calls = os.path.join(root, "dotnet.calls")
            with open(os.path.join(shim, "dotnet"), "w") as f:
                f.write(f'#!/bin/sh\nprintf "%s\\n" "$*" >> "{calls}"\nexit 0\n')
            os.chmod(os.path.join(shim, "dotnet"), 0o755)
            env = {**ENV, "PATH": shim + os.pathsep + ENV["PATH"]}

            os.mkdir(os.path.join(repo.work, "sub"))
            for rel in ("notes.json", os.path.join("sub", "global.json")):
                with open(os.path.join(repo.work, rel), "w") as f:
                    f.write("{}\n")
                run(repo.work, "add", rel, check=True)
            unrelated = subprocess.run(["git", "commit", "-q", "-m", "chore: unrelated json"],
                                       cwd=repo.work, capture_output=True, text=True, env=env)
            self.check("feat/x, non-root json staged, cluckwork.hookTests=true", unrelated, "allow")
            self.assertFalse(os.path.exists(calls), "non-root JSON must not run .NET unit tests")

            with open(os.path.join(repo.work, "global.json"), "w") as f:
                f.write('{"sdk":{"version":"11.0.101"}}\n')
            run(repo.work, "add", "global.json", check=True)
            triggered = subprocess.run(["git", "commit", "-q", "-m", "build: update global.json"],
                                       cwd=repo.work, capture_output=True, text=True, env=env)
            self.check("feat/x, root global.json staged, cluckwork.hookTests=true", triggered, "allow")
            self.assertTrue(os.path.exists(calls), "root global.json must trigger .NET unit tests")
            with open(calls) as f:
                lines = [line.strip() for line in f if line.strip()]
            self.assertEqual(
                ["test tests/Cluckwork.Domain.Tests --nologo -v q",
                 "test tests/Cluckwork.Application.Tests --nologo -v q"],
                lines,
            )


if __name__ == "__main__":
    unittest.main()
