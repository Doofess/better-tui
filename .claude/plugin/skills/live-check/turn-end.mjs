// The hooks capture.ps1 writes into a demo's settings, SessionStart into every one's and Stop into a -Then or -Keys
// one's: node turn-end.mjs <marker>.
//
// Each run appends one line to its marker, the session's transcript path from the hook's input: at each turn's end
// (Stop), so capture.ps1 counts the turns that ended, and at the session's start, so it can read the transcript for a
// first prompt's command output when no turn ran. When the start's marker was written is also the demo's sign that it
// started (capture-mark.ps1, Get-StartOver). It always exits 0, so the demo shows no hook error.
import { appendFileSync, readFileSync } from "node:fs";

let path = "";
try {
  path = JSON.parse(readFileSync(0, "utf8")).transcript_path || "";
} catch {
  path = "";
}
try {
  if (process.argv[2]) appendFileSync(process.argv[2], `${typeof path === "string" ? path : ""}\n`);
} catch {
  // capture.ps1 then reports that the turn did not end, which is what it can tell
}
