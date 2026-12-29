// What the live-check tests (tests/live-check-*.test.mjs) share: where the skill's scripts are, when the tests run,
// and how they run a script. The skill is the project plugin's `dev:live-check` (.claude/plugin/skills/live-check),
// extracted from Doofess/claude-setup's live check (Doofess/claude-setup#485).
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";

export const ROOT = join(import.meta.dirname, "..");
export const LIVE_CHECK = join(ROOT, ".claude", "plugin", "skills", "live-check");

/** Why the live-check tests skip, or false where they run. Why (Doofess/claude-setup#480): they drive Windows
 * Terminal's windows and consoles on the owner's PCs, so they run on Windows with `wt` on PATH, and skip in CI, whose
 * runners draw no Terminal window. */
function skipReason() {
  if (process.platform !== "win32") return "the live check drives Windows Terminal: Windows only";
  if (process.env.CI) return "a CI runner draws no Windows Terminal window";
  if (spawnSync("where.exe", ["wt"], { stdio: "ignore" }).status !== 0) return "no Windows Terminal (wt) on PATH";
  return false;
}
export const SKIP = skipReason();

/** A fresh temp folder, removed after the test `t`. */
export function tempFolder(t, prefix) {
  const folder = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }));
  return folder;
}

/** Run a script of the skill with node, `input` on its stdin; its exit code, stdout and stderr. */
export function runNode(script, args = [], { input = "", env, timeout = 60000 } = {}) {
  const p = spawnSync(process.execPath, [join(LIVE_CHECK, script), ...args], {
    input,
    env: env ?? process.env,
    encoding: "utf8",
    timeout,
  });
  return { code: p.status, stdout: p.stdout, stderr: p.stderr };
}

/** Start a script of the skill with node, `input` written to its stdin and closed, or with `input` null left open;
 * the child, killed after `t`. */
export function startNode(t, script, args = [], input = "") {
  const child = spawn(process.execPath, [join(LIVE_CHECK, script), ...args], { stdio: ["pipe", "pipe", "ignore"] });
  let out = "";
  child.stdout.on("data", (d) => {
    out += d;
  });
  child.ended = new Promise((resolve) => child.on("exit", (code) => resolve(code)));
  child.output = () => out;
  t.after(() => child.exitCode === null && child.kill());
  if (input !== null) child.stdin.end(input);
  return child;
}

/** Write `pixels`, rows of [r, g, b], as an 8-bit PNG of colour type 2 (RGB) or 6 (RGBA, opaque), each scanline
 * filtered by the next of `filters` (0 none, 1 sub, 2 up, 3 average, 4 Paeth), as a capture's PNG may be. */
export function pngFile(path, pixels, colour = 2, filters = [0]) {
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

/** Wait until `check()` holds, at most `ms`; whether it did. */
export async function until(check, ms = 10000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (check()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return check();
}
