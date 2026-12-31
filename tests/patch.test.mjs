// The rows of the plugin's own diff before a colour or an element (plugin/hooks/patch.ts, Doofess/better-tui#118), through
// `diffRows` as `diffTree` calls it: over edits drawn at random to this repository's own files, whatever kind a line's code
// is of, its text is what the patch says and its changed words are what they are in one colour. So are the tabs and the
// characters a terminal does not draw (plugin/hooks/shown.ts, Doofess/better-tui#119), which leave the rest of a line on
// the fill and in the kind it had; and what else shown.ts makes of a text (Doofess/better-tui#123). What the rows look like
// is plugin/tests/diff.test.tsx's.
//
// More edits, or others: `node tests/patch.test.mjs --seed 2 --draws 20000`.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parseArgs } from "node:util";
import { hooksOf } from "./plugin-source.mjs";
import { randomFrom } from "./reply-cases.mjs";

const { diffRows } = await import(new URL("patch.ts", hooksOf()).href);
const { keeping } = await import(new URL("kept.ts", hooksOf()).href);
const { shownLine, shownMarkdown, shownPieces, shownText } = await import(new URL("shown.ts", hooksOf()).href);
const { splitWhole } = await import(new URL("code.ts", hooksOf()).href);
const { default: library } = await import(new URL("vendor/highlight/core.js", hooksOf()).href);

const { values: options } = parseArgs({ options: { seed: { type: "string", default: "1" }, draws: { type: "string", default: "1000" } } });
const [seed, draws] = [Number(options.seed), Number(options.draws)];
if (!(Number.isInteger(seed) && draws > 0)) throw new Error("--seed and --draws are whole numbers");

const ROOT = join(import.meta.dirname, "..");
/** The lines of each file of this repository whose code the plugin knows. */
const FILES = execFileSync("git", ["-C", ROOT, "ls-files"], { encoding: "utf8" })
  .trim()
  .split("\n")
  .filter((path) => splitWhole(path, []) !== undefined)
  .map((path) => [path, readFileSync(join(ROOT, path), "utf8").split(/\r?\n/)]);

/** The same lines indented with tabs, as a Makefile and Go code are. */
const tabbed = (lines) => lines.map((line) => line.replace(/^(?: {2})+/, (blanks) => "\t".repeat(blanks.length / 2)));

/**
 * What Claude Code's preview of a new file draws for each character it does not draw as it is (2.1.358, observed:
 * agent-wiki shared/notes/claude-code/2026-12-31-unnamed-code-blocks-and-the-write-preview-2.1.358.md, section 2).
 */
const PICTURES = {
  "\u0000": "␀", "\u0001": "␁", "\u0007": "␇", "\b": "␈", "\v": "␋", "\f": "␌", "\r": "␍", "\u001b": "␛", "\u007f": "␡",
  "\u009b": "<U+009B>", "\u200b": "<U+200B>", "\u202e": "<U+202E>", "\ufeff": "<U+FEFF>", "\u2028": "<U+2028>",
};

/**
 * What an edit puts into a line: what opens and ends a string or a comment, words, wide characters, Hebrew, marks apart,
 * tabs and characters drawn as something else.
 */
const WORDS = [
  '"', "'", "`", "/*", "*/", "//", "#", "${", "}", "(", ") ", " ", "  ", ", ", " = ", "12", "const ", "return", "name", "世界", "שלום", "ש\u05C1", "e\u0301", "👍", "1\uFE0F\u20E3",
  "\t", "\t\t", "\u001b[0m", "\u0000", "\r", "\u009b", "\u200b",
];

/** `line` with one to three of its stretches gone or replaced, at any character, in a word or not. */
function edited(line, random) {
  let text = line;
  for (let i = 0; i <= random(3); i++) {
    const [from, length] = [random(text.length + 1), random(9)];
    text = text.slice(0, from) + (random(4) === 0 ? "" : WORDS[random(WORDS.length)]) + text.slice(from + length);
  }
  return text;
}

/**
 * A hunk of edits to `lines` from the place `at`, and its rows as the test itself numbers them. Blocks of lines are kept,
 * edited, dropped or put in, and one after another the removed lines of a block stand before its added ones, as in a patch.
 */
