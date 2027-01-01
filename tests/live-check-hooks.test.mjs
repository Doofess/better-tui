// The hooks capture.ps1 writes into a demo's settings file, each a Node script fed the JSON Claude Code gives a hook on
// stdin: turn-end.mjs (Stop and SessionStart), hold.mjs (PreToolUse on Read), profile-id.mjs (SessionStart),
// shell-gate.mjs (PreToolUse on Bash, PowerShell and WebFetch), and lock-hold.mjs, which holds the machine-wide lock.
import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { runNode, SKIP, startNode, tempFolder, until } from "./live-check.mjs";

const read = (path) => ({ hook_event_name: "PreToolUse", tool_name: "Read", tool_input: { file_path: path } });
const shell = (command, tool = "Bash") => ({ tool_name: tool, tool_input: { command } });
const fetch = (url) => ({ tool_name: "WebFetch", tool_input: { url, prompt: "the title" } });

describe("turn-end.mjs, a demo's SessionStart hook, and a -Then or -Keys one's Stop hook", { skip: SKIP }, () => {
  const stop = JSON.stringify({ hook_event_name: "Stop", transcript_path: "C:/t/x.jsonl" });

  test("it appends the transcript path, one line a turn", (t) => {
    const marker = join(tempFolder(t, "turn end "), "m.turns");
    assert.equal(runNode("turn-end.mjs", [marker], { input: stop }).code, 0);
    assert.equal(runNode("turn-end.mjs", [marker], { input: stop }).code, 0);
    assert.equal(readFileSync(marker, "utf8"), "C:/t/x.jsonl\nC:/t/x.jsonl\n");
  });

  test("input it cannot read notes an empty path", (t) => {
    const marker = join(tempFolder(t, "turn end "), "m.turns");
    assert.equal(runNode("turn-end.mjs", [marker], { input: "{" }).code, 0);
    assert.equal(readFileSync(marker, "utf8"), "\n");
  });

  test("a missing marker, or one it cannot write, still exits 0, so the demo shows no hook error", (t) => {
    assert.equal(runNode("turn-end.mjs", [], { input: stop }).code, 0);
    const nowhere = join(tempFolder(t, "turn end "), "missing", "m.turns");
    assert.equal(runNode("turn-end.mjs", [nowhere], { input: stop }).code, 0);
  });
});

describe("hold.mjs, a -Tools demo's PreToolUse hook on Read", { skip: SKIP }, () => {
  /** A hold's marker and the demo's settings file, which stop-demo.ps1 removes. */
  function demo(t) {
    const folder = tempFolder(t, "hold ");
    const settings = join(folder, "livecheck-x.json");
    writeFileSync(settings, "{}");
    return { marker: join(folder, "livecheck-x.hold"), settings };
  }

  test("a read of the hold file notes itself and waits until the settings file goes", async (t) => {
    const { marker, settings } = demo(t);
    const p = startNode(t, "hold.mjs", [marker, settings], JSON.stringify(read("C:\\x\\lc\\LiveCheck-Hold.txt")));
    assert.ok(await until(() => existsSync(marker)), "the marker comes first: capture.ps1 takes it as the agent held");
    assert.equal(p.exitCode, null, "still holding while the demo's settings file is there");
    rmSync(settings);
    assert.equal(await p.ended, 0);
    assert.equal(p.output(), "", "no decision: the demo's allow rules decide the Read");
    assert.equal(readFileSync(marker, "utf8"), "held\n");
  });

  test("every other call passes at once and notes nothing", async (t) => {
    const { marker, settings } = demo(t);
    for (const input of [JSON.stringify(read("C:/x/lc/notes.txt")), "{", "[]", '{"tool_name":"Read","tool_input":"x"}']) {
      assert.equal(await startNode(t, "hold.mjs", [marker, settings], input).ended, 0, input);
    }
    assert.ok(!existsSync(marker));
  });

  test("a hold ends after its longest wait", async (t) => {
    const { marker, settings } = demo(t);
    assert.equal(await startNode(t, "hold.mjs", [marker, settings, "1"], JSON.stringify(read("livecheck-hold.txt"))).ended, 0);
    assert.ok(existsSync(settings));
  });

  test("a read of a wait file waits its seconds, ends with the demo, and notes nothing", async (t) => {
    const { marker, settings } = demo(t);
    const short = startNode(t, "hold.mjs", [marker, settings], JSON.stringify(read("C:\\x\\LiveCheck-Wait-1.txt")));
    assert.equal(await short.ended, 0);
    const long = startNode(t, "hold.mjs", [marker, settings], JSON.stringify(read("livecheck-wait-200.txt")));
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(long.exitCode, null, "still waiting");
    rmSync(settings);
    assert.equal(await long.ended, 0);
    assert.ok(!existsSync(marker));
  });

  test("a wait is capped at the hold's longest", async (t) => {
    const { marker, settings } = demo(t);
    const p = startNode(t, "hold.mjs", [marker, settings, "1"], JSON.stringify(read("livecheck-wait-9999.txt")));
    assert.equal(await p.ended, 0);
    assert.ok(existsSync(settings));
  });
});

