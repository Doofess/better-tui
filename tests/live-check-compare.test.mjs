// compare.mjs, the proof of a kind of capture (Doofess/better-tui#89): two pictures of one demo, one from each way its
// window opens, equal to the pixel but for the tab's title, the caption buttons and the cells the call names, or each
// difference listed. The places of the title and the buttons are those of a real pair (Terminal 1.25.3551.0 at 96 dpi,
// 1249 px wide: the wiki's shared/notes/claude-code/2026-12-28-live-check-windows-on-hidden-desktop.md, its base pair):
// the title's token differed at x 98-152, y 21-29, the buttons at x 1121-1130, 1167-1176 and 1213-1222, y 16-25.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { pngFile, runNode, tempFolder } from "./live-check.mjs";

const [WIDTH, HEIGHT] = [1249, 120];
const TITLE = [98, 21, 55, 9];
const BUTTONS = [[1121, 20, 10, 1], [1167, 16, 10, 10], [1213, 16, 10, 10]];

/** Compare a picture with the same one after `changes`, each [x, y, width, height] drawn in another colour; what
 * compare.mjs exits with and prints. */
function compare(t, changes, args = [], size = [WIDTH, HEIGHT]) {
  const folder = tempFolder(t, "compare ");
  const plain = (w, h) => Array.from({ length: h }, () => Array.from({ length: w }, () => [12, 12, 12]));
  const [shown, hidden] = [plain(WIDTH, HEIGHT), plain(...size)];
  for (const [x, y, w, h] of changes) {
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) hidden[y + dy][x + dx] = [12, 12, 13];
  }
  const [a, b] = [join(folder, "shown.png"), join(folder, "hidden.png")];
  pngFile(a, shown);
  pngFile(b, hidden);
  const p = runNode("compare.mjs", [a, b, ...args]);
  return { code: p.code, out: p.stdout + p.stderr };
}

// Why no skip: it reads PNG files alone, no window or PowerShell, so it runs on every platform, CI included.
describe("compare.mjs, one demo's picture from each way its window opens", () => {
  test("a pair that differs in its title and caption buttons alone is equal, and both are named with their count", (t) => {
    const { code, out } = compare(t, [TITLE, ...BUTTONS]);
    assert.equal(code, 0, out);
    assert.match(out, /^left out: the tab's title, .*: 495 px differ$/m);
    assert.match(out, /^left out: the caption buttons, .*: 210 px differ$/m);
    assert.match(out, /^equal: every other pixel of 1249x120$/m);
  });

  test("any other pixel is a difference, listed with its place and its count", (t) => {
    const { code, out } = compare(t, [TITLE, [600, 5, 1, 1], [40, 60, 30, 8], [80, 60, 9, 8], [700, 60, 4, 4]]);
    assert.equal(code, 1, out);
    assert.match(out, /^different: 600,5,1,1: 1 px$/m); // the title row beside the title is no part of it
    assert.match(out, /^different: 40,60,49,8: 312 px$/m); // glyphs of one text are one place
    assert.match(out, /^different: 700,60,4,4: 16 px$/m);
    assert.match(out, /^not equal: 329 px differ in 3 places$/m);
    assert.doesNotMatch(out, /^equal/m);
  });

  test("a cell the call names is left out under its name, and only that cell", (t) => {
    const changes = [[40, 60, 30, 8], [700, 60, 4, 4]];
    let { code, out } = compare(t, changes, ["--leave", "the turn's time=40,60,30,8", "--leave", "the clock=690,55,20,20"]);
    assert.equal(code, 0, out);
    assert.match(out, /^left out: the turn's time, 40,60,30,8: 240 px differ$/m);
    assert.match(out, /^left out: the clock, 690,55,20,20: 16 px differ$/m);
    ({ code, out } = compare(t, changes, ["--leave", "the turn's time=40,60,29,8"]));
    assert.equal(code, 1, out);
    assert.match(out, /^different: 69,60,1,8: 8 px$/m);
  });

  test("two sizes are a difference", (t) => {
    const { code, out } = compare(t, [], [], [WIDTH, HEIGHT - 1]);
    assert.equal(code, 1, out);
    assert.match(out, /^not equal: the sizes differ, 1249x120 and 1249x119$/m);
  });

  test("a call that names no cell, or so much that the pair would prove nothing, is refused", (t) => {
    for (const leave of ["40,60,30,8", "=40,60,30,8", "x=40,60,30", "x=40,60,0,8", "x=1240,60,30,8"]) {
      const { code, out } = compare(t, [], ["--leave", leave]);
      assert.equal(code, 2, `${leave}\n${out}`);
      assert.match(out, /--leave/, leave);
    }
    const { code, out } = compare(t, [], ["--leave", "all=0,0,1249,120"]);
    assert.equal(code, 2, out);
    assert.match(out, /a tenth of the picture/);
  });

  test("a picture it cannot read, or one picture alone, exits 2", (t) => {
    const folder = tempFolder(t, "compare ");
    const text = join(folder, "text.png");
    writeFileSync(text, "not a picture");
    assert.equal(runNode("compare.mjs", [text, text]).code, 2);
    assert.equal(runNode("compare.mjs", [text]).code, 2);
  });
});