function drawnHunk(lines, at, random, end) {
  const [hunk, rows] = [[], []];
  let [old, now] = [at + 1, at + 1 + random(3)];
  const [oldStart, newStart] = [old, now];
  const put = (mark, kind, text) => {
    hunk.push(mark + text + end);
    rows.push({ kind, number: kind === "removed" ? old : now, text: text + end });
    old += kind === "added" ? 0 : 1;
    now += kind === "removed" ? 0 : 1;
  };
  for (let from = at; from < Math.min(lines.length, at + 30); ) {
    const block = lines.slice(from, from + 1 + random(4));
    const what = random(4);
    if (what < 2) block.forEach((line) => put(" ", "context", line));
    if (what === 2) {
      block.forEach((line) => put("-", "removed", line));
      block.slice(random(2)).forEach((line) => put("+", "added", edited(line, random)));
      put(" ", "context", "");
    }
    if (what === 3) block.forEach((line) => put("+", "added", edited(line, random)));
    from += block.length;
  }
  if (random(8) === 0) {
    hunk.push("\\ No newline at end of file");
    rows.push({ kind: "note", text: hunk.at(-1) });
  }
  return { hunk: { oldStart, newStart, oldLines: old - oldStart, newLines: now - newStart, lines: hunk }, rows };
}

/** A patch of hunks of these lines, each with its mark, 50 lines apart. */
const patchOf = (filePath, ...hunks) => ({ filePath, hunks: hunks.map((lines, h) => ({ oldStart: 1 + 50 * h, oldLines: 1, newStart: 1 + 50 * h, newLines: 1, lines })) });

/** Each line of a diff as it is read: `comment: a `, a changed word in brackets. */
const readAs = (rows) =>
  rows.map(({ kind, pieces }) => pieces?.map((piece) => `${piece.kind}: ${piece.changed ? `[${piece.text}]` : piece.text}`).join(" | ") ?? kind);

const isPlain = (rows) => rows.every(({ pieces }) => pieces.every(({ kind }) => kind === "plain"));

test("a comment over several lines is one on the old side and on the new, whichever lines stand between", () => {
  assert.deepEqual(readAs(diffRows(patchOf("a.ts", [" /* the", "-old size", "+new size", " of it */", " let a"]))), [
    "comment: /* the",
    "comment: [old] | comment:  size",
    "comment: [new] | comment:  size",
    "comment: of it */",
    "declaration: let | plain:  a",
  ]);
  // Opened on the new side alone, it goes on there: an unchanged line is as the new side has it, a removed one as the old.
  assert.deepEqual(readAs(diffRows(patchOf("a.ts", ["+/* off for now", " let a", "-let b", "+let c", "+*/", " let d"]))), [
    "comment: /* off for now",
    "comment: let a",
    "declaration: let | plain:   | plain: [b]",
    "comment: let  | comment: [c]",
    "comment: */",
    "declaration: let | plain:  d",
  ]);
  // It ends with its hunk: what stands between two is not known.
  assert.deepEqual(readAs(diffRows(patchOf("a.ts", [" /* a"], [" let b"]))), ["comment: /* a", "gap", "declaration: let | plain:  b"]);
});

test("an empty line, a note and a wide character at a changed word's end keep their places", () => {
  assert.deepEqual(readAs(diffRows(patchOf("a.ts", ["-", '+let a = "世界 שלום"', "\\ No newline at end of file"]))), [
    "",
    'declaration: let | plain:  a =  | string: "世界 שלום"',
    "note",
  ]);
  assert.deepEqual(readAs(diffRows(patchOf("a.ts", ['-say("hello there 世界", 1)', '+say("hello there 世 שלום", 1)']))).at(-1), 'builtin: say | plain: ( | string: "hello there  | string: [世 שלום] | string: " | plain: ,  | number: 1 | plain: )');
});

test("code past what one drawing reads leaves the whole diff in one colour, over however many hunks it stands", () => {
  const hunk = [`+const a = "${"b".repeat(980)}"`]; // read as 2,000 characters are
  const rowsOf = (count) => diffRows(patchOf("a.ts", ...Array(count).fill(hunk))).filter(({ kind }) => kind !== "gap");
  assert.ok(rowsOf(45).every(({ pieces }) => pieces.some(({ kind }) => kind === "string")));
  assert.ok(isPlain(rowsOf(55)));
});

test("a hunk at its file's top starts in no comment, on either side, and one below it may", () => {
  const { hunks } = patchOf("a.ts", ["- * 1", "+ * 2", "  * 3"]);
  const lastKinds = (oldStart, newStart) => diffRows({ filePath: "a.ts", hunks: [{ ...hunks[0], oldStart, newStart }] }).map(({ pieces }) => pieces.at(-1).kind);
  assert.deepEqual(lastKinds(1, 1), ["number", "number", "number"]);
  assert.deepEqual(lastKinds(8, 8), ["comment", "comment", "comment"]);
  // Each side by its own place: the removed line is the old side's, the others are the new side's.
  assert.deepEqual(lastKinds(1, 8), ["number", "comment", "comment"]);
  assert.deepEqual(lastKinds(8, 1), ["comment", "number", "number"]);
});

