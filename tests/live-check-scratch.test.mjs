// empty-scratch.mjs empties one lead's folder in the standing scratch folder, C:\dev\livecheck-scratch\<lead name>,
// and refuses any other path (Doofess/claude-setup#224, Doofess/claude-setup#375). Every case runs against a fixture in a fresh temp
// folder, never the real folder: the refusals at the command line, the emptying through main() with the root set to
// the fixture's.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { describe, test } from "node:test";
import { pathToFileURL } from "node:url";
import { LIVE_CHECK, runNode, SKIP, tempFolder } from "./live-check.mjs";

const SCRATCH = "C:\\dev\\livecheck-scratch"; // the standing folder whose lead folders the script empties; no test runs on it
const LEAD = "better-tui-lead-485";
const { main } = SKIP ? {} : await import(pathToFileURL(join(LIVE_CHECK, "empty-scratch.mjs")).href);

function write(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return path;
}

/** A standing folder named as the real one, somewhere else: one lead's folder with files, and another's beside it. */
function fixture(t) {
  const tmp = tempFolder(t, "scratch test ");
  const root = join(tmp, "livecheck-scratch");
  const lead = join(root, LEAD);
  const files = [write(join(lead, "outside.txt"), "x"), write(join(lead, "lc-plain", "b.txt"), "y")];
  const others = [write(join(root, "other-lead", "lc-plain", "c.txt"), "z"), write(join(root, "loose.txt"), "w")];
  return { tmp, root, lead, files, others };
}

/** main() on `args` with the standing folder `root`; its exit code and what it said. */
function emptied(args, root) {
  const said = [];
  const code = main(args, root, (line) => said.push(line));
  return { code, out: said.join("\n") };
}

function junction(path, target) {
  const p = spawnSync("cmd", ["/d", "/c", "mklink", "/J", path, target], { encoding: "utf8" });
  assert.equal(p.status, 0, p.stdout + p.stderr);
}

