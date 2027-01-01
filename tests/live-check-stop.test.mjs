// stop-demo.ps1 stops one kept demo: the claude.exe whose command line carries its literal token, and nothing else.
// The fake demos here are cmd.exe copies named claude.exe in a temp folder, waiting on stdin, each with a fresh token,
// so nothing else can match; the demo's settings files go in a temp folder of the test's own. Also here: every script
// of the skill in PowerShell parses under Windows PowerShell 5.1.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { LIVE_CHECK, SKIP, tempFolder } from "./live-check.mjs";

const STOP_DEMO = join(LIVE_CHECK, "stop-demo.ps1");
const HEX = "0123456789abcdef0123456789abcdef";

/** Run stop-demo.ps1 with `temp` as its temp folder; `stopProcess`, if given, is a PowerShell body that stands in
 * for Stop-Process. Its exit code and output. */
function stopDemo(temp, token, stopProcess) {
  const command =
    stopProcess === undefined
      ? ["-File", STOP_DEMO, "-Token", token]
      : [
          "-Command",
          `function Stop-Process { [CmdletBinding()] param([int]$Id, [switch]$Force) ${stopProcess} }; ` +
            `& '${STOP_DEMO}' -Token '${token}'; exit $LASTEXITCODE`,
        ];
  const p = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", ...command], {
    encoding: "utf8",
    timeout: 120000,
    windowsHide: true,
    env: { ...process.env, TEMP: temp, TMP: temp },
  });
  return { code: p.status, out: p.stdout + p.stderr };
}

/** A demo's settings file and its markers, as capture.ps1 and the demo's hooks write them. */
function settingsFile(temp, token, ...markers) {
  const path = join(temp, `livecheck-${token}.json`);
  writeFileSync(path, "{}");
  for (const ext of markers) writeFileSync(path.replace(/\.json$/, ext), "x");
  return path;
}

/** A maker of fake demos for the test `t`: each a cmd.exe copy named claude.exe in a folder of its own, its command
 * line carrying the token, in a console with no window. After the test, each still running is ended (only these,
 * which the test started), then the folder goes. */
function fakeDemos(t) {
  const folder = mkdtempSync(join(tmpdir(), "fake demo "));
  const fake = join(folder, "claude.exe");
  copyFileSync(join(process.env.SystemRoot, "System32", "cmd.exe"), fake);
  const started = [];
  t.after(async () => {
    for (const p of started) if (p.exitCode === null && p.signalCode === null) p.kill();
    await Promise.all(started.map((p) => p.ended));
    rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
  });
  return (token) => {
    const p = spawn(fake, ["/d", "/k", `rem --settings livecheck-${token}.json`], {
      stdio: ["pipe", "ignore", "ignore"],
      windowsHide: true,
    });
    p.ended = new Promise((resolve) => p.on("exit", resolve));
    started.push(p);
    return p;
  };
}

/** Whether `p` ends within 30 s. */
async function gone(p) {
  let timer;
  const late = new Promise((r) => {
    timer = setTimeout(() => r(false), 30000);
  });
  const ended = await Promise.race([p.ended.then(() => true), late]);
  clearTimeout(timer);
  return ended;
}

