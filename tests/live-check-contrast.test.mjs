// contrast.mjs measures a capture: each text row's lowest contrast, its glyphs' core colours against what they are
// drawn on, with any under 4.5:1 flagged (Doofess/claude-setup#357, spec Doofess/claude-setup#353). Expected ratios are
// WCAG's for well-known pairs: #767676 on white 4.54:1 and #777777 on white 4.48:1 (WebAIM's contrast checker).
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { crc32, deflateSync } from "node:zlib";
import { ROOT, runNode, tempFolder } from "./live-check.mjs";

const rgb = (hex) => [0, 2, 4].map((i) => Number.parseInt(hex.replace("#", "").slice(i, i + 2), 16));

/** Write `pixels`, rows of [r, g, b], as an 8-bit PNG of colour type 2 (RGB) or 6 (RGBA, opaque), each scanline
 * filtered by the next of `filters` (0 none, 1 sub, 2 up, 3 average, 4 Paeth), as a capture's PNG may be. */
function pngFile(path, pixels, colour = 2, filters = [0]) {
  const bpp = colour === 2 ? 3 : 4;
  const stride = pixels[0].length * bpp;
  const raw = [];
  let prev = Buffer.alloc(stride);
  pixels.forEach((row, y) => {
    const line = Buffer.from(row.flatMap((p) => (colour === 2 ? p : [...p, 255])));
    const kind = filters[y % filters.length];
    raw.push(kind);
    for (let i = 0; i < stride; i++) {
      let a = i >= bpp ? line[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      if (kind === 4) {
        const p = a + b - c;
        const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
        a = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      raw.push((line[i] - [0, a, b, (a + b) >> 1, a][kind]) & 255);
    }
    prev = line;
  });
  const chunk = (kind, body) => {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(body.length);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(Buffer.concat([Buffer.from(kind), body])));
    return Buffer.concat([head, Buffer.from(kind), body, tail]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(pixels[0].length, 0);
  header.writeUInt32BE(pixels.length, 4);
  header.set([8, colour, 0, 0, 0], 8);
  writeFileSync(
    path,
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(Buffer.from(raw))),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

/** A capture to measure: a background, and glyphs drawn on it as a terminal draws text, each a core of its colour with
 * lighter anti-aliased edges, blends of the core and what is under it. */
class Canvas {
  constructor(width, height, background) {
    this.pixels = Array.from({ length: height }, () => Array.from({ length: width }, () => rgb(background)));
  }
  blend(x, y, colour, part) {
    const under = this.pixels[y][x];
    this.pixels[y][x] = under.map((u, i) => Math.round(u + part * (rgb(colour)[i] - u)));
  }
  /** A glyph 4 px wide, 8 tall, from its top left: a 2 by 7 stem with a fringe on three sides. */
  glyph(x, y, colour) {
    for (let dy = 1; dy < 8; dy++) {
      for (const dx of [1, 2]) this.blend(x + dx, y + dy, colour, 1);
      this.blend(x, y + dy, colour, 0.4);
      this.blend(x + 3, y + dy, colour, 0.25);
    }
    for (const dx of [1, 2]) this.blend(x + dx, y, colour, 0.5);
  }
  /** `count` glyphs in a row, 6 px apart. */
  text(x, y, colour, count) {
    for (let i = 0; i < count; i++) this.glyph(x + 6 * i, y, colour);
    return this;
  }
  fill(x0, x1, y0, y1, colour) {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this.pixels[y][x] = rgb(colour);
    return this;
  }
}

const ROW = /^y (\d+)-(\d+): (\d+\.\d\d):1(, under 4\.5:1)?:/gm;
/** [first y, last y, ratio, under the floor] of each text row a report lists. */
const rows = (out) => [...out.matchAll(ROW)].map((m) => [Number(m[1]), Number(m[2]), m[3], Boolean(m[4])]);

function measure(t, canvas, colours, { colour = 2, filters = [0] } = {}) {
  const path = join(tempFolder(t, "contrast "), "capture.png");
  pngFile(path, canvas.pixels, colour, filters);
  const p = runNode("contrast.mjs", [path, ...colours]);
  return { code: p.code, out: p.stdout + p.stderr };
}

// Why no skip: it reads PNG files alone, no window or PowerShell, so it runs on every platform, CI included.
describe("contrast.mjs, a capture's contrast", () => {
  test("a faint row is flagged and a readable one is not", (t) => {
    let { code, out } = measure(t, new Canvas(60, 30, "#ffffff").text(4, 4, "#777777", 5).text(4, 18, "#767676", 5), [
      "#ffffff",
    ]);
    assert.deepEqual(rows(out), [
      [4, 11, "4.48", true],
      [18, 25, "4.54", false],
    ], out);
    assert.equal(code, 1, out);
    ({ code, out } = measure(t, new Canvas(60, 30, "#ffffff").text(4, 18, "#767676", 5), ["ffffff"]));
    assert.deepEqual(rows(out), [[18, 25, "4.54", false]], out);
    assert.equal(code, 0, out);
    // #76767f on white is 4.498:1 by WCAG's formula: under the floor, so never shown as 4.50.
    ({ out } = measure(t, new Canvas(60, 30, "#ffffff").text(4, 4, "#76767f", 5), ["#ffffff"]));
    assert.deepEqual(rows(out), [[4, 11, "4.49", true]], out);
  });

  test("a background the capture is not drawn on is refused, naming the one it is", (t) => {
    // -Background f6f5f3 opens One Half Light, whose background is #FAFAFA.
    const { code, out } = measure(t, new Canvas(60, 30, "#fafafa").text(4, 4, "#a8a8a8", 5), ["#f6f5f3"]);
    assert.equal(code, 2, out);
    assert.match(out, /#fafafa/);
    assert.deepEqual(rows(out), []);
  });

  test("a third colour is the one glyphs on the background are rated against", (t) => {
    let { code, out } = measure(t, new Canvas(60, 30, "#fafafa").text(4, 4, "#767676", 5), ["#fafafa", "#ffffff"]);
    assert.deepEqual(rows(out), [[4, 11, "4.54", false]], out);
    assert.equal(code, 0, out);
    ({ out } = measure(t, new Canvas(60, 30, "#ffffff").text(4, 4, "#767676", 5), ["#ffffff", "#fafafa"]));
    assert.deepEqual(rows(out).map((r) => r[3]), [true], out);
    assert.match(out, /rated against #fafafa/);
  });

  test("the window's tab strip and border are left out and said", (t) => {
    const canvas = new Canvas(60, 40, "#ffffff").text(4, 14, "#777777", 5).text(4, 28, "#767676", 5);
    for (let y = 0; y < 40; y++) canvas.pixels[y][0] = canvas.pixels[y][59] = rgb("#3c3c3c");
    canvas.fill(0, 60, 0, 8, "#202020").text(10, 0, "#ffffff", 3);
    const { out } = measure(t, canvas, ["#ffffff"]);
    assert.deepEqual(rows(out), [
      [14, 21, "4.48", true],
      [28, 35, "4.54", false],
    ], out);
    assert.match(out, /y 0-7: not on the background \(mostly #202020\), not measured/);
  });

  test("a row in two colours reads as its fainter one", (t) => {
    const canvas = new Canvas(90, 16, "#ffffff").text(4, 4, "#767676", 9).text(64, 4, "#777777", 2);
    const { out } = measure(t, canvas, ["#ffffff"]);
    assert.deepEqual(rows(out), [[4, 11, "4.48", true]], out);
    assert.ok(out.includes("#777777 4.48:1 (2 glyphs), #767676 4.54:1 (9 glyphs)"), out);
  });

  test("a dot drawn in edges alone reads as the glyphs beside it", (t) => {
    const dot = (canvas) => {
      for (const [x, y] of [[24, 7], [25, 7], [24, 8], [25, 8]]) canvas.blend(x, y, "#767676", 0.7);
      return canvas;
    };
    let { code, out } = measure(t, dot(new Canvas(60, 16, "#ffffff").text(4, 4, "#767676", 3)).text(30, 4, "#767676", 3), [
      "#ffffff",
    ]);
    assert.deepEqual(rows(out), [[4, 11, "4.54", false]], out);
    assert.equal(code, 0, out);
    assert.match(out, /#767676 4\.54:1 \(6 glyphs\); 1 small glyph read as an edge \(#[0-9a-f]{6}\)\n/);
    // With no glyph of a colour it could be the edge of, it is measured as it is drawn.
    ({ out } = measure(t, dot(new Canvas(60, 16, "#ffffff")), ["#ffffff"]));
    assert.deepEqual(rows(out).map((r) => r[3]), [true], out);
  });

  test("text on a fill is measured against the fill", (t) => {
    // An agent chip: white text on a fill of its own (#767676, 4.54:1 under white), on a light background.
    const canvas = new Canvas(80, 40, "#fafafa").fill(30, 60, 4, 16, "#767676").text(34, 6, "#ffffff", 4);
    const { code, out } = measure(t, canvas, ["#fafafa"]);
    assert.deepEqual(rows(out), [[4, 15, "4.54", false]], out);
    assert.ok(out.includes(": #ffffff on #767676 4.54:1 (4 glyphs)"), out);
    assert.equal(code, 0, out);
  });

  test("a box's sides do not join the rows inside it", (t) => {
    // The plugin's prompt card: a box whose sides run down past every row in it.
    const canvas = new Canvas(60, 60, "#ffffff").text(8, 10, "#777777", 5).text(8, 24, "#767676", 5);
    for (let y = 6; y < 36; y++) {
      for (const x of [3, 56]) {
        canvas.blend(x, y, "#767676", 1);
        canvas.blend(x + 1, y, "#767676", 0.3);
      }
    }
    const { out } = measure(t, canvas, ["#ffffff"]);
    assert.deepEqual(rows(out), [
      [10, 17, "4.48", true],
      [24, 31, "4.54", false],
    ], out);
    assert.ok(out.includes("y 10-17: 4.48:1, under 4.5:1: #777777 4.48:1 (5 glyphs), #767676 4.54:1 (2 glyphs)"), out);
  });

  test("a real capture's dim row reads as spec Doofess/claude-setup#353 measured it", () => {
    // Three rows of the session cards on One Half Light (2.1.348): "Read 1 file", which spec
    // Doofess/claude-setup#353 measured at 2.28:1, an agent row with its chip, and "Backgrounded agent" with its hint.
    const p = runNode("contrast.mjs", [join(ROOT, "tests", "fixtures", "contrast", "session-cards-light.png"), "#fafafa"]);
    const out = p.stdout + p.stderr;
    const found = rows(out);
    assert.deepEqual(found.map((r) => r[3]), [true, false, true], out);
    assert.deepEqual([found[0][2], found[2][2]], ["2.28", "2.28"], out);
    assert.equal(p.code, 1, out);
  });

  test("a capture reads in RGB or RGBA, whatever its scanlines' filters", (t) => {
    const canvas = new Canvas(60, 30, "#ffffff").text(4, 4, "#777777", 5).text(4, 18, "#767676", 5);
    for (const colour of [2, 6]) {
      for (const filters of [[0], [1], [2], [3], [4], [0, 1, 2, 3, 4]]) {
        const { out } = measure(t, canvas, ["#ffffff"], { colour, filters });
        assert.deepEqual(rows(out), [
          [4, 11, "4.48", true],
          [18, 25, "4.54", false],
        ], `${colour} ${filters}\n${out}`);
      }
    }
  });

  test("a capture with no text to measure exits 2", (t) => {
    let { code, out } = measure(t, new Canvas(60, 30, "#ffffff"), ["#ffffff"]);
    assert.equal(code, 2, out);
    assert.match(out, /no text row/);
    ({ code, out } = measure(t, new Canvas(80, 40, "#fafafa").fill(30, 60, 4, 16, "#767676"), ["#fafafa"]));
    assert.equal(code, 2, out);
  });

  test("a glyph of more pixels than a call takes arguments is measured, not a crash", (t) => {
    // A filled block in a capture is one glyph of every pixel in it: 500 by 280 is 140,000, past V8's argument limit.
    // Under half of each pixel row and column, so the block stays on the background.
    const canvas = new Canvas(1200, 900, "#ffffff").text(800, 10, "#000000", 10).fill(20, 520, 300, 580, "#000000");
    const { code, out } = measure(t, canvas, ["#ffffff"]);
    assert.doesNotMatch(out, /RangeError|Maximum call stack/);
    assert.equal(code, 0, out);
    assert.match(out, /^y 10-17: 21\.00:1/m);
  });

  test("an error it did not foresee exits 2, never 1, so it is never read as a row under 4.5:1", (t) => {
    // The fault is injected through Node's own --import: every sort throws, which the measure reaches after the PNG
    // is read, as an unforeseen error would.
    const path = join(tempFolder(t, "contrast "), "capture.png");
    pngFile(path, new Canvas(60, 20, "#ffffff").text(2, 2, "#000000", 5).pixels);
    // No space or double quote in it: NODE_OPTIONS splits on spaces and reads double quotes.
    const fault = "data:text/javascript,Array.prototype.sort=function(){throw(Error('injected-fault'))}";
    const p = runNode("contrast.mjs", [path, "#ffffff"], { env: { ...process.env, NODE_OPTIONS: `--import=${fault}` } });
    assert.equal(p.code, 2, p.stdout + p.stderr);
    assert.match(p.stderr, /injected-fault/);
  });

  test("a capture it cannot read, or colours it cannot read, exit 2", (t) => {
    const folder = tempFolder(t, "contrast ");
    writeFileSync(join(folder, "text.png"), "not a picture");
    const deep = join(folder, "deep.png");
    pngFile(deep, [[[0, 0, 0]]]);
    const bytes = readFileSync(deep);
    bytes[24] = 0x10; // its IHDR says 16 bits a channel
    writeFileSync(deep, bytes);
    for (const file of ["text.png", "deep.png", "missing.png"]) {
      const p = runNode("contrast.mjs", [join(folder, file), "#000000"]);
      assert.equal(p.code, 2, `${file}\n${p.stdout}${p.stderr}`);
      assert.match(p.stderr, /cannot be measured/, file);
    }
    for (const given of [["#00000"], ["black"], ["#0000000"], ["#000000", "black"], ["#000000", "#000000", "#000000"]]) {
      assert.equal(runNode("contrast.mjs", [deep, ...given]).code, 2, given.join(" "));
    }
  });
});
