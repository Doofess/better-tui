// The names of files in a plain text (plugin/hooks/names.ts, Doofess/better-tui#128), a prompt first of all: which words
// are one, what stays text, and how many files a text may ask for. What a name looks like, and when its file is looked up,
// is plugin/tests/cards.test.tsx's.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { hooksOf } from "./plugin-source.mjs";
import { randomFrom } from "./reply-cases.mjs";

const { fileGiven, fileNamesIn, inItsRows, inOneLine, piecesOf, piecesOfFile } = await import(new URL("names.ts", hooksOf()).href);
const { cellsOf } = await import(new URL("bar.ts", hooksOf()).href);
const { wrapped } = await import(new URL("breaks.ts", hooksOf()).href);

const ROOT = "C:/dev/app";
const BASE = { from: ROOT, root: ROOT, home: "C:/Users/me" };
/** What is there: a file a click opens, or one it would run. */
const THERE = {
  "README.md": "link", "plugin/hooks/links.tsx": "link", "docs/plan.md": "link", "my notes/plan.md": "link", "Q3, final (1).md": "link",
  "types/node.ts": "link", "@scope/index.ts": "link", "_draft.md": "link", "LICENSE": "link", "src/מסמך.md": "link", "דוח סופי.md": "link", "דוח.md": "link", "setup.exe": "runs",
};
const kindAt = (path) => (path === "C:/Users/me/todo.md" || path === "D:/old/a.md" ? "link" : THERE[path.replace(`${ROOT}/`, "")]);

const pieces = (text, base = BASE) => piecesOf(text, fileNamesIn(text, base), kindAt);

/** Pieces with each name marked: `[README.md]` a link, `{setup.exe}` a file that runs, `<gone.md>` a name alone. */
const shownAs = (all) => all.map(({ kind, text }) => ({ link: `[${text}]`, runs: `{${text}}`, name: `<${text}>` })[kind] ?? text).join("");
const marked = (text, base) => shownAs(pieces(text, base));

test("a word that reads as a path is a name where its file is there, and the marks around it are text", () => {
  for (const [text, drawn] of [
    ["Look at README.md first", "Look at [README.md] first"],
    ["Look at README.md.", "Look at [README.md]."],
    ["Is it README.md?", "Is it [README.md]?"],
    ["(README.md), `README.md` and **README.md**", "([README.md]), `[README.md]` and **[README.md]**"],
    ["README.md's end", "[README.md]'s end"],
    ["_draft.md and _README.md_", "[_draft.md] and _[README.md]_"],
    ["README.md docs/plan.md plugin\\hooks\\links.tsx", "[README.md] [docs/plan.md] [plugin\\hooks\\links.tsx]"],
    ["README.md\n\n  docs/plan.md\n", "[README.md]\n\n  [docs/plan.md]\n"],
    ["~/todo.md and D:/old/a.md", "[~/todo.md] and [D:/old/a.md]"],
    ["run setup.exe now", "run {setup.exe} now"],
    ["תסתכל על README.md ואז על src/מסמך.md בבקשה", "תסתכל על [README.md] ואז על [src/מסמך.md] בבקשה"],
    // Not there, a folder, a word that may be any, a part of something longer.
    ["gone.md docs plugin/hooks docs/ LICENSE", "gone.md docs plugin/hooks docs/ LICENSE"],
    ["https://x.com/README.md x=README.md file:///C:/dev/app/README.md", "https://x.com/README.md x=README.md file:///C:/dev/app/README.md"],
    ["`README.md is there`", "`[README.md] is there`"],
    ["", ""],
  ]) {
    assert.equal(marked(text), drawn);
  }
});

test("a line after a name is in the name, written as it was", () => {
  for (const [text, drawn] of [
    ["plugin/hooks/links.tsx:12 fails", "[plugin/hooks/links.tsx:12] fails"],
    ["at README.md:3:7, or README.md(3,7).", "at [README.md:3:7], or [README.md(3,7)]."],
    ["see README.md#L12", "see [README.md#L12]"],
    ["@README.md#L10-20 and \"my notes/plan.md:3-5\"", "@[README.md#L10-20] and \"[my notes/plan.md:3-5]\""],
  ]) {
    assert.equal(marked(text), drawn);
  }
});

