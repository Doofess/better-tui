/**
 * Which blocks of a reply the plugin draws, so that their links and files have a tool row's look, and which stay Claude
 * Code's (Doofess/better-tui#131), with the blank rows between them, before a colour or an element (reply.tsx). A block that
 * holds no name is Claude Code's, and so is each whose cells are not known, by what was seen of 2.1.358 (agent-wiki shared/
 * notes/claude-code/2026-12-31-replies-drawn-by-the-plugin-to-the-cell-2.1.358.md, its construction B').
 */
import { cellsOf } from './bar'
import { CODE_SPARE, drawnText, endsIn, isWhole, linesOf, type OwnLine, type Told } from './lines'
import type { ReplyBlock } from './pieces'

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

/** The blocks seen with no blank line between them in the reply, and none on screen. */
const TIGHT: ReadonlySet<string> = new Set([
  'paragraph heading',
  'paragraph list',
  'paragraph rule',
  'rule paragraph',
  'rule list',
  'fence paragraph',
  'list heading',
  'list list',
  'list rule',
  'list fence',
] satisfies `${Shape} ${Shape}`[])
/** HTML that goes on past a blank line, or may: what stands on screen below it was not seen. */
const LONG_HTML = /<(?:[!?]|(?:pre|script|style|textarea)(?=[\s>]|$))/i
/** The last line of a text that may be indented code. */
const MAY_BE_INDENTED = /(?:^|[\r\n])(?: {4}| {0,3}\t)[^\r\n]*$/

/**
 * The blank rows between two blocks, undefined where they were not seen: one below a heading, none below indented code,
 * else one where a blank line, or more, stands `between` them. What cannot be told may end in any of them.
 */
function gapBetween(above: ReplyBlock, below: ReplyBlock, between: string): number | undefined {
  const told = above.drawn()
  const isTold = told !== undefined
  const before = shapeOf(above)

  // Below a list that ends in a heading or a blank some draw a row more.
  if (between.trim() !== '' || (told?.kind === 'list' && (endsIn(told) === 'heading' || /[ \t]$/.test(above.markdown)))) {
    return undefined
  }

  if (isTold && before === 'heading') {
    return 1
  }

  if (isTold && before === 'indented') {
    return 0
  }

  const isApart = (between.match(/\r\n|\r|\n/g) ?? []).length > 1

  if (!isApart) {
    return isTold && TIGHT.has(`${before} ${shapeOf(below)}`) ? 0 : undefined
  }

  const mayGoOn = (!isTold || before === 'html') && LONG_HTML.test(above.markdown)

  return mayGoOn || (!isTold && MAY_BE_INDENTED.test(above.markdown)) ? undefined : 1
}

/** The narrowest column of a table, and the most lines of a cell a `Markdown` element draws as a table. */
const COLUMN_MIN = 3
const LINES_MAX = 4

/** The rows a cell's text takes in `width` cells, at the most: a blank may stand at a row's end or its start. */
function rowsIn(text: string, width: number): number {
  let [rows, used] = [1, 0]

  for (const word of text.split(' ')) {
    const cells = cellsOf(word) + 1

    if (used > 0 && used + cells > width + 1) {
      rows++
      used = 0
    }

    used += cells
  }

  return rows
}

/**
 * Whether a table at the top of a reply is short: one a `Markdown` element draws as Claude Code's own row does. Of any other
 * it makes records, or cuts a word elsewhere. Each column is as wide as its widest cell where all fit, else as its longest
 * word and a share of what is left. In doubt a table is long.
 */
function isShort({ aligned, rows }: Extract<Told, { kind: 'table' }>, columns: number): boolean {
  const cells = rows.map(row => row.map(drawnText))
  const most = (width: (text: string) => number) => aligned.map((_, i) => cells.reduce((sum, row) => Math.max(sum, width(row[i] ?? '')), COLUMN_MIN))
  const sum = (widths: number[]) => widths.reduce((all, width) => all + width, 0)
  const room = columns - (1 + 3 * aligned.length) - 4
  const widest = most(cellsOf)

  if (sum(widest) <= room) {
    return true
  }

  const longest = most(text => Math.max(0, ...text.split(' ').map(cellsOf)))
  const spare = room - sum(longest)
  const over = sum(widest) - sum(longest)
  const widths = longest.map((width, i) => width + Math.floor((((widest[i] ?? 0) - width) / over) * spare))

  return spare >= 0 && cells.every(row => row.every((cell, i) => rowsIn(cell, widths[i] ?? 0) <= LINES_MAX))
}

/** Whether a `Markdown` element of `room` cells draws `block` as a row of Claude Code's own does, in a list or a quote (`isIn`) or not. */
function isAlike(block: Told, room: number, isIn: boolean): boolean {
  switch (block.kind) {
    case 'code':
      return isWhole(block.source, room)
    case 'table':
      // One in a list or a quote was not seen.
      return !isIn && isShort(block, room + INDENT)
    case 'list':
      return block.items.every(({ blocks }) => blocks.every(own => isAlike(own, room - CODE_SPARE, true)))
    case 'quote':
      return block.blocks.every(own => isAlike(own, room - CODE_SPARE, true))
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
function needsRow(block: ReplyBlock, columns: number): boolean {
  const told = block.drawn()

  return told === undefined ? MAY_HOLD_ROWS.test(block.markdown) : !isAlike(told, columns - INDENT, false)
}

/** A line that ends in blanks, or holds them alone: in a list some draw a blank row for them, and what Claude Code does was not seen. */
const ENDS_IN_BLANK = /[ \t](?=[\r\n]|$)/

/**
 * A reply, its `markdown` and its `blocks` (`readReply`), as the parts it is drawn in, in order and each block in one, in a
 * window of `columns`: undefined where none is the plugin's. Without `hasBullet`, where Claude Code's own bullet is not
 * known, the first block is Claude Code's.
 */
export function layoutOf({ markdown, blocks }: { markdown: string; blocks: readonly ReplyBlock[] }, { columns, hasBullet }: { columns: number; hasBullet: boolean }): ReplyPart[] | undefined {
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
    if (!block.holdsName || (i === 0 && !hasBullet) || (block.kind === 'list' && ENDS_IN_BLANK.test(block.markdown))) {
      return undefined
    }

    const told = block.drawn()

    return told === undefined || gapAbove(i) === undefined || gapAbove(i + 1) === undefined ? undefined : linesOf(told, columns - INDENT)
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

    isRow = (i + 1 < blocks.length && own[i + 1] === undefined && isRow) || needsRow(block, columns)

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
