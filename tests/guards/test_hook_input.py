"""The hooks' stdin: Claude Code sends UTF-8, whatever the PC's code page."""
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

from support import CHECK, CHECK_EDIT, HAS_RUFF, NOTES_GUARD, git, load, write


class HookInputEncodingTest(unittest.TestCase):
    """Claude Code sends the hook's JSON as UTF-8; under python -I -S the locale code page would decode it.
    Review r1 finding 4: on a cp1252 PC '●', '═' and Hebrew letters hold bytes cp1252 cannot decode."""

    TEXT = "● ═ שלום"

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="encoding test ")
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.notes = os.path.join(self.tmp, "notes")

    def utf8(self, payload):
        return json.dumps(payload, ensure_ascii=False).encode("utf-8")

    def on_cp1252(self, payload):
        """sys.stdin as a cp1252 PC's python -I -S opens it: the UTF-8 bytes behind a cp1252 text layer."""
        return mock.patch.object(sys, "stdin", io.TextIOWrapper(io.BytesIO(self.utf8(payload)), encoding="cp1252"))

    def run_bytes(self, script, payload, *args):
        # -X utf8=0 keeps the locale code page even on a Python whose default is UTF-8 mode.
        p = subprocess.run([sys.executable, "-I", "-S", "-X", "utf8=0", script, *args], input=self.utf8(payload),
                           capture_output=True)
        return p.returncode, p.stderr.decode("utf-8", "replace")

    def test_notes_guard_reads_utf8_whatever_the_code_page(self):
        payload = {"tool_name": "Write", "tool_input": {"file_path": os.path.join(self.notes, "שלום.md"), "content": self.TEXT}}
        with self.on_cp1252(payload):
            self.assertEqual(load(NOTES_GUARD, "notes_guard_enc").main(["notes_guard.py", self.notes]), 0)
        self.assertEqual(self.run_bytes(NOTES_GUARD, payload, self.notes), (0, ""))

    def test_check_edit_reads_utf8_whatever_the_code_page(self):
        path = write(self.tmp, "m.py", "X = 1\n")
        payload = {"tool_input": {"file_path": path, "content": self.TEXT}, "cwd": self.tmp}
        seen = []
        with self.on_cp1252(payload), mock.patch.object(CHECK, "repo_root", lambda p: self.tmp), \
                mock.patch.object(CHECK, "check", lambda p, r: seen.append(p) or (0, "")):
            self.assertEqual(CHECK.main(), 0)
        self.assertEqual(seen, [path])  # it parsed the input and checked the file, rather than going silent

    @unittest.skipUnless(HAS_RUFF, "needs ruff")
    def test_check_edit_reports_a_finding_from_a_utf8_payload(self):
        git(self.tmp, "init", "-q")
        path = write(self.tmp, "m.py", "import os\n")
        code, err = self.run_bytes(CHECK_EDIT, {"tool_input": {"file_path": path, "content": self.TEXT}, "cwd": self.tmp})
        self.assertEqual(code, 2)
        self.assertIn("F401", err)

    def test_check_edit_writes_its_findings_as_utf8_whatever_the_code_page(self):
        # Doofess/better-tui#5's Windows CI leg: Biome's findings hold '×' (U+00D7), which python -I -S wrote to
        # stderr in the runner's cp1252 (byte 0xd7); Claude Code reads a hook's stderr as UTF-8. Here stderr is opened
        # as a cp1252 PC's is, a cp1252 text layer over the bytes Claude Code reads.
        path = write(self.tmp, "m.py", "X = 1\n")
        finding = "× " + self.TEXT
        stderr = io.TextIOWrapper(io.BytesIO(), encoding="cp1252", errors="strict")
        payload = {"tool_input": {"file_path": path}, "cwd": self.tmp}
        with self.on_cp1252(payload), mock.patch.object(sys, "stderr", stderr), \
                mock.patch.object(CHECK, "repo_root", lambda p: self.tmp), \
                mock.patch.object(CHECK, "check", lambda p, r: (2, finding)):
            self.assertEqual(CHECK.main(), 2)
            sys.stderr.flush()
            written = sys.stderr.buffer.getvalue()
        self.assertIn(finding, written.decode("utf-8"))

