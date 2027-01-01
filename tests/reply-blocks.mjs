// The blocks and pieces the plugin reads in a reply (plugin/hooks/pieces.ts, Doofess/better-tui#129) held to `marked`'s
// reading of the same Markdown, set as Claude Code 2.1.358 was seen to read and to draw one (agent-wiki shared/notes/
// claude-code/2026-12-31-replies-drawn-by-the-plugin-to-the-cell-2.1.358.md, sections 1 to 3): no definitions, no single
// `~`, no mail links, and images, titles, HTML and entities written out. That makes another judge than reply-rules.mjs',
// which reads definitions to find more links.
import { Marked, Tokenizer } from "marked";
import { ICONS } from "./replies.mjs";
import { table } from "./reply-tables.mjs";

const marked = new Marked({
  tokenizer: {
    table,
    def() {},
    reflink() {},
    del(src, ...rest) {
      return /^~~(?!~)/.test(src) ? Tokenizer.prototype.del.call(this, src, ...rest) : undefined;
    },
    url(src) {
      const token = Tokenizer.prototype.url.call(this, src);
      return /^(?:mailto|xmpp|ftp):/i.test(token?.href ?? "") ? undefined : token;
    },
  },
});

/** The top blocks of a Markdown, and what stands between them, as `marked` reads it. */
export const tokensOf = (markdown) => marked.lexer(markdown);

/** An issue or a pull request in short, a link in any text of its own (observed: `owner/repo#12`). */
const ISSUE = /(?<![\w./-])[A-Za-z0-9][\w-]*\/[A-Za-z0-9][\w.-]*#\d+\b/g;

/** Each character of `text` as it is drawn, with its `style` and where it leads. */
const drawnText = (text, style) => [...text].map((char) => ({ char, ...style }));

/** What `marked`'s inline tokens are drawn as, character by character. */
const drawnTokens = (tokens, style = {}) =>
  tokens.flatMap((token) => {
    const { type, raw, text, href, title } = token;
    const inside = (more) => drawnTokens(token.tokens, { ...style, ...more });
    if (type === "strong") return inside({ bold: true });
    if (type === "em") return inside({ italic: true });
    if (type === "del") return inside({ strikethrough: true });
    if (type === "codespan") return drawnText(text, { ...style, code: true });
    if (type === "br") return drawnText("\n", style);
    if (type === "escape") return drawnText(text, style);
    if (type === "checkbox") return drawnText(`${raw.trim().toLowerCase()} `, style);
    if (type === "image") return drawnText(text === "" ? href : `${text} (${href}${title ? ` "${title}"` : ""})`, style);
    if (type === "link") {
      if (/^mailto:/i.test(href)) return [...inside({}), ...(raw.startsWith("[") ? drawnText(` (${href.slice(7)})`, style) : [])];
      const label = token.tokens.length === 0 ? drawnText(href, { ...style, href }) : inside({ href });
      return [...label, ...(title ? drawnText(` (${href}) ("${title}")`, style) : [])];
    }
    if (token.tokens) return inside({});
    if (type !== "text" || style.href !== undefined) return drawnText(raw, style);
    let past = 0;
    const parts = [...raw.matchAll(ISSUE)].flatMap(({ 0: issue, index }) => {
      const before = raw.slice(past, index);
      past = index + issue.length;
      return [...drawnText(before, style), ...drawnText(issue, { ...style, href: `https://github.com/${issue.replace("#", "/issues/")}` })];
    });
    return [...parts, ...drawnText(raw.slice(past), style)];
  });

/** The text `marked`'s inline tokens are drawn as. */
export const shownBy = (tokens) => drawnTokens(tokens).map(({ char }) => char).join("");

/** What the plugin's pieces are drawn as today: an icon is a part of its link's label, and a name that runs is inline code. */
const drawnPieces = (pieces) =>
  pieces.flatMap(({ is, icon, href, label, text, ...style }) => {
    const own = icon === undefined ? [] : drawnText(ICONS[icon], { href, isIcon: true });
    if (is === "link") return [...own, ...label.flatMap(({ text: part, ...marks }) => drawnText(part, { ...marks, href }))];
    return [...own, ...drawnText(text, is === "runs" ? { ...style, isName: true } : style)];
  });

const MARKS = ["bold", "italic", "strikethrough"];

/** How two drawings of a text differ, undefined where they do not; the marks of an icon and the code of a name are no part of the pieces. */
function differText(own, judged) {
  const [is, was] = [own, judged].map((chars) => chars.map(({ char }) => char).join("").trimEnd());
  if (is !== was) return `the text ${JSON.stringify(is)} is ${JSON.stringify(was)}`;
  for (let i = 0; i < [...is].length; i++) {
    const [a, b] = [own[i], judged[i]];
    const at = JSON.stringify([...is].slice(i, i + 12).join(""));
    if (a.href !== b.href) return `${at} leads to ${a.href}, not ${b.href}`;
    if (!a.isIcon && MARKS.some((mark) => (a[mark] ?? false) !== (b[mark] ?? false))) return `${at} has other marks than ${JSON.stringify(b)}`;
    if (!a.isIcon && !a.isName && (a.code ?? false) !== (b.code ?? false)) return `${at} is ${b.code ? "" : "no "}code`;
  }
  return undefined;
}

const KINDS = { paragraph: "paragraph", text: "paragraph", heading: "heading", list: "list", blockquote: "quote", table: "table", code: "code", html: "other", hr: "other" };
const isBlock = ({ type }) => type !== "space";

const first = (found) => found.find((one) => one !== undefined);
const differAll = (blocks, tokens) =>
  blocks.length !== tokens.length ? `${blocks.map(({ kind }) => kind)} is ${tokens.map(({ type }) => type)}` : first(blocks.map((block, i) => differ(block, tokens[i])));

