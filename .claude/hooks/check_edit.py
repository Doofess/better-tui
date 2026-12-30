"""PostToolUse hook: check the file the builder (mod-dev) or the merger just edited, and the files a Bash call of the
builder changed.

.ps1 must parse under Windows PowerShell 5.1 (the live check runs type-prompt.ps1 there), .py must pass ruff, and what
biome.json's files.includes names must pass Biome (errors only): the plugin's .ts and .tsx (plugin/) and the live
check's .mjs (.claude/plugin/). A missing tool, or a file outside a git repo, is silent.

After an Edit or Write, exit 2 with the findings on stderr hands them to the agent. After a Bash call, one line of
context names the files changed by script and says that Edit is the way here, also where nothing is wrong in them; the
findings come after it (Doofess/better-tui#98). The files are the ones Claude Code lists (tool_response.bashEditDiff), so
a call it lists none for is silent: a failed one, one in the background, any outside auto and bypass mode. Silent too:
git's own changes, a plain rename, a picture, a lockfile, a deleted file.

Why: the agent hears about a finding on the change that caused it, not at review. It is advice and never a refusal,
so, unlike the guards beside it, this script lets the change stand whenever it cannot check it."""

import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import time

MAX_LINES = 30  # of findings, and of the files a command changed that are named
BUDGET = 50  # seconds for all the linters of one call, under the hook's own 60 s: a killed hook says nothing
GIT_TIMEOUT = 10
ADVICE = ("Changed by script: %s. Edit is the way here: an Edit is always checked, a script's change can slip past. Keep "
          "this change, fix any finding below with Edit, and name these files in your report's friction: line.")
OPERATORS = ";&|()<>\n"  # the shell's, between the words of a command
PRINTERS = frozenset(("cat", "cut", "echo", "grep", "head", "ls", "pwd", "rg", "tail", "true", "wc"))
LOCKFILES = ("package-lock.json",)
PICTURES = (".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico")
RUFF_WINGET = os.path.join(
    os.environ.get("LOCALAPPDATA", ""),
    "Microsoft",
    "WinGet",
    "Packages",
    "astral-sh.ruff_Microsoft.Winget.Source_8wekyb3d8bbwe",
    "ruff.exe",
)
BIOME = ("node_modules", "@biomejs", "biome", "bin", "biome")
PS_SCRIPT = (  # the files come in one variable, split at `|`, which no Windows path can hold
    "foreach($f in $env:CHECK_EDIT_FILES.Split('|')){"
    "$e=$null;$t=$null;"
    "[void][System.Management.Automation.Language.Parser]::ParseFile($f,[ref]$t,[ref]$e);"
    "foreach($x in $e){'{0}:{1}: {2}' -f $f,$x.Extent.StartLineNumber,$x.Message}}"
)


def run(cmd, cwd=None, env=None, timeout=GIT_TIMEOUT):
    """The finished process, or None when it cannot start or finish in time."""
    if timeout <= 0:
        return None
    try:
        return subprocess.run(cmd, cwd=cwd, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace",
                              timeout=timeout)
    except (OSError, subprocess.SubprocessError):
        return None


def git(folder, *args):
    """What a git call prints, or None when it fails or prints nothing."""
    p = run(["git", "-C", folder, *args])
    return p.stdout.strip() or None if p and p.returncode == 0 else None


def git_path(folder, *args):
    path = git(folder, "rev-parse", *args)
    return os.path.normpath(path) if path else None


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


# Each check_* runs its tool once over all its files, up to the time `until`, and returns the findings: "" for none or
# where the tool is missing, None when it did not finish.

def check_ps(paths, root, until):
    ps = shutil.which("powershell.exe") or shutil.which("powershell")
    if not ps:
        return ""
    env = dict(os.environ, CHECK_EDIT_FILES="|".join(paths))
    p = run([ps, "-NoProfile", "-NonInteractive", "-Command", PS_SCRIPT], env=env, timeout=until - time.monotonic())
    if p and p.stdout.strip():
        return "Windows PowerShell 5.1 cannot parse this:\n" + p.stdout
    return "" if p else None


