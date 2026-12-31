// What `splitWhole` (plugin/hooks/code.ts, Doofess/better-tui#117) keeps to on any input: every character of a line comes
// back, a drawing neither waits long for it nor fails with it, and lines from the middle of a file are read as the file is.
// The characters go over this repository's own files, as text drawn at random has only the shapes its writer thought of;
// the draws are beside them.
//
// More of both, or others: `node tests/code-bounds.test.mjs --seed 2 --draws 100000`.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parseArgs } from "node:util";
import { hooksOf } from "./plugin-source.mjs";
import { randomFrom } from "./reply-cases.mjs";

const { splitWhole } = await import(new URL("code.ts", hooksOf()).href);
const { keeping } = await import(new URL("kept.ts", hooksOf()).href);
const { default: library } = await import(new URL("vendor/highlight/core.js", hooksOf()).href);

const { values: options } = parseArgs({ options: { seed: { type: "string", default: "1" }, draws: { type: "string", default: "4000" } } });
const [seed, draws] = [Number(options.seed), Number(options.draws)];
if (!(Number.isInteger(seed) && draws > 0)) throw new Error("--seed and --draws are whole numbers");

const ROOT = join(import.meta.dirname, "..");
/** Each file of this repository that is text; on a Windows checkout most have that system's line ends. */
const FILES = execFileSync("git", ["-C", ROOT, "ls-files"], { encoding: "utf8" })
  .trim()
  .split("\n")
  .filter((path) => !path.endsWith(".png"))
  .map((path) => [path, readFileSync(join(ROOT, path), "utf8")]);
const LANGUAGES = ["ts", "js", "rs", "py", "ps1", "toml", "css", "json", "sh", "bat", "yaml", "html", "md"];
const KINDS = ["keyword", "declaration", "parameter", "builtin", "string", "number", "comment", "plain"];

/** The runs of one text's lines: from anywhere in a file, as most of a diff's are, or with `isTop` from its first line. */
const splitCode = (name, lines, isTop = false) => splitWhole(name, [{ lines, isTop }])?.[0];

/** The same for lines that may be more than one call reads, in halves until each is not. */
function splitAll(name, lines) {
  const all = splitCode(name, lines);
  if (all !== undefined || lines.length < 2) return all;
  const half = lines.length >> 1;
  return [...splitAll(name, lines.slice(0, half)), ...splitAll(name, lines.slice(half))];
}

/** Asserts that the runs of each of `lines` joined are the line, that none is empty and that none is of its neighbour's kind. */
function assertWhole(name, lines, what) {
  const all = splitAll(name, lines);
  assert.equal(all.length, lines.length, what);
  all.forEach((runs, i) => {
    assert.equal(runs.map(({ text }) => text).join(""), lines[i], what);
    runs.forEach(({ text, kind }, at) => assert.ok(text !== "" && KINDS.includes(kind) && kind !== runs[at + 1]?.kind, what));
  });
  return all;
}

const allPlain = (runs) => runs.every(({ kind }) => kind === "plain");

test("the runs of a line joined are the line, over every file of this repository, whole and cut", () => {
  const random = randomFrom(seed);
  let known = 0;
  for (const [path, text] of FILES) {
    const bare = text.split(/\r?\n/);
    // A line's end of either kind, on the lines or not.
    for (const lines of [bare, bare.map((line) => `${line}\r`), bare.map((line) => `${line}\r\n`), bare.map((line) => `${line}\n`)]) {
      if (splitCode(path, []) === undefined) continue;
      known++;
      assertWhole(path, lines, path);
      for (let i = 0; i < 6; i++) {
        const from = random(lines.length);
        const cut = lines.slice(from, from + 1 + random(40));
        const what = `${path} from line ${from + 1}, ${cut.length} lines`;
        // Some characters off both ends of each line too, so that a quote or a mark is split.
        assertWhole(path, cut.map((line) => line.slice(random(3), Math.max(0, line.length - random(3)))), what);
        const other = LANGUAGES[random(LANGUAGES.length)];
        assertWhole(other, cut, `${what}, read as ${other}`);
      }
    }
  }
  assert.ok(known > 200, `${known} readings of files`);
});