/** A list's item as `marked` has it, its box before its text. */
function inItem({ tokens }) {
  const [box, ...rest] = tokens;
  if (box?.type === "checkbox") return rest.length === 0 ? [{ type: "text", tokens: [box] }] : [{ ...rest[0], tokens: [box, ...rest[0].tokens] }, ...rest.slice(1)].filter(isBlock);
  // A loose item's box stands in its first paragraph.
  return tokens.filter(isBlock);
}

/** The blank lines after an item as `marked` has it, none before the first. */
const blanksAbove = (item) => Math.max(0, (/\s*$/.exec(item?.raw ?? "")[0].match(/\n/g) ?? []).length - 1);

const own = (text) => text.replace(/\r\n?/g, "\n").trimEnd();

/** How a block as the plugin reads it differs from `marked`'s token, undefined where it does not. */
function differ(block, token) {
  if (block.kind !== KINDS[token.type]) return `the ${block.kind} is ${token.type}`;
  switch (block.kind) {
    case "heading":
      if (block.level !== token.depth) return `level ${block.level} is ${token.depth}`;
    // falls through
    case "paragraph":
      return differText(drawnPieces(block.text), drawnTokens(token.tokens));
    case "list": {
      if ((block.first ?? "") !== token.start) return `the list starts at ${block.first}, not ${token.start}`;
      if (block.items.length !== token.items.length) return `${block.items.length} items are ${token.items.length}`;
      return first(block.items.map(({ blanks, blocks }, i) => (blanks === blanksAbove(token.items[i - 1]) ? differAll(blocks, inItem(token.items[i])) : `${blanks} blank lines before item ${i} are ${blanksAbove(token.items[i - 1])}`)));
    }
    case "quote":
      return differAll(block.blocks, token.tokens.filter(isBlock));
    case "table": {
      const rows = [token.header, ...token.rows];
      if (block.rows.length !== rows.length) return `${block.rows.length} rows are ${rows.length}`;
      if (block.aligned.some((align, i) => (align ?? null) !== token.align[i])) return `aligned ${block.aligned}, not ${token.align}`;
      if (block.rows.some((row, y) => row.length !== rows[y].length)) return `the rows have ${block.rows.map((row) => row.length)} cells, not ${rows.map((row) => row.length)}`;
      return first(rows.flatMap((row, y) => row.map((cell, x) => differText(drawnPieces(block.rows[y][x]), drawnTokens(cell.tokens)))));
    }
    default:
      return own(block.source) === own(token.raw) ? undefined : `${JSON.stringify(own(block.source))} is ${JSON.stringify(own(token.raw))}`;
  }
}

/** The pieces of a drawn block, of every text in it. */
export function piecesIn(block) {
  const inAll = (blocks) => blocks.flatMap(piecesIn);
  return { paragraph: () => block.text, heading: () => block.text, list: () => block.items.flatMap(({ blocks }) => inAll(blocks)), quote: () => inAll(block.blocks), table: () => block.rows.flat(2) }[block.kind]?.() ?? [];
}

/** What is wrong with whether a block says that it holds a link or a file that runs, undefined where nothing is. */
function differName({ holdsName }, told) {
  const holds = piecesIn(told).some(({ is }) => is !== "text");
  return holds === holdsName ? undefined : `it ${holds ? "holds" : "does not hold"} a name, and says otherwise`;
}

/**
 * Where a token may end: before a quote's last lines that hold its marks alone, too. Those are in no block of the plugin's,
 * which leaves such a quote to Claude Code (parts.ts), unless a fence or a quote in it is open there.
 */
const endsOf = ({ type, raw }) => [raw, ...(type === "blockquote" ? [raw.replace(/(?:\n[ \t>]*)+$/, "")] : [])].map((text) => text.trimEnd().length);

/**
 * What is wrong with the `blocks` the plugin reads in a `reply` it hands Claude Code as `text`: text that stands in none of
 * them, and each one told that `marked` ends elsewhere or draws otherwise, with its Markdown.
 */
export function faultsOfBlocks(reply, text, blocks) {
  const faults = [];
  const drawn = own(text);
  const tokens = new Map();
  let at = 0;
  for (const token of tokensOf(drawn)) {
    if (isBlock(token)) tokens.set(at + token.raw.search(/\S/), { ...token, ends: endsOf(token).map((end) => at + end) });
    at += token.raw.length;
  }
  const isNone = (text, above) => (above?.kind === "quote" ? text.replace(/^(?:\r?\n[ \t>]*)+/, "") : text).trim() === "";

  let [past, from] = [0, 0];
  for (const [i, block] of blocks.entries()) {
    if (!isNone(reply.slice(past, block.start), blocks[i - 1])) faults.push({ what: `${JSON.stringify(reply.slice(past, block.start))} is in no block`, block });
    past = block.end;
    const markdown = own(block.markdown);
    const start = drawn.indexOf(markdown, from);
    if (start < 0) faults.push({ what: "its Markdown is not in the reply's", block });
    from = start + markdown.length;
    const told = block.drawn();
    if (told === undefined || start < 0) continue;
    const token = tokens.get(start + markdown.search(/\S/));
    const what = token === undefined ? "no block starts there" : !token.ends.includes(from) ? `it is ${JSON.stringify(token.raw)}` : (differ(told, token) ?? differName(block, told));
    if (what !== undefined) faults.push({ what, block });
  }
  if (!isNone(reply.slice(past), blocks.at(-1))) faults.push({ what: `${JSON.stringify(reply.slice(past))} is in no block`, block: blocks.at(-1) });
  return faults;
}
