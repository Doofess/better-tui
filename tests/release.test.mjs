// What a user's Claude Code reads before it installs the plugin: the marketplace at the root and the plugin's manifest.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const ROOT = join(import.meta.dirname, "..");
const read = (...parts) => JSON.parse(readFileSync(join(ROOT, ...parts), "utf8"));

function entry() {
  const entries = read(".claude-plugin", "marketplace.json").plugins.filter((p) => p.name === "better-tui");
  assert.equal(entries.length, 1);
  return entries[0];
}

test("the manifest declares the plugin's minimum Claude Code, the marketplace entry none", () => {
  // Doofess/claude-setup#477 (the owner's decision of 2026-12-21): the floor is 2.1.353, the version every part of the
  // plugin was built and checked on. A plugin states it as `engines["claude-code"]` in plugin.json (d.ts 2.1.353:
  // honoured from 2.1.323; outside the range it is not installed, updated or loaded), never on the marketplace entry,
  // which nothing shows the engine reads (agent-wiki shared/notes/claude-code/
  // 2026-12-21-better-tui-minimum-engine-version-2.1.353.md). Here, as the plugin's own harness loads no manifest.
  assert.deepEqual(read("plugin", ".claude-plugin", "plugin.json").engines, { "claude-code": ">=2.1.353" });
  assert.equal(entry().engines, undefined);
});

test("CI runs the plugin's minimum Claude Code", () => {
  // Doofess/claude-setup#480: CI pins Claude Code at the plugin's floor, raised together with it, so every run proves
  // the minimum still works.
  const floor = read("plugin", ".claude-plugin", "plugin.json").engines["claude-code"].replace(/^>=/, "");
  const workflow = readFileSync(join(ROOT, ".github", "workflows", "ci.yml"), "utf8");
  assert.deepEqual([...workflow.matchAll(/CLAUDE_CODE_VERSION: "?([^"\s]+)/g)].map((m) => m[1]), [floor]);
});

test("the plugin's manifest is the one place its version is set", () => {
  // Doofess/claude-setup ADR 0003: a user gets a change only when the version goes up, so it is raised in one place,
  // the one the installed lead plugin's release check reads; a copy on the marketplace entry would drift from it.
  assert.match(read("plugin", ".claude-plugin", "plugin.json").version, /^\d+\.\d+\.\d+$/);
  assert.equal(entry().version, undefined);
});
