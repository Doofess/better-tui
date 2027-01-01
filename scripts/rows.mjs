// Draws and compares the status bar's two rows outside Claude Code (Doofess/better-tui#90), so that no builder writes a
// tool of their own for it. `--help` says how; the awkward cases are tests/row-cases.mjs, the drawing tests/rows.mjs.
import { parseArgs } from "node:util";
import { caseOf, casesFor, DRAWN, hintForms, hintLines, LABELS, VALUES } from "../tests/row-cases.mjs";
import { rowsAt, SELECTED, textOf } from "../tests/rows.mjs";

const HELP = `The status bar's two rows, drawn outside Claude Code.

  node scripts/rows.mjs draw [--at <version>] [--columns 60,70-80] [<a value of any kind>...]
      Both rows of one case at each width, the mode label's cells as dots.
  node scripts/rows.mjs compare <version> [<version>] [--columns 36-160]
      Every awkward case at every width, behind every hint line and with Claude Code's hints whole: the rows that differ from the first version to the
      second, by kind and width, an example of each. Exits 1 where any does.
  node scripts/rows.mjs losses [<version>] [--columns 36-160]
      Where a window one column wider loses a piece that stood on either row, by piece and width.

A version is a commit, or a folder that holds the plugin's hooks/; with none named, this checkout as it stands.

  --icons <a,b>      ${Object.keys(DRAWN).join(", ")} (all, but for draw: the first two)
  --mode <mode>      ${Object.keys(LABELS).join(", ")}
  --behind <what>    hint, shell, badge, both: what stands before the pieces, the hint alone leaving the shield
  --hint <text>      Claude Code's hint whole, as "1 shell · ← 2 agents · ↓ to manage", for draw and compare (there one of
                     the sweeps' own, HINTS in row-cases.mjs)
${Object.entries(VALUES).map(([kind, values]) => `  ${`--${kind}`.padEnd(18)} ${values.map(({ name }) => name).join(", ")}`).join("\n")}
  --data <json>      figures of your own over the case's (BarData), as '{"branch":"mine"}'

draw takes the first value of each kind where it is given none. compare and losses take the cases of the sweeps
(casesFor), or the one case the values name.`;

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    help: { type: "boolean", short: "h" },
    ...Object.fromEntries(["at", "columns", "icons", "mode", "behind", "hint", "data", ...Object.keys(VALUES)].map((name) => [name, { type: "string" }])),
  },
});
const [command, ...versions] = positionals;

/** `60,70-72` as 60, 70, 71 and 72. */
const widths = (text) =>
  text.split(",").flatMap((range) => {
    const [from, to = from] = range.split("-").map(Number);
    if (!(from > 0 && to >= from)) throw new Error(`--columns "${text}": as 60,70-80`);
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  });

/** Widths as ranges, `60, 70-72`. */
const ranges = (columns) => {
  const sorted = [...columns].sort((a, b) => a - b);
  const starts = sorted.filter((column) => !columns.has(column - 1));
  const ends = sorted.filter((column) => !columns.has(column + 1));
  return starts.map((from, i) => (from === ends[i] ? `${from}` : `${from}-${ends[i]}`)).join(", ");
};

const drawnOf = (fallback) =>
  (options.icons?.split(",") ?? fallback).map((name) => {
    if (DRAWN[name] === undefined) throw new Error(`no icons "${name}": ${Object.keys(DRAWN).join(", ")}`);
    return { name, ...DRAWN[name] };
  });

const named = Object.fromEntries(Object.keys(VALUES).flatMap((kind) => (options[kind] === undefined ? [] : [[kind, options[kind]]])));
const isOneCase = Object.keys(named).length > 0 || options.data !== undefined;
const withData = (one) => (options.data === undefined ? one : { ...one, data: { ...one.data, ...JSON.parse(options.data) } });
const casesOf = (drawn) => (isOneCase ? [withData(caseOf(named))] : casesFor(drawn.name));

