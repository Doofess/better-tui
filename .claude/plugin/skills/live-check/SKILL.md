---
name: live-check
description: Use for a "live check" of better-tui, to "screenshot the status bar" or the session cards in a real Claude Code window and measure their contrast, or to answer "what does the engine do" by searching the installed claude binary and claude-code.d.ts.
---

# live-check

Every path here is from the repository root. Three scripts run with `pwsh -NoProfile -File`, `capture.ps1`, `stop-demo.ps1` and `put-back.ps1` (after a killed capture); four with `node`, `contrast.mjs` to measure a capture, `compare.mjs` to compare two, `empty-scratch.mjs` for a demo's project folder and `engine.mjs` for the engine. The rest they run or load themselves: `turn-end.mjs`, `hold.mjs`, `shell-gate.mjs`, `profile-id.mjs` and `lock-hold.mjs` (as the demo's hooks or under the lock), `theme-pair.mjs` (whether the theme the demo's settings give goes with a `-Background`), `type-prompt.ps1` (keys into the demo's console), `wt-settings.ps1` (Terminal's settings file), `capture-mark.ps1` (the saved themes and what a killed capture left), `hidden-desktop.ps1`, `portable-terminal.ps1` and `hidden-clean.ps1` (a hidden window) and `png.mjs` (reading a picture).

Its machine-wide lock is the installed lead plugin's, `~/.claude/claude-setup-plugins/lead/scripts/machine_lock.py`, which Doofess/claude-setup's installer puts on a PC and which, Python as it stays, needs `python` on PATH (nothing else here does): a capture that edits Terminal's settings (`-Font`, `-FontSize`, a `-Background` tab) is refused without them.

## capture.ps1: screenshot a demo session

`.claude/plugin/skills/live-check/capture.ps1 -Out <png, its folder made when missing> [-Columns 120] [-Rows 30] [-Checkout <path>] [-Prompt <words>] [-Agent <name>] [-Then <prompt>] [-Keys <names>] [-TurnWait 180] [-Flags <claude flags>] [-Lead <lead name> -Project <name>] [-Tools [-Shell] [-ForegroundAgents]] [-NoStatusLine] [-Background <hex>] [-Theme <name> | -NoColor] [-Links on|off] [-Profile <name> | [-Font <face>] [-FontSize <pt>]] [-Mode <permission mode>] [-PluginDir <probe mod>] [-Frames <n> [-Interval <ms>] [-BurstAfter <s>]] [-Wait 20] [-Keep] [-Window shown|hidden] [-ReducedMotion]`

- **What the demo loads.** `-Checkout <path>` is a checkout or worktree of this repository; the demo's settings `env.CLAUDE_CODE_PLUGIN_DIRS` loads its `plugin/`, which replaces an installed `better-tui` in that demo alone (a copy loaded by folder wins over an installed plugin of its name, 2.1.347); every other session keeps the installed one. Without it, the checkout holding the script. One whose `plugin\.claude-plugin\plugin.json` is missing is refused (exit 1) before a window starts. The demo starts in that checkout, or in the project folder below.
- Every demo runs with `--no-chrome`: in any mode but bypass, startup otherwise stops on the Claude in Chrome dialog, whose answer is written to the global `~/.claude.json` and so reaches the user's own sessions.
- Every demo's settings file sets `remoteControlAtStartup: false`, over the user's, so a demo never registers as a Remote Control peer.
- `-Agent <name>` starts the demo as `claude --agent <name>`: that agent is the session's main agent, and its `initialPrompt`, if it has one, runs as the first turn.
- `-Then <prompt>` is a second prompt, typed into the demo once the first turn (the `-Prompt`'s or the agent's `initialPrompt`) has ended; the capture follows the second turn's end, or with `-BurstAfter` a set time after the typing ("A burst"). A built-in command such as `/context` runs no turn: its end, first or second, is its output or error reaching the transcript. It needs one first turn, so a demo without one, or with `-Prompt` beside an `-Agent` whose file has an `initialPrompt`, refuses it (exit 1). Each wait gives up after `-TurnWait` seconds and still captures, exit 1. Pass `-Agent` with no `-Then` only when the first turn is the picture: the capture is taken after `-Wait`, ended or not.
- A `-Prompt` or `-Then` is one line of plain text. One that holds a control character, starts with `!`, `&`, `#` or `-`, or is a slash command other than `/context`, a `-Then` that ends in `\`, and a `-Prompt` that is one `claude` subcommand's name (`update`) are refused (exit 1) before a window starts: no permission mode gates a command. Prompt a skill in words, not by its slash command.
- Git Bash rewrites an argument that starts with `/` into a Windows path (`/context` arrives as `C:/Program Files/Git/context`): run a `-Then /<command>` capture from PowerShell, or prefix `MSYS_NO_PATHCONV=1`.
- `-Keys <names>` presses named keys in the demo once its last turn has ended (under `-Tools`, that turn's agent's hold ends it too, as "Holding an agent's row" says), waits 2 s for the screen to redraw, then captures. It takes `ctrl+o` (the full view), `escape` (closes the full view or a dialog) and `enter` (confirms a dialog), comma- or space-separated, in any case, pressed in order 0.3 s apart. Any other name (a letter, `shift+tab`) is refused (exit 1) before a window starts. It needs one first turn, as `-Then` does, and takes no `-BurstAfter`. A turn that never ends leaves the keys unpressed and still captures, exit 1.
- `-Flags <claude flags>` passes listed `claude` flags to the demo, each by its name with or without its `--`: `--verbose` alone. Under `pwsh -File`, write `-Flags verbose`. Every other flag is refused (exit 1) before a window starts, with its reason.
- How: hooks in the demo's settings file (`turn-end.mjs`) note the transcript's path at the session's start and each turn's end, and `type-prompt.ps1` writes the keys into the demo `claude.exe`'s own console, so no window takes focus.
- `-Mode` defaults to `bypassPermissions`. A demo that runs a turn (`-Prompt`, `-Agent`, `-Then`) runs only in `dontAsk`, as the turn runs in a session with none of your guards; any other `-Mode` is refused (exit 1) before a window starts. Such a demo also gets an appended system prompt saying it is a screenshot demo: it answers in one line and calls no tool or skill, unless `-Tools` gives it tools.
- So such a demo's row draws the `dontAsk` label (18 cells against bypass's 27; widths under "Engine surfaces"). Check the hint line's placement, or anything else bypass draws, with a demo that runs no turn; to draw another mode's label, pass that one `-Mode`.
- The mod draws the status bar, so a demo sets no status line command of its own; one the user's settings set still prints, and the mod steps aside for it. `-NoStatusLine` sets an empty one for this one session (`{"type":"command","command":""}`, 2.1.346), so the mod's own bar draws whatever the PC has.
- `-Background <hex>` (`#rrggbb` or `rrggbb`) sets `TERMINAL_BACKGROUND` in the demo's settings `env`, which the mod reads first, and opens the window in the bundled Windows Terminal scheme whose background is nearest (in a temporary profile holding it, as "A plain-font demo" says; beside `-Profile` or `-Keep`, `wt --colorScheme`), printing which: `#0C0C0C` gets Campbell (`#0C0C0C`); `#f6f5f3` gets One Half Light (`#FAFAFA`). A background nearest `#D0D0D0` (the greys from `#7f7f7f` to `#e2e2e2`) draws on a scheme the capture adds for the run ("A #d0d0d0 demo"). A picture whose most common colour is not a bundled scheme's background prints a `warning:` line, naming any profile setting that draws over it (`opacity`, `useAcrylic`, `background`, `backgroundImage`): measure it against the colour the window shows. For a colour change, capture on both, each with the theme of its kind, as the demo otherwise draws the one its settings give, the user's or its folder's: `-NoStatusLine -Background '#0C0C0C' -Theme custom:better-tui-dark` and `-NoStatusLine -Background '#f6f5f3' -Theme custom:better-tui-light`. With no `-Theme` and no `-NoColor`, such a theme of the other kind than the background prints a `warning:` line naming the `-Theme` to add: take the picture again with it.
- `-Theme <name>` sets `theme` in the demo's settings file, which wins over the user's for that session alone (2.1.348): a built-in name (`dark`, `light`), `custom:<slug>`, a generated theme among them (`-Theme custom:better-tui-light -Background f6f5f3`), or a plugin's `custom:<plugin>:<slug>`, where `<plugin>` is the plugin's manifest `name`, or for a loaded folder with no manifest that folder's name (2.1.353). Anything else is refused (exit 1) before a window starts. A custom theme draws only while its file, `themes/<slug>.json` in the config folder (`CLAUDE_CONFIG_DIR`, else `~/.claude`), exists; without it the demo draws dark and says nothing, so when a picture shows plain dark, check that file before you report the theme.
- A plugin's theme passes only where a folder the demo loads ships it (the checkout's `plugin/`, a `-PluginDir`): from `themes/`, or, where the manifest lists themes (`experimental.themes`, else `themes`), from a listed file of that name or a listed folder holding one. Otherwise it is refused (exit 1) before a window starts, naming why.
- `-NoColor` shows the demo under `NO_COLOR`: it sets `NO_COLOR=1` in the demo's environment and its settings `env`. It takes `-Background` but not `-Theme` (refused, exit 1, before a window starts). Judge a `-NoColor` capture by eye: the check is that the mod draws no colour, so `contrast.mjs` does not measure it.
- `-Links on|off` is for a check of what the demo draws where links work and where they don't: it sets `FORCE_HYPERLINK` to `1` or `0` in the demo's settings `env`, which wins over the process's (2.1.358). Without it, Claude Code decides by the terminal. Any other value is refused (exit 1) before a window starts.
- **The generated themes put back.** The demo's better-tui writes the generated themes (`themes/better-tui-*.json` in the config folder, the user's own) for the demo's background, so the user's sessions on a generated theme may redraw in the demo's colours while a capture runs. `capture.ps1` saves each such file to disk, or that it was absent, before the demo and puts each back once the demo is stopped, printing "put back" or "took out" for each it changed, and "left" for one the user's own session changed meanwhile, which stays. Of captures that overlap, the last to end does it, and the others say "under way". What is written from a demo's launch until 15 s after its sign that it started (its SessionStart hook) counts as the demo's, so a change the user's own session makes inside that short start is lost, for a lone capture too; any later one stays. Where a demo gives no sign, every change since its launch counts as the demo's, and the put-back adds "No sign came that the demo's start was over": report that line. One it could not put back fails the capture (exit 1, "could not put back"): report that first, as the user's theme file is left changed. A `-Keep` demo runs on in the themes as they were put back, once its start is over; one that gave no sign within 60 s of its launch "may still write" them: report that too. A killed capture's are put back later ("After a killed capture").
- `-Profile <name>` opens the demo's tab in that Windows Terminal profile (`wt --profile`), so it draws in that profile's font and Terminal sets `WT_PROFILE_ID` to its guid, which the mod reads. Without it the tab takes `profiles.defaults`. The name, or guid, must be a profile's, with a `guid` of its own, in the settings file of the Terminal `wt` starts (Stable, Preview, or the unpackaged build beside it); one that is not there, or a file that cannot be told or read, is refused (exit 1) before a window starts.
- `-Font <face>` opens the demo in a temporary profile of that font face ("A plain-font demo"); `-FontSize <pt>` (6 to 36) at that size ("A tall demo"). Neither takes `-Profile` or `-Keep`.
- The capture says how many rows the window holds and fails (exit 1, `capture short: ...`, the PNG kept) when they are fewer than `-Rows` asked.
- With `-Profile`, `-Font`, `-FontSize` or `-Background` (but beside `-Keep`), the tab reports the profile it opened in (`profile-id.mjs`, a SessionStart hook). A tab in another profile gets one more try 10 s later; missed again, or never reported, the capture fails (exit 1, "capture failed", no PNG): report that Terminal did not open the profile, never a picture of the mod.
- `-Wait` (5 to 60, default 20) is the seconds from the window's opening to the capture. The demo stops only once it has run 15 s from then, printing `holding the demo <n> s more`: a launch killed within 10 s of its first frame is a strike, and two strikes turn fullscreen off machine-wide (`fullscreenAutoDisabled` in `~/.claude.json`).
- **The theme hint** (better-tui's line above the bar when the theme's kind differs from the terminal's background) shows for a session's first 15 s. Capture it with `-Wait 5 -NoStatusLine` and a theme of the other kind, `-Theme dark -Background f6f5f3` or `-Theme light -Background 0C0C0C`, and no `-Then` or `-Keys`, which capture later.
- The demo `claude.exe` runs with `NO_COLOR`, `FORCE_HYPERLINK`, `CLAUDECODE`, `CLAUDE_PID` and every `CLAUDE_CODE_*` variable stripped from its environment (but `NO_COLOR` under `-NoColor`).
- `-Lead <lead name> -Project <name>` starts the demo in `C:\dev\livecheck-scratch\<lead name>\<name>` ("A project folder"). One without the other, a lead name with anything but lowercase letters, digits and `-`, a project name with anything but letters, digits, `-` and `_`, or a missing subfolder is refused (exit 1) before a window starts.
- `-PluginDir` adds `--plugin-dir`: a probe mod beside the checkout's (say, a `session.start` hook that tries an API after a delay).
- It opens the demo in a new Windows Terminal window, finds it with EnumWindows and captures it with `PrintWindow`, never a screen grab and never `SetForegroundWindow`, then stops the demo through `stop-demo.ps1`. Most captures open it on a hidden desktop ("Which window opens hidden" lists them); any other opens it on the user's desktop (`wt -w new`), where it takes their foreground, so ask before one. Exit 0 when every PNG was saved and what the options wait for happened (the second turn's end, a frame while it ran, the keys pressed, the rows asked); it cleans up whatever failed.
- `-Keep` leaves the demo running for further probing and prints its stop command by the script's absolute path. Run that command as printed, whatever the exit code: a `-Keep` capture that exits 1 leaves its demo running too.
- **Its timeout.** A capture whose process is killed takes no picture, leaves the user's themes in the demo's colours until they are put back ("After a killed capture") and, unless its window was hidden, leaves its entries in Terminal's settings, so give its tool call a timeout past its longest run: 2 × (W + S) + 40 s, where W is `-Wait`, at least 15, and S is `-Wait` held to 15 to 60 s, plus 2 × `-TurnWait` with `-Then` (1 × with `-Keys` and no `-Then`), plus a burst's time, plus 120 s for the removal's lock wait, plus 120 s for a hidden window's download, the first after a Terminal update, plus 60 s with `-Keep`, plus 80 s for each killed capture it clears first. At the defaults, at least 450000 ms; with `-Then`, run it in the background.

