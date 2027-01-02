# better-tui

A Claude Code mod that draws a status bar and session cards, so a long session is easier to scan and looks the same on any terminal background.

## Language

### The mod

**Mod**:
An add-on that changes Claude Code's own interface through its mod API.
_Avoid_: plugin (a mod is loaded as one, but most plugins change no interface)

**better-tui**:
The mod that makes a long session easier to scan and look the same on any terminal background: the status bar, the session cards (prompt cards, command cards, tool rows, agent rows and turn-end lines), and the generated theme. Anyone installs it from the marketplace.
_Avoid_: session-cards mod (its name before its first release), session mod, readable-session (its retired predecessor)

**Marketplace**:
This repo's plugin catalogue, `rotemgrinhut`, from which anyone installs better-tui with Claude Code's own plugin commands, with no clone or installer. It lists better-tui alone.
_Avoid_: store, registry

**Release**:
A numbered version of better-tui, set in its plugin manifest. Users get a change only through a release; ADR 0003 says which changes make one.
_Avoid_: build, deploy

### The screen

**Conversation**:
One exchange with Claude, with its own context, cost and running time, held inside a session, which is one run of Claude Code from its start to its exit. A session can hold several, one after another: `/clear` begins an empty one, `/resume` takes up an earlier one and `/branch` goes on in a copy, each replacing the last without a new session.
_Avoid_: session (the run it is held in), chat

