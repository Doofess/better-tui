# Colour correction through redraws, not the theme

Status: accepted (2026-12-19)

better-tui corrects colours by redrawing, in its own corrected palette, the parts of the screen Claude Code lets a mod
draw: the diff, the welcome logo, tool results, notices and the folded tool line. It does so under whatever theme the
user has set. Each redraw keeps the text and layout Claude Code draws, so a part the mod cannot redraw whole stays
Claude Code's: the spinner, whose render props carry its word but not the elapsed time, tokens and effort it shows
(Claude Code 2.1.352's `Spinner`), and any tool result or folded line of a shape the mod does not know.
Before, it corrected them by writing two generated themes, `better-tui-dark` and `better-tui-light`, that the user had
to pick in `/theme`.

Update (2026-12-30): one part is drawn in place of Claude Code's though the mod cannot redraw it whole, and with an icon
added: the heading over a new file that a click would run, `Wrote 2 lines to ▤ install.bat`. Claude Code links the file
there, a click on the link runs it, and no mod can take the link off; the owner wanted it gone (Q188 of 2026-12-30,
Doofess/better-tui#100). So the mod lays its own heading over Claude Code's, which still draws the preview under it. The
cost: Claude Code, and any other plugin that draws the result, is handed a stand-in path (`_.bat`) for the file's, and
the mod breaks the heading's rows by a copy of Claude Code's rules, to be read again after each engine update.

Update (2026-12-30): the icon and the verb of a tool row and of a transcript agent row are drawn in the palette's text
colour, white on dark and near-black on light, no longer in the lavender (`permission`), which on dark stood too near the
blue of the link beside it (the owner's Q202 of 2026-12-30, Doofess/better-tui#108). The blue stays for what can be
clicked; the lavender stays for the name of a file that runs and for a command's card. A failed row's `✗` stays in the
error colour.

The reason (the owner, 2026-12-19): better-tui is built to be fit for Anthropic's official plugin directory. It never
changes a setting silently and may only encourage a change, and it must look right out of the box with nothing
changed. A plugin cannot set the theme: its `settings.json` drops `theme`, and `$.config.set` refuses custom themes
(engine notes of 2026-12-18 and 2026-12-19 in the wiki). A design that needs the user to pick a theme fails the first
test.

## Considered Options

- **Keep the generated themes as the lever** (ADR 0004). The user must pick one, and the mod cannot do it for them.
  Rejected: better-tui must look right with nothing changed.
- **The mod sets the theme for the user.** It would rewrite the user's settings unasked, and the engine refuses it for a
  custom theme anyway. Rejected.
- **Redraw what a mod may draw, in the mod's own palette.** Chosen.

## Consequences

- What a mod cannot draw stays theme-coloured: the input box, dialogs, thinking, system and error rows, toasts and
  syntax colours. So does what it can draw but not whole, the spinner among it. Built-in `auto` reads well there
  whenever its kind matches the terminal.
- This supersedes ADR 0004's core, colour correction through a generated theme. The generated themes stay as an
  optional extra; whether to retire them is decided later.
- ADR 0004's other findings still hold: Claude Code's colours are quoted from one version and must be read again after
  each engine update.
