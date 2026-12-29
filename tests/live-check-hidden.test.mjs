// A capture on a hidden desktop (Doofess/better-tui#89): the portable Terminal it opens its window in, which kinds of
// capture take that way and what is left after it. The captures here run for real, desktop, window, picture and stop,
// with a stand-in Terminal (tests/fixtures/live-check/fake-terminal.cs), so no window shows and nothing is downloaded;
// one that falls back to today's way opens stand-in.ps1's off-screen window, as in live-check-capture.test.mjs.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
  copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { after, before, describe, test } from "node:test";
import { pathToFileURL } from "node:url";
import { readPng } from "../.claude/plugin/skills/live-check/png.mjs";
import { LIVE_CHECK, ROOT, SKIP, tempFolder, until } from "./live-check.mjs";

const FIXTURES = join(ROOT, "tests", "fixtures", "live-check");
const PC_LOCK = join(homedir(), ".claude", "claude-setup-plugins", "lead", "scripts", "machine_lock.py");
const VERSION = "9.8.7.6";
const BUILD = `Microsoft.WindowsTerminal_${VERSION}_x64`;
const SYSTEM32 = join(process.env.SystemRoot ?? "", "System32");

/** The files a portable build and the installed package of its version share, by path. */
const SHARED = {
  "WindowsTerminal.exe": "the Terminal",
  "wt.exe": "its launcher",
  "TerminalApp.dll": "its app",
  "defaults.json": "{}",
  "ProfileIcons\\one.png": "an icon",
};

function writeAll(folder, files) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(folder, name, ".."), { recursive: true });
    writeFileSync(join(folder, name), text);
  }
}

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

