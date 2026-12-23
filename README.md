# better-tui

A Claude Code plugin that displays more information in the status bar and gives the whole terminal window better, more intuitive visuals. A long session becomes easier to scan.

A session with better-tui, on a dark background:

![A session on a dark background: a prompt card headed `You prompted · 23:41`, a folded `Read 1 file` line, a `Ran Subagent → researcher` row with the name on a blue chip, the turn-end line `Cooked for 13s · done 11:41 PM`, and the status bar under the prompt](docs/images/session-cards.png)

## Install

Requires Claude Code 2.1.353 or later, and git. Run in a plain shell:

```
claude plugin marketplace add Doofess/better-tui
claude plugin install better-tui@rotemgrinhut
```

Start a new Claude Code session to see it.

## Status Bar

The line along the bottom. At full width, on a dark background:

![The status bar at full width on a dark background: the repo, the branch `main`, the model and effort (Opus 5.5 high), the context meter at 11% (39k/367k), the 7-day plan meter at 28% with its reset time (3d15h), the session cost ($0.31) and the session time (0m)](docs/images/statusbar.png)

Left to right:

- **Repo and branch**
- **Model and effort level**
- **Context meter** – how full the context is. It reaches 100% at the auto-compact point, so a full meter means it is time to `/clear`.
- **Plan meters** – how much of the 5-hour and 7-day plan is used, with the time until each resets.
- **Cost and session time** – what the session has cost and how long it has run.

Meters turn yellow from 50%, orange from 70%, red from 90%.

On a narrow window the least important pieces move onto Claude Code's hint line. No figure is cut off:

![A narrower window: the bar keeps the repo, branch, model, effort, context meter and 7-day meter, and the cost, the session time and the 7-day reset time sit on the hint line, right of the permissions text](docs/images/hint-overflow.png)

Narrower still, the context meter stays (down to 30 columns). At 40 columns:

![A window 40 columns wide: the bar holds only the branch `main` and the context meter at 0% (0/367k), with the permission mode on the hint line below](docs/images/statusbar-narrow.png)

Note: if you have your own status line command, the bar steps aside.

## Session Cards

- **Prompts** – each becomes a coloured card headed with the time it was sent.
- **Slash commands** – the output gets a card of its own.
- **Turns** – each ends with how long it took and when it finished.
- **Tool calls** – each shrinks to one short row.
- **Diffs** – Edit and Write diffs are drawn in readable colours.
- **Subagents** – each gets a row: its name on a coloured chip (if it has a colour), its model and effort, what it is doing, how long it has run and its tokens.

## Readable on Any Background

better-tui works out its colours from the terminal's background, dark or light. Every text it draws has 4.5:1 contrast or more.

The status bar on a light background:

![The status bar on a light background, in colours worked out for it: the repo, the branch, the model and effort, the context meter at 0%, the 7-day plan meter at 28%, the session cost and the session time](docs/images/statusbar-light.png)

A similar session on a light background:

![A similar session on a light background: the prompt card, the folded line, the subagent row with the name on its blue chip, the turn-end line and the status bar, each in colours worked out for the light background](docs/images/session-cards-light.png)

- **Your theme** – it works with whatever Claude Code theme you use. Pick Auto in `/theme`.
- **Optional themes** – it also writes two themes, better-tui dark and better-tui light, for the rest of Claude Code's screen.

## Icons or Words

- **With a Nerd Font it recognises** – Nerd Font icons.
- **With any other font** – plain Unicode symbols any font shows.
- **On Linux** – word labels where the symbols are missing.

## Platforms

I built it and use it on Windows (Windows Terminal and VS Code's terminal). The test suite passes on Linux and macOS in CI. No one has used it in a real terminal there yet.

Note: outside Windows Terminal, set `TERMINAL_BACKGROUND` to your background colour so the colours fit.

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

## Docs

- [Manual](docs/manual.md) – each piece in full: themes, icons, other terminals, settings.
- [Glossary](GLOSSARY.md) – the name of each part.
- [Decisions](docs/adr/) – why each part is the way it is.

## Contribute

From a clone:

```
npm ci
npm test
```

CI runs on Ubuntu, Windows and macOS. Development notes: [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

Free, under the MIT licence: [LICENSE](LICENSE).