### After a killed capture

A capture that was killed (its tool call timed out, Claude Code stopped it, a window of yours closed) may leave the user's generated themes in the demo's colours and its demo's window open. When one of yours was, and you start no other right away, run `pwsh -NoProfile -File .claude/plugin/skills/live-check/put-back.ps1`, and report its lines.

- It closes the demo by its own token, never a `-Keep` one, whose start it waits out instead (at most 75 s), and puts the themes back. Each start of `capture.ps1` does the same first, one refused for its options too, and so does `hidden-clean.ps1`, unasked, once a hidden capture is killed: nobody sees its lines, so the next start or `put-back.ps1` prints them.
- "the demo ... could not be closed" (exit 1 from `put-back.ps1`, also where `hidden-clean.ps1` was the one that could not; a capture goes on): report it with the stop command it names.
- "left nothing of a demo": the capture was killed before its demo's launch or after its stop, or its temp files are gone. Report it: in the last case a demo window may still be open.
- While another capture is under way it puts no theme back (exit 0, "under way"): the last to end does.
- "No sign came that the demo's start was over": the saved themes are back, and a change the user's own session made since the demo's launch, if any, is gone. Report that line.
- "could not put back" (exit 1) names the file and why, and every capture is refused until it is done: report it first. The saved copies and `mark.json`, which names the files they belong to, lie in `%LOCALAPPDATA%\better-tui-live-check\themes` (`LIVECHECK_MARK`, where set). Where they cannot be read, the lead puts the theme files right with the user, then deletes that folder.

