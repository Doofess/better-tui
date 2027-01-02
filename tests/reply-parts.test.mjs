// Which blocks of a reply the plugin draws and which stay Claude Code's (plugin/hooks/parts.ts, Doofess/better-tui#131), with
// the blank rows between them, and the lines of a list (plugin/hooks/lines.ts, Doofess/better-tui#133): spelled out, held to
// the cells Claude Code 2.1.358 was seen to draw (reply-cells.json), and over replies and lists drawn at random, at random
// widths and cut off anywhere. What it looks like is plugin/tests/drawn.test.tsx's.
//
// More of them, or others: `node tests/reply-parts.test.mjs --seed 2 --replies 50000`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { hooksOf } from "./plugin-source.mjs";
import { ICONS, repliesAt, worldOf } from "./replies.mjs";
import { faultsOfBlocks, piecesIn, shownBy, tokensOf } from "./reply-blocks.mjs";
import { drawAsked, drawnLikeTable, drawnList, drawnQuote, drawnReply, drawnTable, randomFrom, textOf, WORLDS } from "./reply-cases.mjs";
import { isUnsure, splitRow } from "./reply-tables.mjs";

const { seed, count } = drawAsked();

const hooks = hooksOf();
const [{ layoutOf }, { spansIn }, { blocksWith }, { blocksOf }, { cellsOf }] = await Promise.all(["parts.ts", "spans.ts","pieces.ts", "markdown.ts", "bar.ts"].map((file) => import(new URL(file, hooks).href)));
const { linkedReply } = await repliesAt();

/**
 * The rows Claude Code 2.1.358 drew for a reply in a window of so many columns (observed, dark, 2026-12-31: agent-wiki
 * shared/notes/claude-code/2026-12-31-replies-drawn-by-the-plugin-to-the-cell-2.1.358.md, and, where a reply is but marks and
 * letters, 2026-12-30-marked-version-and-images-in-replies-2.1.358.md): each its runs of one look, the
 * text, its marks (Bold, Italic, Underlined, Struck, Code's colour) and where it leads. The marks of a link's text are those
 * beside the link's own look.
 */
const CELLS = JSON.parse(readFileSync(join(import.meta.dirname, "reply-cells.json"), "utf8"));

/** A reply's parts at a width, and what they are of. */
async function laid(reply, { columns = 130, hasBullet = true, world = WORLDS.windows } = {}) {
  const { text: markdown, blocks: read } = await linkedReply(reply, world, columns);
  const blocks = read();
  return { markdown, blocks, parts: layoutOf({ markdown, blocks }, { columns, hasBullet, icons: ICONS }) };
}

/** What a part of the plugin's is, by its first line: `P`, `H`, `L`, `Q` and `T` a paragraph, a heading, a list, a quote and a table. */
const kindOf = ({ lines: [{ row, lead, marks }] }) => (row !== undefined ? (row[0].is === "bar" ? "Q" : "T") : lead !== "" ? "L" : marks.bold ? "H" : "P");

/** Parts in short: the plugin's by `kindOf`, `next` a row of Claude Code's own and `md` its Markdown, each after its blank rows. */
const inShort = (parts) => parts?.map((part) => `${part.gap} ${part.by === "claude" ? (part.isRow ? "next" : "md") : kindOf(part)}`).join(", ");

const LINK = "a [x](src/a.ts)";
const ARTIFACT = "https://claude.ai/artifact/AbCdEfGhJkLmNpQrStUvWx";

test("a block that holds a name is the plugin's, and all between two of them one part of Claude Code's", async () => {
  for (const [reply, parts] of [
    [LINK, "1 P"],
    ["run `setup.exe`", "1 P"],
    [`# ${LINK}`, "1 H"],
    [`One.\n\n${LINK}\n\nTwo.\n\n- three\n\n${LINK}`, "1 next, 1 P, 1 md, 1 P"],
    [`${LINK}\n\nTwo.`, "1 P, 1 md"],
    [`- one\n  - ${LINK}`, "1 L"],
    [`One.\n- ${LINK}\n\nTwo.\n1. ${LINK}\n\n- three`, "1 next, 0 L, 1 md, 0 L, 1 md"],
    [`${LINK}\n\n> ${LINK}\n\n| a |\n|---|\n| ${LINK} |\n\n${LINK}`, "1 P, 1 Q, 1 T, 1 P"],
    [`> ${LINK}\n\n> said\n\n| a |\n|---|\n| b |\n\n> ${LINK}`, "1 Q, 1 md, 1 Q"],
    [`| a |\n|---|\n| ${LINK} |`, "1 T"],
    ["One.\n\n- Two.", undefined],
    ["", undefined],
  ]) {
    assert.deepEqual([reply, inShort((await laid(reply)).parts)], [reply, parts]);
  }
});

test("a blank row stands between two parts where Claude Code draws one", async () => {
  for (const [reply, parts] of [
    [`One.\n# ${LINK}\n${LINK}`, "1 next, 0 H, 1 P"],
    [`${LINK}\n\n\n\n${LINK}`, "1 P, 1 P"],
    [`${LINK}\n- one`, "1 P, 0 md"],
    [`${LINK}\n***\n${LINK}`, "1 P, 0 md, 0 P"],
    [`***\n# ${LINK}\n\n***\n\n# ${LINK}`, "1 next, 0 H, 1 md, 1 H"],
    [`\`\`\`\na\n\`\`\`\n${LINK}`, "1 next, 0 P"],
    [`    code\n\n${LINK}`, "1 next, 0 P"],
    [`<div>a</div>\n\n${LINK}`, "1 next, 1 P"],
    [`# One\n${LINK}\n\n## Two\n***\n${LINK}`, "1 next, 1 P, 1 md, 0 P"],
    [`- ${LINK}\n# ${LINK}`, "1 L, 0 H"],
    [`- ${LINK}\n***\n- ${LINK}\n7. ${LINK}\n\`\`\`\na\n\`\`\``, "1 L, 0 md, 0 L, 0 L, 0 md"],
    // A quote has one on either side, whoever draws it.
    [`One.\n> ${LINK}\n# ${LINK}`, "1 next, 1 Q, 1 H"],
    [`# ${LINK}\n> ${LINK}\n- ${LINK}`, "1 H, 1 Q, 1 L"],
    [`\`\`\`\na\n\`\`\`\n> ${LINK}\n\`\`\`\na\n\`\`\``, "1 next, 1 Q, 1 md"],
    [`${LINK}\n> said`, "1 P, 1 md"],
    // One whose end no one can tell too, and it may hold code.
    [`${LINK}\n> b\n    c`, "1 P, 1 next"],
    // Right below a list Claude Code draws one with no blank row above it and no bar where a line goes on; beside what else it was not seen.
    [`- ${LINK}\n> ${LINK}`, undefined],
    [`***\n> ${LINK}`, undefined],
    [`> ${LINK}\n***`, undefined],
    [`<br>\n> ${LINK}`, undefined],
    // Not seen, so the block stays Claude Code's.
    [`- # One\n\n${LINK}`, undefined],
    [`- one \n# ${LINK}`, undefined],
    [`${LINK}\n\`\`\`\na\n\`\`\``, undefined],
    [`<!-- a -->\n\n${LINK}`, undefined],
    [`<!-- a -->\n${LINK}`, undefined],
    [`| a |\n|---|\n| b |\n# ${LINK}`, undefined],
  ]) {
    assert.deepEqual([reply, inShort((await laid(reply)).parts)], [reply, parts]);
  }
});

/** A list of the plugin's spelled out, each line after its blank rows, as `_`, and what it starts with; code as `|` and its source. */
const listed = (parts) =>
  parts?.length === 1 && parts[0].by === "plugin"
    ? parts[0].lines.map(({ gap, lead, text, code }) => `${"_".repeat(gap)}${code === undefined ? `${lead}${text.map((piece) => piece.text ?? piece.label[0].text).join("")}` : `|${code}`}`)
    : undefined;

test("a list's lines start with their item's mark or stand under its text, and a blank row stands where Claude Code draws one", async () => {
  const A = "`src/a.ts`";
  const deep = (marks) => marks.map((mark, depth) => `${"    ".repeat(depth)}${mark} ${A}`).join("\n");
  for (const [reply, lines] of [
    [`* one\n* ${A}`, ["- one", "- src/a.ts"]],
    // Numbers, letters, Roman numbers, then numbers again, by how deep the list stands among lists of any kind.
    [deep(["1.", "1.", "1.", "1."]), ["1. src/a.ts", "   a. src/a.ts", "      i. src/a.ts", "         1. src/a.ts"]],
    [`- ${A}\n\n  26. b\n\n      4. c\n\n      5. d`, ["- src/a.ts", "_  z. b", "_     iv. c", "     v. d"]],
    [`- ${A}\n  1) b\n\n     1999) c`, ["- src/a.ts", "  a. b", "_     mcmxcix. c"]],
    [`9. ${A}\n   b\n10. ${A}\n    - c\n99. d`, ["9. src/a.ts\nb", "10. src/a.ts", "    - c", "11. d"]],
    // Loose, and with more than one blank line.
    [`- ${A}\n\n- b\n\n\n- c\n\n  - d\n\n- e`, ["- src/a.ts", "- b", "_- c", "_  - d", "- e"]],
    [`- ${A}\n\n  b\n- [X] c\n-\n- d`, ["- src/a.ts", "_  b", "- [x] c", "- ", "- d"]],
    [`- ${A}\n  \`\`\`ts\n    b\n  \`\`\`\n  c\n\n  ~~~\n  d\n  ~~~\n\n- \`\`\`\n  e\n  \`\`\``, ["- src/a.ts", "|```ts\n  b\n```", "  c", "_|~~~\nd\n~~~", "- ", "|```\ne\n```"]],
    [`- ## ${A}\n- # b\n  c`, ["- src/a.ts", "_- b", "_  c"]],
    // What goes on below code after a blank line, and below a heading, where a blank row stands with a blank line or none.
    [`1. ${A}\n   \`\`\`\n   b\n   \`\`\`\n\n   c\n2. d\n\n   \`\`\`\n   e\n   \`\`\`\n\n   - f\n3. g`, ["1. src/a.ts", "|```\nb\n```", "_   c", "2. d", "_|```\ne\n```", "_   - f", "3. g"]],
    [`- # ${A}\n\n  b\n- ## c\n  - d\n- ## e\n\n  1. f\n- g`, ["- src/a.ts", "_  b", "- c", "_  - d", "- e", "_  a. f", "- g"]],
    [`- ${A}\n  - b\n    - c\n\n    d\n\n  e\n- f`, ["- src/a.ts", "  - b", "    - c", "_    d", "_  e", "- f"]],
    // No row starts with what reads as an item's number, but for one of more digits than such a number has. Code is as it was
    // written, and so is a name.
    [`- a 3. b 4), (c 5)\n  - 1.5 6.x 7 8! 1234567890. **d 9)** \`e 1. f\` [g 2. h](src/a.ts)`, ["- a\u00A03. b\u00A04), (c\u00A05)", "  - 1.5 6.x 7 8! 1234567890. d\u00A09) e 1. f g 2. h"]],
    // Not seen, so the list is Claude Code's: a count from nothing, past z, or so deep.
    [`0. ${A}`, undefined],
    [`- ${A}\n\n  27. b`, undefined],
    // A text under its item's mark.
    [`-\n  ${A}`, undefined],
    [deep(["-", "-", "-", "-", "1."]), undefined],
    // What stands in an item, and in which order.
    [`- - ${A}`, undefined],
    [`- ${A}\n  > b`, undefined],
    [`- ${A}\n  | a |\n  |---|\n  | b |`, undefined],
    [`- ${A}\n  ***`, undefined],
    [`- ${A}\n  # b`, undefined],
    [`- ${A}\n  - b\n  -\n\n  c`, undefined],
    [`- ${A}\n  - b\n    -\n\n  c`, undefined],
    [`- ${A}\n  - b\n  * c`, undefined],
    [`- ${A}\n  - b\n    \`\`\`\n    c\n    \`\`\``, undefined],
    [`- ${A}\n  - # b\n- c`, undefined],
    // The blank rows after an item.
    [`- # ${A}\n\n- b`, undefined],
    [`- ${A}\n-\n\n- b`, undefined],
    [`- ${A}\n  - b\n\n\n- c`, undefined],
    [`- ${A}\n  \n- b`, undefined],
    // One text in it that a Text is not known to draw so.
    [`- ${A}\n- שלום`, undefined],
  ]) {
    assert.deepEqual([reply, listed((await laid(reply)).parts)], [reply, lines]);
  }
});

test("a list is drawn in a window with room for it: a wide character's in its deepest text, and its code and its heading whole", async () => {
  for (const [reply, least] of [
    ["- [x](src/a.ts)\n  - b", 2 + 4 + 2],
    ["10. [x](src/a.ts)", 2 + 4 + 2],
    [`- [x](src/a.ts)\n  \`\`\`\n  ${"x".repeat(40)}\n  \`\`\``, 2 + 40 + 4],
    [`- [x](src/a.ts)\n- # ${"x".repeat(40)}`, 2 + 2 + 40],
    // A link with the widest icon, and before one to an artifact Claude Code's mark.
    [`- # [${"x".repeat(40)}](src/a.ts)`, 2 + 2 + 3 + 40],
    [`- # [${"x".repeat(40)}](https://claude.ai/artifact/AbCdEfGhJkLmNpQrStUvWx)`, 2 + 2 + 2 + 3 + 40],
  ]) {
    const isOwn = async (columns) => (await laid(reply, { columns })).parts !== undefined;
    assert.deepEqual([reply, await isOwn(least - 1), await isOwn(least)], [reply, false, true]);
  }
});