describe("stop-demo.ps1, a kept demo's one stop", { skip: SKIP }, () => {
  test("only the literal capture token is taken", (t) => {
    const temp = tempFolder(t, "stop demo ");
    for (const token of [
      "$token",
      "livecheck-",
      "livecheck-*",
      "livecheck-%",
      "livecheck-ab12",
      HEX,
      `livecheck-${HEX.toUpperCase()}`,
      `livecheck-${HEX}0`,
      `livecheck-${HEX.slice(0, -1)}*`,
      `livecheck-${HEX}|claude`,
      `LIVECHK${HEX.slice(0, 8)}`,
    ]) {
      const { code, out } = stopDemo(temp, token);
      assert.equal(code, 1, token);
      assert.match(out, /refused/, token);
    }
  });

  test("the one demo is stopped, named and cleaned up, its markers with it", async (t) => {
    const [temp, fakeDemo] = [tempFolder(t, "stop demo "), fakeDemos(t)];
    const token = randomUUID().replaceAll("-", "");
    const demo = fakeDemo(token);
    const settings = settingsFile(temp, token, ".turns", ".start", ".hold", ".profile", ".shell");
    await new Promise((r) => setTimeout(r, 500));
    const { code, out } = stopDemo(temp, `livecheck-${token}`);
    assert.equal(code, 0, out);
    assert.ok(out.includes(`stopped claude.exe ${demo.pid}`), out);
    assert.ok(await gone(demo));
    assert.ok(!existsSync(settings));
    assert.deepEqual(readdirSync(temp), [], "its markers go with its settings file");
  });

  test("a demo that exited before the stop is cleaned up", async (t) => {
    const [temp, fakeDemo] = [tempFolder(t, "stop demo "), fakeDemos(t)];
    const token = randomUUID().replaceAll("-", "");
    const demo = fakeDemo(token);
    demo.stdin.end(); // cmd /k ends at the end of its input
    assert.ok(await gone(demo));
    const settings = settingsFile(temp, token);
    const { code, out } = stopDemo(temp, `livecheck-${token}`);
    assert.equal(code, 0, out);
    assert.match(out, /no demo running/);
    assert.ok(!existsSync(settings));
  });

  test("a demo gone by the time of the stop is reported and cleaned up", async (t) => {
    // Found alive, gone when stopped: the stand-in ends it, then fails as Stop-Process does on a missing id.
    const [temp, fakeDemo] = [tempFolder(t, "stop demo "), fakeDemos(t)];
    const token = randomUUID().replaceAll("-", "");
    const demo = fakeDemo(token);
    const settings = settingsFile(temp, token);
    await new Promise((r) => setTimeout(r, 500));
    const { code, out } = stopDemo(
      temp,
      `livecheck-${token}`,
      "[Diagnostics.Process]::GetProcessById($Id).Kill(); Microsoft.PowerShell.Utility\\Start-Sleep -Milliseconds 300; " +
        "throw ('Cannot find a process with the process identifier {0}.' -f $Id)",
    );
    assert.equal(code, 0, out);
    assert.ok(out.includes(`claude.exe ${demo.pid} had already exited`), out);
    assert.ok(!existsSync(settings));
  });

  test("a denied stop is reported and still cleaned up, the demo left running", async (t) => {
    const [temp, fakeDemo] = [tempFolder(t, "stop demo "), fakeDemos(t)];
    const token = randomUUID().replaceAll("-", "");
    const demo = fakeDemo(token);
    const settings = settingsFile(temp, token);
    await new Promise((r) => setTimeout(r, 500));
    const { code, out } = stopDemo(temp, `livecheck-${token}`, "throw 'Access is denied'");
    assert.equal(code, 1, out);
    assert.ok(out.includes(`could not stop claude.exe ${demo.pid}: Access is denied`), out);
    assert.ok(!existsSync(settings));
    assert.equal(demo.exitCode, null);
  });

  test("two processes with the token are both left alone, and so is the settings file", async (t) => {
    const [temp, fakeDemo] = [tempFolder(t, "stop demo "), fakeDemos(t)];
    const token = randomUUID().replaceAll("-", "");
    const demos = [fakeDemo(token), fakeDemo(token)];
    const settings = settingsFile(temp, token);
    await new Promise((r) => setTimeout(r, 500));
    const { code, out } = stopDemo(temp, `livecheck-${token}`);
    assert.equal(code, 1, out);
    assert.match(out, /refused/);
    assert.deepEqual(demos.map((d) => d.exitCode), [null, null]);
    assert.ok(existsSync(settings), "it touches nothing: closing the window would take the processes in it along");
  });

  test("capture.ps1 has no stop of its own: the one stop is the script's", () => {
    assert.doesNotMatch(readFileSync(join(LIVE_CHECK, "capture.ps1"), "utf8"), /stop-process|\.kill\(/i);
  });
});

describe("the skill's PowerShell", { skip: SKIP }, () => {
  test("every script parses under Windows PowerShell 5.1", () => {
    const scripts = readdirSync(LIVE_CHECK).filter((name) => name.endsWith(".ps1"));
    assert.deepEqual(scripts.sort(), ["capture-mark.ps1", "capture.ps1", "hidden-clean.ps1", "hidden-desktop.ps1", "portable-terminal.ps1",
      "put-back.ps1", "stop-demo.ps1", "type-prompt.ps1", "wt-settings.ps1"]);
    for (const name of scripts) {
      const parse =
        "$errors = $null; [void][System.Management.Automation.Language.Parser]::ParseFile($env:PARSE_FILE, [ref]$null, " +
        "[ref]$errors); $errors | ForEach-Object { \"$($_.Extent.StartLineNumber): $($_.Message)\" }";
      const p = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", parse], {
        encoding: "utf8",
        windowsHide: true,
        env: { ...process.env, PARSE_FILE: join(LIVE_CHECK, name) },
      });
      assert.deepEqual([p.status, p.stdout.trim()], [0, ""], `${name}\n${p.stderr}`);
    }
  });
});
