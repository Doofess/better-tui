"""PostToolUse hook for the builder (mod-dev) and the merger: check the file the agent just edited.

.ps1 must parse under Windows PowerShell 5.1 (the live check runs type-prompt.ps1 there), .py must pass ruff, and what
biome.json's files.includes names must pass Biome (errors only): the plugin's .ts and .tsx (plugin/) and the live
check's .mjs (.claude/plugin/). Exit 2 with the findings on stderr hands them to the agent; a missing tool, or a file outside a git
repo, is silent.

Why: the agent hears about a finding on the edit that caused it, not at review. It is advice and never a refusal,
so, unlike the guards beside it, this script lets the edit stand whenever it cannot check it."""

import json
import os
import re
import shutil
import subprocess
import sys

MAX_LINES = 30
RUFF_WINGET = os.path.join(
    os.environ.get("LOCALAPPDATA", ""),
    "Microsoft",
    "WinGet",
    "Packages",
    "astral-sh.ruff_Microsoft.Winget.Source_8wekyb3d8bbwe",
    "ruff.exe",
)
BIOME = ("node_modules", "@biomejs", "biome", "bin", "biome")
PS_SCRIPT = (
    "$e=$null;$t=$null;"
    "[void][System.Management.Automation.Language.Parser]::ParseFile($env:CHECK_EDIT_FILE,[ref]$t,[ref]$e);"
    "foreach($x in $e){'{0}:{1}: {2}' -f $env:CHECK_EDIT_FILE,$x.Extent.StartLineNumber,$x.Message}"
)


def run(cmd, cwd=None, env=None):
    try:
        return subprocess.run(cmd, cwd=cwd, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=50)
    except (OSError, subprocess.SubprocessError):
        return None


def git_path(folder, *args):
    p = run(["git", "-C", folder, "rev-parse", *args])
    if p and p.returncode == 0 and p.stdout.strip():
        return os.path.normpath(p.stdout.strip())
    return None


def repo_root(path):
    return git_path(os.path.dirname(path), "--show-toplevel")


def main_checkout(root):
    """The checkout that owns the repo's .git folder: a worktree's main checkout, or root itself."""
    common = git_path(root, "--path-format=absolute", "--git-common-dir")
    return os.path.dirname(common) if common else None


def find_ruff():
    return shutil.which("ruff") or (RUFF_WINGET if os.path.isfile(RUFF_WINGET) else None)


def find_biome(root):
    """Biome's script: the worktree's own, else the lead checkout's, else the main checkout's.
    node_modules is gitignored, so a builder's fresh worktree has none."""
    for folder in (root, os.environ.get("CLAUDE_PROJECT_DIR"), main_checkout(root)):
        if folder:
            biome = os.path.join(folder, *BIOME)
            if os.path.isfile(biome):
                return biome
    return None


def findings(text):
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if len(lines) > MAX_LINES:
        lines = [*lines[: MAX_LINES - 1], "... (%d more lines)" % (len(lines) - MAX_LINES + 1)]
    return "\n".join(lines)


def check_ps(path):
    ps = shutil.which("powershell.exe") or shutil.which("powershell")
    if not ps:
        return 0, ""
    env = dict(os.environ, CHECK_EDIT_FILE=path)
    p = run([ps, "-NoProfile", "-NonInteractive", "-Command", PS_SCRIPT], env=env)
    if p and p.stdout.strip():
        return 2, "Windows PowerShell 5.1 cannot parse this file:\n" + findings(p.stdout)
    return 0, ""


def check_py(path, root):
    ruff = find_ruff()
    if not ruff:
        return 0, ""
    p = run([ruff, "check", "--quiet", "--output-format", "concise", path], cwd=root)
    if p and p.returncode == 1 and (p.stdout.strip() or p.stderr.strip()):
        return 2, findings(p.stdout or p.stderr)
    return 0, ""


