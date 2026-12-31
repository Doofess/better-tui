// The plugin's own TypeScript loaded in Node, outside Claude Code, from this checkout, another folder or any commit: what
// `rows.mjs` (the status bar's rows, Doofess/better-tui#90) and `replies.mjs` (replies, Doofess/better-tui#103) load it with.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = join(import.meta.dirname, "..");

/** The scheme of a source read from a commit: `commit://<sha>/plugin/hooks/bar.ts`. */
const COMMIT = "commit:";

const shownAt = new Map();

/** A file of a commit, asked of git once; undefined where the commit has none. */
function showAt(sha, path) {
  const name = `${sha}:${path}`;
  if (!shownAt.has(name)) {
    try {
      shownAt.set(name, execFileSync("git", ["-C", ROOT, "show", name], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1e8 }));
    } catch {
      shownAt.set(name, undefined);
    }
  }
  return shownAt.get(name);
}

/** A source of the plugin by its URL, undefined where there is none. */
export function sourceAt(url) {
  if (url.protocol === COMMIT) return showAt(url.host, url.pathname.slice(1));
  return existsSync(url) ? readFileSync(url, "utf8") : undefined;
}

export const isThere = (url) => sourceAt(url) !== undefined;

/** The one tree `links.tsx` draws (`linkTree`): Node strips types and not JSX, and nothing loaded here draws. */
const TREE = /return \(\s*<Text\b[\s\S]*?<\/Text>\s*\)/;

/** How Node reads a file: the library the plugin ships (hooks/vendor) is JavaScript, with no types to strip. */
const formatOf = (name) => (/\.js(?:\?|$)/.test(name) ? "module" : "module-typescript");

// Node strips the types itself, but resolves no import without its extension, which is how the plugin's sources, and
// Claude Code, spell them. So the ending is added here, for the plugin's files alone.
registerHooks({
  resolve(specifier, context, next) {
    if (!/^\.\.?\//.test(specifier) || !/\/hooks\/[^/]+\.tsx?(?:\?|$)/.test(context.parentURL ?? "")) return next(specifier, context);
    const [url, other] = /\.\w+$/.test(specifier) ? [new URL(specifier, context.parentURL)] : [".ts", ".tsx"].map((ending) => new URL(`${specifier}${ending}`, context.parentURL));
    return { url: (other !== undefined && !isThere(url) ? other : url).href, format: formatOf(specifier), shortCircuit: true };
  },
  load(href, context, next) {
    const isLinks = /\/hooks\/links\.tsx$/.test(href);
    if (!href.startsWith(COMMIT) && !isLinks) return next(href, context);
    const source = sourceAt(new URL(href));
    if (source === undefined) throw new Error(`no ${href}`);
    return { format: formatOf(href), source: isLinks ? source.replace(TREE, "return null") : source, shortCircuit: true };
  },
});

/** The folder of a version's hook sources, as a URL: `at` a folder holding `hooks/`, or a commit; this checkout's with neither. */
export function hooksOf(at) {
  const folder = at === undefined ? join(ROOT, "plugin") : resolve(at);
  if (existsSync(join(folder, "hooks")) && statSync(join(folder, "hooks")).isDirectory()) return pathToFileURL(`${join(folder, "hooks")}/`);
  try {
    const sha = execFileSync("git", ["-C", ROOT, "rev-parse", "--verify", "--quiet", "--end-of-options", `${at}^{commit}`], { encoding: "utf8" }).trim();
    return new URL(`${COMMIT}//${sha}/plugin/hooks/`);
  } catch {
    throw new Error(`"${at}" is neither a commit of this repository nor a folder with the plugin's hooks/`);
  }
}