**Status bar**:
The two rows along the bottom of Claude Code, the top row and the second row, that show where you are, who is working, how full the context is, how long the prompt cache still lives, how much plan is used, and what the conversation has cost and how long it has run.
_Avoid_: status line (Claude Code's name for the slot the status bar fills), statusline

**Piece**:
One item on the status bar, such as the repo, the branch, the model with its effort, a meter or the cost. The model's name never has a `(…)` at its end: `Fable 5.2 (1M context)` is drawn as `Fable 5.2`.

**Meter**:
A gauge on the status bar whose five blocks fill, and turn from green through yellow and orange to red, as its quantity grows; the cache meter's empty, and turn the same way, as its time runs out. It says the percentage where full and empty blocks look the same, with no colour, and in the blocks' stead where it has none: on the second row with no meter above it to stand under, and in the grey of Claude Code's own hint line.
_Avoid_: bar, progress bar

**Context meter**:
The meter for how full the conversation's context is, full at the auto-compact point, or at the end of the model's window where auto-compact is off; an arrow leads from it to the tokens used and that limit. In a window with no room for the model on the top row it gives up the limit, then the tokens, for the branch, or outside a repo for the session time.
_Avoid_: ctx bar

**Cache meter**:
The meter for how much of the prompt cache's life is left, full right after a response and empty once the cache has expired; it always says the percentage, and the time until it expires follows it. It stands on the second row, under the context meter unless a plan meter has that place or what the row opens with leaves no cells there for its name, but never while the model, or a plan meter that Claude Code reports, has no room on either row, nor where it would leave the two plan meters no blocks to stand under. Its name, `Cache`, stands after its icon wherever it is drawn: where the room is short its time goes first, then its blocks, then the whole meter, so the shortest is `↻ Cache 62%`.
_Avoid_: cache bar, warmth, TTL meter

**Auto-compact point**:
The context size at which Claude Code compacts the conversation by itself, where the context meter is full; there is none where auto-compact is off.

**Plan meters**:
The 5-hour and 7-day meters: how much of the subscription's two usage windows is used, each followed by its reset time, the 5-hour one always left of the 7-day one. On a second row too short for that, one stands without its icon, or else without its blocks and its reset time, before it goes.
_Avoid_: usage bars, rate limits

**Reset time**:
How long until a plan meter's window starts again.

**Top row**:
The status bar's upper line, with the context meter, and every other piece but the cache meter and the cost as long as the window has room for it. Where the room is short the repo gives way before any meter leaves, in whole steps: `owner/name`, the name, then its host's icon alone, or the word `Git` in the host's colour where no Nerd Font is recognised. That last step stays at every width, but in a window too narrow for it and the context meter's blocks together, and it is the only one while the model is off this line. The branch never moves to the second row: its end is cut, the context meter gives up its limit and its tokens, the session time moves, and the branch goes only where its first letter has no room.

**Second row**:
The status bar's lower line, drawn on the hint line: the cache meter, the cost, and the pieces a narrow window dropped from the top row, never the repo or the branch. A meter's blocks stand right under a meter's blocks of the top row, and the place under the context meter's stays empty only where no plan meter fits there, or where one has to give up its icon there and not under another meter's, or where the cache meter has room on the row only with the 7-day meter under the 5-hour one: with both plan meters on this row one of them takes it; where the 5-hour one is still on the top row, the cache meter does, if the 7-day one has room under the 5-hour one; and where Claude Code reports one plan meter alone, the cache meter does, the plan meter on its left, or on its right where only that has room, and with room for neither the plan meter keeps it. The cost and the session time are a pair: wherever the session time is on the top row, the cost stands right under it, its place kept before any other piece's. Every other piece lines up with the top row where the cells for it are blank: its icon under an icon or an arrow, its text under what follows that, as the model's name under the tokens the context meter gives; and the cache meter's percentage, after its blocks, stands under what the meter above says after its arrow. Where the model has no room on either row, neither the effort nor a meter stands here in its stead. Where the room is short otherwise the effort gives way before any meter, after the cache meter's time, and the cache meter before a plan meter, and a long name of the model is cut before the model or a plan meter goes. The cache meter's name never goes without it, and costs neither the model nor a plan meter its place, nor a plan meter its time or its blocks.
_Avoid_: overflow row

**Hint line**:
Claude Code's own row under the status bar, with the permission mode, the hints and the pills.

**Hint**:
A part of the hint line that only names a key or a command, such as `(shift+tab to cycle)`, `esc to interrupt`, `? for shortcuts` or `/tasks to see subagents`, or that shows for a few seconds that background sessions are done (`← 2 done`). None stands on a hint line that holds the second row, but beside a `$ 0.00` alone, or while a pill is selected or shell mode is on, when Claude Code draws the line itself.
_Avoid_: calling the permission mode, the shield, a pill, the PR badge or the waiting count a hint

**Waiting count**:
The part of the hint line that says how many background sessions, in any folder, wait for you to answer: `← 1 agent`, `← 2 agents`. On a hint line that holds the second row it stands behind the pill and the PR badge, only where the cells there are blank and no piece is missing from the status bar, so it costs no piece its place or its form; else it goes, whole.
_Avoid_: agent count (it counts no subagent, and no session that works or is done)

**PR badge**:
The number of the branch's open pull request on GitHub, or merge request on GitLab, on the hint line. On one that holds the second row it is a web link with the look one has on a tool row, the web icon and `#12` or `!12`, all of it the link. It stands in the cells of Claude Code's own `PR #12`, so no piece of the status bar moves or goes for it, and its icon and its number never go. Where the repo is not known, or the terminal shows no links, it is no link and reads `PR #12` or `MR !12`, and on a hint line of Claude Code's own it is Claude Code's.
_Avoid_: PR link (a link to a pull request in the transcript)

**Pill**:
A label on the hint line for background work, such as `1 shell`, that opens the task list when clicked. On a hint line that holds the second row it is plain text while a turn runs, and clickable again once Claude is idle.

**Task list**:
Claude Code's list under the hint line of the main session and its background agents.
_Avoid_: background-tasks list, agent list

**Theme**:
The Claude Code theme a session draws its own text in; built-in Auto follows the terminal and is the one better-tui recommends.
_Avoid_: colour scheme (that is the terminal's), palette (that is the mod's)

**Reference colours**:
The colours Claude Code's dark theme draws, as on the reference background #0C0C0C; every colour better-tui draws or writes starts from them or from one of its own, but for a few that are Claude Code's own: the blue of a web link, the terminal's own, and, in the theme the session has, in Claude's replies the blue of a link that Claude Code draws, as in a long table, the colour of inline code and the bullet; and the dot of a notice and of the result of a question.
_Avoid_: base colours (a theme's base is something else), default colours

**Colour correction**:
Moving a reference colour to the current terminal background so it keeps its hue and its contrast; on the reference background it changes nothing.
_Avoid_: colour mapping, recolouring

**Generated theme**:
One of the two Claude Code themes better-tui writes from the reference colours, one for dark terminal backgrounds and one for light, both there from the first session on, each for the latest background of its kind that a session read (until one did, for #0C0C0C or #F6F5F3); an optional extra a user may pick, as better-tui colour-corrects without it.
_Avoid_: better-tui theme, custom theme (any user can write one)

**Palette**:
The reference colours after colour correction, which better-tui draws its own rows in.
_Avoid_: theme, colour scheme

**Code kind**:
What a run of characters in a line of code is, by which it gets its colour: keyword, declaration (a word that declares, such as `const`, `fn`, `def` or `class`, which Claude Code gives a colour of its own on dark), parameter, builtin (types and functions with it), string, number (literals such as `true` with it) or comment. What is none of them is plain. The diff better-tui draws has its code in these colours, in the whole diff or in none of it, and so has its preview of a new file.
_Avoid_: token type, scope (highlight.js's own word for its finer kinds), syntax class

**Preview**:
The lines of a new file under its heading (`Wrote 40 lines`, or `Wrote 40 lines to ▤ job.ts` where the tool row above does not show the file's name whole), numbered: the first ten rows, then `… +30 lines`, or all of them unfolded (ctrl+o). On a light background better-tui draws it, row for row as Claude Code does and with the code in the owner's colours; on a dark one, and for a file it does not read, has nothing to colour in or that is too long, it is Claude Code's own.
_Avoid_: listing, snippet, code block (a reply's)

**Colour scheme**:
The terminal's 16 colours.
_Avoid_: theme (that is Claude Code's)

**Terminal background**:
The colour behind the terminal's text; colour correction moves every reference colour to it, so the mod reads on any background.
_Avoid_: theme, colour scheme

### Session cards

**Prompt card**:
One of the user's prompts, drawn as a coloured card headed with the time it was sent. A file it names is a file link, or a file that runs, in the look of a tool row, and the rest is as it was typed. The look never adds a row to the card: where a row has no room for it the names give way as in a command card.

**Command card**:
A slash command's output, drawn as a violet card of its own, headed by the command as it was run. A file named in the command's arguments, or in an output of plain text, an error among them (`Conversation exported to: ▤ out.txt`), is a file link, or a file that runs, in the look of a tool row; any other output is drawn by Claude Code. The look never adds a row to the card: where a row has no room for it the names give up their blanks first, then their icons, a file that runs its own too, and never a word, the link or the colour.

**Tool row**:
A tool call shrunk to one short row: an icon and a few words. The icon and the verb, in bold, are in the text colour, white on dark and black on light. The file icon stands before every file's name, linked or not. What can be clicked stands with its icon over a solid line, all of it the link: a file link on a soft blue fill with a blank at each end, a web link in the plain blue of Claude Code's own links, with no fill; a file that runs is amber on dark and green on light, with no fill and no line. In a narrow row a file link's two blanks go first, then the icon; a name that does not fit whole is no link, and a file's is cut short with its icon before it. A file's path stands from the project's folder (`docs/notes.txt`), from the home folder after a `~` (`~\AppData\Local\Temp\notes.txt`), or else as given, as on an agent row and among the changed files. In a question of Claude's and in the description of a shell command each file named has that look where it stands in the words; a command itself is never read for names. Under NO_COLOR the line alone marks a link.

**Changed files**:
The files a shell command created, updated or deleted, which Claude Code lists under the command's output: up to five of them each over its diff, `Updated ▤ config.json +3 -1`, a long diff folded after 40 lines, then how many more there are, three of those by name (`▤ old.png (deleted)`), a sentence where a git step in the command, such as `git pull`, may have made the changes, with no diff under any file then, and under the first such list of a session a note on where it comes from. better-tui draws them in Claude Code's words and places, a name as on a tool row, one of a deleted file plain after its icon, and the diffs its own. A list Claude Code only counts or says it has no diff of, one better-tui does not know the drawing of, as after some git steps (`git rm a.txt`), and any in the full view (ctrl+o) or under NO_COLOR is Claude Code's own, whole.
_Avoid_: edited files (an Edit's), file changes

**File link**:
A file's path, or in one of Claude's replies the description Claude gave it, that opens the file when clicked, an icon before it: on a tool row, in a prompt card, among the changed files, on an agent row, in the notice of an agent or a background command, in a question of Claude's and its answer, in a shell command's description, in a command card, in the heading over a new file's lines where the tool row above does not show the name whole (`Wrote 2 lines to ▤ todo.txt`) and in a reply's paragraphs, headings, lists, quotes and short tables on a soft fill over a solid line, and in the blocks of a reply that Claude Code draws (a long table) in the blue of its own links, with no icon in a table it would cut at the window's edge with the icons. A label that reads as another path than the file's, or is another file's name, has the file's path beside it: `old.ts (▤ src/bar.ts)`. Only a file that exists gets one, and never one that runs: any where a tool row, backticks or a link names it, and in plain text, a prompt's too, one whose name reads as a path, as `LICENSE` or `notes` may be any word there. Where no one says which folder a name is of, as in the notice of a command in a conversation that was resumed, or in a shell command's description there once an earlier command may have moved the shell, a relative one has the file icon alone and is no link. In a notice and in the answer to a question, as in a prompt card and a command card, a nearly full row keeps its words: the link there gives up the blanks of its fill, then its icon, and stays a link. On a Mac a notice and the result of a question are Claude Code's own, with none. In a prompt an `@` stands before the link, and a name with blanks is one in quotes.
_Avoid_: path link

**File that runs**:
A file that a click would run, install or mount and not show, such as `setup.exe`, `install.bat` or a disk image, told by its name's ending; a script such as `app.js` too, unless the PC is known to open it in an editor, and on a Mac a file whose name has no ending (`tool`, `python3.12`), which may be a program. One named in text is highlighted alone, and only where it exists: the file icon, where a file link there has one, and its name with no link, in the blocks of a reply that Claude Code draws in the colour of inline code, and everywhere else, a reply's paragraphs, headings, lists, quotes and short tables among it, in a tool row's colour, amber on a dark background and green on a light one. So is one that a Write made, in the heading over its lines where that names it, in the tool row's colour: `Wrote 2 lines to ▤ install.bat`. A link Claude wrote to one, there or not, loses the link and keeps its text, and one's `file://` address reads as its path. So do a link and an address that lead to a network or device path (`\\server\share`, `COM1`), with no icon.
_Avoid_: executable (an installer or a shortcut is none), unsafe file

**Web link**:
A web page's address, or the label Claude gave it, that opens the page when clicked, an icon before it: in the plain blue of Claude Code's own links, the terminal's bright blue on a dark background and its blue on a light one, over a solid line, with no fill and no blank of its own at its ends, so that it stands in a sentence as any word does. In the blocks of a reply that Claude Code draws it is Claude Code's, as a file link is there.
_Avoid_: URL, external link

**Short address**:
How a web link with no label of its own reads on screen while it opens the whole address: `better-tui#55` for a GitHub issue or pull request, `tool#12` for a GitLab issue and `tool!12` for a merge request, `code.claude.com/…/hooks.md` for a long address. GitLab's hold on gitlab.com and on the server of the session's own GitLab remote; on any other server the address keeps its host in sight.
_Avoid_: short URL, short link (services that redirect)

**Reply piece**:
A stretch of the text in one of Claude's replies as the screen shows it: text in one style, a link with its label and where it leads, or a file that runs (`Piece` in `plugin/hooks/pieces.ts`). A reply is read as its blocks (a paragraph, a heading, a list, a quote, a table, code), and the text in each as reply pieces. The plugin draws a paragraph, a heading, a list, a quote or a short table that holds a link or a file that runs from its reply pieces; every other block is Claude Code's to draw, one whose reply pieces cannot be told exactly among them, and a whole list, quote or table with one such text in it.
_Avoid_: piece (an item of the status bar), span (what one is drawn as: a stretch in one look, its icon and blanks in it, of which a link over two lines has several), token (a word or a blank, by which the plugin breaks a text into rows), segment

**Short table**:
A table in one of Claude's replies that fits the window as a table, by Claude Code's own rule: every word in its column and no cell over four rows. A `|` in code or behind a `\` ends no cell, and lines with more cells in a row than in the head, blank ones at its end aside, are text and no table. better-tui draws a short one that holds a link or a file that runs, if it is still short with the fill of its file links. Any other is a long table, which Claude Code may draw as a list, a record for each row, or cut at the window's edge with a `…`, and it is always Claude Code's, as is one where it is not known how it splits a row, such as one with a backtick that has no end. In one it would cut with the icons before the names, the names have none, and a label that names its file is as short as Claude wrote it.
_Avoid_: small table, narrow table

**Test link**:
The link of no height better-tui has Claude Code draw above the prompt and measures, to learn whether the terminal shows links.
_Avoid_: hyperlink check, probe

**Full view**:
Claude Code's detailed transcript, opened with ctrl+o, where each tool call is a row of its own with its result under it.
_Avoid_: detailed view, ctrl+o view

**Folded line**:
The one dim line Claude Code draws in place of a finished run of tool calls, counting them (`Read 2 files`, `Ran 1 shell command`).
_Avoid_: count line, group line, summary line

**Call row**:
A tool call's own row in the full view: its bullet, the tool's name and its input (`● Bash(python --version)`).
_Avoid_: tool row, which is the main transcript's one-row call

**Theme hint**:
better-tui's one line on the status bar, shown when the theme is of the other kind from the terminal's background, recommending `auto`.
_Avoid_: the hint, theme warning; not the hint line, which is Claude Code's

**Symbol icons**:
The icons better-tui draws from ordinary Unicode symbols, which any font shows, on the status bar, the session cards, the hint line and the links in Claude's replies where no Nerd Font is recognised (`▲` on a prompt card, `⌘` on a command card, `☍` for the branch). The terminal of VS Code, Cursor and Devin Desktop on Windows has its own variant, with stand-ins for the symbols it squeezes (`❖` on a command card).
_Avoid_: Unicode set, plain icons

**Nerd Font icons**:
The richer icon set, drawn where a Nerd Font is recognised.
_Avoid_: NF icons, glyphs

**Word labels**:
A word with a joined arrow (`Branch →`, `Repo →`), the fallback where no icon can be drawn safely: on the status bar, where neither a Nerd Font icon nor a Symbol icon (`⚷`, `☍`) can be, `Repo →  owner/name │ Branch →  main`.

**Agent row**:
A subagent's row, drawn in the transcript and the task list: its head (its state in the transcript, the word `Subagent` in the task list), its agent chip, model and effort, what it is doing, how long it has run and the tokens it has used. The transcript's icon and state are in the text colour, as a tool row's icon and verb are. The file it works on, and one its description names, is a file link, or a file that runs, in the look of a tool row, from the agent's own folder; where that folder is not known a relative name has the file icon alone, and no link.

**Agent chip**:
An agent's name in black on a block of its colour, the colour the conversation's own chip for that agent takes.

**Turn-end line**:
The coloured line that closes each turn, with how long the turn took and when it finished.

### Building it

The terms this repo shares with Doofess/claude-setup, in the same meaning, and two of its own: the burst and the guard.

**Engine**:
Claude Code itself, as the program this mod builds on and probes.
_Avoid_: harness, client

**Live check**:
Proof on the real thing, a Claude Code or Windows Terminal window or this PC after an install, that a change looks and works as intended.
_Avoid_: smoke test, manual test

**Demo window**:
The separate Claude Code window a live check of Claude Code starts, captures and closes, on the user's desktop or, for the kinds of capture proven to look the same there, on a hidden one; never the user's own session.

**Burst**:
Several frames of the demo window taken a set time apart, during a running turn, so a live check can see an animation (a shimmer, a spinner word).
_Avoid_: sequence, video

**Pre-merge review**:
The one round of review every pull request gets before it merges: Claude Code's built-in code review at high effort and Matt's code review, side by side on the same commit, with every finding checked against the code.
_Avoid_: PR review, code review (each names one of the two reviews it runs)

**Machine-wide lock**:
The one lock on a PC that a merge to main, an install and a live-check capture each run under, so that no two of them, from any lead session, overlap.
_Avoid_: merge lock, install lock, global lock

**Team lead**:
The main agent of a session, which aligns with the user, plans, hands the building to subagents and remembers what each one taught it; in a project with a lead agent, that agent plays it. Short form: the lead.
_Avoid_: orchestrator, coordinator, chief of staff (the skill it loads)

**Lead name**:
The name a lead session gets when it starts, `<project>-lead-<name>` in lowercase letters, digits and hyphens, which also names its live-check scratch folder and its wiki worktree.
_Avoid_: session name, tab name

**Spec**:
An issue that describes a whole piece of work (the problem, the solution, the user stories and the decisions) and is split into tickets.
_Avoid_: PRD, plan

**Ticket**:
An issue under a spec, small enough for one agent to build; tickets with no open blocker can run at the same time.
_Avoid_: task, story

**Integration branch**:
The branch a spec's tickets merge into, so that work built in parallel comes together before one pull request takes it to main; it is checked out in its integration worktree.
_Avoid_: feature branch

**Roster**:
The subagents made for one project, each defined for a job that recurs in its history.
_Avoid_: team, agent pool

**Builder**:
A roster agent that changes the repo for one ticket, test first, in a worktree of its own.

**Scout**:
A read-only roster agent that finds facts about the engine and keeps its notes outside the repo.

**Verifier**:
A roster agent that checks work rather than writing it: a live check of the plugin in a demo window, and the docs pictures taken the same way.

**Merger**:
The roster agent that brings finished tickets into the integration branch, working in its integration worktree.

**Guard**:
A check on a roster agent's tool calls that refuses what its role must not do, says why, and refuses whenever it cannot run; it catches honest mistakes, not a command written to slip past it. The edit check sits beside the guards but only advises: it hands back findings on an edit, and on a file the builder changed by script, and never refuses either.
_Avoid_: hook (what it runs as), gate (the merge check)

**DevOps manifest**:
One file in a project's repo that lists every feature with its lifecycle status (planned, being built, shipped, being removed, removed), any spec tied to it, owning area, what it does, where it was decided and what replaces it, in an industry-standard format the project settles by research; every session reads it before proposing or changing a feature, grilling or briefing, and the workflow keeps it current.
_Avoid_: feature list, roadmap (the manifest records each feature's state, not the plan), glossary (that holds words; the manifest uses them as feature names)
