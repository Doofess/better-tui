// The blocks and pieces of a reply (plugin/hooks/pieces.ts, Doofess/better-tui#129), from which the plugin draws its links
// itself, through `readReply` of plugin/hooks/replies.ts: spelled out for what Claude Code 2.1.358 was seen to draw, and
// over replies drawn at random (reply-cases.mjs) held to what `marked` reads in the same Markdown (reply-blocks.mjs).
//
// More of them, or others: `node tests/reply-pieces.test.mjs --seed 2 --replies 50000`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ICONS, repliesAt, worldOf } from "./replies.mjs";
import { faultsOfBlocks, piecesIn, shownBy, tokensOf } from "./reply-blocks.mjs";
import { drawAsked, drawnReply, textOf, WORLDS } from "./reply-cases.mjs";
import { KNOWN, LEFT, leadsTo } from "./reply-rules.mjs";

const { seed, count } = drawAsked();
const { linkedReply } = await repliesAt();
const blocksOf = async (reply, world = WORLDS.windows) => (await linkedReply(reply, world)).blocks();

/** A text with its marks, each as a letter: Bold, Italic, Struck, Code. */
const styled = ({ text, bold, italic, strikethrough, code }) => {
  const marks = [bold && "B", italic && "I", strikethrough && "S", code && "C"].filter(Boolean).join("");
  return marks === "" ? text : `{${marks} ${text}}`;
};
const iconOf = ({ icon }) => (icon === undefined ? "" : ICONS[icon].trim());

/** Pieces in one line: `<label -> address>` a link and `!name!` a file that runs, each after its icon, `{B text}` marked text. */
const inLine = (pieces) =>
  pieces
    .map((piece) => {
      if (piece.is === "link") return `<${iconOf(piece)}${piece.label.map(styled).join("")} -> ${piece.href}>`;
      return piece.is === "runs" ? `!${iconOf(piece)}${styled(piece)}!` : styled(piece);
    })
    .join("");

/** What is drawn of a block, `~` before one with no blank line before it, and an item's blank lines before it as so many `_`. */
const spelled = (block) => {
  const own = {
    paragraph: () => inLine(block.text),
    heading: () => `${"#".repeat(block.level)} ${inLine(block.text)}`,
    list: () => ({ [`${block.first ?? ""}${block.mark}`]: block.items.map(({ blanks, blocks }) => [...(blanks > 0 ? ["_".repeat(blanks)] : []), ...blocks.map(spelled)]) }),
    quote: () => ({ ">": block.blocks.map(spelled) }),
    table: () => ({ [block.aligned.map((align) => align ?? "-").join(" ")]: block.rows.map((row) => row.map(inLine)) }),
    code: () => ({ code: block.source }),
    other: () => ({ other: block.source }),
  }[block.kind]();
  return block.isApart || typeof own !== "string" ? own : `~${own}`;
};

const APP = "file:///C:/dev/app";
const A = `<▤src/a.ts -> ${APP}/src/a.ts>`;

test("a text's pieces are what the screen shows of it, with its marks, its links and its files that run", async () => {
  for (const [reply, pieces] of [
    ["", undefined],
    ["Plain words, 2 < 3 & a_b_c.", "Plain words, 2 < 3 & a_b_c."],
    ["see src/a.ts and setup.exe", `see ${A} and !▤setup.exe!`],
    ["see `src/a.ts`, `setup.exe` and `gone.ts`", `see ${A}, !▤setup.exe! and {C gone.ts}`],
    ["**[the file](src/a.ts:12)** and [setup](setup.exe)", `<▤{B the file} -> ${APP}/src/a.ts> and !▤setup!`],
    ["[**bold** *it* ~~off~~ `code`](https://x.com/a)", "<➚{B bold} {I it} {S off} code -> https://x.com/a>"],
    ["***both*** _it **in** it_ ~~a *b*~~", "{BI both} {I it }{BI in}{I  it} {S a }{IS b}"],
    // A link the plugin leaves as written has no icon.
    ["[x](docs/) [y](#install)", "<x -> docs/> <y -> #install>"],
    // As observed: no definitions, no single `~`, HTML and entities written out, a `\` that writes a mark gone.
    ["[a] [b][a] ~x~ ~100 &amp; <br> \\*a\\*", "[a] [b][a] ~x~ ~100 &amp; <br> *a*"],
    ["![alt](a.png) ![](a.png)", "alt (a.png) a.png"],
    ["[mail](mailto:a@b.com) <foo@bar.com> a@b.com", "mail (a@b.com) foo@bar.com a@b.com"],
    ["one  \ntwo\nthree", "one\ntwo\nthree"],
    ["fixed in owner/repo#12, not #12", "fixed in <owner/repo#12 -> https://github.com/owner/repo/issues/12>, not #12"],
  ]) {
    const drawn = (await blocksOf(reply))[0]?.drawn();
    assert.deepEqual([reply, drawn && inLine(drawn.text)], [reply, pieces]);
  }
});

