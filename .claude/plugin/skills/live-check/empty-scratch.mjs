// Empties one lead's live-check scratch folder, C:\dev\livecheck-scratch\<lead name>, before a check that needs a
// project folder (Doofess/claude-setup#224, Doofess/claude-setup#375): removes it with all it holds and makes it again, empty, making the
// standing folder too on a PC's first check. With --remove first, removes that folder and makes nothing: a dead lead's
// folder. The one path is that folder, written out, the lead name being lowercase letters, digits and hyphens; anything
// else, the bare standing folder included, is refused, exit 1. Exit 2 when it could not be emptied or removed, exit 0
// when it was.
import { lstatSync, mkdirSync, rmSync } from "node:fs";

export const ROOT = "C:\\dev\\livecheck-scratch"; // the one folder the owner trusts for live checks
const REMOVE = "--remove";

/** The lead folder `args` name, root\<lead name>, or null for anything else. */
function leadFolder(args, root) {
  // Why only this shape (Doofess/claude-setup#375): each lead empties its own folder, so one lead's check never wipes
  // another's. A lead name holds no separator or dot, so the folder is always one level inside the root.
  if (args.length !== 1) return null;
  const given = args[0].replaceAll("/", "\\");
  const cut = given.lastIndexOf("\\");
  const [head, name] = [given.slice(0, cut), given.slice(cut + 1)];
  if (cut < 0 || head.toLowerCase() !== root.toLowerCase() || !/^[a-z0-9-]+$/.test(name)) return null;
  return `${root}\\${name}`;
}

/** Whether `path` is a symlink or a junction, which a delete through it would follow; false where it is missing. */
function isLink(path) {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

/** Empties, or with --remove removes, the lead folder `args` name under `root`, saying what it did through `print`;
 * its exit code. */
export function main(args, root = ROOT, print = console.log) {
  // Why: this script deletes, so it takes only a lead's folder, written out, after --remove when it is to go; a
  // mistyped or other path, or option, is refused, never emptied or removed.
  const remove = args[0] === REMOVE;
  const folder = leadFolder(remove ? args.slice(1) : args, root);
  const [verb, act] = remove ? ["removes", "remove"] : ["empties", "empty"];
  if (folder === null) {
    const usage = `node .claude/plugin/skills/live-check/empty-scratch.mjs [${REMOVE}] ${root.replaceAll("\\", "/")}/<lead name>`;
    print(
      `refused: this script ${verb} only ${root}\\<lead name>, the lead name in lowercase letters, digits and hyphens, ` +
        `given as its one path: ${usage}`,
    );
    return 1;
  }
  // Why: a junction in the root's place, or the folder's, would lead the delete outside. One inside the folder is
  // removed as a link, never followed (rmSync does not follow links).
  for (const place of [root, folder]) {
    if (isLink(place)) {
      print(`could not ${act} ${folder}: ${place} is a link or junction, not a folder of its own`);
      return 2;
    }
  }
  // Why retried (Doofess/claude-setup#226): what was just deleted can stay pending-delete while an indexer or
  // antivirus holds a handle, so the delete meets access denied or not empty, and the make access denied.
  try {
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch (e) {
    const held = e.code === "EPERM" || e.code === "EBUSY" ? " (a demo still running there holds it; the rest may be gone)" : "";
    print(`could not ${act} ${folder}${held}: ${e.message}`);
    return 2;
  }
  if (remove) {
    print(`removed ${folder}`);
    return 0;
  }
  for (const wait of [100, 200, 400, 800, null]) {
    try {
      mkdirSync(folder, { recursive: true });
      break;
    } catch (e) {
      if (wait === null || e.code !== "EPERM") {
        print(`could not make ${folder} again: ${e.message}`);
        return 2;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait);
    }
  }
  print(`emptied ${folder}`);
  return 0;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
