// scripts/test.mjs, `npm test`, takes claude-setup's machine-wide lock where it is installed, running the lock with the
// python its own lookup found (Doofess/better-tui#5 review finding 6). Each case runs the script with a home of the
// test's own, whose lock is a stand-in, and a PATH holding only what the case puts there: no step of the suite runs.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { tempFolder } from "./live-check.mjs";

const SCRIPT = join(import.meta.dirname, "..", "scripts", "test.mjs");
const LOCK = [".claude", "claude-setup-plugins", "lead", "scripts", "machine_lock.py"];

function write(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return path;
}

/** Run `npm test`'s script with `home` as the home folder and `path` as the whole PATH. */
function npmTest(home, path) {
  const env = { ...process.env, HOME: home, USERPROFILE: home, PATH: path };
  for (const name of ["Path", "CI", "LEAD_MACHINE_LOCK_HELD"]) delete env[name];
  const p = spawnSync(process.execPath, [SCRIPT], { env, encoding: "utf8", timeout: 60000 });
  return { code: p.status, err: p.stderr };
}

test("with the lock installed and no python, it stops with a line rather than run unlocked", (t) => {
  const tmp = tempFolder(t, "npm test ");
  write(join(tmp, "home", ...LOCK), "");
  const { code, err } = npmTest(join(tmp, "home"), join(tmp, "empty"));
  assert.equal(code, 1, err);
  assert.match(err, /no python on PATH/);
  assert.doesNotMatch(err, /could not start/);
});

test("the lock runs under the python the lookup found, python3 off Windows", { skip: process.platform === "win32" &&
  "on Windows the lookup tries python alone, the name the lock used before" }, (t) => {
  const tmp = tempFolder(t, "npm test ");
  const lock = write(join(tmp, "home", ...LOCK), "");
  const marker = join(tmp, "lock ran");
  // A python3 that answers --version and, run as the lock, writes down its arguments.
  const python3 = write(join(tmp, "bin", "python3"),
    `#!/bin/sh\n[ "$1" = --version ] && exit 0\nprintf '%s\\n' "$@" > '${marker}'\n`);
  chmodSync(python3, 0o755);
  const { code, err } = npmTest(join(tmp, "home"), join(tmp, "bin"));
  assert.equal(code, 0, err);
  assert.ok(existsSync(marker), err);
  assert.deepEqual(readFileSync(marker, "utf8").split("\n").slice(0, 3), ["-I", "-S", lock]);
});