test("a diff drawn again reads nothing again, one left in one colour too", (t) => {
  const reads = t.mock.method(library, "highlight");
  const patches = () => [patchOf("a.ts", ["-let once = 1", "+let once = 2", " /* a", " b */"]), patchOf("a.js", Array.from({ length: 1700 }, (_, i) => `+let a${i} = 1`))];
  const first = patches().map(diffRows);
  assert.ok(reads.mock.callCount() > 1700);
  assert.deepEqual(first.map(isPlain), [false, true]);
  reads.mock.resetCalls();
  assert.deepEqual(patches().map(diffRows), first);
  assert.equal(reads.mock.callCount(), 0);
  // The same lines in another file, or from another place, are another diff.
  assert.notDeepEqual(diffRows({ ...patches()[0], filePath: "a.txt" }), first[0]);
  const { filePath, hunks } = patches()[0];
  assert.equal(diffRows({ filePath, hunks: [{ ...hunks[0], oldStart: 7 }] })[0].number, 7);
});

test("a patch longer than all that is kept leaves the other diffs kept", (t) => {
  const reads = t.mock.method(library, "highlight");
  const small = () => patchOf("a.ts", ["+let kept = 1"]);
  const first = diffRows(small());
  reads.mock.resetCalls();
  assert.equal(diffRows(patchOf("a.ts", ["-let a", `+${"x".repeat(1_000_001)}`])), undefined);
  assert.equal(diffRows(small()), first);
  assert.equal(reads.mock.callCount(), 0);
});

test("what is kept is what its keys have room for, and one with no room pushes none out", () => {
  const made = [];
  const once = keeping(10);
  const ask = (...keys) => {
    made.length = 0;
    for (const key of keys) assert.equal(once(key, () => made.push(key) && key.toUpperCase()), key.toUpperCase());
    return [...made];
  };
  assert.deepEqual(ask("small", "twenty characters ok", "twenty characters ok", "small"), ["small", "twenty characters ok", "twenty characters ok"]);
  assert.deepEqual(ask("eleven char", "small"), ["eleven char"]);
  assert.deepEqual(ask("ten chars.", "ten chars."), ["ten chars."]);
  assert.deepEqual(ask("small"), ["small"]);
});

test("where the library fails, and in a file of a kind it does not know, a diff is in one colour, its changed words as ever", (t) => {
  const lines = ['-let failed = "a b c d e"', '+let failed = "a b c d f"', " "];
  const wanted = ['plain: let failed = "a b c d  | plain: [e] | plain: "', 'plain: let failed = "a b c d  | plain: [f] | plain: "', "plain: "];
  for (const name of ["a.txt", "Makefile", "C:\\a.ts\\LICENSE", ""]) assert.deepEqual(readAs(diffRows(patchOf(name, lines))), wanted, name);
  const broken = t.mock.method(library, "highlight", () => {
    throw new Error("broken");
  });
  assert.deepEqual(readAs(diffRows(patchOf("a.ts", lines))).slice(0, 2), wanted.slice(0, 2));
  broken.mock.restore();
});

/** A line as it is drawn, in one piece. */
const shownAs = (text) => shownPieces([{ text }]).map((piece) => piece.text).join("");

test("a character Claude Code draws as something else is drawn so wherever it stands, on the fill and in the kind it had", () => {
  for (const [character, picture] of Object.entries(PICTURES)) {
    const what = JSON.stringify(character);
    assert.equal(shownAs(`${character}ab`), `${picture}ab`, what);
    assert.equal(shownAs(`a${character}b`), `a${picture}b`, what);
    assert.equal(shownAs(`ab${character}`), character === "\r" ? "ab" : `ab${picture}`, what);
    const rows = diffRows(patchOf("a.ts", ['-say("one two three")', `+say("o${character}ne two three")`]));
    const drawn = rows.map((row) => ({ ...row, pieces: shownPieces(row.pieces) }));
    assert.deepEqual(readAs(drawn), [
      'builtin: say | plain: ( | string: " | string: [one] | string:  two three" | plain: )',
      `builtin: say | plain: ( | string: " | string: [o${picture}ne] | string:  two three" | plain: )`,
    ], what);
  }
});