test(`the runs of a line joined are the line, over ${draws} texts drawn from seed ${seed}`, () => {
  const random = randomFrom(seed);
  // What opens and ends each construct, line ends, wide characters, Hebrew, half a surrogate pair, and the library's own HTML.
  const words = [
    ..."\t \r\n\\'\"`/*#<>-@&|$({[]}):;=+.,x0", "/*", "*/", '"""', "'''", "<!--", "-->", "<#", "#>", '@"', '\n"@', "\n```ts\n", "\n~~~\n", "```", "${", "<<EOF\n", "\nEOF\n", " * ", "\n * a", "//", 'r#"', '"#',
    "&amp;", "&", "</span>", '<span class="hljs-comment">', "const ", "def a():\n", "function ", "世界", "שלום", "👍", "\uD83D", "\u0000", "é", "a: |\n", "html`", "=> {\n",
  ];
  for (let i = 0; i < draws; i++) {
    const text = Array.from({ length: 1 + random(24) }, () => words[random(words.length)]).join("");
    const name = LANGUAGES[random(LANGUAGES.length)];
    // Cut at every `\n`, or not at all: a caller's line may hold one.
    const lines = random(8) === 0 ? [text] : text.split("\n");
    assertWhole(name, lines, `${name} ${JSON.stringify(lines)}`);
  }
});

test("no character is cut in two: it is all of the kind it starts as", () => {
  const inPieces = (name, line) => splitCode(name, [line])[0].map(({ text, kind }) => [text, kind]);
  // A keycap (1, U+FE0F, U+20E3) after a number, and an e with its accent apart (U+0301), which the library ends a lifetime in.
  assert.deepEqual(inPieces("ts", "a[1\uFE0F\u20E3b]"), [["a[", "plain"], ["1\uFE0F\u20E3", "number"], ["b]", "plain"]]);
  assert.deepEqual(inPieces("rs", "'e\u0301a"), [["'e\u0301", "number"], ["a", "plain"]]);
  // Whatever stands around it, in every language. `Intl.Segmenter` cuts a text into characters by Unicode's own rules.
  const segmenter = new Intl.Segmenter();
  for (const name of LANGUAGES) {
    for (const character of ["👍", "👍🏽", "e\u0301", "ש\u05C1", "👨‍👩‍👧", "🇮🇱", "1\uFE0F\u20E3", "世"]) {
      for (const frame of ['"a`X"', "'\\X'", "$X=1", "X()", "&X;", "@X", "#X", "'X", "**X**", "<X>", "fn X", "f'{X}'", "X: 1", "12X", "// X"]) {
        for (const line of [frame.replace("X", character), frame.replace("X", `${character}a`), frame.replace("X", `a${character}`)]) {
          const edges = new Set([line.length, ...Array.from(segmenter.segment(line), ({ index }) => index)]);
          let at = 0;
          for (const { text } of splitCode(name, [line])[0]) assert.ok(edges.has((at += text.length)), `${name} ${JSON.stringify(line)}`);
        }
      }
    }
  }
});

test("lines from the middle of a file are read as the whole of it is, wherever they show what they stand in", () => {
  const seen = { right: 0, plain: 0, wrong: 0 };
  for (const [path, text] of FILES) {
    if (splitCode(path, []) === undefined) continue;
    const lines = text.split(/\r?\n/);
    // As much of the file's top as one call reads.
    let whole = splitCode(path, lines, true);
    for (; whole === undefined && lines.length > 1; whole = splitCode(path, lines, true)) lines.length = Math.floor(lines.length * 0.8);
    if (whole === undefined) continue;
    // With nothing open above its first line, no mark in it is taken for the end of anything there.
    assert.deepEqual(splitCode(path, lines), whole, `${path}, its first ${lines.length} lines`);
    for (const [size, step] of [[8, 13], [30, 29]]) {
      for (let from = 5; from < lines.length; from += step) {
        splitCode(path, lines.slice(from, from + size)).forEach((runs, i) => {
          const isRight = JSON.stringify(runs) === JSON.stringify(whole[from + i]);
          seen[isRight ? "right" : allPlain(runs) ? "plain" : "wrong"]++;
        });
      }
    }
  }
  // Those left over stand in a string that nothing in the piece shows: a docstring, a here-string, a test's code. 0.5% of them.
  assert.ok(seen.right > 50_000, JSON.stringify(seen));
  assert.ok(seen.wrong < 0.01 * seen.right, JSON.stringify(seen));
});

