// The status bar's two rows drawn in Node, outside Claude Code (Doofess/better-tui#90): the plugin's own layout, loaded
// from its TypeScript in this checkout, another folder or any commit. `scripts/rows.mjs` draws and compares rows with it,
// and the sweeps of the second row (row-*.test.mjs) hold them to the owner's rules.
import { registerHooks } from "node:module";
import { hooksOf, isThere, sourceAt } from "./plugin-source.mjs";

/**
 * The row code of a version before Doofess/better-tui#90, and the hint's of one before Doofess/better-tui#92, where they
 * stood in `register.tsx` among hooks that need Claude Code: that part of the file alone, with what it uses of `bar.ts`.
 */
function rowsOfRegister(source) {
  const [from, to] = ["const LABEL_CELLS", "async function noGlyphsIn("].map((mark) => source.indexOf(mark));
  const rows = source.slice(from, to);
  if (from < 0 || !rows.includes("const withoutHints = ")) throw new Error("no second row's layout in plugin/hooks/register.tsx");
  return `import * as bar from './bar'\nconst { BLOCKS, cellsOf, MARGIN, SEPARATOR, toBlock, widthOf, withName, withTime } = bar\n${rows}\nexport { withoutHints }`;
}

/**
 * The hint line as `hintLine` of `hint.ts` gives it, for a version before Doofess/better-tui#92, which chose it in its hook:
 * the same choice, spelled again here, as nothing of a hook can be loaded without Claude Code.
 */
const hintLineBefore = ({ placeRow, fitPieces, withoutHints, hintPieces }) => (record, hint, shield, columns) => {
  const kept = withoutHints(hint);
  const withTail = () => ({ tail: fitPieces(record.pieces, HINT_X + record.label + (hint === "" ? 0 : cellsIn(hint) + 3), columns - 3) });
  if (kept === null && !/^(?:\? for shortcuts|\(shift\+tab to cycle\))/.test(hint)) return withTail();

  const rowAfter = (after) => {
    const cells = cellsIn(after === "" ? shield.text : `${shield.text}${shield.after}${after}`);
    return { after, cells, placed: placeRow(record, cells, columns) };
  };
  const without = rowAfter(kept ?? hint);
  const zero = record.pieces.find(({ isZero }) => isZero)?.spans;
  const whole = without.placed?.every(({ spans }) => spans === zero) ? rowAfter(hint) : { placed: null };
  const { after, cells, placed } = whole.placed === null ? without : whole;
  if (placed === null) return kept === hint ? withTail() : { tail: "" };
  return { parts: [{ kind: "text", text: `${shield.text}${after === "" ? "" : shield.after}` }, ...hintPieces(after)], cells, placed };
};

registerHooks({
  load(href, context, next) {
    return href.endsWith("?rows") ? { format: "module-typescript", source: rowsOfRegister(sourceAt(new URL(href)) ?? ""), shortCircuit: true } : next(href, context);
  },
});

/** What takes two cells of the texts drawn here: ☰, ☷ and a Chinese character. */
export const WIDE = /[☰☷\u4E00-\u9FFF]/;

/**
 * The cells of a text as Claude Code counts them, two for a wide character (`WIDE`) and one for any other. A count of its
 * own, never the plugin's, as the sweeps hold the plugin's to it.
 */
export const cellsIn = (text) => {
  const cells = [...text];
  return WIDE.test(text) ? cells.length + cells.filter((character) => WIDE.test(character)).length : cells.length;
};

export const textOf = (spans) => spans.map(({ text }) => text).join("");

/** Screen column where Claude Code starts both rows, and the cells it keeps around them (measured on 2.1.310 and 2.1.358). */
export const HINT_X = 2;
export const MARGIN = 4;

/** A part of a hint the plugin does not know. */
export const UNKNOWN = "◉ cloud";

/** The hint while a pill is selected with ↓, whose line stays Claude Code's, with the pieces in its own grey tail. */
export const SELECTED = "1 shell · enter to view tasks";

/**
 * A version's two rows. `barOf` lays the top row out for a window of `columns`, in the icon set `set`, in colour or not:
 * its text, and the second row's pieces (`overflow`), which `rowOf` draws behind a mode label of `label` cells and the
 * row's own `front`, `placed` its pieces (null: no piece has a place), and `tailOf` in the grey tail after `hint`.
 *
 * `lineOf` is the hint line as the plugin draws it for Claude Code's `hint` whole: the plugin's own row, with what it opens
 * with (`front`) and its pieces (`placed`), or Claude Code's line, `front` all of it, with its `tail`.
 */
export async function rowsAt(at) {
  const hooks = hooksOf(at);
  const [row, line] = ["row.ts", "hint.ts"].map((file) => new URL(file, hooks));
  const before = new URL("register.tsx?rows", hooks);
  const [bar, colour, icons, second, hints] = await Promise.all([...["bar.ts", "colour.ts", "icons.ts"].map((file) => new URL(file, hooks)), isThere(row) ? row : before, isThere(line) ? line : before].map((url) => import(url)));
  const inks = { true: bar.barInk(colour.palette(colour.REFERENCE), colour.tracks(colour.REFERENCE)), false: { tracks: {} } };
  const hintLine = hints.hintLine ?? hintLineBefore({ ...hints, ...second });
  const after = (front, placed) => placed.reduce((row, piece) => `${row}${" ".repeat(Math.max(0, piece.col - cellsIn(row)))}${textOf(piece.spans)}`, front);

  return {
    ...bar,
    ...icons,
    placeRow: second.placeRow,
    fitPieces: second.fitPieces,
    barOf(data, { set, isColoured = true }, columns) {
      const { line, overflow } = bar.layout(data, inks[isColoured], set, columns - MARGIN);
      return { bar: textOf(line), line, overflow };
    },
    rowOf(overflow, { label, front }, columns) {
      const placed = second.placeRow({ ...overflow, label }, cellsIn(front), columns);
      return { row: after(front, placed ?? []), placed };
    },
    lineOf(overflow, { label, hint, set }, columns) {
      const shield = label > 0 && hint.startsWith("(shift+tab to cycle)") ? icons.iconAt(set, "shield") : { text: "", after: "" };
      // The web icon is a pull request's number's (Doofess/better-tui#143): a version before it takes none.
      const { parts, placed = null, tail = "" } = hintLine({ ...overflow, label }, hint, shield, columns, icons.labelIcon?.(set, "web"));
      const front = placed === null ? `${shield.text}${shield.after}${hint}` : parts.map(({ text, word, mark, number }) => text ?? `${word} ${mark}${number}`).join("");
      return { row: placed === null ? [front, tail].filter((text) => text !== "").join(" · ") : after(front, placed), front, placed, tail };
    },
    // A ` · ` stands before the tail, and Claude Code draws one whole up to the window's columns less 3 (2.1.358).
    tailOf: ({ pieces }, label, hint, columns) => second.fitPieces(pieces, HINT_X + label + cellsIn(hint) + 3, columns - 3),
  };
}
