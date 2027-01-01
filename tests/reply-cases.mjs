// The replies drawn at random (Doofess/better-tui#103), and the files, folders and systems they are drawn for. A value added
// to a list here is drawn in every place and beside every other with no more said; what a name runs or leads to is
// spelled in reply-rules.mjs, for the names of this file.
import { parseArgs } from "node:util";
import { SYSTEMS } from "./replies.mjs";

/** What a test of the drawn replies is run with: the `seed` and the `count` of them (`--seed 2 --replies 50000`), and the `options` of its own. */
export function drawAsked(own = {}) {
  const { values: options } = parseArgs({ options: { seed: { type: "string", default: "1" }, replies: { type: "string", default: "4000" }, ...own } });
  const [seed, count] = ["seed", "replies"].map((name) => {
    // `50,000` is no number, and a draw of none would pass.
    if (!/^\d+$/.test(options[name]) || (name === "replies" && Number(options[name]) === 0)) throw new Error(`--${name} "${options[name]}": a whole number`);
    return Number(options[name]);
  });
  return { seed, count, options };
}

/** The files that are there, by their path from the session's folder: some run everywhere, some on one system alone. */
export const FILES = [
  "a.ts", "src/a.ts", "x_y/b_c.ts", "docs/plan.md", "my notes/plan.md", "src/(id)/page.tsx", "LICENSE", ".gitignore",
  "setup.exe", "tools/disk.img", "tools/patch.msu", "run.py", "src/app.js", "python3.12", "bin/tool",
];
/** The folders, one named as a script is. */
export const FOLDERS = ["src", "bin", "docs", "vendor/next.js"];

/** What each system has at a path, and which scripts open in an editor there: on Windows `.js`, on a Mac none is known to. */
const drawnOn = (system) => {
  const placed = (paths) => new Set(paths.map((path) => `${system.root}/${path}`));
  const [files, folders] = [placed(FILES), placed(FOLDERS)];
  return { ...system, editors: [".js"], whatIsAt: (path) => (files.has(path) ? "file" : folders.has(path) ? "folder" : "none") };
};

export const WORLDS = { windows: drawnOn(SYSTEMS.windows), mac: drawnOn(SYSTEMS.mac) };

/** Files that open and files that run, as a reply writes them; the blank of `my notes` ends an address in a link. */
const OPENS = ["a.ts", "src/a.ts", "x_y/b_c.ts", "docs/plan.md", "./src/a.ts", "src\\a.ts", "src/a.ts:12", "a.ts#L3-L9", "gone.ts", "~/notes.md", "C:/dev/app/src/a.ts", "file:///C:/dev/app/src/a.ts", "file:///Users/me/app/src/a.ts"];
const MAY_RUN = [
  "setup.exe", "./setup.exe", "tools/disk.img", "tools/patch.msu", "run.py", "run.py:3", "run.py:3-5", "src/app.js", "python3.12", "LICENSE", "bin/tool", "gone.exe", "SETUP.EXE", "setup.exe?x=1", "setup.exe#top", "docs/../setup.exe",
  "C:/dev/app/setup.exe", "file:///C:/dev/app/setup.exe", "file:///Users/me/app/run.py", "file:///C:/dev/app/run.py:3", "//server/share/a.ts", "file://server/share/setup.exe",
];
/** What leads to no file: pages, sites with no `https://`, a mail address, folders and places in a page. */
const ELSEWHERE = [
  "https://x.com/a", "https://x.com/b_c?d=e&f=~g", "https://github.com/o/r/issues/5", "https://x.com/Bar_(unit)", "http://localhost:3000/a", "https://x.com/setup.exe", "HTTPS://X.com/run.py",
  "example.com", "www.example.com/a?b", "example.org/x", "mailto:a@example.com", "vendor/next.js/", "vendor/next.js", "src", "bin", "#install", "docs/plan.md#install.sh",
];
/** What a link's target can hold and a word of text cannot: blanks, written both ways, and brackets. */
const TARGETS_ONLY = ["my%20notes/plan.md", "<my notes/plan.md>", "src/(id)/page.tsx", "src/%28id%29/page.tsx", "<setup.exe>", "tools%2Fdisk.img", "setup%2Eexe"];