## Which window opens hidden: -Window

A shown window takes the user's foreground, and they work and play on this PC. A hidden one cannot: it opens on a Windows desktop of its own, in a portable copy of the installed Windows Terminal, and is captured there. The owner's condition: a kind of capture moves to it only once its pictures are proven the same.

Kinds that open hidden: `still`, `-Font`, `-Background`, `-Theme`, `-NoColor`, `-Links`, `-Prompt`, `-PluginDir`, `-Agent`, `-Project`, `-Tools`, `-Then`.

- **Ask first for every other kind**, and for `-Keep`: their windows open on the user's desktop.
- **A capture's kinds** are the options it is given, each by its name, and `still` where it runs no turn. Of no kind: `-Out`, `-Columns`, `-Rows`, `-Wait`, `-TurnWait`, `-Checkout`, `-NoStatusLine`, `-Interval`, `-Lead`, `-ReducedMotion`. It opens hidden only when all its kinds are listed; `-Keep` never does, as a kept demo is there to be looked at.
- **By name**: `-Window shown` opens on the user's desktop, whatever the list says; `-Window hidden` opens hidden, or stops with the reason (exit 1) and opens nothing. It takes no `-Keep`. On a kind not listed, `-Window hidden` is only for making its pair, and the capture prints so: nothing has shown that its picture is true, so it is no evidence for a live check.
- **Where the hidden way cannot be taken** before the demo has started (no portable build of the installed version, no download, a file that differs, no desktop), a listed kind opens on the user's desktop and prints why. So a listed kind captured without asking takes `-Window hidden`.
- **The portable Terminal** is the official build of exactly the installed version, stable alone, from microsoft/terminal's releases, kept in `%LOCALAPPDATA%\better-tui-live-check\terminal`. Each capture compares its files with the installed package's. Three cannot be compared: `resources.pri` (its own index), and WinUI's `Microsoft.UI.Xaml.dll` and an image of it, which the package takes from a package of its own; that library must carry Microsoft's signature, and its version may differ (1.25.3551.0: 2.8.2305 against 2.8.2511). It draws the tab row, not the terminal.
- **What it cannot show**: a window in the user's focus. Its caption buttons are always dim.
- **Afterwards** its demo, Terminal, copy and settings entries are gone, also after a window that never came. `hidden-clean.ps1` waits beside each hidden capture and clears the same for one that is killed, the user's themes among it, within a minute; its settings entries up to two minutes later, while another command holds the machine-wide lock.