def glob_pattern(glob):
    """A biome.json glob as a regex over a root-relative path with / separators: ** spans folders, * and ? do not."""
    out, i = [], 0
    while i < len(glob):
        if glob.startswith("**/", i):
            out.append("(?:.*/)?")
            i += 3
        elif glob.startswith("**", i):
            out.append(".*")
            i += 2
        else:
            out.append({"*": "[^/]*", "?": "[^/]"}.get(glob[i], re.escape(glob[i])))
            i += 1
    return re.compile("".join(out) + r"\Z", re.IGNORECASE if os.name == "nt" else 0)


def relative(path, root):
    """The path from the repo root, with / separators, both resolved first.
    Why realpath: git prints the root with links and short names resolved (/private/var on macOS, a full name for an
    8.3 one on Windows), while the path comes as the tool spelled it."""
    return os.path.relpath(os.path.realpath(path), os.path.realpath(root)).replace(os.sep, "/")


def biome_lints(path, root):
    """Whether Biome lints this file: what the repo's biome.json files.includes names and no ! pattern drops.
    Why read at run time: a copy of the list here drifted from biome.json (Doofess/better-tui#5 review finding 4)."""
    try:
        with open(os.path.join(root, "biome.json"), encoding="utf-8") as f:
            includes = json.load(f)["files"]["includes"]
    except (OSError, ValueError, KeyError, TypeError):
        return False
    rel = relative(path, root)
    if rel.startswith("../"):
        return False
    globs = [g for g in includes if isinstance(g, str)]
    kept = [glob_pattern(g) for g in globs if not g.startswith("!")]
    dropped = [glob_pattern(g.lstrip("!")) for g in globs if g.startswith("!")]
    return any(p.match(rel) for p in kept) and not any(p.match(rel) for p in dropped)


def check_biome(path, root):
    node = shutil.which("node")
    biome = find_biome(root)
    if not node or not biome:
        return 0, ""
    # Errors only (what makes the exit code), one line each, so the line cap keeps them. Why relative, from the
    # resolved root: Biome ignores a path spelled otherwise than its project folder (an 8.3 name, a link) as outside
    # files.includes (Doofess/better-tui#5's CI on Windows and macOS).
    p = run([node, biome, "lint", "--diagnostic-level=error", "--reporter=concise", relative(path, root)],
            cwd=os.path.realpath(root))
    if p and p.returncode != 0 and (p.stdout.strip() or p.stderr.strip()):
        text = p.stdout + p.stderr
        # Keep the findings and drop Biome's own summary lines; if no line names a rule, keep it all.
        named = "\n".join(ln for ln in text.splitlines() if "lint/" in ln)
        return 2, findings(named or text)
    return 0, ""


def check(path, root):
    """Return (exit code, stderr text) for one edited file."""
    if not path or not os.path.isfile(path):
        return 0, ""
    ext = os.path.splitext(path)[1].lower()
    if ext in (".ps1", ".psm1"):
        return check_ps(path)
    if ext == ".py":
        return check_py(path, root)
    if biome_lints(path, root):
        return check_biome(path, root)
    return 0, ""


def main():
    try:
        # Why bytes: python -I -S ignores PYTHONUTF8, so sys.stdin would decode Claude Code's UTF-8 with the code page.
        data = json.loads(sys.stdin.buffer.read().decode("utf-8"))
        path = (data.get("tool_input") or {}).get("file_path") or ""
    except (ValueError, AttributeError):
        return 0
    if not path:
        return 0
    if not os.path.isabs(path):
        path = os.path.join(data.get("cwd") or os.getcwd(), path)
    path = os.path.normpath(path)
    root = repo_root(path)
    if not root:  # a scratch file outside any git repo is not project code
        return 0
    code, text = check(path, root)
    if code:
        # Why UTF-8: Claude Code reads a hook's stderr as UTF-8, and python -I -S opens it in the code page (cp1252 on
        # a GitHub runner), which writes Biome's '×' as the lone byte 0xd7 and cannot write '●' or Hebrew at all.
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
        print(text, file=sys.stderr)
    return code


if __name__ == "__main__":
    sys.exit(main())
