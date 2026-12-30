"""check_edit.py, the edit check after each Edit or Write of mod-dev and the merger, and after a Bash call of mod-dev that
changed files: Biome on the plugin's TypeScript and the live check's Node scripts, ruff on Python, the Windows PowerShell
5.1 parse on PowerShell."""
import io
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from unittest import mock

from support import (
    CHECK,
    CHECK_EDIT,
    HAS_BIOME,
    HAS_PS,
    HAS_RUFF,
    ROOT,
    WINDOWS,
    git,
    hook_process,
    run_hook,
    set_up_temp,
    tear_down_temp,
    write,
)


def short_path(path):
    """The 8.3 short spelling Windows gives `path`, or None where it gives none."""
    import ctypes  # Windows only, as the one caller

    buf = ctypes.create_unicode_buffer(1024)
    if not ctypes.windll.kernel32.GetShortPathNameW(path, buf, len(buf)) or buf.value.lower() == path.lower():
        return None
    return buf.value


def setUpModule():
    set_up_temp()


def tearDownModule():
    tear_down_temp()


class CheckEditTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="hook test ")
        self.addCleanup(shutil.rmtree, self.tmp, True)
        git(self.tmp, "init", "-q")

    def edit(self, name, text):
        path = write(self.tmp, name, text)
        return run_hook(CHECK_EDIT, {"tool_input": {"file_path": path}, "cwd": self.tmp})

    @unittest.skipUnless(HAS_PS, "needs powershell.exe")
    def test_a_ps1_that_51_cannot_parse_comes_back(self):
        code, err = self.edit("bad.ps1", "$x ??= 1\n")
        self.assertEqual(code, 2)
        self.assertIn("bad.ps1:1:", err)

    @unittest.skipUnless(HAS_PS, "needs powershell.exe")
    def test_a_valid_ps1_passes(self):
        self.assertEqual(self.edit("good.ps1", "Write-Output 1\n"), (0, ""))

    @unittest.skipUnless(HAS_RUFF, "needs ruff")
    def test_a_python_lint_finding_comes_back(self):
        code, err = self.edit("m.py", "import os\n")
        self.assertEqual(code, 2)
        self.assertIn("F401", err)

    @unittest.skipUnless(HAS_RUFF, "needs ruff")
    def test_clean_python_passes(self):
        self.assertEqual(self.edit("m.py", "X = 1\n"), (0, ""))

    def test_other_files_pass(self):
        self.assertEqual(self.edit("notes.md", "# hi\n"), (0, ""))

    def test_a_missing_file_passes(self):
        payload = {"tool_input": {"file_path": os.path.join(self.tmp, "nope.py")}, "cwd": self.tmp}
        self.assertEqual(run_hook(CHECK_EDIT, payload), (0, ""))

    def test_no_file_path_and_broken_input_pass(self):
        # The edit check is advice: when it cannot tell what was edited, it stays silent.
        self.assertEqual(run_hook(CHECK_EDIT, {"tool_input": {}, "cwd": self.tmp}), (0, ""))
        self.assertEqual(run_hook(CHECK_EDIT, None, raw="not json"), (0, ""))

    def test_a_relative_path_is_read_from_the_hooks_cwd(self):
        write(self.tmp, "notes.md", "# hi\n")
        self.assertEqual(run_hook(CHECK_EDIT, {"tool_input": {"file_path": "notes.md"}, "cwd": self.tmp}), (0, ""))

    @unittest.skipUnless(HAS_RUFF or HAS_PS, "needs ruff or powershell.exe")
    def test_files_outside_a_git_repo_pass(self):
        # Scratch scripts (a temp folder, the session scratchpad) are not this repo's code.
        scratch = tempfile.mkdtemp(prefix="scratch ")
        self.addCleanup(shutil.rmtree, scratch, True)
        for name, text in (("s.ps1", "$x ??= 1\n"), ("s.py", "import os\n")):
            path = write(scratch, name, text)
            self.assertEqual(run_hook(CHECK_EDIT, {"tool_input": {"file_path": path}, "cwd": scratch}), (0, ""), name)

    def edit_with_biome(self, name, text):
        """An edit in this test's repo, which holds this checkout's biome.json, Biome borrowed from this checkout's
        node_modules as from the lead's."""
        shutil.copy(os.path.join(ROOT, "biome.json"), self.tmp)
        with mock.patch.dict(os.environ, {"CLAUDE_PROJECT_DIR": ROOT}):
            return self.edit(name, text)

    @unittest.skipUnless(HAS_BIOME, "needs node and Biome")
    def test_a_plugin_lint_error_comes_back_without_the_notices(self):
        # Biome's notices and warnings come first; only errors may fill the capped output.
        for name in ("plugin/hooks/bad.tsx", "plugin/hooks/bad.ts"):
            code, err = self.edit_with_biome(name, "const unused: any = 1\ndebugger;\nif (Math.random() == 1) {}\n")
            self.assertEqual(code, 2, name)
            self.assertIn("noDebugger", err)
            self.assertIn("noDoubleEquals", err)
            self.assertNotIn("deprecated", err)
            # Only the findings: Biome's own summary lines would spend the builder's context on nothing.
            self.assertEqual([ln for ln in err.splitlines() if "lint/" not in ln], [])

    @unittest.skipUnless(HAS_BIOME, "needs node and Biome")
    def test_a_live_check_script_lint_error_comes_back(self):
        code, err = self.edit_with_biome(".claude/plugin/skills/live-check/bad.mjs", "debugger;\n")
        self.assertEqual(code, 2)
        self.assertIn("noDebugger", err)

    def edit_through(self, view, name, text):
        """An edit of `name` in this test's repo, the hook handed its path through `view`, another spelling of the
        repo's folder; Biome borrowed and biome.json copied as in edit_with_biome."""
        write(self.tmp, name, text)
        shutil.copy(os.path.join(ROOT, "biome.json"), self.tmp)
        payload = {"tool_input": {"file_path": os.path.join(view, name)}, "cwd": view}
        with mock.patch.dict(os.environ, {"CLAUDE_PROJECT_DIR": ROOT}):
            return run_hook(CHECK_EDIT, payload)

    # Doofess/better-tui#5's CI on 9c53468: git names the repo by its real path, the edited file came by another
    # spelling, and Biome ignored the file as outside its project ("No files were processed").
    @unittest.skipUnless(HAS_BIOME and WINDOWS, "needs node, Biome and Windows")
    def test_a_file_reached_through_a_short_name_is_linted(self):
        # A GitHub Windows runner's temp folder is C:\Users\RUNNER~1\...
        short = short_path(self.tmp)
        if not short:
            self.skipTest("this volume gives the temp folder no 8.3 short name")
        code, err = self.edit_through(short, "plugin/hooks/bad.ts", "debugger;\n")
        self.assertEqual(code, 2, err)
        self.assertIn("noDebugger", err)

    @unittest.skipUnless(HAS_BIOME, "needs node and Biome")
    def test_a_file_reached_through_a_link_is_linted(self):
        # macOS's temp folder is under /var, a link to /private/var.
        links = tempfile.mkdtemp(prefix="links ")
        self.addCleanup(shutil.rmtree, links, True)
        view = os.path.join(links, "repo")
        try:
            os.symlink(self.tmp, view, target_is_directory=True)
        except OSError as e:  # Windows without the symlink privilege
            self.skipTest("cannot make a symlink here: %s" % e)
        code, err = self.edit_through(view, "plugin/hooks/bad.ts", "debugger;\n")
        self.assertEqual(code, 2, err)
        self.assertIn("noDebugger", err)

    @unittest.skipUnless(HAS_BIOME, "needs node and Biome")
    def test_script_outside_what_biome_checks_passes(self):
        # biome.json's files.includes: the plugin's .ts and .tsx and the project plugin's .mjs, as npm test lints them.
        for name in ("x.ts", "tests/x.mjs", "scripts/x.mjs", "plugin/hooks/x.mjs", ".claude/plugin/skills/x.ts"):
            self.assertEqual(self.edit_with_biome(name, "debugger;\n"), (0, ""), name)

    def test_biome_is_looked_up_in_the_worktree_then_the_leads_checkout_then_the_main_one(self):
        # A fresh worktree has no node_modules (gitignored), so the builder borrows another checkout's Biome.
        def biome_in(folder):
            return write(folder, "node_modules/@biomejs/biome/bin/biome", "")

        worktree, lead, main = (os.path.join(self.tmp, n) for n in ("worktree", "lead", "main"))
        for folder in (worktree, lead, main):
            os.makedirs(folder)
        with mock.patch.dict(os.environ, {"CLAUDE_PROJECT_DIR": lead}), mock.patch.object(CHECK, "main_checkout", lambda root: main):
            self.assertIsNone(CHECK.find_biome(worktree))
            in_main = biome_in(main)
            self.assertEqual(CHECK.find_biome(worktree), in_main)
            in_lead = biome_in(lead)
            self.assertEqual(CHECK.find_biome(worktree), in_lead)
            in_worktree = biome_in(worktree)
            self.assertEqual(CHECK.find_biome(worktree), in_worktree)

    def test_the_main_checkout_of_a_worktree_is_found(self):
        main = os.path.join(self.tmp, "main")
        os.makedirs(main)
        git(main, "init", "-q")
        git(main, "-c", "user.email=t@example.com", "-c", "user.name=t", "-c", "commit.gpgsign=false",
            "commit", "-q", "--allow-empty", "-m", "init")
        worktree = os.path.join(self.tmp, "wt")
        git(main, "worktree", "add", "-q", worktree)
        self.assertEqual(os.path.normcase(os.path.realpath(CHECK.main_checkout(worktree))),
                         os.path.normcase(os.path.realpath(main)))

    def test_tool_output_is_read_as_utf8(self):
        # Biome's box lines are not in cp1252; a PC on the default code page would fail to decode them.
        seen = {}
        with mock.patch.object(CHECK.subprocess, "run", lambda *a, **k: seen.update(k)):
            CHECK.run(["x"])
        self.assertEqual((seen.get("encoding"), seen.get("errors")), ("utf-8", "replace"))


