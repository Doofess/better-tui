// The status bar's two rows drawn in Node, outside Claude Code (Doofess/better-tui#90): the plugin's own layout, loaded
// from its TypeScript in this checkout, another folder or any commit. `scripts/rows.mjs` draws and compares rows with it,
// and the sweeps of the second row (row-*.test.mjs) hold them to the owner's rules.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = join(import.meta.dirname, "..");

/** The scheme of a source read from a commit: `commit://<sha>/plugin/hooks/bar.ts`. */
const COMMIT = "commit:";

const showAt = (sha, path) => execFileSync("git", ["-C", ROOT, "show", `${sha}:${path}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1e8 });

const sourceAt = (url) => (url.protocol === COMMIT ? showAt(url.host, url.pathname.slice(1)) : readFileSync(url, "utf8"));

/**
 * The row code of a version before Doofess/better-tui#90, where it stood in `register.tsx` among hooks that need Claude
 * Code: that part of the file alone, with what it uses of `bar.ts`.
 */
function rowsOfRegister(source) {
  const [from, to] = ["const LABEL_CELLS", "async function noGlyphsIn("].map((mark) => source.indexOf(mark));
  if (from < 0 || to < from || !source.includes("function placeRow(")) throw new Error("no second row's layout in plugin/hooks/register.tsx");
  return `import { BLOCKS, cellsOf, MARGIN, SEPARATOR, toBlock, widthOf, withName, withTime } from './bar'\n${source.slice(from, to)}`;
}

// Node strips the types itself, but resolves no import without its extension, which is how the plugin's sources, and
// Claude Code, spell them. So the ending is added here, for the plugin's files alone.
registerHooks({
  resolve(specifier, context, next) {
    if (!/^\.\.?\//.test(specifier) || !/\/hooks\/[^/]+\.tsx?(?:\?|$)/.test(context.parentURL ?? "")) return next(specifier, context);
    return { url: new URL(/\.\w+$/.test(specifier) ? specifier : `${specifier}.ts`, context.parentURL).href, format: "module-typescript", shortCircuit: true };
  },
  load(href, context, next) {
    if (!href.startsWith(COMMIT) && !href.endsWith("?rows")) return next(href, context);
    const url = new URL(href);
    const source = sourceAt(url);
    return { format: "module-typescript", source: url.search === "?rows" ? rowsOfRegister(source) : source, shortCircuit: true };
  },
});

/** The folder of a version's hook sources, as a URL: `at` a folder holding `hooks/`, or a commit; this checkout's with neither. */
function hooksOf(at) {
  const folder = at === undefined ? join(ROOT, "plugin") : resolve(at);
  if (existsSync(join(folder, "hooks")) && statSync(join(folder, "hooks")).isDirectory()) return pathToFileURL(`${join(folder, "hooks")}/`);
  try {
    const sha = execFileSync("git", ["-C", ROOT, "rev-parse", "--verify", "--quiet", "--end-of-options", `${at}^{commit}`], { encoding: "utf8" }).trim();
    return new URL(`${COMMIT}//${sha}/plugin/hooks/`);
  } catch {
    throw new Error(`"${at}" is neither a commit of this repository nor a folder with the plugin's hooks/`);
  }
}

function isThere(url) {
  try {
    return sourceAt(url) !== undefined;
  } catch {
    return false;
  }
}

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

/** A part of a hint the plugin does not know, so the pieces go in Claude Code's own grey tail. */
export const UNKNOWN = "◉ cloud";

/**
 * A version's two rows. `barOf` lays the top row out for a window of `columns`, in the icon set `set`, in colour or not:
 * its text, and the second row's pieces (`overflow`), which `rowOf` draws behind a mode label of `label` cells and the
 * row's own `front`, `placed` its pieces (null: no piece has a place), and `tailOf` in the grey tail after `hint`.
 */
export async function rowsAt(at) {
  const hooks = hooksOf(at);
  const row = new URL("row.ts", hooks);
  const [bar, colour, icons, second] = await Promise.all(["bar.ts", "colour.ts", "icons.ts"].map((file) => import(new URL(file, hooks))).concat(import(isThere(row) ? row : new URL("register.tsx?rows", hooks))));
  const inks = { true: bar.barInk(colour.palette(colour.REFERENCE), colour.tracks(colour.REFERENCE)), false: { tracks: {} } };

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
      const row = (placed ?? []).reduce((row, piece) => `${row}${" ".repeat(Math.max(0, piece.col - cellsIn(row)))}${textOf(piece.spans)}`, front);
      return { row, placed };
    },
    // A ` · ` stands before the tail, and Claude Code draws one whole up to the window's columns less 3 (2.1.358).
    tailOf: ({ pieces }, label, hint, columns) => second.fitPieces(pieces, HINT_X + label + cellsIn(hint) + 3, columns - 3),
  };
}
