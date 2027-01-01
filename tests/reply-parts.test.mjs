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
import { isDeepStrictEqual, parseArgs } from "node:util";
import { hooksOf } from "./plugin-source.mjs";
import { ICONS, repliesAt } from "./replies.mjs";
import { piecesIn, tokensOf } from "./reply-blocks.mjs";
import { drawnList, drawnReply, randomFrom, textOf, WORLDS } from "./reply-cases.mjs";

const { values: options } = parseArgs({ options: { seed: { type: "string", default: "1" }, replies: { type: "string", default: "4000" } } });
const [seed, count] = ["seed", "replies"].map((name) => {
  // `50,000` is no number, and a draw of none would pass.
  if (!/^\d+$/.test(options[name]) || (name === "replies" && Number(options[name]) === 0)) throw new Error(`--${name} "${options[name]}": a whole number`);
  return Number(options[name]);
});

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
  const { text: markdown, blocks: read } = await linkedReply(reply, world);
  const blocks = read();
  return { markdown, blocks, parts: layoutOf({ markdown, blocks }, { columns, hasBullet }) };
}

/** Parts in short: `P`, `H` and `L` a paragraph, a heading and a list of the plugin's, `next` a row of Claude Code's own and `md` its Markdown, each after its blank rows. */
const inShort = (parts) =>
  parts?.map((part) => {
    const [line] = part.lines ?? [];
    return `${part.gap} ${part.by === "claude" ? (part.isRow ? "next" : "md") : line.lead !== "" ? "L" : line.marks.bold ? "H" : "P"}`;
  }).join(", ");

const LINK = "a [x](src/a.ts)";

