# better-tui

A Claude Code plugin that displays more information in the session and gives the whole terminal window better, more intuitive visuals. A long session becomes easier to scan.

A session with better-tui, on a dark background:

![A session on a dark background: a prompt card headed `You prompted · 23:41`, a folded `Read 1 file` line, a `Ran Subagent → researcher` row with the name on a blue chip, the turn-end line `Cooked for 13s · done 11:41 PM`, and the status bar under the prompt](docs/images/session-cards.png)

- **See the limit before you hit it** – the context meter reaches 100% at the point where Claude Code compacts. The plan meters show how much of your 5-hour and 7-day limits is used, and when each resets.
- **Find any prompt in a long session** – each one is a coloured card with the time you sent it.
- **Know what each subagent is doing** – one row shows its model, effort, current step, time and tokens.
- **Keep your setup** – it changes no Claude Code setting and works under any theme.

## Install

Requires Claude Code 2.1.353 or later, and git. Run in a plain shell:

```
claude plugin marketplace add Doofess/better-tui
claude plugin install better-tui@rotemgrinhut
```

Start a new Claude Code session to see it.

## Status Bar

Where you are, who is working and what it costs, on one line:

![The status bar at full width on a dark background: the repo, the branch `main`, the model and effort (Opus 5.5 high), the context meter at 11% (39k/367k), the 7-day plan meter at 28% with its reset time (3d15h), the session cost ($0.31) and the session time (0m)](docs/images/statusbar.png)

Left to right:

- **Repo and branch** – so you know which window is which.
- **Model and effort level** – each in its own colour.
- **Context meter** – how full the context is. A full meter means it is time to `/clear`.
- **Plan meters** – how much of the 5-hour and 7-day plan is used, with the time until each resets. A limit shows only if your account reports it (the one pictured reports no 5-hour limit).
- **Cost and session time** – what the session has cost and how long it has run.

Meters turn yellow from 50%, orange from 70%, red from 90%.

On a narrow window the least important pieces move to the line below, where they fit. The context meter always stays.

Note: if you have your own status line command, it stays and this bar steps aside. Turn yours off to see this one.

## Session Cards

Scroll back and see at a glance who said what, and when:

- **Prompts** – a coloured card headed with the time you sent it.
- **Slash commands** – output such as `/context` gets a card of its own.
- **Turns** – the end line shows how long it took and when it finished.
- **Tool calls** – each shrinks to one short row, or folds into a one-line summary.
- **Diffs** – Edit and Write diffs are drawn in colours that read on your background.
- **Subagents** – one row each, live, with the name on a coloured chip if the agent has a colour.

Subagents at work in a real session, one live row each:

![The status bar and the task list in a real session: the repo `Doofess/marshell`, the branch, Opus 5.6 at high effort, the context meter in orange at 74% (199k/267k) and the cost ($44.83), and below it the task list with five subagents in view, one row each, with the name on a coloured chip, the model, the effort, the current step, the time and the tokens](docs/images/subagents.png)

## Readable on Any Background

Dark or light, every text colour better-tui picks has 4.5:1 contrast or more against the background it finds. It reads that background from Windows Terminal. In any other terminal, VS Code's included, set `TERMINAL_BACKGROUND` to your background colour.

A similar session on a light background:

![A similar session on a light background: the prompt card, the folded line, the subagent row with the name on its blue chip, the turn-end line and the status bar, in colours worked out for the light background](docs/images/session-cards-light.png)

Pick Auto in `/theme` for the best match. better-tui also writes an optional theme for your background to `~/.claude/themes`. It never selects it for you.

## No Font to Install

With a Nerd Font it recognises, you get Nerd Font icons. With any other font, plain Unicode symbols. On Linux, word labels where a symbol is missing.

## Platforms

I built it and use it on Windows (Windows Terminal and VS Code's terminal). The test suite passes on Linux and macOS in CI. No one has used it in a real terminal there yet.

## Settings

Environment variables:

- `TERMINAL_BACKGROUND=#rrggbb` – the background colour, for terminals better-tui cannot read.
- `BETTER_TUI_NERD_FONT=1` or `0` – force the Nerd Font icons on or off.
- `NO_COLOR` – no colour at all.

## Update

Changes arrive with each numbered release. Turn on auto-update for the `rotemgrinhut` marketplace in `/plugin` (Marketplaces tab). Or update by hand:

```
claude plugin marketplace update rotemgrinhut
claude plugin update better-tui@rotemgrinhut
```

Restart Claude Code afterwards.

## How It Is Built

TypeScript, on Claude Code's mod API. I make the design and architecture choices and every UI decision, review the code, test it by hand and write some of it myself.

- **No extra process** – the bar began as a script that cost about 44 ms each run. I moved it inside Claude Code, so nothing is launched to draw it.
- **One palette** – colours start from Claude Code's dark theme and move to your background in OKLCH, so a green stays green.
- **617 tests** – they run on Windows, Linux and macOS on every pull request.
- **Decisions on record** – each main choice has a page with the options I rejected and why: [docs/adr](docs/adr/).

## Docs

- [Manual](docs/manual.md) – each piece in full: themes, icons, other terminals, settings.
- [Glossary](GLOSSARY.md) – the name of each part.

## Contribute

From a clone:

```
npm ci
npm test
```

Development notes: [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

Free, under the MIT licence: [LICENSE](LICENSE).