def check_py(paths, root, until):
    ruff = find_ruff()
    if not ruff:
        return ""
    p = run([ruff, "check", "--quiet", "--output-format", "concise", *(relative(path, root) for path in paths)],
            cwd=os.path.realpath(root), timeout=until - time.monotonic())
    if p and p.returncode == 1:
        return p.stdout if p.stdout.strip() else p.stderr
    return "" if p else None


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


def check_biome(paths, root, until):
    node = shutil.which("node")
    biome = find_biome(root)
    if not node or not biome:
        return ""
    # Errors only (what makes the exit code), one line each and all of them (Biome stops at 20 by itself), so the line
    # cap keeps them and counts the rest. Why relative, from the resolved root: Biome ignores a path spelled otherwise
    # than its project folder (an 8.3 name, a link) as outside files.includes (Doofess/better-tui#5's CI on Windows and
    # macOS).
    names = [relative(path, root) for path in paths]
    p = run([node, biome, "lint", "--diagnostic-level=error", "--reporter=concise", "--max-diagnostics=none", *names],
            cwd=os.path.realpath(root), timeout=until - time.monotonic())
    if p and p.returncode != 0:
        lines = (p.stdout + p.stderr).splitlines()
        # Keep the lines that name a file, a rule's finding or a syntax error (`parse`, which names no rule), and drop
        # Biome's own summary lines; if no line names one, keep it all.
        return "\n".join([ln for ln in lines if any(n in ln.replace("\\", "/") for n in names)] or lines)
    return "" if p else None


def checker(path, root):
    """The check for one file's kind, or None where nothing lints it."""
    ext = os.path.splitext(path)[1].lower()
    if ext in (".ps1", ".psm1"):
        return check_ps
    if ext == ".py":
        return check_py
    return check_biome if biome_lints(path, root) else None


def check_all(paths, root):
    """(the findings in these files, capped as one text, the files whose linter did not finish); each kind's linter runs
    once."""
    kinds, texts, unchecked = {}, [], []
    until = time.monotonic() + BUDGET
    for path in paths:
        kinds.setdefault(checker(path, root), []).append(path)
    kinds.pop(None, None)
    for tool, files in kinds.items():
        text = tool(files, root, until)
        if text is None:
            unchecked += files
        else:
            texts.append(text)
    return findings("\n".join(texts)), unchecked


def check(path, root):
    """Return (exit code, stderr text) for one edited file."""
    text = check_all([path], root)[0] if path and os.path.isfile(path) else ""
    return (2, text) if text else (0, "")


def named(paths, root, more=0):
    """The files in one line, the first MAX_LINES by name and the rest, with `more` no list holds, as a count."""
    more += len(paths[MAX_LINES:])
    return ", ".join(relative(p, root) for p in paths[:MAX_LINES]) + (" and %d more" % more if more else "")


def program(words):
    """The program one statement of a command runs, past the variables set before it; "" when it only sets some."""
    word = next((w for w in words if not re.match(r"\w+=", w)), "")
    return re.split(r"[\\/]", word)[-1].lower().removesuffix(".exe")


def writes_nothing(words):
    """Whether one statement leaves the files be, or only git changes them: git, a `cd`, a program that only prints, and
    `npm ci`, which writes the ignored node_modules."""
    name = program(words)
    if name == "sed":
        return "-n" in words and not any(re.match(r"-\w*i|--in-place", w) for w in words)
    return name in ("", "git", "cd") or name in PRINTERS or words[:2] == ["npm", "ci"]


