// A reply's tables as Claude Code 2.1.358 was seen to split them (Doofess/better-tui#145; agent-wiki shared/notes/claude-code/
// 2027-01-01-pipes-in-a-reply-table-cells-2.1.358.md, "Rule"), for the judges of the replies: `marked` ends a cell at a `|` in
// code too, and drops the cells past the head's. Written from the note and never from the plugin's own splitting
// (`rowOf` of plugin/hooks/markdown.ts), which is what is judged.
import { Tokenizer } from "marked";

/** Where the code that opens at `at` of a row ends, past its last backtick; undefined where no run of as many closes it. */
function codeEnd(row, at) {
  const ticks = (from) => {
    let to = from;
    while (row[to] === "`") to++;
    return to - from;
  };
  const length = ticks(at);
  for (let i = at + length; i < row.length; i++) {
    const own = ticks(i);
    if (own === length) return i + own;
    i += own;
  }
  return undefined;
}

/** The cells of a table's row, the `\` of each `\|` left out, and whether each backtick of it was `closed`. */
export function splitRow(row) {
  const cells = [""];
  let closed = true;
  const add = (text) => {
    cells[cells.length - 1] += text;
  };
  for (let i = 0; i < row.length; ) {
    if (row[i] === "`") {
      const end = codeEnd(row, i);
      closed &&= end !== undefined;
      const to = end ?? i + /^`+/.exec(row.slice(i))[0].length;
      add(row.slice(i, to).replace(/(\\*)\|/g, (_, slashes) => `${slashes.length % 2 === 1 ? slashes.slice(1) : slashes}|`));
      i = to;
    } else if (row[i] === "\\" && i + 1 < row.length && row[i + 1] !== "`") {
      add(row[i + 1] === "|" ? "|" : row.slice(i, i + 2));
      i += 2;
    } else {
      if (row[i] === "|") cells.push("");
      else add(row[i]);
      i++;
    }
  }
  // What stands before the first `|` and after the last is no cell where it is blank.
  if (cells.at(-1).trim() === "") cells.pop();
  if (cells.length > 0 && cells[0].trim() === "" && /^\s*\|/.test(row)) cells.shift();
  return { cells: cells.map((cell) => cell.trim()), closed };
}

const isUnder = (line) => line.includes("|") && /^[ \t>]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/.test(line);

/**
 * Whether lines that look like a table in a Markdown may be one or text, as the note does not say which: with a backtick that
 * has no end in its row, or a `\` before one of a pair alone; with blank cells in the head past those of the row under it; and
 * with a second row under a head.
 */
export function isUnsure(markdown) {
  const lines = markdown.split(/\r?\n/);
  const isOdd = (row) => !splitRow(row).closed || /\\`[^`]*(?<!\\)`/.test(row) || /\\\\\\\|/.test(row);
  return lines.some((line, i) => i > 0 && isUnder(line) && (lines.slice(i - 1).some((row, n) => isOdd(row) || (n > 1 && isUnder(row))) || /\|[ \t]*\|[ \t]*$/.test(lines[i - 1])));
}

/**
 * The table a Markdown starts with, for `marked` to take in place of its own (`tokenizer.table`), undefined for none: where the
 * head has not as many cells as the row under it, and where any row has more that are not blank.
 */
export function table(src) {
  const [raw, head, delimiters, body = ""] = this.rules.block.table.exec(src) ?? [];
  if (raw === undefined || !/[:|]/.test(delimiters)) return undefined;
  const align = splitRow(delimiters).cells.map((cell) => (/^-+:$/.test(cell) ? "right" : /^:-+:$/.test(cell) ? "center" : /^:-+$/.test(cell) ? "left" : null));
  const [header, ...rows] = [head, ...(body.trim() === "" ? [] : body.replace(/\n[ \t]*$/, "").split("\n"))].map((row) => splitRow(row).cells);
  if (header.length !== align.length || rows.some((row) => row.slice(align.length).some((cell) => cell !== ""))) return undefined;
  // Where the lines go on with an item's text it is `marked` that tells, by a head as long with nothing in its cells to misread.
  const plain = head.replace(/\S.*/, (own) => (own.length < 2 * align.length - 1 ? own : align.map(() => "x").join("|").padEnd(own.length, "x")));
  if (Tokenizer.prototype.table.call(this, `${plain}${src.slice(head.length)}`) === undefined) return undefined;
  const celled = (row, isHead) => align.map((aligned, i) => ({ text: row[i] ?? "", tokens: this.lexer.inline(row[i] ?? ""), header: isHead, align: aligned }));
  return { type: "table", raw: raw.replace(/\n+$/, ""), header: celled(header, true), align, rows: rows.map((row) => celled(row, false)) };
}