/** The rows of a reply that is one quote or table of the plugin's: a link as `<label>`, a file that runs as `!name!` and a bar as it is, U+00A0 a blank. */
const laidRows = (parts) =>
  parts?.length === 1 && parts[0].lines?.every(({ row }) => row !== undefined)
    ? parts[0].lines.map(({ row }) => row.map(({ is, text }) => ({ link: `<${text}>`, runs: `!${text}!` })[is] ?? text).join("").replaceAll("\u00A0", " "))
    : undefined;

test("a quote has its bar on every row, and where a line goes on no mark and no indent", async () => {
  for (const [reply, rows] of [
    [
      "> see `src/a.ts`, and [the file](src/a.ts) of it\n> run `setup.exe`\n>\n> end",
      ["▎ see < ▤ src/a.ts >, and ", "▎ < ▤ the file > of it", "▎ run !▤ setup.exe!", "▎ ", "▎ end"].map((row) => row.replace(/(?<=and) $/, "")),
    ],
    ["> **Note**\r\n> > see `src/a.ts`, then go on and on\r\n> > c", ["▎ Note", "▎ ▎ see < ▤ src/a.ts >, then", "▎ go on and on", "▎ ▎ c"]],
    ["> Do:\n> * one `src/a.ts`\n>   * two goes on for more than a row\n> 9. a\n> 10) b", ["▎ Do:", "▎ - one < ▤ src/a.ts >", "▎   - two goes on for more", "▎ than a row", "▎ 9. a", "▎ 10. b"]],
    ["> - `src/a.ts`", ["▎ - < ▤ src/a.ts >"]],
    // A row of its bar alone below a heading, with a blank line there or none, and beside a list where one is.
    ["> a\n> # see `src/a.ts` and on and on it goes\n> b\n>\n> c", ["▎ a", "▎ see < ▤ src/a.ts > and on", "▎ and on it goes", "▎ ", "▎ b", "▎ ", "▎ c"]],
    ["> ### `src/a.ts`\n>\n> a\n>\n> - b\n>\n> c", ["▎ < ▤ src/a.ts >", "▎ ", "▎ a", "▎ ", "▎ - b", "▎ ", "▎ c"]],
    ["> a\n> ## `src/a.ts`", ["▎ a", "▎ < ▤ src/a.ts >"]],
    // Before a link to an artifact its mark, which goes to the next row with the name.
    [`> - see [it](${ARTIFACT})\n> - [the page](${ARTIFACT}) goes on with [it](${ARTIFACT})`, ["▎ - see ⧉ <➚ it>", "▎ - ⧉ <➚ the page> goes on", "▎ with ⧉ <➚ it>"]],
    // A page's link has no fill and so no blank at its ends: the row is full with it, where a file's would be on the next.
    ["> see [the page](https://x.com/a) 123456 b\n> (https://x.com/a), [b](https://x.com/b)", ["▎ see <➚ the page> 123456 b", "▎ (<➚ x.com/a>), <➚ b>"]],
    // None of these numbers reads as an item's, so none has another blank before it outside a quote.
    ["> - `src/a.ts` 1.2.17 b `3.`\n> - [12. it](src/a.ts) 3.5 MB", ["▎ - < ▤ src/a.ts > 1.2.17 b 3.", "▎ - < ▤ 12. it > 3.5 MB"]],
    // A full row, and no blank before the word after it.
    ["> `src/a.ts` 123456789 1234 b", ["▎ < ▤ src/a.ts > 123456789", "▎ 1234 b"]],
  ]) {
    assert.deepEqual([reply, laidRows((await laid(reply, { columns: 30 })).parts)], [reply, rows]);
  }
});

test("a quote of a shape that was not seen is Claude Code's", async () => {
  const A = "`src/a.ts`";
  for (const reply of [
    // What stands in it, and in which order.
    `> ${A}\n>\n> # b`,
    `> # ${A}\n> # b`,
    `> # ${A}\n> - b`,
    `> - ${A}\n> # b`,
    `> ${A}\n>\n> \`\`\`\n> b\n> \`\`\``,
    `> ${A}\n>\n> | a |\n> |---|\n> | b |`,
    `> - ${A}\n>\n> 1. b`,
    `> ${A}\n>\n> > b`,
    `> > ${A}\n>\n> b`,
    // A block below a heading that ends it.
    `> # ${A}\n\nb`,
    `> # ${A}\n- b`,
    // A quote in a quote that holds more than a text, or another block, a third quote among it.
    `> > # ${A}`,
    `> > ${A}\n> >\n> > b`,
    `> > - ${A}`,
    `> > > ${A}`,
    // A loose list, one with an empty item, a text over two lines, a block in an item, and a numbered one in another.
    `> - ${A}\n>\n> - b`,
    `> - ${A}\n> -\n> - b`,
    `> - ${A}\n>   b`,
    `> - ${A}\n>\n>   b`,
    `> - # ${A}`,
    `> - ${A}\n>   1. b`,
    `> 0. ${A}`,
    // Before such a number an item outside a quote has another blank.
    `> - ${A} and 3. b`,
    // Blank lines no outline says, and a blank at the end of an item.
    `> ${A}\n>\n>\n> b`,
    `>\n> ${A}`,
    `> ${A}\n>`,
    `> - ${A} \n> - b`,
    // A link to what may be an artifact or none, and letters from the right.
    "> [x](https://claude.ai/artifact/my-page)",
    `> ${A}\n>\n> שלום`,
  ]) {
    assert.deepEqual([reply, (await laid(reply)).parts], [reply, undefined]);
  }

  // A word wider than a row, a row of a bar or a mark alone, each drawn in a window one cell wider, and two blanks past a full row.
  for (const [reply, columns] of [
    ["> `src/a.ts`", 4 + 8],
    ["> > `src/a.ts`", 4 + 2 + 8],
    ["> - `src/a.ts`", 4 + 2 + 8],
  ]) {
    const isOwn = async (width) => (await laid(reply, { columns: width })).parts !== undefined;
    assert.deepEqual([reply, await isOwn(columns), await isOwn(columns - 1)], [reply, true, false]);
  }

  // A word as wide as a row right below a full one, where the blank that is not shown leaves it no room.
  for (const [more, isOwn] of [["b", true], [" b", false], ["1".repeat(21), true], ["1".repeat(22), false]])
    assert.deepEqual([more, (await laid(`> \`src/a.ts\` 123456789 ${more}`, { columns: 4 + 22 })).parts !== undefined], [more, isOwn]);
});

test("below a full row of a quote the blank that is not shown takes a cell of the next", async () => {
  // Rows of 22 cells: with that blank one of 20 has room for no more than a blank, and one of 21 is full itself.
  for (const rows of [
    [`${"1".repeat(19)} b`],
    ["1".repeat(20), "b"],
    ["1".repeat(21), "2".repeat(20), "b"],
    ["1".repeat(20), `${"2".repeat(20)} b`],
  ]) {
    const { parts } = await laid(`> \`src/a.ts\` 123456789 ${rows.join(" ")}`, { columns: 4 + 22 });
    assert.deepEqual(laidRows(parts), ["< ▤ src/a.ts > 123456789", ...rows].map((row) => `▎ ${row}`));
  }
});

/** A name of 8 cells as the plugin draws it, and 6 as Claude Code does. */
const A_TS = "`a.ts`";

test("a table is as wide as its names as the plugin draws them make it, each cell in its place", async () => {
  for (const [columns, reply, rows] of [
    [130, "| File | n |\n|---|--:|\n| [x](src/a.ts) | 5 |\n| `setup.exe` | 漢字 |", ["┌─────────────┬──────┐", "│    File     │  n   │", "├─────────────┼──────┤", "│ < ▤ x >       │    5 │", "├─────────────┼──────┤", "│ !▤ setup.exe! │ 漢字 │", "└─────────────┴──────┘"]],
    // Broken at its blanks, a name's too: none at a row's end is a part of the name. Its full rows send theirs to the next.
    [
      40,
      "| File | What | n |\n|:-:|---|--:|\n| [the file](src/a.ts) | words that go on for more than one row | 5 |\n| b | `c d` **b** | |",
      [
        "┌─────────┬─────────────────┬─────┐",
        "│  File   │      What       │  n  │",
        "├─────────┼─────────────────┼─────┤",
        "│ < ▤ the>  │ words that go   │     │",
        "│  <file >  │ on for more     │   5 │",
        "│         │ than one row    │     │",
        "├─────────┼─────────────────┼─────┤",
        "│    b    │ c d b           │     │",
        "└─────────┴─────────────────┴─────┘",
      ],
    ],
    // The mark before a link to an artifact takes its cells of the column, and stays beside the name.
    [130, `| a |\n|:-:|\n| see [x](${ARTIFACT}) |\n| b |`, ["┌───────────┐", "│     a     │", "├───────────┤", "│ see ⧉ <➚ x> │", "├───────────┤", "│     b     │", "└───────────┘"]],
    [17, `| a |\n|---|\n| sees [x](${ARTIFACT}) b |`, ["┌───────────┐", "│     a     │", "├───────────┤", "│ sees      │", "│ ⧉ <➚ x> b   │", "└───────────┘"]],
    // A page's link is as wide as its icon and its label.
    [130, "| a | n |\n|---|---|\n| [x](https://x.com/a) | [y](src/a.ts) |", ["┌─────┬───────┐", "│  a  │   n   │", "├─────┼───────┤", "│ <➚ x> │ < ▤ y > │", "└─────┴───────┘"]],
    // A full row sends its blank to the next, in front of a name there too.
    [
      28,
      `| a |\n|--:|\n| 12345678901234567890 ${A_TS} ${A_TS} |`,
      ["┌──────────────────────┐", "│          a           │", "├──────────────────────┤", "│ 12345678901234567890 │", "│    < ▤ a.ts > < ▤ a.ts > │", "└──────────────────────┘"],
    ],
  ]) {
    assert.deepEqual([reply, laidRows((await laid(reply, { columns })).parts)], [reply, rows]);
  }
});

test("a table that is long with its names as the plugin draws them is Claude Code's, its names as they were", async () => {
  // One of 12 cells in the plugin's look, 10 in Claude Code's: with its borders and the cells left free, 20 and 18 columns.
  const table = "| a |\n|---|\n| `src/a.ts` |";
  const handed = "| a |\n|---|\n| [▤\u00A0src/a.ts](file:///C:/dev/app/src/a.ts) |";
  for (const [columns, parts] of [[20, "1 P, 1 T"], [19, "1 P, 1 md"], [18, "1 P, 1 md"], [17, "1 P, 1 next"]]) {
    const read = await laid(`${LINK}\n\n${table}`, { columns });
    assert.deepEqual([columns, inShort(read.parts), read.parts[1].markdown], [columns, parts, columns < 20 ? handed : undefined]);
  }

  // Four rows of a cell and no more, each of two names in the plugin's look; in Claude Code's of three, and after such a full
  // row, whose blank goes on, of two.
  const wordy = (n) => `${LINK}\n\n| a |\n|---|\n| ${Array(n).fill(A_TS).join(" ")} |`;
  for (const [n, parts] of [[8, "1 P, 1 T"], [9, "1 P, 1 md"], [10, "1 P, 1 md"], [11, "1 P, 1 next"]]) assert.deepEqual([n, inShort((await laid(wordy(n), { columns: 8 + 20 })).parts)], [n, parts]);

  // One with a link to an artifact is then a row of Claude Code's own, as what its Markdown element draws before it was not seen.
  const page = `${LINK}\n\n| a |\n|---|\n| [page](${ARTIFACT}) |`;
  for (const [cells, parts] of [[8, "1 P, 1 T"], [7, "1 P, 1 next"]]) assert.deepEqual([cells, inShort((await laid(page, { columns: 8 + cells })).parts)], [cells, parts]);

  // What was not seen: a link to what may be an artifact or none, letters from the right, and no blank line beside the table.
  for (const reply of ["| a |\n|---|\n| [x](https://claude.ai/artifact/my-page) |","| a | b |\n|---|---|\n| `src/a.ts` | שלום |", `b\n${table}`, `${table}\n# b`]) {
    assert.deepEqual([reply, (await laid(reply)).parts], [reply, undefined]);
  }
});

/** A table of rows of cells, the first its head. */
const tableOf = (...rows) => [rows[0], rows[0].map(() => "---"), ...rows.slice(1)].map((row) => `|${row.join("|")}|`).join("\n");
/** What Claude Code is handed in place of a reply in a window of so many columns, a file wherever a name has an ending. */
const handed = async (reply, columns) => (await linkedReply(reply, worldOf("opens"), columns)).text;
/** A link to a file of the session's folder as Claude Code is handed it, after its icon or after none. */
const fileLink = (path, icon = ICONS.file) => `[${icon}${path}](file:///C:/dev/app/${path})`;

/**
 * Tables that Claude Code 2.1.358 was seen to draw whole in a window of so many columns, and cut at its right edge with an
 * icon before each name (agent-wiki shared/notes/claude-code/2027-01-01-when-a-reply-table-is-cut-2.1.358.md, section 4).
 */
