// A capture on a hidden desktop (Doofess/better-tui#89): which kinds of capture take that way and what is left after
// it. The captures here run for real, desktop, window, picture and stop, with a stand-in Terminal
// (tests/fixtures/live-check/fake-terminal.cs), so no window shows and nothing is downloaded; one that falls back to
// the user's desktop opens stand-in.ps1's off-screen window, as in live-check-capture.test.mjs. The tests run side by side,
// each on a PC of its own (hiddenPc).
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { after, before, describe, test } from "node:test";
import { pathToFileURL } from "node:url";
import { readPng } from "../.claude/plugin/skills/live-check/png.mjs";
import { BUILD, each, LIVE_CHECK, ROOT, runShell, runShellNow, SHARED, SKIP, SYSTEM32, tempFolder, until, writeAll } from "./live-check.mjs";

const FIXTURES = join(ROOT, "tests", "fixtures", "live-check");
const PC_LOCK = join(homedir(), ".claude", "claude-setup-plugins", "lead", "scripts", "machine_lock.py");

describe("capture.ps1 on a hidden desktop", { skip: SKIP, concurrency: true }, () => {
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
   * skill is a copy, with `kinds` on its list, or with `kinds` null its own list. */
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
    if (kinds) change("capture.ps1", /^\$hiddenKinds = @\(.*\)/m, `$hiddenKinds = @(${kinds.map((k) => `'${k}'`).join(", ")})`);
    change("portable-terminal.ps1", /https:\/\/github\.com\/microsoft\/terminal\/releases\/download/, pathToFileURL(join(root, "no releases")).href);
    const env = {
      ...process.env,
      LOCALAPPDATA: local, TEMP: temp, TMP: temp, CLAUDE_CONFIG_DIR: config, LEAD_MACHINE_LOCK: join(config, "machine.lock"),
      PATH: installed + delimiter + process.env.PATH, FAKE_OUT: out, FAKE_SLEEP_MS: "300", QUIET_WINDOW: "1",
    };
    delete env.LEAD_MACHINE_LOCK_HELD; // as in live-check-capture.test.mjs: this suite's own lock is not the capture's
    delete env.LIVECHECK_MARK; // the saved themes lie in this PC's own LOCALAPPDATA
    const png = join(root, "pictures", "a.png");
    const line = `& '${join(skill, "capture.ps1")}' -Out '${png}' -Checkout '${ROOT}' `;
    const session = (commands) => ["-NoProfile", "-NonInteractive", "-Command", `. '${join(FIXTURES, "stand-in.ps1")}'; ${commands}; exit $LASTEXITCODE`];
    // Why the shortest wait: each of its seconds takes FAKE_SLEEP_MS here.
    return { root, temp, out, settings, png, env, cache, line, session, args: (options) => session(line + (/-Wait /.test(options) ? "" : "-Wait 5 ") + options) };
  }

  /** Run a capture there; its exit code and output. */
  async function capture(at, options = "", env = {}) {
    const p = await runShell("powershell.exe", at.args(options), { env: { ...at.env, ...env }, timeout: 200000 });
    return { code: p.status, out: p.stdout + p.stderr };
  }
  const told = (at, name) => readFileSync(join(at.out, name), "utf8");
  const own = (out) => /^started: /m.test(out); // whether the window opened on the user's desktop, through Start-Process
  const leftFiles = (at) => readdirSync(at.temp).filter((f) => f.startsWith("livecheck-"));
  /** Whether nothing of a hidden capture is left: no Terminal, no file of its own in the temp folder, no entry in
   * Terminal's settings. Its desktop goes with its last process. */
  const nothingLeft = async (at) =>
    leftFiles(at).length === 0 && readFileSync(at.settings, "utf8") === SETTINGS && (await running(at)).length === 0;
  const assertNothingLeft = async (at, said = "") =>
    assert.ok(await nothingLeft(at), `${said} ${leftFiles(at)} ${await running(at)} ${readFileSync(at.settings, "utf8")}`);
  /** The programs that run from that PC's folders: the stand-in Terminals and demos. */
  async function running(at) {
    const p = await runShellNow("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith('${at.root}\\') } | ForEach-Object { "$($_.ProcessId) $($_.ExecutablePath)" }`]);
    assert.equal(p.status, 0, p.stderr);
    return p.stdout.split(/\r?\n/).filter(Boolean);
  }

  // First, as it waits the longest: a capture killed alone is cleared only 20 s after its start, past the boot canary.
  test("a hidden capture that is killed leaves nothing, alone or with every process under it", { skip: !existsSync(PC_LOCK) && "no installed lead plugin lock" }, async (t) => {
    await each([[], ["/T"]], async (tree) => {
      const at = hiddenPc(t);
      const claude = join(at.root, "claude.exe");
      copyFileSync(join(SYSTEM32, "cmd.exe"), claude);
      const theme = join(at.env.CLAUDE_CONFIG_DIR, "themes", "better-tui-dark.json");
      writeAll(join(theme, ".."), { "better-tui-dark.json": "the user's" });
      const child = spawn("powershell.exe", at.args("-Window hidden -Background d0d0d0 -Wait 60"), {
        env: { ...at.env, FAKE_CLAUDE: claude, FAKE_SLEEP_MS: "2000" }, stdio: "ignore", windowsHide: true,
      });
      assert.ok(await until(() => existsSync(join(at.out, "desktop.txt")), 60000), "the demo started");
      writeFileSync(theme, "the demo's"); // as its better-tui does at its start
      assert.match(readFileSync(at.settings, "utf8"), /"name":"livecheck-/);
      assert.ok((await running(at)).length >= 1);
      assert.equal(child.exitCode, null, "the capture still ran when it was killed");
      spawnSync("taskkill.exe", ["/PID", String(child.pid), ...tree, "/F"], { windowsHide: true });
      const back = () => readFileSync(theme, "utf8") === "the user's";
      await until(async () => back() && (await nothingLeft(at)), 60000);
      await assertNothingLeft(at, tree);
      assert.ok(back(), "the user's theme is put back with no capture after it");
      const putBack = () => runShell("pwsh", ["-NoProfile", "-NonInteractive", "-File", join(LIVE_CHECK, "put-back.ps1")], { env: at.env, timeout: 60000 });
      assert.match((await putBack()).stdout, /^put back better-tui-dark\.json/m, "what was done unseen is said once");
      assert.match((await putBack()).stdout, /^nothing to put back/);
    });
  });

  test("a demo that fell back to the user's desktop is held past the boot canary too, when its capture is killed", async (t) => {
    const at = hiddenPc(t, { kinds: ["-Prompt", "-Then"], terminal: false });
    const claude = join(at.root, "claude.exe");
    copyFileSync(join(SYSTEM32, "cmd.exe"), claude);
    const input = join(at.root, "stop.json");
    writeFileSync(input, "{}");
    const child = spawn("powershell.exe", at.args("-Prompt 'hello there' -Then 'rem no hook runs' -Wait 60"), {
      env: { ...at.env, FAKE_CLAUDE: claude, FAKE_STOP_INPUT: input, FAKE_SLEEP_MS: "2000" }, stdio: "ignore", windowsHide: true,
    });
    assert.ok(await until(async () => (await running(at)).length > 0, 60000), "the demo started");
    const seen = Date.now();
    assert.deepEqual(readdirSync(at.out), [], "in no Terminal of its own");
    assert.equal(child.exitCode, null, "the capture still ran when it was killed");
    spawnSync("taskkill.exe", ["/PID", String(child.pid), "/F"], { windowsHide: true });
    assert.ok(await until(async () => (await running(at)).length === 0, 60000), "the demo is stopped");
    const ran = (Date.now() - seen) / 1000;
    assert.ok(ran > 10, `a launch killed within 10 s of its first frame is a strike, and this one ran ${ran} s`);
    await until(() => nothingLeft(at));
    await assertNothingLeft(at);
  });

  test("a hidden capture leaves its PowerShell session no desktop, and a shown one after it finds its window", async (t) => {
    const at = hiddenPc(t);
    const gone = "$name = [regex]::Match(\"$said\", 'livecheck-[0-9a-f]{32}').Value; \"left: $([LiveDesk]::Open($name))\"";
    const p = await runShell("powershell.exe", at.session(`$said = ${at.line} -Window hidden; $said; ${gone}; ${at.line} -Window shown`), { env: at.env, timeout: 200000 });
    const out = p.stdout + p.stderr;
    assert.match(out, /closed its window, LIVECHK[0-9a-f]{8}, on its hidden desktop/);
    assert.match(out, /^left: 0\r?$/m);
    assert.ok(own(out), out);
    assert.doesNotMatch(out, /window not found/);
    assert.equal(p.status, 0, out);
  });

  test("a hidden demo whose window never comes, or takes no close, leaves nothing", async (t) => {
    await each([["no window", 1, /window not found/], ["stays", 0, /saved /]], async ([how, code, said]) => {
      const at = hiddenPc(t);
      const run = await capture(at, "-Window hidden", { FAKE_TERMINAL: how });
      assert.equal(run.code, code, run.out);
      assert.match(run.out, said);
      assert.match(run.out, /stopped WindowsTerminal\.exe \d+, its own Terminal's/);
      await assertNothingLeft(at);
    });
  });

  test("-Window hidden pictures a window on a desktop of its own, in a copy of the Terminal, and leaves nothing", async (t) => {
    const at = hiddenPc(t);
    const { code, out } = await capture(at, "-Window hidden");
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
    await assertNothingLeft(at);
  });

  test("a hidden picture of a kind not on the list is said to be no evidence, and one of a listed kind is not", async (t) => {
    await each([
      ["-Window hidden -NoColor -Links on", ["-NoColor, -Links"]],
      ["-Window hidden", []],
    ], async ([options, kinds]) => {
      const { code, out } = await capture(hiddenPc(t, { kinds: ["still"] }), options);
      assert.equal(code, 0, out);
      const said = [...out.matchAll(/^not on the list of kinds that open hidden: (.+?)\. This picture is only for its pair, and no evidence for a live check\.\r?$/gm)];
      assert.deepEqual(said.map((m) => m[1]), kinds, out);
    });
  });

  test("with no kind on the list, and with -Window shown, a capture opens on the user's desktop and makes nothing ready", async (t) => {
    const at = hiddenPc(t);
    let { code, out } = await capture(at);
    assert.equal(code, 0, out);
    assert.ok(own(out), out);
    assert.doesNotMatch(out, /hidden (desktop|way)|user's desktop/);
    assert.deepEqual(readdirSync(at.cache), [BUILD], "the build is as it was");
    const listed = hiddenPc(t, { kinds: ["still"] });
    ({ code, out } = await capture(listed, "-Window shown"));
    assert.equal(code, 0, out);
    assert.ok(own(out), out);
    for (const pc of [at, listed]) assert.deepEqual(readdirSync(pc.out), [], "no Terminal of its own was started");
  });

  test("a capture opens hidden once each of its kinds is on the list, and one that is kept never", async (t) => {
    await each([
      ["-Columns 100 -NoStatusLine -ReducedMotion", false],
      ["-NoColor", false],
      ["-NoColor -Links on", true],
      ["-Prompt 'hello there'", true],
      ["-Keep", true],
    ], async ([options, shown]) => {
      const { code, out } = await capture(hiddenPc(t, { kinds: ["still", "-NoColor"] }), options);
      assert.equal(code, 0, `${options}\n${out}`);
      assert.equal(own(out), shown, `${options}\n${out}`);
    });
  });

  test("with the skill's own list, a capture of proven kinds opens hidden, and one with an unproven kind on the user's desktop", async (t) => {
    await each([
      ["-NoStatusLine", false],
      ["-Links on -Prompt 'hello there'", false],
      ["-Links on -Frames 2", true],
    ], async ([options, shown]) => {
      const at = hiddenPc(t, { kinds: null });
      const { code, out } = await capture(at, options);
      assert.equal(code, 0, `${options}\n${out}`);
      assert.equal(own(out), shown, `${options}\n${out}`);
      await assertNothingLeft(at, options);
    });
  });

  test("a hidden tab's temporary profile is in the user's settings and in the copy's, and goes as a shown tab's does", { skip: !existsSync(PC_LOCK) && "no installed lead plugin lock" }, async (t) => {
    const at = hiddenPc(t);
    const { code, out } = await capture(at, "-Window hidden -Background d0d0d0");
    // The stand-in's window is no #D0D0D0, which fails such a capture as it does a shown one.
    assert.match(out, /the picture's most common colour is #123456, not #D0D0D0/);
    assert.equal(code, 1, out);
    assert.match(out, /the demo tab is in Terminal profile \{[0-9a-f-]{36}\}, as asked/);
    const seen = told(at, "settings.json");
    assert.equal([...seen.matchAll(/"name":"livecheck-[0-9a-f]{32}"/g)].length, 2, "its profile and its scheme");
    assert.match(out, /took temporary profile [\s\S]*took temporary scheme /);
    await assertNothingLeft(at);
  });

  test("a hidden tab in another profile gets one more window, in a copy of its own, then fails the capture as a shown one does", { skip: !existsSync(PC_LOCK) && "no installed lead plugin lock" }, async (t) => {
    const at = hiddenPc(t);
    const { code, out } = await capture(at, "-Window hidden -Font Consolas", { FAKE_TERMINAL: "another profile" });
    assert.equal(code, 1, out);
    assert.match(out, /capture failed: the demo tab reported Terminal profile '\{0\}', not .*, twice\./);
    assert.equal(told(at, "starts.txt"), "started\nstarted\n");
    assert.ok(!own(out), out);
    await assertNothingLeft(at);
  });

  test("with no portable build, one that does not match or one that cannot start, a listed kind opens on the user's desktop and says why", async (t) => {
    await each([
      [{ build: false }, "could not be downloaded"],
      [{ build: "changed" }, "could not be downloaded"], // the kept one is no match, so it is fetched again
      [{ terminal: false }, ""],
    ], async ([setup, why]) => {
      const at = hiddenPc(t, { kinds: ["still"], ...setup });
      if (setup.build === "changed") writeFileSync(join(at.cache, BUILD, "TerminalApp.dll"), "another app");
      const { code, out } = await capture(at);
      assert.equal(code, 0, out);
      const said = /^the demo's window opens on the user's desktop, as the hidden way cannot be taken: (.+)$/m.exec(out);
      assert.ok(said?.[1].includes(why), out);
      assert.ok(own(out), out);
      assert.ok(existsSync(at.png), out);
      await assertNothingLeft(at);
    });
  });

  test("asked for by name, the hidden way that cannot be taken stops the capture, and no window opens", async (t) => {
    let at = hiddenPc(t, { build: false });
    let { code, out } = await capture(at, "-Window hidden");
    assert.equal(code, 1, out);
    assert.match(out, /refused: -Window hidden cannot be done, and nothing opened on the user's desktop: .*could not be downloaded/);
    assert.ok(!own(out), out);
    assert.ok(!existsSync(join(at.png, "..")), "the picture's folder is not made");
    at = hiddenPc(t, { terminal: false });
    ({ code, out } = await capture(at, "-Window hidden"));
    assert.equal(code, 1, out);
    assert.match(out, /capture failed: -Window hidden cannot be done/);
    assert.ok(!own(out), out);
    await assertNothingLeft(at);
  });
});
