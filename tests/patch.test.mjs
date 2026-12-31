// The rows of the plugin's own diff before a colour or an element (plugin/hooks/patch.ts, Doofess/better-tui#118), through
// `diffRows` as `diffTree` calls it: over edits drawn at random to this repository's own files, whatever kind a line's code
// is of, its text is what the patch says and its changed words are what they are in one colour. What the rows look like is
// plugin/tests/diff.test.tsx's.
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
const { splitCode } = await import(new URL("code.ts", hooksOf()).href);
const { default: library } = await import(new URL("vendor/highlight/core.js", hooksOf()).href);

const { values: options } = parseArgs({ options: { seed: { type: "string", default: "1" }, draws: { type: "string", default: "1000" } } });
const [seed, draws] = [Number(options.seed), Number(options.draws)];
if (!(Number.isInteger(seed) && draws > 0)) throw new Error("--seed and --draws are whole numbers");

const ROOT = join(import.meta.dirname, "..");
/** The lines of each file of this repository whose code the plugin knows. */
const FILES = execFileSync("git", ["-C", ROOT, "ls-files"], { encoding: "utf8" })
  .trim()
  .split("\n")
  .filter((path) => splitCode(path, []) !== undefined)
  .map((path) => [path, readFileSync(join(ROOT, path), "utf8").split(/\r?\n/)]);

/** What an edit puts into a line: what opens and ends a string or a comment, words, wide characters, Hebrew, marks apart. */
const WORDS = ['"', "'", "`", "/*", "*/", "//", "#", "${", "}", "(", ") ", " ", "  ", ", ", " = ", "12", "const ", "return", "name", "世界", "שלום", "ש\u05C1", "e\u0301", "👍", "1\uFE0F\u20E3", "\t"];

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

test("a diff drawn again reads nothing again, one left in one colour too", (t) => {
  const reads = t.mock.method(library, "highlight");
  const patches = () => [patchOf("a.ts", ["-let once = 1", "+let once = 2", " /* a", " b */"]), patchOf("a.js", Array(1700).fill("+let a = 1"))];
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

/** Each code unit of a row, with what it is drawn as. */
const unitsOf = (pieces, key) => pieces.flatMap((piece) => Array(piece.text.length).fill(piece[key]));

test(`${draws} edits to this repository's files, from seed ${seed}: each row's text, number and changed words are those of the diff in one colour`, () => {
  const random = randomFrom(seed);
  let coloured = 0;
  for (let i = 0; i < draws; i++) {
    const [path, lines] = FILES[random(FILES.length)];
    const end = random(6) === 0 ? "\r" : "";
    const drawn = Array.from({ length: 1 + random(3) }, () => drawnHunk(lines, random(lines.length), random, end));
    const what = `draw ${i}: ${path}\n${drawn.map(({ hunk }) => hunk.lines.join("\n")).join("\n...\n")}`;
    const hunks = drawn.map(({ hunk }) => hunk);
    const expected = drawn.flatMap(({ rows }, h) => (h === 0 ? rows : [{ kind: "gap" }, ...rows]));
    const [rows, plain] = [diffRows({ filePath: path, hunks }), diffRows({ filePath: "a.txt", hunks })];
    const shown = (all) => all.map(({ pieces, ...row }) => (pieces ? { ...row, text: pieces.map(({ text }) => text).join("") } : row));
    assert.deepEqual(shown(rows), expected, what);
    assert.deepEqual(shown(plain), expected, what);

    // Each side of each hunk as the reader reads it by itself; an unchanged line is as on the new side.
    const sides = drawn.map(({ rows: own }) => ["added", "removed"].map((other) => splitCode(path, own.filter(({ kind }) => kind !== "note" && kind !== other).map(({ text }) => text))));
    const isColoured = rows.some(({ pieces }) => pieces?.some(({ kind }) => kind !== "plain"));
    // Only code too long to read, a long line more so than its length, leaves a diff in one colour.
    const length = expected.reduce((sum, { kind, text = "" }) => sum + (kind === "context" ? 2 : 1) * (text.length + text.length ** 2 / 1000), 0);
    const isTooLong = !isColoured && length > 80_000;
    coloured += isColoured ? 1 : 0;
    let [h, old, now] = [0, 0, 0];
    rows.forEach((row, r) => {
      if (row.kind === "gap") [h, old, now] = [h + 1, 0, 0];
      if (row.pieces === undefined) return;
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