const CUT_BY_ICONS = [
  [45, (name) => tableOf(["File", "What it does"], [name("plugin/hooks/register.tsx"), "adds each hook and draws the rows"], [name("plugin/hooks/tables.ts"), "lays a short table out"])],
  [80, (name) => tableOf(["File", "Test", "Lines", "Owner", "State", "Note"], [name("src/state/session.ts"), name("session.test.ts"), "120", "app", "done", "reads the log"], [name("src/router.ts"), name("router.test.ts"), "88", "app", "open", "adds a route"])],
  [
    130,
    (name) =>
      tableOf(
        ["File", "Test", "Docs", "Lines", "Owner", "State", "Since", "Note"],
        [name("src/state/session.ts"), name("tests/state/session.test.ts"), name("docs/session.md"), "120", "platform", "finished", "2026-11-02", "reads the log once"],
        [name("src/router.ts"), name("tests/router.test.ts"), name("docs/router.md"), "88", "platform", "reviewing", "2026-12-14", "adds a route"],
      ),
  ],
];

test("a table that its names' icons would have Claude Code cut is handed over without them, each name still its link, and one that fits keeps them", async () => {
  for (const [columns, table] of CUT_BY_ICONS) {
    const wrote = table((path) => `\`${path}\``);
    assert.equal(await handed(wrote, columns), table((path) => fileLink(path, "")), `at ${columns}`);
    // By the window it is drawn in, and with none known as it was.
    for (const other of [columns + 20, undefined]) assert.equal(await handed(wrote, other), table((path) => fileLink(path)), `at ${other}`);
  }
});

/** A table with a name in it of 28 cells, and 26 without its icon: in a window of 29 columns a reply has room for 27. */
const TIGHT_TABLE = (name) => tableOf(["a", "b"], [name, "123456789"]);
const [TIGHT, TIGHT_BARE] = [TIGHT_TABLE("`src/a/b.ts`"), TIGHT_TABLE(fileLink("src/a/b.ts", ""))];

test("whether a table keeps its icons is its own: in a list too, each of two by itself, and one in a quote, which Claude Code draws no table of, always does", async () => {
  const indented = (text) => text.replace(/^/gm, "  ").trimStart();
  const quoted = (text) => text.replace(/^/gm, "> ");
  const small = tableOf(["a"], ["`a.ts`"]);
  const smallHanded = tableOf(["a"], [fileLink("a.ts")]);
  const named = TIGHT_TABLE(fileLink("src/a/b.ts"));
  for (const [reply, drawn] of [
    [`see a.ts\n\n${TIGHT}\n\nand \`b.ts\``, `see ${fileLink("a.ts")}\n\n${TIGHT_BARE}\n\nand ${fileLink("b.ts")}`],
    [`${small}\n\n${TIGHT}\n\n${small}`, `${smallHanded}\n\n${TIGHT_BARE}\n\n${smallHanded}`],
    // Two in one item, a third in another list, and below one a quote, after which no one can tell what the item holds.
    [`- a.ts\n\n  ${indented(TIGHT)}\n\n  ${indented(small)}\n- b`, `- ${fileLink("a.ts")}\n\n  ${indented(TIGHT_BARE)}\n\n  ${indented(smallHanded)}\n- b`],
    [`- a\n\n  ${indented(TIGHT)}\n- b\n  > c`, `- a\n\n  ${indented(TIGHT_BARE)}\n- b\n  > c`],
    [quoted(TIGHT), quoted(named)],
    [`> - a\n>\n${quoted(`  ${indented(TIGHT)}`)}`, `> - a\n>\n${quoted(`  ${indented(named)}`)}`],
  ]) {
    assert.deepEqual([reply, await handed(reply, 29)], [reply, drawn]);
  }
  assert.equal(await handed(TIGHT, 30), named);
});

test("a row that has but begun, a lone `|`, changes nothing in whether a table keeps its icons, nor for what stands after it", async () => {
  const named = TIGHT_TABLE(fileLink("src/a/b.ts"));
  for (const begun of ["\n|", "\n|\n|", "\n|\n| b | c |"]) {
    assert.deepEqual([begun, await handed(`${TIGHT}${begun}`, 29)], [begun, `${TIGHT_BARE}${begun}`]);
    assert.deepEqual([begun, await handed(`${TIGHT}${begun}`, 30)], [begun, `${named}${begun}`]);
  }
  assert.equal(await handed(`${TIGHT}\n|\n\nsee a.ts\n\n${TIGHT}\n|`, 29), `${TIGHT_BARE}\n|\n\nsee ${fileLink("a.ts")}\n\n${TIGHT_BARE}\n|`);
});

test("a cell with a `|` in its code counts whole in whether a table keeps its icons", async () => {
  // Seen whole with no icons in a window of 45 columns, and cut with them (agent-wiki shared/notes/claude-code/
  // 2027-01-01-pipes-in-a-reply-table-cells-2.1.358.md, "Long table cut").
  const table = (name) => tableOf(["File", "What it does"], [name("plugin/hooks/register.tsx"), "`adds | hook and draws the rows`"], [name("plugin/hooks/tables.ts"), "lays a short table out"]);
  for (const [columns, icon] of [[45, ""], [65, ICONS.file]]) assert.equal(await handed(table((path) => `\`${path}\``), columns), table((path) => fileLink(path, icon)), `at ${columns}`);
});

test("lines with more cells in a row than in the head are text for Claude Code, which is never cut: their names keep their icons, and no link there leads to a file that runs", async () => {
  const past = (name, more = "`c.ts`") => tableOf(["a", "b"], [name, "123456789"], ["x", "y", more, "y".repeat(40)]);
  assert.equal(await handed(past("`src/a/b.ts`"), 29), past(fileLink("src/a/b.ts"), fileLink("c.ts")));
  // Blank ones are none, and it is a table.
  const blank = (name) => `${TIGHT_TABLE(name)}\n|b|c| ||`;
  assert.equal(await handed(blank("`src/a/b.ts`"), 29), blank(fileLink("src/a/b.ts", "")));

  const setup = "[x](setup.exe)";
  for (const [reply, drawn] of [
    [past(setup), past(`${ICONS.file}\`x\``, fileLink("c.ts"))],
    [tableOf(["a", "b"], ["[v1 \\| v2](setup.exe)", "c", "d"]), tableOf(["a", "b"], [`${ICONS.file}v1 \\| v2`, "c", "d"])],
    // With a `|` less there would be as many cells as in the head, and a table: each the link had stays, in the words Claude
    // Code draws of it, its address and its title where it has one.
    [tableOf(["a", "b"], ["[v1 | v2](setup.exe)", "c"]), tableOf(["a", "b"], [`${ICONS.file}v1 | v2`, "c"])],
    [tableOf(["a", "b"], ['[x](setup.exe "a|b")', "c"]), tableOf(["a", "b"], [`${ICONS.file}x (setup.exe) ("a|b")`, "c"])],
    [tableOf(["a", "b"], ["[v1 | v2](setup.exe 't')", "c"]), tableOf(["a", "b"], [`${ICONS.file}v1 | v2 (setup.exe) ("t")`, "c"])],
    [tableOf(["a", "b"], ['[**x** `y|z`](file:///C:/d/setup.exe "a|_b_")', "c"]), tableOf(["a", "b"], [`${ICONS.file}**x** \`y|z\` (C:/d/setup.exe) ("a|\\_b\\_")`, "c"])],
    [tableOf(["a", "b"], ['[](setup.exe "a|b")', "c"]), tableOf(["a", "b"], [`${ICONS.file}setup.exe ("a|b")`, "c"])],
    ["|[`a|b` | c](setup.exe)|\n|---|---|---|\n|d|e|f|", `|${ICONS.file}\`a|b\` | c|\n|---|---|---|\n|d|e|f|`],
    // One in an address that Claude Code does not draw is drawn with it, for want of another place.
    ["|a|b|\n|---|\n|[x](<my|setup.exe>)|c|\n|---|---|", "|a|b|\n|---|\n|x (my|setup.exe)|c|\n|---|---|"],
    [tableOf(["a", "b"], ["<file:///C:/d/my|setup.exe>", "c"]), tableOf(["a", "b"], ["C:/d/my|setup.exe", "c"])],
    // What the label holds besides text has its `|` too, and is no link either.
    [tableOf(["a", "b"], ['[see [y](//s/b.exe "a|b") [1]](//s/a.exe)', "c"]), tableOf(["a", "b"], ['see y (//s/b.exe) ("a|b") \\[1\\]', "c"])],
    [tableOf(["a", "b"], ['[see [y](b.exe "a|b") or | so](setup.exe)', "c"]), tableOf(["a", "b"], [`${ICONS.file}\`see\` ${ICONS.file}y (b.exe) ("a|b") or | so`, "c"])],
    // A link parted from one in its label has its title, and the `|` of that, once, at its end.
    [tableOf(["a", "b"], ['[see [y](setup.exe) so](c.ts "a|b")', "c"]), tableOf(["a", "b"], [`[see](c.ts) ${ICONS.file}\`y\` [so](c.ts "a|b")`, "c"])],
    [tableOf(["a", "b"], ['[see [y](setup.exe)](c.ts "a|b")', "c"]), tableOf(["a", "b"], [`[see](c.ts) ${ICONS.file}\`y\` (c.ts) ("a|b")`, "c"])],
    [tableOf(["a", "b"], ['[[y](setup.exe)](c.ts "a|b")', "c"]), tableOf(["a", "b"], [`${ICONS.file}\`y\` (c.ts) ("a|b")`, "c"])],
    [tableOf(["a", "b"], ['[see [y](c.ts) so](setup.exe "a|b")', "c"]), tableOf(["a", "b"], [`${ICONS.file}\`see\` ${fileLink("c.ts").replace("c.ts", "y")} so (setup.exe) ("a|b")`, "c"])],
    [tableOf(["a", "b"], ["[see [y](c.ts)](<//s/my|a.exe>)", "c"]), tableOf(["a", "b"], [`\`see\` ${fileLink("c.ts").replace("c.ts", "y")} (//s/my|a.exe)`, "c"])],
    // Beside other code the label's own is text, or stands apart where a `|` in it ends no cell.
    [tableOf(["a", "b"], ["`d`[`x` | y](setup.exe)", "c", "d"]), tableOf(["a", "b"], [`\`d\`${ICONS.file}\`x\` | y`, "c", "d"])],
    [tableOf(["a", "b"], ["`d`[`x` | `y`](//s/a.exe)`e`", "c", "d"]), tableOf(["a", "b"], ["`d`x | y`e`", "c", "d"])],
    [tableOf(["a", "b"], ["`d`[`x|y`](//server/a.exe)", "c", "d"]), tableOf(["a", "b"], ["`d` `x|y`", "c", "d"])],
    // One that stays a link stays as written where its new label would be a line less, or have the `|` of its own behind a `\`.
    [tableOf(["a", "b"], ["[x.com/a|b](https://x.com/a|b)", "c"]), tableOf(["a", "b"], ["[x.com/a|b](https://x.com/a|b)", "c"])],
    [tableOf(["a", "b"], ["[plan.md | so](docs/plan.md)", "c"]), tableOf(["a", "b"], [`[${ICONS.file}plan.md | so](file:///C:/dev/app/docs/plan.md)`, "c"])],
    [tableOf(["a", "b"], ["[docs/plan.md\n](docs/plan.md)", "c", "d"]), tableOf(["a", "b"], ["[docs/plan.md\n](docs/plan.md)", "c", "d"])],
    // A line that ends in the link still ends there.
    ["|a|b|\n|---|---|\n|[c|\n|d](setup.exe)|e|f|", `|a|b|\n|---|---|\n|${ICONS.file}c|\n|d|e|f|`],
    // Another number of columns under the head, as a `|` in its code is none.
    [`|\`a|b\`|${setup}|\n|---|---|---|\n|c|d|e|`, `|\`a|b\`|${ICONS.file}\`x\`|\n|---|---|---|\n|c|d|e|`],
  ]) {
    assert.deepEqual([reply, await handed(reply, 130)], [reply, drawn]);
  }

  // So does one to a document with a place in it, which no file that runs has the whole name of.
  const place = tableOf(["a", "b"], ["[docs/plan.md\n](docs/plan.md#install.sh)", "c", "d"]);
  assert.equal((await linkedReply(place, WORLDS.windows)).text, place);
});

