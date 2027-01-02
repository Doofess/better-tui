// Draws and compares replies as the plugin rewrites them, outside Claude Code (Doofess/better-tui#103), so that no builder
// writes a tool of their own for it. `--help` says how; the drawn replies are tests/reply-cases.mjs, the code under them and
// its worlds tests/replies.mjs.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { LOOKUPS_SAID, repliesAt, SYSTEMS, worldOf } from "../tests/replies.mjs";
import { drawnReply, shorter, textOf, WORLDS } from "../tests/reply-cases.mjs";
import { beside, KNOWN, placed, placeOf, readBy, RULES } from "../tests/reply-rules.mjs";
import { faultsOf, shortestOf } from "../tests/reply-search.mjs";

const HELP = `Replies as the plugin rewrites them, outside Claude Code.

  node scripts/replies.mjs draw [--at <version>] [the replies]
      What each reply becomes: its links, where each leads, and what is no link and why. With no reply named, reply 0 of the test's draw.
  node scripts/replies.mjs compare <version> [<version>] [the replies]
      The replies that differ from the first version to the second, by kind, the shortest of each. Exits 1 where any does.
      With no reply named, the first 4000 of the test's draw, each kind's example made as short as still differs so.

A version is a commit, or a folder that holds the plugin's hooks/; with none named, this checkout as it stands.

The replies, each option as often as needed:
  --reply <text>     one reply; --reply=<text> where it opens with a -
  --json <text>      one reply in JSON, as a failing test prints it
  --file <path>      a file as one reply, or a session's transcript (.jsonl), each text of Claude's in it a reply
  --seed <n>         the test's own draw (tests/reply-cases.mjs), 1 with none given
  --nth <n>          that reply of the draw alone
  --replies <n>      so many of the draw, from the first

  --columns <n>      as handed over in a window so wide, where a table that is cut has no icons; with none named every name has its own
  --on <system>      ${Object.keys(SYSTEMS).join(", ")}: whose rules, whatever this PC is (draw: windows, compare: both; a folder's files: this PC's alone)
  --files <name>     what is at each path (the draw's own replies: draw, others: opens)
${Object.entries({ draw: "the files the test's draw names, a folder or two among them", ...LOOKUPS_SAID, "<folder>": "what this PC has, the folder being the session's; every script counts as run, as which open in an editor is not asked" })
  .map(([name, said]) => `      ${name.padEnd(12)} ${said}`)
  .join("\n")}`;

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    help: { type: "boolean", short: "h" },
    ...Object.fromEntries(["at", "seed", "nth", "replies", "columns", "on", "files"].map((name) => [name, { type: "string" }])),
    ...Object.fromEntries(["reply", "json", "file"].map((name) => [name, { type: "string", multiple: true, default: [] }])),
  },
});
const [command, ...versions] = positionals;

const numberOf = (name, fallback) => {
  const text = options[name] ?? `${fallback}`;
  if (!/^\d+$/.test(text)) throw new Error(`--${name} "${text}": a whole number`);
  return Number(text);
};

/** The columns of the window the replies are handed over in, undefined for none. */
const columnsAsked = () => (options.columns === undefined ? undefined : numberOf("columns"));

const parsed = (text) => {
  try {
    const reply = JSON.parse(text);
    if (typeof reply === "string") return reply;
  } catch {}
  throw new Error(`--json ${text}: no text in JSON, as '"see a.ts"'`);
};

/** The replies in a file: the file itself, or what Claude wrote in a session's transcript. */
const repliesIn = (path) => {
  const text = readFileSync(path, "utf8");
  if (!path.endsWith(".jsonl")) return [text.replace(/\r?\n$/, "")];
  const entries = text.split("\n").filter((line) => line.trim() !== "").map((line) => JSON.parse(line));
  return entries
    .filter(({ type, message }) => type === "assistant" && Array.isArray(message?.content))
    .flatMap(({ message }) => message.content.filter(({ type }) => type === "text").map((part) => part.text));
};

/** The replies an option gives, blank ones left out. With none it stops: the draw's own, in their place, would pass for them. */
const given = (name, repliesOf) =>
  options[name].flatMap((value) => {
    const replies = repliesOf(value).filter((text) => text.trim() !== "");
    if (replies.length === 0) throw new Error(`no reply in --${name} ${JSON.stringify(value)}`);
    return replies;
  });

