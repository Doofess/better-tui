// portable-terminal.ps1, the portable Terminal a hidden capture opens its window in (Doofess/better-tui#89): fetched
// from a releases folder of the test's own, so nothing is downloaded.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { pathToFileURL } from "node:url";
import { BUILD, LIVE_CHECK, SHARED, SKIP, SYSTEM32, tempFolder, VERSION, writeAll } from "./live-check.mjs";

/** A PC with version VERSION installed: its package's folder, the portable builds' (missing yet) and a releases folder
 * holding the portable zip of `portable`'s files, as microsoft/terminal's download address lays it out. */
function pc(t, portable = {}) {
  const root = tempFolder(t, "portable terminal ");
  const installed = join(root, "WindowsApps", `${BUILD}__8wekyb3d8bbwe`);
  // As in the real pair (1.25.3551.0): the package has its .winmd files alone, and a resources.pri of its own.
  writeAll(installed, { ...SHARED, "resources.pri": "the package's", "TerminalApp.winmd": "types", "AppxManifest.xml": "<x/>" });
  const releases = join(root, "releases");
  const cache = join(root, "cache");
  publish(root, { ...SHARED, "resources.pri": "the portable's", ...portable });
  return { root, installed, releases, cache };
}

/** Write the release's zip, holding `files`; one whose text is null is left out. */
function publish(root, files) {
  const work = join(root, "work");
  rmSync(work, { recursive: true, force: true });
  writeAll(join(work, `terminal-${VERSION}`), Object.fromEntries(Object.entries(files).filter(([, text]) => text !== null)));
  const folder = join(root, "releases", `v${VERSION}`);
  mkdirSync(folder, { recursive: true });
  const zip = join(folder, `${BUILD}.zip`);
  const p = spawnSync(join(SYSTEM32, "tar.exe"), ["-a", "-cf", zip, "-C", work, `terminal-${VERSION}`], { encoding: "utf8" });
  assert.equal(p.status, 0, p.stderr);
}

/** Run portable-terminal.ps1 for that PC; its exit code, output and the folder it names. */
function portable({ installed, releases, cache }) {
  const p = spawnSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-File", join(LIVE_CHECK, "portable-terminal.ps1"), "-Installed", installed,
      "-Cache", cache, "-Releases", pathToFileURL(releases).href],
    { encoding: "utf8", timeout: 120000, windowsHide: true },
  );
  const out = p.stdout + p.stderr;
  return { code: p.status, out, folder: p.stdout.trim().split(/\r?\n/).at(-1) };
}

describe("portable-terminal.ps1, the Terminal a hidden capture opens", { skip: SKIP }, () => {
  test("the installed version's official build is fetched once, checked and kept", (t) => {
    const at = pc(t);
    let run = portable(at);
    assert.equal(run.code, 0, run.out);
    assert.equal(run.folder, join(at.cache, BUILD));
    assert.equal(readFileSync(join(run.folder, "TerminalApp.dll"), "utf8"), SHARED["TerminalApp.dll"]);
    assert.deepEqual(readdirSync(at.cache), [BUILD], "nothing of the download is left beside it");
    renameSync(at.releases, `${at.releases} gone`);
    run = portable(at);
    assert.equal(run.code, 0, `the second capture downloads nothing\n${run.out}`);
    assert.equal(run.folder, join(at.cache, BUILD));
  });

  test("a build of an older version goes once the new one is there", (t) => {
    const at = pc(t);
    writeAll(join(at.cache, "Microsoft.WindowsTerminal_9.8.7.5_x64"), SHARED);
    writeAll(join(at.cache, "someone's own"), { "a.txt": "x" });
    assert.equal(portable(at).code, 0);
    assert.deepEqual(readdirSync(at.cache).sort(), [BUILD, "someone's own"]);
  });

  test("a build with a file that differs from the installed package's is no match, and is not kept", (t) => {
    const at = pc(t, { "TerminalApp.dll": "another app" });
    const { code, out } = portable(at);
    assert.equal(code, 1, out);
    assert.match(out, /TerminalApp\.dll differs from the installed package's/);
    assert.deepEqual(readdirSync(at.cache), []);
  });

  test("a build without a program or font the package has is no match", (t) => {
    const { code, out } = portable(pc(t, { "TerminalApp.dll": null }));
    assert.equal(code, 1, out);
    assert.match(out, /has no TerminalApp\.dll/);
  });

  test("a kept build that no longer matches is fetched again", (t) => {
    const at = pc(t);
    assert.equal(portable(at).code, 0);
    writeFileSync(join(at.cache, BUILD, "wt.exe"), "changed since");
    const { code, out, folder } = portable(at);
    assert.equal(code, 0, out);
    assert.equal(readFileSync(join(folder, "wt.exe"), "utf8"), SHARED["wt.exe"]);
  });

  test("a file the package lacks passes only as one of the two of the interface library, that one signed by Microsoft", (t) => {
    let at = pc(t, { "helper.dll": "x" });
    let run = portable(at);
    assert.equal(run.code, 1, run.out);
    assert.match(run.out, /helper\.dll is not in the installed package/);
    at = pc(t, { "Microsoft.UI.Xaml.dll": "unsigned" });
    run = portable(at);
    assert.equal(run.code, 1, run.out);
    assert.match(run.out, /Microsoft\.UI\.Xaml\.dll is not signed by Microsoft/);
    // A library Microsoft signed, any of Windows' own.
    const signed = join(at.root, "signed.dll");
    copyFileSync(join(SYSTEM32, "kernel32.dll"), signed);
    publish(at.root, { ...SHARED, "Microsoft.UI.Xaml.dll": readFileSync(signed), "Microsoft.UI.Xaml\\Assets\\NoiseAsset_256x256_PNG.png": "x" });
    run = portable(at);
    assert.equal(run.code, 0, run.out);
  });

  test("no download, an archive that is none and a package of another kind each say why", (t) => {
    let at = pc(t);
    rmSync(at.releases, { recursive: true });
    let run = portable(at);
    assert.equal(run.code, 1, run.out);
    assert.match(run.out, /could not be downloaded/);
    assert.deepEqual(readdirSync(at.cache), []);
    at = pc(t);
    writeFileSync(join(at.releases, `v${VERSION}`, `${BUILD}.zip`), "not a zip");
    run = portable(at);
    assert.equal(run.code, 1, run.out);
    assert.deepEqual(readdirSync(at.cache), []);
    const preview = join(at.root, "Microsoft.WindowsTerminalPreview_9.8.7.6_x64__8wekyb3d8bbwe");
    mkdirSync(preview);
    run = portable({ ...at, installed: preview });
    assert.equal(run.code, 1, run.out);
    assert.match(run.out, /no installed package of Windows Terminal/);
    assert.ok(!existsSync(join(at.cache, BUILD)));
  });
});
