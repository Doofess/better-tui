// The plugin spells every private-use glyph as an escape (Doofess/claude-setup#238).
// The Edit tool cannot match a line holding a literal Nerd Font glyph, so a builder fell back to a script, which skips
// the after-edit lint. Written as `\u{...}`, every line stays editable. The plugin's own harness cannot hold this: it
// sees the transpiled module, where an escape is already the literal character.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";

const ROOT = join(import.meta.dirname, "..");
const PLUGIN = join(ROOT, "plugin");
const FOLDERS = ["hooks", "tests"]; // the hook sources and the tests that hold the glyphs they draw

// The Basic Multilingual Plane's private-use area and the two supplementary private-use planes (15 and 16).
const PRIVATE_USE = /[\u{E000}-\u{F8FF}\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]/gu;

/** Each literal private-use character in `folders` under `base`, as `path:line: U+XXXX`. */
function literals(base, folders) {
  const found = [];
  for (const folder of folders) {
    const files = readdirSync(join(base, folder), { recursive: true, withFileTypes: true }).filter((e) => e.isFile());
    for (const file of files) {
      const path = join(file.parentPath, file.name);
      readFileSync(path, "utf8")
        .split("\n")
        .forEach((line, i) => {
          for (const [char] of line.matchAll(PRIVATE_USE)) {
            const code = char.codePointAt(0).toString(16).toUpperCase().padStart(4, "0");
            found.push(`${relative(base, path)}:${i + 1}: U+${code}`);
          }
        });
    }
  }
  return found;
}

test("no literal private-use glyph in the hooks or their tests", () => {
  assert.deepEqual(literals(PLUGIN, FOLDERS), [], "write each as a \\u{...} escape, as NERD's model: '\\u{F06A9}' in plugin/hooks/icons.ts");
});

test("the scan finds a literal glyph from each private-use area", (t) => {
  const base = mkdtempSync(join(tmpdir(), "glyphs-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  mkdirSync(join(base, "hooks", "deep"), { recursive: true });
  // Built from escapes, so this file itself holds no literal glyph.
  writeFileSync(join(base, "hooks", "deep", "a.tsx"), `const ok = '\\u{F06A9}';\nconst bad = '${"\u{E0A0}"}';\n`);
  writeFileSync(join(base, "hooks", "b.ts"), `x\ny\n'${"\u{F06A9}"}' + '${"\u{10FFFD}"}'\n`);
  assert.deepEqual(literals(base, ["hooks"]).sort(), [
    `${join("hooks", "b.ts")}:3: U+10FFFD`,
    `${join("hooks", "b.ts")}:3: U+F06A9`,
    `${join("hooks", "deep", "a.tsx")}:2: U+E0A0`,
  ]);
});

test("the scan reads the sources it guards", () => {
  // A moved folder would leave the scan above with nothing to read, and so green.
  for (const [folder, name] of [["hooks", "register.tsx"], ["tests", "agents.test.tsx"]]) {
    assert.ok(existsSync(join(PLUGIN, folder, name)), `${folder}/${name} moved: point FOLDERS at it`);
  }
});
