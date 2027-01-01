// scripts/rows.mjs, the script that draws and compares the status bar's two rows, and the awkward cases it and the sweeps
// share (Doofess/better-tui#90).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { tempFolder } from "./live-check.mjs";
import { casesFor, DRAWN, VALUES } from "./row-cases.mjs";

const ROOT = join(import.meta.dirname, "..");

function rows(...args) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(ROOT, "scripts", "rows.mjs"), ...args], { encoding: "utf8", timeout: 60_000 });
  return { status, out: stdout, err: stderr };
}

/** A copy of the plugin's hooks with `from` changed to `to` in one file. */
function changed(t, file, from, to) {
  const folder = tempFolder(t, "rows ");
  cpSync(join(ROOT, "plugin", "hooks"), join(folder, "hooks"), { recursive: true });
  const path = join(folder, "hooks", file);
  const source = readFileSync(path, "utf8");
  assert.equal(source.split(from).length, 2, `${from} stands once in ${file}`);
  writeFileSync(path, source.replace(from, to));
  return folder;
}

test("every value of one kind meets every value of another in the cases of each way of drawing", () => {
  const kinds = Object.keys(VALUES);

  for (const drawn of Object.keys(DRAWN)) {
    const cases = casesFor(drawn).map(({ names }) => names);
    const apart = kinds.flatMap((kind, i) =>
      kinds.slice(i + 1).flatMap((other) =>
        VALUES[kind].flatMap(({ name }) => VALUES[other].filter((value) => !cases.some((one) => one[kind] === name && one[other] === value.name)).map((value) => `${kind} ${name}, ${other} ${value.name}`)),
      ),
    );
    assert.deepEqual([drawn, apart], [drawn, []]);
  }
});

test("rows.mjs draws both rows of a case at the widths asked for", () => {
  const { status, out, err } = rows("draw", "--icons", "symbols", "--columns", "98", "--mode", "dontAsk", "--plans", "one-low", "--cache", "100");
  assert.equal(status, 0, err);
  assert.equal(
    out,
    [
      "", "symbols",
      "  98  ⚷ better-tui │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 35k/367k │ ▦ 7D █████ → 5d3h      ◴ 10m",
      "      ··················⛊                   ↻ Cache █████   100% → 59m                        $ 0.42", "",
    ].join("\n"),
  );
});

// Doofess/better-tui#92: a hint whole, in a row of the plugin's and in a line that stays Claude Code's.
test("rows.mjs draws the hint line for a hint of Claude Code's whole", () => {
  const drawn = (hint) => rows("draw", "--icons", "symbols", "--columns", "98", "--mode", "dontAsk", "--hint", hint).out.split("\n").at(-2);
  assert.equal(drawn("(shift+tab to cycle) · ← 2 agents"), "      ··················⛊ ← 2 agents        ↻ Cache █████   62% → 37m  ▦ 7D █████ → 6d        $ 0.42");
  assert.equal(drawn("1 shell · enter to view tasks"), "      ··················1 shell · enter to view tasks · ↻ Cache 62% → 37m │ ▦ 7D 20% → 6d │ $ 0.42   (Claude Code's own line)");
});

test("rows.mjs compare lists a hint line that differs by what its hint says", (t) => {
  // Two blank cells more after the waiting count, so that it goes where it stood with two.
  const { status, out, err } = rows("compare", join(ROOT, "plugin"), changed(t, "hint.ts", "hasRoom(cellsBefore(after))", "hasRoom(cellsBefore(after) + ROW_GAP)"), "--icons", "symbols", "--columns", "100-140");
  assert.deepEqual([status, err], [1, ""]);
  assert.match(out, /^The hint line, its hint with a waiting count: the count gone; the same pieces\n\d+ at 1\d\d/m);
  assert.doesNotMatch(out, /^The (?:top row|second row|grey tail)/m);
});

// Doofess/better-tui#143: every row that differs then is under a heading that names the number.
test("rows.mjs compare lists a number that has become a link as that, and no hint gone for it", (t) => {
  const words = changed(t, "hint.ts", "links?.[piece.mark] : undefined", "undefined : undefined");
  const { status, out, err } = rows("compare", words, join(ROOT, "plugin"), "--icons", "symbols", "--columns", "100-110", "--repo", "GitLab");
  assert.deepEqual([status, err], [1, ""]);
  assert.match(out, /^The hint line, its hint with a pull request's number: the number a link; the same pieces\n\d+ at 1\d\d/m);
  assert.deepEqual(out.match(/^The .*/gm).filter((kind) => !/^The hint line, its hint with .*a pull request's number: the number a link; (?:the count kept; )?the same pieces$/.test(kind)), []);
});

test("rows.mjs compare lists no row for the same sources, and the rows of a changed one by kind and width", (t) => {
  const narrow = ["--icons", "linux", "--columns", "60-64"];
  const same = rows("compare", join(ROOT, "plugin"), ...narrow);
  assert.deepEqual([same.status, same.err], [0, ""]);
  assert.match(same.out, /^\nNo row differs: \d{3} windows, \d{4} second rows and tails\.\n$/);

  // One blank cell more before the session time.
  const other = rows("compare", join(ROOT, "plugin"), changed(t, "bar.ts", "const TIME_GAP = 2", "const TIME_GAP = 3"), ...narrow);
  assert.deepEqual([other.status, other.err], [1, ""]);
  assert.match(other.out, /^The top row: .+\n\d+ at 6\d.*\nlinux: model .+\n- .+\n\+ /m);
  assert.match(other.out, /\n\d+ rows differ: /);
});

test("rows.mjs losses lists the widths where one more column loses a piece", () => {
  // At 86 columns the repo takes its name back, and the blocks it moves right leave the 7-day meter the cache meter's place.
  const { status, out, err } = rows("losses", "--icons", "symbols", "--columns", "36-160", "--repo", "GitHub", "--plans", "two-low", "--branch", "middle");
  assert.deepEqual([status, err], [0, ""]);
  assert.match(out, /^symbols: the cache meter goes\n\d+ at 86\nmodel Opus/m);
});

test("rows.mjs says what a value may be, and what a version is", () => {
  assert.deepEqual([rows("draw", "--model", "GPT").status, rows("compare", "no-such-commit").status, rows().status], [2, 2, 2]);
  assert.match(rows("draw", "--model", "GPT").err, /^rows\.mjs: no model "GPT": Opus, Sonnet, /);
  assert.match(rows("compare", "no-such-commit").err, /neither a commit of this repository nor a folder/);
  assert.match(rows("--help").out, /draw .+compare .+losses /s);
});