test("an @ stays before the name, but where the file's own name starts with one", () => {
  for (const [text, drawn] of [
    ["@README.md", "@[README.md]"],
    ["(see @docs/plan.md).", "(see @[docs/plan.md])."],
    ["@\"my notes/plan.md\" first", "@\"[my notes/plan.md]\" first"],
    // Claude Code reads the first as `types/node.ts`, which is there.
    ["@types/node.ts @scope/index.ts @@scope/index.ts", "@[types/node.ts] [@scope/index.ts] @[@scope/index.ts]"],
    ["@gone.md @someone me@README.md", "@gone.md @someone me@README.md"],
  ]) {
    assert.equal(marked(text), drawn);
  }
});

test("quotes around a path hold all of it, its blanks too, and a sentence in quotes the names it has", () => {
  for (const [text, drawn] of [
    ["open \"my notes/plan.md\", please", "open \"[my notes/plan.md]\", please"],
    ["open 'my notes/plan.md' or `my notes/plan.md`", "open '[my notes/plan.md]' or `[my notes/plan.md]`"],
    ["\"C:\\dev\\app\\my notes\\plan.md\"", "\"[C:\\dev\\app\\my notes\\plan.md]\""],
    ["\"Q3, final (1).md\"", "\"[Q3, final (1).md]\""],
    ["\"דוח סופי.md\" @דוח.md", "\"[דוח סופי.md]\" @[דוח.md]"],
    ["don't, it's in 'my notes/plan.md'", "don't, it's in '[my notes/plan.md]'"],
    ["\"don't open 'my notes/plan.md' or README.md\"", "\"don't open '[my notes/plan.md]' or [README.md]\""],
    ["{\"path\": \"my notes/plan.md\", \"to\": \"setup.exe\"}", "{\"path\": \"[my notes/plan.md]\", \"to\": \"{setup.exe}\"}"],
    // With no quotes a name ends at a blank, and a quote ends with its line.
    ["my notes/plan.md", "my notes/plan.md"],
    ["\"my\nnotes/plan.md\"", "\"my\nnotes/plan.md\""],
    ["`LICENSE` \"docs\"", "`LICENSE` \"docs\""],
  ]) {
    assert.equal(marked(text), drawn);
  }
});

test("where a relative path starts from no one knows where, the name of a file the session's folder has is one with no link, a whole path a link, and any other word text", () => {
  const nowhere = { ...BASE, from: null };

  // `<…>` is a name alone. A copy of the project has the same files, so the session's folder says what is a file's name,
  // and not which file: neither where a click would lead nor that it would run one.
  assert.equal(
    marked("README.md @docs/plan.md \"my notes/plan.md\" setup.exe C:/dev/app/README.md ~/todo.md /dev/app/README.md ../app/README.md", nowhere),
    "<README.md> @<docs/plan.md> \"<my notes/plan.md>\" <setup.exe> [C:/dev/app/README.md] [~/todo.md] [/dev/app/README.md] <../app/README.md>",
  );
  assert.equal(marked("Fix and/or in node.js, e.g. gone.md", nowhere), "Fix and/or in node.js, e.g. gone.md");
  // An agent in a folder of its own.
  assert.deepEqual(fileNamesIn("README.md", { ...BASE, from: "C:/dev/other" }).map(({ file }) => file.path), ["C:/dev/other/README.md"]);
  // On a Mac or Linux a path from / is whole.
  assert.deepEqual(fileNamesIn("/home/u/a.md", { from: null, root: "/home/u", home: "" }).map(({ file, isPlaced }) => [file.path, isPlaced]), [["/home/u/a.md", true]]);
});

test("a file a tool was given is all that stands from its place on, whatever its name, and has a link only where it is there and its folder known", () => {
  const drawn = (text, path, base = BASE) => shownAs(piecesOfFile(text, "Reading ".length, fileGiven(path, base), kindAt));

  assert.equal(drawn("Reading LICENSE", "LICENSE"), "Reading [LICENSE]");
  assert.equal(drawn("Reading my notes/plan.md", "C:\\dev\\app\\my notes\\plan.md"), "Reading [my notes/plan.md]");
  assert.equal(drawn("Reading setup.exe", "C:/dev/app/setup.exe"), "Reading {setup.exe}");
  assert.equal(drawn("Reading gone.md", "C:/dev/app/gone.md"), "Reading <gone.md>");
  assert.equal(drawn("Reading //server/a.md", "//server/a.md"), "Reading <//server/a.md>");
  assert.equal(drawn("Reading README.md", "C:/dev/app/README.md", { ...BASE, from: null }), "Reading [README.md]");
  assert.equal(drawn("Reading README.md", "README.md", { ...BASE, from: null }), "Reading <README.md>");
  assert.equal(drawn("Reading README.md", "README.md", { ...BASE, from: "C:/dev/copy" }), "Reading <README.md>");
});

