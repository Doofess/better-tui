// Measure a capture's contrast: each text row's lowest, its glyphs' core colours against what they are drawn on.
//
//     node contrast.mjs <capture.png> <background> [<rated against>]    (each colour #rrggbb or rrggbb)
//
// A text row is a run of pixel rows holding pixels off the background, between pixel rows of background alone. A glyph
// is a set of touching pixels off the background; its core colour is its pixel of the highest contrast, as its
// anti-aliased edges are blends of that colour and what is under it. Glyphs on the background are rated against the
// third colour when one is given, else the background. Prints one line per text row, its lowest ratio first, then a
// count. Exit 0 when every row reaches 4.5:1, 1 when one does not, 2 when the capture cannot be measured or holds no
// text row. Colours are numbers, 0xrrggbb.
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

const FLOOR = 4.5; // WCAG's AA floor for text, spec Doofess/claude-setup#353's Q197

const lums = new Map();
/** WCAG 2's relative luminance, as the plugin's colour.ts works it out. */
function luminance(c) {
  let l = lums.get(c);
  if (l === undefined) {
    const lin = (v) => {
      const s = v / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    l = 0.2126 * lin((c >> 16) & 255) + 0.7152 * lin((c >> 8) & 255) + 0.0722 * lin(c & 255);
    lums.set(c, l);
  }
  return l;
}

function ratio(a, b) {
  const [la, lb] = [luminance(a), luminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** The ratio to two places, never rounded up to the floor it is under. */
function shown(value) {
  const text = value.toFixed(2);
  return value < FLOOR && FLOOR <= Number(text) ? (FLOOR - 0.01).toFixed(2) : text;
}

const name = (c) => `#${c.toString(16).padStart(6, "0")}`;

/** The first of `colours` (an iterable) to reach the highest count. */
function mostCommon(colours) {
  const counts = new Map();
  let best;
  let most = 0;
  for (const c of colours) {
    const n = (counts.get(c) ?? 0) + 1;
    counts.set(c, n);
    if (n > most) [best, most] = [c, n];
  }
  // Why the first to reach the top in insertion order, not as counted: the measure Doofess/claude-setup's contrast.py
  // made (Python's max over a dict) takes the first key holding the top count.
  for (const [c, n] of counts) if (n === most) return c;
  return best;
}

/** [width, height, rows of colours] of an 8-bit RGB or RGBA PNG, as capture.ps1 saves one. Throws when it cannot. */
function readPng(path) {
  const data = readFileSync(path);
  if (!data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    throw new Error("not a PNG");
  }
  let pos = 8;
  let header = null;
  const idat = [];
  while (pos < data.length) {
    if (pos + 8 > data.length) throw new Error("cut short (a chunk's head)");
    const length = data.readUInt32BE(pos);
    const kind = data.toString("latin1", pos + 4, pos + 8);
    const body = data.subarray(pos + 8, pos + 8 + length);
    if (kind === "IHDR") {
      if (body.length < 13) throw new Error("cut short (IHDR)");
      header = { width: body.readUInt32BE(0), height: body.readUInt32BE(4), depth: body[8], colour: body[9], lace: body[12] };
    } else if (kind === "IDAT") idat.push(body);
    pos += 12 + length;
  }
  if (!header) throw new Error("no IHDR chunk");
  const { width, height, depth, colour, lace } = header;
  if (depth !== 8 || (colour !== 2 && colour !== 6) || lace) {
    throw new Error(`bit depth ${depth}, colour type ${colour}, interlace ${lace}: this reads 8-bit RGB or RGBA, not interlaced`);
  }
  const bpp = colour === 2 ? 3 : 4;
  let raw;
  try {
    raw = inflateSync(Buffer.concat(idat));
  } catch (e) {
    throw new Error(`cut short (${e.message})`);
  }
  const stride = width * bpp;
  const rows = [];
  let prev = new Uint8Array(stride);
  let at = 0;
  for (let y = 0; y < height; y++) {
    const kind = raw[at];
    const line = Uint8Array.from(raw.subarray(at + 1, at + 1 + stride));
    at += 1 + stride;
    if (kind === undefined || kind > 4 || line.length < stride) throw new Error(`a scanline cut short or with filter ${kind}`);
    for (let i = 0; i < stride; i++) {
      let a = i >= bpp ? line[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      if (kind === 4) {
        const p = a + b - c;
        const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
        a = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[i] = (line[i] + [0, a, b, (a + b) >> 1, a][kind]) & 255;
    }
    const row = new Int32Array(width);
    for (let x = 0; x < width; x++) row[x] = (line[x * bpp] << 16) | (line[x * bpp + 1] << 8) | line[x * bpp + 2];
    rows.push(row);
    prev = line;
  }
  return [width, height, rows];
}

/** The glyphs in pixel rows top to end - 1 over columns xs: each a list of [y, x] off base, touching (8-way). */
function glyphs(rows, top, end, xs, base) {
  const allowed = new Set(xs);
  const seen = new Set();
  const key = (y, x) => y * 65536 + x;
  const found = [];
  for (let y = top; y < end; y++) {
    for (const x of xs) {
      if (rows[y][x] === base || seen.has(key(y, x))) continue;
      seen.add(key(y, x));
      const stack = [[y, x]];
      const glyph = [];
      while (stack.length) {
        const [gy, gx] = stack.pop();
        glyph.push([gy, gx]);
        for (const ny of [gy - 1, gy, gy + 1]) {
          for (const nx of [gx - 1, gx, gx + 1]) {
            if (top <= ny && ny < end && allowed.has(nx) && !seen.has(key(ny, nx)) && rows[ny][nx] !== base) {
              seen.add(key(ny, nx));
              stack.push([ny, nx]);
            }
          }
        }
      }
      found.push(glyph);
    }
  }
  return found;
}

/** Whether c could be a blend of a and b: each channel between theirs, give or take 2. */
function between(c, a, b) {
  return [16, 8, 0].every((s) => {
    const [w, u, v] = [(c >> s) & 255, (a >> s) & 255, (b >> s) & 255];
    return Math.min(u, v) - 2 <= w && w <= Math.max(u, v) + 2;
  });
}

/** [colour, top, end, columns] of a glyph that is a fill drawn under text (an agent chip, a bar), else null: a block at
 * least 4 px tall and twice as wide, its edges nine tenths its most common colour. */
function fill(rows, glyph) {
  // Why one loop, not Math.min(...ys) (Doofess/better-tui#3's review): a filled block is one glyph of every pixel in it, and a spread
  // of over ~125,000 arguments throws in V8.
  let [top, bottom, left, right] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [y, x] of glyph) {
    if (y < top) top = y;
    if (y > bottom) bottom = y;
    if (x < left) left = x;
    if (x > right) right = x;
  }
  if (bottom - top + 1 < 4 || right - left + 1 < 2 * (bottom - top + 1)) return null;
  const under = mostCommon(glyph.map(([y, x]) => rows[y][x]));
  const edges = [];
  for (const y of [top, bottom]) for (let x = left; x <= right; x++) edges.push(rows[y][x]);
  for (const x of [left, right]) for (let y = top; y <= bottom; y++) edges.push(rows[y][x]);
  if (edges.filter((c) => c === under).length * 10 < edges.length * 9) return null;
  const columns = [];
  for (let x = left; x <= right; x++) columns.push(x);
  return [under, top, bottom + 1, columns];
}

/** The text row in pixel rows top to end - 1: its cores, a Map of "core on" to [core, the colour it is rated against,
 * glyph count], and the core colours of the small glyphs read as edges. */
function measure(capture, top, end) {
  const { rows, background: base, against } = capture;
  const found = []; // [core, the colour it is drawn on, size]
  for (const glyph of glyphs(rows, top, end, capture.xs, base)) {
    // Why a fill's text is measured against the fill (Doofess/claude-setup#357): a chip's text is read on the chip,
    // and the fill itself is no text.
    const under = fill(rows, glyph);
    const parts = under ? glyphs(rows, under[1], under[2], under[3], under[0]).map((g) => [g, under[0]]) : [[glyph, base]];
    for (const [part, on] of parts) {
      let core = rows[part[0][0]][part[0][1]];
      for (const [y, x] of part) if (ratio(rows[y][x], on) > ratio(core, on)) core = rows[y][x];
      found.push([core, on, part.length]);
    }
  }
  if (!found.length) return [new Map(), []];
  const sizes = found.map(([, , size]) => size).sort((a, b) => a - b);
  const median = sizes[sizes.length >> 1];
  // Why a small glyph may be left out (Doofess/claude-setup#357): a "·" may cover no pixel whole, so its core is a
  // blend lighter than its colour. One under a quarter of the row's median glyph, whose core could be a blend of what
  // it is drawn on and a larger glyph's core there, is taken as drawn in that colour, which the larger glyph already
  // measures; its core is named, so a dim one beside darker text can be looked at.
  const large = found.filter(([, , size]) => size * 4 >= median);
  const cores = new Map();
  const edges = [];
  for (const [core, on, size] of found) {
    if (size * 4 < median && large.some(([other, o]) => o === on && between(core, on, other))) {
      edges.push(core);
      continue;
    }
    const rated = on === base ? against : on;
    const key = `${core} ${rated}`;
    const was = cores.get(key);
    cores.set(key, [core, rated, (was?.[2] ?? 0) + 1]);
  }
  return [cores, edges];
}

/** The report's lines, how many text rows it measured and how many of them are under the floor. */
function report(rows, width, height, background, against) {
  // Why the terminal alone (Doofess/claude-setup#357): a capture is the whole window, whose tab strip and border would
  // join every text row into one. A pixel row whose most common colour is not the background is left out, and said,
  // as it may be a fill drawn across the terminal (a message's background); then so is a column that is mostly not
  // the background in the pixel rows left.
  const inside = rows.map((row) => mostCommon(row) === background);
  const kept = rows.filter((_, y) => inside[y]);
  const xs = [];
  if (kept.length) {
    for (let x = 0; x < width; x++) if (mostCommon(kept.map((row) => row[x])) === background) xs.push(x);
  }
  const capture = { rows, xs, background, against };
  const lines = [];
  let under = 0;
  let counted = 0;
  let y = 0;
  const off = (yy) => xs.some((x) => rows[yy][x] !== background);
  while (y < height) {
    if (!inside[y]) {
      const top = y;
      while (y < height && !inside[y]) y++;
      lines.push(`y ${top}-${y - 1}: not on the background (mostly ${name(mostCommon(rows[top]))}), not measured`);
      continue;
    }
    if (!off(y)) {
      y++;
      continue;
    }
    const start = y;
    while (y < height && inside[y] && off(y)) y++;
    for (const [top, end] of textRows(capture, start, y)) {
      const [line, underFloor] = rowLine(capture, top, end);
      lines.push(line);
      if (underFloor !== null) counted++;
      if (underFloor) under++;
    }
  }
  lines.push(`${counted} text rows, ${under} under ${FLOOR}:1`);
  return [lines, counted, under];
}

/** The text rows [top, end] in a run of pixel rows that each hold a pixel off the background. */
function textRows(capture, top, end) {
  const { rows, xs, background } = capture;
  // Why a box's sides are set aside (Doofess/claude-setup#357): a card's sides run down past every row in it, and
  // would join them into one. A side is a run of at most 3 columns off the background all the way down (a line and
  // its edge), and the rows are split where nothing but sides is drawn; each row still measures the piece of a side
  // beside it. A run that splits into one row is one row whose tallest glyphs (an l, a |) run all the way down: kept.
  const down = (x) => {
    for (let y = top; y < end; y++) if (rows[y][x] === background) return false;
    return true;
  };
  const sides = new Set();
  let run = [];
  for (const x of [...xs, null]) {
    if (x !== null && down(x) && (!run.length || x === run.at(-1) + 1)) {
      run.push(x);
      continue;
    }
    if (run.length && run.length <= 3) for (let s = run[0] - 1; s <= run.at(-1) + 1; s++) sides.add(s);
    run = x !== null && down(x) ? [x] : [];
  }
  const rest = xs.filter((x) => !sides.has(x));
  const found = [];
  let y = top;
  const off = (yy) => rest.some((x) => rows[yy][x] !== background);
  while (y < end) {
    if (!off(y)) {
      y++;
      continue;
    }
    const start = y;
    while (y < end && off(y)) y++;
    found.push([start, y]);
  }
  return found.length > 1 ? found : [[top, end]];
}

/** A text row's line in the report, and whether it is under the floor (null for a row of fills alone). */
function rowLine(capture, top, end) {
  const [found, edges] = measure(capture, top, end);
  const cores = [...found.values()].sort((a, b) => ratio(a[0], a[1]) - ratio(b[0], b[1]));
  if (!cores.length) return [`y ${top}-${end - 1}: fills with no text on them, not measured`, null];
  const lowest = ratio(cores[0][0], cores[0][1]);
  let parts = cores
    .map(
      ([c, on, n]) =>
        `${name(c)}${on === capture.against ? "" : ` on ${name(on)}`} ${shown(ratio(c, on))}:1 (${n} glyph${n === 1 ? "" : "s"})`,
    )
    .join(", ");
  // A small glyph whose core is a colour the row already measures says nothing new.
  const measured = new Set(cores.map(([c]) => c));
  const said = edges.filter((c) => !measured.has(c));
  if (said.length) {
    const named = [...new Set(said)].sort((a, b) => a - b).map(name);
    parts += `; ${said.length} small glyph${said.length === 1 ? "" : "s"} read as an edge (${named.join(", ")})`;
  }
  const flag = lowest < FLOOR ? `, under ${FLOOR}:1` : "";
  return [`y ${top}-${end - 1}: ${shown(lowest)}:1${flag}: ${parts}`, lowest < FLOOR];
}

/** The colour #rrggbb or rrggbb names, or null. */
function parseColour(text) {
  const hex = text.startsWith("#") ? text.slice(1) : text;
  return /^[0-9a-fA-F]{6}$/.test(hex) ? Number.parseInt(hex, 16) : null;
}

function main(args) {
  if (args.length !== 2 && args.length !== 3) {
    console.error("usage: contrast.mjs <capture.png> <background, #rrggbb or rrggbb> [<colour to rate against>]");
    return 2;
  }
  const colours = args.slice(1).map(parseColour);
  if (colours.includes(null)) {
    console.error(`the colours are each #rrggbb or rrggbb, not ${args.slice(1).map((a) => JSON.stringify(a)).join(" ")}`);
    return 2;
  }
  // Why a colour to rate against (Doofess/claude-setup#357): -Background f6f5f3 draws on One Half Light's #fafafa
  // while the plugin works its colours out for #f6f5f3, so the capture is read on the one, its text rated on the other.
  const [background, against] = [colours[0], colours.at(-1)];
  let width;
  let height;
  let rows;
  try {
    [width, height, rows] = readPng(args[0]);
  } catch (e) {
    console.error(`${args[0]} cannot be measured: ${e.message}`);
    return 2;
  }
  // Why refused (Doofess/claude-setup#357): measured against a colour it is not drawn on, every pixel of the capture
  // counts as text, and -Background f6f5f3 draws on One Half Light's #fafafa.
  const most = mostCommon((function* () {
    for (const row of rows) yield* row;
  })());
  if (most !== background) {
    console.error(
      `refused: the capture's background, its most common colour, is ${name(most)}, not ${name(background)}: pass ` +
        `${name(most)}, the background of the scheme capture.ps1 printed, and ${name(background)} after it to rate the ` +
        "text against it",
    );
    return 2;
  }
  const [lines, counted, under] = report(rows, width, height, background, against);
  console.log(
    `background ${name(background)}${against === background ? "" : `, rated against ${name(against)}`}: each text ` +
      "row's lowest contrast, from its glyphs' core colours",
  );
  console.log(lines.join("\n"));
  // Why a capture with nothing measured fails (Doofess/claude-setup#360's review): an empty window, or fills alone,
  // proves no row reaches 4.5:1.
  if (!counted) {
    console.error(`${args[0]} cannot be measured: no text row on the background`);
    return 2;
  }
  return under ? 1 : 0;
}

// Why caught (Doofess/better-tui#3's review): an uncaught error exits 1, which reads as a row under 4.5:1; one it did not foresee is a
// capture it could not measure, exit 2.
try {
  process.exitCode = main(process.argv.slice(2));
} catch (e) {
  console.error(`contrast.mjs could not measure it: ${e?.stack ?? e}`);
  process.exitCode = 2;
}
