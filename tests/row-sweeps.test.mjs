// The status bar's two rows at every width, held to the owner's rules (row-rules.mjs) with the plugin's own layout, in Node
// and with no session (Doofess/better-tui#90). The cases are row-cases.mjs's, chosen so that every value of one kind meets
// every value of another in each way of drawing: a value added there is swept here with no more said. That Claude Code's
// runtime draws the same rows, plugin/tests/overflow.test.tsx and bar.test.tsx show.
//
// One way of drawing: `node --test --test-name-pattern=linux tests/row-sweeps.test.mjs`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { casesFor, DRAWN, hintForms, hintLines } from "./row-cases.mjs";
import { alwaysCache, cacheLast, greyTail, hintsLast, linedUp, modelFirst, planMeters, readerOf, rowAt, shortNames, TAIL_LINES, topRow, wholeRow, wordLast } from "./row-rules.mjs";
import { cellsIn, rowsAt, textOf } from "./rows.mjs";

const { barOf, rowOf, lineOf, tailOf } = await rowsAt();

/**
 * Two icons of each set and the cells after each: the shield, as the row opens in a mode that has one, and the web icon a linked
 * PR badge opens with, whose cells never break (Doofess/better-tui#143).
 */
const ICONS = {
  nerd: { shield: "\u{F0BC5} ", web: "\u{F08E}\u00A0" },
  symbols: { shield: "⛊ ", web: "➚\u00A0" },
  linux: { shield: "♜  ", web: "➚\u00A0\u00A0" },
  vscodeWindows: { shield: "⛊  ", web: "➚\u00A0\u00A0" },
  words: { shield: "⛊ ", web: "➚\u00A0" },
};

/**
 * Faults in the rows as they are, found when these cases were first swept (Doofess/better-tui#90) and left for a ticket of
 * their own, Doofess/better-tui#87: no change of what is drawn was #90's. Each in no more than the windows it says, those of `columns` (from, to)
 * where `isIn` holds, and in some of every way of drawing in `ways`, so that one mended leaves the list.
 */
const KNOWN = [
  {
    what: "a plan meter missing where the row's front keeps the cost off the row, as the cost's cells are not counted free",
    rules: ["a plan meter missing, with a place for it", "a plan meter missing, with a place for it once the row is in line", "a plan meter missing that the whole forms have"],
    columns: [49, 58],
    isIn: ({ bar, r }) => bar.clock !== undefined && r.of("cost") === undefined,
    ways: Object.keys(DRAWN),
  },
  {
    what: "a branch with no repo before it takes its word label back while the model is off the top row, and costs the model its place",
    rules: ["a window one column wider loses the model"],
    columns: [47, 47],
    isIn: ({ one, bar }) => one.says.repo === undefined && /^B\S* →/.test(bar.text),
    ways: ["linux"],
  },
  {
    what: "a cut branch of wide characters takes one more back, two cells for one column, and costs the model its place",
    rules: ["a window one column wider loses the model"],
    columns: [44, 62],
    isIn: ({ one, bar }) => one.names.branch === "wide" && bar.text.includes("…"),
    ways: ["nerd", "linux", "vscodeWindows", "words", "nocolour"],
  },
];

// The second row's pieces with something of theirs taken away: what a rule compares the row with.
const eachPiece = (overflow, change) => ({ ...overflow, pieces: overflow.pieces.map(change) });
const leftOut = (overflow, role) => ({ ...overflow, pieces: overflow.pieces.filter((piece) => piece.role !== role) });
/** Nothing to line up under. */
const unlined = (overflow) => ({ ...overflow, texts: [], blocks: (overflow.blocks ?? []).map(({ first }) => ({ first })) });
/** The cache meter without its word, which no row draws (Doofess/better-tui#93). */
const withoutWord = (overflow) =>
  eachPiece(overflow, (piece) => (piece.role === "cache" ? { ...piece, ...Object.fromEntries(["spans", "stacked"].map((form) => [form, piece[form].filter(({ text }) => text !== "Cache ")])) } : piece));
/** The plan meters in their whole forms alone, as the cache meter always is. */
const inWholeForms = (overflow) => eachPiece(overflow, ({ noIcon, ...piece }) => (noIcon === undefined ? piece : { ...piece, role: "cache" }));
/** One form of the model's name alone, 0 the whole. */
const inForm = (overflow, form) => eachPiece(overflow, ({ shorter = [], ...piece }) => ({ ...piece, spans: [piece.spans, ...shorter][form] ?? piece.spans }));

