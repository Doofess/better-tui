// The rules a rewritten reply is held to (Doofess/better-tui#103), with `marked` as the judge of what is a link. That is a
// near reading, on purpose: Claude Code reads a reply with a parser of its own that goes by `marked`'s names, and 2.1.358's
// matches no release of it and reads no definitions (agent-wiki shared/notes/claude-code/
// 2026-12-30-marked-version-and-images-in-replies-2.1.358.md). Where a link leads and what runs is spelled here anew, for
// the names of reply-cases.mjs, and never asked of the plugin, whose answers are what is judged.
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
 * tokens they stand `within`, an address with its place `at` in its own; and the reply's `tokens`. A code block, of its
 * `blocks`, is no text: an address in one is there to copy (Doofess/better-tui#99). A link's own label is none either, as a
 * terminal looks for no other link in it.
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

  const tokens = marked.lexer(reply);
  walk(tokens, (token, within) => {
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
    return stretch === undefined ? [] : [{ href: found, within: stretch.within, token: stretch.token, at: index - stretch.from }];
  });
  return { links, addresses, blocks, text, tokens };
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

/** The place a path names, the same for every spelling of it: a path with a drive is Windows', where case tells none apart. */
export const placeOf = (path) => (/^[a-z]:/i.test(path) ? path.toLowerCase() : path);

/**
 * Where a link leads: `to`, the same for every spelling of one place, and whether a click there `runs` something or reaches
 * another PC or a device. A line after a file's name and a place in it (`#L12`) are no part of where it leads: the plugin
 * leaves them out, as a click opens the file whole. For a file on this PC its `path` too, in the case it is written in.
 */
export function leadsTo(href, { isMac, root, home, whatIsAt }) {
  const isFile = /^file:/i.test(href);
  if (href === "" || /^(?:#|mailto:)/i.test(href) || (!isFile && (/^[a-z][a-z\d+.-]+:(?!\d)/i.test(href) || SITE.test(href)))) return { to: href, runs: false };

  const written = decoded(href.replace(/^file:\/\/(?:\/(?=[a-z]:))?/i, "").replace(/[?#].*$/s, "")).replaceAll("\\", "/").replace(LINE, "");
  if (written.startsWith("//") || (isFile && !/^(?:\/|[a-z]:)/i.test(written))) return { to: written, runs: true };

  const [drive = ""] = /^[a-z]:/i.exec(root) ?? [];
  const whole = /^[a-z]:\//i.test(written) ? written : written.startsWith("/") ? `${drive}${written}` : written.startsWith("~/") ? `${home}${written.slice(1)}` : `${root}/${written}`;
  const parts = [];
  for (const part of whole.split("/")) {
    if (part === "..") parts.pop();
    else if (part !== "" && part !== ".") parts.push(part);
  }
  const path = `${drive === "" ? "/" : ""}${parts.join("/")}`;
  const to = placeOf(path);
  const last = parts.at(-1) ?? "";
  if (whatIsAt(path) === "folder") return { to, path, runs: false };

  // Windows leaves out the dots and blanks a name ends in, and what stands before a `:` is a file's name there: `a.exe::$DATA`.
  const name = last.replace(/[. ]+$/, "");
  const names = name.split(/^[a-z]:\//i.test(written) || !isMac ? ":" : "/");
  const mayRun = names.some((part) => RUNS.test(part) || ((isMac || names.length > 1) && SCRIPT.test(part))) || (isMac ? NO_ENDING.test(last) : DEVICE.test(name));
  return { to, path, runs: mayRun };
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
  ({ href, label }, { off }) => label !== "" && href.endsWith(label) && off.some((link) => link.label.includes(label)),
];

/** A link's label in one line, without the plugin's icon. */
const lessIcon = ({ label = "" }) => label.replace(/^[➚▤]\u00A0/u, "").replace(/\s+/g, " ").trim();
/**
 * How unlike two links to one place are, far less than one link more or less: by their labels first, where the place itself
 * may be the new one on purpose, but for none, then by how the place is written.
 */
const unlike = (was, is) => {
  const [old, label] = [was, is].map(lessIcon);
  const isPlace = old !== "" && /[./]/.test(label) && decoded(is.href).includes(label);
  return (old === label ? 0 : isPlace ? 5e-5 : 1e-4) + (was.href === is.href ? 0 : 1e-8);
};

/**
 * The links of `before` beside those of `after`, each with its place (`placed`), as `{ was, is }`: one is undefined where a
 * link is gone or new. In the order of both, with as few of these as it allows, but for the new ones that `isMade` says of,
 * and as few pairs that are none by `isOdd`; of several that lead to one place, those most alike go together.
 */
export function beside(before, after, isMade = () => false, isOdd = () => false) {
  const ways = new Map();
  const wayFrom = (i, j) => {
    if (i === before.length && j === after.length) return { faults: 0 };
    const at = i * (after.length + 1) + j;
    if (!ways.has(at)) {
      const [was, is] = [before[i], after[j]];
      const open = [];
      if (was !== undefined) open.push({ faults: 1 + wayFrom(i + 1, j).faults, next: [i + 1, j], pair: { was } });
      if (was !== undefined && was.to === is?.to) open.push({ faults: (isOdd({ was, is }) ? 1 : 0) + unlike(was, is) + wayFrom(i + 1, j + 1).faults, next: [i + 1, j + 1], pair: { was, is } });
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
 * Whether a link that leads where it led has another one's label now. No more is asked of a label, as the plugin writes many
 * anew on purpose: a file's path or a page's short address for one that names it, and code as text.
 */
function hasAnothersLabel({ was, is }, links, world) {
  const label = lessIcon(is);
  const isItsPlace = leadsTo(label, world).to === is.to || (/[./]/.test(label) && is.href.includes(label));
  return label !== lessIcon(was) && !isItsPlace && links.some((link) => link !== was && lessIcon(link) === label);
}

/** What holds text: a paragraph, a heading, an item's line or a table's cell. */
const isLine = ({ type }) => ["paragraph", "heading", "text", "cell"].includes(type);
/** The line a link or an address stands in, as Markdown. */
const lineOf = ({ within }) => within.findLast(isLine) ?? { raw: "", tokens: [] };

/** The Markdown right `before` and right `after` a link or an address, as far as its line goes. */
function around({ token, within, href, at }) {
  let [before, after] = ["", ""];

  // An address is a part of its text or code, and may go on in the next one.
  if (at !== undefined) {
    // Code over two lines is one line's as text.
    const start = Math.max(0, token.raw.replace(/\s/g, " ").indexOf(token.text.replace(/\s/g, " "))) + at;
    [before, after] = [token.raw.slice(0, start), token.raw.slice(start)];
  }

  let held = token;
  for (const holder of within.slice(Math.max(0, within.findLastIndex(isLine))).reverse()) {
    const raws = holder.tokens.map(({ raw }) => raw);
    const [inner, nth] = [raws.join(""), holder.tokens.indexOf(held)];
    const start = holder.raw.indexOf(inner);
    before = `${holder.raw.slice(0, start)}${raws.slice(0, nth).join("")}${before}`;
    after = `${after}${raws.slice(nth + 1).join("")}${holder.raw.slice(start + inner.length)}`;
    held = holder;
  }
  return { before, after: at === undefined ? after : after.slice(Math.min(href.length, token.text.length - at)) };
}

/**
 * What is wrong with `drawn`, what the plugin made of `reply`, by the two rules, for a world (WORLDS of reply-cases.mjs):
 * `runs`, a link or an address that leads to a file that runs, and `leads`, a link of the reply that is gone, or a new one
 * the plugin does not make on purpose (`MADE`). Each fault is the link or the address, as it stands in the reply, with the
 * text `before` and `after` it; one the reply does not hold `isNew`, and is as it stands in `drawn`. `read` is what the
 * exceptions below ask of the rest: the world, and the reply's `tokens`, `links` and `addresses`.
 */
export function faultsIn(reply, drawn, world) {
  const [before, after] = [reply, drawn].map(readBy);
  const [was, is] = [before, after].map(({ links }) => placed(links, world));
  const [off, kept] = [true, false].map((runs) => was.filter((link) => link.runs === runs));
  const context = { text: before.text, world, off };
  const isMade = (link) => MADE.some((isIt) => isIt(link, context));
  const isMislabelled = (pair) => hasAnothersLabel(pair, was, world);
  const running = [[was, is], [before, after].map(({ addresses }) => placed(addresses, world))].flatMap((sides) => beside(...sides)).filter((pair) => pair.is?.runs);

  const standing = (link) => ({ ...link, ...around(link) });
  let read;
  const faultOf = (pair, rule, what) => {
    read ??= { world, tokens: before.tokens, links: was.map(standing), addresses: before.addresses.map(standing) };
    return { ...standing(pair.was ?? pair.is), isNew: pair.was === undefined, rule, what, read };
  };
  return [
    ...running.map((pair) => faultOf(pair, "runs", pair.is.href)),
    // A link to a file that runs may be gone, on purpose (Doofess/better-tui#86). One that stays is a fault of the first rule alone.
    ...beside(kept, is.filter(({ runs }) => !runs), isMade, isMislabelled).flatMap((pair) => {
      if (pair.is === undefined) return [faultOf(pair, "leads", `${pair.was.href} is gone`)];
      if (pair.was === undefined) return isMade(pair.is) ? [] : [faultOf(pair, "leads", `${pair.is.href} is new`)];
      const newLabel = lessIcon(pair.is);
      return isMislabelled(pair) ? [{ ...faultOf(pair, "leads", `${pair.was.href} has the label of another, ${newLabel}`), newLabel }] : [];
    }),
  ];
}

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

/** Whether a fault is what the reply held already, and leads to a file that runs. */
const stays = ({ rule, isNew }) => rule === "runs" && !isNew;
/** The reply up to a fault, the whole block it stands in with it: what comes after it is no cause. */
const upTo = ({ token, within, read }) => read.tokens.slice(0, read.tokens.indexOf(within[0] ?? token) + 1).map(({ raw }) => raw).join("");

/** Whether a fault is an address in text or in code, and no link. */
const isAddress = ({ at }) => at !== undefined;
const isWeb = (href) => /^https?:/i.test(href);

/** Text without what is whole in it: the marks a `\` writes, code, and brackets with what they hold and lead to. */
const lessWhole = (text) => {
  let less = text.replace(/\\[^\w\s]/g, "").replace(/(`+)(?!`)[\s\S]*?[^`]\1(?!`)/g, "");
  for (let before = ""; before !== less; ) [before, less] = [less, less.replace(/\[[^[\]]*\](?:\([^()]*\))?/g, "")];
  return less;
};
/** The end of a link's label and its target, whole. */
const TARGET = /\]\(\s*(?:<([^<>\n]*)>|((?:[^\s<>()]|\([^()]*\))*))(?:\s+"[^"]*")?\s*\)/;
/** Where the first link leads whose label ends in `text`, undefined for none. */
const targetIn = (text) => {
  const [, wrapped, bare] = TARGET.exec(text) ?? [];
  return wrapped ?? bare;
};
/** Where the link leads in whose label a link stands, by the text around the inner one; undefined where it stands in none. */
const outerOf = ({ before, after }) => {
  const rest = lessWhole(after);
  return lessWhole(before).includes("[") && /^[^[\]]*\]\(/.test(rest) ? targetIn(rest) : undefined;
};
/** Whether the plugin keeps a link to a name that runs by what is there: a folder, a site, or a document with such a place in it. */
const staysByWhatIsThere = (href, world) => {
  const isPath = !/^(?:[a-z][a-z\d+.-]+:|#)/i.test(href);
  const name = /^(?:[a-z]:|[/~])/i.test(href) ? href : `./${href}`;
  return isPath && !leadsTo(href, world).runs && leadsTo(name.replace("#", "/"), { ...world, whatIsAt: () => "none" }).runs;
};

/** What a link leads to where the plugin's own link was put in the target's place: `[x]([➚ x.com](https://x.com))`. */
const madeInside = (href) => /^\[[➚▤]\u00A0(?:\\.|[^\]\\])*\]\((.*)\)$/su.exec(href)?.[1];
/**
 * Whether a fault is that a link, one as `isIt` says, has its address made a link in its own place: it is gone, and that is
 * new. A page's address is found there, and a path with a blank before it where a file is there.
 */
const isMadeInside = (fault, isIt) => {
  const { links, world } = fault.read;
  const made = madeInside(fault.href);
  if (fault.isNew) return made !== undefined && links.some((link) => leadsTo(link.href, world).to === leadsTo(made, world).to && isIt(link));
  return fault.rule === "leads" && (isWeb(fault.href) || (/\]\(\s/.test(fault.token.raw) && world.whatIsAt(leadsTo(fault.href, world).path) === "file")) && isIt(fault);
};

/**
 * The address of a file at the start of `text` as far as the plugin reads one, which a terminal ends sooner: to a blank, a
 * quote or a lone bracket, less what ends a sentence.
 */
const readOn = (text) => {
  let address = /^(?:[^\s<>"'`[\]\u2018-\u201F]|\[[^\s<>"'`[\]\u2018-\u201F]*\])*/u.exec(text)[0];
  const count = (mark) => address.split(mark).length;
  while (/[?!.,:;*_'"~]$/.test(address) || (address.endsWith(")") && count(")") > count("("))) address = address.slice(0, -1);
  return address;
};
/** Whether brackets in a link's label have no other of their pair, so that the plugin sees no link there. */
const hasLoneBracket = ({ token }) => /^!?\[(?:[^[\]]|\[[^[\]]*\])*\[[^\]]*\]\(/.test(token.raw);
/** Such an address that a link or another address stands in, or one that goes on past a link the plugin does not see; undefined for none. */
const addressOver = (fault) => {
  const own = isAddress(fault) ? fault.href : fault.token.raw;
  const [line, start] = [`${fault.before}${own}${fault.after}`, fault.before.length];
  const found = [...line.matchAll(/file:\/\//gi)].map(({ index }) => ({ index, address: readOn(line.slice(index)) }));
  return found.find(({ index, address }) => (index < start && index + address.length > start) || (!isAddress(fault) && hasLoneBracket(fault) && index + address.length > start + own.length))?.address;
};
/** Whether a link is part of the address of a file that runs, which is taken off whole. */
const isTakenIn = (link, world) => {
  const whole = isAddress(link) ? "" : (addressOver(link) ?? "");
  // On Windows what comes after a line's `:` may be a part hidden in the file; and a script's name with a `/` after it is barred.
  return [whole, whole.replace(/(:\d+).*$/s, "$1")].some((address) => leadsTo(address, world).runs) || /\.js\/$/i.test(whole);
};
/** Whether a new link or address is a piece of the address `link` stands in, or holds the link's own a second time. */
const isPieceWith = ({ href }, link) => {
  const [over, bare] = [addressOver(link), href.replace(/▤\u00A0|`/gu, "")];
  return over !== undefined && bare !== "" && (over.includes(bare) || bare.includes(link.href));
};
/** Whether a new link has a path in code as its target, or a part of one: the address there was taken for one by itself. */
const hasCodeInside = ({ isNew, href }) => isNew && /^(?:▤\u00A0)?`|`$/u.test(href);

/** The start of a definition the plugin takes for one and `marked` does not, or the other way round. */
const ODD_DEFINITION = /^\[[^\]]*\]:\s*(?:\)|<[^>\n]*>\S|`{3}|~{3})/;
/** Claude Code reads a reply's definitions as text, so what rests on one is a fault by `marked` alone (Doofess/better-tui#107). */
const BY_MARKED = "by marked alone, as Claude Code 2.1.358 reads no definition";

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
    isIn: (fault) => {
      const { tokens = [] } = fault.within.findLast(({ type }) => type === "list_item") ?? {};
      const before = tokens.slice(0, Math.max(0, tokens.findIndex((token) => fault.within.includes(token))));
      return stays(fault) && (isInListedQuote(fault) || before.some(({ type }) => type === "blockquote"));
    },
  },
  {
    what: "HTML: a tag or a comment beside the link, or at the start of a line, as where what it holds ends is not sure",
    reply: "see <kbd>[x](setup.exe)</kbd>",
    isIn: (fault) => stays(fault) && (holds(lineOf(fault).tokens, ({ type }) => type === "html") || /(?<!\\)<[!?]/.test(lineOf(fault).raw) || TAG_FIRST.test(upTo(fault))),
  },
  {
    what: "a backtick with no other, or one right after a ~, as code and text could then be swapped",
    reply: "[x](setup.exe) `",
    isIn: (fault) => stays(fault) && (/(?:^|[^~])~`|~~`(?![\s\S]*~~)/.test(lineOf(fault).raw) || holds(lineOf(fault).tokens, ({ type, tokens, text }) => type === "text" && !tokens && text.includes("`"))),
  },
  {
    what: "a fence whose list or quote ends before it does, or one as far in as code, in which some read on",
    reply: "- ```\n[x](setup.exe)",
    isIn: (fault) => stays(fault) && hasOpenFence(upTo(fault)),
  },
  {
    what: "a line that starts with an address in angle brackets, or as far in as code, where it ends a list's item or a heading for some",
    reply: "- a\n<file:///C:/dev/app/setup.exe>",
    isIn: (fault) => {
      const item = fault.within.findLast(({ type }) => type === "list_item")?.raw ?? "";
      const [mark = ""] = /^\s*(?:[-*+]|\d+[.)])[ \t]*/.exec(item) ?? [];
      const isLeftOfItem = [...item.matchAll(/\n( *)</g)].some(([, blanks]) => blanks.length < mark.length);
      return stays(fault) && (isLeftOfItem || /^\s*<[^\n]*\n\s*(?:-+|=+)\s*$/.test(lineOf(fault).raw) || /^\s*(?:(?:[-*+]|\d+[.)])[ \t]*)+\n+ {4,}/m.test(upTo(fault)));
    },
  },
  {
    what: "a name defined where it may be code: with a second definition no link stays while one of them runs, and with none it may be a link",
    reply: "-     [a]: setup.exe\n\n[a]\n\n[a]: a.ts",
    isIn: (fault, reply) => {
      const { rule, isNew, token, before, after } = fault;
      if (isNew || !isUnsure(reply)) return false;
      // An address in the label of what may be a link by a name: a file's stays, and a page's goes with the link, as marked
      // reads it on into that name.
      if (isAddress(fault)) return lessWhole(before).includes("[") && /^[^[\]]*\]\[/.test(after);
      const [, label] = (rule === "leads" && lessWhole(before).includes("[") && /^[^[\]]*\]\[([^[\]]+)\]/.exec(`${isWeb(token.raw) ? token.raw : ""}${after}`)) || [];
      const name = label ?? /\[([^[\]]+)\](?:\[\])?$/.exec(token.raw)?.[1];
      return name !== undefined && reply.toLowerCase().split(`[${name.toLowerCase()}]:`).length > (label !== undefined || rule === "runs" ? 1 : 2);
    },
  },
];

/**
 * Faults in today's code that the first draws found, left for a ticket of their own (Doofess/better-tui#107), as
 * Doofess/better-tui#103 changes nothing of the plugin: why each happens, and about the shortest `reply` that has it, which
 * is to have it until the fault is mended and leaves the list. Each `isIn` asks of the fault's own rule, token and place,
 * never of the reply alone: one that looks anywhere in it covers a plain link that a broken plugin gets wrong too, and
 * reply-draws.test.mjs holds that it covers no fault but the plugin's own. Draws of other seeds find more now and then,
 * what is written for one of these falling together with something else.
 */
export const KNOWN = [
  {
    what: "a link in another's label: the inner is taken off or not looked at, and the label then leads where the outer did not",
    reply: "[[x](setup.exe)](a.ts)",
    isIn: (fault) => {
      const { world, links } = fault.read;
      const outer = outerOf(fault);
      // The outer links whose inner one is taken off: each is a link then, and what its label holds besides, or its address
      // as text, is none.
      const freed = links.filter(({ runs }) => runs).map(outerOf).filter((href) => href !== undefined);
      // That address as text may have gone on into the next link.
      const isFreed = ({ before, token }) => before.endsWith("](") && token.raw.includes(`[${lessIcon(fault)}](`) && freed.some((href) => href !== "" && token.raw.startsWith(href));
      if (fault.isNew) return fault.rule === "leads" && (freed.includes(fault.href) || links.some(isFreed));
      if (fault.rule === "leads") {
        const { raw } = fault.token;
        const wasText = (href) => fault.before.endsWith("](") && href !== "" && (fault.newLabel !== undefined ? fault.href === href : fault.href !== href && (raw.startsWith(href) || href.startsWith(raw)));
        // The outer one by a name: marked reads that name as a link by itself.
        const [, name] = (lessWhole(fault.before).includes("[") && /^[^[\]]*\]\[([^[\]]*)\]/.exec(fault.after)) || [];
        return freed.some((href) => href === outer || wasText(href)) || (outer !== undefined && leadsTo(outer, world).runs) || links.some(({ runs, token }) => runs && token.raw === `[${name}]`);
      }
      return !isAddress(fault) && outer !== undefined && staysByWhatIsThere(outer, world);
    },
  },
  {
    what: "a link with brackets right before it: read as two brackets of one link, its address becomes a link in its own place",
    reply: "[0][x](https://x.com/a)",
    isIn: (fault) => isMadeInside(fault, ({ before }) => /(?<!\\)\]$/.test(before)),
  },
  {
    what: `a link by a name with a file that runs in round brackets right after it: the name and the file are read as a link, and taken off; ${BY_MARKED}`,
    reply: "[x][a](setup.exe)\n\n[a]: a.ts",
    isIn: ({ isNew, rule, href, token, after, read }) => !isNew && rule === "leads" && /\]\[[^\]]*\]$/.test(token.raw) && !staysByWhatIsThere(href, read.world) && leadsTo(/^\(\s*<?([^\s<>)]*)/.exec(after)?.[1] ?? "", read.world).runs,
  },
  {
    what: `a link by a name alone, to a file that runs, with other brackets right after it: these are read as its name, one nothing is defined by; ${BY_MARKED}`,
    reply: "[a][[]]\n\n[a]: setup.exe",
    // New where these were a link's to a file that runs: taken off, it leaves the name a link of its own.
    isIn: ({ rule, isNew, token, after, read }) =>
      rule === "runs" && /^\[[^\]]*\]$/.test(token.raw) && (isNew ? read.links.some(({ runs, before }) => runs && before.endsWith(token.raw)) : after.startsWith("[")),
  },
  {
    what: "a link or code over two lines in a quote in a list: the first line is passed over and not the second, whose address becomes a link",
    reply: "- > [the\n  > page](https://x.com/a)",
    isIn: (fault) => {
      if ((fault.rule === "runs" && !fault.isNew) || !isInListedQuote(fault)) return false;
      // Emphasis the first line opens ends in an address of the second, taken for one with none before it.
      const isOpened = isWeb(fault.href) && /[_*~`[][^\n]*\n[^\n]*$/.test(fault.before);
      return isMadeInside(fault, ({ token }) => token.raw.includes("\n")) || (hasCodeInside(fault) && fault.token.raw.includes("\n")) || isOpened;
    },
  },
  {
    what: "a file that runs with a line, in angle brackets: `run.py:` reads as the scheme of an address, and the link stays",
    reply: "<run.py:3>",
    isIn: ({ rule, token }) => rule === "runs" && /^<[\w./-]+:\d+>$/.test(token.raw),
  },
  {
    what: "the address of a file that runs in emphasis by underscores: taken for the end of a longer word, it stays for a terminal to link",
    reply: "_file:///C:/dev/app/setup.exe_",
    // New where a link right after the emphasis is text now, which a terminal reads the address on into.
    isIn: ({ rule, isNew, at, href, before, read }) =>
      rule === "runs" && isAddress({ at }) && before.endsWith("_") && (!isNew || read.addresses.some((address) => address.before.endsWith("_") && href.startsWith(address.href))),
  },
  {
    what: "the address of a file with more right after it: read on to the next blank, where a terminal ends it at a bracket or a \\, or to the end of its code, where a terminal reads on",
    reply: "file:///C:/dev/app/setup.exe[x](a.ts)",
    isIn: (fault, reply) => {
      const { rule, isNew, token, at, href, before, after } = fault;
      const { world, links, addresses } = fault.read;
      const isReadOn = (address) => readOn(`${address.href}${address.after}`).length > address.href.length;

      // Written as code, one that ends in a \ no longer escapes what comes after it.
      if (rule === "leads" && !isNew) return isTakenIn(fault, world) || /file:[^\s`]*\\[^\s`]*$/i.test(before);
      if (rule === "leads" && before.endsWith("\\`") && /file:[^\s`]*\\/i.test(reply)) return true;
      // One that took a link in leaves a piece of it.
      if (hasCodeInside(fault) && links.some((link) => isTakenIn(link, world) && isPieceWith(fault, link))) return true;
      if (rule === "leads") return false;
      // A link in it that is taken off too is written twice, and what one right after it is taken off for is a part of it then.
      if (isNew) return links.some((link) => link.runs && isPieceWith(fault, link)) || (isAddress(fault) && addresses.some((address) => href.startsWith(address.href) && isReadOn(address)));
      if (!isAddress(fault)) return false;
      const inCode = token.text.slice(at);
      return isReadOn(fault) || addressOver(fault) !== undefined || (token.type === "codespan" && href.length > inCode.length && !leadsTo(inCode, world).runs);
    },
  },
  {
    what: "a web address in brackets that marked reads on into a link after it: the link is rewritten all the same, right after a second pair of brackets or where it leads to a file that runs, and the address is another then",
    reply: "[https://x.com/a][1],[x](a.ts)",
    isIn: (fault) => {
      const { world, links } = fault.read;
      const goesInto = ({ token, before, after }) => {
        const [bracket] = isWeb(token.raw) && token.raw.includes("[") ? [`${token.raw}${after}`.slice(token.raw.indexOf("["))] : [];
        // The address of a file in angle brackets right after it is no link of the reply's, and rewritten too.
        if (isWeb(token.raw) && /\]\(?$/.test(token.raw) && /^<file:/i.test(after)) return leadsTo(after.slice(1).split(">", 1)[0], world).runs;
        const targets = [...(bracket ?? "").matchAll(/(?=\]\()/g)].map(({ index }) => targetIn(bracket.slice(index))).filter((target) => target !== undefined);
        return targets.length > 0 && (before.endsWith("[") ? /\]\[[^\]]*\]/.test(token.raw) : before.endsWith("](") && targets.some((target) => leadsTo(target, world).runs));
      };
      if (fault.rule !== "leads") return false;
      return fault.isNew ? links.some((link) => goesInto(link) && fault.token.raw.startsWith(link.token.raw.split("[", 1)[0])) : goesInto(fault);
    },
  },
  {
    what: "a link to a file that runs, or its address, right after an address in a label or in code: taken for a part of that address",
    reply: "[https://x.com/a](https://x.com/a)[x](setup.exe)",
    isIn: (fault) => {
      // For the address of a file code is no end of the one before it, and for a link it is. The target of a link with
      // another in its label is that link's.
      const isTarget = ({ token, before }) => token.type === "text" && before.endsWith("](") && TARGET.test(before);
      const isAfterAddress = (link) => !isTarget(link) && /(?<!\]\()(?:https?:\/\/|www\.)[^\s<]*$/i.test(isAddress(link) ? link.before : link.before.split(/[`>]/).at(-1));
      // Such a link stays, and an address with a blank before it in its target is rewritten there.
      return fault.rule === "runs" ? isAfterAddress(fault) : hasCodeInside(fault) && fault.read.links.some((link) => link.runs && isAfterAddress(link));
    },
  },
  {
    what: "a path with an underscore right before it that an address's own ends as emphasis: taken into the path, it leaves the address whole",
    reply: "_docs/../setup.exe https://x.com/Bar_(unit)",
    isIn: ({ rule, href, before, after }) => rule === "leads" && isWeb(href) && `${href}${after}`.includes("_") && /(?:^|[\s(`])_[\w.~/]/.test(before),
  },
  {
    what: "a link to a file that runs whose label is an address, written as text beside a mark: the backslashes before its marks become the address's",
    reply: ")[https://x.com/b_c](gone.exe)",
    isIn: ({ isNew, href, read }) => isNew && href.includes("\\") && read.links.some(({ runs, label }) => runs && isWeb(label) && label === href.replaceAll("\\", "")),
  },
  {
    what: `an image of a file that runs, by a name or with an image in its label: the name, or the address, is rewritten as a link's; by a name, ${BY_MARKED}`,
    reply: "![x][a]\n\n[a]: setup.exe",
    isIn: (fault) => {
      const isRewritten = ({ token, href }) => {
        if (token.type !== "image" || !leadsTo(href, fault.read.world).runs) return false;
        const [, label, name] = /^!\[([\s\S]*)\]\[([^[\]]+)\]$/.exec(token.raw) ?? [];
        // Its label's own name leaves it an image all the same, and after an address the name is taken for a part of that one.
        if (name !== undefined) return label !== name && !/(?:https?:\/\/|www\.)[^\s<]*$/i.test(label);
        return /^file:/i.test(href) && (hasLoneBracket({ token }) || /\]\(.*\]\(/s.test(token.raw));
      };
      if (!fault.isNew) return fault.rule === "leads" && isRewritten(fault);
      // An image still, of the path written there now, which has no `file:` any more, or by its label's own name; else its
      // label is text, with the links and addresses in it.
      const isOfPath = fault.token.type === "image" && hasCodeInside(fault) && !/`file:/i.test(fault.href);
      const isOf = ({ token, label }) => (isAddress(fault) ? label.includes(fault.href) : token.raw.includes(fault.token.raw) || isOfPath);
      return fault.read.links.some((link) => isRewritten(link) && isOf(link));
    },
  },
  {
    what: "a \\ right before the address of a file that is not there: it escapes the backtick put after it",
    reply: "\\file://server/share/setup.exe `[x](a.ts)`",
    // Code and text are swapped from there on, up to the last backtick, the reply's or one written for a link taken off.
    isIn: ({ isNew, rule, before, after, read }, reply) =>
      isNew
        ? /\\file:/i.test(reply) && before.includes("\\`")
        : rule === "runs"
          ? /\\file:[^\s`]*$/i.test(before)
          : /\\file:/i.test(before) && (/`|file:/i.test(after) || read.links.some(({ runs, token }) => runs && after.includes(token.raw))),
  },
  {
    what: `a citation or a footnote that is one code or link with blanks at its ends: with none left once rewritten, it reads as a definition, ${BY_MARKED}`,
    reply: "[1]\n\n[1]: `` a.ts ``",
    isIn: ({ isNew, href, token }) => isNew && /^[`[➚▤]/u.test(href) && !token.raw.includes(href),
  },
  {
    what: `what the plugin takes for a definition and marked does not, or the other way round: a \`)\` or more after a \`>\` as its address, or a fence; ${BY_MARKED}`,
    reply: "[a]: setup.exe\n[a]: )",
    isIn: ({ rule, token, after }) => rule === "runs" && /^\[[^\]]*\]$/.test(token.raw) && ODD_DEFINITION.test(`${token.raw}${after}`),
  },
  {
    // Text for marked by its lone bracket alone; Claude Code 2.1.358 reads no definition, so there each such line may be drawn.
    what: "the address of a file that runs in what the plugin takes for a definition, where it is text: it stays for a terminal to link",
    reply: "[a]:file:///C:/dev/app/setup.exe)",
    isIn: (fault) => stays(fault) && isAddress(fault) && /^\s*\[[^\]]*\]:\s*(?:\(\n\s*|\n\)\s*)$/.test(`${fault.before}\n${fault.after}`),
  },
];