test("a block has its kind, what stands in it, and whether a blank line parts it from the one before", async () => {
  for (const [reply, drawn] of [
    ["## The `src/a.ts` one ##\nSee it.\n\nUnder\n===", [`~## The ${A} one`, "~See it.", "# Under"]],
    ["- one\n- `src/a.ts`\n  - in\n\n    more\n* other", [{ "-": [["~one"], [`~${A}`, { "-": [["~in", "more"]] }]] }, { "*": [["~other"]] }]],
    ["3. three\n\n4. four\n   ```sh\n   run\n     in\n   ```\n   > said `src/a.ts`", undefined],
    ["3. three\n\n4. four\n   ```sh\n   run\n     in\n   ```", [{ "3.": [["~three"], ["_", "~four", { code: "```sh\nrun\n  in\n```" }]] }]],
    ["- one\n  - in\n\n\n- two\n-\n- four", [{ "-": [["~one", { "-": [["~in"]] }], ["__", "~two"], [], ["~four"]] }]],
    ["- [ ] a\n- [x] b\n- [X] c", [{ "-": [["~[ ] a"], ["~[x] b"], ["~[x] c"]] }]],
    ["> said\n> # `src/a.ts`\n> - in\n\nafter", [{ ">": ["~said", `~# ${A}`, { "-": [["~in"]] }] }, "after"]],
    ["| a | b | c |\n|:--|:-:|--:|\n| `src/a.ts` | x \\| y |\n| 1 | 2 | 3 | |", [{ "left center right": [["a", "b", "c"], [A, "x | y", ""], ["1", "2", "3"]] }]],
    ["```\nsetup.exe\n```\n\n---\n\n<!-- c -->", [{ code: "```\nsetup.exe\n```" }, { other: "---" }, { other: "<!-- c -->" }]],
  ]) {
    const told = (await blocksOf(reply)).map((block) => block.drawn());
    assert.deepEqual([reply, told.includes(undefined) ? undefined : told.map(spelled)], [reply, drawn]);
  }
});

test("a block says where it stands in the reply, the Markdown Claude Code draws it from, and whether it holds a name", async () => {
  const reply = "First.\r\n\r\n- `src/a.ts`\r\n- b\r\n\r\n`https://x.com/a|b` c\n\n    code\n\n`setup.exe`\n";
  const blocks = await blocksOf(reply);
  assert.deepEqual(
    blocks.map(({ start, end, kind, markdown, holdsName }) => [reply.slice(start, end), kind, markdown, holdsName]),
    [
      ["First.", "paragraph", "First.", false],
      ["- `src/a.ts`\r\n- b", "list", `- [${ICONS.file}src/a.ts](${APP}/src/a.ts)\r\n- b`, true],
      ["`https://x.com/a|b` c", "paragraph", blocks[2].markdown, true],
      ["    code", "code", "    code", false],
      ["`setup.exe`", "paragraph", `${ICONS.file}\`setup.exe\``, true],
    ],
  );
});

/**
 * Tables as Claude Code 2.1.358 was seen to draw them (agent-wiki shared/notes/claude-code/
 * 2027-01-01-pipes-in-a-reply-table-cells-2.1.358.md, "Cases"): a head, the columns of the row under it, rows, and the cells
 * seen of the head and the rows, none where the whole was text. `isUnsure` where a backtick has no end, or a `\` stands before
 * one of a pair alone: these the plugin leaves to Claude Code.
 */