def git_alone(command):
    """Whether git made the command's changes: every statement is git or writes nothing, no output goes into a file.
    Why the text: Claude Code lists a `git reset --hard`, a fast-forward merge, a `git checkout <ref> -- <file>` and a
    `git apply` as it lists a script's work (2.1.358). What it cannot read counts as a script: a false alarm costs one line."""
    command = re.sub(r"\\\r?\n", " ", command)
    if any(s in command for s in ("$(", "`", "<<", "<(", ">(")):
        return False
    lexer = shlex.shlex(command, posix=True, punctuation_chars=OPERATORS)
    # Why: a newline ends a statement, and a comment's apostrophe would hide the lines after it.
    lexer.whitespace, lexer.whitespace_split, lexer.commenters = " \t\r", True, ""
    statements, into = [[]], False
    try:
        for token in lexer:
            if into:
                if token != "/dev/null" and not token.isdigit():
                    return False
                into = False
            elif token.startswith("#"):
                return False
            elif token and set(token) <= set(OPERATORS):
                into = ">" in token
                if not set(token) & set("<>"):
                    statements.append([])
            else:
                statements[-1].append(token)
    except ValueError:  # an unclosed quote
        return False
    return any(program(words) == "git" for words in statements) and all(map(writes_nothing, statements))


def inside(path, root):
    try:
        return not relative(path, root).startswith("../")
    except ValueError:  # another drive
        return False


def written_by_hand(path, root):
    """Whether a changed file is one an agent writes: in the worktree, no picture and no lockfile, which come from their
    tools."""
    name = os.path.basename(path).lower()
    return name not in LOCKFILES and not name.endswith(PICTURES) and inside(path, root)


def renamed(changed, diff, root):
    """The created ones of `changed` that hold a deleted file's text as it was: a plain rename. Told by the lines Claude
    Code shows, or, where it shows none (a long file, the sixth and on), by git's blobs of the last commit."""
    created = [p for p in diff.get("createdFiles") or [] if p in changed]
    # Why inside: git ls-tree fails for every path when one is outside the repository.
    deleted = [p for p in diff.get("deletedFiles") or [] if inside(p, root)]
    if not created or not deleted:
        return set()
    shown = {f["filePath"]: [ln[1:] for h in f["hunks"] for ln in h["lines"]] for f in diff.get("files") or []}
    gone = [shown[p] for p in deleted if shown.get(p)]
    same = {p for p in created if shown.get(p) in gone}
    listed = git(root, "ls-tree", "-r", "HEAD", "--", *(relative(p, root) for p in deleted)) or ""
    blobs = {ln.split()[2] for ln in listed.splitlines()}
    hashes = (git(root, "hash-object", "--", *(relative(p, root) for p in created)) or "").split() if blobs else []
    return same | {p for p, blob in zip(created, hashes) if blob in blobs}


def script_advice(data, diff):
    """What to tell the agent after a shell call that changed files, or None."""
    changed = [p for p in diff.get("changedFiles") or [] if os.path.isfile(p)]
    if not changed or git_alone((data.get("tool_input") or {}).get("command") or ""):
        return None
    root = git_path(data.get("cwd") or os.getcwd(), "--show-toplevel")
    if not root:
        return None
    changed = [p for p in changed if written_by_hand(p, root)]
    moved = renamed(changed, diff, root)
    changed = [p for p in changed if p not in moved]
    if not changed:
        return None
    # Claude Code lists 200 files at most, and counts them all in `files` and `moreFiles`.
    unlisted = len(diff.get("files") or []) + (diff.get("moreFiles") or 0) - len(diff["changedFiles"])
    found, unchecked = check_all(changed, root)
    lines = [ADVICE % named(changed, root, max(0, unlisted)), found,
             "Not checked, as the linter did not finish: %s." % named(unchecked, root) if unchecked else ""]
    return "\n".join(ln for ln in lines if ln)


def main():
    try:
        # Why bytes: python -I -S ignores PYTHONUTF8, so sys.stdin would decode Claude Code's UTF-8 with the code page.
        data = json.loads(sys.stdin.buffer.read().decode("utf-8"))
        path = (data.get("tool_input") or {}).get("file_path") or ""
        diff = (data.get("tool_response") or {}).get("bashEditDiff") if data.get("tool_name") == "Bash" else None
    except (ValueError, AttributeError):
        return 0
    if isinstance(diff, dict):
        advice = script_advice(data, diff)
        if advice:
            # Why additionalContext: exit 2 reaches the agent as a "hook blocking error", and this is advice (2.1.358).
            print(json.dumps({"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": advice}}))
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
