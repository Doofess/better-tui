// Reads a capture's PNG, for contrast.mjs and compare.mjs: no program of its own.
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

/** [width, height, rows of colours] of an 8-bit RGB or RGBA PNG, as capture.ps1 saves one, each colour a number,
 * 0xrrggbb. Throws when it cannot. */
export function readPng(path) {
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
