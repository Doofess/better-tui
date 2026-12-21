"""check_edit.py, the edit check after each Edit or Write of mod-dev and the merger: Biome on the plugin's TypeScript
and the live check's Node scripts, ruff on Python, the Windows PowerShell 5.1 parse on PowerShell."""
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

