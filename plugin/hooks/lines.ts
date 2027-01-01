/**
 * A block of a reply as the lines the plugin draws it in (Doofess/better-tui#131, #132, #133), before a colour or an element:
 * cell for cell what Claude Code 2.1.358 was seen to draw but for the names (agent-wiki shared/notes/claude-code/
 * 2026-12-31-replies-drawn-by-the-plugin-to-the-cell-2.1.358.md, sections 1 to 3,
 * 2026-12-31-a-name-that-wraps-and-a-live-reply-drawn-by-the-plugin-2.1.358.md, its last section, and
 * 2026-12-30-marked-version-and-images-in-replies-2.1.358.md, whose cases are in tests/reply-cells.json). A block with a cell
 * that was not seen has none, and is Claude Code's to draw.
 */
import { cellsOf } from './bar'
import { ARTIFACT_MARK, artifactMark, fitsLink, type Marks } from './links'
import type { Item, Outline } from './markdown'
import type { Piece } from './pieces'
import { quoteRows } from './quotes'
import { shownLine } from './shown'
import type { Line, Span } from './spans'
import { tableRows } from './tables'

export type Told = Outline<Piece[]>

/** A text of a block behind its `lead`, the indent and the mark of its item, under whose end its later rows stand, with the marks of a heading. */
export type TextLine = { lead: string; text: Piece[]; marks: Marks }
/**
 * What one line of a block holds that Claude Code breaks into rows, `gap` blank rows below the one before it: a text; or
 * `code`, which Claude Code draws from its source at the reply's own edge, however far in its item stands.
 */
type Flowing = { gap: number } & (TextLine | { code: string })
/** One line of a block: such a one, or the spans of one `row` of a quote or a table, which the plugin breaks itself. */
export type OwnLine = Flowing | { row: Span[] }

/** Letters read from the right: how Claude Code orders a reply's row of them beside a mod's Text is not known. */
const FROM_RIGHT = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFE\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u

/** The cells a wide character takes, the least room a text has. */
const ROOM_MIN = 2
/** How much narrower than the room a line of code is to be: Claude Code's row cuts one wider than it, where was not worked out. */
export const CODE_SPARE = 4
/** The most cells an icon takes with the blanks after it (icons.ts). */
const ICON_MAX = 3

const textOf = (piece: Piece): string => (piece.is === 'link' ? piece.label.map(({ text }) => text).join('') : piece.text)

/** The most cells that may stand before a piece's own text: a name's icon, and before a link to what may be an artifact its mark. */
const cellsBefore = (piece: Piece): number =>
  (piece.is !== 'text' && piece.icon !== undefined ? ICON_MAX : 0) + (piece.is === 'link' ? (artifactMark(piece.href) ?? ARTIFACT_MARK).length : 0)

/** A text of the size Claude Code draws `pieces` in, with the most that may stand before each name. */
const drawnText = (pieces: readonly Piece[]): string => pieces.map(piece => `${'_'.repeat(cellsBefore(piece))}${textOf(piece)}`).join('')

/** Whether each line of a code's `source` is whole in `room` cells. */
export const isWhole = (source: string, room: number): boolean => source.split(/\r\n|\r|\n/).every(line => cellsOf(line.replaceAll('\t', ' '.repeat(8))) <= room - CODE_SPARE)

/** Whether a Text draws `piece` as Claude Code draws the reply: no letter from the right, none that no one sees, a link a `Link` takes, with what stands before it known. */
function isKnown(piece: Piece): boolean {
  const text = textOf(piece)

  return (piece.is !== 'link' || (fitsLink(piece.href) && artifactMark(piece.href) !== undefined)) && !FROM_RIGHT.test(text) && text.split('\n').every(line => shownLine(line) === line)
}

/** The texts of a block, in the order they stand. */
const textsOf = (block: Told): Piece[][] => {
  switch (block.kind) {
    case 'paragraph':
    case 'heading':
      return [block.text]
    case 'list':
      return block.items.flatMap(({ blocks }) => blocks.flatMap(textsOf))
    case 'quote':
      return block.blocks.flatMap(textsOf)
    case 'table':
      return block.rows.flat()
    default:
      return []
  }
}