test("lines that only look like a table, with a backtick, a tag or a comment open above, get no mark of the plugin's own, and keep each line and backtick", async () => {
  // Each drawn by Claude Code 2.1.358 with the `\` the plugin once put before `|---|---|` (agent-wiki shared/notes/claude-code/
  // 2027-01-01-pipes-in-a-reply-table-cells-2.1.358.md, "New faults").
  const [rows, link, words] = ["|H1|H2|\n|---|---|\n", '[x](setup.exe "a|b")', `${ICONS.file}x (setup.exe) ("a|b")`];
  for (const [reply, drawn] of [
    [`some \`code words\n${rows}|more\` file:///C:/d/setup.exe|c|d|`, `some \`code words\n${rows}|more\` C:/d/setup.exe|c|d|`],
    [`some \`code words\n${rows}|more\` ${link}|c|`, `some \`code words\n${rows}|more\` ${words}|c|`],
    [`run \`a\n${rows}|b\` ${link}|c|`, `run \`a\n${rows}|b\` ${words}|c|`],
    [`some \`\`code\n${rows}|more\`\` ${link}|c|`, `some \`\`code\n${rows}|more\`\` ${words}|c|`],
    [`|H1 \`x|H2|\n|---|---|\n|y\` ${link}|c|`, `|H1 \`x|H2|\n|---|---|\n|y\` ${words}|c|`],
    [`see <span t="\n${rows}|"> ${link}|c|`, `see <span t="\n${rows}|"> ${words}|c|`],
    [`see <!-- \n${rows}| --> ${link}|c|`, `see <!-- \n${rows}| --> ${words}|c|`],
    [`some \`code words\n${rows}|more\` [x](setup.exe)|c|d|`, `some \`code words\n${rows}|more\` ${ICONS.file}x|c|d|`],
  ]) {
    assert.deepEqual([reply, await handed(reply, 130)], [reply, drawn]);
  }
});

test("where a backtick of a row has no end no other comes or goes behind it, as the row could be split elsewhere, and the names lose their icons where the table may be cut", async () => {
  const setup = "[x](setup.exe)";
  for (const [row, drawn] of [
    // Before it a name is as ever, and behind it one with no backticks.
    ["`a.ts`|b ` c|d.ts", `${fileLink("a.ts")}|b \` c|${fileLink("d.ts")}`],
    ["a ` b|`c.ts`|d", "a ` b|`c.ts`|d"],
    // What runs is no link, and no code either where that would end the backtick.
    [`${setup}|b \` c|d`, `${ICONS.file}\`x\`|b \` c|d`],
    [`a \` b|${setup}|d`, `a \` b|${ICONS.file}x|d`],
    // One behind a `\` pairs with the next, which starts the code for Markdown: a label loses none of its own.
    ["\\` a|[`b | c`](d.ts) `e`", "\\` a|[`b | c`](d.ts) `e`"],
    // More cells than the head: a text, in which a backtick with no end leaves what is code to no one, and no such link stays.
    [`${setup}|b \` c|d|e`, `${ICONS.file}x|b \` c|d|e`],
  ]) {
    assert.deepEqual([row, await handed(`|H1|H2|H3|\n|---|---|---|\n|${row}|`, 130)], [row, `|H1|H2|H3|\n|---|---|---|\n|${drawn}|`]);
  }

  // A label with a backtick in its code stays as written, as a text of it would be one with no end, and take in the next `|`.
  const odd = tableOf(["a", "b"], ["[``c`d`` e](https://x.com/a)", "`f|g`"]);
  assert.equal(await handed(odd, 130), odd);
  // That of what runs keeps its backticks as Claude wrote them, or none where another stands beside it.
  for (const [label, drawn] of [["[``c`|d``](setup.exe)", `${ICONS.file}\`\`c\`|d\`\``], ["[``c`|d``](setup.exe)`e`", `${ICONS.file}c\\|d\`e\``]]) {
    assert.equal(await handed(tableOf(["a", "b"], [label, "`f|g`"]), 130), tableOf(["a", "b"], [drawn, "`f|g`"]));
  }

  for (const unsure of [
    (name) => `${TIGHT_TABLE(name)}\n|b|\`c|`,
    // Not seen: blank cells in the head past the columns, and a row of a text with another under it as under a head.
    (name) => TIGHT_TABLE(name).replace("|b|", "|b||"),
    (name) => `|c|d|e|\n|---|---|\n${TIGHT_TABLE(name)}`,
  ]) {
    for (const [columns, icon] of [[30, ICONS.file], [29, ""]]) {
      const reply = unsure("`src/a/b.ts`");
      assert.deepEqual([reply, columns, await handed(reply, columns)], [reply, columns, unsure(fileLink("src/a/b.ts", icon))]);
      assert.equal((await linkedReply(reply, WORLDS.windows)).blocks()[0].drawn(), undefined, reply);
    }
  }
});

test("lines that only look like a table, as a text goes on over them, keep their icons, but for some right below an item", async () => {
  const named = TIGHT_TABLE(fileLink("src/a/b.ts"));
  const farIn = (text) => text.replace("\n", "\n    ");
  const indented = (text) => text.replace(/^/gm, "  ").trimStart();
  for (const [reply, drawn, tables] of [
    // The paragraph of a quote in a list, and the same below a blank line.
    [`- a\n\n    > b\n${TIGHT}`, `- a\n\n    > b\n${named}`, 0],
    [`- a\n\n    > b\n\n${TIGHT}`, `- a\n\n    > b\n\n${TIGHT_BARE}`, 1],
    // Under the head a line as far in as code.
    [farIn(TIGHT), farIn(named), 0],
    [`- a\n\n  ${farIn(TIGHT)}`, `- a\n\n  ${farIn(TIGHT_BARE)}`, 1],
    // An item's own text, and the same below a blank line.
    [`- a\n${TIGHT}`, `- a\n${named}`, 0],
    [`- a\n\n${TIGHT}`, `- a\n\n${TIGHT_BARE}`, 1],
    // Right below an item that text may go on with from further left, for some lines and not for others, it is taken for a
    // table: names with no icon are less to lose than the end of each row.
    [`- a\n  * # b\n${TIGHT}`, `- a\n  * # b\n${TIGHT_BARE}`, 1],
    [`- a\n  * \n${TIGHT}`, `- a\n  * \n${TIGHT_BARE}`, 0],
    [`- a\n  ===\n${TIGHT}`, `- a\n  ===\n${TIGHT_BARE}`, 0],
    [`- a\n  0. ---\n     - b\n  ${indented(TIGHT)}`, `- a\n  0. ---\n     - b\n  ${indented(TIGHT_BARE)}`, 0],
  ]) {
    assert.deepEqual([reply, tablesIn(tokensOf(reply)).length, await handed(reply, 29)], [reply, tables, drawn]);
  }
});

test("without its icon a file that runs is the code it was, or text beside other code, and a web link and a label in bold are what they were", async () => {
  for (const [wrote, drawn] of [
    ["`setup.exe`", "`setup.exe`"],
    ["[the setup](setup.exe)", "`the setup`"],
    ["`x`[a setup](setup.exe)", "`x`a setup"],
    // A backslash that writes no mark would write the one of the code right after it.
    ["\\file:///C:/dev/app/setup.exe", "\\\\`C:/dev/app/setup.exe`"],
    ["[**bold** it](https://x.com/a)", "[**bold** it](https://x.com/a)"],
    ["https://x.com/a", "[x.com/a](https://x.com/a)"],
    // A label that names its file stands for the whole path behind an icon alone: here it is no longer than Claude wrote it.
    ["[a.ts](src/a.ts#L3)", "[a.ts](file:///C:/dev/app/src/a.ts)"],
    ['[**`src/a.ts:7`**](src/a.ts "t")', '[**src/a.ts:7**](file:///C:/dev/app/src/a.ts "t")'],
    // One that reads as another file's keeps the path beside it, so that the link hides nothing.
    ["[old.ts](src/a.ts)", `old.ts (${fileLink("src/a.ts", "")})`],
  ]) {
    assert.deepEqual([wrote, await handed(tableOf(["a"], [`${wrote} ${"x".repeat(40)}`]), 30)], [wrote, tableOf(["a"], [`${drawn} ${"x".repeat(40)}`])]);
  }
});

test("before a link to an artifact Claude Code's mark counts, and one that may be to an artifact leaves no name its icon", async () => {
  // A word of 10 cells behind an icon and the mark: 14, with its borders 18, and two columns before the reply.
  const page = tableOf(["a"], [`[${"x".repeat(10)}](${ARTIFACT})`]);
  for (const [columns, icon] of [[20, ICONS.web], [19, ""]]) assert.equal(await handed(page, columns), tableOf(["a"], [`[${icon}${"x".repeat(10)}](${ARTIFACT})`]));
  assert.equal(await handed(tableOf(["a", "b"], ["[x](https://claude.ai/artifact/my-page)", "`a.ts`"]), 130), tableOf(["a", "b"], ["[x](https://claude.ai/artifact/my-page)", fileLink("a.ts", "")]));
});

test("a cell that no one can tell the text of counts as no less than it may be: its Markdown, without where its links lead", async () => {
  // Claude Code links an address in code too, and over how much of it is not known. Its longest word is then the address, of 15
  // cells with its backtick, and the name has 14: with the borders and the cells a table leaves free, in a window of 23 columns.
  const wrote = tableOf(["a"], ["`src/a/b/c.ts` `curl http://x.com/a`"]);
  const drawn = (icon) => tableOf(["a"], [`${fileLink("src/a/b/c.ts", icon)} \`curl http://x.com/a\``]);
  for (const [columns, icon] of [[130, ICONS.file], [23, ICONS.file], [22, ""]]) assert.equal(await handed(wrote, columns), drawn(icon), `at ${columns}`);
  // An image and a link to no page and no file by its address have it written out, and so it counts.
  for (const more of ["![x](https://x.com/a/b/c/d/e/f)", "[x](vscode://a/b/c/d/e/f/g/h)"]) {
    assert.equal(await handed(tableOf(["a"], [`\`a.ts\` \`curl http://x.com\`${more}`]), 40), tableOf(["a"], [`${fileLink("a.ts", "")} \`curl http://x.com\`${more}`]), more);
  }
});

test("what a Text is not known to draw as Claude Code draws it is Claude Code's, a name in it or not", async () => {
  for (const [reply, parts, more] of [
    // Letters from the right, a character no one sees, an address no `Link` takes, one that cannot be told.
    [`שלום ${LINK}\n\n${LINK}`, "1 next, 1 P"],
    [`a\u200Bb ${LINK}`, undefined],
    [`[x](https://x.com/${"a".repeat(2040)})`, undefined],
    [`[x](https://x.com/${"a".repeat(2000)})`, "1 P"],
    [`see https://x.com/a_(b)_c|d\n\n${LINK}`, "1 next, 1 P"],
    // Above a list whose end no one can tell the text is the plugin's.
    [`${LINK}\n- c\n  > d`, "1 P, 0 md"],
    // A page that may be an artifact, before a link to which Claude Code draws a mark, or may be none; and one that is, and none.
    ["- [x](https://claude.ai/code/artifact/01234567-89ab-cdef-0123-456789abcdef)", "1 L"],
    ["[x](https://claude.ai/code/artifacts) https://claude.ai/chat/1", "1 P"],
    ...["artifact/my-page", "artifact/my-page-AbCdEfGhJkLmNpQrStUvWx", "artifact/AbCdEfGhJkLmNpQrStUvWx?a=b", "code/frame/AbCdEfGhJkLmNpQrStUvWx"].map((page) => [`[x](https://claude.ai/${page})`, undefined]),
    ["[x](https://preview.claude.ai/artifact/AbCdEfGhJkLmNpQrStUvWx)", undefined],
    // The first block where Claude Code's bullet is not known.
    [`${LINK}\n\n${LINK}`, "1 next, 1 P", { hasBullet: false }],
    [LINK, undefined, { hasBullet: false }],
    // No room for a wide character.
    [LINK, "1 P", { columns: 4 }],
    [LINK, undefined, { columns: 3 }],
  ]) {
    assert.deepEqual([reply, inShort((await laid(reply, more)).parts)], [reply, parts]);
  }
});

const lorem = (n) => `| Key | Value |\n|---|---|\n| alpha | ${Array(n).fill("lorem").join(" ")} |`;

test("what a Markdown element draws otherwise than Claude Code's own row is such a row, wherever it stands", async () => {
  const wide = "x".repeat(41);
  for (const [block, parts] of [
    // Tables as they were seen at 45 columns: whole, of rows of four lines, of more, one whose words do not fit.
    ["| a | b |\n|---|---|\n| c | d |", "1 P, 1 md, 1 P"],
    [lorem(16), "1 P, 1 md, 1 P"],
    [lorem(24), "1 P, 1 next, 1 P"],
    [`| A | B |\n|---|---|\n| ${"x".repeat(30)} | ${"y".repeat(30)} |`, "1 P, 1 next, 1 P"],
    [`- a\n\n  | a | b |\n  |---|---|\n  | c | d |`, "1 P, 1 next, 1 P"],
    // A line of code that would be cut, and those of a block beside it.
    [`\`\`\`\n${wide.slice(2)}\n\`\`\``, "1 P, 1 md, 1 P"],
    [`\`\`\`\n${wide}\n\`\`\``, "1 P, 1 next, 1 P"],
    [`- a\n  \`\`\`\n  ${wide}\n  \`\`\``, "1 P, 1 next, 1 P"],
    [`One.\n\n\`\`\`\n${wide}\n\`\`\`\n\nTwo.`, "1 P, 1 next, 1 P"],
    // What may hold either, where no one can tell what it holds: a list and a quote that hold a quote, which may end in two
    // places, code by its indent alone among them, and a text below which some read a fence, and some its own words to the end.
    [`- a\n  \`\`\`\n  ${wide}\n  \`\`\`\n- b\n  > c`, "1 P, 1 next, 1 P"],
    [`1. a\n\n   | a | b |\n   |---|---|\n   | c | d |\n2. b\n   > c`, "1 P, 1 next, 1 P"],
    [`a\n2. ~~~\n   ${wide}\n   ~~~`, "1 P, 1 next"],
    [`> a\n>\n>     ${wide}\n> - b\n>   > c`, "1 P, 1 next, 1 P"],
    [`- a\n\n      ${wide}\n- b\n  > c`, "1 P, 1 next, 1 P"],
    ["- a\n- b\n  > c", "1 P, 1 md, 1 P"],
  ]) {
    const reply = `${LINK}\n\n${block}\n\n${LINK}`;
    assert.deepEqual([block, inShort((await laid(reply, { columns: 45 })).parts)], [block, parts]);
  }

  // Such a row brings a blank row with it, so a block with none below it goes with it.
  const list = `- a\n  \`\`\`\n  ${wide}\n  \`\`\``;
  assert.equal(inShort((await laid(`${LINK}\n\n${LINK}\n${list}`, { columns: 45 })).parts), "1 P, 1 next");
  assert.equal(inShort((await laid(`${LINK}\n\n${LINK}\n${list}`, { columns: 130 })).parts), "1 P, 1 P, 0 md");
});

