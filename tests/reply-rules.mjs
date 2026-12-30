// The rules a rewritten reply is held to (Doofess/better-tui#103), with `marked` as the judge of what is a link: Claude Code
// reads a reply with a parser of its own that goes by `marked`'s names. Where a link leads and what runs is spelled here
// anew, for the names of reply-cases.mjs, and never asked of the plugin, whose answers are what is judged.
import { Marked } from "marked";
import { ICONS } from "./replies.mjs";

const marked = new Marked();

/** Each token of a reply, the outer before what it holds, a table's cell one too; `visit` answers false to pass over what a token holds. */
function walk(tokens, visit, within = []) {
  for (const token of tokens ?? []) {
    if (visit(token, within) === false) continue;
    const inside = [...within, token];
    walk(token.tokens, visit, inside);
    if (token.type === "list") walk(token.items, visit, inside);
    if (token.type === "table") walk([...token.header, ...token.rows.flat()].map((cell) => ({ ...cell, type: "cell", raw: cell.text })), visit, inside);
  }
}

/**
 * The address of a file in text or code, which a terminal makes a link of by itself: Windows Terminal's own pattern
 * (Microsoft.Terminal.Control.dll 1.25.3551.0, read at offset 1295704: `\b(?:https?|ftp|file)://[-A-Za-z0-9+&@#/%?=~_|$!:,.;]*[A-Za-z0-9+&@#/%=~_|$]`).
 */