describe("profile-id.mjs, a profile demo's SessionStart hook", { skip: SKIP }, () => {
  test("it writes the tab's WT_PROFILE_ID, or nothing where Terminal set none", (t) => {
    const marker = join(tempFolder(t, "profile "), "m.profile");
    const guid = "{11111111-2222-3333-4444-555555555555}";
    assert.equal(runNode("profile-id.mjs", [marker], { env: { ...process.env, WT_PROFILE_ID: guid } }).code, 0);
    assert.equal(readFileSync(marker, "utf8"), guid);
    const env = { ...process.env };
    delete env.WT_PROFILE_ID;
    assert.equal(runNode("profile-id.mjs", [marker], { env }).code, 0);
    assert.equal(readFileSync(marker, "utf8"), "");
    assert.equal(runNode("profile-id.mjs", []).code, 0);
  });
});

describe("shell-gate.mjs, a -Shell demo's PreToolUse hook on Bash, PowerShell and WebFetch", { skip: SKIP }, () => {
  const LISTS = {
    Bash: ["python --version", "python -I -m this"],
    PowerShell: ["python --version"],
    WebFetch: ["https://example.com/"],
  };
  let n = 0;
  /** A list file holding `text`, or the lists as JSON. */
  function list(t, text = LISTS) {
    const path = join(tempFolder(t, "shell gate "), `livecheck-${n++}.shell`);
    writeFileSync(path, typeof text === "string" ? text : JSON.stringify(text));
    return path;
  }
  const gate = (t, call, args = [list(t)]) =>
    runNode("shell-gate.mjs", args, { input: typeof call === "string" ? call : JSON.stringify(call) });

  test("a listed command or url passes with no word", (t) => {
    // No output: a decision of allow would override the demo's exact allow rules, the second layer.
    for (const call of [
      shell("python --version"),
      shell("python -I -m this"),
      shell("python --version", "PowerShell"),
      { ...shell("python --version"), agent_id: "a1", agent_type: "general-purpose" },
      fetch("https://example.com/"),
    ]) {
      const p = gate(t, call);
      assert.deepEqual([p.code, p.stdout, p.stderr], [0, "", ""], JSON.stringify(call));
    }
  });

  test("anything but a listed string is refused", (t) => {
    // Exact strings only: the exact allow rules let a chain of allowed parts and a read-only part through (2.1.353).
    for (const command of [
      "python --version; python --version",
      "python --version && python --version",
      "python --version 2>&1",
      "python --version > x.txt",
      "python --version | cat",
      "python --version --foo",
      "python -V",
      "python  --version",
      " python --version",
      "python --version\n",
      "PYTHON --VERSION",
      "echo hi",
      "$(python --version)",
      "",
    ]) {
      const p = gate(t, shell(command));
      assert.equal(p.code, 2, command);
      assert.match(p.stderr, /refused/, command);
    }
    assert.equal(gate(t, shell("python -I -m this", "PowerShell")).code, 2, "each tool its own list");
  });

  test("a listed command in the background is refused", (t) => {
    for (const tool of ["Bash", "PowerShell"]) {
      for (const flag of [true, "true", 1]) {
        const call = shell("python --version", tool);
        call.tool_input.run_in_background = flag;
        const p = gate(t, call);
        assert.equal(p.code, 2, `${tool} ${flag}`);
        assert.match(p.stderr, /refused/);
      }
      const call = shell("python --version", tool);
      call.tool_input.run_in_background = false;
      assert.equal(gate(t, call).code, 0, tool);
    }
  });

  test("a fetch of anything but the listed url is refused", (t) => {
    for (const url of [
      "https://example.com",
      "http://example.com/",
      "https://example.com/x",
      "https://www.example.com/",
      "https://example.com.evil.com/",
      "https://evil.com/?https://example.com/",
      "HTTPS://EXAMPLE.COM/",
    ]) {
      const p = gate(t, fetch(url));
      assert.equal(p.code, 2, url);
      assert.match(p.stderr, /refused/, url);
    }
  });

  test("a call or a list it cannot read is refused: the gate fails closed", (t) => {
    for (const call of [
      "{",
      "[]",
      "null",
      JSON.stringify({ tool_name: "Bash", tool_input: { command: ["python"] } }),
      JSON.stringify({ tool_name: "Bash", tool_input: "python --version" }),
      JSON.stringify({ tool_name: "Monitor", tool_input: { command: "python --version" } }),
      JSON.stringify({ tool_name: "WebSearch", tool_input: { query: "x" } }),
    ]) {
      assert.equal(gate(t, call).code, 2, call);
    }
    // A list file that is gone (stop-demo.ps1 removed it) or holds no lists refuses every call.
    const folder = tempFolder(t, "shell gate ");
    for (const args of [
      [],
      [join(folder, "missing.shell")],
      [list(t, "{")],
      [list(t, ["python --version"])],
      [list(t, { Bash: "python --version" })],
      [list(t), "extra"],
    ]) {
      const p = gate(t, shell("python --version"), args);
      assert.equal(p.code, 2, JSON.stringify(args));
      assert.match(p.stderr, /refused/);
    }
  });
});

describe("lock-hold.mjs, the machine-wide lock's holder", { skip: SKIP }, () => {
  test("it says held, then holds until its input ends", async (t) => {
    const p = startNode(t, "lock-hold.mjs", ["livecheck-0123"], null);
    assert.ok(await until(() => p.output() === "held\n"), p.output());
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(p.exitCode, null, "it holds while its input is open");
    p.stdin.end();
    assert.equal(await p.ended, 0);
  });
});
