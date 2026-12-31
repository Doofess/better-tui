// The names of files in a plain text (plugin/hooks/names.ts, Doofess/better-tui#128), a prompt first of all: which words
// are one, what stays text, and how many files a text may ask for. What a name looks like, and when its file is looked up,
// is plugin/tests/cards.test.tsx's.
import assert from "node:assert/strict";
import { test } from "node:test";
import { hooksOf } from "./plugin-source.mjs";
import { randomFrom } from "./reply-cases.mjs";

const { fileNamesIn, piecesOf } = await import(new URL("names.ts", hooksOf()).href);

const ROOT = "C:/dev/app";
const BASE = { from: ROOT, root: ROOT, home: "C:/Users/me" };
/** What is there: a file a click opens, or one it would run. */
const THERE = {
  "README.md": "link", "plugin/hooks/links.tsx": "link", "docs/plan.md": "link", "my notes/plan.md": "link", "Q3, final (1).md": "link",
  "types/node.ts": "link", "@scope/index.ts": "link", "_draft.md": "link", "LICENSE": "link", "src/מסמך.md": "link", "דוח סופי.md": "link", "דוח.md": "link", "setup.exe": "runs",
};
const kindAt = (path) => (path === "C:/Users/me/todo.md" || path === "D:/old/a.md" ? "link" : THERE[path.replace(`${ROOT}/`, "")]);

const pieces = (text, base = BASE) => piecesOf(text, fileNamesIn(text, base), kindAt);

/** A text with each name in it marked: `[README.md]` a link, `{setup.exe}` a file that runs. */
const marked = (text, base) => pieces(text, base).map((piece) => (piece.kind === "link" ? `[${piece.text}]` : piece.kind === "runs" ? `{${piece.text}}` : piece.text)).join("");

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

test("a caller that does not know where a relative path starts gets none, and still a whole path", () => {
  const nowhere = { ...BASE, from: null };

  assert.equal(
    marked("README.md @docs/plan.md C:/dev/app/README.md ~/todo.md /dev/app/README.md ../app/README.md", nowhere),
    "README.md @docs/plan.md [C:/dev/app/README.md] [~/todo.md] [/dev/app/README.md] ../app/README.md",
  );
  assert.deepEqual(fileNamesIn("~old/a.md", nowhere), []);
  // An agent in a folder of its own.
  assert.deepEqual(fileNamesIn("README.md", { ...BASE, from: "C:/dev/other" }).map(({ file }) => file.path), ["C:/dev/other/README.md"]);
  // On a Mac or Linux a path from / is whole.
  assert.deepEqual(fileNamesIn("a.md /home/u/a.md", { from: null, root: "/home/u", home: "" }).map(({ file }) => file.path), ["/home/u/a.md"]);
});

const textOf = (found) => found.map(({ text }) => text).join("");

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

test("a text drawn again, as at each step of a scroll, is not read again, and from another folder it is", () => {
  const text = "README.md\n".repeat(2000);
  const at = (from) => fileNamesIn(text, { ...BASE, from });

  assert.equal(at(ROOT), at(ROOT));
  assert.deepEqual([at(ROOT).length, at(null).length, at("").length], [2000, 0, 0]);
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