test("the carriage returns at a line's end are not drawn, and a changed word of nothing else is gone", () => {
  assert.equal(shownAs("a\r\r"), "a");
  assert.equal(shownAs("a\r\rb\r"), "a␍␍b");
  assert.deepEqual(shownPieces([{ text: "\r" }]), []);
  const rows = diffRows(patchOf("a.ts", ["-let a\r", "+let a"]));
  assert.deepEqual(rows.map(({ pieces }) => shownPieces(pieces).map(({ text, changed }) => [text, changed])), [[["let", false], [" a", false]], [["let", false], [" a", false]]]);
});

test("a tab takes the cells it takes in Claude Code's preview, whichever pieces the line is cut into", () => {
  // Each as it was read off the screen (the note above, probes T and T2).
  for (const [line, drawn] of [
    ["\tone tab", "  one tab"],
    ["\t\ttwo tabs", "    two tabs"],
    ["a\tb", "a       b"],
    ["ab\tc", "ab      c"],
    ["abcdefg\th", "abcdefg h"],
    ["abcdefgh\ti", "abcdefgh        i"],
    ["漢\tj", "漢      j"],
    ["x\t\ty", "x               y"],
    ["  \tsp then tab", "        sp then tab"],
    ["\t  tab then sp", "    tab then sp"],
    [" a\tb", " a      b"],
    ["\ta\tb", "  a     b"],
    ["\t \tmix", "        mix"],
    [`${"x".repeat(112)}\ty`, `${"x".repeat(112)}        y`],
  ]) {
    assert.equal(shownAs(line), drawn, JSON.stringify(line));
    const apart = shownPieces([...line].map((text, at) => ({ text, at })));
    assert.equal(apart.map(({ text }) => text).join(""), drawn, `${JSON.stringify(line)}, a piece a character`);
    assert.deepEqual(apart.map(({ at }) => at), [...line].map((_, at) => at));
  }
  // A keycap is two cells, in two pieces too.
  assert.deepEqual(shownPieces([{ text: "1" }, { text: "\ufe0f\u20e3\tb" }]), [{ text: "1" }, { text: "\ufe0f\u20e3      b" }]);
  // Behind a character drawn wider than it is, from where that ends on the screen.
  assert.equal(shownAs("\u001b\tb"), "␛       b");
  assert.equal(shownAs("\u200b\tb"), `<U+200B>${" ".repeat(8)}b`);
});

test("what a terminal draws as it is stays: a line with nothing else in it is handed back itself", () => {
  // Joined emoji, a flag of tags, a selector, Persian and Hindi words with a joiner in them, a blank that does not break, an icon.
  for (const text of ["", "  let a = 1", "👩\u200d💻 1\ufe0f\u20e3", "🏴\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}", "می\u200cخواهم", "क्\u200dष", "ש\u05c1ל", "a\u00a0b", "\uf07b src"]) {
    const pieces = [{ text }];
    assert.equal(shownPieces(pieces), pieces, JSON.stringify(text));
  }
});

/**
 * Every character for one of which Claude Code refuses a text (2.1.358: each code point put to the test harness, 2026-12-31):
 * the control characters but a tab and the ends of a line, and the place holder of a terminal's pictures.
 */
const REFUSED = [...Array.from({ length: 0x20 }, (_, i) => i), ...Array.from({ length: 0x21 }, (_, i) => 0x7f + i), 0x10eeee]
  .filter((code) => ![0x09, 0x0a, 0x0d].includes(code))
  .map((code) => String.fromCodePoint(code));

test("no character Claude Code refuses is left in a line, in a text of several lines or in Markdown", () => {
  const isLeft = (text) => REFUSED.some((character) => text.includes(character));
  for (const character of REFUSED) {
    const drawn = shownLine(character);
    assert.deepEqual([isLeft(drawn), drawn.length > 0], [false, true], JSON.stringify(character));
    for (const shown of [shownText, shownMarkdown]) {
      assert.equal(shown(`a${character}\n\tb${character}`), `a${drawn}\n\tb${drawn}`);
    }
  }
  assert.equal(shownAs("a\u{10eeee}b\tc"), "a<U+10EEEE>b    c");
});

test("a text of several lines keeps its tabs and line breaks, Markdown its carriage returns too, and both what is not seen", () => {
  const text = "\ta\r\nb\u200b\u200f\rc\r";
  assert.equal(shownText(text), "\ta\nb\u200b\u200f␍c");
  assert.equal(shownMarkdown(text), text);
});

/** Each code unit of a row, with what it is drawn as. */
const unitsOf = (pieces, key) => pieces.flatMap((piece) => Array(piece.text.length).fill(piece[key]));

