// engine.mjs answers "what does the engine do": the running claude's version, its binary and the matching
// claude-code.d.ts, a pattern searched in the binary, or the d.ts printed. Here the engine is a stand-in claude.cmd on
// PATH, which is its own binary, and the d.ts lives in a temp folder of the test's own.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { describe, test } from "node:test";
import { LIVE_CHECK, runNode, SKIP, tempFolder } from "./live-check.mjs";

/** A PATH whose claude is a stand-in of version `version`, and a temp folder holding that version's d.ts. */
function engine(t, version = "2.1.999") {
  const folder = tempFolder(t, "engine ");
  const bin = join(folder, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "claude.cmd"), `@echo off\r\nrem RenderComponent StatusLine marker\r\necho ${version} (Claude Code)\r\n`);
  const temp = join(folder, "temp");
  const types = join(temp, "claude", "bundled-skills", version, "plugin-authoring", "types");
  mkdirSync(types, { recursive: true });
  writeFileSync(join(types, "claude-code.d.ts"), "export type RenderComponent = 'StatusLine'\n");
  const other = join(temp, "claude", "bundled-skills", "2.1.1", "plugin-authoring", "types");
  mkdirSync(other, { recursive: true });
  writeFileSync(join(other, "claude-code.d.ts"), "old\n");
  // Why every folder holding an rg goes: each test names the ripgrep it searches with, or none.
  const path = process.env.PATH.split(delimiter).filter((p) => p && !["rg.exe", "rg.cmd"].some((f) => existsSync(join(p, f))));
  const env = { ...process.env, PATH: [bin, ...path].join(delimiter), TEMP: temp, TMP: temp };
  return { bin, types, env };
}

/** A stand-in rg.exe in `bin`, built with Windows PowerShell's Add-Type: it prints `message` on stderr and exits
 * `code`, as ripgrep does for a pattern it refuses (2). */
function ripgrep(bin, message, code) {
  const source = `class P { static int Main() { System.Console.Error.WriteLine("${message}"); return ${code}; } }`;
  const p = spawnSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", `Add-Type -TypeDefinition '${source}' -OutputAssembly '${join(bin, "rg.exe")}' -OutputType ConsoleApplication`],
    { encoding: "utf8", windowsHide: true },
  );
  assert.equal(p.status, 0, p.stdout + p.stderr);
}

describe("engine.mjs, what the engine does", { skip: SKIP }, () => {
  test("it prints the version, the binary and the d.ts of that version", (t) => {
    const { bin, types, env } = engine(t);
    const p = runNode("engine.mjs", [], { env });
    assert.equal(p.code, 0, p.stdout + p.stderr);
    assert.match(p.stdout, /^version: 2\.1\.999 \(Claude Code\)$/m);
    assert.ok(p.stdout.includes(`binary:  ${join(bin, "claude.cmd")}`), p.stdout);
    assert.ok(p.stdout.includes(`types:   ${join(types, "claude-code.d.ts")}`), p.stdout);
  });

  test("--pattern searches the binary, --types prints the d.ts", (t) => {
    const { env } = engine(t);
    let p = runNode("engine.mjs", ["--pattern", "RenderComponent StatusLine"], { env });
    assert.equal(p.code, 0, p.stdout + p.stderr);
    assert.match(p.stdout, /rem RenderComponent StatusLine marker/);
    p = runNode("engine.mjs", ["--types"], { env });
    assert.match(p.stdout, /export type RenderComponent = 'StatusLine'/);
  });

  test("a reader that closes the pipe early ends it quietly, with exit 0", async (t) => {
    const { types, env } = engine(t);
    writeFileSync(join(types, "claude-code.d.ts"), "export type RenderComponent = 'StatusLine'\n".repeat(100000));
    const child = spawn(process.execPath, [join(LIVE_CHECK, "engine.mjs"), "--types"], { env, stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d) => {
      stderr += d;
    });
    // Why not at the first line, as `head -1`: console.log drops the error of its own write, and no later write raises
    // one, so the tool only failed where the pipe closed while the d.ts was being written.
    let stdout = "";
    child.stdout.on("data", (d) => {
      stdout += d;
      if (stdout.includes("export type RenderComponent")) child.stdout.destroy();
    });
    const code = await new Promise((resolve) => child.on("close", resolve));
    assert.equal(stderr, "");
    assert.equal(code, 0);
  });

  test("an output that cannot be written fails, saying why", (t) => {
    const { types, env } = engine(t);
    const readOnly = openSync(join(types, "claude-code.d.ts"), "r");
    t.after(() => closeSync(readOnly));
    for (const args of [[], ["--types"]]) {
      const p = spawnSync(process.execPath, [join(LIVE_CHECK, "engine.mjs"), ...args], { env, stdio: ["ignore", readOnly, "pipe"], encoding: "utf8" });
      assert.equal(p.status, 1, JSON.stringify(args));
      assert.match(p.stderr, /EBADF|EPERM/, JSON.stringify(args));
    }
  });

  test("without ripgrep, a pattern that is no regex exits 2 with why", (t) => {
    const { env } = engine(t);
    const p = runNode("engine.mjs", ["--pattern", "(unclosed"], { env });
    assert.equal(p.code, 2, p.stdout + p.stderr);
    assert.match(p.stderr, /--pattern .*\(unclosed.*: Invalid regular expression/);
  });

  test("a pattern ripgrep refuses exits 2 with ripgrep's own message", (t) => {
    const { bin, env } = engine(t);
    ripgrep(bin, "rg: look-around is not supported", 2);
    const p = runNode("engine.mjs", ["--pattern", "(?<=a)b"], { env });
    assert.equal(p.code, 2, p.stdout + p.stderr);
    assert.match(p.stderr, /rg: look-around is not supported/);
  });

  test("a ripgrep that finds nothing exits 0, and one that cannot start exits 2", (t) => {
    const { bin, env } = engine(t);
    ripgrep(bin, "", 1);
    assert.equal(runNode("engine.mjs", ["--pattern", "nowhere"], { env }).code, 0);
    const other = engine(t);
    writeFileSync(join(other.bin, "rg.cmd"), "@exit /b 0\r\n"); // a batch file, which Node starts only through a shell
    const p = runNode("engine.mjs", ["--pattern", "x"], { env: other.env });
    assert.equal(p.code, 2, p.stdout + p.stderr);
    assert.match(p.stderr, /rg.*could not start/);
  });

  test("an argument it does not know is refused with its usage", (t) => {
    const { env } = engine(t);
    for (const args of [["--Pattern"], ["--pattern"], ["x"]]) {
      const p = runNode("engine.mjs", args, { env });
      assert.equal(p.code, 2, JSON.stringify(args));
      assert.match(p.stderr, /usage: node .*engine\.mjs/);
    }
  });
});
