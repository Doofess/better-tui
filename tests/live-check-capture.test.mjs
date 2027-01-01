// capture.ps1 end to end without a real demo: tests/fixtures/live-check/stand-in.ps1 stands in for Start-Process (a
// small off-screen window titled as the demo's would be, and the engine's hooks where a test asks) and Start-Sleep. Each
// capture runs with a config folder, a temp folder and a machine-wide lock file of the test's own, and a stand-in
// claude on PATH, so no test reads or writes the PC's own; one that edits Terminal's settings gets a stand-in Terminal.
// So the tests run side by side. Each capture asks for a shown window by name, as only Start-Process has the stand-in:
// a kind on capture.ps1's list would start a real Terminal and a real claude on a hidden desktop. The choice between
// the two, and the hidden way, are tested in live-check-hidden.test.mjs, on a stand-in PC.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { describe, test } from "node:test";
import { each, LIVE_CHECK, ROOT, runShell, SKIP, tempFolder, until, writeAll } from "./live-check.mjs";

const CAPTURE = join(LIVE_CHECK, "capture.ps1");
const STAND_IN = join(ROOT, "tests", "fixtures", "live-check", "stand-in.ps1");
const PC_LOCK = join(homedir(), ".claude", "claude-setup-plugins", "lead", "scripts", "machine_lock.py");
const TOP_USAGE = "Usage: claude [options] [command] [prompt]";
const TEMPORARY = /livecheck-[0-9a-f]{32}/;

/** An argument as PowerShell reads it: a parameter's name as it is, anything else single-quoted. */
const ps = (a) => (/^-[A-Za-z]+$/.test(a) ? a : `'${a.replaceAll("'", "''")}'`);

/** A PATH whose first folder holds a stand-in claude.cmd: capture.ps1 asks it whether a one-word -Prompt is one. */
function fakeClaudePath(t, path = process.env.PATH) {
  const bin = join(tempFolder(t, "fake claude "), "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "claude.cmd"), `@echo off\r\necho ${TOP_USAGE}\r\n`);
  return bin + delimiter + path;
}

/** Fails unless `lock` names a lock file of the test's own: set, and not this PC's (machine_lock.py's default). */
function assertOwnLock(lock) {
  assert.ok(lock, "a capture test names a lock file of its own in LEAD_MACHINE_LOCK");
  const pc = join(tmpdir(), "claude-lead-machine.lock"); // machine_lock.py's LOCK
  assert.notEqual(resolve(lock).toLowerCase(), resolve(pc).toLowerCase(), "a capture test never takes this PC's lock");
}

/** Fails unless `mark` names a folder of the test's own for the saved theme files: set, and not this PC's
 * (capture-mark.ps1's default), where a capture of the owner's may be under way. */
function assertOwnMark(mark) {
  assert.ok(mark, "a capture test names a folder of its own in LIVECHECK_MARK");
  const pc = join(process.env.LOCALAPPDATA ?? "", "better-tui-live-check");
  assert.ok(!resolve(mark).toLowerCase().startsWith(resolve(pc).toLowerCase()), "a capture test never touches this PC's saved themes");
}

/** What a capture with `args` is run with, its picture in `sub` (not made here) of `folder`, by default a new temp
 * folder: the PowerShell's arguments and environment, whether it was asked for a shown window here, its PNG path and
 * its temp folder. With `cd`, the session moves there and passes -Out relative. */
function setUp(t, args, { window = true, env = {}, folder = tempFolder(t, "capture test "), sub = "", cd } = {}) {
  const png = join(folder, sub, "a.png");
  const move = cd ? `Set-Location -LiteralPath '${cd}'; ` : "";
  const outArg = cd ? join(sub, "a.png") : png;
  const config = tempFolder(t, "capture config ");
  const temp = tempFolder(t, "capture temp ");
  const wait = args.includes("-Wait") ? "" : "-Wait 2 ";
  const shown = args.includes("-Window") ? "" : "-Window shown "; // the header says why
  const command = `. '${STAND_IN}'; ${move}& '${CAPTURE}' -Out '${outArg}' ${wait}${shown}${args.map(ps).join(" ")}; exit $LASTEXITCODE`;
  const full = {
    ...process.env,
    QUIET_WINDOW: window ? "1" : "",
    CLAUDE_CONFIG_DIR: config,
    LEAD_MACHINE_LOCK: join(config, "machine.lock"),
    LIVECHECK_MARK: join(config, "mark"),
    TEMP: temp,
    TMP: temp,
    PATH: fakeClaudePath(t),
    ...env,
  };
  // Why: `npm test` runs under the machine-wide lock, whose mark would let a capture's lock go straight on.
  delete full.LEAD_MACHINE_LOCK_HELD;
  // Why: an empty LEAD_MACHINE_LOCK makes machine_lock.py take this PC's own lock, which `npm test` already holds.
  assertOwnLock(full.LEAD_MACHINE_LOCK);
  assertOwnMark(full.LIVECHECK_MARK);
  return { shellArgs: ["-NoProfile", "-NonInteractive", "-Command", command], env: full, shown, png, temp };
}

/** What a capture set up as `at` came to, its PowerShell's end `p`: its exit code, output, PNG path, settings file and
 * temp folder. */
function ended({ shown, png, temp }, p) {
  const out = `${p.stdout}${p.stderr}`;
  if (shown) assert.doesNotMatch(out, /hidden (desktop|way)/, "a capture test opens no window but its stand-in");
  // Its own token, which the line wt was started with holds; one of an ended capture may come before it.
  const token = (/^started: .*livecheck-([0-9a-f]{32})\.json/m.exec(out) ?? /livecheck-([0-9a-f]{32})/.exec(out))?.[1];
  return { code: p.status, out, png, settings: token ? join(temp, `livecheck-${token}.json`) : "", temp };
}

/** Run a capture with `args`, set up as setUp says; what it came to. `cwd` is the process's own folder, `shell` the
 * PowerShell it runs. */
async function capture(t, args, { cwd, shell = "powershell.exe", ...opts } = {}) {
  const at = setUp(t, args, opts);
  return ended(at, await runShell(shell, at.shellArgs, { cwd, env: at.env, timeout: 400000 }));
}

const started = (out) => /^started: (.*)$/m.exec(out)?.[1] ?? "";

/** A -Keep capture's settings file, kept, read; the line wt was started with; and the output. */
async function kept(t, args, opts) {
  const run = await capture(t, [...args, "-Keep"], { window: false, ...opts });
  assert.ok(run.settings && existsSync(run.settings), run.out);
  return { cfg: JSON.parse(readFileSync(run.settings, "utf8")), line: started(run.out), out: run.out };
}

/** Refused before the demo's settings file, so before any window, with `name` in the message; the picture's missing
 * folder is not made. The run, as capture gives it. */
async function assertRefused(t, args, name, opts) {
  const run = await capture(t, args, { window: false, sub: "new", ...opts });
  const { code, out, png, temp } = run;
  assert.ok(!existsSync(join(png, "..")), `${JSON.stringify(args)} left the picture's folder behind`);
  assert.deepEqual(readdirSync(temp).filter((f) => /^livecheck-.*\.json$/.test(f)), [], JSON.stringify(args));
  assert.equal(code, 1, `${JSON.stringify(args)}\n${out}`);
  assert.match(out, /refused/, JSON.stringify(args));
  if (name) assert.ok(out.includes(name), `${JSON.stringify(args)}: no ${name} in\n${out}`);
  assert.ok(!out.includes("started:"), JSON.stringify(args));
  return run;
}

/** Options for a capture whose picture's folder cannot be made: a file stands where its parent would. */
function blockedFolder(t) {
  const folder = tempFolder(t, "capture blocked ");
  writeFileSync(join(folder, "taken"), "");
  return { folder, sub: join("taken", "new") };
}

/** A checkout of the repository in a temp folder, holding only its plugin's manifest (and `themes`, slug to JSON). */
function checkout(t, themes = {}) {
  const root = tempFolder(t, "checkout ");
  mkdirSync(join(root, "plugin", ".claude-plugin"), { recursive: true });
  writeFileSync(join(root, "plugin", ".claude-plugin", "plugin.json"), JSON.stringify({ name: "better-tui" }));
  for (const [slug, body] of Object.entries(themes)) {
    mkdirSync(join(root, "plugin", "themes"), { recursive: true });
    writeFileSync(join(root, "plugin", "themes", `${slug}.json`), body);
  }
  return root;
}

/** The engine's part (FAKE_CLAUDE) in a temp folder: a cmd.exe named claude.exe, which runs each line typed into it,
 * and the Stop hook's input. The stand-in writes stop.cmd there, which runs the Stop hook, turn-end.mjs. */
function fakeEngine(t) {
  const folder = tempFolder(t, "fake engine ");
  const fake = join(folder, "claude.exe");
  writeFileSync(fake, readFileSync(join(process.env.SystemRoot, "System32", "cmd.exe")));
  const transcript = join(folder, "transcript.jsonl");
  writeFileSync(transcript, '{"type":"user"}\n');
  writeFileSync(join(folder, "stop.json"), JSON.stringify({ hook_event_name: "Stop", transcript_path: transcript }));
  return { folder, stop: join(folder, "stop.cmd"), env: { FAKE_CLAUDE: fake, FAKE_STOP_INPUT: join(folder, "stop.json") } };
}

const SETTINGS = `{
    // a comment Terminal keeps
    "defaultProfile": "{61c54bbd-c2c6-5271-96e7-009a87ff44bf}",
    "profiles": {
        "defaults": { "font": { "face": "JetBrainsMono Nerd Font" } },
        "list": [
            { "guid": "{61c54bbd-c2c6-5271-96e7-009a87ff44bf}", "name": "Windows PowerShell", },
            /* the check's own */
            { "guid": "{0d5ae3b4-4f0c-4b6e-9a51-3c8f2b7e1a90}", "name": "LiveCheck Plain", "font": { "face": "Consolas" } },
        ],
    },
    "schemes": [
        // a scheme of the user's own
        { "name": "Mine", "background": "#101010", },
    ],
}`;

/** A stand-in Terminal: an unpackaged build (wt.exe beside WindowsTerminal.exe) first on PATH, every folder holding
 * this PC's own wt.exe left out, and its settings file under a stand-in LOCALAPPDATA. */
function terminal(t, text = SETTINGS) {
  const local = tempFolder(t, "capture local ");
  const bin = join(local, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "wt.exe"), "");
  writeFileSync(join(bin, "WindowsTerminal.exe"), "");
  const file = join(local, "Microsoft", "Windows Terminal", "settings.json");
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, text);
  const path = process.env.PATH.split(delimiter).filter((p) => p && !existsSync(join(p, "wt.exe")));
  return { file, env: { LOCALAPPDATA: local, PATH: fakeClaudePath(t, [bin, ...path].join(delimiter)) } };
}

