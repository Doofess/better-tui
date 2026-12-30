// The project plugin's contract: it is named `dev`, its one skill resolves as `dev:live-check`, and every script the
// skill names is in its folder. These read files only, so they run on every platform, CI included.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { LIVE_CHECK, ROOT } from "./live-check.mjs";

const PLUGIN = join(ROOT, ".claude", "plugin");
const skill = () => readFileSync(join(LIVE_CHECK, "SKILL.md"), "utf8");

/** The skill's frontmatter as key to value (one line each). */
function frontmatter(text) {
  const block = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  assert.ok(block, "SKILL.md opens with a frontmatter block");
  return Object.fromEntries(block[1].split(/\r?\n/).map((line) => line.split(/:\s(.*)/s).slice(0, 2)));
}

test("the project plugin is named dev and holds the one skill live-check", () => {
  const manifest = JSON.parse(readFileSync(join(PLUGIN, ".claude-plugin", "plugin.json"), "utf8"));
  assert.equal(manifest.name, "dev");
  assert.deepEqual(readdirSync(join(PLUGIN, "skills")), ["live-check"]);
  const meta = frontmatter(skill());
  assert.equal(meta.name, "live-check");
  assert.match(meta.description, /^Use /);
});

test("every script the skill names is in its folder", () => {
  const named = new Set(skill().match(/[a-z-]+\.(?:mjs|ps1)\b/g));
  assert.ok(named.size >= 9, [...named].join(", "));
  for (const script of named) assert.ok(existsSync(join(LIVE_CHECK, script)), `${script} is named but missing`);
});

test("the skill and the live checker name the kinds of capture that open hidden as capture.ps1 lists them", () => {
  const list = /^\$hiddenKinds = @\((.*)\)/m.exec(readFileSync(join(LIVE_CHECK, "capture.ps1"), "utf8"))[1];
  const kinds = list.split(",").map((k) => k.trim().replace(/^'(.*)'$/, "$1")).filter(Boolean);
  const said = `Kinds that open hidden: ${kinds.map((k) => `\`${k}\``).join(", ") || "none"}.`;
  for (const file of [join(LIVE_CHECK, "SKILL.md"), join(ROOT, ".claude", "agents", "live-checker.md")]) {
    assert.ok(readFileSync(file, "utf8").includes(said), `${file}: ${said}`);
  }
});

test("every script in the skill's folder is one the skill names", () => {
  const text = skill();
  for (const file of readdirSync(LIVE_CHECK).filter((f) => f !== "SKILL.md")) {
    assert.ok(text.includes(file), `${file} is in the folder but the skill never names it`);
  }
});
