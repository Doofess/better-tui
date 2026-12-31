// The plugin's preview of a new file before a colour or an element (plugin/hooks/preview.ts, Doofess/better-tui#120), held
// against the cells of Claude Code's own (tests/preview-cells.mjs): the same text in the same places, or no preview at all,
// which leaves the file to Claude Code. What it looks like, and which results get it, is plugin/tests/preview.test.tsx's.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { hooksOf } from "./plugin-source.mjs";
import { FILES, FOLDS, MAIN_HINT, SEEN } from "./preview-cells.mjs";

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

/** Ten lines of one row each. */
const HEAD = FILES["n10.txt"];

for (const { file, columns, isExpanded, isMain = false, rows } of SEEN) {
  test(`${file} at ${columns} columns, ${isExpanded ? "unfolded" : "folded"}${isMain ? " on the main screen" : ""}, stands where Claude Code's preview does`, () => {
    const preview = laidOut(FILES[file], columns, isExpanded, plain);

    // What the main screen adds to a fold is drawn, not laid out: plugin/tests/preview.test.tsx's.
    assert.deepEqual(cellsOf(preview).map(comparable), rows.map((row) => comparable(isMain ? row.replace(MAIN_HINT, "") : row)));
  });
}

test("a fold has Claude Code's rows, line numbers and count, and the size of what it hides where and as Claude Code adds it", () => {
  for (const [columns, length, count, digits, more] of FOLDS) {
    const preview = laidOut(`${"y".repeat(length)}\n`.repeat(count), columns, false, plain);

    assert.deepEqual([preview?.digits, preview?.more, preview?.rows.length], [digits, more, 10], `${count} lines of ${length} at ${columns} columns`);
  }

  // One that ends with a line has none, whatever it hides.
  assert.equal(laidOut(`${HEAD}${"y".repeat(20_000)}\n`, 130, false, plain).more, "… +1 line");
});

/** The cells a terminal draws a text in, as unicode says: by the character, whatever it is made of. */
const widthOf = (text) =>
  [...new Intl.Segmenter().segment(text)].reduce(
    (sum, { segment }) => sum + (/[\p{EPres}\p{RI}\uFE0F\u20E3\p{Script=Han}]/u.test(segment) ? 2 : /^\p{M}+$/u.test(segment) ? 0 : 1),
    0,
  );

// Cells Claude Code was not seen to count: it may break such a line a cell or two elsewhere, which is no reason to hand it the
// file and its colours (Doofess/better-tui#120), so long as nothing of the line is lost and it stands by its number.
test("a rare line that may stand a cell off is drawn whole, in rows that fit, by its number", () => {
  for (const [what, text] of [
    ["a joined emoji", "👩\u200D💻 "],
    ["a flag", "🇮🇱 "],
    ["a keycap", "1\uFE0F\u20E3 "],
    ["a mark on a letter", "e\u0301 a "],
    ["a row that reads from the other side than its line", "abc abc שלום שלום 1234 "],
  ]) {
    const line = text.repeat(60).trimEnd();

    for (const columns of [130, 80, 60, 24]) {
      const { rows, digits } = laidOut(`one\n${line}\nthree\n`, columns, true, plain);
      const [first, ...rest] = rows.slice(1, -1);

      assert.deepEqual([rows[0].number, first.number, rows.at(-1).number], ["1", "2", "3"], what);
      assert.ok(rest.every(({ number }) => number === ""), what);
      assert.equal([first, ...rest].map(({ runs }) => textOf(runs)).join(""), line, what);
      assert.ok(rows.every(({ runs }) => widthOf(textOf(runs)) <= columns - 14 - digits), `${what} at ${columns} columns`);
    }
  }

  assert.equal(cellsOf(laidOut("👩\u200D💻\tb\n", 130, false, plain))[0], "      1 👩\u200D💻      b");
});

test("a line of more than 2,000 characters is cut there and says how many are left out, folded or not, whatever it is made of", () => {
  const rowsOf = (content, isExpanded) => laidOut(content, 300, isExpanded, plain).rows.map(({ runs }) => textOf(runs)).join("");

  for (const isExpanded of [false, true]) {
    assert.equal(rowsOf(`${"y".repeat(2001)}\n`, isExpanded), `${"y".repeat(2000)} … [+1 chars]`);
    assert.equal(rowsOf(`${"y".repeat(1990)}漢${"y".repeat(20)}\n`, isExpanded), `${"y".repeat(1990)}漢${"y".repeat(9)} … [+11 chars]`);
    // The 2,000th is half of an emoji, which is left out whole: no half of a character is one.
    assert.equal(rowsOf(`${"y".repeat(1999)}🚀yy\n`, isExpanded), `${"y".repeat(1999)} … [+4 chars]`);
  }

  // Tabs are counted as they are written: the blanks they take are more.
  assert.equal(rowsOf(`${"\t".repeat(1100)}y\n`, true), `${" ".repeat(2200)}y`);
});

test("an empty file and a window too narrow are left to Claude Code", () => {
  for (const isExpanded of [false, true]) {
    assert.equal(laidOut("a\n", 23, isExpanded, plain), undefined, "it breaks its rows elsewhere in one of 20 columns");
    assert.equal(laidOut("", 130, isExpanded, plain), undefined, "it says `(No content)`");
  }
});

const CODE = "// a comment\nexport const total = 12\n";

test("only a file of a kind the plugin reads, with a colour in the rows that show, has a preview", () => {
  const drawn = (path, content, isExpanded = false) => previewOf(path, content, 130, isExpanded) !== undefined;
  const late = `${"a\n".repeat(10)}${CODE}`;

  for (const isExpanded of [false, true]) {
    assert.deepEqual(
      ["C:\\dev\\a.ts", "C:/dev/a.TS", "a.txt", "Makefile"].map((path) => drawn(path, CODE, isExpanded)),
      [true, true, false, false],
    );
    assert.equal(drawn("a.ts", "alpha beta\n", isExpanded), false);
    // Its colour stands past the ten rows of a fold, whose rows are in no colour in either's hands; unfolded, it shows.
    assert.equal(drawn("a.ts", late, isExpanded), isExpanded);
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