const SPLIT_AS_SEEN = [
  ...[
    ["|c.ts|runs `a || b` here|", ["c.ts", "runs a || b here"]],
    ["|`a1 | a2`|a3|", ["a1 | a2", "a3"]],
    ["|b1|`b2 || b3`|", ["b1", "b2 || b3"]],
    ["|`a | b | c | d`|e9|", ["a | b | c | d", "e9"]],
    ["|`a7 ||| a8`|a9|", ["a7 ||| a8", "a9"]],
    ["|e1|e2 || e3|"], ["|g1|g2|g3|g4|"], ["|v1|v2 | v3|"],
    ["|`h1 \\| h2`|h3|", ["h1 | h2", "h3"]],
    ["|i1 \\| i2|i3|", ["i1 | i2", "i3"]],
    ["|``j1 | j2``|j3|", ["j1 | j2", "j3"]],
    ["|`` k1 ` | k2 ``|k3|", ["k1 ` | k2", "k3"]],
    ["|```a | b```|c|", ["a | b", "c"]],
    ["|`l1 | l2|l3|"], ["|m1|`m2 | m3|"], ["|k1|k2 ``k3 | k4` k5|"],
    ["|n1 ` n2|n3 ` n4|", ["n1 n2|n3 n4", ""]],
    ["|o1 \\`| o2 \\` o3|", ["o1 `| o2 ` o3", ""]],
    ["|\\`a1|a2\\`|x9|", ["`a1|a2`", "x9"]],
    ["w1|`w2 | w3`", ["w1", "w2 | w3"]],
    ["|x1|`x2|x3`|", ["x1", "x2|x3"]],
    ["|[p1 | p2](https://x.com/a)|p3|"], ["|[q1](https://x.com/q|r)|q2|"], ["|*u1 | u2*|u3|"], ['|<span title="t1|t2">|t3|'], ["|https://x.com/u|t|u3|"],
    // Cells past the head's that are blank are none.
    ["|b1|b2||", ["b1", "b2"]], ["|b1|b2| |", ["b1", "b2"]],
    ["|a1|", ["a1", ""]], ["b1", ["b1", ""]],
    // A row of more makes text of the whole, wherever it stands.
    ["|b1|b2|\n|c1|c2|c3|"], ["|b1|b2|\n|c1|c2|\n|d1|d2|d3|\n|e1|e2|"],
    // A `\` before the `|` that parts two cells, and two in code.
    ["|i4 \\\\| i5|", ["i4 \\", "i5"]], ["|`i6 \\\\| i7`|i8|", ["i6 \\\\| i7", "i8"]],
  ].map(([rows, cells]) => ({ reply: `|H1|H2|\n|---|---|\n${rows}`, cells: cells && ["H1", "H2", ...cells] })),
  ...[
    ["|`ha1 | ha2`|ha3|", 2, ["ha1 | ha2", "ha3"]], ["|`ha1 | ha2`|ha3|", 3],
    ["|hd1|hd2 || hd3|", 2], ["|hd1|hd2 || hd3|", 3],
    ["|[hi1 | hi2](https://x.com/a)|hi3|", 2],
    ["|hj1|`hj2|hj3|", 2],
    ["|a|b|c|", 2], ["|a|b|", 3],
  ].map(([head, columns, cells]) => ({ reply: `${head}\n|${"---|".repeat(columns)}\n|b1|b2|`, cells: cells && [...cells, "b1", "b2"] })),
  { reply: "|H1|H2|\n|---|---|\n|a \\`|`b.ts`|\\` c|", cells: ["H1", "H2", "a `|b.ts|` c", ""], isUnsure: true },
  { reply: "|hk1|`hk2|hk3|\n|---|---|---|\n|b1|b2|b3|", cells: ["hk1", "`hk2", "hk3", "b1", "b2", "b3"], isUnsure: true },
];

test("a table's rows are split as Claude Code was seen to split them, and one with more cells than its head is no table", async () => {
  for (const { reply, cells, isUnsure = false } of SPLIT_AS_SEEN) {
    const [token, ...rest] = tokensOf(reply);
    const judged = token.type === "table" ? [token.header, ...token.rows].flat().map(({ tokens }) => shownBy(tokens)) : undefined;
    assert.deepEqual(["the judge", reply, judged, rest], ["the judge", reply, cells, []]);
    // With no file there, so that a cell's text is its own.
    const [block, ...others] = (await linkedReply(reply, worldOf("none"))).blocks();
    const told = block.drawn()?.rows?.flat().map((pieces) => pieces.map((piece) => piece.text ?? piece.label.map(({ text }) => text).join("")).join(""));
    assert.deepEqual(["the plugin", reply, told, others], ["the plugin", reply, isUnsure ? undefined : cells, []]);
  }
});