/** Sweeps every case of a way of drawing, from the widest window down: the faults by rule, those known, and the kinds of row met. */
function sweep(name) {
  const way = DRAWN[name];
  const [faults, known, met] = [new Map(), new Set(), new Set()];

  for (const [i, one] of casesFor(name).entries()) {
    const { says, data } = one;
    const reader = readerOf(one, way);
    const forms = hintForms(ICONS[way.set], says.repo, i);
    const lines = [...new Map(hintLines(ICONS[way.set].shield, says.repo).map((line) => [`${line.label} ${line.front}`, line]))];
    const wide = reader.bar(barOf(data, way, 500).bar);
    /** The window one column wider, by the hint line. */
    const wider = new Map();

    // A long branch and a repo in its longest form still give way to each other past 160 columns.
    for (let columns = 200; columns >= 12; columns--) {
      const { bar: text, overflow } = barOf(data, way, columns);
      const bar = reader.bar(text);
      const faultAt = (r, row) => (rule, ...details) => {
        const fault = KNOWN.find(({ rules, columns: [from, to], isIn }) => rules.includes(rule) && columns >= from && columns <= to && isIn({ one, bar, r }));
        if (fault !== undefined) known.add(fault);
        else faults.set(rule, [...(faults.get(rule) ?? []), [`${one.name}, at ${columns} columns`, text, row, ...details].join("\n")]);
      };
      const seen = { reader, bar, met: (kind) => met.add(kind) };

      const movedIn = ({ pieces }) => pieces.map(({ role, spans, time }) => `${role} ${textOf(spans)} ${textOf(time?.spans ?? [])}`);
      const untimed = (end) => {
        const without = barOf({ ...data, startedAt: undefined }, way, columns - end);
        return { text: without.bar, moved: movedIn(without.overflow) };
      };
      topRow({ ...seen, set: way.set, branch: says.branch, repo: says.repo, columns, wide, moved: movedIn(overflow), untimed, fault: faultAt(undefined, "") });

      // Narrower than any mode's label and a row's front there is no second row to speak of.
      if (columns < 24) continue;

      const uncachedBar = says.cache && barOf({ ...data, cache: undefined }, way, columns);
      const [plainPieces, uncachedPieces, wordlessPieces] = [unlined(overflow), uncachedBar?.overflow, withoutWord(overflow)];
      if (uncachedBar !== undefined && uncachedBar.bar !== text) faultAt(undefined, "")("the top row: not the one without a cache", uncachedBar.bar);

      for (const [at, line] of lines) {
        // Rows of one text are read once, as most of a window's are alike.
        const read = new Map();
        const rowIn = (pieces) => {
          const { row } = rowOf(pieces, line, columns);
          if (!read.has(row)) read.set(row, rowAt(reader, bar, line, columns, row));
          return read.get(row);
        };
        const r = rowIn(overflow);
        const fault = faultAt(r, `${" ".repeat(line.label)}${r.row}`);
        const rows = { ...seen, r, fault, plain: rowIn(plainPieces), rowWithout: (role) => rowIn(leftOut(overflow, role)) };

        wholeRow(rows);
        alwaysCache(r.row, fault);
        if (says.cache !== undefined) wordLast({ ...rows, wordless: rowIn(wordlessPieces), kind: "the row" });
        planMeters({ ...rows, whole: rowIn(inWholeForms(plainPieces)) });
        modelFirst(rows);
        linedUp(rows);
        if (says.cache !== undefined) cacheLast({ ...rows, uncached: rowIn(uncachedPieces), mayGo: ["effort"] });
        if (says.model.length > 1) shortNames({ ...rows, inForms: says.model.map((_, form) => rowIn(inForm(overflow, form))) });

        // A window one column wider never loses the model (the live check of dd01a2b), but below 40 columns, or at 40 with no
        // colour, where the session time comes back to the bar: the cost under it has its place before any other piece
        // (Doofess/better-tui#73).
        const before = wider.get(at);
        const isTimeBack = columns + 1 < (way.isColoured ? 40 : 41) && !bar.has.has("time") && before?.bar.has.has("time");
        if (before !== undefined && r.has("model") && !before.r.has("model") && !isTimeBack) before.fault("a window one column wider loses the model", `${text}\n${r.row}`);
        wider.set(at, { bar, r, fault });
      }

      for (const form of forms) {
        const r = rowAt(reader, bar, form, columns, rowOf(overflow, form, columns).row);
        const line = lineOf(overflow, { ...form, set: way.set }, columns);
        const fault = faultAt(r, `${" ".repeat(form.label)}${r.row}\n${form.mode}, ${form.hint}`);
        alwaysCache(line.row, fault);
        hintsLast({ ...seen, r, line, form, fault });
      }

      for (const { label, hint } of TAIL_LINES) {
        const [tail, wordless, uncached] = [overflow, wordlessPieces, uncachedPieces].map((pieces) => pieces && tailOf(pieces, label, hint, columns));
        const fault = faultAt(undefined, tail);
        const r = tailRow(reader, bar, tail);
        greyTail({ ...seen, tail, hintCells: label + cellsIn(hint), columns, fault });
        alwaysCache(tail, fault);
        if (says.cache !== undefined) wordLast({ ...seen, r, wordless: tailRow(reader, bar, wordless), kind: "the tail", fault });
        // In the grey tail the cost drops first (the lead's message of 2026-12-26), so it may go there too.
        if (says.cache !== undefined) cacheLast({ ...seen, r, uncached: tailRow(reader, bar, uncached), mayGo: ["effort", "cost"], fault });
        if (says.model.length > 1) shortNames({ ...seen, r, inForms: says.model.map((_, form) => tailRow(reader, bar, tailOf(inForm(overflow, form), label, hint, columns))), fault });
      }
    }
  }

  return { faults, known, met };
}

