// Which blocks of a reply the plugin draws and which stay Claude Code's (plugin/hooks/parts.ts, Doofess/better-tui#131), with
// the blank rows between them: spelled out, held to the cells Claude Code 2.1.358 was seen to draw (reply-cells.json), and
// over replies drawn at random, at random widths and cut off anywhere. What it looks like is plugin/tests/drawn.test.tsx's.
//
// More of them, or others: `node tests/reply-parts.test.mjs --seed 2 --replies 50000`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parseArgs } from "node:util";
import { hooksOf } from "./plugin-source.mjs";
import { ICONS, repliesAt } from "./replies.mjs";
import { tokensOf } from "./reply-blocks.mjs";
import { drawnReply, randomFrom, textOf, WORLDS } from "./reply-cases.mjs";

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
 * shared/notes/claude-code/2026-12-31-replies-drawn-by-the-plugin-to-the-cell-2.1.358.md): each its runs of one look, the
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

/** Parts in short: `P` and `H` a paragraph and a heading of the plugin's, `next` a row of Claude Code's own and `md` its Markdown, each after its blank rows. */
const inShort = (parts) => parts?.map((part) => `${part.gap} ${part.by === "plugin" ? part.block.kind[0].toUpperCase() : part.isRow ? "next" : "md"}`).join(", ");

const LINK = "a [x](src/a.ts)";

test("a paragraph or a heading that holds a name is the plugin's, and all between two of them one part of Claude Code's", async () => {
  for (const [reply, parts] of [
    [LINK, "1 P"],
    ["run `setup.exe`", "1 P"],
    [`# ${LINK}`, "1 H"],
    [`One.\n\n${LINK}\n\nTwo.\n\n- three\n\n${LINK}`, "1 next, 1 P, 1 md, 1 P"],
    [`${LINK}\n\nTwo.`, "1 P, 1 md"],
    // Lists, quotes and tables are Claude Code's, a name in them or not.
    [`${LINK}\n\n- ${LINK}\n\n> ${LINK}\n\n| a |\n|---|\n| ${LINK} |`, "1 P, 1 md"],
    ["One.\n\nTwo.", undefined],
    [`- ${LINK}`, undefined],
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
    // Not seen, so the block stays Claude Code's.
    [`${LINK}\n\`\`\`\na\n\`\`\``, undefined],
    [`${LINK}\n> said`, undefined],
    [`<!-- a -->\n\n${LINK}`, undefined],
    [`<!-- a -->\n${LINK}`, undefined],
    [`| a |\n|---|\n| b |\n# ${LINK}`, undefined],
    [`- one\n# ${LINK}`, undefined],
  ]) {
    assert.deepEqual([reply, inShort((await laid(reply)).parts)], [reply, parts]);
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
  ]) {
    const reply = `${LINK}\n\n${block}\n\n${LINK}`;
    assert.deepEqual([block, inShort((await laid(reply, { columns: 45 })).parts)], [block, parts]);
  }

  // Such a row brings a blank row with it, so a block with none below it goes with it.
  const list = `- a\n  \`\`\`\n  ${wide}\n  \`\`\``;
  assert.equal(inShort((await laid(`${LINK}\n\n${LINK}\n${list}`, { columns: 45 })).parts), "1 P, 1 next");
  assert.equal(inShort((await laid(`${LINK}\n\n${LINK}\n${list}`, { columns: 130 })).parts), "1 P, 1 P, 0 md");
});

/** The parts of a reply whose links the plugin leaves as Claude wrote them: what Claude Code was handed when its cells were seen. */
function laidAsWritten(reply, columns) {
  const blocks = blocksWith(blocksOf(reply).tops, [], reply, () => false);
  return { blocks, parts: layoutOf({ markdown: reply, blocks }, { columns, hasBullet: true }) };
}

const letters = ({ is, marks }) => `${marks.bold ? "B" : ""}${marks.italic ? "I" : ""}${marks.underline ? "U" : ""}${marks.strikethrough ? "S" : ""}${is === "code" ? "C" : ""}`;

