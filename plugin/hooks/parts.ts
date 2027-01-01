/**
 * Which blocks of a reply the plugin draws, so that their links and files have a tool row's look, and which stay Claude
 * Code's (Doofess/better-tui#131, #132, #133), with the blank rows between them, before a colour or an element (reply.tsx). A
 * block that holds no name is Claude Code's, and so is each whose cells are not known, by what was seen of 2.1.358 (agent-wiki
 * shared/notes/claude-code/2026-12-31-replies-drawn-by-the-plugin-to-the-cell-2.1.358.md, its construction B').
 */
import { CODE_SPARE, endsIn, isWhole, linesOf, type OwnLine, type Told } from './lines'
import type { ReplyBlock } from './pieces'
import type { Line } from './spans'
import { isShort } from './tables'

/**
 * A part of a reply, `gap` blank rows below the one before it: the `lines` of a block the plugin draws; or blocks side by
 * side that Claude Code draws, from their `markdown`, as a row of its own (`isRow`, `next()`) or in a `Markdown` element. A
 * row brings the blank row before it itself, in the usual view and not in ctrl+o, so it stands first, or where an element
 * would draw something else.
 */
export type ReplyPart = { gap: number } & ({ by: 'plugin'; lines: readonly OwnLine[] } | { by: 'claude'; markdown: string; isRow: boolean })

/** The cells before a reply's text, its bullet's and one blank. */
export const INDENT = 2

/** What stands in a block as its neighbours' blank rows go by it. */
type Shape = Exclude<Told['kind'], 'code' | 'other'> | 'fence' | 'indented' | 'rule' | 'html'