describe("empty-scratch.mjs, a lead's live-check scratch folder", { skip: SKIP }, () => {
  test("every path but a lead's folder is refused, the bare root included, and nothing is touched", (t) => {
    const f = fixture(t);
    const lead = `${SCRATCH}\\${LEAD}`;
    const shapes = [
      [],
      [SCRATCH],
      ["C:/dev/livecheck-scratch"],
      [`${SCRATCH}\\`],
      ["C:\\dev"],
      [`${lead}\\lc-plain`],
      [`${lead}\\`],
      [`${lead}\\.`],
      [`${lead}\\..`],
      [`${SCRATCH}\\Better-Tui-Lead-485`],
      [`${SCRATCH}\\lead_one`],
      [`${SCRATCH}\\lead.one`],
      [`${SCRATCH}\\lead one`],
      [`${SCRATCH}\\..`],
      [`${SCRATCH}\\.`],
      [`${SCRATCH}\\\\${LEAD}`],
      [`${SCRATCH}\\..\\better-tui`],
      [`C:\\dev\\livecheck-scratch2\\${LEAD}`],
      [`D:\\dev\\livecheck-scratch\\${LEAD}`],
      [`livecheck-scratch\\${LEAD}`],
      [LEAD],
      ["."],
      ["~"],
      [homedir()],
      ["$SCRATCH"],
      [f.lead],
      [lead, lead],
    ];
    for (const args of shapes) {
      for (const given of [args, ["--remove", ...args]]) {
        const p = runNode("empty-scratch.mjs", given);
        assert.equal(p.code, 1, `${JSON.stringify(given)}\n${p.stdout}${p.stderr}`);
        assert.match(p.stdout, /refused/);
        assert.ok(p.stdout.includes(`${SCRATCH}\\<lead name>`), p.stdout); // it names the one shape it takes
      }
    }
    for (const args of [["--remove"], [lead, "--remove"], ["--rm", lead], ["-remove", lead], ["--remove", "--remove", lead]]) {
      assert.equal(runNode("empty-scratch.mjs", args).code, 1, JSON.stringify(args));
    }
    assert.ok([...f.files, ...f.others].every((p) => existsSync(p)));
  });

  test("a refusal names the root the script works on", (t) => {
    const f = fixture(t);
    for (const args of [[f.root], ["--remove", f.root]]) {
      const { code, out } = emptied(args, f.root);
      assert.equal(code, 1, out);
      assert.ok(out.includes(`${f.root}\\<lead name>`), out);
      assert.ok(out.includes(`${f.root.replaceAll("\\", "/")}/<lead name>`), out); // the usage's own spelling
      assert.ok(!out.includes(SCRATCH), out);
    }
  });

  test("a lead's folder is emptied and every other folder kept", (t) => {
    const f = fixture(t);
    for (const given of [f.lead, f.lead.replaceAll("\\", "/"), `${f.root.toUpperCase()}\\${LEAD}`]) {
      write(join(f.lead, "lc-plain", "b.txt"), "y");
      const { code, out } = emptied([given], f.root);
      assert.equal(code, 0, out);
      assert.deepEqual(readdirSync(f.lead), [], given);
      assert.ok(f.others.every((p) => existsSync(p)), given);
      assert.ok(out.includes(f.lead), out);
    }
  });

  test("a lead's first check makes its folder and the root", (t) => {
    const f = fixture(t);
    rmSync(f.root, { recursive: true });
    const { code, out } = emptied([f.lead], f.root);
    assert.equal(code, 0, out);
    assert.deepEqual(readdirSync(f.lead), []);
  });

  test("--remove takes a lead's folder away and keeps every other", (t) => {
    const f = fixture(t);
    for (const given of [f.lead, f.lead.replaceAll("\\", "/")]) {
      write(join(f.lead, "lc-plain", "b.txt"), "y");
      const { code, out } = emptied(["--remove", given], f.root);
      assert.equal(code, 0, out);
      assert.ok(!existsSync(f.lead), given);
      assert.ok(f.others.every((p) => existsSync(p)), given);
      assert.ok(out.includes(`removed ${f.lead}`), out);
    }
    const { code } = emptied(["--remove", f.lead], f.root); // already gone: nothing to do
    assert.equal(code, 0);
    assert.ok(existsSync(f.root));
  });

  test("a read-only file is emptied too", (t) => {
    // Doofess/claude-setup#225's review: a copied clone's .git objects are read-only.
    const f = fixture(t);
    chmodSync(f.files[0], 0o444);
    const { code, out } = emptied([f.lead], f.root);
    assert.equal(code, 0, out);
    assert.deepEqual(readdirSync(f.lead), []);
  });

  test("a junction inside is removed without following it", (t) => {
    const f = fixture(t);
    const outside = write(join(f.tmp, "outside", "keep.txt"), "k");
    junction(join(f.lead, "link"), dirname(outside));
    const { code, out } = emptied([f.lead], f.root);
    assert.equal(code, 0, out);
    assert.deepEqual(readdirSync(f.lead), []);
    assert.ok(existsSync(outside), "the junction's target and its files stay");
  });

  test("a junction in the folder's place or the root's is reported and its target kept", (t) => {
    const f = fixture(t);
    const inPlace = join(f.root, "junction-lead");
    junction(inPlace, f.lead);
    for (const args of [[inPlace], ["--remove", inPlace]]) {
      const { code, out } = emptied(args, f.root);
      assert.equal(code, 2, out);
      assert.ok(existsSync(inPlace));
    }
    const root = join(f.tmp, "junction-root");
    junction(root, f.root);
    for (const args of [[join(root, LEAD)], ["--remove", join(root, LEAD)]]) {
      const { code, out } = emptied(args, root);
      assert.equal(code, 2, out);
      assert.ok(out.includes(root), out);
    }
    assert.match(emptied([join(root, LEAD)], root).out, /could not empty /);
    assert.ok([...f.files, ...f.others].every((p) => existsSync(p)));
    assert.equal(basename(inPlace), "junction-lead");
  });
});
