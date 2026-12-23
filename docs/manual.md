# better-tui manual

better-tui is a Claude Code mod that draws a custom status bar and tidies the conversation view. Anyone installs it
from this repository's marketplace, `rotemgrinhut`, as the plugin `better-tui@rotemgrinhut`: the [README](../README.md)
has the install and update lines. It requires Claude Code 2.1.353 or later, the version every part of it was built and
checked on. This manual describes each piece in full; the README is the short version.

![The status bar on a dark background at 160 columns: the repo with its GitHub icon (`Doofess/claude-setup`), a `│`, the branch icon and `main`, the model and effort (Opus 5.5 high), the context meter at 11% (39k/367k), the 7-day plan meter at 28% with its reset time (3d15h), the session cost ($0.31) and the session time (0m), and the hint line below](images/statusbar.png)

## What you see

### The status bar

The line along the bottom of Claude Code, drawn by better-tui from the figures Claude Code hands it, read left to
right:

- **Where you are**: the repo (GitHub in violet, GitLab in its orange with its own icon, read from the origin remote), then, after the bar's separator `│`, the branch, or the first 7 characters of a detached commit, after its branch icon in the meters' yellow (with no icons at all, the word label `Branch →`, `Branch` in the meters' yellow, as the icons paragraph below says; Claude Code shows the PR badge itself; on the hint line the mod draws its `#` in its own yellow and the number in its text colour, underlined, still a link to the PR).
- **Who is working**: the model and the effort level. Each model and each effort level has its own colour, so you can
  tell at a glance whether you're on Opus (Claude orange) or Sonnet, at high or medium. Fable's name is a gold gradient, xhigh has a lighter middle letter and max is a rainbow, all held still,
  and a Fable subagent's row draws its model in the same gold gradient.
  The effort is the one the last request used; `/effort` and `/model` show at once, with no turn. Before the first
  request it is the one Claude Code's welcome logo names (`Fable 5.2 with medium effort`), the level the session will
  really run at, which a settings file need not say: until the logo names one the bar shows none.
- **How full the context is**: a meter that reaches 100% at the auto-compact point (about 367k of Opus 5.5's 400k auto-compact
  window, in its 1M context; 267k of the 300k auto-compact window other models get), not at the end of the window. When it's full, it's time to `/clear`.
- **How much plan is used**: the 5-hour and 7-day usage meters, each with the time until it resets. A meter keeps its
  last reading until its reset time, then shows 0% with no reset time; in a new session it is blank until a reply
  reports it.
- **What the session has cost**, after a green `$`.
- **How long the session has run**, beside a clock, both in the repo name's violet.

The 5-hour meter shows only when the account reports one (the account in the pictures reports none). The meters change
colour as they fill: green below 50%, yellow from 50%, orange from 70% and red from 90%.

The bar works out its colours from the terminal's background (see [Session cards](#session-cards) below), so it reads on
a light terminal too. The bar in a One Half Light window (`#FAFAFA`), the mod drawing for `#f6f5f3`, with its colours worked out for the light background:

![The bar in a One Half Light window, #FAFAFA, at 160 columns, the mod drawing for #f6f5f3, in colours worked out for the light background: the repo, a `│`, the branch icon and `main` with no PR badge, the model name in orange, the effort, the context meter at 0%, the 7-day plan meter, the session cost ($0.00) and the session time, and the permission mode (bypass permissions on) on the hint line](images/statusbar-light.png)

When the window is narrow, the least important pieces drop first: session time, cost, then reset times and
the plan meters. On a very narrow window the word labels give way first, where there are any (`Repo →`, then
`Branch →`): each word is cut, `Br… → main`, then the label goes. Then the repo loses its owner, then letters of its
name, and past that a long branch name loses letters from its end. Where even one letter of each is too wide, the repo goes and the branch takes
back its room (the repo doesn't change in a session; the branch tells worktrees and pull requests apart). Narrower
still, the effort, then the model, then the branch move whole to the hint line, the branch taking back the room each
leaves, so Claude Code never cuts a figure at the edge; the context always stays, and only where even it alone is too
wide (a window under 30 columns) does Claude Code cut it. Once the line fits, any dropped piece that still fits comes
back, so no room is wasted. At 40 columns the bar keeps the branch with its icon, then the whole context meter with its figure; the repo, the model and the effort have moved off the bar, and the hint line shows the permission mode (bypass permissions on). The branch keeps its whole name:

<img src="images/statusbar-narrow.png" width="380" alt="The bar at 40 columns: the branch icon and `main`, a `│`, then the context meter at 0% with its figure (0/367k), complete at the window's edge; no repo, model or effort on the bar; the permission mode (bypass permissions on) on the hint line below">

The model and the effort do not show on the hint line either: a piece too wide for the room after Claude Code's hint text drops (see below).

Dropped pieces are not lost while they fit. The mod moves them onto Claude Code's hint line, beside the permissions text, from the
same layout as the bar:

- A reset time whose meter stays on the top row sits right under the meter's first block, without its `→`.
- A meter that moves takes its reset time with it (`7D ████ 32%  → 4d21h`), its first block under the last meter
  left on the top row. Where it can't line up, it goes to the right.
- The rest (cost, session time) is right-aligned at the margin, or, when a moved meter holds the margin, in the
  free space before it.
- Where pieces collide, the least important one drops, in the bar's own order, but a piece too wide for all the room
  after the hint text drops first, so what can fit still shows; the hint text always stays.
- While background work shows on the hint line (`1 shell`, monitors, agents) and Claude is idle, the row keeps this
  layout and the pill is the mod's own, in Claude Code's own pill cyan (adjusted to stay readable on a light
  terminal) with no fill, and opens the task list when clicked. While Claude
  works, Claude Code's own line stays instead, since a mod's `/tasks` waits for the turn to end and Claude Code's pill
  opens at once; the pieces then follow it dim, packed left after a ` · `, a meter as its percentage alone, since dim
  blocks can't show how full it is.

![At 104 columns the bar keeps the repo, the branch icon and `main`, the model, the effort, the context meter and the 7-day meter (28%); the permission-mode line below carries the cost ($0.31), the session time (0m) and the 7-day reset time (3d15h) at its right](images/hint-overflow.png)

While a status line command prints something (another app's, say), the mod's bar steps aside: that line shows as it
is, and no piece of the bar goes on the hint line.

The bar has two sets of icons. The Nerd Font icons come from a [Nerd Font](https://www.nerdfonts.com). With another
font they show as boxes, so better-tui draws them only where it recognises a Nerd Font in the terminal's own font
setting: the Windows Terminal profile's font face in a Terminal window (`font.face`, or the older `fontFace`), layered
as the background is below (the profile's entry, `profiles.defaults`, a fragment's), or in VS Code's terminal
`terminal.integrated.fontFamily` in VS Code's user settings (else `editor.fontFamily`, which that terminal then
uses). A name with `Nerd Font` in it, or ending in the word `NF`, `NFM` or `NFP`, is a Nerd Font. Both settings take a
list of fonts, read as Terminal reads `font.face` (commas split, `"` or `'` quote a name that holds a comma), and as
the terminal draws a glyph the first font lacks from the next that has it, a list counts when any font in it is a
Nerd Font (`JetBrainsMono NF, Segoe UI Emoji`, `Consolas, 'Symbols Nerd Font Mono'`). Any other font, or one it
cannot read (another terminal, a
missing or broken settings file, Stable and Preview giving the profile different faces, a fragment's profile whose
face only its unread fragment could name), gets the Symbol icons on the bar instead: plain Unicode symbols any font
shows, one cell each, in the same colours, the repo's `⚷` in the text colour, the branch's `⑂` in the meters' yellow,
then `✻` for the model, `↯` for the effort, `≡` for the context, `◷` and `▦` for the 5-hour and 7-day meters and `◴`
for the session time. On Linux, whose standard font has no `⚷`, the repo and the branch read after word labels
instead: `Repo → owner/name │ Branch → main`. The cards then draw no icons, so they read fine in any
monospace font. `BETTER_TUI_NERD_FONT` set to `1` forces the Nerd Font icons, and `0` the Symbol icons on the bar and
no icons on the cards; any other value leaves it to the font.
The font is read when the session starts, so a font change needs a restart. In an editor built on VS Code that sets
`TERM_PROGRAM=vscode` (Cursor, Windsurf) the mod reads VS Code's own settings, which that editor may not use: set
`BETTER_TUI_NERD_FONT` there.

### Session cards

better-tui's cards make a long session easier to scan (the [README](../README.md) says the same in short, with the
install and update lines):

- **The welcome logo** is the mod's, its mascot in Claude orange on your background, its lines Claude Code's
  (the version, the model and plan, the folder); what Claude Code must still show there (an expired trial, Remote
  Control's `/rc`) it draws on a line of its own under the logo, in its own colours, which no mod can reach. In a session run as an agent (`--agent`) the folder
  line starts `@<agent> · `, as Claude Code's does, and the agent's name in the prompt's border stays Claude Code's. The spinner stays Claude Code's too: its
  elapsed time, tokens and effort reach no mod.
- **Your prompts** become a coloured card headed with the time you sent them, so you can find your own messages again.
- **Slash-command output** gets a violet card of its own. A command row the engine hands to the mod (one queued while
  Claude works, such as `/compact`) is a violet `You ran /compact` card rather than a prompt card.
  Only output Claude Code keeps as a command result gets a card (`/context`, `/color`, `/reload-plugins`, `/memory`,
  `/skills`, `/usage`, `/rename`). Some commands get none, since Claude Code hands the mod nothing to draw:
  - Pickers and dialogs (`/model`, `/effort`, `/mcp`, `/plugin`, `/theme`, `/login`, `/advisor`) keep their result
    line as a plain row that no mod hook sees.
  - `/clear` prints nothing.
  - Skills print no output row.
  - In fullscreen, a dialog closed with Esc leaves no row.
- **The end of each turn** is a coloured line with how long it took and when it finished (`✻ Baked for 1s · done 4:20 PM`).
  While background shells run, every such line ends in a dim `· 1 shell still running`, which goes away when the
  shell's notification arrives. While a background agent runs, Claude Code's own line stays, since only it knows when
  the agent ends.
- **Tool calls** shrink to one short row each: an icon and a few words, the icon and the verb in the permission
  colour (lavender, the colour Claude Code's dark theme gives it), the rest in the text colour. Runs of reads
  and searches, and in the fullscreen view every shell command, even a lone one, fold into Claude Code's own one-line
  summary ("Searched for 1 pattern, read 1 file…", "Ran 1 shell command"). The mod redraws that line, in Claude
  Code's words, its counts bold, in the palette's dim grey, for a finished run of reads alone, each of a different
  file (`Read 2 files`), of shell commands alone (`Ran 2 shell commands`), of one search (`Searched for 1 pattern`),
  and of one search then one read (`Searched for 1 pattern, read 1 file`), the lines pictures of Claude Code's show; a
  line with any other call, count or order, a running or stopped one, a failed or refused one (`· 1 failed`,
  `Did not run 1 call`, which reach a mod alike, told apart only by Claude Code's own wording of the error), or more
  than calls in it, and the unfolded view, stay Claude Code's.
- **Tool results and notices** are drawn by the mod in its own colours under any Claude Code theme, their text and
  layout as Claude Code's, from pictures of Claude Code's own: in the full view (ctrl+o, in the fullscreen layout)
  each call's row (`● Bash(python --version)`, `● Search(pattern: "beta")`, its bullet in the palette's green, or red
  for a call that failed) and the result under it after `⎿` (a shell command's whole output, `Read 3 lines`,
  `Found 2 lines` and `Found 3 files` with what was found under them); in the folded view a fetch's
  `⎿  Received 577 bytes (200 OK)`; and the dim notices under the logo
  (`Using Opus 5.5 (from .claude\settings.json) · /model`). Only the `⎿`, the bullet, the notices and the folded lines
  take the palette's colours; the words Claude Code draws in the terminal's own colour stay in it. A call's row in the
  full view is the mod's only where the mod saw the folded line it belongs to, so the rows of an expanded group (under
  `--verbose`, which draw their results inline), a row drawn before its group or after a reload of the mod, a Read's
  or a fetch's row in the full view, a
  shell result with standard error or no output, a line wider than the window, one thing found, an error's text, the
  main screen's views and any result the mod does not know, and every one under `NO_COLOR`, stay Claude Code's, as do Claude's own replies, their markdown and code blocks, and the parts no mod can
  reach (the input box, dialogs, thinking, system and error rows, toasts and syntax colours).
- **Edit and Write diffs** are drawn by the mod from the patch the result carries, under any Claude Code theme: the
  line saying what changed (`Added 1 line, removed 1 line`), then each line with its number (a removed line's in the
  old file, the others' in the new) in the palette's dim grey, its text in the text colour on its line's fill, and the
  words that changed against the line it replaced on a word fill a step further from the background (none where the
  two lines are mostly different), with no syntax colour. A line wider than the window wraps inside its row, which
  starts 5 cells in and stops 7 short of the edge, as Claude Code's own diff. Every row of a long diff is drawn, with
  no fold, as Claude Code draws it (a 60-line Edit, all 123 rows, on 2.1.353). Hunks are parted by `...`,
  and `\ No newline at end of file` is drawn in the dim grey, not faint. A Write that made a file (Claude Code lists
  its lines), a result held for review, an empty patch, an error and any result of a shape the mod does not know stay
  Claude Code's, as does every diff under `NO_COLOR`.
- **Agents** get a row showing the agent type, its model and effort, what it's doing right now, how long it has been
  running and how many tokens it has used. On a narrow window the row stays one line: what it's doing is cut first,
  then left out, then the gap before the time narrows to one space, then the agent's name shortens with `…`, and
  only where even that is not enough does the token count drop, the name taking back the room that frees, in the
  transcript and the task list alike. Its icon and verb (`Running Subagent`, then `Ran Subagent`) are in the
  permission colour too, and an arrow (`→`) in the text colour follows the verb before the agent's name. The model and effort
  are drawn in the mod's own colours, as on its status bar and held still: Opus, Sonnet and Haiku each in a
  colour of its own, Fable's name bold in the bar's gold gradient, gold to amber along the name, its robot in the
  first letter's gold, the same running or finished and the same colours as the bar's on any background, Mythos in the text colour; each level in its own colour, the bolt before it too, with xhigh violet and its middle letter bold,
  and max a red bolt and letters in yellow and green by turns. Where words replace the icons, the `·` that stands for
  the bolt is in the text colour, in the transcript and the task list alike. The agent type is a chip
  of the colour the agent's definition sets (`color:` in its frontmatter: red, blue, green, yellow, purple, orange,
  pink or cyan): the name in black, a space each side, on a block of that colour, the same block on a dark or a light
  terminal, the colour Claude Code's own chip for that agent takes in the conversation (its dark theme's), so the
  agent rows match the agents the conversation names. An
  agent with none, or one the mod cannot read, a built-in one among them, keeps the name in the text colour, with no
  chip; so does every agent under `NO_COLOR`. The mod
  reads each definition once a session: the project's `.claude/agents` folder, then your own `~/.claude/agents`, and
  a plugin's agent in that plugin's folder, for any plugin but one with a hooks module of its own that Claude Code
  loads before the mod. It reads them when an agent starts, never while a row draws: a row of an agent the mod never
  saw start (after a reload) draws the name plain at first, and gets its chip a moment later, once the definition is
  read.
- **The task list** under the hint line draws each subagent as the same agent row, without the icon (Claude Code's
  bullet stands there) and headed `Subagent →` instead of the verb, running or finished, the whole of it in the text
  colour (`Subagent → <name>` under `NO_COLOR`), its time and tokens at the row's right edge, as a mod's row loses Claude Code's own right
  column. The bullets, their connectors and the `● main` line stay Claude Code's, as do a teammate's row and a row your
  settings hide. The row reads nothing from disk as it draws: an agent's chip is the colour already looked up, as in
  the transcript, so an agent the mod never saw start (after a reload) gets its chip once its definition is read.

Every colour the mod draws itself comes from one palette, worked out from the terminal background. Each starts as a
reference colour, one of the 68 colours Claude Code's dark theme draws (measured on Claude Code 2.1.352), or one of
the mod's own few, and colour correction moves it to the background: it keeps its hue and steps away from the
background in lightness, lighter on a dark background and darker on a light one (or lighter on a mid-grey where
darker cannot read), and is held between readable (4.5:1) and the contrast it has on dark; a colour no word is drawn
in, such as a meter's empty cells, keeps the contrast it has on dark. On a light background a coloured word takes the
lowest contrast of 7:1 or more and a mark (an icon, a card's border) of 4.5:1 or more, so each keeps as much of its
colour as it can. Claude orange is the one exception (the prompt card, Opus, the turn-end star, the bar's orange meter,
the welcome logo's mascot): its words and marks both take Anthropic's orange, `#d97757`, its hue and colour
held and its lightness lowered only to the lowest contrast of 4.5:1 or more, a darker terracotta; the light theme's
shimmer on it is the same orange at 7:1, a darker step, so the shimmer shows. An agent's chip is the one colour no background changes: its
black name is read against its block, not against the terminal. Dimmed words (the turn-end line's `Baked for`,
Claude Code's hint text on a hint line the mod draws, such as `(shift+tab to cycle)`, the shell count) are the palette's own grey, Claude Code's dim grey on dark, not Claude Code's dim. A diff's four
fills start as the dark theme's line and changed-word fills and take a rule of their own: the text reads on each at
4.5:1 or more, and each word fill stands further from the background than its line fill and at least 0.07 from it in
OKLab. On a light background they are the light generated theme's (below); on a dark one each is first moved by colour
correction, then the word fill darkened until the text reads on it and the line fill darkened until it is the darker
of the two and that step apart. On
`#0C0C0C`, the reference background, every colour is its reference colour, exactly the dark theme's. With `NO_COLOR`
set the mod draws no colour at all, its status bar included.

The mod finds the terminal background when the session starts, in this order:

1. `TERMINAL_BACKGROUND`, as `#rrggbb` or `rrggbb` in any case. Any terminal or app can set it, and it wins over the
   rest; a value of another form is passed over.
2. Windows Terminal's settings, unless `TERM_PROGRAM` is set (VS Code's terminal, an ssh session started from a
   Terminal tab). The mod finds the profile `WT_PROFILE_ID` names in the Stable, Preview and unpackaged Terminal's
   `settings.json` (comments, trailing commas and a UTF-8 byte order mark are fine) and layers it as Terminal does,
   setting by setting: the profile's own entry, then `profiles.defaults`, then for a fragment's profile (another app's,
   such as WSL's Ubuntu) the fragments' `updates` aimed at it and the fragment's own profile, read from the fragment
   folders under `%LOCALAPPDATA%` and `%ProgramData%` (`Microsoft\Windows Terminal\Fragments`). The first layer's
   `background` wins over any scheme; else the first layer's scheme; else Campbell, Terminal's default. A scheme is the
   settings file's, a fragment's or one Terminal bundles; a scheme name that matches none moves on down the layers. A
   fragment's profile whose fragment file is not found (a packaged app's), with no `background` in its entry or the
   defaults, and a scheme pair that follows Windows' light or dark mode, pass to the fallback. A profile no file lists
   (a tab Terminal opened for a bare command line, `wt claude.exe`, Terminal's Defaults profile) is drawn from
   `profiles.defaults`: their `background`, else their scheme, else Campbell. Terminal gives its generated profiles
   (Windows PowerShell, Command Prompt) the same GUID in Stable and Preview, so where two of the files hold the profile
   in different colours the mod cannot tell which Terminal draws the window and trusts neither: the fallback. The font
   (above) is found the same way.
3. The fallback, from Claude Code's theme: `#f6f5f3` for a `light` theme (`light`, `light-daltonized`,
   `light-ansi`), or a custom theme whose file says `"base": "light"` (a plugin's too, where the mod knows the
   plugin's folder, as below); `#0C0C0C` for any other, `auto` included. `/theme` tells the mod nothing, so a theme changed mid-session counts from the next session.

The mod watches Terminal's settings file: pick another scheme in Terminal and the mod draws in its colours at once,
with no restart. A settings file that goes missing or is half written leaves the colours as they were.

The plugin ships no theme file and works with whichever Claude Code theme you use: under the plain ones its prompt card
has no grey bar behind it. The theme to use is built-in `auto` (pick Auto in `/theme`): it follows each window's
background, so what the mod does not draw (dialogs, the input box, markdown, syntax colours) reads on it too. When a
session starts, the mod compares the kind of the theme Claude Code draws with the kind of the terminal background it
read (dark or light, the palette's rule): `dark`, `dark-daltonized` and `dark-ansi` are dark (and so is no theme
setting, which Claude Code draws dark), the `light` ones light, and a custom theme goes by its file's `base`, light for a
light base and dark for any other or none (Claude Code draws a base it does not know, `auto` among them, as dark). A
plugin's theme (`custom:<plugin>:<name>`) is read as `themes/<name>.json` under the plugin's folder, which Claude Code
names to the mod for every plugin that has no hooks module of its own (a themes-only one), whatever its order, and for
one that has a module only where Claude Code loads it after better-tui, naming none again later (2.1.353, observed:
agent-wiki `shared/notes/claude-code/2026-12-20-plugin-register-themes-only-2.1.353.md`). On a
mismatch the status bar shows one line once in the session, a row of its own above the bar for 15 seconds, in the
palette's text colour: `better-tui: This terminal is light but your theme is dark: pick Auto in /theme` (or `dark` and
`light` the other way round). It is the bar's own row, not one of Claude Code's toasts, as Claude Code draws a toast
in the theme's grey, which a mismatched theme leaves unreadable. Where Claude Code spares the status line one row only,
or a status line command of yours prints, the bar draws no theme hint. It changes no setting and writes no file. `auto` never gets it, and nor does a session whose background came from the fallback (step 3 above), a theme of a plugin
whose folder the mod was not told (one with a hooks module loaded before better-tui), a custom theme whose
file the mod cannot read, a session under `NO_COLOR`, or one no one sees (`claude -p`, the SDK). Claude Code fixes the theme it draws at a session's start, so the mod checks then alone, not when Terminal's
scheme changes mid-session.

As an optional extra, the mod writes two generated themes, `better-tui-dark` and `better-tui-light`, in the config
folder's `themes` (`CLAUDE_CONFIG_DIR`, else `~/.claude`): each the reference colours after colour correction for the
latest background of its kind, `base` dark or light, but for the conversation's agent chips, which keep the dark
theme's fills, the agent rows' own, on every background, and for the light one's changed-word fills in diffs, lightened
until the diff's text reads on them at 4.5:1, and the line fills around them, lightened where they need to be to stay
lighter than them and a visible step apart, on a grey light background too. A session writes only its own kind's, at its start and when the
background changes, and only when the file's text would change; never while it draws, and none under `NO_COLOR`. A
session that read no background (a headless `claude -p`, a terminal the mod cannot read) writes its fallback's kind
only where that file does not exist yet, and never overwrites one. `/theme` lists them as "better-tui dark" and "better-tui light";
the mod never sets the theme. To use one, pick "better-tui dark" on a dark terminal or
"better-tui light" on a light one (the files are written at a session's start, so they are listed from the next session
on); unlike `auto` it does not follow the window, so a session on the other kind of background gets the theme hint. A host app that runs Claude Code on the other kind of background picks the other for its sessions alone with
`--settings '{"theme":"custom:better-tui-light"}'` (`custom:better-tui-dark` for a dark one). A running session redraws
the moment the file its theme names changes, and a dark and a light session at once each keep their own. What a theme
cannot reach: syntax highlighting and markdown follow Claude Code's own colours for the theme's kind (its `base`), and
in the task list the `● main` line, the bullets and their connectors stay Claude Code's. The echo of a slash command
keeps Claude Code's own grey, which no mod can reach. If you use a generated theme, pick another (Auto) in `/theme`
before you uninstall better-tui:
nothing updates a generated theme afterwards, and a theme whose file is gone draws dark, with no error.

![A real session on a dark background: a prompt card timed 23:41, a folded `Read 1 file` line, a finished foreground `Ran Subagent → researcher` row with the researcher's name in black on a blue chip (Opus, high effort, done, 5s · 16k) and Claude Code's `Done (1 tool use · 16.2k tokens · 5s)` line under it, and the status bar below the prompt](images/session-cards.png)

A session like it on a light terminal, a One Half Light window (`#FAFAFA`), the mod drawing
for `#f6f5f3`:

![A session like it in a One Half Light window, #FAFAFA, the mod drawing for #f6f5f3: the prompt card, the `Read 1 file` folded line, the foreground `Ran Subagent → researcher` row with the researcher's name in black on a blue chip (Opus, high effort, done, 5s · 16k) and the `Done (1 tool use · 16.2k tokens · 5s)` line under it, and the status bar, each in colours worked out for the light background](images/session-cards-light.png)

The status bar in these two has no repo or branch, because the demo's folder is not a git repo.

## Update

You get a change only when a numbered release ships: the version in the plugin's manifest goes up with every change.
Claude Code does not update a third-party marketplace by itself until you turn that on.

Turn on auto-update for the marketplace: in Claude Code, `/plugin`, the Marketplaces tab, `rotemgrinhut`, then the
auto-update toggle. Or in `~/.claude/settings.json`:

```json
{
  "extraKnownMarketplaces": {
    "rotemgrinhut": {
      "source": { "source": "github", "repo": "Doofess/better-tui" },
      "autoUpdate": true
    }
  }
}
```

Claude Code then refreshes the marketplace and updates the plugin shortly after a session starts, and says
`Run /reload-plugins` when it has.

## Reference

### Status bar details

- The context meter's end is the auto-compact window minus 33k: 13k that Claude Code keeps free plus 20k reserved for the reply.
- Each meter has 8 cells: the filled part in the bright level colour, the rest in a dark shade of the same colour (the
  palette's tracks); its icon and numbers take that colour too.
- Separators, the other icons, the branch name and its arrow, and reset times are in the palette's text colour, so
  nothing on the line is grey. The branch's icon, and the word `Branch` where there is no icon, are the meters' yellow.
- Effort runs green, yellow, the bypass red, then xhigh and max as the `/effort` picker draws them, held still: xhigh in
  the violet of `accept edits` with its middle letter in a lighter violet, max a red bolt and letters in orange,
  yellow and green. Fable's name is a gold gradient, gold to amber from first letter to last, in five steps. No timer
  runs for any of them.
- The figures come from Claude Code: usage, cost and the plan windows from the session's usage, the model and its
  name from the session, the repo and branch from the working copy's origin remote, the compact window from the
  settings files and `CLAUDE_CODE_AUTO_COMPACT_WINDOW`, and the effort before the first request from the welcome logo's
  model line. The mod gathers them when the session starts, when usage moves, after each request and turn of the main
  loop, on `/effort` and `/model`, when the logo names a level, and once a minute while idle (the one timer, so the session time
  and reset times move), and keeps them in one small state value that the bar and the hint line both draw from.
- The pieces dropped on a narrow terminal go on the hint line from the bar's own layout at that width, worked out in
  memory, with the width of the mode label in front of the hint text read from Claude Code's live permission mode. Beside
  the plain hints (`? for shortcuts`, `(shift+tab to cycle)`), and beside a hint of only the background pill and the PR
  badge while Claude is idle, it draws the line itself, the pill as its own Button that runs `/tasks`, its words in
  the palette's `pill`, the dark theme's `background` cyan that Claude Code draws its pill in at rest (no inverse, no
  fill); beside any other
  hint it hands the pieces to Claude Code's `tail`, since a rewritten hint turns the engine's pills into dead text. In a
  GitHub repo the mod links the badge's number to the PR.
- Reset times and the session time leave out a zero hour count past a day: `5d`, not `5d0h`.
- Every colour of the bar and the cards comes from the mod's palette
  (`plugin/hooks/colour.ts`), built once for each terminal background `plugin/hooks/background.ts` finds (at the
  session's start and when Terminal's settings change; a draw only reads it) by colour correction (`correct`) from the
  reference colours (`REFERENCE_COLOURS`, the dark theme's 68 keys as measured on 2.1.352), each role named after the
  dark theme key whose colour it keeps on `#0C0C0C` (Opus `claude`, Sonnet `ide`, Haiku `planMode`, Mythos `text`;
  effort `success`, `warning`, `error`, xhigh `autoAccept`; the repo and session time `permission`, but for the Symbol
  icon `⚷` and `Repo →`, `text`; the branch's icon and `Branch` the meters' yellow; dimmed words `dim`, the theme's `inactive`), the meters' green and
  yellow, GitLab's orange, the idle background-tasks pill's `pill` (the dark theme's `background`, `#00cccc`), and
  the bar's still effects, from the
  retired `statusbar.py`'s colours (see [History](#history); xhigh's light `autoAcceptShimmer`, max's `rainbowRed` to `rainbowGreen`, Fable's
  gold in five stops `fableGold1` to `fableGold5`), roles of its own. On the agent rows xhigh keeps its middle letter
  bold, max is `warning` and `success` in turn, and Fable's name is the bar's gold in the same five stops, spread
  along the row's shorter name, the same running and finished. Each colour a definition's `color:` may set (read
  by `plugin/hooks/definitions.ts` once per agent type and kept for the newest thousand types) has a chip, `chipRed` to
  `chipCyan`, on which the agent's name is drawn in `chipText` (black): the conversation chip's colour, the dark
  theme's `<colour>_FOR_SUBAGENTS_ONLY` (Claude Code gives a mod no agent colour, so the mod quotes the measured
  table), lightened by lightness only where black would read on it below 4.5:1, which none does, the same on every
  background. On every background the palette's tests try (`#0C0C0C`,
  mid-grey, Solarized dark and light, `#f6f5f3`, white) each colour but a chip's reads at 4.5:1 or more (a coloured
  word on the light ones at 7:1, each of Fable's gold stops among them; the orange family, `ORANGE_FAMILY`, chosen by its keys, on a light background in
  Anthropic's orange's OKLCH hue and chroma, `#d97757`'s, its chroma giving way only where sRGB cannot hold it:
  `claude` at 4.5:1, `#b35536` on `#f6f5f3`, and the theme's `claudeShimmer` at 7:1, `#913616`), and no model's colour but Fable's sits within 0.05 in OKLab of an effort level's or
  another model's (on mid-grey, where readable leaves little colour, within 0.02); Fable's gold is held apart from the
  verb colour alone, its second stop all but medium effort's yellow, as on the bar. The Nerd Font icons depend on the
  Nerd Font's glyph widths, and the Symbol icons on the fonts the terminal falls back to (in Windows Terminal, Segoe UI
  Symbol for the ones Cascadia Mono or Consolas lack), so a different scheme or font gives a different screen.

## History

The mod grew up in [Doofess/claude-setup](https://github.com/Doofess/claude-setup), the owner's Claude Code setup,
until it moved here; each issue below is that repository's.

The first visual setup there (a custom theme, the readable-session mod, a Windows Terminal "Readable" scheme and an
older status line, `statusbar.py`) was retired on 2026-10-23 and rebuilt as the status bar and session-cards mod. Tag
`visual-v1` in Doofess/claude-setup holds the old version.

The status bar moved into the session-cards mod (spec Doofess/claude-setup#317, ADR 0002, 2026-12-14), so it follows
the terminal's background and works on a light one. The mod now draws the bar and the hint line's pieces from one
layout, finds the terminal background itself and works out every colour from it, and ships the `clear` and
`clear-light` themes. `statusbar.py`, its tests and its builder agent were retired. The docs' pictures were retaken
from real demo windows on a dark and a light background.

The mod became better-tui, a plugin of its own, on 2026-12-16 (spec Doofess/claude-setup#334, ADR 0003). Anyone
installed it with `claude plugin install better-tui --marketplace Doofess/claude-setup`, from claude-setup's
marketplace `rotemgrinhut`, and updates arrive as numbered releases (first 1.0.0). It recognises a Nerd Font from the
terminal's own font setting, so claude-setup's installer no longer needs a no-Nerd-Font switch, and it ships no themes.
The owner's PCs install it from the marketplace like any user. The mod's folder got its own README for people who
install it.

better-tui got one look on any terminal background on 2026-12-16 (spec Doofess/claude-setup#353, ADR 0004, better-tui
1.1.0). Every colour starts from the reference colours, the ones Claude Code's dark theme draws, and colour correction
moves each to the terminal's background. The mod writes two generated themes, `better-tui-dark` and
`better-tui-light`, for you to pick once in `/theme`; a host app picks the other with a `--settings` line. The task
list's agent rows are drawn as the transcript's agent rows. The mod never changes your settings, and this manual says to
pick another theme before uninstalling.

better-tui needs no setup (spec Doofess/claude-setup#409, ADR 0006, 2026-12-19, better-tui 1.2.0), so it can sit in
Anthropic's plugin directory: it never changes a setting silently and looks right under the font and theme you already
have. Where no Nerd Font is recognised, the status bar draws Symbol icons, which any font shows, and the branch is the
word label `Branch → <name>`; word labels use the arrow `→`. Colour correction moved from the generated themes to
redraws: the mod redraws the Edit and Write diff, the welcome logo in Claude orange, the other tool results, the
notices and the folded tool line in its own corrected colours, and the spinner stays Claude Code's. Where the theme's
kind does not match the terminal's background, one line suggests built-in `auto`, which the README and this manual now
recommend; the generated themes stay as an optional extra. claude-setup's installer no longer installs or updates
better-tui, installs the Nerd Font or sets a terminal font. The glossary names Symbol icons, Nerd Font icons and word
labels.

The docs' six pictures of the bar and the cards were retaken on better-tui 1.2.0 on 2026-12-20
(Doofess/claude-setup#456): the branch reads `Branch → main`, the 40-column bar keeps the branch and the whole context
meter, and the agent row reads `Ran Subagent →`.

better-tui moved to this repository on 2026-12-21 (spec Doofess/claude-setup#480, ADR 0007), with its history since it
became a mod, and the marketplace `rotemgrinhut` moved with it: a user adds it from `Doofess/better-tui`, and an
install copies only the plugin's folder, `plugin/`. Its first release here, 1.2.2, carries the fixes and polish built
on claude-setup's `better-tui-next` branch: a separator `│` between the repo and the branch, and the branch's icon back
(Doofess/claude-setup#466); Fable's agent rows in the bar's gold gradient (Doofess/claude-setup#467); the effort Claude
Code really uses before the first turn, read from the welcome logo (Doofess/claude-setup#472); Claude Code 2.1.353
declared as the minimum version (Doofess/claude-setup#477); refactors left by the review of
Doofess/claude-setup#409 (Doofess/claude-setup#451); and the bar and agent-row pictures retaken for it
(Doofess/claude-setup#475).