/** Each character of a row but its blanks, with its fill and its kind, one drawn as something else as that where `drawn` says so. */
const marksOf = (pieces, drawn) =>
  pieces.flatMap(({ text, kind, changed }) => [...text].flatMap((character) => [...(drawn[character] ?? character)]).filter((character) => !/[ \t]/.test(character)).map((character) => [character, kind, changed]));

/** Holds the pieces a row is drawn in to its own: the same characters on the same fills in the same kinds, drawn as one text is. */
function checkShown(pieces, what) {
  const text = pieces.map((piece) => piece.text).join("");
  const shown = shownPieces(pieces);
  if (![...text].some((character) => character === "\t" || character in PICTURES)) return assert.equal(shown, pieces, what);
  assert.equal(shown.map((piece) => piece.text).join(""), shownAs(text), what);
  assert.ok(shown.every((piece) => piece.text !== "" && !/\p{Cc}/u.test(piece.text)), what);
  let left = text.replace(/\r+$/, "").length;
  const kept = pieces.map((piece) => {
    const own = piece.text.slice(0, left);
    left -= own.length;
    return { ...piece, text: own };
  });
  assert.deepEqual(marksOf(shown, {}), marksOf(kept, PICTURES), what);
}

test(`${draws} edits to this repository's files, from seed ${seed}: each row's text, number and changed words are those of the diff in one colour`, () => {
  const random = randomFrom(seed);
  let coloured = 0;
  for (let i = 0; i < draws; i++) {
    const [path, own] = FILES[random(FILES.length)];
    const lines = random(4) === 0 ? tabbed(own) : own;
    const end = random(6) === 0 ? "\r" : "";
    const drawn = Array.from({ length: 1 + random(3) }, () => drawnHunk(lines, random(lines.length), random, end));
    const what = `draw ${i}: ${path}\n${drawn.map(({ hunk }) => hunk.lines.join("\n")).join("\n...\n")}`;
    const hunks = drawn.map(({ hunk }) => hunk);
    const expected = drawn.flatMap(({ rows }, h) => (h === 0 ? rows : [{ kind: "gap" }, ...rows]));
    const [rows, plain] = [diffRows({ filePath: path, hunks }), diffRows({ filePath: "a.txt", hunks })];
    const shown = (all) => all.map(({ pieces, ...row }) => (pieces ? { ...row, text: pieces.map(({ text }) => text).join("") } : row));
    assert.deepEqual(shown(rows), expected, what);
    assert.deepEqual(shown(plain), expected, what);

    // Each side of each hunk as the reader reads it by itself, from its file's top or not; an unchanged line is as on the new side.
    const sideOf = (own, other, start) => splitWhole(path, [{ lines: own.filter(({ kind }) => kind !== "note" && kind !== other).map(({ text }) => text), isTop: start === 1 }])?.[0];
    const sides = drawn.map(({ rows: own, hunk }) => [sideOf(own, "added", hunk.oldStart), sideOf(own, "removed", hunk.newStart)]);
    const isColoured = rows.some(({ pieces }) => pieces?.some(({ kind }) => kind !== "plain"));
    // Only code too long to read, a long line more so than its length, leaves a diff in one colour.
    const length = expected.reduce((sum, { kind, text = "" }) => sum + (kind === "context" ? 2 : 1) * (text.length + text.length ** 2 / 1000), 0);
    const isTooLong = !isColoured && length > 80_000;
    coloured += isColoured ? 1 : 0;
    let [h, old, now] = [0, 0, 0];
    rows.forEach((row, r) => {
      if (row.kind === "gap") [h, old, now] = [h + 1, 0, 0];
      if (row.pieces === undefined) return;
      checkShown(row.pieces, what);
      assert.deepEqual(unitsOf(row.pieces, "changed"), unitsOf(plain[r].pieces, "changed"), what);
      const runs = row.kind === "removed" ? sides[h][0][old] : sides[h][1][now];
      if (!isTooLong) assert.deepEqual(unitsOf(row.pieces, "kind"), unitsOf(runs, "kind"), what);
      // No piece without a character, and none that is one with its neighbour.
      if (isColoured) row.pieces.forEach(({ text, kind, changed }, p) => assert.ok(text !== "" && !(kind === row.pieces[p + 1]?.kind && changed === row.pieces[p + 1]?.changed), what));
      old += row.kind === "added" ? 0 : 1;
      now += row.kind === "removed" ? 0 : 1;
    });
  }
  assert.ok(coloured > 0.8 * draws, `${coloured} of ${draws} in colour`);
});
