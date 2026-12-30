// Compare one demo's two pictures, its window on the user's desktop and on a hidden one (Doofess/better-tui#89):
//
//     node compare.mjs <shown.png> <hidden.png> [--leave "<name>=<x>,<y>,<width>,<height>"]...
//
// Every pixel must be equal but for what is left out: the tab's title, which holds each capture's own token, and the
// caption buttons, which a window without the focus draws dim, both always; and each cell a --leave names, for what
// changes with the time (a clock, a turn's time, a random word). Prints what was left out with the pixels that differ
// there, then each place that differs, as --leave takes it. Exit 0 when the rest is equal, 1 when it is not, 2 when
// the pictures cannot be compared or the call is wrong.
import { readPng } from "./png.mjs";

const USAGE = 'usage: node compare.mjs <shown.png> <hidden.png> [--leave "<name>=<x>,<y>,<width>,<height>"]...';
const GAP = 12; // differing pixels at most this far apart are one place: the glyphs and lines of one text

class Refused extends Error {}

/** The parts of a `width` px wide window that differ in every pair, each a name and its [x, y, width, height]s. Why
 * these places: Terminal 1.25.3551.0 at 96 dpi, the one size probed (the wiki's
 * shared/notes/claude-code/2026-12-28-live-check-windows-on-hidden-desktop.md): the title LIVECHK and 8 hex digits
 * from x 51 in the first tab, and the three button glyphs, 10 px each, from the right edge. */
const always = (width) => [
  { name: "the tab's title", areas: [[50, 18, 115, 15]] },
  { name: "the caption buttons", areas: [128, 82, 36].map((right) => [width - right, 16, 10, 10]) },
];

/** A --leave's name and area, checked against a picture of `width` by `height`. */
function parseLeave(given, width, height) {
  const m = /^(.*\S)\s*=\s*(\d+),(\d+),(\d+),(\d+)$/.exec(given ?? "");
  if (!m) throw new Refused(`--leave takes "<name>=<x>,<y>,<width>,<height>" in pixels, not ${JSON.stringify(given)}`);
  const area = m.slice(2).map(Number);
  const [x, y, w, h] = area;
  if (!w || !h || x + w > width || y + h > height) {
    throw new Refused(`--leave ${JSON.stringify(given)} is empty or past the picture's ${width}x${height}`);
  }
  return { name: m[1], areas: [area] };
}

/** The places the pixels `points`, [x, y] each, fall in: those within GAP of each other in one, top to bottom. */
function places(points) {
  const found = [];
  for (const [x, y] of points) {
    // Joins every place this pixel is near, so two that grow together become one.
    const near = found.filter((p) => x >= p.left - GAP && x <= p.right + GAP && y >= p.top - GAP && y <= p.bottom + GAP);
    const place = { left: x, right: x, top: y, bottom: y, count: 1 };
    for (const p of near) {
      place.left = Math.min(place.left, p.left);
      place.right = Math.max(place.right, p.right);
      place.top = Math.min(place.top, p.top);
      place.bottom = Math.max(place.bottom, p.bottom);
      place.count += p.count;
      found.splice(found.indexOf(p), 1);
    }
    found.push(place);
  }
  return found.sort((a, b) => a.top - b.top || a.left - b.left);
}

function main(args) {
  const files = [];
  const given = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--leave") given.push(args[++i]);
    else files.push(args[i]);
  }
  if (files.length !== 2) throw new Refused(USAGE);
  const [[width, height, shown], [otherWidth, otherHeight, hidden]] = files.map(readPng);
  if (width !== otherWidth || height !== otherHeight) {
    console.log(`not equal: the sizes differ, ${width}x${height} and ${otherWidth}x${otherHeight}`);
    return 1;
  }
  const named = given.map((g) => parseLeave(g, width, height));
  // Why a bound: a pair with much of it left out would prove nothing of its kind, however equal the rest.
  const covered = named.reduce((sum, { areas: [[, , w, h]] }) => sum + w * h, 0);
  if (covered > (width * height) / 10) {
    throw new Refused(`--leave names ${covered} px in all, over a tenth of the picture: the pair would prove too little`);
  }
  const left = [...always(width), ...named].map((region) => ({ ...region, count: 0 }));
  const points = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (shown[y][x] === hidden[y][x]) continue;
      const region = left.find(({ areas }) => areas.some(([ax, ay, w, h]) => x >= ax && x < ax + w && y >= ay && y < ay + h));
      if (region) region.count++;
      else points.push([x, y]);
    }
  }
  for (const { name, areas, count } of left) {
    console.log(`left out: ${name}, ${areas.map((a) => a.join(",")).join(" and ")}: ${count} px differ`);
  }
  if (!points.length) {
    console.log(`equal: every other pixel of ${width}x${height}`);
    return 0;
  }
  const found = places(points);
  for (const p of found) {
    console.log(`different: ${p.left},${p.top},${p.right - p.left + 1},${p.bottom - p.top + 1}: ${p.count} px`);
  }
  console.log(`not equal: ${points.length} px differ in ${found.length} place${found.length === 1 ? "" : "s"}`);
  return 1;
}

// Why every error exits 2: an uncaught one would exit 1, which reads as two pictures that differ.
try {
  process.exitCode = main(process.argv.slice(2));
} catch (e) {
  console.error(e instanceof Refused ? e.message : `the pictures cannot be compared: ${e.message}`);
  process.exitCode = 2;
}
