# Develop

You need Node 24 or later, git and Claude Code 2.1.353 or later, and Python for the guards' tests. From a clone:

```
npm ci
npm test
```

`npm ci` installs the pinned tools (Biome and `marked` among them). `npm test` runs the plugin's own suite (`claude plugin test plugin`), then the checks in `tests/` (no literal Nerd Font glyph in the plugin's source or tests, the minimum Claude Code version in the plugin's manifest, none on the marketplace entry and CI pinned at it, the DevOps manifest against its schema, the roster's agent files and the lead's settings, the live check's scripts, and the status bar's two rows held to their rules at every width over the cases of `tests/row-cases.mjs`, which `node scripts/rows.mjs --help` says how to draw and compare by hand, and replies drawn at random and read with `marked` before and after the plugin rewrites them, so that no link leads to a file that runs and every other leads where it led, which `node scripts/replies.mjs --help` says how to draw and compare by hand, and those replies' blocks and pieces held to what `marked` reads in the same Markdown, a table's rows split as Claude Code was seen to split them (`tests/reply-pieces.test.mjs`), and which of those blocks the plugin draws, held to the cells of Claude Code's own as captured in `tests/reply-cells.json` (`tests/reply-parts.test.mjs`), and the names of files found in a plain text, such as a prompt, and code split into its kinds, over every file of this repository, and the rows of a diff, over edits drawn at random to those files, and the preview of a new file held to the rows of Claude Code's own as captured in `tests/preview-cells.mjs` (`tests/preview.test.mjs`), with each file of the highlight.js the plugin ships held to its checksum), then the guards' Python tests (`tests/guards`, skipped with a line saying so where no python is on PATH, but never in CI), then Biome's lint of the plugin and the live check's Node scripts. Where claude-setup's lead plugin is installed, the run first takes that PC's machine-wide lock, waiting its turn (and stops, saying so, when no python is on PATH to run the lock). The live check's tests run only on Windows with Windows Terminal, and skip in CI, but for its plugin's contract, its contrast measure and its compare of two pictures, which run everywhere. CI runs the same on Ubuntu, Windows and macOS, then validates the plugin, the marketplace and the project plugin:

```
claude plugin validate --strict plugin
claude plugin validate --strict .
claude plugin validate --strict .claude/plugin
```

The plugin's one warning, no icon, does not fail it.

highlight.js in `plugin/hooks/vendor/highlight/` is never edited by hand: `node scripts/highlight.mjs <version>` writes it from npm's package ([ADR 0009](docs/adr/0009-highlight-js-shipped-as-readable-source.md)).

## The live check

The project plugin `dev` in `.claude/plugin/` is for development here and is never shipped. Its skill `dev:live-check` screenshots the bar and the cards from a checkout's `plugin/` in a real Claude Code window, measures their contrast, and searches the engine; load it with `claude --plugin-dir .claude/plugin`. It runs on Windows with Windows Terminal, Node and PowerShell; a capture that edits Terminal's settings (a font, a font size, a background) also needs claude-setup's lead plugin installed, for its machine-wide lock, and python to run it.