const slashes = (p) => p.replaceAll("\\", "/");

describe("capture.ps1, a demo window's screenshot", { skip: SKIP, concurrency: true }, () => {
  test("a capture test never takes this PC's lock", () => {
    assert.throws(() => assertOwnLock(""), /lock file of its own/);
    assert.throws(() => assertOwnLock(undefined), /lock file of its own/);
    assert.throws(() => assertOwnLock(join(tmpdir(), "claude-lead-machine.lock")), /never takes this PC's lock/);
    assert.doesNotThrow(() => assertOwnLock(join(tmpdir(), "capture config x", "machine.lock")));
  });

  test("a capture test never touches this PC's saved themes", () => {
    assert.throws(() => assertOwnMark(""), /folder of its own/);
    assert.throws(() => assertOwnMark(join(process.env.LOCALAPPDATA, "better-tui-live-check", "themes")), /never touches/);
    assert.doesNotThrow(() => assertOwnMark(join(tmpdir(), "capture config x", "mark")));
  });

  test("a saved PNG exits 0 and cleans up, though the demo had exited", async (t) => {
    const { code, out, png, settings } = await capture(t, []);
    assert.equal(code, 0, out);
    assert.ok(out.includes(`saved ${png}`), out);
    assert.ok(existsSync(png));
    assert.match(out, /no demo running/);
    assert.match(out, /closed its window, LIVECHK/);
    assert.ok(!existsSync(settings));
    assert.match(out, / --permission-mode bypassPermissions /); // no prompt, no turn
    assert.match(out, / --no-chrome /);
  });

  test("a picture's missing folder is made, and nothing beside it", async (t) => {
    const { code, out, png } = await capture(t, [], { sub: "new [pictures]" });
    assert.equal(code, 0, out);
    assert.ok(existsSync(png), out);
    assert.deepEqual(readdirSync(join(png, "..")), ["a.png"]);
    assert.deepEqual(readdirSync(join(png, "..", "..")), ["new [pictures]"]);
  });

  test("a relative -Out is read from the session's location, not the process's folder", async (t) => {
    const cwd = tempFolder(t, "process folder ");
    for (const [args, names] of [
      [[], ["a.png"]],
      [["-Frames", "2"], ["a-01.png", "a-02.png"]],
    ]) {
      const folder = tempFolder(t, "session folder ");
      const { code, out, png } = await capture(t, args, { folder, sub: "shots", cd: folder, cwd });
      assert.deepEqual(readdirSync(cwd), [], out);
      assert.equal(code, 0, out);
      assert.deepEqual(readdirSync(join(png, "..")).sort(), names);
      for (const name of names) assert.ok(out.includes(`saved ${join(png, "..", name)} `), out);
    }
  });

  test("a picture's folder that cannot be made is refused, and no demo is said to be kept", async (t) => {
    const { out } = await assertRefused(t, ["-Keep"], "folder cannot be made", blockedFolder(t));
    assert.doesNotMatch(out, /kept/);
  });

  test("a picture's folder made only in part is taken back", async (t) => {
    // In pwsh, as .NET Framework (5.1) refuses the bad name before it makes the parent, and .NET makes the parent first.
    const folder = tempFolder(t, "capture half ");
    await assertRefused(t, [], "folder cannot be made", { folder, sub: join("new", "no?name"), shell: "pwsh" });
    assert.deepEqual(readdirSync(folder), []);
  });

  test("an -Out that names no file is refused", async (t) => {
    await assertRefused(t, [], "it names a place in the Registry", { cd: "HKCU:\\" });
  });

  test("every demo loads the plugin/ of its checkout, by default the one holding the script, and starts there", async (t) => {
    let { cfg, line, out } = await kept(t, []);
    assert.equal(cfg.env.CLAUDE_CODE_PLUGIN_DIRS, `${slashes(ROOT)}/plugin`, out);
    assert.ok(line.includes(` -d ${ROOT.includes(" ") ? `"${ROOT}"` : ROOT} `), line);
    const other = checkout(t);
    ({ cfg, line, out } = await kept(t, ["-Checkout", other]));
    assert.equal(cfg.env.CLAUDE_CODE_PLUGIN_DIRS, `${slashes(other)}/plugin`, out);
    assert.ok(line.includes(`-d "${other}"`) || line.includes(`-d ${other} `), line);
  });

  test("a checkout with no plugin manifest is refused before a window starts", async (t) => {
    const empty = tempFolder(t, "no checkout ");
    await assertRefused(t, ["-Checkout", empty], "plugin\\.claude-plugin\\plugin.json");
    await assertRefused(t, ["-Checkout", join(empty, "missing")], "-Checkout");
  });

  test("a demo never registers with Remote Control", async (t) => {
    assert.equal((await kept(t, [])).cfg.remoteControlAtStartup, false);
  });

  test("a prompted demo runs in dontAsk, is told it is a demo and keeps its prompt last", async (t) => {
    const { code, out } = await capture(t, ["-Prompt", "hello there"], { window: false });
    assert.equal(code, 1, out); // no window
    assert.match(out, / --permission-mode dontAsk /);
    assert.match(out, / --disallowedTools Agent --append-system-prompt /);
    assert.match(started(out), /screenshot demo.*"hello there"$/);
    await each(["bypassPermissions", "plan", "acceptEdits", "default", "auto"], (mode) =>
      assertRefused(t, ["-Prompt", "hello", "-Mode", mode], "dontAsk"),
    );
    assert.match((await capture(t, ["-Mode", "plan"], { window: false })).out, / --permission-mode plan /);
  });

  test("an agent demo starts that agent and runs as a prompted one", async (t) => {
    const { out } = await capture(t, ["-Agent", "researcher"], { window: false });
    assert.match(out, / --permission-mode dontAsk .* --agent researcher /);
  });

  test("what a capture takes is checked before a window starts", async (t) => {
    await each([
      [["-Prompt", "!dir"], "starts with !"],
      [["-Prompt", "&x"], "starts with !"],
      [["-Prompt", "#x"], "starts with !"],
      [["-Prompt", "-x"], "starts with !"],
      [["-Prompt", "a\tb"], "control character"],
      [["-Prompt", "/theme"], "/context"],
      [["-Prompt", "hi", "-Then", "x\\"], "ends in \\"],
      [["-Then", "x"], "-Then is typed once the first turn ends"],
      [["-Agent", "a", "-Prompt", "hi", "-Then", "x"], "Drop -Prompt, or -Agent"],
      [["-Project", "lc one"], "-Project takes a subfolder name"],
      [["-Project", "lc"], "-Project needs -Lead"],
      [["-Lead", "Better-TUI", "-Project", "lc"], "-Project needs -Lead"],
      [["-Lead", "better-tui-bootstrap"], "pass -Project"],
      [["-Prompt", "hi", "-Tools"], "pass -Project"],
      [["-Tools", "-Lead", "x", "-Project", "lc"], "-Tools gives a turn its tools"],
      [["-Prompt", "hi", "-Shell"], "pass -Tools with it"],
      [["-Prompt", "hi", "-ForegroundAgents"], "pass -Tools with it"],
      [["-Background", "white"], "-Background takes a colour"],
      [["-Theme", "my theme"], "-Theme takes"],
      [["-NoColor", "-Theme", "dark"], "-NoColor or -Theme"],
      [["-Links", "yes"], "-Links takes on or off, not 'yes'"],
      [["-Links", ""], "-Links takes on or off, not ''"],
      [["-Window", "front"], "-Window takes shown or hidden, not 'front'"],
      [["-Window", ""], "-Window takes shown or hidden, not ''"],
      [["-Window", "hidden", "-Keep"], "nobody sees a hidden desktop"],
      [["-Theme", "custom:better-tui:nope"], "loads no nope.json"],
      [["-Theme", "custom:other:x"], "is named 'other'"],
      [["-Frames", "31"], "1 to 30 frames"],
      [["-Frames", "2", "-Interval", "20"], "50 to 2000"],
      [["-Interval", "300"], "pass -Frames 2"],
      [["-Frames", "2", "-BurstAfter", "5"], "-BurstAfter starts a burst"],
      [["-Flags", "dangerously-skip-permissions"], "every tool call unasked"],
      [["-Flags", "plugin-dir"], "-Checkout"],
      [["-Flags", "wat"], "not on the list of flags"],
      [["-Prompt", "hi", "-Keys", "shift+tab"], "ctrl+o, escape, enter"],
      [["-Keys", "ctrl+o"], "-Keys are pressed once the first turn ends"],
      [["-Font", "Consolas", "-Profile", "x"], "-Font opens the demo"],
      [["-Font", "Consolas", "-Keep"], "a -Keep demo would outlive it"],
      [["-FontSize", "40"], "6 to 36 points"],
    ], ([args, name]) => assertRefused(t, args, name, { env: { FAKE_SCRATCH: "1" } }));
  });

  test("a one-word prompt that names a subcommand is refused", async (t) => {
    const bin = join(tempFolder(t, "fake claude "), "bin");
    mkdirSync(bin);
    writeFileSync(join(bin, "claude.cmd"), "@echo off\r\necho Usage: claude update [options]\r\n");
    await assertRefused(t, ["-Prompt", "update"], "subcommand", { env: { PATH: bin + delimiter + process.env.PATH } });
  });

  test("a project demo starts in that subfolder of its lead's folder; a missing one is refused", async (t) => {
    const { line } = await kept(t, ["-Lead", "better-tui-lead-485", "-Project", "lc-bar"], { env: { FAKE_SCRATCH: "1" } });
    assert.ok(line.includes("-d C:\\dev\\livecheck-scratch\\better-tui-lead-485\\lc-bar "), line);
    await assertRefused(t, ["-Lead", "no-such-lead-485", "-Project", "lc-x"], "is missing");
  });

  test("a tool demo gets agents and file tools in its project folder alone, and its Reads a hold", async (t) => {
    const { cfg, line } = await kept(t, ["-Tools", "-Lead", "better-tui-lead-485", "-Project", "lc", "-Prompt", "hi there"], {
      env: { FAKE_SCRATCH: "1" },
    });
    const folder = "//c/dev/livecheck-scratch/better-tui-lead-485/lc/**";
    assert.ok(line.includes(`--allowedTools Agent SendMessage TaskStop Read(${folder}) Edit(${folder}) --disallowedTools Bash PowerShell Monitor WebFetch WebSearch `), line);
    const hold = cfg.hooks.PreToolUse[0];
    assert.equal(hold.matcher, "Read");
    assert.match(hold.hooks[0].command, /^node ".*\/hold\.mjs" ".*\.hold" ".*\.json"$/);
    assert.ok(existsSync(/^node "([^"]+)"/.exec(hold.hooks[0].command)[1]), "the hook's script is there");
  });

  test("a shell demo runs its listed commands and one fetch, behind a gate that fails closed", async (t) => {
    const { cfg, line } = await kept(t, ["-Tools", "-Shell", "-Lead", "better-tui-lead-485", "-Project", "lc", "-Prompt", "hi there"], {
      env: { FAKE_SCRATCH: "1" },
    });
    // Node, not python (Doofess/better-tui#3's review): one command for each row shape, in both shells.
    const commands = ["node --version", "node -p process.versions", "node --loader=node:fs -e 0", "node -e raise"];
    for (const tool of ["Bash", "PowerShell"]) for (const c of commands) assert.ok(line.includes(`"${tool}(${c})"`), `${tool}(${c}) in ${line}`);
    assert.doesNotMatch(line, /python/);
    assert.ok(line.includes("WebFetch(domain:example.com)"), line);
    assert.ok(line.includes("--disallowedTools Monitor WebSearch Skill "), line);
    const gate = cfg.hooks.PreToolUse.find((e) => e.matcher === "Bash|PowerShell|WebFetch").hooks[0];
    assert.equal(gate.onFailure, "block");
    const [script, list] = [...gate.command.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    assert.ok(script.endsWith("/shell-gate.mjs") && existsSync(script), gate.command);
    const lists = JSON.parse(readFileSync(list, "utf8"));
    assert.deepEqual(lists.WebFetch, ["https://example.com/"]);
    assert.deepEqual(lists.Bash, commands);
    assert.deepEqual(lists.PowerShell, commands);
  });

  test("the settings carry the bar's switches: no status line, background, theme, NO_COLOR, foreground agents", async (t) => {
    let { cfg, line } = await kept(t, ["-NoStatusLine"]);
    assert.deepEqual(cfg.statusLine, { type: "command", command: "" });
    ({ cfg, line } = await kept(t, ["-Background", "f6f5f3"]));
    assert.equal(cfg.env.TERMINAL_BACKGROUND, "f6f5f3");
    assert.ok(line.includes(' --colorScheme "One Half Light" '), line);
    ({ cfg } = await kept(t, ["-Theme", "custom:better-tui-light"]));
    assert.equal(cfg.theme, "custom:better-tui-light");
    let out;
    ({ cfg, out } = await kept(t, ["-NoColor"], { env: { NO_COLOR: "" } }));
    assert.equal(cfg.env.NO_COLOR, "1");
    assert.match(out, /demo NO_COLOR=\[1\]/);
    ({ cfg, out } = await kept(t, [], { env: { NO_COLOR: "1" } }));
    assert.equal(cfg.env.NO_COLOR, undefined, "stripped without the switch");
    assert.match(out, /demo NO_COLOR=\[\]/);
    ({ cfg } = await kept(t, ["-Tools", "-ForegroundAgents", "-Lead", "better-tui-lead-485", "-Project", "lc", "-Prompt", "hi you"], {
      env: { FAKE_SCRATCH: "1" },
    }));
    assert.equal(cfg.env.CLAUDE_CODE_FORK_SUBAGENT, "0");
  });

  test("a background of the other kind than the theme the demo's settings give says so in one line, and a chosen theme is left alone", async (t) => {
    const user = tempFolder(t, "capture user ");
    mkdirSync(join(user, "themes"));
    writeFileSync(join(user, "themes", "mine.json"), '{"name":"mine","base":"light"}');
    writeFileSync(join(user, "themes", "broken.json"), "{");
    const project = checkout(t);
    mkdirSync(join(project, ".claude"));
    const said = async (args, theme, projectTheme) => {
      writeFileSync(join(user, "settings.json"), JSON.stringify(theme ? { theme } : {}));
      writeFileSync(join(project, ".claude", "settings.local.json"), JSON.stringify(projectTheme ? { theme: projectTheme } : {}));
      const { out } = await kept(t, ["-Checkout", project, ...args], { env: { CLAUDE_CONFIG_DIR: user } });
      return out.split(/\r?\n/).filter((line) => /theme its settings give/.test(line));
    };
    const light = ["-Background", "f6f5f3"];
    const dark = ["-Background", "0C0C0C"];
    const onLight = (theme) => [
      `warning: the demo draws dark, by the theme its settings give (${theme}), on a light background: for the picture of a light terminal, pass -Theme custom:better-tui-light too.`,
    ];
    const onDark = (theme) => [
      `warning: the demo draws light, by the theme its settings give (${theme}), on a dark background: for the picture of a dark terminal, pass -Theme custom:better-tui-dark too.`,
    ];
    for (const [args, theme, projectTheme, lines] of [
      [light, "dark", "", onLight("dark")],
      [light, "", "", onLight("dark")], // no theme set: the engine draws dark
      [dark, "custom:mine", "", onDark("custom:mine")], // its file's base says light
      [light, "light", "dark-ansi", onLight("dark-ansi")], // the project's settings win over the user's
      [light, "custom:mine", "", []],
      [dark, "dark", "", []],
      [light, "auto", "", []], // follows the terminal
      [light, "custom:gone", "", onLight("custom:gone")], // no such file: the engine draws dark
      [light, "custom:better-tui-light", "", []], // no such file yet: the demo's better-tui writes it at its start
      [light, "custom:broken", "", []], // no telling what it draws
      [light, "custom:some-plugin:dusk", "", []], // a plugin's theme: its file is not looked for
      [["-Theme", "dark", ...light], "dark", "", []], // the theme hint's own capture
      [["-NoColor", ...light], "dark", "", []],
      [[], "dark", "", []],
    ]) {
      assert.deepEqual(await said(args, theme, projectTheme), lines, JSON.stringify([args, theme, projectTheme]));
    }
  });

  test("a pair's demo draws no motion, and any other what the user's settings say", async (t) => {
    assert.equal((await kept(t, ["-ReducedMotion"])).cfg.prefersReducedMotion, true);
    assert.equal((await kept(t, [])).cfg.prefersReducedMotion, undefined);
  });

  test("a demo draws links, or none, as -Links says, whatever the caller's terminal is set to", async (t) => {
    assert.equal((await kept(t, ["-Links", "on"], { env: { FORCE_HYPERLINK: "0" } })).cfg.env.FORCE_HYPERLINK, "1");
    assert.equal((await kept(t, ["-Links", "off"], { env: { FORCE_HYPERLINK: "1" } })).cfg.env.FORCE_HYPERLINK, "0");
    const { cfg, out } = await kept(t, [], { env: { FORCE_HYPERLINK: "1" } });
    assert.equal(cfg.env.FORCE_HYPERLINK, undefined, "unset without -Links");
    assert.match(out, /demo FORCE_HYPERLINK=\[\]/, "the caller's own is stripped");
  });

  test("a plugin theme passes where the checkout's plugin or a probe plugin ships it", async (t) => {
    const withTheme = checkout(t, { dusk: '{"base":"dark"}' });
    assert.equal((await kept(t, ["-Checkout", withTheme, "-Theme", "custom:better-tui:dusk"])).cfg.theme, "custom:better-tui:dusk");
    const probe = join(tempFolder(t, "probe "), "probe-mod");
    mkdirSync(join(probe, "themes"), { recursive: true });
    writeFileSync(join(probe, "themes", "x.json"), "{}");
    const { cfg, line } = await kept(t, ["-PluginDir", probe, "-Theme", "custom:probe-mod:x"]);
    assert.ok(line.includes("--plugin-dir"), line);
    assert.equal(cfg.theme, "custom:probe-mod:x");
    await assertRefused(t, ["-PluginDir", probe, "-Theme", "custom:probe-mod:y"], "loads no y.json");
  });

  test("a burst saves its frames in order, in a folder it makes, then stops the demo", async (t) => {
    const { code, out, png } = await capture(t, ["-Frames", "3", "-Interval", "100"], {
      env: { REAL_MS_SLEEP: "1" },
      sub: join("new", "burst"),
    });
    assert.equal(code, 0, out);
    const frames = [1, 2, 3].map((k) => png.replace(/\.png$/, `-0${k}.png`));
    assert.ok(frames.every((f) => existsSync(f)), out);
    assert.ok(!existsSync(png));
    assert.deepEqual([...out.matchAll(/saved (\S+)/g)].map((m) => m[1]), frames.map((f) => f.split(" ")[0]));
    assert.ok(out.indexOf("closed its window") > out.lastIndexOf("saved "), out);
  });

  test("no window exits 1 and still cleans up", async (t) => {
    const { code, out, settings } = await capture(t, [], { window: false });
    assert.equal(code, 1, out);
    assert.match(out, /window not found/);
    assert.ok(!existsSync(settings));
  });

  test("a kept demo gets its stop command by the script's absolute path", async (t) => {
    const { code, out, settings } = await capture(t, ["-Keep"]);
    assert.equal(code, 0, out);
    const stop = join(LIVE_CHECK, "stop-demo.ps1");
    assert.ok(out.includes(`kept: stop it with pwsh -NoProfile -File '${stop}' -Token livecheck-`), out);
    assert.ok(existsSync(settings), "the kept demo's settings stay until its stop");
  });

  /** Fails unless the capture took out every file it wrote for its demo. */
  function assertCleanedUp({ settings }) {
    assert.ok(!existsSync(settings));
    assert.deepEqual(readdirSync(join(settings, "..")).filter((f) => f.startsWith("livecheck-") && !f.endsWith(".owner")), []);
  }

  test("a second prompt is typed once the first turn's Stop hook ran, and captured after the second's", async (t) => {
    const { stop, env } = fakeEngine(t);
    const run = await capture(t, ["-Prompt", "hello there", "-Then", `call "${stop}" & exit`, "-TurnWait", "90"], { env });
    assert.equal(run.code, 0, run.out);
    assert.match(run.out, /first turn ended[\s\S]*second turn ended: its Stop hook ran[\s\S]*saved /);
    assertCleanedUp(run);
  });

  test("a second turn that never ends fails the capture, which says what it waited for and how long", async (t) => {
    const { env } = fakeEngine(t);
    const run = await capture(t, ["-Prompt", "hello there", "-Then", "rem no hook runs", "-TurnWait", "3"], { env });
    assert.equal(run.code, 1, run.out);
    assert.match(run.out, /the second turn did not end within 3 s: no Stop hook of it noted its end$/m);
    assert.doesNotMatch(run.out, /second turn ended/);
    assert.match(run.out, /stopped claude\.exe \d+, the demo with /);
    assertCleanedUp(run);
  });

  test("a wait that runs out names a tool demo's hold, or a command's output, where it waited for one too", async (t) => {
    const tools = ["-Tools", "-Lead", "better-tui-lead-485", "-Project", "lc"];
    await each([
      [["-Then", "rem no hook runs", ...tools], ", and no agent of it was held"],
      [["-Then", "/context"], ", and no command output reached the transcript"], // cmd.exe knows no /context
    ], async ([args, missed]) => {
      const { env } = fakeEngine(t);
      const run = await capture(t, ["-Prompt", "hello there", ...args, "-TurnWait", "3"], { env: { ...env, FAKE_SCRATCH: "1" } });
      assert.equal(run.code, 1, run.out);
      const said = /^the second turn did not end within .*$/m.exec(run.out)?.[0];
      assert.equal(said, `the second turn did not end within 3 s: no Stop hook of it noted its end${missed}`, run.out);
      assertCleanedUp(run);
    });
  });

  test("the wait for a turn's end never refuses the Stop hook its write", async (t) => {
    // Why (Doofess/better-tui#25): a poll that opened the turn marker for itself alone refused a Stop hook that ended
    // the turn at that moment (EBUSY). The hook says nothing, so the turn's end was lost and the wait ran out. The
    // second turn here opens the marker as the hook does, again and again for 2 s while the capture polls it, writing
    // nothing, then ends. It reads the marker's path out of stop.cmd, the command file the stand-in writes, as the path
    // holds the capture's token, which is not known before the run.
    const { folder, stop, env } = fakeEngine(t);
    const seen = join(folder, "seen.json");
    writeFileSync(
      join(folder, "opens.mjs"),
      `import { closeSync, openSync, readFileSync, writeFileSync } from "node:fs";
const marker = /"([^"]+\\.turns)"/.exec(readFileSync(${JSON.stringify(stop)}, "utf8"))[1];
const seen = { opened: 0, refused: 0 };
for (const end = Date.now() + 2000; Date.now() < end; ) {
  try {
    closeSync(openSync(marker, "a"));
    seen.opened++;
  } catch {
    seen.refused++;
  }
}
writeFileSync(${JSON.stringify(seen)}, JSON.stringify(seen));
`,
    );
    const turn = join(folder, "turn.cmd");
    writeFileSync(turn, `@node "${join(folder, "opens.mjs")}"\r\n@call "${stop}"\r\n`);
    const run = await capture(t, ["-Prompt", "hello there", "-Then", `call "${turn}" & exit`, "-TurnWait", "30"], { env });
    assert.ok(existsSync(seen), run.out);
    const { opened, refused } = JSON.parse(readFileSync(seen, "utf8"));
    assert.ok(opened > 0, run.out);
    assert.equal(refused, 0, `${refused} of ${opened + refused} opens refused while the capture polled\n${run.out}`);
    assert.equal(run.code, 0, run.out);
    assert.match(run.out, /second turn ended: its Stop hook ran/);
    assertCleanedUp(run);
  });
});

describe("the user's generated themes, which a demo writes over", { skip: SKIP, concurrency: true }, () => {
  const LIGHT = '\uFEFF{"name": "better-tui light"}\r\n';
  const AS_BEFORE = { "better-tui-light.json": LIGHT, "other.json": "{}" };
  const NO_SIGN = /No sign came that the demo's start was over/g;
  const pause = (ms) => new Promise((go) => setTimeout(go, ms));

  /** A user's config folder whose themes hold a generated light theme, and no dark one, which a demo then writes too. */
  function user(t) {
    const config = tempFolder(t, "capture themes ");
    const themes = join(config, "themes");
    writeAll(themes, AS_BEFORE);
    const mark = join(config, "mark");
    /** Whether the mark is there and `holds`. Read only to know when to go on, never as a result. */
    const marked = (holds) => {
      try {
        return holds(JSON.parse(readFileSync(join(mark, "mark.json"), "utf8")));
      } catch {
        return false; // no mark yet, or one being written
      }
    };
    return {
      env: { CLAUDE_CONFIG_DIR: config, FAKE_THEME_DIR: themes, LIVECHECK_MARK: mark },
      mark,
      write: (name, text) => writeFileSync(join(themes, name), text),
      files: () => Object.fromEntries(readdirSync(themes).sort().map((name) => [name, readFileSync(join(themes, name), "utf8")])),
      /** Whether `count` contents of each theme file are noted as a demo's. */
      noted: (count = 1) => marked(({ Files }) => Files.length === 2 && Files.every((f) => f.Wrote.length === count)),
      /** Whether each capture has seen its demo's start to its end. */
      over: () => marked(({ Captures }) => Captures.every((c) => !c.Looking)),
    };
  }

  /** Start a capture, its waits real (FAKE_SLEEP_MS), and return while it runs: its process, and its end. Outside
   * runShell's places, as a test that held one while it waits for another could wait for ever. */
  function start(t, args, { env, ...opts }) {
    const at = setUp(t, args, { ...opts, env: { FAKE_SLEEP_MS: "100", ...env } });
    const child = spawn("powershell.exe", at.shellArgs, { env: at.env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    const p = { stdout: "", stderr: "" };
    for (const name of ["stdout", "stderr"]) child[name].setEncoding("utf8").on("data", (text) => (p[name] += text));
    // Its exit, and a moment for the last of its output, not the end of that: a demo it left holds its output open.
    const end = new Promise((go) => child.on("exit", (status) => setTimeout(go, 300, status))).then((status) => {
      for (const name of ["stdout", "stderr"]) child[name].destroy();
      return ended(at, { ...p, status });
    });
    t.after(() => child.exitCode === null && child.kill());
    return { child, end, said: () => p.stdout };
  }

  /** Start a capture and kill it, and no process under it, once `when` holds of what it printed; what it came to. Its
   * demo's settings file says it was launched a minute ago, past every wait for a demo just launched, or with `justNow`
   * when it was. */
  async function killed(t, args, { justNow, ...opts }, when) {
    const { child, end, said } = start(t, args, opts);
    await until(() => child.exitCode !== null || when(said()), 60000);
    const [came, ran] = [when(said()), child.exitCode === null];
    child.kill();
    const run = await end;
    assert.ok(came && ran, run.out);
    if (!justNow) launchedLongAgo(run);
    return run;
  }

  /** Have the settings file of the capture `run` say its demo was launched a minute ago. */
  function launchedLongAgo(run) {
    const ago = new Date(Date.now() - 60000);
    utimesSync(run.settings, ago, ago);
  }

  /** Run put-back.ps1 on the PC of `at`, whose killed capture left no demo; its exit code and output. In pwsh, as the
   * skill says, where the captures here run in Windows PowerShell: each reads the mark the other wrote. */
  async function putBack(t, at) {
    const temp = tempFolder(t, "put back ");
    const env = { ...process.env, ...at.env, TEMP: temp, TMP: temp };
    assertOwnMark(env.LIVECHECK_MARK);
    const p = await runShell("pwsh", ["-NoProfile", "-NonInteractive", "-File", join(LIVE_CHECK, "put-back.ps1")], { env, timeout: 60000 });
    return { code: p.status, out: p.stdout + p.stderr };
  }

  /** Fails unless nothing is saved for a later put-back any more: no mark, no copy. */
  const assertNothingSaved = (at, out) => assert.deepEqual(readdirSync(at.mark), ["lock"], out);

  test("they are put back as they were once the demo is stopped, and a demo that writes none says nothing", async (t) => {
    await each([["powershell.exe", true], ["powershell.exe", false], ["pwsh", false]], async ([shell, window]) => {
      const at = user(t);
      const { out } = await capture(t, ["-Theme", "custom:better-tui-light"], { shell, window, env: at.env });
      assert.deepEqual(at.files(), AS_BEFORE, out);
      assert.match(out, /put back better-tui-light\.json/);
      assert.match(out, /took out better-tui-dark\.json/);
    });
    const { out } = await capture(t, []);
    assert.doesNotMatch(out, /put back|took out/);
  });

  test("a killed capture's are put back by the next start, one refused for its options too", async (t) => {
    const at = user(t);
    await killed(t, ["-Wait", "60"], { env: at.env }, () => at.noted());
    assert.equal(at.files()["better-tui-light.json"], "demo", "the killed capture left the demo's");
    const { out } = await assertRefused(t, ["-Theme", "my theme"], "-Theme takes", { env: at.env });
    assert.deepEqual(at.files(), AS_BEFORE, out);
    assert.match(out, /put back better-tui-light\.json/);
    assert.match(out, /took out better-tui-dark\.json/);
    assert.doesNotMatch(out, NO_SIGN);
    assertNothingSaved(at, out);
  });

  test("put-back.ps1 puts a killed capture's back with no capture after it, and says when there is nothing", async (t) => {
    const at = user(t);
    await killed(t, ["-Wait", "60"], { env: at.env }, () => at.noted());
    let { code, out } = await putBack(t, at);
    assert.equal(code, 0, out);
    assert.deepEqual(at.files(), AS_BEFORE, out);
    assertNothingSaved(at, out);
    ({ code, out } = await putBack(t, at));
    assert.equal(code, 0, out);
    assert.match(out, /^nothing to put back\r?\n$/);
  });

  test("a capture killed before it noted what its demo wrote, with no sign of the demo, has the saved ones put back, and says so", async (t) => {
    const at = user(t);
    // Its first wait after the demo's start, before its first look, never ends.
    await killed(t, [], { env: { ...at.env, FAKE_NO_SIGN: "1", FAKE_SLEEP_MS: "60000" } }, () => at.files()["better-tui-light.json"] === "demo");
    at.write("better-tui-light.json", "the user's");
    const { code, out } = await putBack(t, at);
    assert.equal(code, 0, out);
    assert.deepEqual(at.files(), AS_BEFORE, out);
    assert.equal([...out.matchAll(NO_SIGN)].length, 2, out);
  });

  test("the saved themes come back into a folder that is gone", async (t) => {
    const at = user(t);
    await killed(t, [], { env: { ...at.env, FAKE_NO_SIGN: "1", FAKE_SLEEP_MS: "60000" } }, () => at.files()["better-tui-light.json"] === "demo");
    rmSync(at.env.FAKE_THEME_DIR, { recursive: true });
    const { code, out } = await putBack(t, at);
    assert.equal(code, 0, out);
    assert.deepEqual(at.files(), { "better-tui-light.json": LIGHT }, out);
  });

  const demoOf = (run) => /^started: .*(livecheck-[0-9a-f]{32})\.json/m.exec(run.out)[1];

  /** Kill a capture with a fake demo running, and run `script` of the skill, with the arguments `args` gives for the
   * demo's token, where no process may be stopped; then stop the demo by the command it printed, from another temp
   * folder. The token, and what the script came to. */
  async function stuck(t, at, script, args = () => "") {
    const { env } = fakeEngine(t);
    const run = await killed(t, ["-Prompt", "hello there", "-Then", "rem no hook runs", "-Wait", "60"], { env: { ...at.env, ...env } }, () => at.noted());
    const token = demoOf(run);
    const temp = { env: { ...process.env, ...at.env, TEMP: run.temp, TMP: run.temp }, timeout: 60000 };
    const denied = `. '${STAND_IN}'; function Stop-Process { throw 'Access is denied' }; & '${join(LIVE_CHECK, script)}' ${args(token)}; exit $LASTEXITCODE`;
    const p = await runShell("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", denied], temp);
    writeFileSync(run.settings, "{}"); // as the denied stop took it away, and the one below should find it
    const said = p.stdout + (existsSync(join(at.mark, "unseen.txt")) ? readFileSync(join(at.mark, "unseen.txt"), "utf8") : "");
    const printed = /Its stop is (pwsh .*?)\r?$/m.exec(said)?.[1] ?? "exit 1";
    const other = tempFolder(t, "another temp ");
    let stop = await runShell("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", printed], { env: { ...process.env, TEMP: other, TMP: other }, timeout: 60000 });
    const left = existsSync(run.settings);
    // Should the printed command be wrong, the demo still goes with the test.
    if (!/stopped claude\.exe/.test(stop.stdout)) stop = await runShell("powershell.exe", ["-NoProfile", "-NonInteractive", "-File", join(LIVE_CHECK, "stop-demo.ps1"), "-Token", token], temp);
    assert.match(stop.stdout, /stopped claude\.exe/);
    assert.ok(!left, `${printed}\n${stop.stdout}${stop.stderr}`);
    return { token, code: p.status, out: p.stdout + p.stderr };
  }

  test("a killed capture's demo that cannot be closed is said with its token, and the themes are put back", async (t) => {
    const at = user(t);
    const { token, code, out } = await stuck(t, at, "put-back.ps1");
    assert.equal(code, 1, out);
    assert.ok(out.includes(`the demo ${token} could not be closed`), out);
    assert.deepEqual(at.files(), AS_BEFORE, out);
  });

  test("a demo that hidden-clean.ps1 could not close, unseen, fails the next put-back.ps1, once", async (t) => {
    const at = user(t);
    const gone = (token) => `-CapturePid 99999999 -CaptureStart 1 -Name ${token} -WtFile none`;
    const { token, code, out } = await stuck(t, at, "hidden-clean.ps1", gone);
    assert.equal(code, 0, out);
    assert.deepEqual(at.files(), AS_BEFORE, out);
    let back = await putBack(t, at);
    assert.equal(back.code, 1, back.out);
    assert.ok(back.out.includes(`the demo ${token} could not be closed`), back.out);
    back = await putBack(t, at);
    assert.equal(back.code, 0, back.out);
    assert.match(back.out, /^nothing to put back\r?\n$/);
  });

  test("a killed capture that left no trace of its demo is said", async (t) => {
    const at = user(t);
    const run = await killed(t, ["-Wait", "60"], { env: at.env }, () => at.noted());
    rmSync(run.settings);
    const { code, out } = await putBack(t, at);
    assert.equal(code, 0, out);
    assert.ok(out.includes(`the killed capture ${demoOf(run)} left nothing of a demo in ${run.temp}`), out);
    assert.deepEqual(at.files(), AS_BEFORE, out);
  });

  test("a killed -Keep capture's demo that is still starting writes its themes before they are put back", async (t) => {
    const at = user(t);
    const env = { ...at.env, FAKE_THEME_DIR: "", FAKE_SLEEP_MS: "60000" };
    await killed(t, ["-Keep"], { justNow: true, env }, (said) => said.includes("the demo's engine started"));
    const back = putBack(t, at);
    await Promise.race([back, pause(4000)]);
    at.write("better-tui-light.json", "demo");
    at.write("better-tui-dark.json", "demo");
    const { code, out } = await back;
    assert.equal(code, 0, out);
    assert.deepEqual(at.files(), AS_BEFORE, out);
  });

  test("a -Keep demo that gives no sign of its start is said to maybe write the themes yet, at its capture's end and after a kill", async (t) => {
    const at = user(t);
    const env = { ...at.env, FAKE_NO_SIGN: "1" };
    const own = await capture(t, ["-Keep"], { env });
    await killed(t, ["-Keep", "-Wait", "60"], { env }, () => at.noted());
    const { out } = await putBack(t, at);
    for (const said of [own.out, out]) assert.match(said, /^no sign that the start of the demo livecheck-[0-9a-f]{32} is over came within 60 s of its launch, so it may still write/m);
    assert.deepEqual(at.files(), AS_BEFORE, out);
  });

  test("a change of the user's stays, at a capture's own end and after a kill, in one line", async (t) => {
    await each([false, true], async (kill) => {
      const at = user(t);
      at.env.FAKE_STARTED_AGO = "60";
      const change = () => at.write("better-tui-light.json", "the user's");
      let out;
      if (kill) {
        // Killed before its first look: that the demo's start was over by then, its sign says.
        await killed(t, [], { env: { ...at.env, FAKE_SLEEP_MS: "60000" } }, () => at.files()["better-tui-light.json"] === "demo");
        change();
        ({ out } = await putBack(t, at));
      } else {
        const run = start(t, ["-Wait", "60"], { env: at.env });
        assert.ok(await until(() => at.over(), 60000));
        change();
        const { code, out: said } = await run.end;
        assert.equal(code, 0, said);
        out = said;
      }
      assert.deepEqual(at.files(), { ...AS_BEFORE, "better-tui-light.json": "the user's" }, out);
      assert.equal([...out.matchAll(/^left better-tui-light\.json in .* as it is: /gm)].length, 1, out);
      assertNothingSaved(at, out);
    });
  });

  test("a change of the user's after a kill stays, though the demo and its sign were cleared away by another first", async (t) => {
    const at = user(t);
    const env = { ...at.env, FAKE_STARTED_AGO: "10" }; // so its start is over 5 s from now
    const run = await killed(t, ["-Wait", "60"], { env }, () => at.noted());
    for (const name of readdirSync(run.temp)) if (name.startsWith("livecheck-")) rmSync(join(run.temp, name));
    await pause(6000);
    at.write("better-tui-light.json", "the user's");
    const { code, out } = await putBack(t, at);
    assert.equal(code, 0, out);
    assert.deepEqual(at.files(), { ...AS_BEFORE, "better-tui-light.json": "the user's" }, out);
    assert.doesNotMatch(out, NO_SIGN);
  });

  test("a theme file whose writing was cut off is put back", async (t) => {
    const at = user(t);
    await killed(t, ["-Wait", "60"], { env: at.env }, () => at.noted());
    at.write("better-tui-light.json", "");
    const { out } = await putBack(t, at);
    assert.deepEqual(at.files(), AS_BEFORE, out);
  });

  test("of captures under way together, the last to end puts the files back as they were before the first", async (t) => {
    await each([true, false], async (firstEndsFirst) => {
      const at = user(t);
      const hold = (name) => join(at.mark, "..", `hold ${name}`);
      const capturing = (name) => start(t, ["-Wait", "60"], { env: { ...at.env, FAKE_THEME_TEXT: `demo ${name}`, FAKE_HOLD: hold(name) } });
      const first = capturing("one");
      assert.ok(await until(() => at.noted(1), 60000));
      writeFileSync(hold("one"), "");
      const second = capturing("two");
      assert.ok(await until(() => at.noted(2), 60000));
      writeFileSync(hold("two"), "");
      const order = firstEndsFirst ? [["one", first], ["two", second]] : [["two", second], ["one", first]];
      rmSync(hold(order[0][0]));
      let { code, out } = await order[0][1].end;
      assert.equal(code, 0, out);
      assert.match(out, /^1 more capture\(s\) under way: the last to end puts the generated themes back\r?$/m);
      assert.doesNotMatch(out, /put back better|took out/);
      const { code: still, out: said } = await putBack(t, at);
      assert.equal(still, 0, said);
      assert.match(said, /^1 capture\(s\) under way/);
      assert.equal(at.files()["better-tui-dark.json"], "demo two");
      rmSync(hold(order[1][0]));
      ({ code, out } = await order[1][1].end);
      assert.equal(code, 0, out);
      assert.deepEqual(at.files(), AS_BEFORE, out);
      assertNothingSaved(at, out);
    });
  });

  test("a capture killed beside a running one leaves its demo's to the running one's end", async (t) => {
    const at = user(t);
    const hold = join(at.mark, "..", "hold");
    const first = start(t, ["-Wait", "60"], { env: { ...at.env, FAKE_HOLD: hold } });
    assert.ok(await until(() => at.noted(), 60000));
    writeFileSync(hold, "");
    await killed(t, [], { env: { ...at.env, FAKE_THEME_TEXT: "demo two", FAKE_SLEEP_MS: "60000" } }, () => at.files()["better-tui-light.json"] === "demo two");
    rmSync(hold);
    const { code, out } = await first.end;
    assert.equal(code, 0, out);
    assert.deepEqual(at.files(), AS_BEFORE, out);
    assertNothingSaved(at, out);
  });

  test("a change made after the demo's start is the user's, where the demo wrote nothing", async (t) => {
    const at = user(t);
    const run = start(t, ["-Wait", "60"], { env: { ...at.env, FAKE_THEME_DIR: "", FAKE_STARTED_AGO: "60" } });
    assert.ok(await until(() => at.over(), 60000));
    at.write("better-tui-light.json", "the user's");
    const { out } = await run.end;
    assert.deepEqual(at.files(), { ...AS_BEFORE, "better-tui-light.json": "the user's" }, out);
  });

  test("a second demo, opened as the first's tab missed its profile, has what it wrote put back too", async (t) => {
    const at = user(t);
    const { env } = terminal(t);
    const args = ["-Profile", "LiveCheck Plain"];
    const { code, out } = await capture(t, args, { env: { ...env, ...at.env, FAKE_WT_TAB: "{00000000-0000-0000-0000-000000000000}" } });
    assert.equal(code, 1, out);
    assert.match(out, /capture failed: the demo tab reported Terminal profile .*, twice\./);
    assert.deepEqual(at.files(), AS_BEFORE, out);
    assertNothingSaved(at, out);
  });

  test("what a demo writes long after its window came is still the demo's, as it is that slow to start", async (t) => {
    const at = user(t);
    const { code, out } = await capture(t, [], { env: { ...at.env, FAKE_STARTED_AGO: "-60", FAKE_START_WAITS: "3" } });
    assert.equal(code, 0, out);
    assert.deepEqual(at.files(), AS_BEFORE, out);
    assert.doesNotMatch(out, /No sign/);
  });

  test("a change of the user's just before the demo writes leaves the demo's write no less the demo's", async (t) => {
    const at = user(t);
    const run = start(t, ["-Wait", "60"], { env: { ...at.env, FAKE_THEME_DIR: "" } });
    assert.ok(await until(() => existsSync(join(at.mark, "mark.json")), 60000));
    for (const [count, text] of [[1, "the user's"], [2, "demo"]]) {
      for (const kind of ["dark", "light"]) at.write(`better-tui-${kind}.json`, text);
      assert.ok(await until(() => at.noted(count), 5000), `${text} is seen`);
    }
    const { out } = await run.end;
    assert.deepEqual(at.files(), AS_BEFORE, out);
  });

  test("a capture killed before its demo's write is seen has the saved ones put back, though it had seen another demo's", async (t) => {
    const at = user(t);
    const hold = join(at.mark, "..", "hold");
    const both = (text) => ["dark", "light"].forEach((kind) => at.write(`better-tui-${kind}.json`, text));
    const marked = () => existsSync(join(at.mark, "mark.json"));
    const { child, end } = start(t, ["-Wait", "60"], { env: { ...at.env, FAKE_THEME_DIR: "", FAKE_NO_SIGN: "1", FAKE_HOLD: hold } });
    assert.ok(await until(marked, 60000));
    both("another demo");
    assert.ok(await until(() => at.noted(), 5000));
    writeFileSync(hold, "");
    await pause(500); // for the look under way to end
    both("demo");
    child.kill();
    const run = await end;
    launchedLongAgo(run);
    const back = await putBack(t, at);
    assert.deepEqual(at.files(), AS_BEFORE, run.out + back.out);
    assert.equal([...back.out.matchAll(NO_SIGN)].length, 2, back.out);
  });

  test("with no sign that the demo's start is over, the saved ones win at the capture's own end too, and it says so", async (t) => {
    const at = user(t);
    const { code, out } = await capture(t, [], { env: { ...at.env, FAKE_NO_SIGN: "1" } });
    assert.equal(code, 0, out);
    assert.deepEqual(at.files(), AS_BEFORE, out);
    assert.equal([...out.matchAll(NO_SIGN)].length, 2, out);
  });

  test("a change of the user's between two captures' starts is what the second saves", async (t) => {
    const at = user(t);
    const hold = join(at.mark, "..", "hold");
    const first = start(t, ["-Wait", "60"], { env: { ...at.env, FAKE_HOLD: hold, FAKE_STARTED_AGO: "60" } });
    assert.ok(await until(() => at.over(), 60000));
    at.write("better-tui-light.json", "the user's");
    writeFileSync(hold, "");
    const { out } = await capture(t, [], { env: { ...at.env, FAKE_THEME_TEXT: "demo two" } });
    assert.match(out, /1 more capture/);
    rmSync(hold);
    const run = await first.end;
    assert.deepEqual(at.files(), { ...AS_BEFORE, "better-tui-light.json": "the user's" }, run.out);
  });

  test("a start that cannot put back what is left is refused, and the next that can puts it back", async (t) => {
    const at = user(t);
    await killed(t, ["-Wait", "60"], { env: at.env }, () => at.noted());
    const light = join(at.env.FAKE_THEME_DIR, "better-tui-light.json");
    chmodSync(light, 0o444);
    let { code, out } = await putBack(t, at);
    assert.equal(code, 1, out);
    ({ out } = await assertRefused(t, [], "could not put back better-tui-light.json", { env: at.env }));
    assert.match(out, /refused: a capture starts only once what an ended one left is put back/);
    chmodSync(light, 0o666);
    ({ code, out } = await capture(t, [], { env: at.env }));
    assert.equal(code, 0, out);
    assert.deepEqual(at.files(), AS_BEFORE, out);
  });

  test("the demo a killed capture left is closed by the next start, and one opened with -Keep never", async (t) => {
    await each([false, true], async (keep) => {
      const at = user(t);
      const { env } = fakeEngine(t);
      const run = await killed(t, ["-Prompt", "hello there", "-Then", "rem no hook runs", "-Wait", "60", ...(keep ? ["-Keep"] : [])], { env: { ...at.env, ...env } }, () => at.noted());
      const token = demoOf(run);
      // From a temp folder of its own, as a session's shell may have another than the killed capture's.
      const { code, out } = await capture(t, ["-Theme", "my theme"], { env: at.env });
      // Before any check of this start, as a demo that was not closed would outlive the test.
      const stop = await runShell("powershell.exe", ["-NoProfile", "-NonInteractive", "-File", join(LIVE_CHECK, "stop-demo.ps1"), "-Token", token], {
        env: { ...process.env, TEMP: run.temp, TMP: run.temp }, timeout: 60000,
      });
      assert.equal(code, 1, out);
      assert.match(out, /refused: -Theme takes/);
      assert.deepEqual(at.files(), AS_BEFORE, out);
      const stopped = /stopped claude\.exe \d+, the demo with /;
      assert.match(keep ? stop.stdout : out, stopped, "the demo's own stop");
      assert.doesNotMatch(keep ? out : stop.stdout, stopped, "no other");
      if (!keep) assert.ok(!existsSync(join(run.temp, `${token}.json`)), out);
    });
  });
});

describe("capture.ps1 in a temporary Terminal profile", { skip: SKIP, concurrency: true }, () => {
  /** Terminal's settings text as objects: without its comments and trailing commas. */
  const jsonc = (text) =>
    JSON.parse(text.replace(/^\uFEFF/, "").replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "").replace(/,(\s*[}\]])/g, "$1"));

  test("a font opens the demo in a temporary profile of that face, taken out byte for byte", { skip: !existsSync(PC_LOCK) && "no installed lead plugin lock" }, async (t) => {
    await each([SETTINGS, SETTINGS.replaceAll("\n", "\r\n"), `\uFEFF${SETTINGS}`], async (text) => {
      const { file, env } = terminal(t, text);
      const before = readFileSync(file);
      const run = await capture(t, ["-Font", "Consolas", "-NoStatusLine"], { env: { ...env, FAKE_WT_SETTINGS: file, FAKE_WT_TAB: "asked" } });
      assert.equal(run.code, 0, run.out);
      const seen = jsonc(readFileSync(`${file}.seen`, "utf8"));
      const added = seen.profiles.list.filter((p) => TEMPORARY.test(p.name ?? ""));
      assert.equal(added.length, 1, run.out);
      assert.deepEqual(added[0].font, { face: "Consolas" });
      assert.ok(started(run.out).includes(` --profile ${added[0].guid} claude.exe `), run.out);
      assert.match(run.out, /the demo tab is in Terminal profile \{[0-9a-f-]{36}\}, as asked/);
      assert.match(run.out, /took temporary profile livecheck-[0-9a-f]{32} \(\{[0-9a-f-]{36}\}\) out of /);
      assert.deepEqual(readFileSync(file), before, "comments, line ends and BOM included");
    });
  });

  test("a capture holds the machine-wide lock only while it edits Terminal's settings", { skip: !existsSync(PC_LOCK) && "no installed lead plugin lock" }, async (t) => {
    const { file, env } = terminal(t);
    const run = await capture(t, ["-Font", "Consolas"], { env: { ...env, FAKE_WT_SETTINGS: file, FAKE_WT_TAB: "asked", FAKE_LOCK_PROBE: PC_LOCK } });
    assert.equal(run.code, 0, run.out);
    assert.match(run.out, /taking this PC's machine-wide lock first/);
    assert.match(run.out, /lock during the demo: free/);
  });

  test("a picture's folder that cannot be made is refused before Terminal's settings are written", { skip: !existsSync(PC_LOCK) && "no installed lead plugin lock" }, async (t) => {
    const { file, env } = terminal(t);
    const before = statSync(file, { bigint: true }).mtimeNs;
    const { out, temp } = await assertRefused(t, ["-Font", "Consolas"], "folder cannot be made", { ...blockedFolder(t), env });
    assert.equal(statSync(file, { bigint: true }).mtimeNs, before, out);
    assert.deepEqual(readdirSync(temp).filter((f) => f.startsWith("livecheck-")), [], "no owner note is left");
  });

  test("a refusal over Terminal's own settings makes no folder for the picture", { skip: !existsSync(PC_LOCK) && "no installed lead plugin lock" }, async (t) => {
    await assertRefused(t, ["-Font", "Consolas"], "has no profiles list", { env: terminal(t, '{ "schemes": [] }').env });
  });

  test("a tab that reports another profile fails the capture, and no picture is taken", { skip: !existsSync(PC_LOCK) && "no installed lead plugin lock" }, async (t) => {
    const { file, env } = terminal(t);
    const run = await capture(t, ["-Font", "Consolas"], { env: { ...env, FAKE_WT_SETTINGS: file, FAKE_WT_TAB: "{00000000-0000-0000-0000-000000000000}" } });
    assert.equal(run.code, 1, run.out);
    assert.match(run.out, /capture failed: the demo tab reported Terminal profile/);
    assert.ok(!existsSync(run.png));
  });
});
