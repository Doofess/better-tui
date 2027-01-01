// Replies rewritten in Node, outside Claude Code (Doofess/better-tui#103): the plugin's own `readReply`, loaded from this
// checkout, another folder or any commit, with what is at each path said by name. `scripts/replies.mjs` draws and compares
// replies with it, and the drawn replies (reply-draws.test.mjs) hold it to their rules.
import { statSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { hooksOf, isThere } from "./plugin-source.mjs";

/** The icons a link's label opens with (the Symbol set's, which any terminal shows), each with its blank. */
export const ICONS = { web: "➚\u00A0", file: "▤\u00A0" };

/** The two systems whose rules differ, whatever this one is: the session's folder, the home folder. */
export const SYSTEMS = {
  windows: { name: "windows", isMac: false, root: "C:/dev/app", home: "C:/Users/me" },
  mac: { name: "mac", isMac: true, root: "/Users/me/app", home: "/Users/me" },
};

/** This PC's own system, by whose rules the plugin goes here: on Linux those that are no Mac's, with paths that have no drive. */
const THIS_PC = { win32: SYSTEMS.windows, darwin: SYSTEMS.mac }[process.platform] ?? { name: process.platform, isMac: false };

/** What the plugin's own lookup answers (`What` of links.tsx). */
const ANSWERS = ["file", "folder", "none"];

/** Every script opens in an editor, as Windows may say of each (`scriptEditors` of runs.ts). */
const EVERY_SCRIPT = { includes: () => true };

const slashed = (path) => path.replaceAll("\\", "/");

/**
 * What the disk has at a path, as the plugin's lookup answers it (`lookUp` of links.tsx): a Mac's package is a file, a
 * folder that opens as one does (`isBundle` of runs.ts), and what cannot be told, or is neither, is nothing.
 */
function onDisk(path, { isBundle = () => false } = {}) {
  try {
    const found = statSync(path);
    return found.isFile() || (found.isDirectory() && isBundle(path)) ? "file" : found.isDirectory() ? "folder" : "none";
  } catch {
    return "none";
  }
}

/** A file wherever the name has an ending: with one at every path, each word of a label or in backticks would be a file. */
const wherePlausible = (path) => (/[^/]\.[^/.]+$/.test(path) ? "file" : "none");

const LOOKUPS = {
  opens: { whatIsAt: wherePlausible, editors: EVERY_SCRIPT },
  runs: { whatIsAt: wherePlausible, runs: () => true },
  none: { whatIsAt: () => "none" },
  folder: { whatIsAt: () => "folder" },
};

export const LOOKUPS_SAID = {
  opens: "a file wherever a name has an ending; one runs only by its name (setup.exe), a script opens in an editor on Windows",
  runs: "a file wherever a name has an ending, and a click runs each, whatever its name",
  none: "nothing at any path",
  folder: "a folder at every path",
};

/**
 * A world: a system (SYSTEMS) with what is at each path and what a click there does, by a lookup's name (`LOOKUPS_SAID`),
 * or by a folder of this PC, which then is the session's, and goes by this PC's rules alone: its paths are no other system's.
 */
export function worldOf(name, system) {
  if (Object.hasOwn(LOOKUPS, name)) return { ...(system ?? SYSTEMS.windows), ...LOOKUPS[name] };
  if (onDisk(name) !== "folder") throw new Error(`no files "${name}": ${Object.keys(LOOKUPS).join(", ")}, or a folder that is there`);
  if (system !== undefined && system.name !== THIS_PC.name) throw new Error(`the files of a folder go by this PC's rules, ${THIS_PC.name}, and not by ${system.name}'s`);
  return { ...THIS_PC, root: slashed(resolve(name)), home: slashed(homedir()), whatIsAt: onDisk };
}

/**
 * `linkedReply` by a version's own code (`readReply`, before Doofess/better-tui#129 its `linkedReply`), given a reply, a world
 * (`worldOf`) and the columns of the window, undefined for none known, which a version before Doofess/better-tui#140 does not
 * go by: the reply as Claude Code is to draw it, what was answered of each path `asked` for, the paths whose files `run`, and
 * what gives its `blocks`, undefined for a version before #129. An answer the plugin does not know is refused, as it would pass
 * for a file that is not there, or for one that is.
 */
export async function repliesAt(at) {
  const hooks = hooksOf(at);
  // A version before Doofess/better-tui#86 knows of no file that runs.
  const before = { clickRuns: () => false };
  const [replies, running] = await Promise.all(["replies.ts", "runs.ts"].map((file) => new URL(file, hooks)).map((url) => (isThere(url) ? import(url) : before)));
  if (replies.readReply === undefined && replies.linkedReply === undefined) throw new Error(`no plugin/hooks/replies.ts in "${at}"`);

  return {
    async linkedReply(reply, { whatIsAt, runs, isMac, editors = [], root, home }, columns) {
      const [asked, run] = [new Map(), new Set()];
      const clickRuns = runs ?? ((path) => running.clickRuns(path, { isMac, editors: isMac ? null : editors }));
      const answer = async (path) => {
        const what = await whatIsAt(path, running);
        if (!ANSWERS.includes(what)) throw new Error(`the lookup answered "${what}" for ${path}, and the plugin knows ${ANSWERS.join(", ")}`);
        asked.set(path, what);
        return what;
      };
      const read = replies.readReply ?? (async (...given) => ({ markdown: await replies.linkedReply(...given) }));
      const { markdown: text, blocks } = await read(reply, {
        ...ICONS,
        ownGitlab: null,
        root,
        home,
        isMac,
        runs: (path) => {
          const isRun = clickRuns(path);
          if (isRun) run.add(path);
          return isRun;
        },
        whatIsAt: answer,
        // What a version before Doofess/better-tui#86 asks.
        isFile: async (path) => (await answer(path)) === "file",
      }, columns);
      return { text, asked, run, blocks };
    },
  };
}