### Putting a kind on the list

1. Capture the same demo twice, minutes apart, with the same options and `-ReducedMotion` (it stops the engine's snow, which falls at random, and other motion), once with `-Window shown`, which the user must allow first, and once with `-Window hidden`.
2. `node .claude/plugin/skills/live-check/compare.mjs <shown.png> <hidden.png>`, as below. Exit 0 is the proof.
3. Add the kind to `$hiddenKinds` in `capture.ps1` and to the line "Kinds that open hidden" here and in `.claude/agents/live-checker.md`; a test holds the three together. The pull request names the pair.

## Keys and flags: -Keys, -Flags

- **The full view:** the check's own options, then `-Rows 45 -Prompt <the turn to picture> -Keys ctrl+o` (say `-Tools -Shell -Lead <lead name> -Project lc-shell -Rows 45 -Prompt "run node --version with the Bash tool" -Keys ctrl+o`). The picture shows `Showing detailed transcript · ctrl+o to toggle` at its foot; without that line, ctrl+o did not reach the demo.
- **The `--verbose` transcript:** the same capture with `-Flags verbose` in place of `-Keys ctrl+o`.
- `ctrl+o` and `-Keys 'ctrl+o escape'` are probed (2.1.353); `enter` is not: check that the picture shows what the key does, and say so in the report.

## A burst: -Frames

One frame catches an animation only by luck, so a check of an animated colour or element (the logo's or spinner's shimmer) captures a burst.

- `-Frames <n>` (2 to 30) takes `n` frames `-Interval` ms apart (50 to 2000, default 200), saved beside `-Out` as `<name>-01.png`, `<name>-02.png` and on, each with its own `saved` line and its time from the first. Out of bounds, or an `-Interval` without a burst, is refused (exit 1) before a window starts.
- `-BurstAfter <s>` (0 to 60) starts the burst `s` seconds after `-Then` is typed, while its turn runs. The capture names the frames that show the turn running and fails (exit 1) when none does. It needs `-Frames` 2 or more and a `-Then` that runs a turn.
- An animation runs only while a turn runs: `-Tools -Lead <lead name> -Project <name> -Prompt "say hi in plain words, no emoji" -Then "write a 1500-word story" -Frames 20 -Interval 150 -BurstAfter 10`. Its tool call needs at least 510000 ms plus the burst's time, so run it in the background.
- Measure each frame with `contrast.mjs` as one capture, and report which frames show the animated colour.

## A demo with tools: -Tools

`-Tools` needs a project folder (`-Lead` and `-Project`) and a turn; without either it is refused (exit 1) before a window starts.

- **What it may use.** The turn runs in `dontAsk` with `Agent`, `SendMessage`, `TaskStop`, and `Read` and `Edit` of its project folder alone; deny rules take out `Bash`, `PowerShell`, `Monitor`, `WebFetch` and `WebSearch`: no shell, so no git call, and no web.
- **Its agents.** A subagent inherits these rules, except where its own agent file names a `permissionMode`: start only built-in agent types or agent files with no `permissionMode`.
- **Holding an agent's row.** A Read of a file named `livecheck-hold.txt` holds the agent that makes it (`hold.mjs`, the demo's Read hook) until the demo is stopped, at most 300 s, so its row is on screen at the capture. The engine ends a turn only once its agents finish, so with `-Then` the capture follows the hold instead of the second turn's end, and with `-Keys` and no `-Then` the keys follow the first turn's hold, unless that turn's prompt names a wait file: a Read of `livecheck-wait-<s>.txt` waits `s` seconds (at most 300), holds no row, and that turn is captured at its end. Hold only the agent the picture is about, in the last turn.
- **An agent row after a resume:** `-Tools -Lead <lead name> -Project lc-agents -Rows 60 -Prompt "start a background agent that answers pong" -Then "resume that agent with SendMessage: read livecheck-hold.txt in this folder, then answer pong again"`.
- **A subagent ended by TaskStop:** `-Tools -Lead <lead name> -Project lc-agents -Prompt "say hi in plain words" -Then "start a background agent of type general-purpose that reads livecheck-hold.txt in this folder, then read livecheck-wait-60.txt in this folder, then stop that agent with TaskStop" -TurnWait 400`, in the background. Its Read shows as `Read 1 file · 1 failed`, as nothing creates the wait file; both are expected.

