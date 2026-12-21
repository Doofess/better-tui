// type-prompt.ps1, which capture.ps1 runs for -Then and -Keys, writes key records into the console of the process it
// names (Doofess/claude-setup#444). Here that process is a stand-in demo in a console of its own with no window, which
// notes the key records it reads.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { LIVE_CHECK, SKIP, tempFolder, until } from "./live-check.mjs";

const TYPE_PROMPT = join(LIVE_CHECK, "type-prompt.ps1");

// A stand-in demo console: it opens its own console's input, notes "ready", then writes each key record it reads as
// [down, virtual key, scan code, char, control state], one JSON line each, until it has read $want of them or 20 s.
const READER = String.raw`param($log, $ready, [int]$want)
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Reader {
  [StructLayout(LayoutKind.Explicit, CharSet = CharSet.Unicode)] public struct REC {
    [FieldOffset(0)] public ushort type; [FieldOffset(4)] public int down; [FieldOffset(10)] public ushort vk;
    [FieldOffset(12)] public ushort scan; [FieldOffset(14)] public char ch; [FieldOffset(16)] public uint ctrl; }
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr CreateFileW(string p, uint a, uint s, IntPtr sa, uint d, uint f, IntPtr t);
  [DllImport("kernel32.dll")] public static extern bool SetConsoleMode(IntPtr h, uint m);
  [DllImport("kernel32.dll")] public static extern bool GetNumberOfConsoleInputEvents(IntPtr h, out uint n);
  [DllImport("kernel32.dll")] public static extern bool ReadConsoleInputW(IntPtr h, out REC r, uint n, out uint got);
}
'@
$h = [Reader]::CreateFileW('CONIN$', [uint32]3221225472, 3, [IntPtr]::Zero, 3, 0, [IntPtr]::Zero)
[void][Reader]::SetConsoleMode($h, 0)
[IO.File]::WriteAllText($ready, 'ready')
$seen = @(); $until = (Get-Date).AddSeconds(20)
while ($seen.Count -lt $want -and (Get-Date) -lt $until) {
  $n = [uint32]0; [void][Reader]::GetNumberOfConsoleInputEvents($h, [ref]$n)
  if (-not $n) { Start-Sleep -Milliseconds 20; continue }
  $r = New-Object Reader+REC; $got = [uint32]0; [void][Reader]::ReadConsoleInputW($h, [ref]$r, 1, [ref]$got)
  if ($got -and $r.type -eq 1) { $seen += "[$([int][bool]$r.down),$($r.vk),$($r.scan),$([int]$r.ch),$($r.ctrl)]" }
}
[IO.File]::WriteAllText($log, ($seen -join [char]10))
`;

/** A stand-in demo reading `want` key records; it, and a wait for the records it read. */
async function reader(t, want) {
  const folder = tempFolder(t, "type prompt ");
  const script = join(folder, "reader.ps1");
  writeFileSync(script, READER);
  const [log, ready] = [join(folder, "keys.jsonl"), join(folder, "ready")];
  // Why windowsHide: the stand-in gets a console of its own with no window (CREATE_NO_WINDOW), so nothing takes focus.
  const p = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-File", script, log, ready, String(want)], {
    stdio: "ignore",
    windowsHide: true,
  });
  const ended = new Promise((resolve) => p.on("exit", resolve));
  t.after(() => p.exitCode === null && p.kill());
  assert.ok(await until(() => existsSync(ready), 30000), "the stand-in demo never opened its console");
  const records = async () => {
    assert.equal(await ended, 0);
    return readFileSync(log, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
  };
  return { pid: p.pid, records };
}

function typePrompt(...args) {
  const p = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-File", TYPE_PROMPT, ...args], {
    encoding: "utf8",
    timeout: 60000,
    windowsHide: true,
  });
  return { code: p.status, out: p.stdout + p.stderr };
}

describe("type-prompt.ps1, keys into a demo's console", { skip: SKIP }, () => {
  test("each named key is one key down and one key up in the demo's console", async (t) => {
    // ctrl+o as engine-scout's scratch copy sent it on 2.1.353, which opened the detailed transcript; Escape as a US
    // keyboard makes it; Enter as -Then's typing sends it.
    const demo = await reader(t, 6);
    const typed = typePrompt("-DemoPid", String(demo.pid), "-Keys", "ctrl+o,Escape enter");
    assert.equal(typed.code, 0, typed.out);
    assert.deepEqual(await demo.records(), [
      [1, 0x4f, 0x18, 0x0f, 0x8],
      [0, 0x4f, 0x18, 0x0f, 0x8],
      [1, 0x1b, 0x01, 0x1b, 0],
      [0, 0x1b, 0x01, 0x1b, 0],
      [1, 0x0d, 0, 0x0d, 0],
      [0, 0x0d, 0, 0x0d, 0],
    ]);
  });

  test("a typed prompt is each character, then Enter", async (t) => {
    const demo = await reader(t, 6);
    const typed = typePrompt("-DemoPid", String(demo.pid), "-Text", Buffer.from("hi").toString("base64"));
    assert.equal(typed.code, 0, typed.out);
    const [h, i] = ["h".charCodeAt(0), "i".charCodeAt(0)];
    assert.deepEqual(await demo.records(), [
      [1, 0, 0, h, 0],
      [0, 0, 0, h, 0],
      [1, 0, 0, i, 0],
      [0, 0, 0, i, 0],
      [1, 0x0d, 0, 0x0d, 0],
      [0, 0x0d, 0, 0x0d, 0],
    ]);
  });

  test("a name that is no key is refused with the keys it takes, before any typing", () => {
    // shift+tab cycles the permission mode, and a letter types a prompt.
    for (const args of [["-Check", "ctrl+o shift+tab"], ["-Check", "a"], ["-Check", " , "], ["-DemoPid", String(process.pid), "-Keys", "enter,ctrl+c"]]) {
      const p = typePrompt(...args);
      assert.equal(p.code, 4, JSON.stringify(args));
      assert.match(p.out, /refused/);
      assert.match(p.out, /ctrl\+o, escape, enter/);
    }
    assert.match(typePrompt("-Check", "shift+tab").out, /'shift\+tab'/);
  });

  test("a check prints the names it takes, one a line, in lowercase", () => {
    // type-prompt.ps1 is the one parser of key names, so capture.ps1 reports the names it prints.
    const p = typePrompt("-Check", "Ctrl+O, escape ENTER");
    assert.deepEqual([p.code, p.out.replaceAll("\r\n", "\n")], [0, "ctrl+o\nescape\nenter\n"]);
  });
});