/** A link to a file that runs that the rewriting misses, on a line that reads as a definition's (reply 4327 of seed 2). */
const MISSED = `[docs]: ${APP}/setup.exe,[two\nlines](gone.exe)`;

test("what cannot be told exactly is not, and its block says that it may hold a name", async () => {
  for (const reply of [
    // Where a block ends, or what stands in it.
    "- a\n  > `src/a.ts`", "- a\n<b>[x](src/a.ts)</b> c", "- ```\n[x](src/a.ts)", "- [ ]  [x](src/a.ts)", "- [ ] # `src/a.ts`","> a\n    [x](src/a.ts)", "-\n  `src/a.ts`", "a\n2. ```\n   b\n   ```\n\n[x](src/a.ts)",
    // What is drawn of a text: an address that may end elsewhere or stands in code, a link in a link, marks that cross.
    "see https://x.com/a_(b)_c|d", "`curl https://x.com/a b`", "[a [x](https://x.com/b) c](https://x.com/a)", "*a **[x](src/a.ts)* b**", "[x](src/a.ts) a\\\nb",
    "see <kbd>[x](setup.exe)</kbd>",
    MISSED,
  ]) {
    const blocks = await blocksOf(reply);
    const untold = blocks.filter((block) => block.drawn() === undefined);
    assert.ok(untold.length > 0, `${JSON.stringify(reply)} is told: ${JSON.stringify(blocks)}`);
    assert.ok(untold.some((block) => block.holdsName), JSON.stringify(reply));
  }
});

/** The links to a file that runs in the blocks told. */
const runsIn = (blocks, world) =>
  blocks
    .flatMap((block) => block.drawn() ?? [])
    .flatMap(piecesIn)
    .filter(({ is, href }) => is === "link" && leadsTo(href, world).runs);

test(`of ${count} replies drawn from seed ${seed}, each block told is what marked reads there, and no link leads to a file that runs`, async () => {
  const faults = [];
  let [named, told] = [0, 0];

  for (let index = 0; index < count; index++) {
    const reply = textOf(drawnReply(seed, index));
    for (const world of Object.values(WORLDS)) {
      const { text, blocks: read } = await linkedReply(reply, world);
      const blocks = read();
      const found = [...faultsOfBlocks(reply, text, blocks).map(({ what }) => what), ...runsIn(blocks, world).map(({ href }) => `${href} runs`)];
      faults.push(...found.map((what) => ({ what, reply, index, on: world.name })));
      const names = blocks.filter(({ holdsName }) => holdsName);
      named += names.length;
      told += names.filter((block) => block.drawn() !== undefined).length;
    }
  }

  faults.sort((a, b) => a.reply.length - b.reply.length);
  const shown = faults.slice(0, 10).map(({ what, reply, index, on }) => `${what}\n  reply ${index} of seed ${seed} (${on}): ${JSON.stringify(reply)}`);
  assert.ok(faults.length === 0, `faults: ${faults.length}, the shortest reply first\n\n${shown.join("\n\n")}\n`);
  // The draw is of odd spellings: of replies as they come nearly all is told. Less than half here is a reader that gives up.
  if (count >= 1000) assert.ok(told / named > 0.5, `${told} of ${named} blocks that hold a name are told`);
});

test("a link left as written by what is there is told, though its name is one that may run", async () => {
  // A folder, which on a Mac may be named as a program is, and a site.
  for (const target of ["bin", "vendor/next.js/", "example.com"]) {
    for (const world of Object.values(WORLDS)) {
      const [block] = await blocksOf(`[x](${target})`, world);
      const drawn = block.drawn();
      assert.deepEqual([world.name, drawn && inLine(drawn.text)], [world.name, `<x -> ${target}>`]);
    }
  }
});

test("a link to a file that runs that today's Markdown leaves is in no piece", async () => {
  for (const { reply, what } of [...LEFT, ...KNOWN, { reply: MISSED, what: "missed" }]) {
    for (const world of Object.values(WORLDS)) {
      assert.deepEqual(runsIn(await blocksOf(reply, world), world), [], `${JSON.stringify(reply)} (${world.name}): ${what}`);
    }
  }
});