/** Whether the texts of a quote or a table are so: what stands before a link to an artifact was not seen in one. */
const isKnownThere = (block: Told): boolean => textsOf(block).every(text => text.every(piece => isKnown(piece) && (piece.is !== 'link' || artifactMark(piece.href) === '')))

/** Whether `line` is drawn as Claude Code draws it in `room` cells. */
function isDrawable(line: Flowing, room: number): boolean {
  if ('code' in line) {
    return isWhole(line.code, room)
  }

  const { lead, text, marks } = line
  const own = room - lead.length
  // Where a heading in an item goes on, on a second row, was not seen.
  const isOneRow = lead === '' || !marks.bold || cellsOf(drawnText(text)) <= own

  return own >= ROOM_MIN && isOneRow && text.every(isKnown)
}

/**
 * A number that reads as an item's mark, and the blank before it: in an item Claude Code makes that U+00A0, so that no row
 * starts with such a number (2.1.358, read: the binary's offset 117544544, and what takes its place beside `list_item` at
 * 109576002; observed: the note of 2026-12-31-a-name-that-wraps-and-a-live-reply-drawn-by-the-plugin-2.1.358.md).
 */
const MARK_LIKE = / (\d{1,9}[.)])(?!\w)/g

/** An item's text as Claude Code draws it. Code is as it was written (observed), and a link's label is a name's. */
const inItem = (pieces: readonly Piece[]): Piece[] => pieces.map(piece => (piece.is === 'text' && !piece.code ? { ...piece, text: piece.text.replace(MARK_LIKE, '\u00A0$1') } : piece))

/** A paragraph or a heading behind `lead`, which only one in an item has, a heading with the marks Claude Code gives its level. */
const textLine = (lead: string, block: Extract<Told, { kind: 'paragraph' | 'heading' }>): Flowing => ({
  gap: 0,
  lead,
  text: lead === '' ? block.text : inItem(block.text),
  marks: block.kind === 'paragraph' ? {} : block.level === 1 ? { bold: true, italic: true, underline: true } : { bold: true },
})

/** `lines` with `gap` blank rows above them. */
const below = (gap: number, [first, ...rest]: Flowing[]): Flowing[] => (first === undefined ? [] : [{ ...first, gap }, ...rest])

const ROMAN = [
  [1000, 'm'],
  [900, 'cm'],
  [500, 'd'],
  [400, 'cd'],
  [100, 'c'],
  [90, 'xc'],
  [50, 'l'],
  [40, 'xl'],
  [10, 'x'],
  [9, 'ix'],
  [5, 'v'],
  [4, 'iv'],
  [1, 'i'],
] as const

function roman(n: number): string {
  let [rest, said] = [n, '']

  for (const [value, letters] of ROMAN) {
    said += letters.repeat(Math.floor(rest / value))
    rest %= value
  }

  return said
}

/** The last letter of a list numbered in them: what follows it was not seen, nor a list deeper than the second of numbers. */
const LETTERS = 26
const NUMBERED_MAX = 3

/** An item's number in a list so deep in others, of any kind: a number, a letter, a Roman number, then a number again. */
function numberAt(depth: number, n: number): string | undefined {
  if (n < 1 || depth > NUMBERED_MAX || (depth === 1 && n > LETTERS)) {
    return undefined
  }

  return `${depth === 1 ? String.fromCharCode('a'.charCodeAt(0) + n - 1) : depth === 2 ? roman(n) : n}.`
}

/** The blocks seen one below the other in an item, ` . ` tight and ` _ ` with a blank line between them. */
const IN_ITEM: ReadonlySet<string> = new Set([
  'paragraph . list',
  'paragraph . code',
  'paragraph _ paragraph',
  'paragraph _ list',
  'paragraph _ code',
  'list _ paragraph',
  'code . paragraph',
  'heading . paragraph',
] satisfies `${Told['kind']} ${'.' | '_'} ${Told['kind']}`[])

/** What a block ends in: a list in what its last item does, which may be nothing. */
export function endsIn(block: Told): Told['kind'] | 'nothing' {
  if (block.kind !== 'list') {
    return block.kind
  }

  const last = block.items.at(-1)?.blocks.at(-1)
  return last === undefined ? 'nothing' : endsIn(last)
}