test("a paragraph, a heading or a list that holds a name is the plugin's, and all between two of them one part of Claude Code's", async () => {
  for (const [reply, parts] of [
    [LINK, "1 P"],
    ["run `setup.exe`", "1 P"],
    [`# ${LINK}`, "1 H"],
    [`One.\n\n${LINK}\n\nTwo.\n\n- three\n\n${LINK}`, "1 next, 1 P, 1 md, 1 P"],
    [`${LINK}\n\nTwo.`, "1 P, 1 md"],
    [`- one\n  - ${LINK}`, "1 L"],
    [`One.\n- ${LINK}\n\nTwo.\n1. ${LINK}\n\n- three`, "1 next, 0 L, 1 md, 0 L, 1 md"],
    // Quotes and tables are Claude Code's, a name in them or not.
    [`${LINK}\n\n- ${LINK}\n\n> ${LINK}\n\n| a |\n|---|\n| ${LINK} |`, "1 P, 1 L, 1 md"],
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
    [`\`\`\`\na\n\`\`\`\n${LINK}`, "1 next, 0 P"],
    [`    code\n\n${LINK}`, "1 next, 0 P"],
    [`<div>a</div>\n\n${LINK}`, "1 next, 1 P"],
    [`# One\n${LINK}\n\n## Two\n***\n${LINK}`, "1 next, 1 P, 1 md, 0 P"],
    [`- ${LINK}\n# ${LINK}`, "1 L, 0 H"],
    [`- ${LINK}\n***\n- ${LINK}\n7. ${LINK}\n\`\`\`\na\n\`\`\``, "1 L, 0 md, 0 L, 0 L, 0 md"],
    // Not seen, so the block stays Claude Code's.
    [`- # One\n\n${LINK}`, undefined],
    [`- one \n# ${LINK}`, undefined],
    [`${LINK}\n\`\`\`\na\n\`\`\``, undefined],
    [`${LINK}\n> said`, undefined],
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

test("what a Text is not known to draw as Claude Code draws it is Claude Code's, a name in it or not", async () => {
  for (const [reply, parts, more] of [
    // Letters from the right, a character no one sees, an address no `Link` takes, one that cannot be told.
    [`שלום ${LINK}\n\n${LINK}`, "1 next, 1 P"],
    [`a\u200Bb ${LINK}`, undefined],
    [`[x](https://x.com/${"a".repeat(2040)})`, undefined],
    [`[x](https://x.com/${"a".repeat(2000)})`, "1 P"],
    [`see https://x.com/a_(b)_c|d\n\n${LINK}`, "1 next, 1 P"],
    // No blank line above a quote, one whose end no one can tell too; above such a list the text is the plugin's.
    [`${LINK}\n> b\n    c`, undefined],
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

/**
 * The parts of a reply whose links the plugin leaves as Claude wrote them: what Claude Code was handed when its cells were
 * seen. Each block is taken for one with a name in it, so that all the plugin can draw is held to them.
 */
function laidAsWritten(reply, columns) {
  const blocks = blocksWith(blocksOf(reply).tops, [], reply, () => false).map((block) => ({ ...block, holdsName: true }));
  return { blocks, parts: layoutOf({ markdown: reply, blocks }, { columns, hasBullet: true }) };
}

const letters = ({ is, marks }) => `${marks.bold ? "B" : ""}${marks.italic ? "I" : ""}${marks.underline ? "U" : ""}${marks.strikethrough ? "S" : ""}${is === "code" ? "C" : ""}`;

/** What stands before a link to an artifact: on the plugin's row no blank of it parts it from the name, as one does on Claude Code's. */
const MARK = "⧉\u00A0";

/**
 * Each character of a line as the plugin draws it, with its marks and where it leads, `[character, marks, address]`, but the
 * blanks at the ends of a link's fill. Claude Code has the mark before an artifact in the link where that has a label.
 */
const charsOf = (line, room) =>
  spansIn(line, { room, icons: { web: "", file: "" } }).flatMap((span, i, spans) => {
    const drawn = (text, href = "") => [...text].map((char) => [char, letters(span), href]);
    if (span.is === "link") return drawn(span.text.replace(/^\u00A0|\u00A0$/g, ""), span.href);
    const { text, href } = spans[i + 1] ?? {};
    return span.text === MARK ? drawn("⧉ ", text.includes(href) ? "" : href) : drawn(span.text);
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
  lines.flatMap(({ gap, lead, code, ...line }) => {
    const rows =
      code === undefined
        ? rowsOf(charsOf({ lead, ...line }, room), room - lead.length).map((row, y) => withoutEnd([...unmarked(y === 0 ? lead : " ".repeat(lead.length)), ...row]))
        : code.split("\n").slice(1, -1).map((text) => [...text].map((char) => [char, undefined, ""]));
    return [...Array(gap).fill([]), ...rows];
  });

/** Rows as they are seen: a blank has no colour and is neither bold nor italic, whatever its cell says (the terminal keeps the last one's). */
const asSeen = (rows) => rows.map((chars) => chars.map(([char, marks, href]) => [char, char === " " ? marks?.replace(/[BIC]/g, "") : marks, href].join("|")));

/** A captured row as such characters, without its first two cells, which it has besides. */
function seenRow(runs) {
  const chars = runs.flatMap(([text, marks, href = ""]) => [...text].map((char) => [char, marks, href]));
  return { start: chars.slice(0, 2).map(([char]) => char).join(""), chars: withoutEnd(chars.slice(2)) };
}

test("a block of the plugin's stands in the very cells Claude Code draws it in, less the look of a name", () => {
  let held = 0;
  const left = new Set();
  for (const { columns, reply, rows } of CELLS) {
    const seen = rows.map(seenRow);
    const { blocks, parts = [] } = laidAsWritten(reply, columns);
    let past = 0;
    if (parts.filter((part) => part.lines !== undefined && part.lines[0].lead !== "").length < blocks.filter(({ markdown }) => /^(?:[-*+]|\d+[.)])(?!\S)/.test(markdown)).length) left.add(reply);
    for (const [i, part] of parts.entries()) {
      if (part.by === "claude") continue;
      const own = rowsOfLines(part.lines, columns - 2);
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
  assert.ok(held >= 150, `${held} blocks held to their cells`);
  // Every list of them but two: with a quote in an item, which is not told, and with a text right below it, which has
  // another row above it below an empty item.
  assert.deepEqual([...left], [CELLS.find(({ reply }) => reply.includes("> quote in item")).reply, "- ```\n  a\n  ```\nx"]);
});

const isBlock = ({ type }) => type !== "space";
/** Top blocks as `marked` reads them, and the line ends between them as one. */
const shapes = (markdown) => tokensOf(markdown).map(({ type, raw }) => (type === "space" ? "" : `${type} ${raw.replace(/\s+$/, "")}`)).filter((one) => one !== "");

/** The block that starts at `at` of a Markdown as `marked` reads it, and the blank rows above it as Claude Code was seen to draw them from such tokens; `{}` where none does. */
function blockAt(markdown, at) {
  let [start, above, isApart] = [0, undefined, false];
  for (const token of tokensOf(markdown)) {
    if (isBlock(token)) {
      if (start + token.raw.search(/\S/) === at) return { token, gap: above === undefined || above.type === "heading" ? 1 : above.codeBlockStyle === "indented" ? 0 : Number(isApart) };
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

/**
 * What is wrong with the `parts` of a reply in a window of `columns`: a block in none, in two or out of turn, one Claude Code
 * would read otherwise by itself, other blank rows than it draws, a name cut, or what a `Link` or a Text refuses.
 */
function faultsOfParts({ markdown, blocks, parts }, columns) {
  const faults = [];
  let next = 0;
  for (const { by, gap, ...part } of parts) {
    const first = blocks[next];
    if (first === undefined) return [...faults, "a part past the last block"];
    if (by === "plugin") {
      const texts = part.lines.filter(({ text }) => text !== undefined);
      const pieces = piecesIn(first.drawn());
      if (!isDeepStrictEqual(texts.flatMap(({ text }) => text), first.kind === "list" ? pieces.map(inItem) : pieces)) faults.push(`${JSON.stringify(first.markdown)} is not the part's block`);
      const judged = blockAt(markdown.replace(/\r\n?/g, "\n"), markdown.slice(0, first.at + first.markdown.search(/\S/)).replace(/\r\n?/g, "\n").length);
      if (gap !== judged.gap) faults.push(`${gap} blank rows above ${JSON.stringify(first.markdown)}, not ${judged.gap}`);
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

for (const [what, drawn, kinds, share] of [
  // Of replies as they come nearly all is drawn; less than half of this draw would be a layout that gives up.
  ["replies", (index) => textOf(drawnReply(seed, index)), ["paragraph", "heading"], 0.5],
  // Most of these hold something that was not seen in an item.
  ["lists", (index) => drawnList(seed, index), ["list"], 0.1],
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
        named += read.blocks.filter((block) => block.holdsName && kinds.includes(block.kind) && block.drawn() !== undefined).length;
        own += (parts ?? []).filter(({ by, lines }) => by === "plugin" && kinds.includes("list") === (lines[0].lead !== "")).length;
      }
    }

    faults.sort((a, b) => a.reply.length - b.reply.length);
    const shown = faults.slice(0, 10).map(({ what, reply, index, on }) => `${what}\n  ${index} of seed ${seed} (${on}): ${JSON.stringify(reply)}`);
    assert.ok(faults.length === 0, `faults: ${faults.length}, the shortest reply first\n\n${shown.join("\n\n")}\n`);
    if (count >= 1000) assert.ok(own / named > share, `${own} of ${named} blocks (${kinds}) with a name are the plugin's`);
  });
}

test("the judge finds a block left out, doubled or out of turn, and other blank rows", async () => {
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
});