function shapeOf({ kind, markdown }: ReplyBlock): Shape {
  const start = markdown.trimStart()

  return kind === 'code' ? (/^(?:```|~~~)/.test(start) ? 'fence' : 'indented') : kind === 'other' ? (start.startsWith('<') ? 'html' : 'rule') : kind
}

/**
 * The blocks seen with no blank line between them in the reply, and the blank rows Claude Code draws there. A quote has one on
 * either side (agent-wiki shared/notes/claude-code/2026-12-31-a-name-that-wraps-and-a-live-reply-drawn-by-the-plugin-
 * 2.1.358.md, its last section), but none right below a list: there a row where a line goes on has no bar, and how wide such a
 * row is was not seen.
 */
const TIGHT: Readonly<Partial<Record<string, number>>> = {
  'paragraph heading': 0,
  'paragraph list': 0,
  'paragraph rule': 0,
  'paragraph quote': 1,
  'rule paragraph': 0,
  'rule list': 0,
  'fence paragraph': 0,
  'fence quote': 1,
  'list heading': 0,
  'list list': 0,
  'list rule': 0,
  'list fence': 0,
  'quote heading': 1,
  'quote list': 1,
  'quote fence': 1,
} satisfies Partial<Record<`${Shape} ${Shape}`, number>>
/** HTML that goes on past a blank line, or may: what stands on screen below it was not seen. */
const LONG_HTML = /<(?:[!?]|(?:pre|script|style|textarea)(?=[\s>]|$))/i
/** The last line of a text that may be indented code. */
const MAY_BE_INDENTED = /(?:^|[\r\n])(?: {4}| {0,3}\t)[^\r\n]*$/

/**
 * The blank rows between two blocks, undefined where they were not seen: one below a heading, none below indented code, else
 * one where a blank line, or more, stands `between` them, and `TIGHT` where none does. What cannot be told may end in any of
 * them.
 */
function gapBetween(above: ReplyBlock, below: ReplyBlock, between: string): number | undefined {
  const told = above.drawn()
  const isTold = told !== undefined
  const before = shapeOf(above)

  // Below a list that ends in a blank some draw a row more.
  if (between.trim() !== '' || (told?.kind === 'list' && /[ \t]$/.test(above.markdown))) {
    return undefined
  }

  // Below a list or a quote that ends in one some may draw a row more.
  if (told !== undefined && endsIn(told) === 'heading') {
    return told.kind === 'heading' ? 1 : undefined
  }

  if (isTold && before === 'indented') {
    return 0
  }

  const isApart = (between.match(/\r\n|\r|\n/g) ?? []).length > 1

  if (!isApart) {
    return isTold ? TIGHT[`${before} ${shapeOf(below)}`] : undefined
  }

  const mayGoOn = (!isTold || before === 'html') && LONG_HTML.test(above.markdown)

  return mayGoOn || (!isTold && MAY_BE_INDENTED.test(above.markdown)) ? undefined : 1
}

/** Whether a `Markdown` element in the `line`'s room draws `block` as a row of Claude Code's own does, in a list or a quote (`isIn`) or not. */
function isAlike(block: Told, line: Line, isIn: boolean): boolean {
  const inner = { ...line, room: line.room - CODE_SPARE }

  switch (block.kind) {
    case 'code':
      return isWhole(block.source, line.room)
    case 'table':
      // One in a list or a quote was not seen.
      return !isIn && isShort(block, line)
    case 'list':
      return block.items.every(({ blocks }) => blocks.every(own => isAlike(own, inner, true)))
    case 'quote':
      return block.blocks.every(own => isAlike(own, inner, true))
    default:
      return true
  }
}

/** What a text with code or a table in it holds: a fence, a cell's `|`, or the indent of code with none. */
const MAY_HOLD_ROWS = /`{3}|~{3}|\||\t| {4}/

/**
 * Whether Claude Code is to draw `block` as a row of its own: a long table, a line of code that is cut, or what may hold one.
 * A block that cannot be told may hold one whatever its kind, which is then no more than what it starts as.
 */
function needsRow(block: ReplyBlock, line: Line): boolean {
  const told = block.drawn()

  return told === undefined ? MAY_HOLD_ROWS.test(block.markdown) : !isAlike(told, line, false)
}

/** A line that ends in blanks, or holds them alone: in a list some draw a blank row for them, and what Claude Code does was not seen. */
const ENDS_IN_BLANK = /[ \t](?=[\r\n]|$)/
/** What a line of a quote opens with. */
const QUOTE_MARKS = /^[ \t]*(?:>[ \t]?)+/gm
/** Without those, blank lines of which none was seen in a quote: two together, and one at its start or its end. */
const BLANK_LINES = /^[ \t]*\n|\n[ \t]*\n[ \t]*\n|\n[ \t]*$/
const ITEM_ENDS_IN_BLANK = /^[ \t]*(?:[*+-]|\d+[.)])[ \t].*[ \t]$/m

/** Whether `block` holds blanks or blank lines its outline does not say, and what Claude Code draws for them was not seen. */
function holdsOddBlanks({ kind, markdown }: ReplyBlock): boolean {
  if (kind !== 'quote') {
    return kind === 'list' && ENDS_IN_BLANK.test(markdown)
  }

  const own = markdown.replace(/\r\n?/g, '\n').replace(QUOTE_MARKS, '')

  return BLANK_LINES.test(own) || ITEM_ENDS_IN_BLANK.test(own)
}

/** Where a reply is drawn: a window of `columns`, the `icons` before its names, and whether Claude Code's own bullet there is known. */
export type Place = { columns: number; hasBullet: boolean; icons: Line['icons'] }

/**
 * A reply, its `markdown` and its `blocks` (`readReply`), as the parts it is drawn in, in order and each block in one:
 * undefined where none is the plugin's. Without `hasBullet` the first block is Claude Code's.
 */
export function layoutOf({ markdown, blocks }: { markdown: string; blocks: readonly ReplyBlock[] }, { columns, hasBullet, icons }: Place): ReplyPart[] | undefined {
  const line: Line = { room: columns - INDENT, icons }
  const endOf = ({ at, markdown: own }: ReplyBlock) => at + own.length

  /** The blank rows above the block `i`, and below the last. The first's is that above the reply. */
  const gapAbove = (i: number): number | undefined => {
    const [above, below] = [blocks[i - 1], blocks[i]]

    // What no block holds, as the mark of a quote being written, is Claude Code's to draw.
    if (above === undefined || below === undefined) {
      return markdown.slice(above === undefined ? 0 : endOf(above), below?.at).trim() === '' ? 1 : undefined
    }

    return gapBetween(above, below, markdown.slice(endOf(above), below.at))
  }

  const own = blocks.map((block, i) => {
    if (!block.holdsName || (i === 0 && !hasBullet) || holdsOddBlanks(block)) {
      return undefined
    }

    const told = block.drawn()

    return told === undefined || gapAbove(i) === undefined || gapAbove(i + 1) === undefined ? undefined : linesOf(told, line)
  })

  if (own.every(lines => lines === undefined)) {
    return undefined
  }

  // The runs of blocks between the plugin's, from the last on: a row of Claude Code's own has a blank row before it whatever
  // stands there, so a block with none below it goes with the row.
  const parts: ReplyPart[] = []
  let to = markdown.length

  for (let i = blocks.length - 1, isRow = false; i >= 0; i--) {
    const [block, lines] = [blocks[i] as ReplyBlock, own[i]]
    const gap = gapAbove(i) ?? 0

    if (lines !== undefined) {
      parts.push({ by: 'plugin', gap, lines })
      to = block.at
      continue
    }

    isRow = (i + 1 < blocks.length && own[i + 1] === undefined && isRow) || needsRow(block, line)

    if (isRow && gap === 0 && i > 0) {
      own[i - 1] = undefined
    }

    if (i === 0 || own[i - 1] !== undefined) {
      parts.push({ by: 'claude', gap, markdown: markdown.slice(i === 0 ? 0 : block.at, to).trimEnd(), isRow: isRow || i === 0 })
    }
  }

  // A block given to a row may have been the only one.
  return parts.some(({ by }) => by === 'plugin') ? parts.reverse() : undefined
}