/** The grey tail as the rules read a row, as far as they are the same. */
function tailRow(reader, bar, row) {
  const pieces = reader.pieces(row);
  const of = (role) => pieces.find((piece) => piece.role === role);
  return { row, pieces, of, has: (role) => bar.has.has(role) || of(role) !== undefined };
}

/** What every sweep meets, so that none passes by meeting no row a rule is about. */
const MET = [
  "the time, the branch, limit", "the time, the branch, tokens", "the time, the branch, blocks", "the branch, tokens", "the branch, blocks", "tokens", "the whole repo", "the repo's name", "the last form of the repo", "no repo",
  "no cache meter", "the cache meter without blocks", "the cache meter under blocks, with its time", "the cache meter under blocks, with no time", "the cache meter missing", "the time of the cache meter missing", "the cache meter beside the others",
  "no plan meter", "a plan meter under blocks", "a plan meter without blocks", "a plan meter without its icon", "a plan meter without its time", "a plan meter missing", "the time of a plan meter missing", "two plan meters", "one plan meter beside the cache meter", "the place under the context meter empty",
  "two plan meters beside the model", "no model", "the model missing", "the model under the amount", "the model where it has room", "form 0", "form 1", "form 2", "the effort", "two cells before the cost", "more in line than before",
  "5H lined up", "7D lined up", "cache lined up", "model lined up", "effort lined up",
  "the row: the word costs the cache meter nothing", "the row: the word costs the cache meter its time", "the row: the word costs the cache meter its blocks", "the row: the word costs the cache meter its place",
  "the tail: the word costs the cache meter nothing", "the tail: the word costs the cache meter its time", "the tail: the word costs the cache meter its place",
  "the cache meter missing, the tail", "the tail without the model", "a plan meter missing, the tail",
  "the waiting count", "no waiting count, for want of room", "no waiting count, for a piece on neither row", "a part the plugin does not know", "no piece beside a hint", "the hints beside a $ 0.00 alone",
  "a linked PR badge with its blanks", "a linked PR badge without its blanks", "a PR badge that is no link",
];
/** With no colour the context meter says its percentage, not its amount, right after its blocks, so the cache meter's lines up with none. */
const MET_IN_COLOUR = ["the cache meter's 2 cells lined up", "the cache meter's 3 cells lined up", "the cache meter's 4 cells lined up", "the cache meter's percentage with no room to line up"];
/** Met in the cases of every way of drawing but the Nerd Font's; a row of those is spelled out in row-examples.test.mjs, at 99 columns. */
const MET_BUT_IN_NERD = ["a plan meter with its icon under other blocks"];

for (const name of Object.keys(DRAWN)) {
  test(`${name}: at every width the two rows and the grey tail keep the owner's rules`, () => {
    const { faults, known, met } = sweep(name);

    assert.deepEqual([...faults].map(([rule, windows]) => `${rule}: ${windows.length} rows, first\n${windows.slice(0, 2).join("\n")}`), []);
    assert.deepEqual([...MET, ...(DRAWN[name].isColoured ? MET_IN_COLOUR : []), ...(name === "nerd" ? [] : MET_BUT_IN_NERD)].filter((kind) => !met.has(kind)), [], "the kinds of row not met");
    assert.deepEqual([...known].map(({ what }) => what).sort(), KNOWN.filter(({ ways }) => ways.includes(name)).map(({ what }) => what).sort(), "the known faults");
  });
}
