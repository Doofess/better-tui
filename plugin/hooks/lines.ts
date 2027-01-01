/**
 * A block of a reply as the lines the plugin draws it in (Doofess/better-tui#131, Doofess/better-tui#133), before a colour
 * or an element: cell for cell what Claude Code 2.1.358 was seen to draw but for the names (agent-wiki shared/notes/
 * claude-code/2026-12-31-replies-drawn-by-the-plugin-to-the-cell-2.1.358.md, section 1, and
 * 2026-12-30-marked-version-and-images-in-replies-2.1.358.md, whose cases are in tests/reply-cells.json). A block with a cell
 * that was not seen has none, and is Claude Code's to draw.
 */
import { cellsOf } from './bar'
import { fitsLink, type Marks } from './links'
import type { Item, Outline } from './markdown'
import type { Piece } from './pieces'
import { shownLine } from './shown'

export type Told = Outline<Piece[]>

/** A text of a block behind its `lead`, the indent and the mark of its item, under whose end its later rows stand, with the marks of a heading. */
export type TextLine = { lead: string; text: Piece[]; marks: Marks }
/** What one line of a block holds, `gap` blank rows below the one before it: a text; or `code`, which Claude Code draws from its source at the reply's own edge, however far in its item stands. */
export type OwnLine = { gap: number } & (TextLine | { code: string })

/** Letters read from the right: how Claude Code orders a reply's row of them beside a mod's Text is not known. */
const FROM_RIGHT = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFE\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u

/** The cells a wide character takes, the least room a text has. */
const ROOM_MIN = 2
/** How much narrower than the room a line of code is to be: Claude Code's row cuts one wider than it, where was not worked out. */
export const CODE_SPARE = 4
/** The most cells an icon takes with the blanks after it (icons.ts). */
const ICON_MAX = 3

const textOf = (piece: Piece): string => (piece.is === 'link' ? piece.label.map(({ text }) => text).join('') : piece.text)

/** A text of the size Claude Code draws `pieces` in, each name after the widest icon. */
export const drawnText = (pieces: readonly Piece[]): string => pieces.map(piece => `${piece.is !== 'text' && piece.icon !== undefined ? '_'.repeat(ICON_MAX) : ''}${textOf(piece)}`).join('')

/** Whether each line of a code's `source` is whole in `room` cells. */
export const isWhole = (source: string, room: number): boolean => source.split(/\r\n|\r|\n/).every(line => cellsOf(line.replaceAll('\t', ' '.repeat(8))) <= room - CODE_SPARE)

/** Whether a Text draws `piece` as Claude Code draws the reply: no letter from the right, none that no one sees, a link a `Link` takes. */
function isKnown(piece: Piece): boolean {
  const text = textOf(piece)

  return (piece.is !== 'link' || fitsLink(piece.href)) && !FROM_RIGHT.test(text) && text.split('\n').every(line => shownLine(line) === line)
}

/** Whether `line` is drawn as Claude Code draws it in `room` cells. */
function isDrawable(line: OwnLine, room: number): boolean {
  if ('code' in line) {
    return isWhole(line.code, room)
  }

  const { lead, text, marks } = line
  const own = room - lead.length
  // Where a heading in an item goes on, on a second row, was not seen.
  const isOneRow = lead === '' || !marks.bold || cellsOf(drawnText(text)) <= own

  return own >= ROOM_MIN && isOneRow && text.every(isKnown)
}

/** A paragraph or a heading behind `lead`, a heading with the marks Claude Code gives its level. */
const textLine = (lead: string, block: Extract<Told, { kind: 'paragraph' | 'heading' }>): OwnLine => ({
  gap: 0,
  lead,
  text: block.text,
  marks: block.kind === 'paragraph' ? {} : block.level === 1 ? { bold: true, italic: true, underline: true } : { bold: true },
})

/** `lines` with `gap` blank rows above them. */
const below = (gap: number, [first, ...rest]: OwnLine[]): OwnLine[] => (first === undefined ? [] : [{ ...first, gap }, ...rest])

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
  'code . paragraph',
  'heading . paragraph',
] satisfies `${Told['kind']} ${'.' | '_'} ${Told['kind']}`[])

/** The blank rows between two blocks of an item, undefined where they were not seen: one below a heading, else one where a blank line stands. */
const gapInItem = (above: Told, block: Told): number | undefined => (!IN_ITEM.has(`${above.kind} ${block.isApart ? '_' : '.'} ${block.kind}`) ? undefined : above.kind === 'heading' || block.isApart ? 1 : 0)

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

/** Whether a block ends in a heading: the blank rows below it are then not those below any other, and below a list were not seen. */
export function endsInHeading(block: Told): boolean {
  const last = block.kind === 'list' ? block.items.at(-1)?.blocks.at(-1) : undefined

  return block.kind === 'heading' || (last !== undefined && endsInHeading(last))
}

/** The lines of an item that starts with `lead`, in a list `depth` deep in others. */
function itemLines(blocks: readonly Told[], lead: string, depth: number): OwnLine[] | undefined {
  const [first] = blocks
  const isText = first?.kind === 'paragraph' || first?.kind === 'heading'

  if (first !== undefined && !isText && first.kind !== 'code') {
    return undefined
  }

  // The mark stands alone in an empty item and above code.
  const lines: OwnLine[] = isText ? [] : [{ gap: 0, lead, text: [], marks: {} }]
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
function linesIn(block: Told, lead: string, depth: number): OwnLine[] | undefined {
  switch (block.kind) {
    case 'paragraph':
      return [textLine(lead, block)]
    case 'list':
      return endsInHeading(block) ? undefined : listLines(block, lead, depth + 1)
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
function listLines({ first, items }: Extract<Told, { kind: 'list' }>, edge: string, depth: number): OwnLine[] | undefined {
  const lines: OwnLine[] = []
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

/** The lines that draw `block` in `room` cells, undefined where Claude Code is to draw it. */
export function linesOf(block: Told, room: number): OwnLine[] | undefined {
  const lines = block.kind === 'list' ? listLines(block, '', 0) : block.kind === 'paragraph' || block.kind === 'heading' ? [textLine('', block)] : undefined

  return lines?.every(line => isDrawable(line, room)) ? lines : undefined
}