const FILE_ADDRESS = /\bfile:\/\/[-A-Za-z0-9+&@#/%?=~_|$!:,.;]*[A-Za-z0-9+&@#/%=~_|$]/gi;

const isShown = ({ type, tokens }) => !tokens && ["text", "codespan", "escape"].includes(type);

/** What ends a word on screen, as most tokens do: a link's label is no part of the text beside it. Code is, as a terminal reads no colours. */
const APART = "\0";

/**
 * What a reply holds as `marked` reads it: its `links` in order, images among them, each with where it leads and its label as
 * shown, the `addresses` of files in its text and its inline code, and that `text` itself; a link and an address with the
 * tokens they stand `within`. A code block, of its `blocks`, is no text: an address in one is there to copy
 * (Doofess/better-tui#99). A link's own label is none either, as a terminal looks for no other link in it.
 */
export function readBy(reply) {
  const [links, blocks] = [[], []];
  // The text as the screen has it, and the token each stretch of it is from.
  const stretches = [];
  let text = "";
  const labelOf = (tokens) => {
    let label = "";
    walk(tokens, (token) => {
      if (token.type === "br") label += "\n";
      else if (isShown(token)) label += token.text;
    });
    return label;
  };

  walk(marked.lexer(reply), (token, within) => {
    if (token.type === "link" || token.type === "image") {
      const label = labelOf(token.tokens);
      links.push({ href: token.href, label, within, token });
      text += `${APART}${label}${APART}`;
      return false;
    }
    if (token.type === "code") blocks.push(token);
    if (isShown(token)) {
      stretches.push({ from: text.length, to: text.length + token.text.length, within, token });
      text += token.text;
    } else if (!["strong", "em", "del", "html"].includes(token.type)) {
      text += APART;
    }
    return true;
  });

  const addresses = [...text.matchAll(FILE_ADDRESS)].flatMap(({ 0: found, index }) => {
    const stretch = stretches.find(({ from, to }) => from <= index && index < to);
    return stretch === undefined ? [] : [{ href: found, within: stretch.within, token: stretch.token }];
  });
  return { links, addresses, blocks, text };
}

/** A site with no `https://` before it, of those in reply-cases.mjs. */
const SITE = /^(?:www\.)?example\.(?:com|org)(?:[/:?#]|$)/i;
/** The endings of reply-cases.mjs that run on any PC, and the script's that opens in an editor on Windows alone. */
const RUNS = /\.(?:exe|com|bat|img|msu|vhdx|py|sh)$/i;
const SCRIPT = /\.js$/i;
/** On a Mac a name with no ending, or with one of digits alone, may be a program's; a dot at its start begins none. `~` is the home folder. */
const NO_ENDING = /^(?!~+$)(?:\.?[^.]*|.*\.\d*)$/;
const DEVICE = /^(?:con|nul|aux|com\d)(?:\.|$)/i;
/** A line after a file's name, one or a range, as the plugin shows it. */
const LINE = /:\d+(?:[:-]\d+)?$|\(\d+(?:,\d+)?\)$/;

const decoded = (text) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

/**
 * Where a link leads: `to`, the same for every spelling of one place, and whether a click there `runs` something or reaches
 * another PC or a device. A line after a file's name and a place in it (`#L12`) are no part of where it leads: the plugin
 * leaves them out, as a click opens the file whole.
 */
export function leadsTo(href, { isMac, root, home, whatIsAt }) {
  const isFile = /^file:/i.test(href);
  if (href === "" || /^(?:#|mailto:)/i.test(href) || (!isFile && (/^[a-z][a-z\d+.-]+:(?!\d)/i.test(href) || SITE.test(href)))) return { to: href, runs: false };

  const written = decoded(href.replace(/^file:\/\/(?:\/(?=[a-z]:))?/i, "").replace(/[?#].*$/s, "")).replaceAll("\\", "/").replace(LINE, "");
  if (written.startsWith("//") || (isFile && !/^(?:\/|[a-z]:)/i.test(written))) return { to: written, runs: true };

  const drive = isMac ? "" : root.slice(0, 2);
  const whole = /^[a-z]:\//i.test(written) ? written : written.startsWith("/") ? `${drive}${written}` : written.startsWith("~/") ? `${home}${written.slice(1)}` : `${root}/${written}`;
  const parts = [];
  for (const part of whole.split("/")) {
    if (part === "..") parts.pop();
    else if (part !== "" && part !== ".") parts.push(part);
  }
  const path = `${isMac ? "/" : ""}${parts.join("/")}`;
  const to = isMac ? path : path.toLowerCase();
  const last = parts.at(-1) ?? "";
  if (whatIsAt(path) === "folder") return { to, runs: false };

  // Windows leaves out the dots and blanks a name ends in, and what stands before a `:` is a file's name there: `a.exe::$DATA`.
  const name = last.replace(/[. ]+$/, "");
  const names = name.split(/^[a-z]:\//i.test(written) || !isMac ? ":" : "/");
  const mayRun = names.some((part) => RUNS.test(part) || ((isMac || names.length > 1) && SCRIPT.test(part))) || (isMac ? NO_ENDING.test(last) : DEVICE.test(name));
  return { to, runs: mayRun };
}

/** The two rules, each as a fault of it reads. */
export const RULES = { runs: "a link leads to a file that runs", leads: "a link does not lead where it led" };

/**
 * Whether a link is one the plugin makes on purpose where the reply had none, a question for each kind: `text` is the
 * reply's as shown, `off` the links it took off.
 */
const MADE = [
  // Doofess/better-tui#65: a path in text, or a name in backticks, is a link where a file is there. It leads to what it names.
  ({ href, label }, { text, world }) => {
    const name = label.slice(ICONS.file.length);
    return label.startsWith(ICONS.file) && leadsTo(name, world).to === leadsTo(href, world).to && text.includes(name.replace(LINE, ""));
  },
  // Doofess/better-tui#65: a web address alone in backticks is a link to it.
  ({ href, label }, { text }) => label.startsWith(ICONS.web) && text.includes(href),
  // Doofess/better-tui#86: a link to a file that runs is its label alone, and an address there is then one by itself.
  ({ href, label }, { off }) => href.endsWith(label) && off.some((link) => link.label.includes(label)),
];

/**
 * The links of `before` beside those of `after`, each with its place (`placed`), as `{ was, is }`: one is undefined where a
 * link is gone or new. In the order of both, with as few of these as it allows, but for the new ones that `isMade` says of.
 */
export function beside(before, after, isMade = () => false) {
  const ways = new Map();
  const wayFrom = (i, j) => {
    if (i === before.length && j === after.length) return { faults: 0 };
    const at = i * (after.length + 1) + j;
    if (!ways.has(at)) {
      const [was, is] = [before[i], after[j]];
      const open = [];
      if (was !== undefined && was.to === is?.to) open.push({ faults: wayFrom(i + 1, j + 1).faults, next: [i + 1, j + 1], pair: { was, is } });
      if (was !== undefined) open.push({ faults: 1 + wayFrom(i + 1, j).faults, next: [i + 1, j], pair: { was } });
      if (is !== undefined) open.push({ faults: (isMade(is) ? 0 : 1) + wayFrom(i, j + 1).faults, next: [i, j + 1], pair: { is } });
      ways.set(at, open.reduce((best, way) => (way.faults < best.faults ? way : best)));
    }
    return ways.get(at);
  };

  const pairs = [];
  for (let way = wayFrom(0, 0); way.next !== undefined; way = wayFrom(...way.next)) pairs.push(way.pair);
  return pairs;
}

/** Links with where each leads (`leadsTo`). An image is no link to click, so it runs nothing, but keeps its place. */
export const placed = (links, world) => links.map((link) => ({ ...link, ...(link.token.type === "image" ? { to: `image ${link.href}`, runs: false } : leadsTo(link.href, world)) }));

/**
 * What is wrong with `drawn`, what the plugin made of `reply`, by the two rules, for a world (WORLDS of reply-cases.mjs):
 * `runs`, a link or an address that leads to a file that runs, and `leads`, a link of the reply that is gone, or a new one
 * the plugin does not make on purpose (`MADE`).
 */
export function faultsIn(reply, drawn, world) {
  const [before, after] = [reply, drawn].map(readBy);
  const [was, is] = [before, after].map(({ links }) => placed(links, world));
  const [off, kept] = [true, false].map((runs) => was.filter((link) => link.runs === runs));
  const context = { text: before.text, world, off };
  const isMade = (link) => MADE.some((isIt) => isIt(link, context));

  return [
    ...[...is, ...placed(after.addresses, world)].filter(({ runs }) => runs).map((link) => ({ ...link, rule: "runs", what: link.href })),
    // A link to a file that runs may be gone, on purpose (Doofess/better-tui#86). One that stays is a fault of the first rule alone.
    ...beside(kept, is.filter(({ runs }) => !runs), isMade)
      .filter((pair) => pair.was === undefined ? !isMade(pair.is) : pair.is === undefined)
      .map((pair) => ({ ...(pair.was ?? pair.is), rule: "leads", what: pair.is === undefined ? `${pair.was.href} is gone` : `${pair.is.href} is new` })),
  ];
}

/** As Markdown, the paragraph, heading or table's cell a fault stands in. */
const lineOf = ({ within }) => within.findLast(({ type }) => ["paragraph", "heading", "text", "cell"].includes(type)) ?? { raw: "", tokens: [] };

/** Whether any token of a reply, or of a part of one, is as `isIt` says. */
function holds(tokens, isIt) {
  let found = false;
  walk(tokens, (token, within) => {
    found ||= isIt(token, within);
  });
  return found;
}

const inList = (within) => within.some(({ type }) => type === "list");
/** Whether a fault stands in a quote in a list. */
const isInListedQuote = ({ within }) => within.some(({ type }, i) => type === "blockquote" && inList(within.slice(0, i)));

/** A tag or a comment, and no address in angle brackets, at the start of a line, in a list or a quote too. */
const TAG_FIRST = /^(?:[ \t>]|[-*+][ \t]|\d+[.)][ \t])*<(?![\w.+-]+:[^\s<>]*>)[a-z/!?]/im;

/** Whether a fence, `raw`, has a last line that ends it. */
const isClosed = (raw) => {
  const [mark = ""] = /^(?:`{3,}|~{3,})/.exec(raw) ?? [];
  const last = raw.trimEnd().split("\n").slice(1).at(-1)?.trim() ?? "";
  return last.startsWith(mark) && last === mark.charAt(0).repeat(last.length);
};
/** A fence whose list or quote ends before it does, or one as far in as code. */
const hasOpenFence = (reply) => holds(marked.lexer(reply), ({ type, raw, codeBlockStyle }) => type === "code" && (codeBlockStyle === "indented" ? /`{3}|~{3}/.test(raw) : !isClosed(raw)));

/** Whether a name may be defined in what is code for some: in such a fence, under a tag, an empty list item, or in code in a list. */
const isUnsure = (reply) => hasOpenFence(reply) || TAG_FIRST.test(reply) || /^\s*(?:[-*+]|\d+[.)])[ \t]*$/m.test(reply) || holds(marked.lexer(reply), ({ type }, within) => type === "code" && inList(within));

/**
 * What the plugin leaves as Claude Code draws it, on purpose, though a link there leads to a file that runs, or takes no
 * chance with: text it cannot write back exactly, as where it ends or whether it is code is read otherwise by some (pull
 * request #97, and blocksOf and partsOf of markdown.ts). Each is looked for around the fault, in a reply made as short as
 * still has it, so that what only stands by excuses nothing; `reply` is one such, which shows that the plugin still leaves it.
 */
export const LEFT = [
  {
    what: "a quote in a list, which ends elsewhere for some",
    reply: "- > [x](setup.exe)",
    isIn: ({ rule }, reply) => rule === "runs" && holds(marked.lexer(reply), ({ type }, within) => type === "blockquote" && inList(within)),
  },
  {
    what: "HTML: a tag or a comment beside the link, or at the start of a line, as where what it holds ends is not sure",
    reply: "see <kbd>[x](setup.exe)</kbd>",
    isIn: (fault, reply) => fault.rule === "runs" && (holds(lineOf(fault).tokens, ({ type }) => type === "html") || /<[!?]/.test(lineOf(fault).raw) || TAG_FIRST.test(reply)),
  },
  {
    what: "a backtick with no other, or one right after a ~, as code and text could then be swapped",
    reply: "[x](setup.exe) `",
    isIn: (fault) => fault.rule === "runs" && (/~`/.test(lineOf(fault).raw) || holds(lineOf(fault).tokens, (token) => isShown(token) && token.type !== "codespan" && token.text.includes("`"))),
  },
  {
    what: "a fence whose list or quote ends before it does, or one as far in as code, in which some read on",
    reply: "- ```\n[x](setup.exe)",
    isIn: ({ rule }, reply) => rule === "runs" && hasOpenFence(reply),
  },
  {
    what: "a line that starts with an address in angle brackets, or as far in as code, where it ends a list's item or a heading for some",
    reply: "- a\n<file:///C:/dev/app/setup.exe>",
    isIn: (fault, reply) =>
      fault.rule === "runs" && ((inList(fault.within) && /(?:^|\n)\s*</.test(lineOf(fault).raw)) || /^\s*<[^\n]*\n\s*(?:-+|=+)\s*$/.test(lineOf(fault).raw) || /^\s*(?:(?:[-*+]|\d+[.)])[ \t]*)+\n+ {4,}/m.test(reply)),
  },
  {
    what: "a name defined where it may be code: with a second definition no link stays while one of them runs, and with none it may be a link",
    reply: "-     [a]: setup.exe\n\n[a]\n\n[a]: a.ts",
    isIn: ({ rule, token }, reply) => {
      const [, name] = /\[([^[\]]+)\](?:\[\])?$/.exec(token.raw) ?? [];
      const isTwice = name !== undefined && reply.toLowerCase().split(`[${name.toLowerCase()}]:`).length > 2;
      return (rule === "leads" ? isTwice : /\[[^\]]*file:[^\]]*\]\[/i.test(reply)) && isUnsure(reply);
    },
  },
];

/**
 * Faults in today's code that the first draws found, left for a ticket of their own, as Doofess/better-tui#103 changes
 * nothing of the plugin: why each happens, and about the shortest `reply` that has it, which is to have it until the fault
 * is mended and leaves the list.
 */
export const KNOWN = [
  {
    what: "a link in another's label: the inner is taken off or not looked at, and the label then leads where the outer did not",
    reply: "[[x](setup.exe)](a.ts)",
    isIn: (_, reply) => /\]\((?:[^()]|\([^()]*\))*\)(?:\\.|[^[\]])*\]\(/.test(reply.replace(/(?<!\\)!\[[^\]]*\]\([^)]*\)/g, "")),
  },
  {
    what: "a link with brackets right before it: read as two brackets of one link, its address becomes a link in its own place",
    reply: "[0][x](https://x.com/a)",
    isIn: (_, reply) => /(?:\]\[(?:\\.|\[[^\]]*\]|[^[\]\\])*\]\(|(?:\[(?:\\.|[^[\]\\])*\]){3})/.test(reply),
  },
  {
    what: "a link or code over two lines in a quote in a list: the first line is passed over and not the second, whose address becomes a link",
    reply: "- > [the\n  > page](https://x.com/a)",
    isIn: (fault) => isInListedQuote(fault) && /\n[^\n]*(?:\]\(|`)/.test(lineOf(fault).raw),
  },
  {
    what: "a file that runs with a line, in angle brackets: `run.py:` reads as the scheme of an address, and the link stays",
    reply: "<run.py:3>",
    isIn: ({ rule, token }) => rule === "runs" && /^<[\w./-]+:\d+>$/.test(token.raw),
  },
  {
    what: "the address of a file that runs in emphasis by underscores: taken for the end of a longer word, it stays for a terminal to link",
    reply: "_file:///C:/dev/app/setup.exe_",
    isIn: ({ rule, href }, reply) => rule === "runs" && reply.includes(`_${href}`),
  },
  {
    what: "the address of a file with more right after it: read on to the next blank, where a terminal ends it at a bracket or a \\, or to the end of its code, where a terminal reads on",
    reply: "file:///C:/dev/app/setup.exe[x](a.ts)",
    isIn: (_, reply) => /file:\/\/[-\w+&@#/%?=~|$!:,.;]*\**(?:[([\]\\^]|\)\S|`+[^\s`]|https?:)/i.test(reply),
  },
  {
    what: "a link to a file that runs, or its address, right after an address in a label or in code: taken for a part of that address",
    reply: "[https://x.com/a](https://x.com/a)[x](setup.exe)",
    isIn: ({ rule, href }, reply) => /(?:(?<!\]\()(?:https?:\/\/|www\.)[^\s<]*|(?:https?:\/\/|www\.)[^\s<)]*)(?:\[|file:|https?:)/i.test(reply) || (rule === "leads" && /^https?:.*[[\]`▤]/i.test(href)),
  },
  {
    what: "a path with an underscore right before it that an address's own ends as emphasis: taken into the path, it leaves the address whole",
    reply: "_docs/../setup.exe https://x.com/Bar_(unit)",
    isIn: ({ rule }, reply) => rule === "leads" && /(?:^|[\s(])_[\w.~/][^\n]*https?:\/\/[^\s_]*_/.test(reply),
  },
  {
    what: "a link to a file that runs whose label is an address, written as text beside a mark: the backslashes before its marks become the address's",
    reply: ")[https://x.com/b_c](gone.exe)",
    isIn: ({ rule, href }) => rule === "leads" && /^https?:[^\\]*\\/i.test(href),
  },
  {
    what: "an image of a file that runs, by a name or with an image in its label: the name, or the address, is rewritten as a link's",
    reply: "![x][a]\n\n[a]: setup.exe",
    isIn: ({ token }, reply) => /(?<!\\)!\[(?:(?!\n\n)[\s\S])*\]\[/.test(reply) || (token.type === "image" && /(?<!\\)!\[[^\]]*\[(?:(?!\n\n)[\s\S])*\]\(\s*<?file:/i.test(reply)),
  },
  {
    what: "a \\ right before the address of a file that is not there: it escapes the backtick put after it",
    reply: "\\file://server/share/setup.exe `[x](a.ts)`",
    isIn: (_, reply) => /\\file:/i.test(reply),
  },
  {
    what: "a citation or a footnote that is one code or link with blanks at its ends: with none left once rewritten, it reads as a definition",
    reply: "[1]\n\n[1]: `` a.ts ``",
    isIn: (_, reply) => /^[ \t>*\d.-]*\[[^\]]+\]:\s*\S*[`[]/m.test(reply),
  },
  {
    what: "what the plugin takes for a definition and Claude Code does not, or the other way round: a `)` or more after a `>` as its address, or a fence",
    reply: "[a]: setup.exe\n[a]: )",
    isIn: ({ rule }, reply) => rule === "runs" && /\]:\s*(?:\)|<[^>\n]*>\S|`{3}|~{3})/.test(reply),
  },
];
