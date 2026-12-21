// The PreToolUse hook on Bash, PowerShell and WebFetch that capture.ps1 writes into a -Shell demo's settings:
// node shell-gate.mjs <list file>, the file capture.ps1 writes beside the demo's settings (livecheck-<token>.shell): a
// JSON object, each tool's name to its exact strings.
//
// A Bash or PowerShell call passes only when its command is one of that tool's strings, a WebFetch only when its url
// is, each written exactly: so a chain of listed parts, a redirect, a variable or an extra argument is refused, and so
// is a listed command run in the background. It passes with no output, so the demo's exact allow rules still decide
// the call too. Every other call, and any input or list it cannot read (stop-demo.ps1 removes the file), is refused:
// exit 2, with the reason on stderr, which the demo shows as the tool's error.
import { readFileSync } from "node:fs";

const FIELDS = { Bash: "command", PowerShell: "command", WebFetch: "url" };

/** The lists in the file capture.ps1 named: each tool's name to its strings. */
function readLists(args) {
  if (args.length !== 1) throw new Error("one argument, the list file");
  const lists = JSON.parse(readFileSync(args[0], "utf8").replace(/^\uFEFF/, ""));
  const ok =
    lists &&
    typeof lists === "object" &&
    !Array.isArray(lists) &&
    Object.values(lists).every((v) => Array.isArray(v) && v.every((s) => typeof s === "string"));
  if (!ok) throw new Error("the lists are no object of string lists");
  return lists;
}

/** "" when the call is one listed, else why it is refused. */
function verdict(raw, lists) {
  const call = JSON.parse(raw);
  const tool = call && typeof call === "object" ? call.tool_name : undefined;
  const field = Object.hasOwn(FIELDS, tool) ? FIELDS[tool] : undefined;
  if (!field) return `${tool} is no tool this demo runs`;
  const input = call.tool_input;
  const given = input && typeof input === "object" && !Array.isArray(input) ? input[field] : undefined;
  if (typeof given !== "string") return `the call names no ${field}`;
  // Why (Doofess/claude-setup#430): a -Shell demo runs no background command.
  if (![undefined, null, false].includes(input.run_in_background)) return "this demo runs no command in the background";
  if ((lists[tool] ?? []).includes(given)) return "";
  if (tool === "WebFetch") return "this demo fetches only https://example.com/, written exactly";
  return "this demo runs only its listed commands, each alone and written exactly as listed";
}

// Why every error is a refusal (Doofess/claude-setup#430): a hook that crashes lets the call through, and this one is
// the guard that keeps a -Shell demo's shell to its listed commands.
let why;
try {
  why = verdict(readFileSync(0, "utf8"), readLists(process.argv.slice(2)));
} catch (e) {
  why = `the demo's shell gate could not read the call or its list (${e?.name ?? "Error"})`;
}
if (why) {
  process.stderr.write(`refused by the live-check demo's shell gate: ${why}.\n`);
  process.exitCode = 2;
}