/** Each character of a block as the plugin draws it, with its marks and where it leads, `[character, marks, address]`, but the blanks at the ends of a link's fill. */
const charsOf = (block, room) =>
  spansIn(block, { room, icons: { web: "", file: "" } }).flatMap((span) =>
    [...(span.is === "link" ? span.text.replace(/^\u00A0|\u00A0$/g, "") : span.text)].map((char) => [char, letters(span), span.href ?? ""]),
  );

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

/** Rows as they are seen: a blank has no colour and is neither bold nor italic, whatever its cell says (the terminal keeps the last one's). */
const asSeen = (rows) => rows.map((chars) => chars.map(([char, marks, href]) => [char, char === " " ? marks.replace(/[BIC]/g, "") : marks, href].join("|")));

/** A captured row as such characters, without its first two cells, which it has besides. */
function seenRow(runs) {
  const chars = runs.flatMap(([text, marks, href = ""]) => [...text].map((char) => [char, marks, href]));
  return { start: chars.slice(0, 2).map(([char]) => char).join(""), chars: withoutEnd(chars.slice(2)) };
}

test("a paragraph and a heading of the plugin's stand in the very cells Claude Code draws them in, less the look of a name", () => {
  let held = 0;
  for (const { columns, reply, rows } of CELLS) {
    const seen = rows.map(seenRow);
    const { parts = [] } = laidAsWritten(reply, columns);
    let past = 0;
    for (const [i, part] of parts.entries()) {
      if (part.by === "claude") continue;
      const own = rowsOf(charsOf(part.block, columns - 2), columns - 2);
      const at = seen.findIndex(({ chars }, y) => y >= past && chars.map(([char]) => char).join("") === own[0].map(([char]) => char).join(""));
      const where = `${JSON.stringify(reply.slice(0, 40))} at ${columns}, part ${i}`;
      assert.ok(at >= 0, `${where}: ${JSON.stringify(own[0].map(([char]) => char).join(""))} is on no row`);
      assert.deepEqual(asSeen(own), asSeen(seen.slice(at, at + own.length).map(({ chars }) => chars)), where);
      assert.deepEqual(seen.slice(at, at + own.length).map(({ start }) => start), own.map((_, y) => (i === 0 && y === 0 ? "● " : own[y].length === 0 ? "" : "  ")), where);
      // The blank rows above it, up to the part before it.
      if (i > 0) assert.equal(at - 1 - seen.findLastIndex(({ start }, y) => y < at && start !== ""), part.gap, `${where}: the blank rows above it`);
      if (i > 0 && parts[i - 1].by === "plugin") assert.equal(at, past + part.gap, where);
      past = at + own.length;
      held++;
    }
  }
  assert.ok(held >= 40, `${held} blocks held to their cells`);
});

const isBlock = ({ type }) => type !== "space";
/** Top blocks as `marked` reads them, and the line ends between them as one. */
const shapes = (markdown) => tokensOf(markdown).map(({ type, raw }) => (type === "space" ? "" : `${type} ${raw.replace(/\s+$/, "")}`)).filter((one) => one !== "");