## Foreground agents: -ForegroundAgents

A demo's Agent calls run in the background (fork mode). `-ForegroundAgents`, beside `-Tools`, sets `CLAUDE_CODE_FORK_SUBAGENT` to `"0"` in the demo's settings `env`, for a finished foreground agent row (`Ran Subagent → <agent> · ... done`). Without `-Tools` it is refused (exit 1) before a window starts.

- **A finished foreground row:** `-Tools -ForegroundAgents -Lead <lead name> -Project <name> -Rows 40 -Prompt "say hi in plain words" -Then "use the Agent tool to start the researcher agent and ask it to answer pong, then say what it answered"`, with an agent file `researcher` (no `permissionMode`) in the project's `.claude/agents/`.
- **A held foreground row:** the same, the `-Then` telling the agent to read `livecheck-hold.txt` in this folder first.

## A demo with a shell: -Shell

`-Shell` adds a narrow shell and one fetch to a `-Tools` demo, for a check of how better-tui draws a shell, Glob or WebFetch row. Without `-Tools` it is refused (exit 1) before a window starts.

- **What it may run**, in the Bash tool and the PowerShell tool alike, each written exactly as here:

  | Shape | Command | It gives |
  |---|---|---|
  | A short result | `node --version` | `v26.x.y`, one line |
  | A result over three lines, folded | `node -p process.versions` | Node's component versions, 32 lines on Node 26 |
  | stderr with exit 0 | `node --loader=node:fs -e 0` | `ExperimentalWarning: --experimental-loader may be removed in the future; ...` on stderr |
  | A non-zero exit | `node -e raise` | a stack ending in `ReferenceError: raise is not defined`, exit 1 |