class ChangedByScriptTest(unittest.TestCase):
    """Doofess/better-tui#98: after a Bash call of mod-dev that changed files, one line names them and says that Edit is
    the way here, then their findings. The payload is what Claude Code 2.1.358 hands a PostToolUse hook:
    tool_response.bashEditDiff (claude-code.d.ts line 31061), the commands real ones of the builders' transcripts."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="script test ")
        self.addCleanup(shutil.rmtree, self.tmp, True)
        git(self.tmp, "init", "-q")

    def payload(self, command, changed, **more):
        """A Bash call's payload; `changed` holds repo-relative names or full paths, as `created` and `deleted` in
        `more` do. Any other key of `more` goes into bashEditDiff as it stands."""
        def full(names):
            return [os.path.join(self.tmp, *n.split("/")) for n in names]

        diff = {"files": [], "moreFiles": len(changed), "changedFiles": full(changed)}
        for key in ("created", "deleted"):
            if key in more:
                diff[key + "Files"] = full(more.pop(key))
        return {"tool_name": "Bash", "tool_input": {"command": command}, "cwd": self.tmp,
                "tool_response": {"stdout": "", "stderr": "", "interrupted": False, "isImage": False,
                                  "noOutputExpected": False, "bashEditDiff": {**diff, **more}}}

    def advice(self, payload):
        """What the hook hands the agent as context, or None when it is silent. Never exit 2, which reads as an error."""
        p = hook_process(CHECK_EDIT, payload)
        self.assertEqual((p.returncode, p.stderr), (0, ""))
        if not p.stdout:
            return None
        out = json.loads(p.stdout)["hookSpecificOutput"]
        self.assertEqual(sorted(out), ["additionalContext", "hookEventName"])
        self.assertEqual(out["hookEventName"], "PostToolUse")
        return out["additionalContext"]

    def test_a_script_that_changed_a_file_is_told_that_edit_is_the_way(self):
        # Also where nothing is wrong in the file and nothing lints its kind (the owner's Q196).
        write(self.tmp, "docs/manual.md", "# hi\n")
        text = self.advice(self.payload("sed -i 's/a/b/' docs/manual.md", ["docs/manual.md"]))
        self.assertEqual(len(text.splitlines()), 1)
        self.assertTrue(text.startswith("Changed by script: docs/manual.md. "), text)
        self.assertIn("Edit is the way here", text)
        self.assertIn("friction:", text)

    @unittest.skipUnless(HAS_RUFF and HAS_BIOME, "needs ruff, node and Biome")
    def test_the_findings_of_every_file_come_after_the_line(self):
        shutil.copy(os.path.join(ROOT, "biome.json"), self.tmp)
        names = ["m.py", "tests/n.py", "plugin/hooks/a.ts", "plugin/hooks/b.tsx", "notes.md"]
        for name in names:
            write(self.tmp, name, {"py": "import os\n", "md": "# hi\n"}.get(name.rsplit(".", 1)[1], "debugger;\n"))
        with mock.patch.dict(os.environ, {"CLAUDE_PROJECT_DIR": ROOT}):
            line, *found = self.advice(self.payload("node fix.mjs", names)).splitlines()
        self.assertTrue(line.startswith("Changed by script: m.py, tests/n.py, plugin/hooks/a.ts, plugin/hooks/b.tsx, notes.md. "))
        self.assertEqual(len(found), 4, found)
        for name, rule in (("m.py", "F401"), ("n.py", "F401"), ("a.ts", "noDebugger"), ("b.tsx", "noDebugger")):
            self.assertEqual(len([ln for ln in found if name in ln and rule in ln]), 1, (name, found))

    @unittest.skipUnless(HAS_BIOME, "needs node and Biome")
    def test_a_file_that_does_not_parse_is_reported_beside_another_ones_lint_finding(self):
        # PR #109's review round, finding 1: the broken file's lines were dropped once another file had a lint finding.
        shutil.copy(os.path.join(ROOT, "biome.json"), self.tmp)
        names = ["plugin/hooks/a.ts", "plugin/hooks/b.ts"]
        for name, text in zip(names, ("const = ;\n", "debugger;\n")):
            write(self.tmp, name, text)
        with mock.patch.dict(os.environ, {"CLAUDE_PROJECT_DIR": ROOT}):
            _, *found = self.advice(self.payload("node fix.mjs", names)).splitlines()
        self.assertTrue([ln for ln in found if "a.ts:1:7: parse" in ln], found)
        self.assertTrue([ln for ln in found if "b.ts:1:1: lint/suspicious/noDebugger" in ln], found)
        # Biome's own summary lines stay out.
        self.assertEqual([ln for ln in found if "a.ts:" not in ln and "b.ts:" not in ln], [])

    @unittest.skipUnless(HAS_PS, "needs powershell.exe")
    def test_every_ps1_of_the_call_is_parsed(self):
        for name in ("a.ps1", "b c.ps1"):
            write(self.tmp, name, "$x ??= 1\n")
        text = self.advice(self.payload("sed -i 's/=/??=/' *.ps1", ["a.ps1", "b c.ps1"]))
        self.assertIn("a.ps1:1:", text)
        self.assertIn("b c.ps1:1:", text)

    @unittest.skipUnless(HAS_BIOME, "needs node and Biome")
    def test_one_cap_holds_for_all_findings_and_counts_the_rest(self):
        # Biome prints 20 findings unless told otherwise, so the count would leave the rest out.
        shutil.copy(os.path.join(ROOT, "biome.json"), self.tmp)
        names = ["plugin/hooks/%s.ts" % n for n in "abc"]
        for name in names:
            write(self.tmp, name, "debugger;\n" * 20)
        with mock.patch.dict(os.environ, {"CLAUDE_PROJECT_DIR": ROOT}):
            line, *found = self.advice(self.payload("node fix.mjs", names)).splitlines()
        self.assertTrue(line.startswith("Changed by script: "))
        self.assertEqual((len(found), found[-1]), (30, "... (31 more lines)"))

    def test_many_files_stay_one_line_that_counts_the_rest(self):
        # Claude Code lists at most 200; `files` and `moreFiles` count them all.
        names = ["docs/%03d.md" % n for n in range(200)]
        for name in names:
            write(self.tmp, name, "# hi\n")
        text = self.advice(self.payload("sed -i 's/a/b/' docs/*.md", names, moreFiles=212))
        self.assertEqual(len(text.splitlines()), 1)
        self.assertIn("docs/029.md and 182 more. Edit is", text)

    @unittest.skipUnless(HAS_RUFF, "needs ruff")
    def test_what_there_was_no_time_to_check_is_named_last(self):
        # The hook has 60 s for all its tools, and a killed hook would say nothing at all.
        for name in ("a.py", "b.md"):
            write(self.tmp, name, "import os\n")
        payload = self.payload("python fix.py", ["a.py", "b.md"])
        stdin = mock.Mock(buffer=io.BytesIO(json.dumps(payload).encode("utf-8")))
        with mock.patch.object(CHECK, "BUDGET", 0), mock.patch("sys.stdin", stdin), \
                mock.patch("sys.stdout", io.StringIO()) as out:
            self.assertEqual(CHECK.main(), 0)
        line, *rest = json.loads(out.getvalue())["hookSpecificOutput"]["additionalContext"].splitlines()
        self.assertTrue(line.startswith("Changed by script: a.py, b.md. "))
        self.assertEqual(rest, ["Not checked, as the linter did not finish: a.py."])

    def test_a_file_that_is_gone_a_picture_and_a_lockfile_are_not_named(self):
        for name in ("docs/images/statusbar.PNG", "package-lock.json", "package.json"):
            write(self.tmp, name, "{}\n")
        gone = "plugin/tests/zz-probe.test.tsx"
        for names in ([gone], ["docs/images/statusbar.PNG"], ["package-lock.json"]):
            self.assertIsNone(self.advice(self.payload("python make.py", names)), names)
        text = self.advice(self.payload("npm install left-pad", ["package-lock.json", "package.json", gone]))
        self.assertTrue(text.startswith("Changed by script: package.json. "), text)

    def test_a_file_outside_the_worktree_is_not_named(self):
        other = tempfile.mkdtemp(prefix="other ")
        self.addCleanup(shutil.rmtree, other, True)
        payload = self.payload("node fix.mjs", ["notes.md"])
        diff = payload["tool_response"]["bashEditDiff"]
        diff["changedFiles"] = [write(other, "notes.md", "# hi\n")]
        self.assertIsNone(self.advice(payload))
        diff["changedFiles"] += [write(self.tmp, "in.md", "# hi\n"), write(self.tmp, "..notes.md", "# hi\n")]
        self.assertTrue(self.advice(payload).startswith("Changed by script: in.md, ..notes.md. "))

    def test_without_a_list_of_changed_files_the_hook_is_silent(self):
        # A command that changed nothing, one in the background, git's own work the engine skipped, another mode.
        response = {"stdout": "", "stderr": "", "interrupted": False, "isImage": False}
        for more in ({}, {"backgroundTaskId": "bt6wa92bi"}, {"bashEditDiff": {"files": [], "moreFiles": 0, "skipped": True}},
                     {"bashEditDiff": {"files": [], "moreFiles": 0, "shared": True, "unavailable": True}}, {"bashEditDiff": None}):
            payload = {"tool_name": "Bash", "tool_input": {"command": "sed -i 's/a/b/' x.md"}, "cwd": self.tmp,
                       "tool_response": {**response, **more}}
            self.assertIsNone(self.advice(payload), more)
        self.assertIsNone(self.advice({**payload, "tool_response": "a plain string"}))

    def shown(self, name, text, sign):
        """One entry of bashEditDiff.files: a file created (sign +) or deleted (-) whole, as a builder's `mv
        plugin/hooks/links.ts plugin/hooks/links.tsx` came back."""
        lines = [sign + ln for ln in text.splitlines()]
        old, new = (0, len(lines)) if sign == "+" else (len(lines), 0)
        hunk = {"oldStart": min(old, 1), "oldLines": old, "newStart": min(new, 1), "newLines": new, "lines": lines}
        return {"filePath": os.path.join(self.tmp, name), "hunks": [hunk], "created" if sign == "+" else "deleted": True}

    def test_a_plain_rename_is_silent_and_one_with_an_edit_is_not(self):
        command = "mv links.md linked.md; ls -a"
        for new, silent in (("# hi\nold\n", True), ("# hi\nnew\n", False)):
            write(self.tmp, "linked.md", new)
            files = [self.shown("links.md", "# hi\nold\n", "-"), self.shown("linked.md", new, "+")]
            text = self.advice(self.payload(command, ["linked.md", "links.md"], created=["linked.md"], deleted=["links.md"],
                                            files=files, moreFiles=0))
            self.assertEqual(text is None, silent, new)
        self.assertTrue(text.startswith("Changed by script: linked.md. "), text)

    def test_a_rename_claude_code_shows_no_lines_of_is_told_by_git(self):
        # `git mv -f plugin/hooks/replies.ts plugin/hooks/markdown.ts` came back with `files` empty, `moreFiles` 2.
        for name in ("links.md", "other.md"):
            write(self.tmp, name, "# %s\n" % name)
        git(self.tmp, "add", ".")
        git(self.tmp, "-c", "user.email=t@example.com", "-c", "user.name=t", "-c", "commit.gpgsign=false", "commit", "-qm", "x")
        os.rename(os.path.join(self.tmp, "links.md"), os.path.join(self.tmp, "linked.md"))
        more = {"created": ["linked.md"], "deleted": ["links.md"]}
        self.assertIsNone(self.advice(self.payload("mv links.md linked.md", ["linked.md", "links.md"], **more)))
        # Another file the command changed is named, and so is the renamed one once its text is another.
        names = ["linked.md", "links.md", "other.md"]
        command = "mv links.md linked.md && sed -i 's/#/##/' other.md"
        self.assertTrue(self.advice(self.payload(command, names, **more)).startswith("Changed by script: other.md. "))
        write(self.tmp, "linked.md", "## links.md\n")
        self.assertTrue(self.advice(self.payload(command, names, **more))
                        .startswith("Changed by script: linked.md, other.md. "))

    def test_a_deleted_file_outside_the_worktree_is_no_renames_old_name(self):
        # PR #109's review round, finding 2: git took no path outside the repository, so a real rename beside one was
        # named; a path on another drive ended the hook in a traceback.
        write(self.tmp, "links.md", "# links\n")
        git(self.tmp, "add", ".")
        git(self.tmp, "-c", "user.email=t@example.com", "-c", "user.name=t", "-c", "commit.gpgsign=false", "commit", "-qm", "x")
        os.rename(os.path.join(self.tmp, "links.md"), os.path.join(self.tmp, "linked.md"))
        write(self.tmp, "in.md", "# in\n")
        other_drive = "D:\\x\\in.md" if not self.tmp.upper().startswith("D:") else "C:\\x\\in.md"
        for outside in [os.path.join(os.path.dirname(self.tmp), "in.md"), *([other_drive] if WINDOWS else [])]:
            payload = self.payload("mv links.md linked.md", ["linked.md", "links.md"], created=["linked.md"], deleted=["links.md"])
            payload["tool_response"]["bashEditDiff"]["deletedFiles"].append(outside)
            self.assertIsNone(self.advice(payload), outside)
            # A file moved in from outside is one the command made, whatever lines Claude Code shows of both.
            files = [{**self.shown("in.md", "# in\n", "-"), "filePath": outside}, self.shown("in.md", "# in\n", "+")]
            payload = self.payload("mv %s in.md" % outside, ["in.md"], created=["in.md"], deleted=[], files=files, moreFiles=0)
            payload["tool_response"]["bashEditDiff"]["deletedFiles"] = [outside]
            self.assertTrue((self.advice(payload) or "").startswith("Changed by script: in.md"), outside)

    def test_git_alone_is_silent(self):
        # Claude Code lists what these change as it lists a script's work, so the command's text tells them apart.
        write(self.tmp, "a.md", "# hi\n")
        for command in (
            "git reset --hard spec-28",
            "git merge --ff-only 2723ec5f7c2431ee011b2b93d99bab45d5ac0339",
            "git merge --no-edit worktree-agent-aa583b70a283b5470",
            "git checkout origin/main -- docs/manual.md",
            'git apply --3way "C:/Users/Home Office/AppData/Local/Temp/claude/s/582186495027/scratchpad/lead/i12.patch"',
            "cd /c/dev/better-tui/.claude/worktrees/agent-a8a57753feba48837 && git reset --hard spec-28",
            '"C:/Program Files/Git/cmd/git.exe" reset --hard spec-28',
            "GIT_EDITOR=true git rebase --continue",
            "git reset --hard \\\n  spec-28",
            # What only prints beside git changes no file.
            "git rev-parse --show-toplevel; git status --porcelain; git merge release-1.2.10 2>&1 | tail -20; git log --oneline -8",
            'git mv a.ts b.tsx; grep -n "themePicked\\|a file" -A38 b.tsx | sed -n 1,110p; sed -n 205,222p c.tsx',
            "git stash pop > /dev/null 2>&1; echo done",
            "git reset --hard setup-1230 && npm ci",
        ):
            self.assertIsNone(self.advice(self.payload(command, ["a.md"])), command)

    def test_a_script_beside_git_is_not(self):
        write(self.tmp, "a.md", "# hi\n")
        for command in (
            "sed -i 's/→ 27m/→ 28m/g' a.md; git diff --stat",
            "git status --porcelain\nsed -i 's/a/b/' a.md",
            "git log -1 # don't\nsed -i 's/a/b/' a.md",
            "git show origin/main:a.md > a.md",
            "git grep -l hi | xargs sed -i 's/hi/ho/'",
            "git checkout $(python pick.py) -- a.md",
            "git log --format=`python write.py`",
            "git diff --no-index <(python write.py) a.md",
            "git status; sed -n -i 1,16p a.md",
            "git status; sed -ni 1,16p a.md",
            "cat >> a.md <<'EOF'\nmore\nEOF\ngit diff --stat",
            "python - <<'EOF'\nopen('a.md','w').write('git reset')\nEOF",
            "ruff check --fix",
            "npx biome lint --write",
            "npm install left-pad",
            "cp ../a.md a.md",
            "git commit -m 'unclosed",
            "",
        ):
            self.assertIsNotNone(self.advice(self.payload(command, ["a.md"])), command)


class CheckEditScopeTest(unittest.TestCase):
    """Doofess/better-tui#5 review finding 4: the edit check lints what biome.json's files.includes names, read from
    the edited repo's biome.json, so the two cannot drift (a copy of the list once skipped plugin/types/index.d.ts)."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="scope test ")
        self.addCleanup(shutil.rmtree, self.tmp, True)
        git(self.tmp, "init", "-q")

    def lints(self, name):
        return CHECK.biome_lints(write(self.tmp, name, ""), self.tmp)

    def test_what_biome_json_includes_is_linted(self):
        write(self.tmp, "biome.json", json.dumps({"files": {"includes": ["src/**/*.js", "!src/vendor/**", "lib/*.ts"]}}))
        for name, want in (("src/a.js", True), ("src/x/y/z.js", True), ("src/a.jsx", False), ("src/vendor/v.js", False),
                           ("lib/a.ts", True), ("lib/x/a.ts", False), ("a.js", False), ("other/src/a.js", False)):
            self.assertEqual(self.lints(name), want, name)

    def test_without_a_readable_biome_json_nothing_is_linted(self):
        self.assertFalse(self.lints("src/a.js"))
        write(self.tmp, "biome.json", "{ not json")
        self.assertFalse(self.lints("src/a.js"))
        write(self.tmp, "biome.json", json.dumps({"files": {}}))
        self.assertFalse(self.lints("src/a.js"))

    @unittest.skipUnless(HAS_BIOME, "needs node and Biome")
    def test_this_repo_is_linted_as_npm_test_lints_it(self):
        # Biome's own list of the files it processes in this checkout, against the edit check's verdict on each tracked
        # file: a .d.ts among them, as plugin/types/index.d.ts is the plugin's own code.
        p = subprocess.run(["node", os.path.join(ROOT, *CHECK.BIOME), "lint", "--verbose"], cwd=ROOT,
                           capture_output=True, text=True, encoding="utf-8", errors="replace")
        listed = p.stdout + p.stderr
        tracked = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True,
                                 encoding="utf-8").stdout.split()
        processed = {ln.strip()[2:].replace("\\", "/") for ln in listed.splitlines() if ln.strip().startswith("- ")}
        biome = sorted(f for f in tracked if f in processed and f != "biome.json")
        hook = sorted(f for f in tracked if CHECK.biome_lints(os.path.join(ROOT, f), ROOT))
        self.assertIn("plugin/types/index.d.ts", biome)
        self.assertEqual(hook, biome)

    @unittest.skipUnless(HAS_BIOME, "needs node and Biome")
    def test_the_plugins_own_types_are_linted(self):
        shutil.copy(os.path.join(ROOT, "biome.json"), self.tmp)
        path = write(self.tmp, "plugin/types/index.d.ts",
                     "export type vec2 = number\nexport function vec2(...parts: number[]): vec2\n")
        with mock.patch.dict(os.environ, {"CLAUDE_PROJECT_DIR": ROOT}):
            code, err = run_hook(CHECK_EDIT, {"tool_input": {"file_path": path}, "cwd": self.tmp})
        self.assertEqual(code, 2)
        self.assertIn("noRedeclare", err)