/** A piece as one line draws it, a name after its icon, here `#`. */
const lineOf = (text, room, base) => inOneLine(pieces(text, base), "#", room);

test("in a line of one row a name gives up the ends of its fill, then its icon, then its link and its end, as in a tool row", () => {
  const drawn = (text, room) => shownAs(lineOf(text, room).pieces).replaceAll("\u00A0", "~");

  assert.equal(drawn("see docs/plan.md", 19), "see [~#docs/plan.md~]");
  assert.equal(drawn("see docs/plan.md", 18), "see [#docs/plan.md]");
  assert.equal(drawn("see docs/plan.md", 16), "see [docs/plan.md]");
  assert.equal(drawn("see docs/plan.md", 15), "see <#docs/plan…>");
  assert.equal(drawn("see docs/plan.md", 5), "see <…>");
  assert.equal(drawn("see docs/plan.md", 4), "see…");
  // A file that runs has no link to lose, and keeps its icon and colour.
  assert.equal(drawn("run setup.exe", 13), "run {#setup.e…}");
  // What follows a name is cut first, and what is left out always leaves its mark.
  assert.equal(drawn("README.md and more", 20), "[~#README.md~] and mo…");
  assert.equal(drawn("README.md and more", 13), "[~#README.md~]…");
  assert.equal(drawn("README.md and more", 12), "[#README.md] …");
  assert.equal(drawn("README.md and more", 9), "<#README.…>");
  assert.equal(drawn("README.md docs/plan.md", 40), "[~#README.md~] [~#docs/plan.md~]");
});

