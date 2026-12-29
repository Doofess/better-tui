# better-tui (this repo)

## What lives where
- The plugin users install, in `plugin/`: its hooks (`hooks/register.tsx` and its helpers), its tests, its types, its manifest (`plugin/.claude-plugin/plugin.json`, the one place its version and minimum Claude Code are set) and its licence. The marketplace at the root, `.claude-plugin/marketplace.json` (`rotemgrinhut`, one entry `./plugin`), so an install copies only `plugin/`.
- The docs: README.md, the short front page for people who install it, CONTRIBUTING.md (the development notes), `docs/manual.md`, GLOSSARY.md, `docs/adr/` and `docs/images/`. Matt's per-repo setup: the Agent skills block below and `docs/agents/`. Use the glossary's terms; an issue from before the move is written `Doofess/claude-setup#<n>`.
- The DevOps manifest the global rules keep: `devops-manifest.toml` at the root, checked against `devops-manifest.schema.json` by `tests/manifest.test.mjs`.
- This repo's own development setup, never shipped: its lead agent `.claude/agents/better-tui.md`, which the `lead` command starts from the main checkout with `.claude/better-tui-settings.json` (high effort, agent worktrees based on the lead's HEAD, the TypeScript language server, the skill trims) and the installed lead plugin; the project plugin `dev` in `.claude/plugin/` (`dev:live-check`, which only the lead and its subagents load); the 4-agent roster in `.claude/agents/` and its guards in `.claude/hooks/` (see Agents). There is no `.mcp.json` and no `.claude/settings.json`: no MCP server starts with a session. `.worktreeinclude` lists `.claude/settings.local.json` (per PC, never committed) for the copy into agent worktrees, so they share the clone's memory folder.
- A plain `claude` here loads user level alone: no gate (`main`'s protection stays the barrier), no project skills, no worktree base; the global rules' Scope says what it does.
- From Doofess/claude-setup's install, shared and never copied: the global rules, Matt Pocock's plugin, the `lead` command and the lead plugin (the merge gate, `lead:pre-merge-review`, the machine-wide lock `~/.claude/claude-setup-plugins/lead/scripts/machine_lock.py`).

## Tools in this repo
- Web: WebSearch, and WebFetch through the `web-fetch` agent.
- No browser and no MCP server: a picture of the plugin is a demo window, the `live-checker`'s, through `dev:live-check`.
- The TypeScript language server: the `typescript-lsp@claude-plugins-official` plugin, on only in the lead's sessions (`enabledPlugins` in its settings file). It needs `typescript-language-server` and `typescript` on PATH (`npm install -g`) and the plugin installed at user scope, off there, which Doofess/claude-setup's `install.ps1 -Project C:\dev\better-tui` does. An agent reaches it only with `LSP` in its tools (mod-dev), and a language server's diagnostics after a subagent's edit go to the lead's session.
- Skills: claude-setup's template turns off the skills no project uses; the lead settings file's `skillOverrides` turns off the ones claude-setup's own lead does and no more (Doofess/better-tui#9). Both levels' overrides apply, key by key, so never repeat a template key in the lead file; no override reaches a plugin skill. Check a change with `claude -p --disallowedTools Agent --permission-mode dontAsk --agent better-tui --settings .claude/better-tui-settings.json --plugin-dir .claude/plugin --plugin-dir "$USERPROFILE/.claude/claude-setup-plugins/lead" "list your skill names"` from the checkout: the arguments `lead` passes. Print mode leaves out the interactive-only skills, so check those in an interactive session.

## Agent skills

### Issue tracker

GitHub Issues on `Doofess/better-tui`, through `gh`; pull requests are not a request surface. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels, each named after its role: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` at the root, and `docs/adr/`. See `docs/agents/domain.md`.

### Ticket routing

One builder, `mod-dev`, builds every file here: one ticket, one spawn. How a spec splits into tickets, how one is titled and which one raises the version: `docs/agents/ticket-routing.md`.

## Tests
- `npm ci` once per checkout or worktree (`node_modules` is gitignored), then `npm test`: the plugin's suite (`claude plugin test plugin`), the Node checks (`tests/*.test.mjs`), the guards' Python tests (`tests/guards`; skipped with a line saying so where no python is on PATH, a failure in CI) and Biome's lint. Where the lead plugin is installed, the run takes the PC's machine-wide lock first, so it never overlaps another whole run or a merge to main from any lead session; with no python on PATH to run the lock, it stops, saying so. The live check's tests run only on Windows with Windows Terminal.
- Beside it: `claude plugin validate --strict plugin` (it type-checks the TypeScript), `claude plugin validate --strict .` (the marketplace) and `claude plugin validate --strict .claude/plugin`. A type error or a manifest warning exits 1; the plugin's one plugin-directory warning, no icon, does not fail it.
- CI (`.github/workflows/ci.yml`) runs `npm test` and the three validates on Ubuntu, Windows and macOS, at the Claude Code version the plugin's manifest names as its minimum.
- Releases: every pull request that changes `plugin/` raises its `version` in `plugin/.claude-plugin/plugin.json` once, the patch part unless the owner calls the release bigger; one that leaves `plugin/` untouched raises none. ADR 0003's 2026-12-23 update holds the rule, `## Flow` the lead's part. The lead plugin's release check, run in the review round, sees only whether the version rose, not by which part.

## Install
- Nothing here installs: users add the marketplace from `Doofess/better-tui` and install `better-tui@rotemgrinhut` (README.md). On the owner's PC the clone is `C:\dev\better-tui`, set up with `npm ci` and claude-setup's `install.ps1 -Project C:\dev\better-tui` for the language server.

## The main checkout
Every session keeps the main checkout on `main` and clean: several lead sessions may start there at once, each driving its own spec, so a change goes through a worktree and a pull request.

## Flow
The lead's section: "you" is the main session, never a subagent.
- Your only git writes in the main checkout are a pull of `main`, adding or removing worktrees and deleting their branches. One that fails on git's index lock (`index.lock`) runs again after 2 seconds, up to 3 times.
- At `implement-spec`'s step 3, give the spec its integration worktree, where its integration branch lives and its merger works: pull `main`, then `git worktree add -b spec-<n> .claude/worktrees/spec-<n> main`. Once the spec's PR merges or closes, remove both with `git worktree remove .claude/worktrees/spec-<n>` and `git branch -D spec-<n>`; a spec dropped before it has a PR loses both at once.
- The version (the rule: ADR 0003's 2026-12-23 update):
  - The shared understanding the owner confirms at the end of grilling names the planned number; ask no separate question.
  - When he calls a release minor or major, or takes a call back, write the ADR's dated `Version:` line in a comment on the spec's issue, or on the ticket's own when it has no spec.
  - The brief of the pull request's last ticket says it is the last and names the step.
  - At the review round, add two findings of your own: a number that is not one step of the right part above the base's, and a raise that is the only change left in `plugin/`, which is removed except on the raise ticket (the ADR's "After the merge").
  - Until the merge, a `release missing:` finding, a wrong number, or a call made or withdrawn goes back to the last ticket's builder, as a review finding does (below), with the step named.
- Work in worktrees under `.claude/worktrees/`, open a PR, run the lead plugin's `lead:pre-merge-review` skill (one round: the built-in `/code-review high` and Matt's `/mattpocock-skills:code-review` together, the fixes recorded unreviewed), then, with the Bash tool, `python -I -S ~/.claude/claude-setup-plugins/lead/scripts/machine_lock.py gh pr merge <PR url> --squash --delete-branch --match-head-commit <full headRefOid>` (the recorded head, so a commit pushed after the record cannot merge with it; the machine-wide lock, so another lead's merge to `main` waits its turn).
- The lead plugin's gate hook refuses that merge until `gate.py record` holds the PR's head, reviewed or as fixes of a reviewed head. It reads every Bash, PowerShell and Monitor command, and finds a merge anywhere in a command's text, quoted or as data, so write such text with the file tool. It needs `python` on PATH; without it the hook lets every command run.
- Leave the worktree directory before merging, or its removal fails.
- After a merge to `main` that raises the plugin's `version`, or when you find one there without a GitHub release, pull `main` and publish every version missing one: each commit that `git log --format='%H %s' -G'"version":' 143bdd2..main -- plugin/.claude-plugin/plugin.json` lists (the raises since 1.2.4) and whose version `gh release list -L 999` lacks. For each, `gh release create better-tui--v<version> --target <its full sha> --title "better-tui <version>" --notes-file <file in your scratchpad> --latest=false`. The file holds the first sentence and the whole Install and Update sections of the README at that commit, then `[Manual](https://github.com/Doofess/better-tui/blob/main/docs/manual.md)`: approved text, so it waits on nobody. Then, until `gh release list` shows the highest version as Latest, run `gh release edit better-tui--v<highest> --latest` (another lead may publish at the same time). A release's title and text change only by notes on what changed, added at publishing or later once the owner has approved them, and its tag never moves: if a merge changes `plugin/` at a version already on `main`, a new ticket for a fresh `mod-dev` raises the version again.
- Each fix to work already reported done (a review finding, a failed live check, a version finding, what the merge needs) goes to the builder that has the ticket whose change it touches, resumed with SendMessage, in its own worktree. It goes to a replacement, a fresh `mod-dev` that has the ticket from then on, when that builder:
  - cannot be resumed, or stops at its ticket loop's resume check; or
  - was compacted before this hand-over, and any of the ticket's fixes changes how something works, be it one line; a round of wording alone (comments, names) goes back to it. It was compacted when its transcript, `~/.claude/projects/C--dev-better-tui/<session>/subagents/agent-<id>.jsonl`, holds `"subtype":"compact_boundary"`, or is missing.
- A replacement gets all the ticket's fixes, and its brief points at those alone. The brief names the old builder's branch, when the branch holds commits past the integration tip, and a patch of the old worktree's uncommitted changes, untracked files included, when it has any. Where the old builder had the pull request's last ticket, it says the version stays, unless a finding is the version. The brief never points at the old worktree: Claude Code's isolation refuses a subagent's git calls outside its own. Before the replacement starts, check `git -C <old worktree> rev-parse -q --verify MERGE_HEAD`: if it prints a commit, the worktree is mid-merge and its diff would carry conflict markers and the incoming merge, so ask the user instead. Otherwise save the patch at a full path in your scratchpad, as git resolves a relative `--output` against the old worktree: `git -C <old worktree> add -N .`, then `git -C <old worktree> diff --binary HEAD --output=<full path>`. Keep each builder worktree of the PR, a replacement's too, until the PR merges or closes unmerged, or its ticket is dropped; then remove it with `git worktree remove --force` (only when its `git status --porcelain` lists only untracked files, or, for a replaced builder's, once its replacement has reported the patch applied and committed, as its changes live on in the replacement's commits) and its branch with `git branch -D` (the squash leaves it unmerged).
- A merger brief or resume that asks for a push onto a branch with an open pull request carries its own phrase, which counts for that push alone (the merger's Push step): before the review round, "no review round yet"; during it, the merger merges each fix unpushed until `pre-merge-review` has recorded the reviewed head and you resume it with "the reviewed head `<sha>` is recorded; push".
- A builder stopped inside its ticket or a round of fixes is resumed, compacted or not; one that cannot be is replaced as above, but its brief gives the rest of the work, not findings alone. Before you resume any stopped builder, whatever stopped it (a question, a report, a refusal; under `implement-spec` too), run `git worktree list`: the engine removes a worktree holding no commit, untracked file or edit, and a resume would then run in your own checkout. With no worktree left, post your answer on the issue as a dated comment, delete any branch the stopped builder left with `git branch -D` only when `git log --oneline <integration branch>..<branch>` prints nothing (else stop and ask the user), and send a fresh `mod-dev` whose brief points at that comment.
- What the builder reports as "needs a live check" (how the plugin looks: its status bar and session cards): send `live-checker` to the builder's worktree before the merger takes the branch. What the PR closes meanwhile: `docs/agents/issue-tracker.md`, "How work closes". A check that fails goes back as a review finding does (above); one that fails after the release reaches the marketplace goes to a fresh `mod-dev` on the same ticket, on a new integration branch cut from main, `spec-<n>-fix` in an integration worktree of its own; then the check runs again.

## Engine facts
- Binary: `$USERPROFILE/.local/share/claude/versions/<version>`, search it with `rg -a -b` (`-b` prints each match's byte offset).
- Mod API types: `$LOCALAPPDATA/Temp/claude/bundled-skills/<version>/*/plugin-authoring/types/claude-code.d.ts`.
- `dev:live-check`'s `engine.mjs` prints both for the running version, and its "Engine surfaces a mod cannot change" lists what the d.ts cannot show.

## Agents
The lead's section: "you" is the main session, never a subagent.

The roster: 4 agents in `.claude/agents/`, written for the mod's recurring jobs. Brief one with the ticket, the integration branch and pointers; its file already holds its commands, seams and pitfalls. `tests/roster.test.mjs` pins what follows.

| Agent | Model, effort | The lead uses it |
|---|---|---|
| `mod-dev` | Opus, high | for every ticket: it builds every file in the repository (the plugin, its marketplace, docs, tests, CI, the agent files, guards and live check) |
| `engine-scout` | Sonnet, medium | before a design leans on something Claude Code does, after an engine update, or when a mod surface or agent lever misbehaves |
| `live-checker` | Sonnet, medium | when the builder reports "needs a live check" (when and where: `## Flow`; its brief names your session's name, as its project folders are yours, in `C:\dev\livecheck-scratch\<lead name>`, one check needing them at a time, as `empty-scratch.mjs` empties all of it), and for docs pictures |
| `merger` | Sonnet, medium | each time the builder reports done and the live checks its worktree shows have passed (`## Flow`): it merges the branch into the integration branch, runs `npm test` and the validates, and pushes only when told |

- **The builder**, `mod-dev`, runs in a worktree of its own, fresh per ticket: one ticket, one spawn, but for the replacements `## Flow` names. `worktree.baseRef: "head"` in the lead settings file starts that worktree at your HEAD, and the builder still checks its base first. It preloads Matt's `tdd` and `plugin-authoring`, and tests at its standing seams (`npm test`) or at seams the brief or ticket names; a seam outside them comes back to you to agree with the user. It commits, merges the integration tip and reports; it never pushes.
- **The scout**, `engine-scout`, changes nothing. Its one file tool, Write, reaches only `C:\dev\agent-wiki\shared\notes\claude-code\`, and its git and gh calls are read-only, but for git writes in a probe's scratch repo under the temp folder (see `git_guard.py scout` in Guards). Its shell writes only scratch files in its own scratchpad subfolder and a probe's dev-mods copy, never the repo or the wiki: its instructions say so, and no guard enforces it. You file the durable parts in the wiki and commit.
- **The merger** works in the spec's integration worktree, which its brief names, so run one merger per spec at a time and keep that worktree clean while it runs.
- **The merger and the live checker** load neither CLAUDE.md file nor the auto-memory index (`omitClaudeMd`): their file and preloads carry their job, so a rule they need beyond those goes in the brief.
- An agent's own hooks load only when the repo folder is trusted on that PC.
- **The lead agent**, `better-tui`, sits outside the roster: the main session `lead` starts, never a subagent, and the one agent file with the Agent tool. It carries no guard, as you push and write to GitHub, behind the gate.
- No roster agent can spawn agents, and none has memory of its own: the wiki is the memory. A shell can still start a `claude` session, which carries none of the agent's guards, so each one the roster documents runs in `dontAsk` with the Agent tool dropped (engine-scout's probes, a `capture.ps1` demo with a prompt, the skill-name check); engine-scout's live-probe step says what `dontAsk` refuses.

### Guards
Each is a script in `.claude/hooks/` wired in the agent's own file, with its reason beside it there and here. They read command text, as the gate does, and they fail closed: a guard turns its own error into a refusal, and `onFailure: block` on each refuses the call when the guard cannot run at all (no python, a syntax error), which would otherwise let it through. The pre-merge gate stays fail-open, so a PC without it installed is not blocked. `tests/guards/` covers them, under `npm test`. They are copies of Doofess/claude-setup's, independent since Doofess/claude-setup#486. Before you change one, read its reason.

What a guard promises: it catches honest mistakes and plausible wrong commands, including the obvious workaround after a refusal (`gh api` instead of `gh pr`). It is not a security boundary. A command written to slip past it is out of scope, and a review should judge the guards against this promise; running git or gh through a locator subshell or a property of one (`$(which git) push`, `& (Get-Command git).Source push`) is such a crafted spelling. The hard barrier is on GitHub: `main` is protected (pull requests only, no force-push, no deletion, admins included), so nothing unreviewed lands on it whatever an agent types.

| Script | On | It does | Why |
|---|---|---|---|
| `check_edit.py` | mod-dev and the merger, after each Edit or Write | hands back Biome errors in the plugin's `.ts` and `.tsx` and the live check's `.mjs`, ruff findings in a `.py`, a `.ps1` that Windows PowerShell 5.1 cannot parse; silent when the tool is missing | the agent hears of a finding on the edit that caused it, a merger's conflict resolution included, not at review |
| `git_guard.py builder` | mod-dev's shell | refuses every push (`send-pack`, `http-push`, `subtree push` and `lfs push` included), every gh call but a read, and every `gh api graphql` | the builder's branch reaches the remote only through the merger, so nothing unreviewed is published |
| `git_guard.py merger` | the merger's shell | allows only `git push [-u] origin <plain branch>`; refuses a move to main, any ref write to main, a history change wherever git acts on main, every `git worktree` call but `list`, a branch delete, every `update-ref` of a branch, every gh call but a read (the PR-merge command included) and every `gh api graphql` | main changes only through a reviewed pull request, and a forced push can destroy another agent's commits; a review fix resumes the builder in its worktree on its branch, which the lead removes (`## Flow`) |
| `notes_guard.py` | engine-scout's Write | refuses a path outside its notes folder | a scout is read-only; Write exists only for its notes |
| `git_guard.py scout` | the shells of engine-scout and the live checker | allows only known git and gh reads, plus a `git fetch` that writes no local ref; the one exception is a probe's scratch repo under the temp folder, where git writes pass but a push, a clone, a `-c` option, a `--global` config write or a config write that points git elsewhere. A git or gh word anywhere, in any case, counts as a call, a search's pattern too, so search for it as `g[i]t` / `g[h]` | they change nothing; only the lead commits, in the wiki and in the repo |

No guard refuses a process stop; it is an instruction in every roster agent's file instead. An agent stops only processes it started itself, by their PID, and a live-check demo only through `stop-demo.ps1` with its literal token. It never stops `claude.exe`, `WindowsTerminal.exe`, OpenConsole or conhost, and never uses a port killer (`kill-port`, `fkill`): Windows Terminal hosts every window and the user's own session is a `claude.exe`.

The edit check needs ruff on PATH and Biome in a checkout's `node_modules` (the worktree's, yours or the main one's); where one is missing, that check is silent.
