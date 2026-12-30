// Replies rewritten in Node, outside Claude Code (Doofess/better-tui#103): the plugin's own `linkedReply`, loaded from this
// checkout, another folder or any commit, with what is at each path said by name. `scripts/replies.mjs` draws and compares
// replies with it, and the drawn replies (reply-draws.test.mjs) hold it to their rules.
import { existsSync, statSync } from "node:fs";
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

/** What the plugin's own lookup answers (`What` of links.tsx). */
const ANSWERS = ["file", "folder", "none"];

/** Every script opens in an editor, as Windows may say of each (`scriptEditors` of runs.ts). */
const EVERY_SCRIPT = { includes: () => true };

const slashed = (path) => path.replaceAll("\\", "/");

/** What the disk has at a path, a Mac's package too, a folder that opens as a file does (`isBundle` of runs.ts). */
function onDisk(path, { isBundle = () => false } = {}) {
  const found = statSync(path, { throwIfNoEntry: false });
  return found === undefined ? "none" : found.isDirectory() && !isBundle(path) ? "folder" : "file";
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
 * What is at each path and what a click there does, by name (`LOOKUPS_SAID`), or by a folder of this PC, which then is the
 * session's.
 */
export function lookupOf(name, system = SYSTEMS.windows) {
  const named = Object.hasOwn(LOOKUPS, name) ? LOOKUPS[name] : undefined;
  if (named !== undefined) return { ...system, system: system.name, ...named };
  if (!existsSync(name) || !statSync(name).isDirectory()) throw new Error(`no files "${name}": ${Object.keys(LOOKUPS).join(", ")}, or a folder that is there`);
  return { ...system, system: system.name, root: slashed(resolve(name)), home: slashed(homedir()), whatIsAt: onDisk };
}

/**
 * A version's `linkedReply`, given a reply and a lookup (`lookupOf`): the reply as Claude Code is to draw it, what was
 * answered of each path `asked` for, and the paths whose files `run`. An answer the plugin does not know is refused, as it would pass for a file that is not
 * there, or for one that is.
 */
export async function repliesAt(at) {
  const hooks = hooksOf(at);
  // A version before Doofess/better-tui#86 knows of no file that runs.
  const before = { clickRuns: () => false };
  const [replies, running] = await Promise.all(["replies.ts", "runs.ts"].map((file) => new URL(file, hooks)).map((url) => (isThere(url) ? import(url) : before)));
  if (replies.linkedReply === undefined) throw new Error(`no plugin/hooks/replies.ts in "${at}"`);

  return {
    async linkedReply(reply, { whatIsAt, runs, isMac, editors = [], root, home }) {
      const [asked, run] = [new Map(), new Set()];
      const clickRuns = runs ?? ((path) => running.clickRuns(path, { isMac, editors: isMac ? null : editors }));
      const answer = async (path) => {
        const what = await whatIsAt(path, running);
        if (!ANSWERS.includes(what)) throw new Error(`the lookup answered "${what}" for ${path}, and the plugin knows ${ANSWERS.join(", ")}`);
        asked.set(path, what);
        return what;
      };
      const text = await replies.linkedReply(reply, {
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
      });
      return { text, asked, run };
    },
  };
}