describe("capture.ps1 on a hidden desktop", { skip: SKIP }, () => {
  let fake; // the stand-in Terminal, tests/fixtures/live-check/fake-terminal.cs, compiled once
  let made;
  before(() => {
    made = mkdtempSync(join(tmpdir(), "fake terminal "));
    fake = join(made, "WindowsTerminal.exe");
    const csc = join(process.env.SystemRoot, "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
    const p = spawnSync(
      csc,
      ["/nologo", "/target:winexe", `/out:${fake}`, "/r:System.Windows.Forms.dll", "/r:System.Drawing.dll", join(FIXTURES, "fake-terminal.cs")],
      { encoding: "utf8", windowsHide: true },
    );
    assert.equal(p.status, 0, p.stdout + p.stderr);
  });
  after(() => rmSync(made, { recursive: true, force: true, maxRetries: 5 }));

  const SETTINGS = `{
    // a comment Terminal keeps
    "profiles": { "defaults": {}, "list": [ { "guid": "{61c54bbd-c2c6-5271-96e7-009a87ff44bf}", "name": "Mine", }, ], },
}`;

  /** A PC whose wt is the package's own, first on PATH, with a stand-in Terminal as its version; `build` false for one
   * with no portable build and none to download, `terminal` false for one whose WindowsTerminal.exe cannot start. The
   * skill is a copy, with `kinds` on its list. */
  function hiddenPc(t, { kinds = [], build = true, terminal = true } = {}) {
    const root = tempFolder(t, "hidden pc ");
    const [local, temp, out, config, skill] = ["local", "temp", "out", "config", "skill"].map((name) => join(root, name));
    for (const folder of [temp, out, config]) mkdirSync(folder);
    const settings = join(local, "Packages", "Microsoft.WindowsTerminal_8wekyb3d8bbwe", "LocalState", "settings.json");
    mkdirSync(join(settings, ".."), { recursive: true });
    writeFileSync(settings, SETTINGS);
    const installed = join(root, "WindowsApps", `${BUILD}__8wekyb3d8bbwe`);
    const cache = join(local, "better-tui-live-check", "terminal");
    for (const folder of [installed, ...(build ? [join(cache, BUILD)] : [])]) {
      writeAll(folder, SHARED);
      if (terminal) copyFileSync(fake, join(folder, "WindowsTerminal.exe"));
    }
    cpSync(LIVE_CHECK, skill, { recursive: true });
    const change = (name, from, to) => {
      const text = readFileSync(join(skill, name), "utf8");
      assert.match(text, from);
      writeFileSync(join(skill, name), text.replace(from, to));
    };
    change("capture.ps1", /^\$hiddenKinds = @\(.*\)/m, `$hiddenKinds = @(${kinds.map((k) => `'${k}'`).join(", ")})`);
    change("portable-terminal.ps1", /https:\/\/github\.com\/microsoft\/terminal\/releases\/download/, pathToFileURL(join(root, "no releases")).href);
    const env = {
      ...process.env,
      LOCALAPPDATA: local, TEMP: temp, TMP: temp, CLAUDE_CONFIG_DIR: config, LEAD_MACHINE_LOCK: join(config, "machine.lock"),
      PATH: installed + delimiter + process.env.PATH, FAKE_OUT: out, FAKE_SLEEP_MS: "300", QUIET_WINDOW: "1",
    };
    delete env.LEAD_MACHINE_LOCK_HELD; // as in live-check-capture.test.mjs: this suite's own lock is not the capture's
    const png = join(root, "pictures", "a.png");
    const command = `. '${join(FIXTURES, "stand-in.ps1")}'; & '${join(skill, "capture.ps1")}' -Out '${png}' -Checkout '${ROOT}' `;
    return { root, temp, out, settings, png, env, cache, args: (options) => ["-NoProfile", "-NonInteractive", "-Command", `${command}${options}; exit $LASTEXITCODE`] };
  }

  /** Run a capture there; its exit code and output. */
  function capture(at, options = "", env = {}) {
    const p = spawnSync("powershell.exe", at.args(options), { env: { ...at.env, ...env }, encoding: "utf8", timeout: 200000, windowsHide: true });
    return { code: p.status, out: p.stdout + p.stderr };
  }
  const told = (at, name) => readFileSync(join(at.out, name), "utf8");
  const own = (out) => /^started: /m.test(out); // whether the window opened as today, through Start-Process
  /** Whether nothing of a hidden capture is left: no Terminal, no file of its own in the temp folder, no entry in
   * Terminal's settings. Its desktop goes with its last process. */
  const nothingLeft = (at) => running(at).length === 0 && readdirSync(at.temp).filter((f) => f.startsWith("livecheck-")).length === 0 &&
    readFileSync(at.settings, "utf8") === SETTINGS;
  /** The programs that run from that PC's folders: the stand-in Terminals and demos. */
  function running(at) {
    const p = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      `Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith('${at.root}\\') } | ForEach-Object { "$($_.Id) $($_.Path)" }`], { encoding: "utf8", windowsHide: true });
    return p.stdout.split(/\r?\n/).filter(Boolean);
  }

  test("-Window hidden pictures a window on a desktop of its own, in a copy of the Terminal, and leaves nothing", (t) => {
    const at = hiddenPc(t);
    const { code, out } = capture(at, "-Window hidden");
    assert.equal(code, 0, out);
    assert.ok(!own(out), out);
    const token = /livecheck-[0-9a-f]{32}/.exec(out)[0];
    assert.equal(told(at, "desktop.txt"), token);
    assert.equal(told(at, "path.txt").toLowerCase(), `${join(at.temp, `${token}.terminal`)}\\`.toLowerCase());
    assert.match(told(at, "args.txt"), /^-w\nnew\n--size\n120,30\n--title\nLIVECHK[0-9a-f]{8}\n[\s\S]*\nclaude\.exe\n--no-chrome\n/);
    assert.equal(told(at, "settings.json"), SETTINGS);
    const [width, height, rows] = readPng(at.png);
    assert.deepEqual([width, height, rows[80][120]], [240, 120, 0x123456], "the window's own picture");
    assert.match(out, /closed its window, LIVECHK[0-9a-f]{8}, on its hidden desktop/);
    assert.ok(nothingLeft(at), `${readdirSync(at.temp)} ${running(at)}`);
  });

  test("with no kind on the list, and with -Window shown, a capture opens as today and makes nothing ready", (t) => {
    const at = hiddenPc(t);
    let { code, out } = capture(at);
    assert.equal(code, 0, out);
    assert.ok(own(out), out);
    assert.doesNotMatch(out, /hidden (desktop|way)|user's desktop/);
    assert.deepEqual(readdirSync(at.cache), [BUILD], "the build is as it was");
    const listed = hiddenPc(t, { kinds: ["still"] });
    ({ code, out } = capture(listed, "-Window shown"));
    assert.equal(code, 0, out);
    assert.ok(own(out), out);
    for (const pc of [at, listed]) assert.deepEqual(readdirSync(pc.out), [], "no Terminal of its own was started");
  });

  test("a capture opens hidden once each of its kinds is on the list, and one that is kept never", (t) => {
    const at = hiddenPc(t, { kinds: ["still", "-NoColor"] });
    for (const [options, shown] of [
      ["-Columns 100 -NoStatusLine -ReducedMotion", false],
      ["-NoColor", false],
      ["-NoColor -Links on", true],
      ["-Prompt 'hello there'", true],
      ["-Keep", true],
    ]) {
      const { code, out } = capture(at, options);
      assert.equal(code, 0, `${options}\n${out}`);
      assert.equal(own(out), shown, `${options}\n${out}`);
    }
  });

  test("a hidden tab's temporary profile is in the user's settings and in the copy's, and goes as today", { skip: !existsSync(PC_LOCK) && "no installed lead plugin lock" }, (t) => {
    const at = hiddenPc(t);
    const { code, out } = capture(at, "-Window hidden -Background d0d0d0");
    // The stand-in's window is no #D0D0D0, which fails such a capture as today.
    assert.match(out, /the picture's most common colour is #123456, not #D0D0D0/);
    assert.equal(code, 1, out);
    assert.match(out, /the demo tab is in Terminal profile \{[0-9a-f-]{36}\}, as asked/);
    const seen = told(at, "settings.json");
    assert.equal([...seen.matchAll(/"name":"livecheck-[0-9a-f]{32}"/g)].length, 2, "its profile and its scheme");
    assert.match(out, /took temporary profile [\s\S]*took temporary scheme /);
    assert.ok(nothingLeft(at), `${readdirSync(at.temp)} ${running(at)}`);
  });

  test("a hidden tab in another profile gets one more window, in a copy of its own, then fails the capture as today", { skip: !existsSync(PC_LOCK) && "no installed lead plugin lock" }, (t) => {
    const at = hiddenPc(t);
    const { code, out } = capture(at, "-Window hidden -Font Consolas", { FAKE_TERMINAL: "another profile" });
    assert.equal(code, 1, out);
    assert.match(out, /capture failed: the demo tab reported Terminal profile '\{0\}', not .*, twice\./);
    assert.equal(told(at, "starts.txt"), "started\nstarted\n");
    assert.ok(!own(out), out);
    assert.ok(nothingLeft(at), `${readdirSync(at.temp)} ${running(at)}`);
  });

  test("with no portable build, one that does not match or one that cannot start, a listed kind opens as today and says why", (t) => {
    for (const [setup, why] of [
      [{ build: false }, "could not be downloaded"],
      [{ build: "changed" }, "could not be downloaded"], // the kept one is no match, so it is fetched again
      [{ terminal: false }, ""],
    ]) {
      const at = hiddenPc(t, { kinds: ["still"], ...setup });
      if (setup.build === "changed") writeFileSync(join(at.cache, BUILD, "TerminalApp.dll"), "another app");
      const { code, out } = capture(at);
      assert.equal(code, 0, out);
      const said = /^the demo's window opens on the user's desktop, as the hidden way cannot be taken: (.+)$/m.exec(out);
      assert.ok(said?.[1].includes(why), out);
      assert.ok(own(out), out);
      assert.ok(existsSync(at.png), out);
      assert.ok(nothingLeft(at), `${readdirSync(at.temp)} ${running(at)}`);
    }
  });

  test("asked for by name, the hidden way that cannot be taken stops the capture, and no window opens", (t) => {
    let at = hiddenPc(t, { build: false });
    let { code, out } = capture(at, "-Window hidden");
    assert.equal(code, 1, out);
    assert.match(out, /refused: -Window hidden cannot be done, and nothing opened on the user's desktop: .*could not be downloaded/);
    assert.ok(!own(out), out);
    assert.ok(!existsSync(join(at.png, "..")), "the picture's folder is not made");
    at = hiddenPc(t, { terminal: false });
    ({ code, out } = capture(at, "-Window hidden"));
    assert.equal(code, 1, out);
    assert.match(out, /capture failed: -Window hidden cannot be done/);
    assert.ok(!own(out), out);
    assert.ok(nothingLeft(at), `${readdirSync(at.temp)} ${running(at)}`);
  });

  test("a hidden demo whose window never comes, or takes no close, leaves nothing", (t) => {
    for (const [how, code, said] of [["no window", 1, /window not found/], ["stays", 0, /saved /]]) {
      const at = hiddenPc(t);
      const run = capture(at, "-Window hidden", { FAKE_TERMINAL: how });
      assert.equal(run.code, code, run.out);
      assert.match(run.out, said);
      assert.match(run.out, /stopped WindowsTerminal\.exe \d+, its own Terminal's/);
      assert.ok(nothingLeft(at), `${readdirSync(at.temp)} ${running(at)}`);
    }
  });

  test("a hidden capture that is killed leaves nothing, alone or with every process under it", { skip: !existsSync(PC_LOCK) && "no installed lead plugin lock" }, async (t) => {
    for (const tree of [[], ["/T"]]) {
      const at = hiddenPc(t);
      const claude = join(at.root, "claude.exe");
      copyFileSync(join(SYSTEM32, "cmd.exe"), claude);
      const child = spawn("powershell.exe", at.args("-Window hidden -Background d0d0d0 -Wait 60"), {
        env: { ...at.env, FAKE_CLAUDE: claude, FAKE_SLEEP_MS: "2000" }, stdio: "ignore", windowsHide: true,
      });
      assert.ok(await until(() => existsSync(join(at.out, "desktop.txt")), 60000), "the demo started");
      assert.match(readFileSync(at.settings, "utf8"), /"name":"livecheck-/);
      assert.ok(running(at).length >= 1);
      spawnSync("taskkill.exe", ["/PID", String(child.pid), ...tree, "/F"], { windowsHide: true });
      assert.ok(await until(() => nothingLeft(at), 60000), `${tree} ${readdirSync(at.temp)} ${running(at)} ${readFileSync(at.settings, "utf8")}`);
    }
  });

  test("the skill and the live checker name the kinds on the list, as they are", () => {
    const list = /^\$hiddenKinds = @\((.*)\)/m.exec(readFileSync(join(LIVE_CHECK, "capture.ps1"), "utf8"))[1];
    const kinds = list.split(",").map((k) => k.trim().replace(/^'(.*)'$/, "$1")).filter(Boolean);
    const said = kinds.length ? kinds.map((k) => `\`${k}\``).join(", ") : "none";
    for (const file of [join(LIVE_CHECK, "SKILL.md"), join(ROOT, ".claude", "agents", "live-checker.md")]) {
      assert.ok(readFileSync(file, "utf8").includes(`Kinds that open hidden: ${said}.`), `${file}: Kinds that open hidden: ${said}.`);
    }
  });
});
