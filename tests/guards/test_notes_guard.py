"""notes_guard.py on engine-scout's Write: a scout writes only inside its notes folder."""
import json
import os
import shutil
import tempfile
import unittest

from support import NOTES_GUARD, ROOT, run_hook, set_up_temp, tear_down_temp


def setUpModule():
    set_up_temp()


def tearDownModule():
    tear_down_temp()


class NotesGuardTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="notes test ")
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.root = os.path.join(self.tmp, "wiki", "shared", "notes", "claude-code")  # not created: Write makes it

    def write_to(self, path, cwd=None, root=None):
        payload = {"tool_name": "Write", "tool_input": {"file_path": path, "content": "x"}, "cwd": cwd or ROOT}
        return run_hook(NOTES_GUARD, payload, root or self.root)

    def test_a_file_in_the_notes_folder_passes(self):
        self.assertEqual(self.write_to(os.path.join(self.root, "2026-11-29-levers.md")), (0, ""))
        self.assertEqual(self.write_to(os.path.join(self.root, "sub", "a.md")), (0, ""))

    def test_slashes_case_and_a_trailing_slash_do_not_matter(self):
        root = self.root.replace("\\", "/") + "/"
        path = os.path.join(self.root, "a.md")
        self.assertEqual(self.write_to(path.replace("\\", "/"), root=root), (0, ""))
        if os.name == "nt":
            self.assertEqual(self.write_to(path.upper(), root=root.lower()), (0, ""))

    def test_a_file_anywhere_else_is_refused(self):
        for path in (
            os.path.join(ROOT, "README.md"),
            os.path.join(self.tmp, "wiki", "shared", "page.md"),
            os.path.join(self.tmp, "wiki", "shared", "notes", "windows", "a.md"),
            os.path.join(self.root + "-other", "a.md"),  # a sibling whose name starts the same
            os.path.join(self.root, "..", "..", "page.md"),
            os.path.join(os.path.expanduser("~"), ".claude", "settings.json"),
        ):
            code, err = self.write_to(path)
            self.assertEqual(code, 2, path)
            self.assertIn("Why:", err)
            self.assertIn(self.root.replace("\\", "/").lower(), err.replace("\\", "/").lower())  # says where notes go

    def test_a_relative_path_is_read_from_the_hooks_cwd(self):
        os.makedirs(self.root)
        self.assertEqual(self.write_to("a.md", cwd=self.root), (0, ""))
        self.assertEqual(self.write_to("a.md", cwd=ROOT)[0], 2)

    def test_it_fails_closed(self):
        for raw in ("", "not json", "[1]", json.dumps({"tool_name": "Write", "tool_input": {}})):
            code, err = run_hook(NOTES_GUARD, None, self.root, raw=raw)
            self.assertEqual(code, 2, raw)
            self.assertIn("guard", err)
        code, err = run_hook(NOTES_GUARD, {"tool_name": "Write", "tool_input": {"file_path": os.path.join(self.root, "a.md")}})
        self.assertEqual(code, 2)  # no notes folder given
        self.assertIn("guard", err)