/** The hint lines asked for, the mode and what stands behind it, each place in the row once. */
const linesOf = (version, { set }, { says }) => {
  const seen = new Set();
  return hintLines(version.iconText(set, "shield"), says.repo).filter(({ mode, behind, label, front }) => {
    const isNew = !seen.has(`${label} ${front}`);
    seen.add(`${label} ${front}`);
    return (options.mode === undefined || options.mode === mode) && (options.behind === undefined || options.behind === behind) && (isNew || options.mode !== undefined);
  });
};

/** Claude Code's hints whole for the case at `index` of a sweep, or all of them for the one case the values name. */
const formsOf = (version, { set }, { says }, index) =>
  options.behind !== undefined ? [] : hintForms({ shield: version.iconText(set, "shield"), web: version.labelIcon?.(set, "web") ?? "" }, says.repo, isOneCase || options.hint !== undefined ? undefined : index).filter(({ mode, hint }) => (options.mode ?? mode) === mode && (options.hint ?? hint) === hint);

/** The pieces of a row by name, `texts` its parts between separators, by what each opens with or says. */
function piecesOf(version, set, texts) {
  const icons = [["the cache meter", "cache"], ["the model", "model"], ["the effort", "effort"], ["the session time", "time"], ["the context meter", "ctx"]].map(([name, site]) => [name, version.iconAt(set, site).text]);
  const nameOf = (text) => (/5H/.test(text) ? "the 5-hour meter" : /7D/.test(text) ? "the 7-day meter" : text.startsWith("$") ? "the cost" : (icons.find(([, icon]) => text.startsWith(icon))?.[0] ?? "the repo or the branch"));
  return texts.map((text) => ({ name: nameOf(text), text }));
}

/** The pieces of the top row: the effort apart from the model, the session time after blank cells and no separator. */
const onTop = (version, set, bar) => {
  const [effort, time] = ["effort", "time"].map((site) => version.iconAt(set, site).text);
  return piecesOf(version, set, bar.replace(` ${effort}`, ` │ ${effort}`).replace(new RegExp(` {2,}(?=${time})`, "u"), " │ ").split(" │ "));
};
const inSecond = (version, set, placed) => piecesOf(version, set, (placed ?? []).map(({ spans }) => textOf(spans).replace(/ │ $/, "")));

const formOf = (text) => [/█/.test(text) ? "blocks" : "no blocks", ...(/→/.test(text) ? ["its time"] : []), ...(/Cache/.test(text) ? ["its name"] : [])].join(", ");

/** What changed from the pieces `before` to those `after`, in words. */
function changes(before, after) {
  const names = [...new Set([...before, ...after].map(({ name }) => name))].sort();
  const words = names.flatMap((name) => {
    const [was, is] = [before, after].map((pieces) => pieces.find((piece) => piece.name === name)?.text);
    if (was === undefined || is === undefined) return [`${name} ${is === undefined ? "gone" : "new"}`];
    if (formOf(was) !== formOf(is)) return [`${name}: ${formOf(was)} > ${formOf(is)}`];
    return was === is ? [] : [`${name} in another form`];
  });
  return words.length === 0 ? "in other cells or colours" : words.join("; ");
}

