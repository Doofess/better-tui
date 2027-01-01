// The rules a rewritten reply is held to (Doofess/better-tui#103), with `marked` as the judge of what is a link. That is a
// near reading, on purpose: Claude Code reads a reply with a parser of its own that goes by `marked`'s names, and 2.1.358's
// matches no release of it and reads no definitions (agent-wiki shared/notes/claude-code/
// 2026-12-30-marked-version-and-images-in-replies-2.1.358.md). Where a link leads and what runs is spelled here anew, for
// the names of reply-cases.mjs, and never asked of the plugin, whose answers are what is judged.
import { Marked, Tokenizer } from "marked";
import { ICONS } from "./replies.mjs";
import { table } from "./reply-tables.mjs";

/**
 * `marked`, but for a table's rows (reply-tables.mjs), and for a link in another's label, which it reads as the inner one
 * alone, the rest text: both are links for Claude Code 2.1.358, the outer one over what the inner leaves of the label, and none
 * in it is one by a name (agent-wiki shared/notes/claude-code/2026-12-30-known-link-faults-in-claude-code-2.1.358.md, section 3).
 */
const marked = new Marked({
  tokenizer: {
    table,
    link(src) {
      const label = src.startsWith("[") ? this.rules.inline.link.exec(src)?.[1] : undefined;
      if (!label?.includes("[")) return false;
      const outer = Tokenizer.prototype.link.call(this, `[x${src.slice(1 + label.length)}`);
      if (outer === undefined) return false;
      const { state } = this.lexer;
      const { inLink, isInLabel } = state;
      Object.assign(state, { inLink: true, isInLabel: true });
      const tokens = this.lexer.inlineTokens(label);
      Object.assign(state, { inLink, isInLabel });
      return { ...outer, raw: `[${label}${outer.raw.slice(2)}`, text: label, tokens };
    },
    reflink() {
      return this.lexer.state.isInLabel ? undefined : false;
    },
  },
});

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
 * terminal looks for no other link in it. But what Claude Code 2.1.358 writes out where `marked` shows nothing of it is text
 * here, as Markdown (Doofess/better-tui#107): an image, `alt (address)`, in a link's label too, and a definition's line.
 */
export function readBy(reply) {
  const [links, blocks] = [[], []];
  // The text as the screen has it, and the token each stretch of it is from.
  const stretches = [];
  let text = "";
  const writeOut = (token, within) => {
    text += APART;
    stretches.push({ from: text.length, to: text.length + token.raw.length, within, token, shown: token.raw });
    text += `${token.raw}${APART}`;
  };
  const labelOf = (tokens) => {
    let label = "";
    walk(tokens, (token) => {
      if (token.type === "br") label += "\n";
      else if (isShown(token)) label += token.text;
    });
    return label;
  };

  /** A link or an image; one with links in its label once for each piece of it between them, and each of those by itself. */
  const addLink = (token, within) => {
    const pieces = [[]];
    const images = [];
    walk(token.type === "image" ? [] : token.tokens, (held, inside) => {
      if (held.type === "link") pieces.push({ held, inside }, []);
      else if (held.type === "image") images.push({ held, inside });
      if (held.type === "image" || held.type === "br" || isShown(held)) pieces.at(-1).push(held);
      return held.type !== "link" && held.type !== "image";
    }, [...within, token]);

    for (const piece of token.type === "image" ? [token.tokens] : pieces) {
      if (!Array.isArray(piece)) {
        addLink(piece.held, piece.inside);
        continue;
      }
      const label = labelOf(piece);
      if (pieces.length > 1 && label.trim() === "" && !piece.some(({ type }) => type === "image")) continue;
      links.push({ href: token.href, label, within, token });
      text += `${APART}${label}${APART}`;
    }

    if (token.type === "image") writeOut(token, within);
    for (const { held, inside } of images) writeOut(held, inside);
  };

  const tokens = marked.lexer(reply);
  walk(tokens, (token, within) => {
    if (token.type === "link" || token.type === "image") {
      addLink(token, within);
      return false;
    }
    if (token.type === "def") writeOut(token, within);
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
    // A page's address in a definition's line is a link there, and what stands in it a part of that one.
    const isInLink = stretch?.token.type === "def" && /https?:\/\/[^\s<]*$/i.test(text.slice(stretch.from, index));
    return stretch === undefined || isInLink ? [] : [{ href: found, within: stretch.within, token: stretch.token, shown: stretch.shown ?? stretch.token.text, at: index - stretch.from }];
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
  if (written.startsWith("//") || (isFile && !/^(?:\/|[a-z]:)/i.test(written))) return { to: `//${written.replace(/^\/+/, "")}`, runs: true };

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

/**
 * The two rules, each as a fault of it reads. None looks at text that turns into code (a citation mark, `[1]`): the plugin
 * takes `[1]` for a link where `[1]:` is defined, as `marked` does and Claude Code does not, and writes it as code on purpose
 * where that leads to a file that runs, so no reading here tells one from the other. plugin/tests/replies.test.tsx spells out
 * which marks stay.
 */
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

/** Links with where each leads (`leadsTo`). An image is no link to click, so it runs nothing, but keeps its place; the address in one is text. */
export const placed = (links, world) =>
  links.map((link) => {
    const place = leadsTo(link.href, world);
    return { ...link, ...(link.token.type === "image" && !isAddress(link) ? { to: `image ${place.to}`, runs: false } : place) };
  });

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
function around({ token, within, href, at, shown }) {
  let [before, after] = ["", ""];

  // An address is a part of its text or code, and may go on in the next one.
  if (at !== undefined) {
    // Code over two lines is one line's as text.
    const start = Math.max(0, token.raw.replace(/\s/g, " ").indexOf(shown.replace(/\s/g, " "))) + at;
    [before, after] = [token.raw.slice(0, start), token.raw.slice(start)];
  }

  let held = token;
  // A definition is a line by itself.
  for (const holder of token.type === "def" ? [] : within.slice(Math.max(0, within.findLastIndex(isLine))).reverse()) {
    const raws = holder.tokens.map(({ raw }) => raw);
    const [inner, nth] = [raws.join(""), holder.tokens.indexOf(held)];
    const start = holder.raw.indexOf(inner);
    before = `${holder.raw.slice(0, start)}${raws.slice(0, nth).join("")}${before}`;
    after = `${after}${raws.slice(nth + 1).join("")}${holder.raw.slice(start + inner.length)}`;
    held = holder;
  }
  return { before, after: at === undefined ? after : after.slice(Math.min(href.length, shown.length - at)) };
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

const isLink = ({ type }) => type === "link";
/** How deep links stand in one another's labels in a token, one for each innermost: `[[x](a)](b)` is 2 deep. */
const depthsIn = ({ type, tokens }) => {
  const held = (tokens ?? []).flatMap(depthsIn);
  return (held.length === 0 ? [0] : held).map((depth) => depth + (type === "link" ? 1 : 0));
};

/** Whether a fault is an address in text or in code, and no link. */
const isAddress = ({ at }) => at !== undefined;
const isWeb = (href) => /^https?:/i.test(href);

/** Text without what is whole in it: the marks a `\` writes, code, and brackets with what they hold and lead to. */
const lessWhole = (text) => {
  let less = text.replace(/\\[^\w\s]/g, "").replace(/(`+)(?!`)[\s\S]*?[^`]\1(?!`)/g, "");
  for (let before = ""; before !== less; ) [before, less] = [less, less.replace(/\[[^[\]]*\](?:\([^()]*\))?/g, "")];
  return less;
};
/** Whether the plugin keeps a link to a name that runs by what is there: a folder, a site, or a document with such a place in it. */
const staysByWhatIsThere = (href, world) => {
  const isPath = !/^(?:[a-z][a-z\d+.-]+:|#)/i.test(href);
  const name = /^(?:[a-z]:|[/~])/i.test(href) ? href : `./${href}`;
  return isPath && !leadsTo(href, world).runs && leadsTo(name.replace("#", "/"), { ...world, whatIsAt: () => "none" }).runs;
};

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
 * request #97, and blocksOf and partsOf of markdown.ts), and what is a fault by `marked` and none as Claude Code 2.1.358
 * draws it (Doofess/better-tui#107). Each is looked for around the fault, in a reply made as short as
 * still has it, so that what only stands by excuses nothing; `reply` is one such, which shows that the plugin still leaves it.
 */
export const LEFT = [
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
      return stays(fault) && (isLeftOfItem || /^\s*<[^\n]*\n\s*(?:-+|=+)\s*$/.test(lineOf(fault).raw) || /^\s*(?:(?:[-*+]|\d+[.)])[ \t]*)+(?:>[ \t]*)?\n+(?:[ \t]*>[ \t]*\n+)* {4,}/m.test(upTo(fault)));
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
  {
    what: `a link by a name with a file that runs in round brackets right after it: the name and the file are read as a link, and taken off; a fault ${BY_MARKED}`,
    reply: "[x][a](setup.exe)\n\n[a]: a.ts",
    isIn: ({ isNew, rule, href, token, after, read }) => !isNew && rule === "leads" && /\]\[[^\]]*\]$/.test(token.raw) && !staysByWhatIsThere(href, read.world) && leadsTo(/^\(\s*<?([^\s<>)]*)/.exec(after)?.[1] ?? "", read.world).runs,
  },
  {
    what: `a link by a name alone, to a file that runs, with other brackets right after it: these are read as its name, one nothing is defined by; a fault ${BY_MARKED}`,
    reply: "[a][[]]\n\n[a]: setup.exe",
    // New where these were a link's to a file that runs: taken off, it leaves the name a link of its own.
    isIn: ({ rule, isNew, token, after, read }) =>
      rule === "runs" && /^\[[^\]]*\]$/.test(token.raw) && (isNew ? read.links.some(({ runs, before }) => runs && before.endsWith(token.raw)) : after.startsWith("[")),
  },
  {
    what: `an image by a name, of a file that runs: the name is rewritten as a link's; a fault ${BY_MARKED}`,
    reply: "![x][a]\n\n[a]: setup.exe",
    isIn: (fault) => {
      const isRewritten = ({ token, href }) => {
        const [, label, name] = /^!\[([\s\S]*)\]\[([^[\]]+)\]$/.exec(token.raw) ?? [];
        // Its label's own name leaves it an image all the same, and after an address the name is taken for a part of that one.
        return token.type === "image" && name !== undefined && leadsTo(href, fault.read.world).runs && label !== name && !/(?:https?:\/\/|www\.)[^\s<]*$/i.test(label);
      };
      if (!fault.isNew) return fault.rule === "leads" && isRewritten(fault);
      // Its label is text then, with the links and addresses in it.
      return fault.read.links.some((link) => isRewritten(link) && (isAddress(fault) ? link.label.includes(fault.href) : link.token.raw.includes(fault.token.raw)));
    },
  },
  {
    what: `a citation or a footnote that is one code or link: with no blanks left in it once rewritten, or none before, it reads as a definition, by whose name another link led; a fault ${BY_MARKED}`,
    reply: "[1]\n\n[1]: `` a.ts ``",
    isIn: ({ rule, isNew, href, token, read }) => {
      if (isNew) return /^[`[➚▤]/u.test(href) && !token.raw.includes(href);
      // One that led to a link as it is written, to a file that runs, which is taken off.
      const isLink = rule === "leads" && /^\[.*\]\(.*\)$/s.test(href) && /^!?\[.*\]$/s.test(token.raw);
      return isLink && [...href.matchAll(/\]\(\s*<?([^\s<>)]*)/g)].some(([, target]) => leadsTo(target, read.world).runs);
    },
  },
  {
    what: `what the plugin takes for a definition and marked does not, or the other way round: a \`)\` or more after a \`>\` as its address, or a fence; a fault ${BY_MARKED}`,
    reply: "[a]: setup.exe\n[a]: )",
    // One in round brackets leads by them to no file, and another one once the address in them has no scheme.
    // After a fence the plugin reads on in code, where marked reads text.
    isIn: (fault) => {
      const { rule, isNew, href, token, after } = fault;
      if (rule === "leads") return (isNew ? /^\(\// : /^\(file:/i).test(href);
      return (/^\[[^\]]*\]$/.test(token.raw) && ODD_DEFINITION.test(`${token.raw}${after}`)) || (stays(fault) && /^\[[^\]]*\]:[ \t]*\n[ \t]*(?:`{3}|~{3})/m.test(upTo(fault)));
    },
  },
  {
    // Drawn with the plugin on by Claude Code 2.1.358 (Doofess/better-tui#107): the whole address is linked, and without it cut.
    what: "a page's address that an underscore before a path or a link, or in the line before in a quote in a list, would cut as emphasis: taken into the path, or read apart, it leaves the address whole, which is where it was to lead",
    reply: "_docs/../setup.exe https://x.com/Bar_(unit)",
    isIn: (fault) => {
      const { rule, href, before, after } = fault;
      if (rule !== "leads" || !isWeb(href)) return false;
      const isTaken = `${href}${after}`.includes("_") && /(?:^|[\s(`])_[\w.~/[(]/.test(before);
      return isTaken || (isInListedQuote(fault) && /[_*~`[][^\n]*\n[^\n]*$/.test(before));
    },
  },
];

/**
 * Faults in today's code, good links lost or wrong, that are rare and that nobody can mend safely yet: those the first draws
 * found are mended (Doofess/better-tui#107, Doofess/better-tui#111). Why each happens, and about the shortest `reply` that
 * has it, which is to have it until the fault is mended and leaves the list. Each `isIn` asks of the fault's own rule, token
 * and place, never of the reply alone: one that looks anywhere in it covers a plain link that a broken plugin gets wrong
 * too, and reply-draws.test.mjs holds that it covers no fault but the plugin's own. Draws of other seeds find more now and
 * then, what is written for one of these falling together with something else.
 */
export const KNOWN = [
  {
    // Nobody has drawn one in Claude Code: were the address to end sooner there, a link left as written would run a file.
    what: "a web address after a `](` that is no link's, as where its `)` is missing, which marked reads on into a link to a file that runs: that link is taken off all the same, and the address is another then",
    reply: "](https://x.com/a),[x](setup.exe)",
    isIn: ({ rule, isNew, href, token, before, read }) => {
      const goesOn = (link) => /^(?:https?:|www\.).*(?:\[|file:)/i.test(link.token.raw) && link.before.endsWith("](");
      if (rule !== "leads" || !isWeb(href)) return false;
      return isNew ? before.endsWith("](") && read.links.some((link) => goesOn(link) && token.raw.startsWith(link.token.raw.split(/\[|file:/i, 1)[0])) : goesOn({ token, before });
    },
  },
  // Links in links' labels (Doofess/better-tui#113), which Claude is not known to write; none has been drawn in Claude Code.
  {
    what: "a link in the label of a link in another's label: only one label deep are they parted, so the good ones go with what runs, or the outer one leads on from its text",
    reply: "[[<a.ts:3> x](src/a.ts)](setup.exe)",
    isIn: ({ rule, isNew, newLabel, href, token, within, read }) => {
      const isDeep = (own, around) => [...around.filter(isLink), own].flatMap(depthsIn).some((depth) => depth > 2);
      const isRunning = (own) => isLink(own) && leadsTo(own.href, read.world).runs;
      if (rule !== "leads") return false;
      // The outer one is no link of the reply's where its label is the inner one alone, but a token.
      if (isNew) return holds(read.tokens, (own, around) => isLink(own) && own.href === href && isDeep(own, around) && holds(own.tokens, isRunning));
      const mayRun = (own) => isRunning(own) || (isLink(own) && staysByWhatIsThere(own.href, read.world));
      return isDeep(token, within) && (within.some(mayRun) || (newLabel !== undefined && holds(token.tokens, isRunning)));
    },
  },
  {
    what: "a link in emphasis that holds more of the label it stands in, where the outer one runs: parting them would take new marks",
    reply: "[**a [x](a.ts) b**](setup.exe)",
    isIn: ({ rule, isNew, within, read }) => {
      const outer = within.findLastIndex(isLink);
      const holdsMore = within.slice(outer + 1).some(({ type, tokens }) => ["strong", "em", "del"].includes(type) && tokens.length > 1);
      return rule === "leads" && !isNew && outer >= 0 && holdsMore && leadsTo(within[outer].href, read.world).runs;
    },
  },
  {
    what: "a link in the label of a link by a name: it goes with that one where the name leads to a file that runs, though Claude Code reads no definition, and once it is off the outer one leads on from its text",
    reply: "[<a.ts:3>][a]\n\n[a]: setup.exe",
    isIn: ({ rule, isNew, href, token, within, before, after, read }) => {
      const isByName = ({ type, raw, tokens }) => type === "link" && /\]\[[^\]]*\]$/.test(raw) && holds(tokens, isLink);
      if (rule !== "leads") return false;
      // With brackets in its label marked reads the link there and the name as two links beside each other.
      const [, last] = /\](\[[^[\]]*\])$/.exec(token.raw) ?? [];
      if (isNew) return holds(read.tokens, (own) => own.href === href && isByName(own)) || read.links.some((link) => link.token.raw === last && /\]\([^()]*\)[^[\]]*\]$/.test(link.before));
      const [, name] = (lessWhole(before).includes("[") && /^[^[\]]*\](\[[^[\]]+\])/.exec(after)) || [];
      const [, target = ""] = (/^\[[^[\]]*\]$/.test(token.raw) && /\]\(\s*<?([^\s<>)]*)[^()]*\)[^[\]]*\]$/.exec(before)) || [];
      const runs = (to) => leadsTo(to, read.world).runs;
      // The good one is that in the label, and the name's runs, or the other way round.
      return read.links.some((link) => link.runs && link.token.raw === name) || runs(target) || (isByName(token) && holds(token.tokens, (own) => isLink(own) && runs(own.href))) || within.some((own) => isByName(own) && runs(own.href));
    },
  },
  {
    what: "emphasis that starts before a link with one in its label, and ends in that label: marked reads the emphasis first and no outer link, but an address in it by itself, and the plugin that link",
    reply: "**[**[x](setup.exe)**](https://x.com/b)",
    isIn: ({ rule, isNew, token, within, before, read }) => {
      // A new link stands in no block of the reply's.
      const isCrossed = holds(isNew ? read.tokens : [within[0] ?? token],({ type, raw }) => ["strong", "em", "del"].includes(type) && /[[\]]/.test(lessWhole(raw)));
      return rule === "leads" && isCrossed && (isNew ? /^!?\[[^\]]*[*_~]/.test(token.raw) : /\]\([^)]*$/.test(before));
    },
  },
  {
    what: "brackets before a link, by whose name a site is defined, where a file it leads to runs: they are read as one, and its target, taken for text, as code",
    reply: "-     [x]: example.com\n[0][x](file:///C:/dev/app/setup.exe)",
    isIn: ({ rule, isNew, href, token, before, read }) => {
      const [, path] = /`([^`]+)`$/.exec(href) ?? [];
      const [, name] = /^\[([^[\]]+)\]/.exec(token.raw) ?? [];
      // As far in as code marked reads no definition, and the plugin does.
      const isDefined = read.tokens.some(({ raw }) => raw.includes(`[${name}]:`));
      return rule === "leads" && isNew && path !== undefined && leadsTo(path, read.world).runs && isDefined && /\]$/.test(before);
    },
  },
];
