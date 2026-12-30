"""What the guards' tests share: the hook scripts (.claude/hooks), each fed the JSON Claude Code gives a hook on stdin.
Exit 2 with a reason on stderr is a refusal (a guard) or feedback (the edit check on an Edit or Write); exit 0 lets the
call through, with the edit check's advice after a Bash call as JSON on stdout.

The scripts and their tests were copied from Doofess/claude-setup's main at 025b929 (Doofess/claude-setup#486) and are
this repository's own since; `npm test` runs them (`python -m unittest discover -s tests/guards`)."""
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
HOOKS = os.path.join(ROOT, ".claude", "hooks")
CHECK_EDIT = os.path.join(HOOKS, "check_edit.py")
GIT_GUARD = os.path.join(HOOKS, "git_guard.py")
NOTES_GUARD = os.path.join(HOOKS, "notes_guard.py")
PR = "gh pr "  # joined in the tests, so no line of them holds a whole PR command
WINDOWS = os.name == "nt"
# A folder outside the temp folder, by an absolute path on this OS: `C:/dev/x` is a relative path off Windows.
OUTSIDE = "C:/dev" if WINDOWS else "/opt/dev"


def load(path, name):
    # Why no bytecode: the import would write a __pycache__ beside the hook, in the checkout the agents run from.
    sys.dont_write_bytecode = True
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


HOOK_TEMP = None  # the hooks' temp folder, the scouts' scratch root: a fresh folder that holds no checkout


def set_up_temp():
    # Why: git_guard takes any repo under the temp folder for a scout's scratch repo, so with the checkout itself
    # under the OS temp folder the writes these tests expect refused would pass.
    global HOOK_TEMP
    HOOK_TEMP = tempfile.mkdtemp(prefix="hook temp ")


def tear_down_temp():
    shutil.rmtree(HOOK_TEMP, True)


def hook_process(script, payload, *args, raw=None):
    """Run a hook the way the agent files do (python -I -S), with HOOK_TEMP as its temp folder."""
    text = raw if raw is not None else json.dumps(payload)
    env = dict(os.environ, TEMP=HOOK_TEMP, TMP=HOOK_TEMP, TMPDIR=HOOK_TEMP)
    # Why errors="replace": a hook's stray byte must fail the test's assertion, not kill subprocess's reader thread.
    return subprocess.run([sys.executable, "-I", "-S", script, *args], input=text, capture_output=True, text=True,
                          encoding="utf-8", errors="replace", env=env)


def run_hook(script, payload, *args, raw=None):
    """Run a hook as hook_process does and return (exit code, stderr)."""
    p = hook_process(script, payload, *args, raw=raw)
    return p.returncode, p.stderr


def shell(command, tool="Bash", cwd=None):
    return {"tool_name": tool, "tool_input": {"command": command}, "cwd": cwd or ROOT}


def write(folder, rel, text):
    path = os.path.join(folder, *rel.split("/"))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", newline="\n", encoding="utf-8") as f:
        f.write(text)
    return path


def git(cwd, *args):
    subprocess.run(["git", "-C", cwd, *args], capture_output=True, text=True, check=True)


CHECK = load(CHECK_EDIT, "check_edit")
HAS_RUFF = bool(CHECK.find_ruff())
HAS_BIOME = bool(shutil.which("node") and CHECK.find_biome(ROOT))
# Why Windows: WSL finds Windows' powershell.exe through interop, and it cannot read a Linux path.
HAS_PS = WINDOWS and bool(shutil.which("powershell.exe"))


class GuardCase(unittest.TestCase):
    script = ""
    args = ()

    def refused(self, command, tool="Bash", cwd=None):
        code, err = run_hook(self.script, shell(command, tool, cwd), *self.args)
        self.assertEqual(code, 2, "let through: " + command)
        self.assertIn("Why:", err, command)  # the reason travels with every refusal
        return err

    def allowed(self, command, tool="Bash", cwd=None):
        self.assertEqual(run_hook(self.script, shell(command, tool, cwd), *self.args), (0, ""), "refused: " + command)

    def fails_closed(self):
        # A hook that crashes (exit 1) lets the call through, so a guard turns its own trouble into a refusal.
        for raw in ("", "not json", "[1, 2]"):
            code, err = run_hook(self.script, None, *self.args, raw=raw)
            self.assertEqual(code, 2, repr(raw))
            self.assertIn("guard", err)