- **Everything else is refused**: an exact allow rule for each command under `dontAsk`, and `shell-gate.mjs`, the demo's PreToolUse hook on Bash, PowerShell and WebFetch, which passes only the listed strings and fails closed. A refused command reads `PreToolUse:Bash hook error: [...]: refused by the live-check demo's shell gate: ...`.
- **Its one fetch**: WebFetch of `https://example.com/`, written exactly.
- **A shell row**: `-Tools -Shell -Lead <lead name> -Project lc-shell -Prompt "run node -p process.versions with the Bash tool"`, one capture per shape and shell. **A Glob row**: write a file or two into the project folder, then `-Prompt "list the files in this folder with Glob"`. **A WebFetch row**: `-Prompt "fetch https://example.com/ with WebFetch and say its title"`.

## A plain-font demo: -Font

better-tui draws Symbol icons in place of the Nerd Font icons in a font that is no Nerd Font, so that check captures with `-Font Consolas` beside its other options (`-NoStatusLine`, `-Background`, `-Checkout`).

- `capture.ps1` adds one profile to the settings file of the Terminal `wt` starts: a fresh guid, `livecheck-<token>` as its name, that `font.face`, the `-Background` scheme, the window's title as `tabTitle`, and `suppressApplicationTitle`. A `-Background` capture without `-Font` gets the same profile, holding no font. Once the demo is stopped, however the capture ended, it takes that entry out by its guid, as text, so the file's comments and anyone's edits meanwhile stay. It prints the file, the add and the removal.
- The scheme and title are in the profile because each write to Terminal's settings reloads every open tab from its profile, dropping the `--colorScheme` and `--suppressApplicationTitle` its `wt` gave it (Terminal 1.25.3131.0): a tab that lost its title's suppression is not found. A plain tab, a `-Profile` tab and a `-Keep` one keep wt's flags alone, so while other captures or an install run, give the capture a `-Background`.
- Each edit, the add and the removal, runs under the machine-wide lock, which merges, installs and every other capture take too. While another command holds it, the capture waits its turn. The removal waits at most 120 s (`LIVECHECK_LOCK_WAIT` seconds, where set); past that the entries stay in (exit 1, "stays in"), and the next capture that edits Terminal's settings takes them out.
- Captures started together run together, each in a profile and scheme of its own. What a capture that was cut off leaves in the file depends on its window: a hidden one's entries are taken out by `hidden-clean.ps1`, else by the next capture that edits the settings; a shown one's stay, and that next capture is refused (exit 1) before a window starts, naming the `livecheck-<32 hex>` entry.
- Report the add and removal lines. Report first a refused leftover, a removal that failed ("stays in"), an entry someone else took out ("is not in ... any more"), or a shown capture's add line with nothing after it (it was cut off), and leave that entry in the user's file for your lead.

## A tall demo: -FontSize

Windows caps a window's height (`SM_CYMAXTRACK`, 1460 px on the dev PC's 3440x1440 screen at 96 dpi: 69 rows at the default 12 pt). A taller layout captures with `-FontSize <pt>` and a large `-Rows`.

- The tab opens in `-Font`'s temporary profile at that size, with the defaults' face and `cellHeight` (`1.25` where the defaults have none). The capture prints `the window holds <n> rows, -Rows asked <r>` and fails (`capture short`) with fewer: ask a smaller size (on the dev PC, 93 rows at 9 pt, 82 at 10 pt).
- The window keeps its width, so a smaller font gives more columns: at 9 pt a column is 7 px against the default's 10, so `-Columns 84` gives the tab 120. Report the width the picture shows.
- A tall capture is for layout. Measure contrast on a capture at the default size.

