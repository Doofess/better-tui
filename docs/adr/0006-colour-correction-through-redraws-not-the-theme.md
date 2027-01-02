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
colour, white on dark and black on light, no longer in the lavender (`permission`), which on dark stood too near the
blue of the link beside it (the owner's Q202 of 2026-12-30, Doofess/better-tui#108). The lavender stays for a command's
card. A failed row's `✗` stays in the error colour.

Update (2026-12-30): a link on a tool row no longer has the blue of Claude Code's own (the owner's Q206 to Q208 of
2026-12-30, Doofess/better-tui#112). It stands with its icon on a soft fill, over a solid line in place of the dots Windows
Terminal draws under a link, and a file that runs is amber on dark and green on light. The owner picked the colours on
two backgrounds, #0C0C0C and #FAFAFA, and on any other they are corrected as the rest, the text to 4.5:1 or more on its
fill, whatever Claude Code's theme. The heading the mod lays over Claude Code's (the first update above) now stands over
every new file, with a link to the file where a click opens it, as Claude Code's own white heading matched no tool row.
Such a file's stand-in path is its whole name, by which Claude Code may colour the preview (`CMakeLists.txt`). A new plan,
in the default plans folder or the one the `plansDirectory` setting names, keeps Claude Code's result, one of its own:
`/plan to preview` (2.1.358, observed). The links and the inline code in Claude's
replies keep Claude Code's colours: no mod can give them others short of drawing the whole reply (since 2027-01-01, the
block they stand in: the update on Doofess/better-tui#131 below).

Update (2026-12-31): the diff the mod draws has fills of its own, softer than Claude Code's, so that code can be coloured
on them (the owner's Q203 of 2026-12-30 on Doofess/better-tui#105, built in Doofess/better-tui#115). The owner picked the
four fills on `#0C0C0C` and `#FAFAFA`. The colours of code are those of Claude Code's own previews on the first (2.1.358,
seven kinds) and the owner's on the second (his Q201 there), where a declaration takes the keyword's and a parameter
plain text's. On any other background a fill keeps the contrast it has there, and gives way where the background is
greyer: a changed word's until plain text reads on it at 6.4:1 on dark and 7.6:1 on light, not 4.5:1, as at 4.5:1 every
colour of code would turn as white or as black as the text; a line's until it is in sight on the background and the word
on it. A colour of code stays as picked wherever it reads at 4.5:1 on what it stands on, and else moves no further than
that takes. What it cannot give: on a bare mid-tone background, where plain text itself reads at about 6:1 or less
(`#636363`, `#808080`), the colours read but crowd together, as readable comes first; on the diff's fills they stand
apart there too. The generated themes keep the dark theme's fills,
so Claude Code's own diffs do not change, and the two now differ on every background.

Update (2026-12-31): the code in the diff the mod draws is in the colours of its kinds (the owner's Q203 and Q211 on
Doofess/better-tui#105, built in Doofess/better-tui#118; ADR 0009 says what reads it), each on what it stands on: the
background, a line's fill or a changed word's. The old side of each hunk and the new are read apart, and an unchanged line
is as the new side reads it. The code is coloured in the whole diff or in none of it, never up to some row. It stays in
one colour, as before, in a file of a kind the mod does not know; where its hunks' two sides come to more than the reader
takes for one text, as a drawing waits for it (0.1 s for 1,000 lines, and at most about 1 s for the slowest text found);
and where its pieces are more than Claude Code takes: it refuses a tree of more than 20,000 nodes, shows the user an error
line and draws its own diff (2.1.358, observed). By the two bounds a diff of this repository's code is coloured up to
about 900 rows, fewer where lines are long. In one colour a diff reaches the second at about 2,200 rows, fewer with changed
words, and is then left to Claude Code without a try, so the error line, which 1.2.15 showed there, is gone. A
diff of more than 99,900 characters is left to it too, its numbers and marks counted and a tab or a control character as it
is drawn, in colours or not: of a drawing of more than 100,000 Claude Code leaves out the end (2.1.358, observed). That is
about 1,500 rows of 60 characters. A new file's preview is held to the same two bounds (`plugin/hooks/limits.ts`).

Update (2026-12-31): on a light background the mod draws the preview of a new file too, its code in the owner's colours
(his Q201 and Q211 on Doofess/better-tui#105, built in Doofess/better-tui#120). On a dark one Claude Code's own stays, as its
colours there are the ones he likes. No mod can change the colours of Claude Code's preview, so the mod lays the whole of it
out itself, under the heading it draws already, by what was read from Claude Code's cells (2.1.358, `tests/preview-cells.mjs`),
to be read again after each engine update: the number, the row a long line breaks at, the fold and its count. All stands
where Claude Code has it, and only the code's colours differ, and the grey of the line numbers: Claude Code draws those in
the terminal's own colour, faint, which no mod can, so they have the palette's dim grey. In a terminal that shows no links,
and for a file that has no address, where the heading was Claude Code's, the mod draws that too over its preview, in the same
words, the path bold.

A cell not known is no reason to leave a file to Claude Code: two new files one after the other in two styles of colour, with
nothing to say why, are worse than a line that breaks a cell elsewhere than there (the owner's ticket, 2026-12-31; until then
23 of this repository's 160 files of a known kind stayed for one at 130 columns, and 44 at 80). So the mod draws, by its own
count, the size a fold may add (`(~18 KB)`: by a rule that fits all 214 captured folds, though why is not known), a line that holds a
character of several parts (a joined emoji, a flag, a mark on a letter), and, on the main screen, a fold with both a size and
the key that shows the rest. Claude Code's preview stays for

- a file of a kind the mod does not know, and an empty one;
- one with nothing to colour in the rows that show, whose two previews look the same: of those 160 files 20, all Markdown;
- a window under 24 columns, where Claude Code's breaks its rows by another rule;
- a plan, and `NO_COLOR`;
- unfolded, a file of more code than the reader takes for one text (1,000 to 1,400 lines of this repository's code, more where
  lines are short; 10 of the 160) or whose pieces are more than Claude Code takes nodes for. Folded, its first rows are in
  colour.

Update (2026-12-31): a file named in the user's own prompt card has the look of a tool row's name (the owner's Q218 on
Doofess/better-tui#124, built in Doofess/better-tui#128), found by the rule replies have for a word outside backticks
(`plugin/hooks/names.ts`) and drawn in place in the text (`plugin/hooks/named.tsx`), the first of the texts that are to share
the two. The blanks the mod adds, at the ends of the fill and after the icon, are U+00A0, as Claude Code else parts the icon
from its name at a line's end (2.1.358, observed). What it costs: four cells more for each link, two for a file that runs, and
those blanks in a copied text. A card is drawn from the last answers and asks for its files once drawn, as a tool row does, so
a prompt never waits for a disk; it asks for 200 files at most. The names stay plain text under `NO_COLOR`, where the terminal
shows no links, past the 200, and in a prompt that would come to more than Claude Code draws (`plugin/hooks/limits.ts`).

Update (2027-01-01): more rows share the two (Doofess/better-tui#130).

- An agent's row, in the conversation and in the task list. The time and tokens keep their place, so its line gives up what a
  tool row does: the blanks of the fill, the icon, then the link and the name's end. A name is looked for in the agent's own
  folder, which may be a worktree, as the session's list of agents says it at each of its steps. Where that is not known the
  name has its icon alone, no link: the session's folder may hold another copy of the file. That a word names a file at all
  is then taken from the session's folder, as a worktree holds the same names.
- The row of a question Claude asked, `Asked you Keep README.md?`, a line of the same kind, from the session's folder.
- The notice of an agent or a background command that finished, waits, failed or was stopped. An agent's, and that of a
  command an agent ran, is read from the agent's own folder, as its row is. Whose command it was the mod hears as the notice
  is stored, and never in a conversation that was resumed: there a relative name has its icon alone, no link, in the notices
  of the session's own commands too.
- The result of Claude's questions, answered or refused. A refused call's result holds no question, so the mod keeps those of
  the call as its row is drawn.

The mod draws the last two (`plugin/hooks/claude-rows.tsx`) in Claude Code's words, marks and place, measured cell by cell
(2.1.358, observed: agent-wiki shared/notes/claude-code/
2027-01-01-how-claude-code-draws-question-answers-and-task-notices-2.1.358.md), and hands the text to Claude Code whole, which
breaks it by words as its own. It draws them only where they name a file, and leaves to Claude Code every shape not seen there,
several notices merged into one, a monitor's, a workflow's, and answers with notes, a time-out or another round; and both on a
Mac, as a reply's first block there, since its dot is likely not the `●` seen on Windows. The list of
agents started together (`5 background agents launched`) stays Claude Code's: it raises no event for the mod to answer
(2.1.358, observed in a conversation that was resumed).

The dot of those two is the one mark here not in the mod's palette. It has the theme's own colour (`success` and the like), as
the same rows with no file in them stay Claude Code's, and one conversation showed two greens. So on a theme of the wrong kind
it reads no better than theirs.

Update (2027-01-01): the files a shell command changed, which Claude Code lists under the command's output, are drawn by the
mod too, so that a file's name has one look (the same Q218, built in Doofess/better-tui#127): each name as on a tool row, over
the mod's own diff, in Claude Code's words and places as read from its cells (2.1.358), to be read again after each engine
update. `plugin/hooks/changes.ts` reads the result and `plugin/hooks/changed.tsx` draws it. What the command printed stays
Claude Code's: it is handed the result without the list, and nothing is asked of it for a command that printed nothing, which
it would then say in words. A long diff is folded after 40 lines, as Claude Code folds it there; one under an Edit is folded
by neither. Claude Code's note on where the list comes from stands under one result of a session: the first the mod draws
has it, for as long as the mod runs. A result left to Claude Code can have Claude Code's own beside it.

Under each result of a command with a git step that can move the working tree (`git pull`) Claude Code says that the changes
may be git's, and in the folded view leaves out every line of their diffs. So does the mod. Claude Code finds the step in the
command's text, which a result does not hold: the mod has it from the call's own row, or from the transcript where the result
is drawn first. How Claude Code reads the text is not known, only what it said of some seventy commands. So
`plugin/hooks/gitstep.ts` holds the forms seen, with what leaves a step what it is (`-q`, `-C x`), and the git commands
seen to have no sentence by their first words alone: what may follow them (`git log --oneline`) is taken to change nothing.

A list is the mod's or Claude Code's as a whole, never some files each, as one hook draws them all. Of the owner's own 1,885
results that name a file the mod draws over nine in ten. It stays Claude Code's

- where the command has a git step of any other form (`git rm`, `git worktree remove`), or the word `git` in a place Claude
  Code may read as a step or not (`$(git …)`, `bash -c "git …"`, a heredoc): 141 of them; where a `<<` is left that the mod
  reads no heredoc from, as of one whose end it does not find; and where no command is found for the call;
- where its cells for some part of it were not read: a list of names cut short (at 200), a diff not to be had while another
  command ran, a field of the result the mod does not know, and what says more than what was printed, as after a test run that
  failed;
- where it names no file: a git command it takes no diff of, one with no diff to be had, or none but another command's;
- where the diffs together are more than Claude Code takes in one drawing, which folded ones seldom are;
- in the full view (ctrl+o), and under `NO_COLOR`.

Update (2027-01-01): the mod reads a reply as blocks and pieces, to draw the blocks that hold a link itself
(Doofess/better-tui#124, built in Doofess/better-tui#129; the Markdown Claude Code is handed is the same to the byte). The pieces are read from that Markdown (`plugin/hooks/pieces.ts`), at the places it was changed at,
so there is one finding of links and not two. They say what Claude Code 2.1.358 was seen to draw, to be read again after each
engine update. What is not known to be drawn so is said for its block, which stays Claude Code's: a quote in a list, a block
that some readers end elsewhere, a text whose marks of emphasis cross or are left over, a web address in inline code or one
whose end is not plain, a link in a link's label, HTML with marks or links in it, a tab, a line that ends in a `\`, and a link
to a file that runs that the rewriting misses. The tests hold every block told to `marked`'s reading
(`tests/reply-pieces.test.mjs`), with no exceptions.

Update (2027-01-01, the same day): the mod draws the paragraphs and headings of a reply that hold a link or a file that runs,
their names in the look of a tool row's, and Claude Code every other block (Doofess/better-tui#131;
`plugin/hooks/parts.ts` says which, `plugin/hooks/reply.tsx` draws them). Of the ways tried, a cover over Claude Code's own
drawing garbles a reply wherever the two are not row for row the same, and redrawing every reply loses more (agent-wiki
`shared/notes/claude-code/2026-12-31-replies-drawn-by-the-plugin-to-the-cell-2.1.358.md`). So nothing lies over anything, and
Claude Code's blocks are its own: those before the first of the mod's as a row of its own (`next()`), the later ones in a
`Markdown` element, or as such a row too where the element would draw something else: a table that is long there, a line of
code that Claude Code cuts, and a link to anything but `https:`, `http:` or `file:`, as `vscode:` or `docs/`, which the
element draws as text (2.1.358, observed for `vscode:`: agent-wiki
`shared/notes/claude-code/2027-01-01-reply-dot-list-shapes-and-links-in-markdown-2.1.358.md`).

But for the names, the mod's blocks have Claude Code's cells (`tests/reply-parts.test.mjs`, held to `tests/reply-cells.json`).
Where a cell was not seen the block stays Claude Code's, with its blue links:

- the first block on a Mac, whose bullet is likely not the `●` seen on Windows;
- one with letters read from the right, as Hebrew, with a character no one sees, or with an address longer than a `Link` takes;
- a paragraph with no blank line between it and a fence below it, any block with none between it and a table or HTML (and
  a quote, until the update on Doofess/better-tui#132 below), a heading or a list with none below a fence, and one after a
  comment or HTML that may go on past a blank line;
- the whole reply for a screen reader, with `maxProseWidth` set, under `NO_COLOR`, where the terminal shows no links, for a
  summary, a block that goes on with a reply, and past what Claude Code takes of a mod (`plugin/hooks/limits.ts`);
- the whole reply too where it holds a tag that Claude Code is taken to hide in one, even in code: no mod's drawing hides it,
  and a pair of them may stand around several blocks. Its types say that it hides some, and not which; `<context>` and three
  more are those its binary has patterns for (2.1.358, read, not observed).

What it costs, in ctrl+o alone: a blank row more above a reply whose first block is the mod's (the owner's Q220), and one less
above such a row of Claude Code's own that stands after one of the mod's blocks: a long table, cut code, a link the element
would draw as text, or a block that cannot be told and may hold one of them. A copy of the mod's blocks, and of those after them,
holds their indent, and another plugin's `CodeBlock` hook is not asked for code in a `Markdown` element.

Update (2027-01-01, later that day): lists too (Doofess/better-tui#133). Each block the mod draws is now lines
(`plugin/hooks/lines.ts`), a list's each behind the indent and the mark of its item; code in an item is a `Markdown` element at
the reply's own edge, where Claude Code has it. A list is drawn whole or not at all, and every cell of one was seen, or is of
a kind that was: where one was not, the list stays Claude Code's. Of the 9,570 lists in the owner's replies that may hold a
name the mod drew 96 of 100 in a window of 130 columns when this was built, and since then also those with an item that goes
on with a text below a list in it and a blank line (1.5 of 100), and those that go on below code and a blank line, or below a
heading with a blank line or with a list (2 lists, as few are written so). What is left is mostly a text whose pieces cannot be
told, and:

- a quote, a table, HTML or a rule in an item, a heading below other blocks of one or too long for a row, and a list that
  starts an item;
- code or a heading in a list in another; and in an item code below a heading, a list or other code, a list below code with no
  blank line between them, and two lists side by side;
- a list counted from 0, one lettered past `z`, and a numbered one below the fourth level;
- a blank line after an empty item or a heading's, two after one that ends in code or a list, and a line that ends in blanks;
- a list with a paragraph right below it, and one that ends in a heading and has any block below it.

Of those, a list with a quote in an item has no pieces at all: some readers give what stands below such a quote to the item,
and some to the quote. What cannot be told goes to a row of Claude Code's own where its text may hold code, a table or a link
that a `Markdown` element draws otherwise.

Two things Claude Code adds to a text, the mod adds too, as seen in its cells and its binary (2.1.358; agent-wiki
`shared/notes/claude-code/2026-12-31-a-name-that-wraps-and-a-live-reply-drawn-by-the-plugin-2.1.358.md`): in an item the blank
before a word that reads as an item's number, as `3.`, is U+00A0, so that no row starts with it; and before a link to an artifact on
claude.ai stands `⧉`. The mod draws that mark before the link's fill, joined to it, where Claude Code has a blank a row may
end at. Which of the address patterns in the binary the mark goes by is not known, so a block with an address that only some
of them take, as one on another claude.ai host, stays Claude Code's.

Update (2027-01-01, after the lists): quotes and short tables too (Doofess/better-tui#132; `plugin/hooks/quotes.ts` and
`plugin/hooks/tables.ts`, held to cells of both in `tests/reply-cells.json`). What stands beside each row of one, a bar or the
blanks and borders, must be known, so the mod breaks their texts into rows itself (`plugin/hooks/breaks.ts`), by the rules seen
in Claude Code's own; any other text Claude Code breaks. A quote's bar is a grey of its own, as no mod can draw Claude Code's
faint one (the owner's Q218).

A table is measured twice. Where it fits as a table with its names as the mod draws them, two cells wider each for the blanks
of their fill, the mod draws it. Any other is Claude Code's, with the names of before and never wider ones, which could turn
it into a list: in a `Markdown` element where it is short with those, else as a row of its own (the owner's Q219). Of the 435
tables in the owner's replies that may hold a name the mod drew 81 of 100 in a window of 130 columns when this was built and
45 of 100 in one of 80; most of the rest are long (61 of 81 at 130 columns), and five at 130 are so only with the wider names.
Of 55 such quotes it drew 29 at first, and 53 once the shapes most of the others had were seen: one right below a paragraph, a
list beside a paragraph in one, and a row that is full to its last cell, after which the blank that is not shown takes a cell of
the next. What was not seen, and so stays Claude Code's:

- a table with no blank line between it and the block above or below, and a quote with none between it and a rule, HTML or a
  table;
- a quote right below a list, and that list: there Claude Code draws no bar on a row where a line goes on, and how wide such a
  row is was not seen;
- a quote that ends in a heading and has any block below it, and that block;
- in a quote: code, a table or a rule, any block but a paragraph below a heading, a heading below any other or below a blank
  line, two lists with a blank line between them, a quote below a blank line or with anything below it, a third quote in two
  others, and one in a quote that holds more than one paragraph;
- in a list in a quote: blank lines, an item that is empty, goes on over two lines or ends in a blank, one with a word that
  reads as an item's number in it, a numbered list in another, and one counted from 0;
- two blank lines in a quote, or one at its start or end;
- in either, a row that breaks where two blanks stand or a word is wider than it.

Of the two left of the 55, one has a list below a heading and more that was not seen, and one cannot be told. Where a table with a link to an artifact is
long with its names as the mod draws them, it is a row of Claude Code's own: whether a `Markdown` element draws the `⧉` in a
table was not seen.

Update (2027-01-01, later that day): the two places the release before had left plain (the owner's Q226;
Doofess/better-tui#136).

- The row of a shell command, `Ran Check README.md`, is a line as a question's is, read from the folder the command ran in,
  which a `cd` in one before it may have moved: the mod keeps the shell's folder as the call starts. An agent's command is read
  from the agent's folder: whose call it is the mod hears as the conversation keeps it. Of a conversation that was resumed, or
  from before a hot reload, it heard neither. The transcript then says which calls are the session's own, and not where they
  ran, so those are read from the folder the session started in up to the first command that may have moved the shell. Where
  the folder is not known, as after that one and for a call the transcript does not hold, a relative name has its icon alone.
  The description alone is read for names, as it is a sentence of Claude's, on an agent's row too: a word of a command, a
  pattern or what a command printed may look like a file and be none.
- The card of a slash command. Of its head the arguments are read (`/export out.txt`), not the command, which reads as a path
  from the drive. Of its output the mod draws plain text that names a file, `Conversation exported to: <path>`, in one row or
  in several, in Claude Code's words, mark and places, and an error in the theme's own red (2.1.358, observed: agent-wiki
  shared/notes/claude-code/2026-12-31-every-place-a-file-name-shows-2.1.358.md, its folded row 12, and
  2027-01-01-names-in-shell-descriptions-and-command-cards-2.1.358.md, "Claude Code's own cells in the card"). Claude Code
  reads an output as Markdown, so one in which that may change a character stays its own. So does one whose cells were not
  seen: one with a blank line or a line that starts or ends in a blank, and an error of several lines. So does what another
  plugin draws for its own command. The card has the rows it would have with its words alone, at every width: a name's icon
  and blanks take only the cells its own row has to spare, every name's blanks go before any icon, and one with room for
  neither is its word, still the link, or in the colour of a file that runs. So the mod works out where Claude Code breaks the
  head and the output, by the rule seen for the heading of a new file, and adds nothing in a row where that is not known (a
  tab) or that ends in a word cut in two (measured: the second note, "Fault: a card gains a row"). The blank a row breaks at
  goes to the next row once this one is full, so its cell is a name's too where the next row has one for it.

Update (2027-01-01, last): a new file's name stands once (Doofess/better-tui#135; the owner, on a picture of 1.2.16: a second
row with the same name is a waste). Its result says `Wrote 8 lines`, no more, where the tool row above it shows the name whole,
as a link or as a file that runs. The two are drawn by two hooks, neither of which sees the other's drawing, so the row leaves
the input it was drawn from, by the call's id, and the result works out from that, by the same code and the same lookups, what
the row shows at the width of the moment. That holds in a live session, in one that was resumed and after a hot reload, as each
draws its rows anew; a result drawn before its row is drawn again once the row is there. The result keeps the name

- where the row cuts it, or has it with no link: the file is gone, was not looked up yet, or the terminal shows no links;
- where the mod did not draw the row, as another plugin did;
- in the full view (ctrl+o), under every file's row: Claude Code's own, and the mod's, which it draws there for a file that runs;
- where the call gave a path from a folder the session was not started in, as the row may then name another file;
- under `NO_COLOR`, and for a plan, whose results are Claude Code's own;
- over Claude Code's preview, in a window so narrow that its own heading would take more rows than the words alone, and show:
  under 32 columns for a `.tsx`, and wider for a name Claude Code may colour by the whole of it: `CMakeLists.txt`, `Dockerfile`
  and `Makefile` with any ending of their own (`Dockerfile.dev`), `GNUmakefile`, and one of up to 33 characters with no ending.

For the last, the stand-in path Claude Code is handed is cut to the name's endings where the name is long (`_.test.tsx`), and to
`_` where it has none. Which names it colours a preview by, and not by their ending, was not seen, so those that may be such
stay whole; one longer than 33 characters with no ending is taken for none. So the preview now often stands a row higher than
Claude Code's, where that breaks a long path over two.

With it, a path outside the project reads the same on every row, the result's among them: from the home folder after a `~`,
whichever slashes Claude gave it, else as given. Claude Code writes the `~` in its own heading only for a path with Windows' own
slashes. A path in the project keeps the forward slashes it has on a tool row, and Windows' own in the result.

Update (2027-01-01, after that): the look adds no row to the other plain texts of several rows either, by the one rule the
command's card has had (`inItsRows` in `plugin/hooks/names.ts`; Doofess/better-tui#139): the prompt card, the notice of an
agent or a background command, whose time (`· 29s`) counts as the words it stands behind, and the answers to Claude's
questions. So in a nearly full row, and on a name that is on two, the four cells a link costs (the update on the prompt card)
are not spent. A line with a tab, or with a character no one sees, may be pasted into a prompt, and how many cells that takes is
not known: a tab leads to the next multiple of 8, as Claude Code draws it, or takes none, and the character is spelled out or
takes none. In such a line, of one row or more, a name has as much of its look as leaves every word on its row whichever of
these it is, in a command's card too, which had none there. To find that, the names of a line with no room for all are tried one
by one, up to a limit that only thousands of them in such lines reach (`TRIED_MAX`): past it they go without. Replies are not
part of it: a name in one can still add a row.

Update (2027-01-01, the pull request's number): on the status bar too a link has the transcript's look (the owner;
Doofess/better-tui#143). The number of a pull request or a merge request, a dim `PR`, a yellow mark and a white number until
then, is the web icon and `#12` or `!12` on the fill, over the line, drawn by the same code (`linkTree`). Two things differ
from a tool row's name. The icon never goes, as the owner asked for it. And the row's pieces are laid out after the cells of
Claude Code's `PR #12`, not after the fewer the icon and the number take: in a row a cell shorter in front the plan meters may
stand in other places, one of them without its blocks or its time (swept, 2027-01-01), and a new look may cost no piece
anything. So the cell is left blank, and the blanks at the fill's ends stand where two cells stay blank after the front with
them, as after a waiting count. Where the repo is not known the number is no link and stays as it was. So it does now in a terminal
that shows no links, as the transcript's pages do: Claude Code wrote the address after the number there, past the row's cells.

Update (2027-01-01, for 1.2.19): a long table is not cut because its names have icons (Doofess/better-tui#140). Claude Code's
own row keeps each column as wide as its longest word, and as its text where that is under 50 cells; where the columns do not
fit so, it draws the table wider than the window and ends each line with a `…` (2.1.358, observed: agent-wiki
`shared/notes/claude-code/2027-01-01-when-a-reply-table-is-cut-2.1.358.md`). An icon and its blank are two cells of a word, which
can take a table over that edge. So where a table with its icons would be cut (`isCut` in `plugin/hooks/tables.ts`, held to the
captured tables of `tests/reply-cells.json`), Claude Code is handed its names without them, each link still one, and under no
longer a label than Claude wrote where that names the file. It is then whole if the icons alone cut it, and loses no more than
it did if it is cut anyway. That is told of each table by itself, in a list too, at every draw, by the window of that draw, as
a resize has the same reply drawn again. By that rule, of the 1,170 tables in the owner's transcripts that can be told, with a
file taken to be at every path, 14 that are whole as Claude wrote them were cut with their names linked in a window of 80
columns, and 4 in one of 130; now none is.

- Where the text of a cell cannot be told, its Markdown counts for it, a link there as its label alone. Where a link may be to
  an artifact or not, before which Claude Code would draw a mark, the icons go: that is less to lose than the end of every row.
- A run of Chinese or Japanese, or of emoji, counts as one word, though Claude Code can break it: such a table may lose its
  icons for nothing (7 of the 1,253 tables of the note).
- A label that reads as another file's keeps the path beside it, `old.ts (src/bar.ts)`, in a table that is cut too: the link
  is to hide nothing, and that may still take such a table over the edge.
- In a quote Claude Code draws no table, and the names keep their icons, as do those in lines that a quote's text in a list
  goes on over. Right below a list's item, with no blank line between and left of its text, what looks like a table may be a
  table or the item's text, and the mod does not tell which: it is taken for a table, so a name in such a text may have no icon.

Update (2027-01-01, for 1.2.19): a table's rows are split as Claude Code splits them (Doofess/better-tui#145). Until then the
mod ended a cell at every `|` but `\|`, as `marked` does, and left out what a row had past its head's cells: a table with a `|`
in code lost the end of that row, or had it in the next column. Claude Code's rule (2.1.358, observed: agent-wiki
`shared/notes/claude-code/2027-01-01-pipes-in-a-reply-table-cells-2.1.358.md`) is now in one place, `rowOf` in
`plugin/hooks/markdown.ts`, which every reader of cells goes by, and apart from it in `tests/reply-tables.mjs`, by which the
tests judge. A `|` between two runs of as many backticks ends no cell, nor does `\|`; any other does, in a link's label or
address too. Lines with more cells in any row than in the head, blank ones at its end aside, or with another number of columns
under the head, are no table but text, and the names in them are as in any text. What follows from it:

- Where it was not seen how a row is split, the block is Claude Code's, and its names have no icons where it may be cut: a
  backtick that has no end in its row, one behind a `\` whose end has no `\` before it, three `\` before a `|`, blank cells in
  the head past the columns, and a second row under a head within lines that are text.
- No name may move a cell's end. In a row with such a backtick none that would bring or take a backtick behind it is linked, and
  none anywhere whose label would have one with no end. So such a name stays as Claude wrote it.
- A link to a file that runs goes behind such a backtick too, but its label is then a text, without the colour of code.
- In lines that only look like a table the mod puts no mark to keep them text. A `\` before the row under the head did that for
  a day: Claude Code drew it where code, a tag or a comment goes on over that row, and made one line of four. With a `|` or a
  line's end gone, such lines might be a table, or one line. So a link that is taken off there leaves its own words as Claude
  wrote them, each `|`, backtick and line's end in its place. Where its target holds a `|` or a line's end, or it has a title
  and its label a `|`, its address and its title stay too, as Claude Code draws them: `x (setup.exe) ("a|b")`. An address with
  no title is not drawn by Claude Code; where that holds the `|`, the mod writes it out, `x (my|setup.exe)`, as nothing else
  would keep it. A link parted from one in its label has its title once, at its end. Of its own the mod writes only a `\`
  before a mark of these words that would else be read as more than text, a bracket say, and a blank between two codes side
  by side whose backticks both have to stay. A link that stays is written anew only where its row and its lines are then split
  as they were.

Update (2027-01-02, for 1.2.19): a link to a page has the look of before 1.2.15 again (the owner, on a picture of `#817` on the
fill: "it's not what I meant to happen. The previous design for links is what I want specifically for links, which had no
background and was just blue with a continued underline"; Doofess/better-tui#150). It has no fill and the plain blue of Claude
Code's own links, `ansi256(12)` on a dark background and `ansi256(4)` on a light one, over the solid line, as Claude Code still
draws it in a long table. This goes for every page's link the mod draws: in a reply's paragraphs, headings, lists, quotes and
short tables, on a fetch's row and the pull request's number on the status bar. Files keep the fill. What follows from it:

- The blanks at the ends were the fill's, so a page's link has none, and a sentence has one blank before it and one after. It
  takes the cells Claude Code's own takes, so a table with no other names is the mod's wherever it is short, and the tests hold
  quotes and tables with links to a page to the captured cells, letter for letter.
- A paragraph, a heading, a list or a quote with such a link never takes a row more for it. A table too wide for its texts on one
  row gives each column a share by Claude Code's own rule, and two cells fewer in one column change all shares: of 4,572 drawn
  tables with a name, 30 that name files and pages both have another text break once more (and 222 have rows fewer), and 24 are
  Claude Code's now, as they are long by that rule, where more than 40 others became the mod's. None of the 240 that name pages
  alone has a row more.
- One place tells the two apart, by the address (`isPage` in `plugin/hooks/links.tsx`), for the look and for the blanks. A link
  that leads to neither, as Claude may write one (`docs/`, `vscode:`), keeps the look of a file's.
- The blue is the terminal's own, which no mod can read or correct, so how well it reads is up to the terminal's colours. It
  goes by the background, as all the mod draws, where 1.2.14 went by the kind of the theme first: with a theme of the wrong kind
  it is another blue than Claude Code's.
- On the status bar the number still stands in the cells of Claude Code's `PR #12`, and the rule on the blanks at its ends is
  gone with them. No piece moved.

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

- What a mod cannot draw stays theme-coloured: the input box, dialogs, thinking, system and error rows, toasts and the
  syntax colours outside the mod's diff and its preview of a new file. So does what it can draw but not whole, the spinner among it. Built-in `auto` reads well there
  whenever its kind matches the terminal.
- This supersedes ADR 0004's core, colour correction through a generated theme. The generated themes stay as an
  optional extra; whether to retire them is decided later.
- ADR 0004's other findings still hold: Claude Code's colours are quoted from one version and must be read again after
  each engine update.