test("the judge finds a block that ends elsewhere, and a text, a mark or a link told otherwise", async () => {
  const reply = "a **[x](src/a.ts)** b\n\n- c";
  const { text, blocks } = await linkedReply(reply, WORLDS.windows);
  const [paragraph, list] = blocks();
  const told = (block, drawn) => ({ ...block, drawn: () => ({ ...block.drawn(), ...drawn }) });
  const of = (drawn) => [told(paragraph, drawn), list];
  const [before, link, after] = paragraph.drawn().text;

  assert.deepEqual(faultsOfBlocks(reply, text, [paragraph, list]), []);
  for (const wrong of [
    [paragraph],
    [list],
    [{ ...paragraph, markdown: paragraph.markdown.slice(0, -2) }, list],
    of({ kind: "heading", level: 1 }),
    of({ text: [before, link] }),
    of({ text: [before, { ...link, href: `${APP}/a.ts` }, after] }),
    of({ text: [before, { ...link, label: [{ text: "x" }] }, after] }),
    of({ text: [before, { is: "text", text: "▤\u00A0x", bold: true }, after] }),
    [paragraph, told(list, { items: [] })],
    [paragraph, { ...list, holdsName: true }],
  ]) {
    assert.notDeepEqual(faultsOfBlocks(reply, text, wrong), [], JSON.stringify(wrong));
  }
});

/** The least time each of `ways` takes, turn by turn, so that a busy PC slows none of them alone. */
function leastTimes(ways, turns) {
  const least = ways.map(() => Number.POSITIVE_INFINITY);
  for (let turn = 0; turn < turns; turn++) {
    for (const [i, way] of ways.entries()) {
      const start = performance.now();
      way();
      least[i] = Math.min(least[i], performance.now() - start);
    }
  }
  return least;
}

// Guards against a reading that grows faster than the reply, as one that goes over the whole text again at each link: by
// 100,000 characters it would hold up the screen. Both sides read the same amount of text in the same turns, so a slow or a busy
// machine slows both. Read in time that grows with the square of the length, the whole takes 16 times what its parts do; as it is
// read, about as long as they. What the blocks may take beside the Markdown, a quarter, was measured once (Doofess/better-tui#129):
// so close a bound failed in CI with nothing broken.
test("the blocks of a long reply take no longer to read than those of as much text in short ones", async () => {
  const [LENGTH, PARTS] = [100_000, 16];
  const lines = (line) => Array.from({ length: 2500 }, (_, i) => line(i)).join("\n");
  const shapes = {
    "lists and paragraphs": lines((i) => (i % 5 === 0 ? `- item ${i} with [the file](src/a.ts), **bold** words and \`code\`` : i % 5 === 4 ? "" : `line ${i} of a paragraph with *words* in it, and \`code\`, that goes on`)),
    "many links": lines((i) => (i % 4 === 3 ? "" : `line ${i} of a paragraph with some *words* in it and [x](src/a.ts) and \`run.py\`, that goes on`)),
    "one paragraph with no end": "word *it* `code` [x](src/a.ts) and ".repeat(3000),
    "marks that never close": "*a _b **c [d ".repeat(8000),
    "rows that are no table, each with what is under a head below it": "|a|b|\n|---|\n".repeat(9000),
    "a table whose last row makes text of it": `|a|b|\n|-|-|\n${"|[x](src/a.ts)|`c|d`|\n\n|a|b|\n|-|-|\n|e|f|g|\n\n".repeat(2500)}`,
  };

  for (const [name, text] of Object.entries(shapes)) {
    const whole = text.slice(0, LENGTH);
    assert.equal(whole.length, LENGTH, name);
    const reading = async (reply) => {
      const { blocks } = await linkedReply(reply, WORLDS.windows);
      // What is drawn of a block with no name in it is read as it is asked for.
      return () => blocks().map((block) => block.drawn());
    };
    const [long, short] = [await reading(whole), await reading(whole.slice(0, LENGTH / PARTS))];
    const inParts = () => {
      for (let part = 0; part < PARTS; part++) short();
    };
    const [asOne, asMany] = leastTimes([long, inParts], 12);
    assert.ok(asOne <= asMany * 4, `${name}: ${asOne.toFixed(1)} ms as one reply, ${asMany.toFixed(1)} as ${PARTS}`);
  }
});