/** The blank rows between two blocks of an item, undefined where they were not seen, as below an empty item: one below a heading, else one where a blank line stands. */
const gapInItem = (above: Told, block: Told): number | undefined =>
  !IN_ITEM.has(`${above.kind} ${block.isApart ? '_' : '.'} ${block.kind}`) || endsIn(above) === 'nothing' ? undefined : above.kind === 'heading' || block.isApart ? 1 : 0

/** The blank rows below an item, `blanks` blank lines before the next, undefined where they were not seen: one below a heading, none below a blank line, one below more. */
function gapBelow({ blocks }: Item<Piece[]>, blanks: number): number | undefined {
  const last = blocks.at(-1)?.kind

  if (blanks === 0) {
    return last === 'heading' ? 1 : 0
  }

  if (last === undefined || last === 'heading') {
    return undefined
  }

  return blanks === 1 ? 0 : last === 'paragraph' ? 1 : undefined
}

/** The lines of an item that starts with `lead`, in a list `depth` deep in others. */
function itemLines(blocks: readonly Told[], lead: string, depth: number): Flowing[] | undefined {
  const [first] = blocks
  const isText = first?.kind === 'paragraph' || first?.kind === 'heading'

  if (first !== undefined && !isText && first.kind !== 'code') {
    return undefined
  }

  // The mark stands alone in an empty item and above code.
  const lines: Flowing[] = isText ? [] : [{ gap: 0, lead, text: [], marks: {} }]
  const indent = ' '.repeat(lead.length)
  let above: Told | undefined

  for (const block of blocks) {
    const gap = above === undefined ? 0 : gapInItem(above, block)
    const own = linesIn(block, above === undefined ? lead : indent, depth)

    if (gap === undefined || own === undefined) {
      return undefined
    }

    lines.push(...below(gap, own))
    above = block
  }

  return lines
}

/** The lines of a block in an item whose text starts where `lead` ends. */
function linesIn(block: Told, lead: string, depth: number): Flowing[] | undefined {
  switch (block.kind) {
    case 'paragraph':
      return [textLine(lead, block)]
    case 'list':
      // The blank rows below a heading are not those below any other block, and below a list that ends in one were not seen.
      return endsIn(block) === 'heading' ? undefined : listLines(block, lead, depth + 1)
    // In a list in another neither was seen.
    case 'heading':
      return depth === 0 ? [textLine(lead, block)] : undefined
    case 'code':
      return depth === 0 ? [{ gap: 0, code: block.source.trimEnd() }] : undefined
    default:
      return undefined
  }
}

/** The lines of a list whose marks stand after `edge`, `depth` deep in others. */
function listLines({ first, items }: Extract<Told, { kind: 'list' }>, edge: string, depth: number): Flowing[] | undefined {
  const lines: Flowing[] = []
  let above: Item<Piece[]> | undefined

  for (const [i, item] of items.entries()) {
    const mark = first === undefined ? '-' : numberAt(depth, first + i)
    const gap = above === undefined ? 0 : gapBelow(above, item.blanks)
    const own = mark === undefined ? undefined : itemLines(item.blocks, `${edge}${mark} `, depth)

    if (gap === undefined || own === undefined) {
      return undefined
    }

    lines.push(...below(gap, own))
    above = item
  }

  return lines
}

/** The lines that draw `block` in the `room` of a reply's text, undefined where Claude Code is to draw it. */
export function linesOf(block: Told, line: Line): OwnLine[] | undefined {
  switch (block.kind) {
    case 'paragraph':
    case 'heading':
    case 'list': {
      const lines = block.kind === 'list' ? listLines(block, '', 0) : [textLine('', block)]
      return lines?.every(own => isDrawable(own, line.room)) ? lines : undefined
    }
    case 'quote':
    case 'table': {
      const rows = !isKnownThere(block) ? undefined : block.kind === 'quote' ? quoteRows(block, line) : tableRows(block, line)
      return rows?.map(row => ({ row }))
    }
    default:
      return undefined
  }
}