/** The blank rows above the block that starts at `at` of a Markdown, as Claude Code was seen to draw them from `marked`'s tokens; undefined where none does. */
function gapAt(markdown, at) {
  let [start, above, isApart] = [0, undefined, false];
  for (const token of tokensOf(markdown)) {
    if (isBlock(token)) {
      if (start + token.raw.search(/\S/) === at) return above === undefined || above.type === "heading" ? 1 : above.codeBlockStyle === "indented" ? 0 : Number(isApart);
      [above, isApart] = [token, false];
    } else isApart = true;
    start += token.raw.length;
  }
  return undefined;
}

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
      if (part.block !== first.drawn()) faults.push(`${JSON.stringify(first.markdown)} is not the part's block`);
      const judged = gapAt(markdown.replace(/\r\n?/g, "\n"), markdown.slice(0, first.at + first.markdown.search(/\S/)).replace(/\r\n?/g, "\n").length);
      if (gap !== judged) faults.push(`${gap} blank rows above ${JSON.stringify(first.markdown)}, not ${judged}`);
      const spans = spansIn(part.block, { room: columns - 2, icons: ICONS });
      if (spans.some(({ is, text }) => /[^\P{Cc}\n]/u.test(text) || (is === "link" && text.includes("\n")))) faults.push(`a character refused in ${JSON.stringify(spans)}`);
      const said = part.block.text.map((piece) => (piece.is === "link" ? piece.label.map(({ text }) => text).join("") : piece.text));
      let at = 0;
      const drawn = spans.map(({ text }) => text).join("");
      for (const text of said) at = drawn.indexOf(text, at) + text.length;
      if (at < said.join("").length) faults.push(`${JSON.stringify(said)} is drawn as ${JSON.stringify(drawn)}`);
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
  const alone = parts.flatMap(({ by, block, ...part }, i) => (by === "claude" ? shapes(part.markdown) : [`own ${i}`]));
  const whole = shapes(markdown);
  let from = 0;
  for (const shape of alone.filter((one) => !one.startsWith("own "))) {
    const found = whole.indexOf(shape, from);
    if (found < 0) faults.push(`${JSON.stringify(shape)} is read otherwise in the whole`);
    from = Math.max(from, found + 1);
  }
  return faults;
}

test(`of ${count} replies drawn from seed ${seed}, cut off anywhere and at any width, every block is in one part, in its turn and as it was read`, async () => {
  const faults = [];
  let [named, own] = [0, 0];

  for (let index = 0; index < count; index++) {
    const below = randomFrom(Math.imul(seed, 7919) ^ index);
    const whole = textOf(drawnReply(seed, index));
    for (const world of Object.values(WORLDS)) {
      // Every other one as it ends while it is still being written.
      const reply = below(2) === 0 ? whole : whole.slice(0, below(whole.length + 1));
      const columns = 4 + below(160);
      const { parts, ...read } = await laid(reply, { columns, hasBullet: !world.isMac, world });
      if (parts !== undefined) faults.push(...faultsOfParts({ ...read, parts }, columns).map((what) => ({ what, reply, index, on: `${world.name}, ${columns} columns` })));
      named += read.blocks.filter((block) => block.holdsName && ["paragraph", "heading"].includes(block.kind) && block.drawn() !== undefined).length;
      own += (parts ?? []).filter(({ by }) => by === "plugin").length;
    }
  }

  faults.sort((a, b) => a.reply.length - b.reply.length);
  const shown = faults.slice(0, 10).map(({ what, reply, index, on }) => `${what}\n  reply ${index} of seed ${seed} (${on}): ${JSON.stringify(reply)}`);
  assert.ok(faults.length === 0, `faults: ${faults.length}, the shortest reply first\n\n${shown.join("\n\n")}\n`);
  // Of replies as they come nearly all is drawn; less than half of this draw would be a layout that gives up.
  if (count >= 1000) assert.ok(own / named > 0.5, `${own} of ${named} paragraphs and headings with a name are the plugin's`);
});

test("the judge finds a block left out, doubled or out of turn, and other blank rows", async () => {
  const reply = `One.\n\n${LINK}\n\n# ${LINK}\nTwo.`;
  const read = await laid(reply);
  const [one, link, heading, two] = read.parts;

  assert.deepEqual(faultsOfParts(read, 130), []);
  for (const parts of [
    [one, link, heading],
    [link, heading, two],
    [one, link, link, heading, two],
    [one, heading, link, two],
    [one, { ...link, gap: 0 }, heading, two],
    [one, link, heading, { ...two, markdown: "Tw" }],
    [{ ...one, markdown: "One.\n\na" }, link, heading, two],
  ]) {
    assert.notDeepEqual(faultsOfParts({ ...read, parts }, 130), [], inShort(parts));
  }
});