test("a link that a Markdown element draws as text is in a row of Claude Code's own, and each that it draws is not", async () => {
  for (const [block, parts] of [
    // Claude Code's types (d.ts 2.1.358, MarkdownProps.text, 8725): "a link not `https:`, `http:` or `file:` draws as text";
    // of `vscode:` and a mail address it was seen.
    ["- open [settings](vscode://settings/editor)  \n- b", "1 P, 1 next"],
    ["- open [settings](https://x.com/a)  \n- b", "1 P, 1 md"],
    ["- open `src/a.ts`  \n- b", "1 P, 1 md"],
    ["- see [x](docs/)  \n- b", "1 P, 1 next"],
    ["- see [x](#install)  \n- b", "1 P, 1 next"],
    ["- see <gone.ts:3>  \n- b", "1 P, 1 next"],
    ["- see <ftp://x.com>  \n- b", "1 P, 1 next"],
    ["> a\n>\n>\n> [x](docs/)", "1 P, 1 next"],
    ["- a\n  | b |\n  |---|\n  | [x](docs/) |", "1 P, 1 next"],
    // A mail link is text in both, its address after it.
    ["- [mail](mailto:a@example.com) <b@example.com>", "1 P, 1 md"],
    ["- a [mail](mailto:a@example.com)\n- b\n  > c", "1 P, 1 md"],
    // Code holds no link.
    ["- `[x](docs/)`\n- b", "1 P, 1 md"],
    // Where no one can tell what a block holds, here a list with a quote in an item, it may hold one.
    ["- a [x](vscode://settings)\n- b\n  > c", "1 P, 1 next"],
    ["- a [x]( <docs/my notes>)\n- b\n  > c", "1 P, 1 next"],
    ["- a <vscode://settings>\n- b\n  > c", "1 P, 1 next"],
    ["- a [x](https://x.com/a) <https://x.com/b> [y](<file:///C:/a b.ts>)\n- b\n  > c", "1 P, 1 md"],
  ]) {
    assert.deepEqual([block, inShort((await laid(`${LINK}\n\n${block}`)).parts)], [block, parts]);
  }
});

test("a reply with a tag that Claude Code hides in one is Claude Code's whole, and with any other it is not", async () => {
  for (const [reply, parts] of [
    // In a text of the plugin's, in the code of a list of its own, and over several blocks, of which each has half a pair.
    [`See <context>this</context> and ${LINK}`, undefined],
    [`${LINK}\n\n<commit_analysis>\na\n</commit_analysis>\n\nb`, undefined],
    [`- ${LINK}\n  \`\`\`\n  <pr_analysis>\n  \`\`\``, undefined],
    [`<function_analysis>\n\n${LINK}\n\n</function_analysis>\n\n${LINK}`, undefined],
    // While the reply is being written its end is not there yet.
    [`${LINK}\n\n<context>\na`, undefined],
    [`See <b>this</b> and <contexts> ${LINK}`, "1 P"],
    [`- ${LINK}\n  \`\`\`\n  <div>\n  \`\`\``, "1 L"],
  ]) {
    assert.deepEqual([reply, inShort((await laid(reply)).parts)], [reply, parts]);
  }
});

/**
 * The parts of a reply whose links the plugin leaves as Claude wrote them: what Claude Code was handed when its cells were
 * seen. Each block is taken for one with a name in it, so that all the plugin can draw is held to them.
 */
function laidAsWritten(reply, columns) {
  const blocks = blocksWith(blocksOf(reply).tops, [], reply, () => false).map((block) => ({ ...block, holdsName: true }));
  return { blocks, parts: layoutOf({ markdown: reply, blocks }, { columns, hasBullet: true, icons: { web: "", file: "" } }) };
}

const letters = ({ is, marks }) => `${is === "bar" ? "D" : ""}${marks.bold ? "B" : ""}${marks.italic ? "I" : ""}${marks.underline ? "U" : ""}${marks.strikethrough ? "S" : ""}${is === "code" ? "C" : ""}`;

/** What stands before a link to an artifact: on the plugin's row no blank of it parts it from the name, as one does on Claude Code's. */
const MARK = "⧉\u00A0";

/** Whether a link leads to a page: it stands in the very cells of Claude Code's own, as it has no fill (Doofess/better-tui#150). */
const isPage = (href) => /^https?:/i.test(href);

/**
 * Each character of `spans` as the plugin draws them, with its marks and where it leads, `[character, marks, address]`, but the
 * blanks at the ends of a fill, which a page's link has none of. Claude Code has the mark before an artifact in the link where
 * that has a label.
 */
const charsOf = (spans) =>
  spans.flatMap((span, i) => {
    const drawn = (text, href = "") => [...text].map((char) => [char, letters(span), href]);
    if (span.is === "link") return drawn(isPage(span.href) ? span.text : span.text.replace(/^\u00A0|\u00A0$/g, ""), span.href);
    if (!span.text.endsWith(MARK)) return drawn(span.text);
    const { text, href } = spans[i + 1];
    return [...drawn(span.text.slice(0, -MARK.length)), ...drawn("⧉ ", text.includes(href) ? "" : href)];
  });

/** A row without the blanks at its end. */
const withoutEnd = (row) => row.slice(0, row.findLastIndex(([char]) => char !== " ") + 1);

/**
 * The rows a Text of `room` cells breaks characters into: at a blank, or in a word wider than a row, the blanks where a row
 * ends left out. How the engine does it, as far as the cells seen say, which hold this to all of themselves below.
 */
function rowsOf(chars, room) {
  const rows = [[]];
  let used = 0;
  const next = () => {
    rows.push([]);
    used = 0;
  };
  const words = [[]];
  for (const one of chars) one[0] === "\n" || one[0] === " " ? words.push([one], []) : words.at(-1).push(one);
  for (const word of words.filter(({ length }) => length > 0)) {
    const cells = cellsOf(word.map(([char]) => char).join(""));
    // A blank past the end of a full row is the break itself.
    if (word[0][0] === "\n" || (word[0][0] === " " && used === room)) {
      next();
      continue;
    }
    // One wider than a row starts where it takes the fewer rows, as `wrap-ansi` has it.
    const isLess = cells > room && Math.floor((cells - 1) / room) < 1 + Math.floor((cells - (room - used) - 1) / room);
    if (used > 0 && used + cells > room && (cells <= room || isLess)) next();
    for (const one of word) {
      const wide = cellsOf(one[0]);
      if (used + wide > room) next();
      rows.at(-1).push(one);
      used += wide;
    }
  }
  return rows.map(withoutEnd);
}

const unmarked = (text) => [...text].map((char) => [char, "", ""]);

/**
 * The rows that draw a block's `lines` in `room` cells: a text's behind its lead, the later ones under the lead's end. Code
 * is a Markdown element's to draw, seen to be Claude Code's own cells: its lines less the fence's, of no known colour.
 */
const rowsOfLines = (lines, room) =>
  lines.flatMap(({ gap = 0, lead, code, row, ...line }) => {
    const rows =
      row !== undefined
        ? [withoutEnd(charsOf(row))]
        : code === undefined
          ? rowsOf(charsOf(spansIn({ lead, ...line }, { room, icons: { web: "", file: "" } })), room - lead.length).map((row, y) => withoutEnd([...unmarked(y === 0 ? lead : " ".repeat(lead.length)), ...row]))
          : code.split("\n").slice(1, -1).map((text) => [...text].map((char) => [char, undefined, ""]));
    return [...Array(gap).fill([]), ...rows];
  });

/** Rows as they are seen: a blank has no colour and is neither bold, italic nor faint, whatever its cell says (the terminal keeps the last one's). */
const asSeen = (rows) => rows.map((chars) => chars.map(([char, marks, href]) => [char, char === " " ? marks?.replace(/[BICD]/g, "") : marks, href].join("|")));

/** A captured row as such characters, without its first two cells, which it has besides. */
function seenRow(runs) {
  const chars = runs.flatMap(([text, marks, href = ""]) => [...text].map((char) => [char, marks, href]));
  return { start: chars.slice(0, 2).map(([char]) => char).join(""), chars: withoutEnd(chars.slice(2)) };
}

test("a block of the plugin's stands in the very cells Claude Code draws it in, less the look of a name", () => {
  let held = 0;
  const left = new Set();
  for (const { columns, reply, rows } of CELLS) {
    const { blocks, parts = [] } = laidAsWritten(reply, columns);
    let past = 0;
    const drawn = inShort(parts) ?? "";
    for (const [kind, start] of [["L", /^(?:[-*+]|\d+[.)])(?!\S)/], ["Q", /^>/], ["T", /^\|/]]) {
      // A table that is cut at the window's edge is a long one.
      const isLong = kind === "T" && rows.some((runs) => runs.at(-1)?.[0].endsWith("…"));
      const count = blocks.filter(({ markdown }) => start.test(markdown)).length;
      const own = drawn.match(new RegExp(kind, "g"))?.length ?? 0;
      if (isLong) assert.equal(own, 0, `${JSON.stringify(reply.slice(0, 40))} at ${columns} is a long table`);
      else if (own < count) left.add(reply);
    }
    for (const [i, part] of parts.entries()) {
      if (part.by === "claude") continue;
      const own = rowsOfLines(part.lines, columns - 2);
      const seen = rows.map(seenRow);
      const at = seen.findIndex(({ chars }, y) => y >= past && chars.map(([char]) => char).join("") === own[0].map(([char]) => char).join(""));
      const where = `${JSON.stringify(reply.slice(0, 40))} at ${columns}, part ${i}`;
      assert.ok(at >= 0, `${where}: ${JSON.stringify(own[0].map(([char]) => char).join(""))} is on no row`);
      const there = seen.slice(at, at + own.length).map(({ chars }, y) => chars.map((one) => (own[y][0]?.[1] === undefined ? [one[0], undefined, one[2]] : one)));
      assert.deepEqual(asSeen(own), asSeen(there), where);
      assert.deepEqual(seen.slice(at, at + own.length).map(({ start }) => start), own.map((_, y) => (i === 0 && y === 0 ? "● " : own[y].length === 0 ? "" : "  ")), where);
      // The blank rows above it, up to the part before it.
      if (i > 0) assert.equal(at - 1 - seen.findLastIndex(({ start }, y) => y < at && start !== ""), part.gap, `${where}: the blank rows above it`);
      if (i > 0 && parts[i - 1].by === "plugin") assert.equal(at, past + part.gap, where);
      past = at + own.length;
      held++;
    }
  }
  assert.ok(held >= 350,`${held} blocks held to their cells`);
  // Every table that is not long, every list but two, with a quote in an item, which is not told, and with a text right below
  // it, which has another row above it below an empty item, and every quote but the one right below a list.
  const quoteBelowList = CELLS.find(({ reply }) => reply.startsWith("- item one\n- item two\n> ")).reply;
  assert.deepEqual([...left], [CELLS.find(({ reply }) => reply.includes("> quote in item")).reply, "- ```\n  a\n  ```\nx", quoteBelowList]);
});

