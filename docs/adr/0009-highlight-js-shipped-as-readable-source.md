# highlight.js ships inside the plugin, as readable source

Status: accepted (2026-12-31; Doofess/better-tui#117, for #105)

better-tui draws code itself: an Edit's diff, until now with no code colours at all, and a Write's preview on light. To
colour code it has to know what each part of a line is. It takes that from highlight.js 11.13.0 (BSD-3-Clause), shipped in
`plugin/hooks/vendor/highlight/`: its core, 13 grammars and its licence. An install copies `plugin/` and nothing else, and
a mod has no packages, so what the plugin needs is in it.

`plugin/hooks/highlighting.ts` maps the library's scopes to the kinds of code Claude Code's own previews colour, and
`plugin/hooks/code.ts` (`splitWhole`) reads lines with it: each by itself, as those previews are read, but a comment or a
string over several lines stays one to its end, which they lose. A diff's lines may start in the middle of one. Its end
shows that, where nothing above it in the lines opened what it ends; where that cannot be told, the lines are read as they
stand, as one line in a wrong colour is less than a whole hunk. A preview, and a hunk at the top of its file, start in none.

The reasons:

- **It is what Claude Code's previews look like.** With that map, none of the characters differed on 11 of 13 screenfuls,
  and 1.7% at most on the others (Claude Code 2.1.358; agent-wiki
  `shared/notes/claude-code/2026-12-31-splitting-code-into-kinds-in-a-plugin-2.1.358.md`). Code in a diff then looks as it
  does in the preview above it.
- **Its grammars are kept by others.** Each slip in a reader of our own would be ours to find.

## The files, and what was changed in them

The files are the npm package's readable ones, `lib/core.js` and `lib/languages/<name>.js`, with their comments and headers.
They are CommonJS by one line, `module.exports = <name>;`, and the plugin's modules are ES modules, so that line is
`export default <name>;`. Nothing else is changed. `SOURCE.json` beside them says the package, its version and checksum, and
for each file where it came from and its own checksum.

Not the minified ES build, which would need no change and is a third of the size: better-tui is built to be fit for
Anthropic's plugin directory (ADR 0006), whose
[checklist](https://claude.com/docs/plugins/pre-submission-checklist.md) asks for readable source in place of minified code,
which its security scan cannot read. It asks too for text files under 256 KiB, 512 of them at most.

## Bringing it up to date

`node scripts/highlight.mjs <version>` fetches that version from npm, refuses it where it is not the one the registry names,
and writes the files and `SOURCE.json`. No file there is edited by hand: `tests/highlight.test.mjs` holds each to its
checksum under `npm test`, with no network. After it, read the version's changelog, run `npm test`, and look at a diff and a
preview beside Claude Code's own. A new grammar goes in the script and in `highlighting.ts`.

There is no need to follow each version. The reasons to are a security fix, a language that changed, and a Claude Code
whose previews no longer match.

## Considered Options

- **A reader of our own.** About 9 to 15 KB and three to ten times faster, but up to 38% of the characters differed from
  Claude Code's previews (CSS), and it read no HTML. Rejected.
- **sugar-high.** Faster too, but it has no kind for a number or a function, and 3 to 38% differed. Rejected.
- **Prism, starry-night, Lezer.** The first needs wrapping as modules, the second 16 MB and WebAssembly; the third's grammars
  were not checked. Not taken further.
- **Reading the file whole**, or a hunk as one text. The library reads markup over several lines in a `.tsx` file worse than
  line by line, a resumed session no longer has a large file's text, and a large file takes 0.3 s for each side.
  Rejected.
- **highlight.js, line by line, with what goes on over several lines carried on by the mod.** Chosen.

## What stands against it

- The plugin grows by 253 KB (75 KB packed), 214 KB of it code that nobody here reads line by line.
- It loads 25 ms later at a session's start (78 ms with an empty module, 104 with this one; the owner's PC, 2.1.358). The
  minified build would save 5 to 8 of them.
- It is slow in the mod's runtime, several times slower than Node: 1,000 lines take 120 ms. So one drawing reads
  about 2,000 lines at most, both sides of all a diff's hunks together, and past that none of them; a line over 2,000
  characters is plain among the others. A diff that is too much is in one colour (ADR 0006), and a preview is left to
  Claude Code. The rows of both are kept as drawn, so a scroll reads nothing again.
- Its one public answer is HTML, so the mod reads the kinds back from its spans.
- Its version is ours to follow, and the match to Claude Code's previews is one of 2.1.358, to be looked at again when they
  change.
