// What `splitCode` (plugin/hooks/code.ts, Doofess/better-tui#117) keeps to on any input: every character of a line comes back,
// and a drawing neither waits long for it nor fails with it. The characters go over this repository's own files, as text
// drawn at random has only the shapes its writer thought of; the draws are beside them.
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

const { splitCode } = await import(new URL("code.ts", hooksOf()).href);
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

/** Asserts that the runs of each of `lines` joined are the line, that none is empty and that none is of its neighbour's kind. */
function assertWhole(name, lines, what) {
  const all = splitCode(name, lines);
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

test("the same lines are read once, and other lines anew", (t) => {
  const reads = t.mock.method(library, "highlight");
  const lines = () => ["const once = 1", "/* a", "b */"]; // a new list each time, as a drawing makes one
  const first = splitCode("ts", lines());
  assert.ok(reads.mock.callCount() > 0);
  reads.mock.resetCalls();
  assert.equal(splitCode("src/a.tsx", lines()), first);
  assert.equal(reads.mock.callCount(), 0);
  // The same characters cut into other lines, or in another language, are others.
  assert.deepEqual(splitCode("ts", ["const once = 1\n/* a", "b */"]).length, 2);
  assert.notDeepEqual(splitCode("py", lines()), first);
  assert.equal(splitCode("ts", lines()).length, 3);
});

test("what is kept is bounded: the oldest lines are read again once enough others were read", (t) => {
  const lines = ["const oldest = 1"];
  splitCode("ts", lines);
  const other = (i) => [`// ${i} ${"x".repeat(1900)}`];
  const reads = t.mock.method(library, "highlight");
  for (let i = 0; i < 100; i++) splitCode("ts", other(i));
  assert.equal(reads.mock.callCount(), 100);
  splitCode("ts", lines);
  assert.equal(reads.mock.callCount(), 100, "200,000 characters are still kept, and drawing lines again keeps them");
  for (let i = 100; i < 400; i++) splitCode("ts", other(i));
  reads.mock.resetCalls();
  splitCode("ts", lines);
  assert.equal(reads.mock.callCount(), 1);
});

test("an error in the library gives plain lines", (t) => {
  const plain = (line) => [{ text: line, kind: "plain" }];
  const thrown = t.mock.method(library, "highlight", () => {
    throw new Error("broken");
  });
  assert.deepEqual(splitCode("ts", ["const thrown = 1", "", "/* a"]), [plain("const thrown = 1"), [], plain("/* a")]);
  thrown.mock.restore();
  // What it answers where its safe mode caught an error, and an answer that is not the text.
  for (const answer of [{ value: "", errorRaised: new Error("broken") }, { value: "const" }, {}]) {
    const mocked = t.mock.method(library, "highlight", () => answer);
    const line = `const answered = ${JSON.stringify(answer)}`;
    assert.deepEqual(splitCode("ts", [line]), [plain(line)]);
    mocked.mock.restore();
  }
});

test("a line too long, and the lines past what one call reads, come back plain", () => {
  const long = "const a = 1;".repeat(1700); // 20,400 characters
  const [before, line, after] = assertWhole("ts", ["let b", long, "let c"], "a long line");
  assert.ok(!allPlain(before) && allPlain(line) && !allPlain(after));
  const many = Array.from({ length: 10_000 }, (_, i) => `const a${i} = "b" // c`);
  const all = assertWhole("ts", many, "10,000 lines");
  assert.ok(!allPlain(all[0]) && !allPlain(all[1999]) && allPlain(all.at(-1)));
  // Plain from one line on, and not here and there.
  const from = all.findIndex(allPlain);
  assert.ok(all.slice(from).every(allPlain));
});

/** Lines that a grammar or the reading over several lines may take long over, each up to the longest line read. */
const HOSTILE = [
  ...['"', "'", "`", '"""', "\\`", "'\"`", "(", "[", "{", "<", "({[<", "<a ", "`${", "$("],
  ...["/*", "*/", "<!--", "-->", "<#", '@"', "~~~md", "<<A ", " * ", "/[", "**", "&", "\\", "a=", "a:"],
  ...["a", "a ", " ", "0", "a.", "--", "def a(", "html`", "א"],
];

test("no input takes long, in any language: lines of nothing but quotes, brackets, marks or words", () => {
  let [worst, what] = [0, ""];
  for (const name of LANGUAGES) {
    for (const unit of HOSTILE) {
      // More of each than one call reads: the longest lines it does read, and those of a usual length.
      for (const [length, count] of [[1999, 20], [40, 2000]]) {
        const lines = Array(count).fill(unit.repeat(Math.ceil(length / unit.length)).slice(0, length));
        const start = performance.now();
        const all = splitCode(name, lines);
        const took = performance.now() - start;
        assert.equal(all.length, count);
        if (took > worst) [worst, what] = [took, `${name}, ${count} lines of ${length} characters of ${JSON.stringify(unit)}`];
      }
    }
  }
  // 135 ms on the owner's PC, and up to three times that on GitHub's Windows runner. The mod's own runtime is slower, and not
  // evenly so: plugin/tests/code.test.tsx times what takes longest there.
  assert.ok(worst < 2000, `${worst.toFixed(0)} ms: ${what}`);
});