/** A name two letters shorter, on a line of a quote or a table: with its icon it has the cells the whole one was seen in. */
const narrowed = (reply) =>
  reply.replace(/^[>|].*$/gm, (line) => line.replace(/(?<!\()https?:[^\s|]+/g, (address) => `[${address}](${address})`).replace(/\[([^\]]+)..\]\(/g, "[$1]("));

test("a table has its icons wherever Claude Code was seen to draw one of its size whole, and none where it was seen to cut it", async () => {
  const held = { whole: 0, cut: 0 };
  for (const { columns, reply, rows } of CELLS) {
    const texts = rows.map((runs) => runs.map(([text]) => text).join(""));
    if (!texts.some((text) => text.includes("┌"))) continue;
    // A name of as many cells as the word it stands for, its icon among them, and a bare address as a word of its length, as the
    // plugin has a shorter one for it. Before one of an artifact stands a mark.
    const sized = reply
      .replace(/(?<!\()https?:[^\s|]+/g, (address) => "x".repeat(address.length + (address.includes("/artifact/") ? 2 : 0)))
      .replace(/^\| ([a-z]{4,})(?= )/gim, (_, word) => `| [${word}](https://x.com/a)`);
    const wrote = narrowed(sized);
    const isCut = texts.some((text) => text.endsWith("…"));
    // With no file there, as a name in code would be wider than the code that was seen.
    const iconsAt = async (width) => [...(await linkedReply(wrote, worldOf("none"), width)).text.matchAll(/➚/g)].length;
    const icons = await iconsAt(undefined);
    // One small table has no such word.
    if (icons === 0) continue;
    assert.deepEqual([wrote, columns, await iconsAt(columns)], [wrote, columns, isCut ? 0 : icons]);
    held[isCut ? "cut" : "whole"]++;
  }
  assert.ok(held.whole >= 46 && held.cut >= 10, JSON.stringify(held));
});

const isBlock = ({ type }) => type !== "space";
/** Top blocks as `marked` reads them, and the line ends between them as one. */
const shapes = (markdown) => tokensOf(markdown).map(({ type, raw }) => (type === "space" ? "" : `${type} ${raw.replace(/\s+$/, "")}`)).filter((one) => one !== "");

/** The blank rows Claude Code was seen to draw between two of `marked`'s tokens, or above the reply's first, with a blank line between them or none. */
function gapSeen(above, token, isApart) {
  if (above === undefined || above.type === "heading") return 1;
  if (above.codeBlockStyle === "indented") return 0;
  return Number(isApart || above.type === "blockquote" || (token.type === "blockquote" && above.type !== "list"));
}

/** The block that starts at `at` of a Markdown as `marked` reads it, and the blank rows above it; `{}` where none does. */
function blockAt(markdown, at) {
  let [start, above, isApart] = [0, undefined, false];
  for (const token of tokensOf(markdown)) {
    if (isBlock(token)) {
      if (start + token.raw.search(/\S/) === at) return { token, gap: gapSeen(above, token, isApart) };
      [above, isApart] = [token, false];
    } else isApart = true;
    start += token.raw.length;
  }
  return {};
}

const ROMAN = [["", "x", "xx", "xxx", "xl", "l", "lx", "lxx", "lxxx", "xc", "c"], ["", "i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix"]];
/** A number of a list so deep among others, up to 109. */
const numbered = (n, depth) => (depth === 1 ? String.fromCharCode(96 + n) : depth === 2 ? `${ROMAN[0][Math.floor(n / 10)]}${ROMAN[1][n % 10]}` : `${n}`);

/**
 * The lines of a list as the scout's own drawing of `marked`'s tokens had them, which had no cell other than Claude Code's
 * (agent-wiki, the note above, section 1): blank rows, what each starts with, and the code.
 */
function judgedLines({ ordered, start, items }, depth = 0, edge = "") {
  let blank = 0;
  const lines = [];
  const add = (line) => {
    lines.push({ gap: lines.length === 0 ? 0 : blank, ...line });
    blank = 0;
  };
  for (const [i, { tokens }] of items.entries()) {
    const mark = `${edge}${ordered ? `${numbered(start + i, depth)}.` : "-"} `;
    let lead = mark;
    const next = () => {
      const own = lead;
      lead = " ".repeat(mark.length);
      return own;
    };
    // A mark stands alone before what is no text.
    if (!["text", "paragraph", "heading", "checkbox"].includes(tokens[0]?.type)) add({ lead: next() });
    for (const token of tokens) {
      if (token.type === "space") blank = 1;
      else if (token.type === "list") {
        for (const { gap, ...line } of judgedLines(token, depth + 1, " ".repeat(mark.length))) {
          blank ||= gap;
          add(line);
        }
      } else if (token.type === "code") add({ code: token.raw.trimEnd() });
      else if (token.type !== "checkbox" || tokens.length === 1) {
        add({ lead: next() });
        if (token.type === "heading") blank = 1;
      }
    }
  }
  return lines;
}

/** A piece of an item's text, the blank before each word that reads as an item's number one no row ends at. */
const inItem = (piece) =>
  piece.is !== "text" || piece.code ? piece : { ...piece, text: piece.text.split(" ").reduce((said, word) => `${said}${/^\d{1,9}[.)](?!\w)/.test(word) ? "\u00A0" : " "}${word}`) };

const said = (spans) => spans.map(({ text }) => text).join("");
/** The words of a text, without the icon and the blanks of a name: one with no room has fewer. */
const wordsOf = (text) => text.replace(/[\u00A0➚▤]/g, "").split(/\s+/).filter((word) => word !== "");
/** The text of pieces as the plugin spells it, each name with its icon and blanks. */
const spelled = (pieces) => said(spansIn({ lead: "", text: pieces, marks: {} }, { room: Number.POSITIVE_INFINITY, icons: ICONS }));

/**
 * The lines of a quote, each what it starts with, after the quote's bar, its text and the marks it has at least, as the scout
 * saw them (agent-wiki, the note above, section 3, and the last section of 2026-12-31-a-name-that-wraps-and-a-live-reply-
 * drawn-by-the-plugin-2.1.358.md): one of the bar alone where a blank line stands, and below a heading.
 */
const quotedLines = (blocks, edge = "") =>
  blocks.flatMap((block, i) => {
    const marks = block.kind !== "heading" ? "I" : block.level === 1 ? "BIU" : "BI";
    const own = () => {
      if (block.kind === "quote") return quotedLines(block.blocks, `${edge}▎ `);
      if (block.kind !== "list") return spelled(block.text).split("\n").map((line) => [edge, line, marks]);
      return block.items.flatMap(({ blocks: [text, ...lists] }, n) => {
        const mark = `${edge}${block.first === undefined ? "-" : `${block.first + n}.`} `;
        return [[mark, spelled(text.text), marks], ...quotedLines(lists, " ".repeat(mark.length))];
      });
    };
    return [...(i > 0 && (block.isApart || blocks[i - 1].kind === "heading") ? [[edge, "", ""]] : []), ...own()];
  });

/** What is wrong with the rows of a quote in `room` cells: one with no bar or too wide, a word lost, doubled or cut, and a line that goes on before its row is full or not at its edge. */
function faultsOfQuote({ blocks }, rows, room) {
  const faults = [];
  const texts = rows.map(said);
  if (texts.some((text) => !text.startsWith("▎ ") || cellsOf(text) > room)) faults.push("a row with no bar, or too wide");
  if (rows.some(([bar, ...row]) => bar.is !== "bar" || row.some(({ is, marks, text }) => !marks.italic || (is === "bar") !== text.startsWith("▎")))) faults.push("a row not in italics, or a bar that is none");
  let at = 0;
  for (const [lead, text, marks] of quotedLines(blocks)) {
    const left = [...wordsOf(text)];
    const blanks = Math.max(1, ...(text.match(/ +/g) ?? []).map((run) => run.length));
    // The cell of the blank below a full row, which is not shown.
    let hidden = 0;
    for (let n = 0; n === 0 || left.length > 0; n++, at++) {
      const row = texts[at]?.slice(2);
      const own = n === 0 ? row?.slice(lead.length) : row;
      const words = wordsOf(own ?? "");
      if (row === undefined || (n === 0 ? !row.startsWith(lead) : /^ /.test(row)) || (n > 0 && words.length === 0) || !isDeepStrictEqual(left.splice(0, words.length), words)) return [...faults, `row ${at} ${JSON.stringify(row)} is not ${JSON.stringify(lead)} and what goes on of ${JSON.stringify(text)}`];
      // A name that runs has no line under it.
      if (rows[at].slice(1).some((span) => [...marks].some((mark) => !letters(span).includes(mark) && !(mark === "U" && span.is === "runs")))) faults.push(`row ${at} has not the marks ${marks}`);
      // The word that goes on has no room before.
      const used = hidden + cellsOf(row);
      const next = texts[at + 1]?.slice(2).split(" ")[0];
      if (used > room - 2) faults.push(`row ${at} has no room for the blank below a full row`);
      if (left.length > 0 && used + blanks + cellsOf(next ?? "") <= room - 2) faults.push(`row ${at} has room for ${JSON.stringify(next)}`);
      hidden = Number(used === room - 2);
    }
  }
  return at === rows.length ? faults : [...faults, `${rows.length - at} rows too many`];
}

/** What is wrong with the rows of a table in a window of `columns`: a border out of line, one too wide or too tall, a word lost, doubled or cut, a cell not aligned as it says, and a row broken before it is full. */
function faultsOfTable({ aligned, rows: cells }, rows, columns) {
  const faults = [];
  const texts = rows.map(said);
  const widths = texts[0].slice(1, -1).split("┬").map((line) => line.length - 2);
  const across = (from, between, to) => `${from}${widths.map((width) => "─".repeat(width + 2)).join(between)}${to}`;
  const most = cells[0].map((_, i) => Math.max(3, ...cells.map((row) => cellsOf(spelled(row[i])))));
  const least = cells[0].map((_, i) => Math.max(3, ...cells.flatMap((row) => spelled(row[i]).split(" ").map(cellsOf))));
  const wide = (widths) => widths.reduce((sum, width) => sum + width + 3, 1);
  if (wide(widths) > columns - 4) faults.push("wider than a table is");
  if (wide(most) <= columns - 4 ? !isDeepStrictEqual(widths, most) : widths.some((width, i) => width < least[i] || width > most[i]) || wide(widths) + widths.length <= columns - 4) faults.push(`columns of ${widths}, with texts of ${most} and words of ${least}`);
  if (texts[0] !== across("┌", "┬", "┐") || texts.at(-1) !== across("└", "┴", "┘")) faults.push("no border around it");

  /** The cells of a row, by where the borders stand, a wide character two of them. */
  const split = (text) => {
    const placed = [...text].flatMap((char) => [char, ...Array(Math.max(0, cellsOf(char) - 1)).fill("")]);
    let past = 1;
    const own = widths.map((width) => {
      const cell = placed.slice(past, past + width + 2).join("");
      if (placed[past + width + 2] !== "│" || !cell.startsWith(" ") || !cell.endsWith(" ")) faults.push(`a border out of line in ${JSON.stringify(text)}`);
      past += width + 3;
      return cell.slice(1, -1);
    });
    return placed.length === past && placed[0] === "│" ? own : [...own, faults.push(`a row too long: ${JSON.stringify(text)}`)];
  };
  const drawn = [[]];
  for (const text of texts.slice(1, -1)) text === across("├", "┼", "┤") ? drawn.push([]) : drawn.at(-1).push(split(text));
  if (drawn.length !== cells.length) return [...faults, `${drawn.length} rows, not ${cells.length}`];

  for (const [n, lines] of drawn.entries()) {
    for (const [i, width] of widths.entries()) {
      const own = lines.map((line) => line[i]);
      const filled = own.filter((text) => text.trim() !== "");
      const where = `${JSON.stringify(own)}, cell ${i} of row ${n},`;
      if (!isDeepStrictEqual(own.flatMap(wordsOf), wordsOf(spelled(cells[n][i])))) faults.push(`${where} is ${JSON.stringify(spelled(cells[n][i]))}`);
      if (filled.length > 4) faults.push(`${where} is too tall`);
      const above = own.findIndex((text) => text.trim() !== "");
      if (above >= 0 && above !== Math.floor((lines.length - filled.length) / 2)) faults.push(`${where} is not in the middle`);
      for (const [y, text] of filled.entries()) {
        const [before, after] = [/^ */, / *$/].map((blanks) => blanks.exec(text)[0].length);
        // The blanks between two words, one or of code two, stand on at a row's end or at the next one's start.
        const blanks = Math.max(0, ...(spelled(cells[n][i]).match(/ +/g) ?? []).map((run) => run.length));
        const align = n === 0 ? "center" : aligned[i];
        if (align === "center" ? Math.abs(before - after) > 1 + 2 * blanks : (align === "right" ? after : before) > blanks) faults.push(`${where} is not aligned ${align}`);
        const next = filled[y + 1]?.replace(/^ +/, "").split(" ")[0];
        if (next !== undefined && cellsOf(text.replace(/^ +| +$/g, "")) + 2 * blanks + cellsOf(next) < width) faults.push(`${where} has room for ${JSON.stringify(next)}`);
      }
    }
  }
  return faults;
}

/**
 * The links among `marked`'s tokens, at any depth, that a Markdown element draws as text, as they lead to no page and no file by
 * its address (d.ts 2.1.358, MarkdownProps.text, 8725). A mail address is text in a reply too.
 */
const leadingElsewhere = (tokens = []) =>
  tokens.flatMap((token) => {
    const own = token.type === "link" && !/^(?:https?|file|mailto):/i.test(token.href) ? [token.raw] : [];
    const cells = token.type === "table" ? [token.header, ...token.rows].flat() : [];
    return [...own, ...[token, ...(token.items ?? []), ...cells].flatMap((holder) => leadingElsewhere(holder.tokens))];
  });

/**
 * What is wrong with the `parts` of a reply in a window of `columns`: a block in none, in two or out of turn, one Claude Code
 * would read otherwise by itself, other blank rows than it draws, a name cut, a link drawn as text, or what a `Link` or a Text
 * refuses.
 */
function faultsOfParts({ markdown, blocks, parts }, columns) {
  const faults = [];
  let next = 0;
  for (const { by, gap, ...part } of parts) {
    const first = blocks[next];
    if (first === undefined) return [...faults, "a part past the last block"];
    if (by === "plugin") {
      const judged = blockAt(markdown.replace(/\r\n?/g, "\n"), markdown.slice(0, first.at + first.markdown.search(/\S/)).replace(/\r\n?/g, "\n").length);
      if (gap !== judged.gap) faults.push(`${gap} blank rows above ${JSON.stringify(first.markdown)}, not ${judged.gap}`);
      const all = part.lines.flatMap(({ row, text, ...line }) => row ?? (text === undefined ? [] : spansIn({ text, ...line }, { room: columns - 2, icons: ICONS })));
      for (const { text } of all.filter(({ is, href, text }) => is === "link" && isPage(href) && /^\u00A0|\u00A0$/.test(text))) faults.push(`a blank at an end of the page's link ${JSON.stringify(text)}, which has no fill`);
      if (first.kind === "quote" || first.kind === "table") {
        const rows = part.lines.map(({ row }) => row);
        if (rows.flat().some(({ text }) => /\p{Cc}/u.test(text))) faults.push(`a character refused in ${JSON.stringify(rows)}`);
        faults.push(...(first.kind === "quote" ? faultsOfQuote(first.drawn(), rows, columns - 2) : faultsOfTable(first.drawn(), rows, columns)));
        next++;
        continue;
      }
      const texts = part.lines.filter(({ text }) => text !== undefined);
      const pieces = piecesIn(first.drawn());
      if (!isDeepStrictEqual(texts.flatMap(({ text }) => text), first.kind === "list" ? pieces.map(inItem) : pieces)) faults.push(`${JSON.stringify(first.markdown)} is not the part's block`);
      const lines = part.lines.map(({ gap, lead, code }) => (code === undefined ? { gap, lead } : { gap, code }));
      const own = judged.token?.type === "list" ? judgedLines(judged.token) : [{ gap: 0, lead: "" }];
      if (!isDeepStrictEqual(lines, own)) faults.push(`the lines are ${JSON.stringify(lines)}, not ${JSON.stringify(own)}`);
      for (const line of texts) {
        const spans = spansIn(line, { room: columns - 2, icons: ICONS });
        if (spans.some(({ is, text }) => /[^\P{Cc}\n]/u.test(text) || (is === "link" && text.includes("\n")))) faults.push(`a character refused in ${JSON.stringify(spans)}`);
        const said = line.text.map((piece) => (piece.is === "link" ? piece.label.map(({ text }) => text).join("") : piece.text));
        let at = 0;
        const drawn = spans.map(({ text }) => text).join("");
        for (const text of said) at = drawn.indexOf(text, at) + text.length;
        if (at < said.join("").length) faults.push(`${JSON.stringify(said)} is drawn as ${JSON.stringify(drawn)}`);
      }
      next++;
      continue;
    }
    // From where its first block starts, or the reply, to the next one the plugin draws, or the reply's end.
    faults.push(...(part.isRow ? [] : leadingElsewhere(tokensOf(part.markdown))).map((raw) => `a Markdown element draws ${JSON.stringify(raw)} as text`));
    const from = next === 0 ? 0 : first.at;
    const to = from + part.markdown.length;
    next = blocks.findIndex(({ at }) => at >= to);
    if (next < 0) next = blocks.length;
    if (part.markdown !== markdown.slice(from, to) || markdown.slice(to, blocks[next]?.at).trim() !== "") faults.push(`${JSON.stringify(part.markdown)} is no run of blocks`);
  }
  if (next !== blocks.length) faults.push(`${blocks.length - next} blocks in no part`);
  else if (parts.at(-1).by === "plugin" && markdown.slice(blocks.at(-1).at + blocks.at(-1).markdown.length).trim() !== "") faults.push("the reply's end is in no part");
  // Each run of Claude Code's read by itself is what stood there in the whole. A block of the same text reads the same in it, as
  // Claude Code reads no definitions: `[a][1]` is text, wherever `[1]: ...` stands (2.1.358, observed: reply-blocks.mjs).
  const alone = parts.flatMap(({ by, ...part }, i) => (by === "claude" ? shapes(part.markdown) : [`own ${i}`]));
  const whole = shapes(markdown);
  let from = 0;
  for (const shape of alone.filter((one) => !one.startsWith("own "))) {
    const found = whole.indexOf(shape, from);
    if (found < 0) faults.push(`${JSON.stringify(shape)} is read otherwise in the whole`);
    from = Math.max(from, found + 1);
  }
  return faults;
}

const ICON = /[➚▤]\u00A0/g;
/** The tables of a Markdown that Claude Code draws as tables, in none of its quotes, and the links anywhere in some tokens. */
const tablesIn = (tokens = []) => tokens.flatMap((token) => (token.type === "table" ? [token] : token.type === "list" ? token.items.flatMap((item) => tablesIn(item.tokens)) : []));
const linksIn = (tokens = []) => tokens.flatMap((token) => [...(token.type === "link" ? [`${bared(nameOf(token.text))} ${token.href}`] : []), ...[token, ...(token.items ?? []), ...(token.type === "table" ? [token.header, ...token.rows].flat() : [])].flatMap(({ tokens }) => linksIn(tokens))]);
/** A Markdown without its icons, and without what code alone is marked with, which a name that runs has after its icon and may have or not without. */
const bared = (markdown) => markdown.replace(ICON, "").replace(/[`\\]/g, "");
/** A label less the folders and the line a name has behind its icon alone, where Claude wrote neither. */
const nameOf = (label) => label.replace(/[*_`]/g, "").replace(/^.*(?:\/|\\(?=[a-z\d]))|:\d+(?:-\d+)?$/gi, "");
const textAlone = (markdown) => bared(markdown.replace(/\[([^[\]]*)\]\(/g, (_, label) => `[${nameOf(label)}](`));

/**
 * The icons gone from lines that look like a table and are an item's text, as no blank line stands between the item and their
 * head, which is left of its text or beside a list that is none for some. Which it is `marked` tells by more than the plugin
 * reads, which takes them for a table (`tables` of markdown.ts).
 */
function goneBelowItems(whole, markdown) {
  const [before, after] = [whole, markdown].map((text) => text.split("\n"));
  const inTables = new Set(tablesIn(tokensOf(whole)).flatMap(({ raw }) => raw.split("\n").map((line) => line.trim())));
  const isBlank = (line) => line.trim() === "";
  const indentOf = (line) => line.search(/\S/);
  const isItems = (above, head) => /^\s*(?:[*+-]|\d{1,9}[.)])(?:\s|$)/.test(above) || indentOf(above) > indentOf(head);
  /** Whether line `i` is in a table by its looks, under the last head before it, with an item and no quote's text right above that. */
  const isBelowItem = (i) => {
    const lines = before.slice(before.findLastIndex((line, n) => n < i && isBlank(line)) + 1, i + 2);
    const head = lines.findLastIndex((line, n) => /^[\s:|-]*-[\s:|-]*$/.test(lines[n + 1] ?? "") && `${line}${lines[n + 1]}`.includes("|"));
    const above = lines.slice(0, Math.max(0, head));
    return above.some((line) => isItems(line, lines[head])) && !above.some((line) => /^\s*>/.test(line));
  };
  const gone = (line, i) => (line.match(ICON)?.length ?? 0) - (after[i]?.match(ICON)?.length ?? 0);
  return before.reduce((sum, line, i) => sum + (gone(line, i) > 0 && !inTables.has(line.trim()) && isBelowItem(i) ? gone(line, i) : 0), 0);
}

/**
 * What is wrong with the `markdown` Claude Code is handed in a window, by the one it is handed in none, where every name has its
 * icon: a table with some of its icons, one out of a table gone but for `goneBelowItems` and where no one can tell whether it is
 * one (`isUnsure`), another text, and a link gone, new or
 * leading elsewhere.
 */
function faultsOfIcons(whole, markdown) {
  const faults = [];
  const [before, after] = [whole, markdown].map(tokensOf);
  const counts = [before, after].map((tokens) => tablesIn(tokens).map(({ raw }) => raw.match(ICON)?.length ?? 0));
  const all = [whole, markdown].map((text) => text.match(ICON)?.length ?? 0);
  const gone = counts[0].reduce((sum, count, i) => sum + count - counts[1][i], 0);
  if (counts[0].length !== counts[1].length || counts[1].some((count, i) => count !== 0 && count !== counts[0][i])) faults.push(`tables of ${counts[1]} icons, not ${counts[0]} or none`);
  if (all[0] - all[1] !== gone && all[0] - all[1] !== gone + goneBelowItems(whole, markdown) && !isUnsure(whole)) faults.push(`${all[0] - all[1]} icons gone, and ${gone} of them in a table`);
  if (textAlone(whole) !== textAlone(markdown)) faults.push(`another text: ${JSON.stringify(markdown)}`);
  if (!isDeepStrictEqual(linksIn(before), linksIn(after))) faults.push(`other links: ${JSON.stringify(linksIn(after))}, not ${JSON.stringify(linksIn(before))}`);
  return faults;
}

/** A text as it is drawn, without what the plugin adds to it or takes off on purpose: icons, the marks of code and a page's scheme. */
const less = (text) => bared(text).replace(/https?:\/\//g, "");
/** What Claude Code draws of a Markdown of texts and tables: each text, and of a table its columns and each cell. */
const textsDrawn = (markdown) =>
  tokensOf(markdown)
    .filter(isBlock)
    .flatMap(({ type, tokens = [], header, rows }) => (type === "table" ? [header.length, ...[header, ...rows].flat().map((cell) => less(shownBy(cell.tokens)))] : [less(shownBy(tokens))]));

/** A table's words as they stand in a text of it, in one: no mark, no border, and not where a link leads. */
const wordsAlone = (text) => less(text.replace(/\]\([^()]*\)/g, "")).replace(/[|*[\]\s\u00A0⧉]+/g, "");

/**
 * What is lost or moved of a `reply` of texts and tables: a text or a cell that Claude Code draws otherwise of the `markdown` it
 * is handed than of the reply itself, and a table of the plugin's `blocks` without one of the words that stand in the reply.
 * A link taken off a file that runs is its label alone: no more the address Claude Code writes beside one with a title, nor,
 * where a backtick has no end, the marks of what is a link for some and code for others. An address with a `|` is the other way
 * round: in lines that look like a table the plugin writes it out, as nothing else would keep the `|` (`faultsOfMarks`).
 */
function faultsOfWords(reply, markdown, blocks) {
  const labelled = (text) => {
    if (typeof text !== "string") return text;
    const titled = text.replace(/ \(setup\.exe\) \("[^"]*"\)| \(my\|setup\.exe\)/g, "");
    return isUnsure(reply) ? titled.replace(/\[([^[\]]*)\]\([^()]*\)/g, "$1") : titled;
  };
  const [was, is] = [reply, markdown].map((text) => textsDrawn(text).map(labelled));
  const at = was.findIndex((text, i) => text !== is[i]);
  const moved = isDeepStrictEqual(was, is) ? [] : [`${JSON.stringify(was[at] ?? "nothing")} is drawn as ${JSON.stringify(is[at])}, in ${JSON.stringify(markdown)}`];
  const lost = blocks.flatMap((block) => {
    const told = block.kind === "table" ? block.drawn() : undefined;
    if (told === undefined) return [];
    const [own, drawn] = [reply.slice(block.start, block.end).split("\n").toSpliced(1, 1).join("\n"), spelled(piecesIn(told))].map(wordsAlone);
    return own === drawn ? [] : [`a table of ${JSON.stringify(own)} has ${JSON.stringify(drawn)}`];
  });
  return [...moved, ...lost];
}

/**
 * The lines of a Markdown less what the plugin's links and icons are written with, and less blanks: each link of its own, by its
 * icon or by the file's whole address, which the draw gives none, as its label, and so one to `a.ts` with no title, as a link
 * parted from one in its label is two.
 */
const lessMarks = (markdown) =>
  markdown
    .replace(/(?<!!\[[^[\]]*)\]\(a\.ts\)/g, "")
    .replace(/\[((?:\\.|[^\]\\])*)\]\((?:(?<=\[[➚▤]\u00A0(?:\\.|[^\]\\])*\]\()|file:[^()]*\/a\.ts)[^()]*\)/g, (_, label) => label.replace(/\\(.)/g, "$1"))
    .split("\n")
    .map((line) => line.replace(/[➚▤\s`"'()[\]<>]/g, ""));

/** Whether each character of `part` stands in `whole`, in its turn. */
function isHeldIn(part, whole) {
  let at = -1;
  return [...part].every((char) => (at = whole.indexOf(char, at + 1)) >= 0);
}

/**
 * What the plugin has done to the lines of a `reply` that look like a table in the `markdown` Claude Code is handed, past its
 * links and icons: a line more or less, one with a character that did not stand there (a `\` above all, which `less` leaves
 * out; not a blank, which may part two codes), one split into other cells, and the row under a head changed at all.
 */
function faultsOfMarks(reply, markdown) {
  const [was, is] = [reply, markdown].map((text) => text.split("\n"));
  const [held, own] = [reply, markdown].map(lessMarks);
  if (was.length !== is.length) return [`${is.length} lines, not ${was.length}: ${JSON.stringify(markdown)}`];
  return was.flatMap((line, i) => {
    const said = JSON.stringify(is[i]);
    const [before, after] = [line, is[i]].map(splitRow);
    if (/^[|-]+$/.test(line) && line !== is[i]) return [`the row under the head is ${said}`];
    if (!isHeldIn(own[i], held[i])) return [`a character of the plugin's own in ${said}`];
    return before.cells.length === after.cells.length && before.closed === after.closed ? [] : [`other cells in ${said}`];
  });
}

/** Whether the lines of a reply are a table anywhere, in which a `\` before a `|` is not drawn. */
const holdsTable = (reply) => tokensOf(reply).some(({ type }) => type === "table");

test(`of ${count} texts drawn from seed ${seed} that look like a table, none has a mark of the plugin's own, or a line that is split or ends elsewhere`, async () => {
  const faults = [];
  let texts = 0;
  for (let index = 0; index < count; index++) {
    const reply = drawnLikeTable(seed, index);
    if (holdsTable(reply)) continue;
    texts++;
    for (const world of Object.values(WORLDS)) {
      const { text } = await linkedReply(reply, world, 130);
      faults.push(...faultsOfMarks(reply, text).map((what) => ({ what, reply, index, on: world.name })));
    }
  }
  faults.sort((a, b) => a.reply.length - b.reply.length);
  const shown = faults.slice(0, 10).map(({ what, reply, index, on }) => `${what}\n  ${index} of seed ${seed} (${on}): ${JSON.stringify(reply)}`);
  assert.ok(faults.length === 0, `faults: ${faults.length}, the shortest reply first\n\n${shown.join("\n\n")}\n`);
  if (count >= 1000) assert.ok(texts / count > 0.5, `${texts} of ${count} are text`);
});

test("the judge finds a mark before the row under a head, one before a `|`, a `|` gone, a backtick left open and two lines in one", () => {
  const reply = 'some `code\n|a|b|\n|---|---|\n|c` [x](setup.exe "a|b")|d|';
  assert.deepEqual(faultsOfMarks(reply, `some \`code\n|a|b|\n|---|---|\n|c\` ${ICONS.file}x (setup.exe) ("a|b")|d|`), []);
  for (const [from, to] of [["\n|---", "\n\\|---"], ["a|b\")", "a\\|b\")"], ['[x](setup.exe "a|b")', "x"], ["[x]", "`x"], ["\n|c", " |c"], ["|d|", "|d||"]]) {
    assert.notDeepEqual(faultsOfMarks(reply, reply.replace(from, to)), [], to);
  }
});

for (const [what, drawn, kinds, share] of [
  // Of replies as they come nearly all is drawn; less than half of this draw would be a layout that gives up.
  ["replies", (index) => textOf(drawnReply(seed, index)), { paragraph: "P", heading: "H" }, 0.5],
  // Most of these hold something that was not seen in an item.
  ["lists", (index) => drawnList(seed, index), { list: "L" }, 0.1],
  // Nor in a quote; and many of these are long, in windows of any width.
  ["quotes", (index) => drawnQuote(seed, index), { quote: "Q" }, 0.1],
  ["tables", (index) => drawnTable(seed, index), { table: "T" }, 0.1],
]) {
  test(`of ${count} ${what} drawn from seed ${seed}, cut off anywhere and at any width, every block is in one part, in its turn and as it was read`, async () => {
    const faults = [];
    let [named, own] = [0, 0];

    for (let index = 0; index < count; index++) {
      const below = randomFrom(Math.imul(seed, 7919) ^ index);
      const whole = drawn(index);
      for (const world of Object.values(WORLDS)) {
        // Every other one as it ends while it is still being written.
        const reply = below(2) === 0 ? whole : whole.slice(0, below(whole.length + 1));
        const columns = 4 + below(160);
        const { parts, ...read } = await laid(reply, { columns, hasBullet: !world.isMac, world });
        if (parts !== undefined) faults.push(...faultsOfParts({ ...read, parts }, columns).map((what) => ({ what, reply, index, on: `${world.name}, ${columns} columns` })));
        const inNone = await linkedReply(reply, world);
        faults.push(...faultsOfIcons(inNone.text, read.markdown).map((what) => ({ what, reply, index, on: `${world.name}, ${columns} columns` })));
        // What a quote or a table holds is read as `marked` does, as these draw more of them than reply-pieces.test.mjs. In no
        // window: a table that is cut in this one is handed over without the icons its pieces have.
        if (what === "quotes" || what === "tables") faults.push(...faultsOfBlocks(reply, inNone.text, inNone.blocks()).map(({ what }) => ({ what, reply, index, on: world.name })));
        if (what === "tables") faults.push(...faultsOfWords(reply, read.markdown, read.blocks).map((what) => ({ what, reply, index, on: `${world.name}, ${columns} columns` })));
        named += read.blocks.filter((block) => block.holdsName && block.kind in kinds && block.drawn() !== undefined).length;
        own += (parts ?? []).filter((part) => part.by === "plugin" && Object.values(kinds).includes(kindOf(part))).length;
      }
    }

    faults.sort((a, b) => a.reply.length - b.reply.length);
    const shown = faults.slice(0, 10).map(({ what, reply, index, on }) => `${what}\n  ${index} of seed ${seed} (${on}): ${JSON.stringify(reply)}`);
    assert.ok(faults.length === 0, `faults: ${faults.length}, the shortest reply first\n\n${shown.join("\n\n")}\n`);
    if (count >= 1000) assert.ok(own / named > share, `${own} of ${named} blocks (${Object.keys(kinds)}) with a name are the plugin's`);
  });
}

test("the judge finds a block left out, doubled or out of turn, other blank rows, and a link drawn as text", async () => {
  const reply = `One.\n\n- ${LINK}\n- b\n\n  c\n\n# ${LINK}\nTwo.`;
  const read = await laid(reply);
  const [one, link, heading, two] = read.parts;
  const [first, ...lines] = link.lines;

  assert.deepEqual(faultsOfParts(read, 130), []);
  for (const parts of [
    [one, link, heading],
    [link, heading, two],
    [one, link, link, heading, two],
    [one, heading, link, two],
    [one, { ...link, gap: 0 }, heading, two],
    [one, { ...link, lines }, heading, two],
    [one, { ...link, lines: [{ ...first, lead: "  " }, ...lines] }, heading, two],
    [one, { ...link, lines: [first, ...lines.map((line) => ({ ...line, gap: 0 }))] }, heading, two],
    [one, link, heading, { ...two, markdown: "Tw" }],
    [{ ...one, markdown: "One.\n\na" }, link, heading, two],
  ]) {
    assert.notDeepEqual(faultsOfParts({ ...read, parts }, 130), [], inShort(parts));
  }

  // A page's link in a row, with the blanks a fill would have.
  const page = await laid("> [x](https://x.com/a)");
  const filled = page.parts.map((part) => ({ ...part, lines: part.lines.map(({ row }) => ({ row: row.map((span) => (span.is === "link" ? { ...span, text: `\u00A0${span.text}\u00A0` } : span)) })) }));
  assert.deepEqual(faultsOfParts(page, 130), []);
  assert.deepEqual(faultsOfParts({ ...page, parts: filled }, 130), ['a blank at an end of the page\'s link "\u00A0➚\u00A0x\u00A0", which has no fill']);

  // A link that leads to no page and no file by its address, in a Markdown element.
  const folder = await laid(`${LINK}\n\n- [x](docs/) \n- b\n\n${LINK}`);
  const [before, row, after] = folder.parts;
  assert.deepEqual(faultsOfParts(folder, 130), []);
  assert.deepEqual(faultsOfParts({ ...folder, parts: [before, { ...row, isRow: false }, after] }, 130), ['a Markdown element draws "[x](docs/)" as text']);
});

test("the judge finds an icon gone where no table is cut, one of several in a table, and a name or a link that changed with it", async () => {
  const reply = `see a.ts\n\n${tableOf(["a", "b"], ["`src/a.ts`", "[x](b.ts)"])}`;
  const [whole, markdown] = [await handed(reply, undefined), await handed(reply, 15)];
  assert.notEqual(whole, markdown);
  assert.deepEqual(faultsOfIcons(whole, markdown), []);
  for (const broken of [markdown.replace(ICON, ""), whole.replace("|[▤\u00A0", "|["), markdown.replace("[x]", "[y]"), markdown.replace("app/b.ts", "app/c.ts"), markdown.replace(/\[x\]\([^)]*\)/, "x")]) {
    assert.notDeepEqual(faultsOfIcons(whole, broken), [], broken);
  }

  // Of text that looks like a table, that right below an item alone may lose its icons, and no other line beside it.
  const [name, bare] = [fileLink("a.ts"), fileLink("a.ts", "")];
  const below = (lead, named, text) => `${lead}${tableOf(["a"], [named])}\n\n${text}`;
  assert.deepEqual(faultsOfIcons(below("- a\n  * \n", name, name), below("- a\n  * \n", bare, name)), []);
  for (const [lead, text] of [["- a\n  * \n", bare], ["- a\n\n    > b\n", name], ["> b\n", name]]) {
    assert.notDeepEqual(faultsOfIcons(below(lead, name, name), below(lead, bare, text)), [], lead);
  }
});

test("the judge finds a word of a table lost, and one in another cell, in text that was a table or in a table that was text", async () => {
  const reply = `see\n\n${tableOf(["a", "b"], ["`src/a.ts`", "`c || d` **e**"], ["f", "g"])}`;
  const { text, blocks: read } = await linkedReply(reply, WORLDS.windows);
  const blocks = read();
  assert.deepEqual(faultsOfWords(reply, text, blocks), []);
  for (const broken of [text.replace("g|", "|"), text.replace("|f|g|", "|f g||"), text.replace("|f|g|", "|g|f|"), text.replace("`c || d`", "c || d"), text.replace("|---|---|", "|---|")]) {
    assert.notDeepEqual(faultsOfWords(reply, broken, blocks), [], broken);
  }
  assert.notDeepEqual(faultsOfWords("|a|\n|---|\n|b|c|", "|a|\n|---|\n|b|", []), []);
  const [see, table] = blocks;
  const told = table.drawn();
  assert.notDeepEqual(faultsOfWords(reply, text, [see, { ...table, drawn: () => ({ ...told, rows: told.rows.map((row) => row.with(1, [])) }) }]), []);
});

test("the judge finds a row of a quote or a table broken, filled or drawn otherwise", async () => {
  const plain = (text) => ({ is: "text", text, marks: {} });
  /** The faults of a reply's one part with its rows changed, and none as it is. */
  const faultsWith = async (reply, columns, change) => {
    const read = await laid(reply, { columns });
    assert.deepEqual(faultsOfParts(read, columns), []);
    const rows = change(read.parts[0].lines.map(({ row }) => row));
    return faultsOfParts({ ...read, parts: [{ ...read.parts[0], lines: rows.map((row) => ({ row })) }] }, columns);
  };

  for (const [what, change] of [
    ["a row left out", (rows) => rows.slice(0, -1)],
    ["a row doubled", (rows) => [...rows, rows.at(-1)]],
    ["no bar", ([first, ...rows]) => [first.slice(1), ...rows]],
    ["no inner bar", (rows) => [...rows.slice(0, -1), rows.at(-1).toSpliced(1, 1)]],
    ["a bar where a line goes on", ([first, second, ...rows]) => [first, second.toSpliced(1, 0, { is: "bar", text: "▎ ", marks: { italic: true } }), ...rows]],
    ["an upright word", ([first, ...rows]) => [[first[0], ...first.slice(1).map((span) => ({ ...span, marks: {} }))], ...rows]],
    ["a word left out", ([first, second, ...rows]) => [first, [second[0], ...second.slice(2)], ...rows]],
    ["a row broken before it is full", ([first, ...rows]) => [first.slice(0, 2), [first[0], ...first.slice(2)], ...rows]],
  ]) {
    assert.notDeepEqual(await faultsWith(`> ${LINK} and **more** of it that goes on to another row\n> > b`, 40, change), [], what);
  }

  for (const [what, change] of [
    ["a heading as thin as a text", ([first, ...rows]) => [[first[0], ...first.slice(1).map((span) => ({ ...span, marks: { italic: true } }))], ...rows]],
    ["no row of the bar alone below a heading", ([first, , ...rows]) => [first, ...rows]],
    ["a word in the cell of a blank that is not shown", (rows) => [...rows.slice(0, 3), [...rows[3], { ...plain(" b"), marks: { italic: true } }]]],
  ]) {
    assert.notDeepEqual(await faultsWith(`> ## ${LINK}\n> ${"1".repeat(20)} ${"2".repeat(18)} b`, 4 + 20, change), [], what);
  }

  const table = `| File | n |\n|---|--:|\n| ${LINK} and words to fill another row of it, and more | 5 |\n| b | 12345 |`;
  const from = (row, text, other) => row.map((span) => (span.text.includes(text) ? { ...span, text: span.text.replace(text, other) } : span));
  for (const [what, change] of [
    ["no last border", (rows) => rows.slice(0, -1)],
    ["no rule between two rows", (rows) => rows.filter((row) => !said(row).startsWith("├") || row === rows[2])],
    ["a cell on the left of its column", (rows) => rows.map((row) => (said(row).includes(" 5 │") ? [plain(said(row).replace("    5 ", "5     "))] : row))],
    ["a word left out", (rows) => rows.map((row) => from(row, "words", "     "))],
    ["a border a cell further", (rows) => rows.toSpliced(1, 1, [plain(`${said(rows[1]).slice(0, -1)} │`)])],
    ["a cell at the top", (rows) => [...rows.slice(0, 3), rows[4], rows[3], ...rows.slice(5)]],
    ["a column wider than its texts", (rows) => rows.map((row) => [plain(said(row).replace(/(.)(.)$/, (_, blank, end) => `${blank}${blank}${end}`))])],
  ]) {
    assert.notDeepEqual(await faultsWith(table, 50, change), [], what);
  }
});