test("at every width a line of one row fits it, says where anything is left out, and links whole names alone", () => {
  const texts = ["Look at README.md first", "README.md", "run setup.exe", "setup.exe README.md docs/plan.md", "a README.md.", "src/מסמך.md ו-README.md", "日本 README.md 日本", "no name in it", ""];

  for (const text of texts) {
    for (const base of [BASE, { ...BASE, from: null }]) {
      for (let room = 0; room <= 60; room++) {
        const { pieces: drawn, cells } = lineOf(text, room, base);
        const line = textOf(drawn);
        const where = `${JSON.stringify(text)} in ${room}: ${JSON.stringify(line)}`;

        assert.ok(cells <= room && cells === cellsOf(line), where);
        const bare = line.replace(/[#\u00A0]/g, "");
        assert.ok(bare === text || (bare.endsWith("…") && text.startsWith(bare.slice(0, -1))) || (room === 0 && line === ""), where);

        for (const piece of drawn.filter(({ kind }) => kind === "link")) {
          assert.equal(kindAt(`${ROOT}/${piece.text.replace(/[#\u00A0]/g, "")}`), "link", where);
        }
      }
    }
  }
});

const textOf = (found) => found.map(({ text }) => text).join("");

/**
 * The words on each row Claude Code breaks a text into in `room` cells, whatever blanks stand at its ends: a blank past a full
 * row begins the next one, where it is not drawn.
 */
const rowsIn = (text, room) => text.split("\n").flatMap((line) => wrapped(line, room).map((row) => row.trim()));
const bare = (rows) => rows.map((row) => row.replace(/[#\u00A0]/g, ""));

/** What `inItsRows` is held to on any text: names beside each other, at a row's end, before a full row, and longer than one. */
const ROWS = [
  "/export README.md", "/export README.md, docs/plan.md", "/export setup.exe README.md docs/plan.md", "README.md the_docs docs/plan.md", "README.md\ndocs/plan.md and setup.exe",
  "Conversation exported to: C:\\dev\\app\\plugin\\hooks\\links.tsx", "\"my notes/plan.md\" docs/plan.md", `${"x".repeat(30)} README.md docs/plan.md`, "src/מסמך.md ו-README.md", "日本 README.md 日本 docs/plan.md",
  "README.md docs/plan.md ab cd README.md ef gh setup.exe ij README.md, README.md", "README.md  docs/plan.md ", "no name in it", "",
  // A prompt, an answer and a notice, as each is handed over.
  "Look at README.md.\n\n  1. First @docs/plan.md, then run setup.exe\n  2. And \"my notes/plan.md\" too\n", "תסתכל על README.md ואז על src/מסמך.md בבקשה",
  "· Keep README.md and docs/plan.md? → Yes, but not setup.exe\n· What then? → docs/plan.md", "Agent \"Fix README.md links\" finished · 1h 22m 57s",
];

test("at every width a text with names keeps its rows, and a name goes without its icon or its blanks only where they would change one", () => {
  for (const text of ROWS) {
    const all = pieces(text);

    for (let room = 1; room <= 70; room++) {
      const drawn = inItsRows(all, "#\u00A0", room);
      const where = `${JSON.stringify(text)} in ${room}: ${JSON.stringify(shownAs(drawn))}`;
      const rows = rowsIn(text, room);
      /** Whether the text keeps its rows with the piece at `i` drawn as `name`, all of it on one. */
      const keeps = (i, name) => {
        const tried = textOf(drawn.with(i, { ...drawn[i], text: name }));
        return isDeepStrictEqual(bare(rowsIn(tried, room)), rows) && tried.split("\n").some((line) => wrapped(line, room).some((row) => row.includes(name)));
      };

      assert.deepEqual(bare(rowsIn(textOf(drawn), room)), rows, where);
      // No name loses its link, its colour or a word.
      assert.deepEqual(drawn.map(({ kind, href }) => [kind, href]), all.map(({ kind, href }) => [kind, href]), where);
      assert.deepEqual(bare(drawn.map(({ text: each }) => each)), all.map(({ text: each }) => each), where);

      for (const [i, { kind, text: name }] of drawn.entries()) {
        const own = all[i].text;
        assert.ok(kind === "text" ? name === own : [own, `#\u00A0${own}`, ...(kind === "link" ? [`\u00A0#\u00A0${own}\u00A0`] : [])].includes(name), where);

        if (kind !== "text" && isFree(text, room, textOf(all.slice(0, i)).length, own)) {
          assert.ok(name !== own || !keeps(i, `#\u00A0${own}`), `${where}, room for the icon of ${own}`);
          assert.ok(kind !== "link" || name !== `#\u00A0${own}` || !keeps(i, `\u00A0${name}\u00A0`), `${where}, room for the blanks of ${own}`);
        }
      }
    }
  }
});

test("a line with a tab or a character no one sees has names in their look where it keeps its rows whatever cells those take", () => {
  const drawn = (text, room) => shownAs(inItsRows(pieces(text), "#\u00A0", room)).replaceAll("\u00A0", "~");

  // Two rows, the name on the last, which has the room; and the name on the first, full to its end with 8 cells for the tab.
  assert.equal(drawn("col\tvalue and a long text that goes on over the first row, then docs/plan.md", 50), "col\tvalue and a long text that goes on over the first row, then [~#~docs/plan.md~]");
  assert.equal(drawn("col\tvalue and a long text that goes README.md over the first row", 50), "col\tvalue and a long text that goes [README.md] over the first row");
  // 8 cells for the tab, 13 for the words, 4 for the look.
  assert.equal(drawn("\tsee README.md", 25), "\tsee [~#~README.md~]");
  assert.equal(drawn("\tsee README.md", 24), "\tsee [#~README.md]");
  assert.equal(drawn("\tsee README.md", 23), "\tsee [#~README.md]");
  assert.equal(drawn("\tsee README.md", 22), "\tsee [README.md]");
  // Two rows with 8 cells for the tab, the name on the second, and one of 13 with none. Each other line has its own rows.
  assert.equal(drawn("\tsee README.md\nREADME.md", 15), "\tsee [#~README.md]\n[~#~README.md~]");
  // `<U+200F>`, as Claude Code may spell it out.
  assert.equal(drawn("\u200F README.md", 22), "\u200F [~#~README.md~]");
  assert.equal(drawn("\u200F README.md", 21), "\u200F [#~README.md]");

  const WORDS = ["README.md", "README.md", "docs/plan.md", "setup.exe", "\"my notes/plan.md\"", "a", "word", "longer-words", "x".repeat(25), "日本", "\u200F", "-"];
  const random = randomFrom(139);
  const line = () => Array.from({ length: 2 + random(14) }, () => `${WORDS[random(WORDS.length)]}${random(3) === 0 ? "\t" : " "}`).join("");

  for (const text of [
    "\tsee README.md", "README.md\tx docs/plan.md", "a\tb\tREADME.md\tsetup.exe\tc", "\t\tREADME.md", "  README.md \t docs/plan.md word\t", "\u200F README.md, docs/plan.md and \u200F\tsetup.exe",
    "col\tvalue and a long text that goes on over the first row, then docs/plan.md", ...Array.from({ length: 200 }, () => `${line()}\t`),
  ]) {
    for (let room = 1 + random(4); room <= 70; room += 4) {
      const all = pieces(text);
      const found = inItsRows(all, "#\u00A0", room);
      const where = `${JSON.stringify(text)} in ${room}: ${JSON.stringify(shownAs(found))}`;
      /** Whether `tried` has the rows of the plain text, whatever the cells. */
      const keeps = (tried) => READINGS.every((read) => isDeepStrictEqual(wordsOn(read(textOf(tried)), room), wordsOn(read(text), room)));

      assert.ok(keeps(found), where);

      for (const [i, { kind, text: name }] of found.entries()) {
        const own = all[i].text;
        // What it would have next, its own blanks as part of one word, as a name on two rows has no look.
        const next = name === own ? `#\u00A0${own}` : `\u00A0${name}\u00A0`;
        const isWhole = kind === "text" || (kind === "link" ? name.endsWith("\u00A0") : name !== own);
        assert.ok(isWhole || !keeps(found.with(i, { ...found[i], text: next.replaceAll(" ", "\u00A0") })), `${where}, room for more of ${own}`);
      }
    }
  }
});

/**
 * A line as each reading of what is not known has it: a tab to the next multiple of 8 cells, as Claude Code draws a prompt's
 * (2.1.358, observed: agent-wiki shared/notes/claude-code/
 * 2026-12-31-control-characters-in-prompts-replies-and-rows-2.1.358.md), or in no cell, and a character no one sees as its code
 * or in none.
 */
const READINGS = ["<U+200F>", ""].flatMap((code) => [expanded, (line) => line.replaceAll("\t", "")].map((tabs) => (line) => tabs(line.replaceAll("\u200F", code))));

/** `line` with the blanks each tab in it leads over. */
function expanded(line) {
  return line.split("\t").reduce((before, after) => `${before}${" ".repeat(8 - (cellsOf(before) % 8))}${after}`);
}

/** What stands on each row of a line but blanks and a name's look. */
const wordsOn = (line, room) => wrapped(line, room).map((row) => row.replace(/[ #\u00A0]/g, ""));

/**
 * Whether the name `own` at `at` is whole on a row that may take more: not one that ends within a word, where that is cut would
 * move, nor one that ends in two blanks, as where those go was not seen.
 */
function isFree(text, room, at, own) {
  let start = 0;

  for (const line of text.split("\n")) {
    const rows = wrapped(line, room);

    for (const [i, row] of rows.entries()) {
      if (at >= start && at + own.length <= start + row.length) return !row.endsWith("  ") && (i === rows.length - 1 || row.endsWith(" ") || rows[i + 1].startsWith(" "));
      start += row.length;
    }

    start++;
  }

  return false;
}

test("a text asks for 200 files at most, always the same ones, and one named again is no other", () => {
  const paths = Array.from({ length: 300 }, (_, i) => `src/file${i}.ts`);
  const asked = new Set(fileNamesIn(paths.join(" "), BASE).map(({ file }) => file.path));

  assert.deepEqual([...asked], paths.slice(0, 200).map((path) => `${ROOT}/${path}`));
  assert.equal(marked(`${"README.md ".repeat(300)}docs/plan.md`), `${"[README.md] ".repeat(300)}[docs/plan.md]`);
});

test("a long text is read at once, whatever is in it", () => {
  const word = "a".repeat(100_000);
  const texts = {
    "2,000 lines": "Look at README.md first, then at \"my notes/plan.md\" and what else is there.\n".repeat(2000),
    "a word of 100,000 characters": `${word} README.md`,
    "a path of 100,000 characters": `${"a/".repeat(50_000)}a.md README.md`,
    "300 paths": Array.from({ length: 300 }, (_, i) => `src/file${i}.ts`).join(" "),
    // What each rule could take the longest for.
    "full stops": `${".".repeat(4000)}x `.repeat(25),
    "underscores and brackets": `${"_(".repeat(2000)}a.md${")_".repeat(40)} `.repeat(25),
    "brackets at the end": `a.md${")".repeat(4000)} `.repeat(25),
    "strikes and an 's": `${"~~".repeat(1000)}x${"'s".repeat(1000)}x `.repeat(25),
    "quotes": "'a \"b `c ".repeat(12_000),
    "quotes with no blank": "'a\"b`c".repeat(17_000),
    "one quote a line": "\"my notes\n".repeat(10_000),
    "a line's colons": `${"a:1".repeat(1300)} `.repeat(25),
  };

  for (const [what, text] of Object.entries(texts)) {
    const start = performance.now();
    const all = pieces(text);
    const took = performance.now() - start;

    assert.equal(textOf(all), text, what);
    // At most 50 ms on the owner's PC (2026-12-31); one read again from each of its characters takes over a second.
    assert.ok(took < 600, `${what}: ${Math.round(took)} ms`);
  }
});

test("a long text with a name is laid in its rows at once, in any script, as at each step of a scroll", () => {
  const name = { kind: "link", text: "README.md", href: "file:///a" };

  for (const text of ["word ".repeat(19_000), "a".repeat(95_000), "שלום ".repeat(19_000), "ש".repeat(95_000), "日".repeat(95_000), `${"日本 ".repeat(25)}\n`.repeat(1200)]) {
    const start = performance.now();
    const drawn = inItsRows([{ kind: "text", text: `${text} ` }, name], "#\u00A0", 300);
    const took = performance.now() - start;

    assert.equal(drawn[1].text, "\u00A0#\u00A0README.md\u00A0");
    // At most 50 ms on the owner's PC (2027-01-01); a row counted again at each of its characters takes near a second.
    assert.ok(took < 300, `${text.slice(0, 5)}: ${Math.round(took)} ms`);
  }

  // Of lines with tabs, whose names are tried: a pasted log of 2,000 lines, and one line of 6,000 names, which have no room, and
  // would take a minute if all were tried. The line after it has its look all the same.
  const word = { kind: "text", text: "12:00:01\tread " };
  const names = (times, between) => Array.from({ length: times }, () => [name, { kind: "text", text: between }]).flat();

  for (const all of [names(2000, " and more of it\n12:00:01\tread "), names(6000, " "), names(6000, "\t"), names(6000, ",")]) {
    const start = performance.now();
    const drawn = inItsRows([word, ...all, { kind: "text", text: "\n\t" }, name], "#\u00A0", 126);
    const took = performance.now() - start;

    assert.equal(drawn.at(-1).text, "\u00A0#\u00A0README.md\u00A0");
    // At most 200 ms there.
    assert.ok(took < 1000, `${all.length} pieces with ${JSON.stringify(all[1].text)}: ${Math.round(took)} ms`);
  }
});

test("a text drawn again, as at each step of a scroll, is not read again, and from another folder it is", () => {
  const text = "README.md\n".repeat(2000);
  const at = (from) => fileNamesIn(text, { ...BASE, from });

  assert.equal(at(ROOT), at(ROOT));
  assert.deepEqual([at(ROOT).length, at(null).length, at("").length], [2000, 2000, 0]);
  assert.deepEqual([at(ROOT)[0].isPlaced, at(null)[0].isPlaced], [true, false]);
  assert.equal(at("D:/copy")[0].file.path, "D:/copy/README.md");
});

test("whatever a text holds, its pieces are all of it in order, and each name is one by its own words", () => {
  const WORDS = [...Object.keys(THERE), "gone.md", "~/todo.md", "D:/old/a.md", "docs/", "https://x.com/README.md", "word", "שלום", "@", "\"", "'", "`", "(", ")", ".", ",", ":12", "#L3", "_", "**", " ", " ", " ", "\n", "\t", "\u001b"];
  const random = randomFrom(1);

  for (let i = 0; i < 5000; i++) {
    const text = Array.from({ length: 1 + random(12) }, () => WORDS[random(WORDS.length)]).join("");
    const all = pieces(text);

    assert.equal(textOf(all), text);

    for (const piece of all.filter(({ kind }) => kind !== "text")) {
      const path = piece.text.replace(/(?::\d+|#L\d+)+$/, "").replace(/^~/, "C:/Users/me");
      assert.ok(kindAt(/^[A-Z]:/.test(path) ? path : `${ROOT}/${path}`) === piece.kind, `${JSON.stringify(text)}: ${piece.text}`);
    }
  }
});
