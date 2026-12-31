// The plugin's preview of a new file before a colour or an element (plugin/hooks/preview.ts, Doofess/better-tui#120), held
// against the cells of Claude Code's own (tests/preview-cells.mjs): the same text in the same places, or no preview at all,
// which leaves the file to Claude Code. What it looks like, and which results get it, is plugin/tests/preview.test.tsx's.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { hooksOf } from "./plugin-source.mjs";
import { FILES, FOLDS, SEEN } from "./preview-cells.mjs";

const { laidOut, previewOf } = await import(new URL("preview.ts", hooksOf()).href);
const { default: library } = await import(new URL("vendor/highlight/core.js", hooksOf()).href);

/** Lines read as code of one kind, as the captured files are mostly of kinds the plugin does not read. */
const plain = (lines) => lines.map((text) => (text === "" ? [] : [{ text, kind: "plain" }]));

const textOf = (runs) => runs.map(({ text }) => text).join("");

/** A preview as the cells it takes, each row without the blanks at its end. */
const cellsOf = (preview) => [
  ...preview.rows.map(({ number, runs }) => `${" ".repeat(6)}${number.padStart(preview.digits)} ${textOf(runs)}`.trimEnd()),
  ...(preview.more === undefined ? [] : [`     ${preview.more}`]),
];

const HEBREW = /\p{Script=Hebrew}/u;

/**
 * A row as both sides can say it: no mark on a letter, which the capture dropped, and a row with Hebrew as its characters
 * in no order, as a terminal shows them from the right.
 */
const comparable = (row) => {
  const seen = row.normalize("NFD").replace(/\p{Mn}/gu, "");

  return HEBREW.test(seen) ? [...seen.replaceAll(" ", "")].sort().join("") : seen;
};

for (const { file, columns, isExpanded, rows } of SEEN) {
  test(`${file} at ${columns} columns, ${isExpanded ? "unfolded" : "folded"}, stands where Claude Code's preview does`, () => {
    const preview = laidOut(FILES[file], columns, isExpanded, plain);

    assert.deepEqual(cellsOf(preview).map(comparable), rows.map(comparable));
  });
}

test("a fold has Claude Code's rows, line numbers and count, and is left to it where it adds the size", () => {
  for (const [columns, length, count, digits, more] of FOLDS) {
    const what = `${count} lines of ${length} at ${columns} columns`;
    const preview = laidOut(`${"y".repeat(length)}\n`.repeat(count), columns, false, plain);

    if (more.includes("KB")) {
      assert.equal(preview, undefined, what);
    } else {
      assert.deepEqual([preview.digits, preview.more, preview.rows.length], [digits, more, 10], what);
    }
  }
});

test("a file whose rows would be a guess is left to Claude Code", () => {
  const long = (text) => `${text.repeat(60)}\n`;
  const folded = (content, columns = 130) => laidOut(content, columns, false, plain);
  const unfolded = (content, columns = 130) => laidOut(content, columns, true, plain);

  for (const [what, content] of [
    ["a joined emoji", "👩\u200D💻 "],
    ["a flag", "🇮🇱 "],
    ["a keycap", "1\uFE0F\u20E3 "],
    ["a mark on a letter", "e\u0301 a "],
  ]) {
    assert.equal(folded(long(content)), undefined, `${what} in a line of several rows`);
    assert.equal(cellsOf(folded(`${content}b\n`))[0], `      1 ${content}b`, `${what} in a line of one row`);
    assert.equal(folded(`${content}\tb\n`), undefined, `${what} before a tab`);
  }

  // A row that reads from the other side than its line does.
  assert.equal(folded(`${"abc ".repeat(30)}${"שלום ".repeat(30)}\n`), undefined);
  assert.equal(folded(`${"שלום ".repeat(23)}${"1234 ".repeat(30)}\n`), undefined);
  assert.notEqual(folded(`${"abc ".repeat(30)}שלום abc\n`), undefined);

  // A line cut at 2,000 characters, seen where it is all ASCII and unfolded.
  assert.equal(folded(`${"y".repeat(2001)}\n`, 300), undefined);
  assert.equal(unfolded(`${"y".repeat(1990)}漢${"y".repeat(20)}\n`), undefined);
  assert.equal(unfolded(`${"\t".repeat(1100)}y\n`), undefined);

  assert.equal(folded("a\n", 29), undefined, "a window narrower than any seen");
  assert.equal(folded(""), undefined, "an empty file, of which Claude Code says `(No content)`");
  // Ten lines, the last of which starts right where the line numbers get a second digit's room: 1,190 characters in.
  assert.equal(folded(`${"y".repeat(221)}\n${`${"y".repeat(120)}\n`.repeat(9)}`), undefined);
});