const LABELS = ["the file", "docs", "installer", "x", "**bold** x", "`code` x", "a \\] b", "a [b] c", "see docs/plan.md", "a.ts", "`a.ts`", "setup.exe", "`setup.exe`", "old.ts", "1", "see file:///C:/dev/app/setup.exe now", "two\nlines", "https://x.com/a", "example.com", "![i](a.ts)", "<run.py:3>", "see <run.py:3> and `c`", "<a.ts:3> x", "a <file:///C:/dev/app/setup.exe> b", "**[x](setup.exe)**", "see _[x](a.ts)_", ""];
/** The names definitions go by; a reply uses few, so that one is often defined, twice at times, and as often not. */
const NAMES = ["docs", "installer", "1", "^1", "Two  Words", "a.ts"];

const WORDS = ["see", "word", "and", "Done", "a", "I'm", "5 min", "e.g.", "2 < 3", "a & b", "&amp;", "x@example.com", "1.2.3", "*", "_", "~", "|", "!", "\\", "[", "]", "(", ")"];
/** What stands between two pieces of a line, a blank far the likeliest, and what may stand right before a bracket besides. */
const GAPS = [" ", " ", " ", " ", " ", " ", " ", " ", " ", " ", ", ", ". ", ": ", " (", ") ", "\n", "\n", "  \n", " **", "** ", " _", "_ ", " \\"];
const BEFORE_BRACKETS = ["", "\\!", " \\!", "!", "s", ","];
const TAGS = [["<b>", "</b>"], ["<kbd>", "</kbd>"], ['<a href="setup.exe">', "</a>"], ["<br>", ""], ["<!-- ", " -->"], ["<T>", ""]];
const ELEMENTS = [["<details>\n", "\n</details>"], ["<div>\n\n", "\n\n</div>"], ["<!-- ", " -->"], ["<pre>\n", "\n</pre>"]];

/** Whole numbers below `n` from `seed`, the same ones each time (mulberry32). */
export function randomFrom(seed) {
  let state = seed | 0;
  return (n) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}

// A reply is drawn as a tree, so that a failing one can be made shorter by whole parts (`shorter`): each node its `parts`,
// nodes or texts, and how they are written together.
const inLine = (parts) => ({ parts, write: (texts) => texts.join("") });
const blocks = (parts, gap = "\n\n") => ({ parts, write: (texts) => texts.join(gap) });
/** Lines behind marks: the first line's, and that of those after it, which blank lines are left without. */
const behind = (parts, first, rest) => ({ parts, write: (texts) => texts.join("\n\n").replace(/^(?=[\s\S])/, first).replace(/\n(?=[^\n])/g, `\n${rest}`) });
const around = (parts, open, close) => ({ parts, write: (texts) => `${open}${texts.join("")}${close}` });

export const textOf = (node) => (typeof node === "string" ? node : node.write(node.parts.map(textOf)));

/** The trees one step shorter than `node`: without one of its parts, with one of them alone, or with a part made shorter. */
export function* shorter(node) {
  if (typeof node === "string") return;
  for (const part of node.parts) if (typeof part !== "string") yield part;
  for (const [i, part] of node.parts.entries()) {
    yield { ...node, parts: node.parts.toSpliced(i, 1) };
    for (const less of shorter(part)) yield { ...node, parts: node.parts.with(i, less) };
  }
}