## A #d0d0d0 demo: the capture's own scheme

A `-Background` nearest `#D0D0D0` draws on a scheme the capture adds to the file's `schemes` list for the run (`livecheck-<token>`, One Half Light's colours on `#D0D0D0`), in the same file and the same way as `-Font`'s profile. It refuses `-Keep`, and `-Profile` while another running capture's entries are in the file. A picture whose most common colour is not `#D0D0D0` fails the capture (exit 1, "capture failed", the PNG kept). Measure with `contrast.mjs <png> d0d0d0`, with your `-Background` as the third colour when it differs.

## contrast.mjs: measure a capture's contrast

`node .claude/plugin/skills/live-check/contrast.mjs <capture.png> <background> [<rated against>]`, each colour `#rrggbb` or `rrggbb`

The one measure of "every text row at 4.5:1 or more": run it on the capture's PNG, as it was saved. Report its exit code and count line, each row line under 4.5:1 whole, each "not on the background" run that holds text the check is about, as unmeasured, and each small-glyph note naming a dim colour beside darker text.

- The background is the colour the window is drawn on, the scheme's background `capture.ps1` printed; one that is not the capture's most common colour is refused (exit 2), naming the one it is. Text is rated against the third colour when one is given: pass the `-Background` you captured with when the scheme's differs. A `-Background f6f5f3` capture, drawn on One Half Light's `#FAFAFA`, is measured with `contrast.mjs <png> fafafa f6f5f3`.
- One line per text row, `y <first>-<last>: <lowest>:1[, under 4.5:1]: <colours>`: each colour is a glyph's core colour with its ratio and glyph count, lowest first. Text on a fill (an agent chip) is measured against the fill. Then a count line.
- Exit 0 when every row reaches 4.5:1, 1 when one is under, 2 when the capture cannot be measured, an error of the script's own among them (its message on stderr): only exit 1 is a contrast failure.
- A glyph under a quarter of the row's median size counts as an edge colour, named after the colours (`1 small glyph read as an edge (#a8a8a8)`). When that is a dim colour beside darker text, look at the glyph in the picture before you report it.

## compare.mjs: one demo's two pictures

`node .claude/plugin/skills/live-check/compare.mjs <shown.png> <hidden.png> [--leave "<name>=<x>,<y>,<width>,<height>"]...`

- It leaves out the tab's title (each capture's own token) and the three caption buttons, and prints how many pixels differ there. Every other pixel must be equal: exit 0 and `equal: ...`, or exit 1 with one `different: <x>,<y>,<width>,<height>: <n> px` line per place, or 2 when the pictures cannot be compared.
- Look at each place in both pictures. One that shows only the time passing (a clock, a turn's seconds, the random word on the turn-end line, the model's own words, a count of running agents, a usage meter, the cost) is left out by name: `--leave "the turn's time=47,333,308,15"`. Report every `--leave` with its reason; anything else is a difference, and the kind stays off the list. More than a tenth of the picture is refused.
- A shown window that lost the focus before its picture has a lighter title bar (`#333333`, not `#2e2e2e`), listed as a difference across the whole row: take that side again.
- The places of the title and buttons are those of a window at 96 dpi.

## stop-demo.ps1: stop a kept demo

`.claude/plugin/skills/live-check/stop-demo.ps1 -Token livecheck-<32 hex> [-Temp <folder>]`

- The token is the one `capture.ps1 -Keep` printed, written out: shell state does not carry between tool calls, and `livecheck-` alone would match every demo on the PC. Anything but `livecheck-` and 32 lowercase hex is refused (exit 1).
- `-Temp` is the temp folder of the capture that made the demo, where yours is another; a line that says a demo could not be closed names it.
- It stops only the `claude.exe` whose command line carries `livecheck-<token>.json`, then sends `WM_CLOSE` to its window and removes the demo's settings file and markers, also when the demo had already exited. Exit 0 when the demo is stopped or was gone; exit 1 for a denied stop, or more than one such process, where it stops nothing.
- A hidden demo it closes too, by the same token: the window on its hidden desktop, then the Terminal that ran from that demo's own copy (by its pid, where closing the window did not end it) and the copy. Exit 1 when the copy could not be removed.
- Stop only processes you started yourself, by their PID, and a kept demo only through `stop-demo.ps1` with its literal token. Never stop `claude.exe`, `WindowsTerminal.exe`, OpenConsole or conhost, and never use a port killer (`kill-port`, `fkill`): Windows Terminal hosts every window and the user's own session is a `claude.exe`. This rule is an instruction; no guard enforces it.

## A project folder: C:\dev\livecheck-scratch\<lead name>