/**
 * The replies asked for, each a tree or a text and, where it is drawn, its number; `count` is how many of the draw with no
 * word of it.
 */
function repliesAsked(count) {
  const replies = [...given("reply", (text) => [text]), ...given("json", (text) => [parsed(text)]), ...given("file", repliesIn)];
  if (replies.length > 0) return replies.map((tree) => ({ tree }));
  const [seed, first] = [numberOf("seed", 1), numberOf("nth", 0)];
  const indexes = Array.from({ length: options.nth === undefined ? numberOf("replies", count) : 1 }, (_, i) => first + i);
  return indexes.map((index) => ({ tree: drawnReply(seed, index), name: `reply ${index} of seed ${seed}` }));
}

/** The worlds asked for: on each system asked for, or on this PC's own where the files are a folder's. */
function worldsAsked(isDrawn, systems) {
  const files = options.files ?? (isDrawn ? "draw" : "opens");
  if (options.on !== undefined && !Object.hasOwn(SYSTEMS, options.on)) throw new Error(`no system "${options.on}": ${Object.keys(SYSTEMS).join(", ")}`);
  if (files !== "draw" && !Object.hasOwn(LOOKUPS_SAID, files)) return [{ files, ...worldOf(files, SYSTEMS[options.on]) }];
  return (options.on === undefined ? systems : [options.on]).map((system) => ({ files, ...(files === "draw" ? WORLDS[system] : worldOf(files, SYSTEMS[system])) }));
}

/** `text` as a line starts with it. */
const opened = (text) => `${text[0].toUpperCase()}${text.slice(1)}`;
const indented = (text) => text.split(/\r?\n/).map((line) => `  ${line}`);
const labelOf = ({ label, href }) => label.replace(/\s+/g, " ") || `(no label, ${href})`;