/** Reply `index` of the draw of `seed`, as a tree. Each is drawn from its own number, so one can be drawn again by itself. */
export function drawnReply(seed, index) {
  const below = randomFrom(Math.imul(seed, 0x9e3779b1) ^ Math.imul(index + 1, 0x85ebca6b));
  const one = (list) => list[below(list.length)];
  const isOnce = (n) => below(n) === 0;
  const times = (least, most, make) => Array.from({ length: least + below(most - least + 1) }, make);

  const written = () => one([OPENS, MAY_RUN, MAY_RUN, ELSEWHERE][below(4)]);
  const target = () => (isOnce(8) ? one(TARGETS_ONLY) : written());
  const label = () => (isOnce(6) ? written() : one(LABELS));

  /** A link in one of its spellings, now and then one with a known fault (KNOWN of reply-rules.mjs) or malformed. */
  const link = () => {
    const [text, to, name] = [label(), target(), one(NAMES)];
    const usual = [
      () => `[${text}](${to})`,
      () => `[${text}](${to})`,
      () => `[${text}](${to} "a title")`,
      () => `[${text}]( ${to} )`,
      () => `[${to}](${to})`,
      () => `**[${text}](${to})**`,
      () => `~~[${text}](${to})~~`,
      () => `![${text}](${to})`,
      () => `[![i](a.ts)](${to})`,
      () => `[${text}][${name}]`,
      () => `[${text}][${name}]`,
      () => `[${name}][]`,
      () => `[${name}]`,
      () => `[${name}]`,
      () => `[${name}](run as admin)`,
      () => `[${name}](see below)`,
    ];
    const odd = [
      () => `a[0][${text}](${to})`,
      () => `[[${text}](${to})](${target()})`,
      () => `![${text}][${name}]`,
      () => `[${text}](${to}`,
      () => `[${text}] (${to})`,
      () => `[${text}](${to} ${written()})`,
      () => `[${text}](<${to}>)`,
    ];
    return one(isOnce(10) ? odd : usual)();
  };
  const code = () => one([() => `\`${written()}\``, () => `\`${written()}\``, () => `\`npm run ${written()}\``, () => `\`\` ${written()} \`\``, () => `\`[${label().replaceAll("`", "")}](${target()})\``, () => `\`[${one(NAMES)}]: ${target()}\``])();
  const address = () => one([...OPENS, ...MAY_RUN, ...ELSEWHERE].filter((name) => /^(?:https?|file):/i.test(name)));
  const word = () => (isOnce(60) ? `_${address()}_` : one([written, written, () => `<${isOnce(8) ? written() : address()}>`, () => `(${written()})`, () => one(WORDS), () => one(WORDS)])());
  const piece = () => [link, link, link, code, word, word][below(6)]();
  const line = () =>
    inLine(
      times(1, 5, () => (isOnce(60) ? around([piece()], ...one(TAGS)) : piece())).flatMap((next, i) => {
        const gap = typeof next === "string" && next.startsWith("[") && isOnce(8) ? one(BEFORE_BRACKETS) : one(GAPS);
        return i === 0 ? [next] : [gap, next];
      }),
    );
  const cell = () => inLine(times(1, 2, () => [piece().replace(/\n/g, " "), " "]).flat());

  const definition = () => `[${one(NAMES)}]: ${target()}${isOnce(4) ? ' "a title"' : ""}`;
  /** What stands where a definition does and may be none: a citation, a footnote. */
  const citation = () => `[${one(NAMES)}]: ${one(["Smith et al.", "see", ""])} ${isOnce(2) ? written() : ""}`;

  const fence = () => around(times(1, 2, () => inLine([one([definition, piece, line])(), "\n"])), one(["```\n", "```md\n", "~~~\n"]), one(["```", "```", "```", "~~~"]));

  const block = (depth) => {
    const inner = () => (depth === 0 ? line() : block(depth - 1));
    return one([
      ...Array(8).fill(line),
      () => around([line()], "# ", ""),
      () => blocks(times(1, 3, definition), "\n"),
      () => blocks(times(1, 2, definition), "\n"),
      citation,
      () => blocks(times(1, 3, () => behind(times(1, 2, inner), "- ", "  ")), "\n"),
      () => blocks(times(1, 2, () => behind(times(1, 2, inner), "1. ", "   ")), "\n"),
      () => behind([...(isOnce(4) ? [fence()] : []), ...times(1, 2, () => (isOnce(3) ? inner() : line()))], "> ", "> "),
      () => blocks(["| a | b |\n|---|---|", ...times(1, 2, () => around([cell(), " | ", cell()], "| ", " |"))], "\n"),
      fence,
      () => behind([one([definition, line])()], "\n    ", "    "),
      () => around([line()], ...(isOnce(8) ? [one(ELEMENTS)[0], one(ELEMENTS)[1]] : one(ELEMENTS))),
    ])();
  };

  const reply = blocks(times(1, 3, () => block(1)), isOnce(6) ? "\n" : "\n\n");
  return isOnce(12) ? { parts: [reply], write: ([text]) => text.replaceAll("\n", "\r\n") } : reply;
}

/** What an item of a drawn list, a quote or a table says, names far the likeliest: how a text is read is `drawnReply`'s to try. */
const SAID = ["word", "`src/a.ts`", "[the file](src/a.ts:12)", "src/a.ts", "`setup.exe`", "[x](setup.exe)", "https://x.com/a", "[it](https://claude.ai/artifact/AbCdEfGhJkLmNpQrStUvWx)", "**bold**", "`code`", "see 3. and 4), `5. x`", "long enough to wrap over more than one row"];

/**
 * Reply `index` of `seed` that is a list, now and then with text around it: nested up to four deep, of any mark and number,
 * tight, loose and looser, with boxes, and with each kind of block in an item, at its start too.
 */
export function drawnList(seed, index) {
  const below = randomFrom(Math.imul(seed, 0x27d4eb2f) ^ Math.imul(index + 1, 0x165667b1));
  const one = (list) => list[below(list.length)];
  const isOnce = (n) => below(n) === 0;
  const many = (least, most, make) => Array.from({ length: least + below(most - least + 1) }, make);

  const text = () => many(1, 4, () => one(SAID)).join(" ");
  const fence = () => `\`\`\`ts\n${one(["let a = 1", "a\n\n  b", "x".repeat(60)])}\n\`\`\``;
  const heading = () => `${"#".repeat(1 + below(3))} ${text()}`;
  const odd = [fence, heading, () => `> ${text()}`, () => "---", () => `| a |\n|---|\n| ${text()} |`, () => "<div>a</div>"];

  const list = (depth) => {
    const [mark, first] = [one(["-", "-", "-", "*", ".", ".", ")"]), one([1, 1, 1, 2, 9, 26, 99, 0])];
    const gap = one(["\n", "\n", "\n\n", "\n\n", "\n\n\n", "\n  \n"]);
    const inner = () => (depth > 0 ? list(depth - 1) : text());
    const item = (_, i) => {
      const lead = /[.)]/.test(mark) ? `${first + i}${mark} ` : `${mark} `;
      const start = isOnce(20) ? "" : isOnce(12) ? one([...odd, inner])() : `${isOnce(6) ? one(["[ ] ", "[x] ", "[X] "]) : ""}${text()}`;
      const more = many(0, 2, () => `${one(["\n", "\n", "\n\n", "\n\n\n"])}${one([inner, inner, inner, text, fence, one(odd)])()}`);
      return `${lead}${[start, ...more].join("").replace(/\n(?=[^\n])/g, `\n${" ".repeat(lead.length)}`)}`.trimEnd();
    };
    return many(1, 4, item).join(gap);
  };

  return `${isOnce(3) ? `${text()}${one(["\n", "\n\n"])}` : ""}${list(3)}${isOnce(3) ? `${one(["\n\n", "\n\n\n"])}${one([text, heading])()}` : ""}`;
}

/** Reply `index` of `seed` that is a quote, now and then with text around it: of texts, lists and quotes, and now and then any other block. */
export function drawnQuote(seed, index) {
  const below = randomFrom(Math.imul(seed, 0x1b873593) ^ Math.imul(index + 1, 0xcc9e2d51));
  const one = (list) => list[below(list.length)];
  const isOnce = (n) => below(n) === 0;
  const many = (least, most, make) => Array.from({ length: least + below(most - least + 1) }, make);

  const line = () => many(1, 5, () => one(SAID)).join(isOnce(20) ? "  " : " ");
  const text = () => many(1, 3, line).join(one(["\n", "\n", "  \n", "\\\n"]));
  const items = (depth) => {
    const mark = one(["-", "-", "*", "1.", "9)"]);
    const item = (_, i) => `${/\d/.test(mark) ? `${Number.parseInt(mark) + i}${mark.at(-1)}` : mark} ${line()}${depth > 0 && isOnce(4) ? `\n${items(depth - 1).replace(/^/gm, "   ")}` : ""}`;
    return many(1, 3, item).join(isOnce(8) ? "\n\n" : "\n");
  };
  const quoted = (said) => said.replace(/^(?=([^\n]?))/gm, (_, first) => (first === "" ? one([">", "> "]) : isOnce(30) ? ">" : "> "));
  const odd = [() => `# ${line()}`, () => "```\na\n```", () => `| a |\n|---|\n| ${line()} |`, () => "---", () => ""];
  const quote = (depth) => {
    const more = () => `${one(["\n", "\n", "\n\n", "\n\n", "\n\n\n"])}${isOnce(10) ? one(odd)() : one([text, () => items(1), () => (depth > 0 ? quote(depth - 1) : text())])()}`;
    return quoted(`${isOnce(8) ? items(1) : text()}${many(0, 2, more).join("")}`);
  };

  const beside = () => one([line, line, line, () => `# ${line()}`, () => `- ${line()}`, () => "```\na\n```", () => "---"])();
  const gap = () => one(["\n", "\n\n"]);

  return `${isOnce(3) ? `${beside()}${gap()}` : ""}${quote(1)}${isOnce(3) ? `${gap()}${beside()}` : ""}`;
}

/** What a cell holds with a `|` that does not end it: in code, whatever its backticks, or after a `\`. */
const WITH_A_BAR = ["`a || b`", "`ls | wc`", "``c | `d``", "```e | f```", "`g \\| h`", "`i \\\\| j`", "a\\|b", "\\`k | l\\`", "[`m | n`](src/a.ts)", "[`o | p` q](https://x.com/a)", "[r \\| s](setup.exe)", "[`t`](setup.exe)`u|v`", "`u|v`[t\\|u](setup.exe)"];
/** What ends a cell in its middle, or takes the next one's `|` into it, as a backtick that has no end in its own. */
const ACROSS = ["exit 1 || true", "ls | wc", "[v1 | v2](https://x.com/a)", "[w1 | w2](setup.exe)", "[w3](setup.exe \"a|b\")", "[w4](<my|setup.exe>)", "[w5 | x \\| y](setup.exe)", "[`w6|x` | y](setup.exe)", "*x | y*", "z\\\\| z", "a ` b", "c `` d", "\\` e", "`f ` g ` h"];

/**
 * Reply `index` of `seed` that is a table, or looks like one, now and then with text around it: of few columns or many, aligned
 * anyhow, with wide characters, empty cells and long ones, a `|` in cells and between them (`WITH_A_BAR`, `ACROSS`), rows of
 * none, of fewer and of more cells than the head, blank ones at the end among them, and now and then another number of columns
 * under the head.
 */
export function drawnTable(seed, index) {
  const below = randomFrom(Math.imul(seed, 0x38b34ae5) ^ Math.imul(index + 1, 0xa1e38b93));
  const one = (list) => list[below(list.length)];
  const isOnce = (n) => below(n) === 0;
  const many = (least, most, make) => Array.from({ length: least + below(most - least + 1) }, make);

  // Half of them have what may make text of the whole, or an unsure one.
  const [isOdd, count] = [isOnce(2), 1 + below(isOnce(5) ? 9 : 4)];
  const word = () => (isOdd && isOnce(12) ? one(ACROSS) : isOnce(8) ? one(WITH_A_BAR) : one([...SAID, "漢字テスト", "✅ yes", "1", "12.5 MB", "`a  b`"]));
  const cell = () => (isOnce(8) ? "" : many(1, isOnce(4) ? 9 : 2, word).join(" "));
  const row = (make, length = count) => `| ${Array.from({ length }, make).join(" | ")} |`;
  const body = () => (isOnce(12) ? "|" : isOnce(10) ? row(cell, 1 + below(count)) : isOnce(10) ? `${row(cell)}${one(["|", " |", "  | |"])}` : isOdd && isOnce(8) ? `${row(cell)} ${cell()} |` : row(cell));
  const columns = isOdd && isOnce(12) ? count + one([-1, 1]) : count;
  const table = [row(cell), row(() => one(["---", "---", ":--", ":-:", "--:"]), Math.max(1, columns)), ...many(1, 4, body)].join("\n");

  return `${isOnce(3) ? `${one(SAID)}${isOdd && isOnce(4) ? "\n" : "\n\n"}` : ""}${table}${isOnce(3) ? `\n\n${one(SAID)}` : ""}`;
}

/** Links and names with a `|` of their own, and some with none, as a row of lines that only look like a table holds them. */
const IN_ROWS = [
  "[x](setup.exe)", "`setup.exe`", "[x](setup.exe \"a|b\")", "[x](setup.exe 'a | b')", "[x](setup.exe \"a \\| b\")", "[w](<my|setup.exe>)", "[w](my|setup.exe \"c|d\")", "[v | w](setup.exe)", "[v \\| w](setup.exe \"t\")", "[v | w](setup.exe \"t\")",
  "[`c | d` e](setup.exe)", "[``c`|d`` | e](setup.exe \"f|g\")", "[x_y *k* | z](setup.exe)", "_[x](setup.exe \"a|b\")_", "`u`[`v|w`](setup.exe)`z`", "[](setup.exe \"a|b\")", "[v |\nw](setup.exe)", "[x](setup.exe\n\"a|b\")",
  "file:///C:/dev/app/setup.exe|q", "see (file:///C:/dev/app/setup.exe)", "<file:///C:/dev/app/my|setup.exe>", "`run file:///C:/dev/app/setup.exe | wc`", "[file:///C:/dev/app/setup.exe | q](setup.exe)",
  "[m [n](setup.exe) o](a.ts \"p|q\")", "[[n](setup.exe)](a.ts \"p|q\")", "[m [n](a.ts) o](setup.exe \"p|q\")", "[m [n](a.ts)](setup.exe \"p|q\")", "[m | [n](setup.exe \"p|q\") o](run.py)", "[m ![n](a.ts) | o](setup.exe \"p|q\")", "[m [n](a.ts) | o](setup.exe)",
  "`src/a.ts`", "src/a.ts", "[the file](src/a.ts \"a|b\")", "[src/a.ts | b](src/a.ts)", "[`m | n`](src/a.ts)", "[p | q](https://x.com/a)", "https://x.com/a|b", "[x.com/a|b](https://x.com/a|b)", "[two\nlines](src/a.ts)", "[src/a.ts\n](src/a.ts \"a|b\")",
];
/** What opens code, a tag or a comment, and what closes it. */
const OPENERS = [["`", "`"], ["``", "``"], ["<span t=\"", "\">"], ["<!-- ", " -->"]];

/**
 * Reply `index` of `seed` that looks like a table and is most often text: rows with a cell more than the head, as often by a
 * `|` of a link or a name alone, with code, a tag or a comment now and then open from above or from the head on, closed in a
 * row, or never.
 */
export function drawnLikeTable(seed, index) {
  const below = randomFrom(Math.imul(seed, 0x2545f491) ^ Math.imul(index + 1, 0x9e3779b1));
  const one = (list) => list[below(list.length)];
  const isOnce = (n) => below(n) === 0;
  const many = (least, most, make) => Array.from({ length: least + below(most - least + 1) }, make);

  const count = 1 + below(3);
  const cell = () => one([() => one(["a", "b c", "1", ""]), () => one(IN_ROWS), () => one(IN_ROWS), () => `${one(IN_ROWS)} ${one(["d", ...IN_ROWS])}`])();
  const row = (length) => many(length, length, cell);
  const [open, close] = one(OPENERS);
  const where = one(["none", "above", "above", "head", "head"]);
  const head = many(count, count, (_, i) => (i === 0 && where === "head" ? `H ${open}x` : isOnce(8) ? cell() : `H${i}`));
  const body = many(1, 3, () => row(Math.max(1, count + one([-1, 0, 0, 0, 1]))));
  if (where !== "none" && !isOnce(4)) {
    const closed = one(body);
    const at = below(closed.length);
    closed[at] = isOnce(4) ? `${closed[at]}${close}` : `y${close} ${closed[at]}`;
  }
  const under = Array(Math.max(1, count + (isOnce(8) ? one([-1, 1]) : 0))).fill("---");
  const lines = [head, under, ...body, ...(isOnce(8) ? [under, row(count)] : [])].map((cells) => `|${cells.join("|")}|`).join("\n");

  return `${where === "above" ? `some ${open}words\n` : isOnce(6) ? "some words\n" : ""}${lines}`;
}