A demo that needs a project folder runs in a subfolder of your lead's own folder, `C:\dev\livecheck-scratch\<lead name>`, inside the one folder the owner trusts once for live checks. Your brief names your lead (lowercase letters, digits and hyphens); write it out wherever `<lead name>` stands. Your lead's checks work in its folder one at a time, since `empty-scratch.mjs` empties all of it; make no other folder under `C:\dev`.

1. Empty it: `node .claude/plugin/skills/live-check/empty-scratch.mjs C:/dev/livecheck-scratch/<lead name>`. It removes your lead's folder with all it holds and makes it again. It takes only a lead's folder, written out, and refuses any other path (exit 1); exit 2 means it could not empty it, most likely a kept demo still running there: stop that demo first. With `--remove` before the path it removes the folder and makes nothing: a lead's step for a dead lead's folder, never a check's.
2. Make the check's subfolder with the PowerShell tool, `New-Item -ItemType Directory C:/dev/livecheck-scratch/<lead name>/<name>`, and write the project's files into it.
3. Capture with `-Lead <lead name> -Project <name>`.

Keep the subfolders plain: one holding `.git` is a trust root of its own and prompts again. When a capture shows the folder-trust prompt, leave it unanswered, stop a kept demo, and report that the owner must trust `C:\dev\livecheck-scratch` once (open `claude` in it and accept the prompt).

## engine.mjs: what does the engine do

`node .claude/plugin/skills/live-check/engine.mjs [--pattern <regex>] [--types]`

Prints the running version (`claude --version`), the binary path and the matching `claude-code.d.ts` (where this version has none, the newest, whose path names the version it is). `--pattern` searches the binary (ripgrep where it is on PATH, else a regex over it; 80 characters of context, 20 matches); `--types` prints the d.ts. A search that failed exits 2 with why on stderr (ripgrep refuses look-around: write the pattern without it); exit 0 with no lines is no match. Check `RenderComponent` in the current d.ts before telling the user a surface cannot be replaced; answers change between builds.

## Live-checking the mod without restarting

Copy the checkout's `plugin/.claude-plugin`, `plugin/hooks` and `plugin/types` into `~/.claude/dev-mods/<session id>/better-tui/` (the plugin-authoring skill's watched folder). The engine asks once, loads at turn end, reloads on each save; the transcript carries `better-tui: This mod reloaded...` or `...didn't load`. Delete the copy afterwards or a restart loads the mod twice. To probe a fresh window, capture with `-Checkout` or `-PluginDir`.

## Engine surfaces a mod cannot change (2.1.310)

The task list is no longer among them: on 2.1.310 it was not a `ui.render` surface, and on 2.1.332 it is, as `AgentRow` (read from the d.ts on 2026-11-30, not yet drawn by a probe mod).

- Typed slash commands: the engine draws its own grey echo row whatever the hook returns.
- `PromptHint`'s `hint` omits the mode label drawn before it on the same row (`bypass permissions on` and so on; widths on 2.1.358: default 19, acceptEdits 21, auto 18, bypass 27, dontAsk 18, plan 17; none in shell mode). The mode is on no event; a mod reads it live with `$.state.get({ plugin: 'engine', key: 'mode' })` while it draws, which redraws the line on Shift+Tab (2.1.346).
- "1 shell still running" on the turn-end line is the engine's live count of background tasks, read from its store, not a `TurnDuration` prop. The mod draws its own copy: a shell's end reaches it as `prompt.submit` with origin `task-notification` and `<task-id>` in the text.
- `PromptHint` pills (`1 shell`, monitors, agents) are clickable only while the hook keeps the engine's line: return `next(e)` with `tail` set. A rewritten `hint` or a tree of the hook's own turns them into plain text; a hook's own `Button` running `$.command.run({ command: 'tasks' })` opens the same list at once when idle, but mid-turn the run is queued (`Prompt from the <mod> plugin › /tasks`) until the turn ends. The engine's pill is `inverse` only while hovered or selected. The engine puts its own ` · ` in front of `tail` and collapses its spaces. Pills are drawn in the theme's `background` colour.
- `CommandOutput` fires only for a system `local_command` row with `commandRun` and non-empty text (`local` commands, and `local-jsx` ones that finish with `display: "system"`). Never for:
  - the other `local-jsx` commands (`/model`, `/effort`, `/mcp`, `/plugin`, `/theme`, `/login`, `/advisor`), which keep their result as a user row `<local-command-stdout>…` that raises neither `CommandOutput` nor `UserMessage` (probed with a logging mod on a resumed transcript);
  - `/clear` (empty output);
  - skills (no output row);
  - a fullscreen dialog closed with Esc, whose "… dismissed" result leaves no row.
- To sort commands, read the transcripts: a result stored as `type: system` with `commandRun` gets a card, one stored as `type: user` does not.
