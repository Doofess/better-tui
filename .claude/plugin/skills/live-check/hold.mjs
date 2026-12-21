// The PreToolUse hook on Read that capture.ps1 writes into a -Tools demo's settings:
// node hold.mjs <hold marker> <settings file> [longest wait in seconds, 300].
//
// A Read of a file named livecheck-hold.txt (any folder, any case) appends a line to the hold marker, then waits while
// the demo's settings file is there, so the agent that made the Read is still running, its row on screen, when
// capture.ps1 takes the picture; stop-demo.ps1 removes the settings file, which ends the wait. A TaskStop of the held
// agent does not, here: unless the engine ends this process, it waits on until the demo is stopped or the longest wait
// is up. A Read of livecheck-wait-<s>.txt waits s seconds, at most the longest wait, and notes nothing: a turn's timer,
// so it can stop its held agent later. Every other call passes at once. It prints nothing and always exits 0, so the
// demo's allow rules alone decide the Read and the demo shows no hook error.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { basename } from "node:path";

const HOLD_FILE = "livecheck-hold.txt";
const WAIT_FILE = /^livecheck-wait-(\d{1,6})\.txt$/;

/** The lowercase file name the hook's Read is of, or "" when the input is no Read of a file. */
function readName(raw) {
  try {
    const path = JSON.parse(raw)?.tool_input?.file_path;
    return typeof path === "string" ? basename(path.replaceAll("\\", "/")).toLowerCase() : "";
  } catch {
    return "";
  }
}

try {
  const [marker, settings, given] = process.argv.slice(2);
  // Why a longest wait: a kept demo nobody stops would otherwise hold its agent, and this process, for good.
  const longest = given === undefined ? 300 : Number(given);
  const name = readName(readFileSync(0, "utf8"));
  const wait = WAIT_FILE.exec(name);
  let seconds = -1;
  if (wait) {
    // Why at most the longest wait (Doofess/claude-setup#411): the hook's timeout outlives it, so the engine never
    // cuts a wait short. Why no marker: the hold marker ends capture.ps1's wait for the turn, and this turn still runs.
    seconds = Math.min(Number(wait[1]), longest);
  } else if (name === HOLD_FILE && marker && settings) {
    appendFileSync(marker, "held\n");
    seconds = longest;
  }
  if (seconds >= 0 && settings && Number.isFinite(seconds)) {
    const deadline = Date.now() + seconds * 1000;
    const tick = () => {
      if (existsSync(settings) && Date.now() < deadline) setTimeout(tick, 500);
    };
    tick();
  }
} catch {
  // no hold: the capture then shows the agent as far as it got
}