/** What sets a hint apart, for a kind of `compare`: a part the plugin has not always known, or none. */
const GROUPS = [
  ["a waiting count", /← \d+\+? agents?/],
  ["/tasks to see subagents", /\/tasks to see subagents/],
  ["← … done", /← \d+\+? done/],
  ["a part the plugin does not know", /◉ cloud/],
  ["a pull request's number", /[PM]R [#!]\d/],
];
const groupOf = (hint) => GROUPS.filter(([, is]) => is.test(hint)).map(([name]) => name).join(" and ") || "no such part";

/** What changed in a whole hint line from `was` to `is`, in words: whose line it is, the parts of the hint, then the pieces, by name only where one goes. */
function lineChanges(version, set, was, is) {
  const lineOf = ({ placed }) => (placed === null ? "Claude Code's line" : "the plugin's row");
  const pieces = ({ placed, tail }) => (placed === null ? piecesOf(version, set, tail === "" ? [] : tail.split(" │ ")) : inSecond(version, set, placed));
  const words = changes(pieces(was), pieces(is)).split("; ");
  const lost = words.filter((word) => word.endsWith(" gone"));
  const parts = [was, is].map(({ front }) => front.replace(version.iconText(set, "shield"), "").split(" · "));
  const isCount = (part) => /^← \d+\+? agents?$/.test(part);
  // The number of a pull request or a merge request, in Claude Code's words or as a link, with its blanks or without.
  const numbers = parts.map((side) => side.find((part) => /[#!]\d+ ?$/.test(part)));
  const isLink = numbers.map((number) => number !== undefined && !/^[PM]R /.test(number));
  const gone = parts[0].filter((part) => part !== "" && !parts[1].includes(part) && (part !== numbers[0] || numbers[1] === undefined));
  return [
    ...(lineOf(was) === lineOf(is) ? [] : [`${lineOf(was)} > ${lineOf(is)}`]),
    ...(numbers.includes(undefined) || numbers[0] === numbers[1] ? [] : [isLink[0] === isLink[1] ? "the number in another form" : `the number ${isLink[1] ? "a link" : "no link"}`]),
    ...(gone.some((part) => !isCount(part) && part !== version.iconAt(set, "shield").text) ? ["the hints gone"] : []),
    ...(gone.some(isCount) ? ["the count gone"] : parts[1].some(isCount) ? ["the count kept"] : []),
    ...lost,
    words.some((word) => word.endsWith(" new")) ? "more pieces" : lost.length > 0 ? "no more pieces" : "the same pieces",
  ].join("; ");
}

/** A hint line whole, as the plugin draws it for the hint, or for what the row opens with alone. */
const lineAt = (version, drawn, overflow, line, columns) => (line.hint === undefined ? version.rowOf(overflow, line, columns) : version.lineOf(overflow, { ...line, set: drawn.set }, columns));

const shown = (version, drawn, one, line, columns) => {
  const { bar, overflow } = version.barOf(one.data, drawn, columns);
  const { row, placed } = lineAt(version, drawn, overflow, line, columns);
  return `${String(columns).padStart(4)}  ${bar}\n      ${"·".repeat(line.label)}${row}${placed !== null ? "" : line.hint === undefined ? "   (no piece)" : "   (Claude Code's own line)"}`;
};

async function draw() {
  const version = await rowsAt(options.at);
  const one = withData(caseOf(named));
  for (const drawn of drawnOf(["nerd", "symbols"])) {
    const mode = options.mode ?? "bypassPermissions";
    const behind = hintLines(version.iconText(drawn.set, "shield"), one.says.repo).find((line) => line.mode === mode && line.behind === (options.behind ?? "hint"));
    if (behind === undefined) throw new Error(`no hint line in the mode "${options.mode}" behind "${options.behind}"`);
    const line = options.hint === undefined ? behind : { mode, label: behind.label, hint: options.hint };
    console.log(`\n${drawn.name}`);
    for (const columns of widths(options.columns ?? "60-160")) console.log(shown(version, drawn, one, line, columns));
  }
}

/** Counts by kind, each with the widths it is met at and its first example. */
class Kinds {
  #kinds = new Map();

  add(kind, columns, example) {
    const seen = this.#kinds.get(kind) ?? { count: 0, columns: new Set(), example: example() };
    seen.count++;
    seen.columns.add(columns);
    this.#kinds.set(kind, seen);
  }

  print() {
    for (const [kind, { count, columns, example }] of [...this.#kinds].sort(([, a], [, b]) => b.count - a.count)) console.log(`\n${kind}\n${count} at ${ranges(columns)}\n${example}`);
    return this.#kinds.size;
  }
}

async function compare() {
  const [before, after] = [await rowsAt(versions[0]), await rowsAt(versions[1])];
  const kinds = new Kinds();
  const columnsAsked = widths(options.columns ?? "36-160");
  let [rows, windows, differ] = [0, 0, 0];

  for (const drawn of drawnOf(Object.keys(DRAWN))) {
    for (const [i, one] of casesOf(drawn).entries()) {
      const lines = linesOf(after, drawn, one);
      const forms = formsOf(after, drawn, one, i);
      for (const columns of columnsAsked) {
        const [was, is] = [before, after].map((version) => version.barOf(one.data, drawn, columns));
        const at = `${drawn.name}: ${one.name}`;
        windows++;
        if (JSON.stringify(was.line) !== JSON.stringify(is.line)) {
          differ++;
          kinds.add(`The top row: ${changes(onTop(before, drawn.set, was.bar), onTop(after, drawn.set, is.bar))}`, columns, () => `${at}\n- ${was.bar}\n+ ${is.bar}`);
        }
        for (const label of new Set(lines.map(({ label }) => label))) {
          const [old, now] = [[before, was], [after, is]].map(([version, { overflow }]) => version.tailOf(overflow, label, SELECTED, columns));
          rows++;
          if (old === now) continue;
          differ++;
          const [oldPieces, nowPieces] = [old, now].map((tail) => piecesOf(after, drawn.set, tail === "" ? [] : tail.split(" │ ")));
          kinds.add(`The grey tail: ${changes(oldPieces, nowPieces)}`, columns, () => `${at}, a label of ${label} cells\n- ${old}\n+ ${now}`);
        }
        for (const line of lines) {
          const [old, now] = [[before, was], [after, is]].map(([version, { overflow }]) => version.rowOf(overflow, line, columns));
          rows++;
          if (JSON.stringify(old.placed) === JSON.stringify(now.placed)) continue;
          differ++;
          kinds.add(`The second row: ${changes(inSecond(before, drawn.set, old.placed), inSecond(after, drawn.set, now.placed))}`, columns, () => `${at}\n  ${"·".repeat(line.label)}|${line.mode}, ${line.behind}\n  ${is.bar}\n- ${"·".repeat(line.label)}${old.row}\n+ ${"·".repeat(line.label)}${now.row}`);
        }
        for (const form of forms) {
          const [old, now] = [[before, was], [after, is]].map(([version, { overflow }]) => lineAt(version, drawn, overflow, form, columns));
          rows++;
          if (old.row === now.row && JSON.stringify(old.placed) === JSON.stringify(now.placed)) continue;
          differ++;
          kinds.add(`The hint line, its hint with ${groupOf(form.hint)}: ${lineChanges(after, drawn.set, old, now)}`, columns, () => `${at}\n  ${"·".repeat(form.label)}|${form.mode}, ${form.hint}\n  ${is.bar}\n- ${"·".repeat(form.label)}${old.row}\n+ ${"·".repeat(form.label)}${now.row}`);
        }
      }
    }
  }

  kinds.print();
  console.log(`\n${differ === 0 ? "No row differs" : `${differ} rows differ`}: ${windows} windows, ${rows} second rows and tails.`);
  process.exitCode = differ === 0 ? 0 : 1;
}

async function losses() {
  const version = await rowsAt(versions[0]);
  const kinds = new Kinds();

  for (const drawn of drawnOf(Object.keys(DRAWN))) {
    for (const one of casesOf(drawn)) {
      for (const line of linesOf(version, drawn, one)) {
        let before;
        for (const columns of widths(options.columns ?? "36-160")) {
          const { bar, overflow } = version.barOf(one.data, drawn, columns);
          const { placed } = version.rowOf(overflow, line, columns);
          const names = new Set([...onTop(version, drawn.set, bar), ...inSecond(version, drawn.set, placed)].map(({ name }) => name));
          for (const name of before?.columns === columns - 1 ? before.names : []) {
            if (!names.has(name)) kinds.add(`${drawn.name}: ${name} goes`, columns, () => `${one.name}; ${line.mode}, ${line.behind}\n${shown(version, drawn, one, line, columns - 1)}\n${shown(version, drawn, one, line, columns)}`);
          }
          before = { columns, names };
        }
      }
    }
  }

  if (kinds.print() === 0) console.log("No piece goes in a window one column wider.");
}

const COMMANDS = { draw: [draw, 0, 0], compare: [compare, 1, 2], losses: [losses, 0, 1] };
const [run, least, most] = COMMANDS[command] ?? [];

if (options.help || run === undefined || versions.length < least || versions.length > most) {
  console[options.help ? "log" : "error"](HELP);
  process.exitCode = options.help ? 0 : 2;
} else {
  await run().catch((error) => {
    console.error(`rows.mjs: ${error.message}`);
    process.exitCode = 2;
  });
}