const CODE = "// a comment\nexport const total = 12\n";

test("only a file of a kind the plugin reads, with a colour in the ten rows a fold shows, has a preview", () => {
  const drawn = (path, content, isExpanded = false) => previewOf(path, content, 130, isExpanded) !== undefined;
  const late = `${"a\n".repeat(10)}${CODE}`;

  for (const isExpanded of [false, true]) {
    assert.deepEqual(
      ["C:\\dev\\a.ts", "C:/dev/a.TS", "a.txt", "Makefile"].map((path) => drawn(path, CODE, isExpanded)),
      [true, true, false, false],
    );
    assert.equal(drawn("a.ts", "alpha beta\n", isExpanded), false);
    assert.equal(drawn("a.ts", late, isExpanded), false);
    assert.equal(drawn("a.ts", late.slice(2), isExpanded), true);
  }
});

test("the runs of a row are of the kinds of their code, cut where the row ends", () => {
  const [first, second, third] = previewOf("a.ts", CODE, 30, false).rows;

  assert.deepEqual(first, { number: "1", runs: [{ text: "// a comment", kind: "comment" }] });
  assert.deepEqual(second, {
    number: "2",
    runs: [
      { text: "export", kind: "keyword" },
      { text: " ", kind: "plain" },
      { text: "const", kind: "declaration" },
      { text: " to", kind: "plain" },
    ],
  });
  assert.deepEqual(third, {
    number: "",
    runs: [
      { text: "tal = ", kind: "plain" },
      { text: "12", kind: "number" },
    ],
  });
});

const ROOT = join(import.meta.dirname, "..");
const SOURCES = execFileSync("git", ["-C", ROOT, "ls-files"], { encoding: "utf8" })
  .trim()
  .split("\n")
  .filter((path) => /\.(?:tsx?|mjs|py|ps1|toml|json|yml|md|sh)$/.test(path))
  .map((path) => [path, readFileSync(join(ROOT, path), "utf8")]);

test("this repository's own files, folded, are in the colours they have unfolded", () => {
  let compared = 0;

  for (const [path, content] of SOURCES) {
    for (const columns of [60, 130]) {
      const folded = previewOf(path, content, columns, false);
      // The first lines, as a whole file may be more than is read in colour.
      const unfolded = previewOf(path, content.split("\n").slice(0, 300).join("\n"), columns, true);

      if (folded !== undefined && unfolded !== undefined && folded.digits === unfolded.digits) {
        assert.deepEqual(folded.rows, unfolded.rows.slice(0, folded.rows.length), `${path} at ${columns}`);
        compared++;
      }
    }
  }

  assert.ok(compared > 0, "no file to compare");
});

test("a preview asked for again is not read or laid out again, a folded one reads the top of a file alone, and a fault leaves none", () => {
  const read = library.highlight;
  let characters = 0;
  library.highlight = (text, ...rest) => {
    characters += text.length;
    return read.call(library, text, ...rest);
  };

  try {
    const content = `${"const a = 1\n".repeat(1200)}// ${Math.random()}\n`;
    const folded = previewOf("a.ts", content, 130, false);
    assert.ok(characters > 0 && characters < 3000, `${characters} characters read`);
    const unfolded = previewOf("a.ts", content, 130, true);
    characters = 0;

    assert.equal(previewOf("a.ts", content, 130, false), folded);
    assert.equal(previewOf("a.ts", content, 130, true), unfolded);
    assert.equal(characters, 0);
    assert.equal(unfolded.rows.length, 1201);

    library.highlight = () => {
      throw new Error("a fault");
    };
    assert.equal(previewOf("a.ts", `// after a fault\n${content}`, 130, false), undefined);
  } finally {
    library.highlight = read;
  }
});