/** Why the plugin makes no link of a path, by what it asked of it; one the reply has a link to is taken off by its name alone. */
function whyNot(path, { asked, run }, isLink) {
  const isIt = (other) => placeOf(other) === placeOf(path);
  const what = [...asked].find(([other]) => isIt(other))?.[1];
  if ((isLink || what === "file") && [...run].some(isIt)) return "a click there would run it";
  if (what !== undefined) return { none: "nothing is there", folder: "a folder is there", file: "a file is there, and the plugin leaves it" }[what];
  if (/^(?:https?:|mailto:|#)/i.test(path)) return "it leads to no file, so the plugin is at fault";
  return path.startsWith("//") ? "on another PC, or a device" : "not read as a path";
}

/** What a reply becomes, in lines. */
async function linesOf({ linkedReply }, tree, name, world) {
  const reply = textOf(tree);
  const drawing = await linkedReply(reply, world, columnsAsked());
  const [before, after] = [reply, drawing.text].map((text) => placed(readBy(text).links, world));
  const pairs = beside(before, after);
  const gone = pairs.filter(({ is }) => is === undefined).map(({ was }) => was);
  const isMentioned = (path) => [...after, ...gone].some(({ to }) => to === placeOf(path));

  const links = pairs.filter(({ is }) => is !== undefined).map(({ was, is }) => `${labelOf(is)}  ${is.token.type === "image" ? "an image from" : "leads to"} ${is.href}${was === undefined ? ", a link the plugin made" : ""}`);
  const none = [
    ...gone.map((link) => `${labelOf(link)}  ${link.href}: ${whyNot(link.to, drawing, true)}`),
    ...[...drawing.asked.keys()].filter((path) => !isMentioned(path)).map((path) => `${path}: ${whyNot(path, drawing, false)}`),
    ...readBy(reply).blocks.map(() => "a code block: nothing in one is made a link"),
  ];
  // What runs is spelled for the draw's own files alone.
  const faults = world.files !== "draw" ? [] : await Array.fromAsync(faultsOf(linkedReply, tree, world));
  const saidOf = ({ rule, what, excuse }) => {
    const said = excuse === undefined ? "" : ` (${KNOWN.includes(excuse) ? "a known fault" : "left so on purpose"}: ${excuse.what})`;
    return `${opened(RULES[rule])}: ${what}${said}`;
  };

  return [
    "", `${opened(name)}, on ${world.name}, the files: ${world.files}`, ...indented(reply),
    "is drawn from", ...indented(drawing.text),
    ...(links.length === 0 ? [] : ["Its links", ...links.map((line) => `  ${line}`)]),
    ...(none.length === 0 ? [] : ["No link", ...none.map((line) => `  ${line}`)]),
    ...faults.map(saidOf),
  ];
}

async function draw() {
  const asked = repliesAsked(1);
  const worlds = worldsAsked(asked[0]?.name !== undefined, ["windows"]);
  const version = await repliesAt(options.at);
  for (const { tree, name = "the reply" } of asked) for (const world of worlds) console.log((await linesOf(version, tree, name, world)).join("\n"));
}

/** What changed between two drawings of a reply, in words: the links gone and new, by what they lead to. */
function changes(was, is, world) {
  const kindOf = ({ token, href }) => (token.type === "image" ? "an image" : /^https?:/i.test(href) ? "a link to a page" : /^(?:mailto:|#)/i.test(href) ? "a link to no file" : "a link to a file");
  const [before, after] = [was, is].map((text) => placed(readBy(text).links, world));
  const pairs = beside(before, after);
  const words = pairs.flatMap((pair) =>
    pair.is === undefined ? [`${kindOf(pair.was)} gone`] : pair.was === undefined ? [`${kindOf(pair.is)} new`] : pair.was.label === pair.is.label ? [] : [`${kindOf(pair.is)} with another label`],
  );
  return opened(words.length === 0 ? "the same links in another text" : [...new Set(words)].sort().join("; "));
}

async function compare() {
  const asked = repliesAsked(4000);
  const worlds = worldsAsked(asked[0]?.name !== undefined, Object.keys(SYSTEMS));
  const columns = columnsAsked();
  const [before, after] = [await repliesAt(versions[0]), await repliesAt(versions[1])];
  const kinds = new Map();
  let differ = 0;

  /** How a reply differs from the one version to the other, undefined where it does not. */
  const differing = async (tree, world) => {
    const reply = textOf(tree);
    const [was, is] = [(await before.linkedReply(reply, world, columns)).text, (await after.linkedReply(reply, world, columns)).text];
    return was === is ? undefined : { tree, reply, was, is, kind: changes(was, is, world) };
  };

  for (const { tree, name } of asked) {
    const found = (await Promise.all(worlds.map(async (world) => ({ ...(await differing(tree, world)), name, world })))).filter(({ kind }) => kind !== undefined);
    if (found.length > 0) differ++;
    for (const one of found) {
      const seen = kinds.get(one.kind);
      kinds.set(one.kind, { count: (seen?.count ?? 0) + 1, shortest: seen === undefined || one.reply.length < seen.shortest.reply.length ? one : seen.shortest });
    }
  }

  for (const [kind, { count, shortest }] of [...kinds].sort(([, a], [, b]) => b.count - a.count)) {
    const { name, world } = shortest;
    const stillSo = async (tree) => {
      const less = await differing(tree, world);
      return less?.kind === kind ? less : undefined;
    };
    const { reply, was, is } = await shortestOf(shortest, (one) => shorter(one.tree), stillSo);
    const lined = (mark, text) => indented(text).map((line, i) => (i === 0 ? line.replace(" ", mark) : line));
    console.log(["", kind, `${count}, the shortest on ${world.name}${name === undefined ? "" : `, ${name}`}`, ...indented(reply), ...lined("-", was), ...lined("+", is)].join("\n"));
  }

  const counted = (count) => `${count} ${count === 1 ? "reply" : "replies"}`;
  console.log(`\n${differ === 0 ? "No reply differs" : `${counted(differ)} ${differ === 1 ? "differs" : "differ"}`}: ${counted(asked.length)} on ${worlds.map((world) => world.name).join(" and ")}${columns === undefined ? "" : `, in a window of ${columns} columns`}.`);
  process.exitCode = differ === 0 ? 0 : 1;
}

const COMMANDS = { draw: [draw, 0, 0], compare: [compare, 1, 2] };
const [run, least, most] = COMMANDS[command] ?? [];

if (options.help || run === undefined || versions.length < least || versions.length > most) {
  console[options.help ? "log" : "error"](HELP);
  process.exitCode = options.help ? 0 : 2;
} else {
  await run().catch((error) => {
    console.error(`replies.mjs: ${error.message}`);
    process.exitCode = 2;
  });
}
