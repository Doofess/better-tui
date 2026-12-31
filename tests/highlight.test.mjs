// highlight.js as the plugin ships it (Doofess/better-tui#117, ADR 0009): each file is as `scripts/highlight.mjs` wrote it,
// by the checksums it wrote beside them, with no network. A library nobody here reads line by line must not drift unseen.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const ROOT = join(import.meta.dirname, "..");
const LIBRARY = join(ROOT, "plugin", "hooks", "vendor", "highlight");
const { version, files } = JSON.parse(readFileSync(join(LIBRARY, "SOURCE.json"), "utf8"));

const onDisk = readdirSync(LIBRARY, { recursive: true })
  .map((name) => name.replaceAll("\\", "/"))
  .filter((name) => statSync(join(LIBRARY, name)).isFile() && name !== "SOURCE.json");

test("each file of the library is the one the script wrote, none is missing and none is added", () => {
  assert.deepEqual(onDisk.sort(), Object.keys(files).sort());
  for (const [name, { sha256 }] of Object.entries(files)) {
    const found = createHash("sha256").update(readFileSync(join(LIBRARY, name))).digest("hex");
    assert.equal(found, sha256, `${name} was edited; to bring the library up to date run: node scripts/highlight.mjs <version>`);
  }
});

test("the licence is beside the library, and the core says the version its list names", () => {
  assert.match(readFileSync(join(LIBRARY, "LICENSE"), "utf8"), /BSD 3-Clause License\s+Copyright \(c\) 2006, Ivan Sagalaev/);
  assert.ok(readFileSync(join(LIBRARY, "core.js"), "utf8").includes(`var version = "${version}";`));
});

test("the library is readable source, each file under the plugin directory's 256 KiB", () => {
  for (const name of onDisk) {
    const text = readFileSync(join(LIBRARY, name), "utf8");
    assert.ok(Buffer.byteLength(text) < 256 * 1024, name);
    assert.ok(text.length / text.split("\n").length < 200, `${name} is minified`);
  }
});
