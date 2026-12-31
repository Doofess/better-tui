// scripts/test.mjs, `npm test`, takes claude-setup's machine-wide lock where it is installed, running the lock with the
// python its own lookup found (Doofess/better-tui#5 review finding 6). Each case runs the script with a home of the
// test's own, whose lock is a stand-in, and a PATH holding only what the case puts there, so no step of the suite runs;
// the one-file case that passes has the real PATH.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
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

/** Run `npm test`'s script, with `args` after its `--`, `home` as the home folder, `path` as the whole PATH and
 * `extraEnv` as extra environment variables. */
function npmTest(home, path, args = [], extraEnv = {}) {
  const env = { ...process.env, HOME: home, USERPROFILE: home, PATH: path, ...extraEnv };
  for (const name of ["Path", "CI", "LEAD_MACHINE_LOCK_HELD"]) delete env[name];
  const p = spawnSync(process.execPath, [SCRIPT, ...args], { env, encoding: "utf8", timeout: 60000 });
  return { code: p.status, out: p.stdout, err: p.stderr };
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

// `npm test -- <name>`: one file of the plugin's suite by itself (Doofess/better-tui#91). Each case has the stand-in
// lock installed, so a run that took it would show.
test("a name no test file of the plugin has, or two names, runs nothing and lists the names", (t) => {
  const tmp = tempFolder(t, "npm test ");
  write(join(tmp, "home", ...LOCK), "");
  for (const args of [["nope"], ["links", "bounds"]]) {
    const { code, err } = npmTest(join(tmp, "home"), join(tmp, "empty"), args);
    assert.equal(code, 1, err);
    for (const name of ["bar", "links", "overflow"]) assert.match(err, new RegExp(`\\b${name}\\b`));
    assert.doesNotMatch(err, /could not start|no python/);
  }
});

// The quickest file of the plugin's suite, and never a long one: the case that passes runs it for real, and `links` took
// more than the 60 s `npmTest` gives on GitHub's Windows runner (Doofess/better-tui#116). Which file it is shows nothing.
const QUICK = "turn";

/** Run `npm test -- <QUICK>` with `path` as the whole PATH, the stand-in lock installed and a temporary folder of its own,
 * `temp` in the result. */
function npmTestOne(t, path) {
  const tmp = tempFolder(t, "npm test ");
  write(join(tmp, "home", ...LOCK), "");
  const temp = join(tmp, "temp");
  mkdirSync(temp);
  return { temp, ...npmTest(join(tmp, "home"), path, [QUICK], { TEMP: temp, TMP: temp, TMPDIR: temp }) };
}

test("one file that fails ends saying so, exits 1 and leaves no folder behind", (t) => {
  // With no `claude` on PATH the run fails without a failing test in the plugin.
  const { code, err, temp } = npmTestOne(t, tempFolder(t, "empty "));
  assert.equal(code, 1, err);
  assert.equal(err.trimEnd().split("\n").at(-1), `npm test: one file only, ${QUICK}.test.tsx: failed`);
  assert.deepEqual(readdirSync(temp), []);
});

test("one file runs alone, without the lock, from a folder it removes, and ends saying it is one file", (t) => {
  // The real `claude`: Windows starts no script by that name, so no stand-in can take its place there.
  const { code, out, err, temp } = npmTestOne(t, process.env.PATH);
  assert.equal(code, 0, out + err);
  assert.match(out + err, new RegExp(`^tests[\\\\/]${QUICK}\\.test\\.tsx:$`, "m"));
  assert.match(out + err, /^Ran \d+ tests across 1 file\./m);
  assert.equal(err.trimEnd().split("\n").at(-1), `npm test: one file only, ${QUICK}.test.tsx: passed`);
  assert.doesNotMatch(err, /machine-wide lock/);
  assert.deepEqual(readdirSync(temp, { recursive: true }).filter((f) => f.includes(`${QUICK}.test`)), []);
});