test("what is kept is made once, and bounded: the oldest is made again once enough others were", () => {
  const made = [];
  const once = keeping(100);
  const ask = (key) => once(key, () => made.push(key));
  const others = Array.from({ length: 12 }, (_, i) => `${i}`.padEnd(10));
  ask("oldest");
  for (const other of others.slice(0, 9)) ask(other);
  ask("oldest");
  assert.deepEqual(made, ["oldest", ...others.slice(0, 9)], "96 characters are kept, and what is asked for again last of all");
  for (const other of others.slice(9)) ask(other);
  ask("oldest");
  assert.equal(made.length, 13);
  ask(others[0]);
  assert.equal(made.length, 14);
});

test("an error in the library gives plain lines", (t) => {
  const plain = (line) => [{ text: line, kind: "plain" }];
  const thrown = t.mock.method(library, "highlight", () => {
    throw new Error("broken");
  });
  assert.deepEqual(splitCode("ts", ["const thrown = 1", "", "/* a"]), [plain("const thrown = 1"), [], plain("/* a")]);
  thrown.mock.restore();
  // What it answers where its safe mode caught an error, and an answer that is not the text.
  for (const answer of [{ value: "", errorRaised: new Error("broken") }, { value: "const" }]) {
    const mocked = t.mock.method(library, "highlight", () => answer);
    assert.deepEqual(splitCode("ts", ["const a"]), [plain("const a")]);
    mocked.mock.restore();
  }
  // What the reading itself fails on leaves the text to be drawn as one in no language is.
  t.mock.method(library, "highlight", () => ({}));
  assert.equal(splitCode("ts", ["const a"]), undefined);
});

test("a line too long comes back plain, and lines that are more than one call reads not at all", () => {
  const long = "const a = 1;".repeat(1700); // 20,400 characters
  const [before, line, after] = assertWhole("ts", ["let b", long, "let c"], "a long line");
  assert.ok(!allPlain(before) && allPlain(line) && !allPlain(after));
  const many = Array.from({ length: 10_000 }, (_, i) => `const a${i} = "b" // c`);
  assert.equal(splitCode("ts", many), undefined);
  assert.ok(splitCode("ts", many.slice(0, 2000)).every((runs) => !allPlain(runs)));
  // All of the texts or none, however few lines the others have.
  const text = (lines) => ({ lines, isTop: false });
  assert.equal(splitWhole("ts", [text(["let a"]), text(many)]), undefined);
  assert.equal(splitWhole("ts", [text(["let a"]), text(["let b", "let c"])]).flat().filter(allPlain).length, 0);
});

/** Lines that a grammar or the reading over several lines may take long over, each up to the longest line read. */
const HOSTILE = [
  ...['"', "'", "`", '"""', "\\`", "'\"`", "(", "[", "{", "<", "({[<", "<a ", "`${", "$("],
  ...["/*", "*/", "<!--", "-->", "<#", '@"', "~~~md", "<<A ", " * ", "/[", "**", "&", "\\", "a=", "a:"],
  ...["a", "a ", " ", "0", "a.", "--", "def a(", "html`", "א"],
];

test("no input takes long, in any language: lines of nothing but quotes, brackets, marks or words", () => {
  let [worst, what, read, tried] = [0, "", 0, 0];
  for (const name of LANGUAGES) {
    for (const unit of HOSTILE) {
      // As much of each as one call reads: the longest lines it does read, and those of a usual length.
      for (const [length, count] of [[1999, 16], [40, 1600]]) {
        // Each with its number at its end, as the same line again is not read again.
        const lines = Array.from({ length: count }, (_, i) => unit.repeat(length).slice(0, length - 5) + String(i).padStart(5));
        const start = performance.now();
        const all = splitCode(name, lines);
        const took = performance.now() - start;
        // None is too much to begin with; some turn out so on the way, where lines are read again and again.
        assert.ok(all === undefined || all.length === count);
        [read, tried] = [read + (all === undefined ? 0 : 1), tried + 1];
        if (took > worst) [worst, what] = [took, `${name}, ${count} lines of ${length} characters of ${JSON.stringify(unit)}`];
      }
    }
  }
  assert.ok(read > 0.8 * tried, `${read} of ${tried} read to the end`);
  // 135 ms on the owner's PC, and up to three times that on GitHub's Windows runner. The mod's own runtime is slower, and not
  // evenly so: plugin/tests/code.test.tsx times what takes longest there.
  assert.ok(worst < 2000, `${worst.toFixed(0)} ms: ${what}`);
});
