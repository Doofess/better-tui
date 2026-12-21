// engine.mjs answers "what does the engine do": the running claude's version, its binary and the matching
// claude-code.d.ts, a pattern searched in the binary, or the d.ts printed. Here the engine is a stand-in claude.cmd on
// PATH, which is its own binary, and the d.ts lives in a temp folder of the test's own.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { describe, test } from "node:test";
import { runNode, SKIP, tempFolder } from "./live-check.mjs";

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
  const env = { ...process.env, PATH: bin + delimiter + process.env.PATH, TEMP: temp, TMP: temp };
  return { bin, types, env };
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

  test("an argument it does not know is refused with its usage", (t) => {
    const { env } = engine(t);
    for (const args of [["--Pattern"], ["--pattern"], ["x"]]) {
      const p = runNode("engine.mjs", args, { env });
      assert.equal(p.code, 2, JSON.stringify(args));
      assert.match(p.stderr, /usage: node .*engine\.mjs/);
    }
  });
});
