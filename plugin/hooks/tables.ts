/**
 * A table of a reply as Claude Code 2.1.358 was seen to lay one out (Doofess/better-tui#132; agent-wiki shared/notes/
 * claude-code/2026-12-31-replies-drawn-by-the-plugin-to-the-cell-2.1.358.md, section 2): how wide each column is, where a
 * cell breaks, and the rows with their borders. Only a short one: of a long one a `Markdown` element makes records, and how
 * Claude Code's own row lays one out is not known to the cell. Whether it cuts one at the window's edge is (`isCut`).
 */
import { cellsOf } from './bar'
import { inLooks, rowsOf, wrapped } from './breaks'
import type { Told } from './lines'
import { artifactMark } from './links'
import type { IconTable, Piece, Swap } from './pieces'
import { type Space, type Span, spansOf } from './spans'

type Table = Extract<Told, { kind: 'table' }>
/** The texts of a table's cells, row by row, its head first. */
type Texts = readonly (readonly string[])[]

/** The cells of a reply's room a table leaves free, the narrowest column, and the most rows a cell may take. */
const SPARE = 2
const COLUMN_MIN = 3
const ROWS_MAX = 4
/** The widest a column of a long table stays for its text alone, narrower only where the text is. */
const LONG_COLUMN = 50

const plain = (text: string): Span => ({ is: 'text', text, marks: {} })
const textOf = (spans: readonly Span[]): string => spans.map(({ text }) => text).join('')
const sumOf = (widths: readonly number[]): number => widths.reduce((sum, width) => sum + width, 0)

/** The cells of the borders of a table of `count` columns, and of the blanks beside its texts. */
const bordersOf = (count: number): number => 1 + 3 * count
/** The most cells a text takes in each column, as `cells` counts them. */
const mostIn = (texts: Texts, cells: (text: string) => number): number[] => (texts[0] ?? []).map((_, i) => texts.reduce((most, row) => Math.max(most, cells(row[i] ?? '')), COLUMN_MIN))
/** The cells of a text's longest word. One ends at a blank and not at U+00A0, which stands after an icon (observed). */
const wordCells = (text: string): number => text.split(' ').reduce((longest, word) => Math.max(longest, cellsOf(word)), 0)

/**
 * The cells of each column of a table in a reply's `room`, by the `texts` of its rows: as many as its widest text takes where
 * all fit, else as its longest word and a share of what is left, by how much more it could take. Undefined where the words do
 * not fit.
 */
function widthsOf(texts: Texts, room: number): number[] | undefined {
  const free = room - SPARE - bordersOf(texts[0]?.length ?? 0)
  const widest = mostIn(texts, cellsOf)

  if (sumOf(widest) <= free) {
    return widest
  }

  const longest = mostIn(texts, wordCells)
  const left = free - sumOf(longest)
  const over = sumOf(widest) - sumOf(longest)

  return left < 0 ? undefined : longest.map((width, i) => width + Math.floor((((widest[i] ?? 0) - width) / over) * left))
}

/** The widths of a table's columns and its rows, each cell broken into rows of its own. */
type Laid = { widths: number[]; rows: Span[][][][] }

/** The cells of a table laid out in a reply's `room`, the first row its head; undefined for a long one, and in doubt. */
function laidOut(rows: readonly (readonly Span[][])[], room: number): Laid | undefined {
  const widths = widthsOf(
    rows.map(row => row.map(textOf)),
    room,
  )

  if (widths === undefined) {
    return undefined
  }

  const laid = rows.map(row => row.map((cell, i) => rowsOf(cell, widths[i] ?? 0, true)))
  const isLow = laid.every(row => row.every(cell => cell !== undefined && cell.length <= ROWS_MAX))

  return isLow ? { widths, rows: laid.map(row => row.map(cell => cell ?? [])) } : undefined
}

/** A piece as Claude Code draws it, a name after an icon and no more. */
const asToday = (piece: Piece, icons: Space['icons']): string =>
  piece.is === 'text' ? piece.text : `${piece.icon === undefined ? '' : icons[piece.icon]}${piece.is === 'link' ? piece.label.map(({ text }) => text).join('') : piece.text}`

/**
 * Whether a table at the top of a reply is short with its names as Claude Code draws them: a `Markdown` element then draws it
 * as Claude Code's own row does. In doubt a table is long, as where a cell holds a link to an artifact: whether such an element
 * draws the mark before it in a table was not seen.
 */
export function isShort({ rows }: Table, { room, icons }: Space): boolean {
  return (
    rows.every(row => row.every(cell => cell.every(piece => piece.is !== 'link' || artifactMark(piece.href) === ''))) &&
    laidOut(
      rows.map(row => row.map(cell => [plain(cell.map(piece => asToday(piece, icons)).join(''))])),
      room,
    ) !== undefined
  )
}

/**
 * Whether Claude Code's own row cuts each line of a table of such `texts` in a reply's `room` with a `…` (2.1.358, observed:
 * agent-wiki shared/notes/claude-code/2027-01-01-when-a-reply-table-is-cut-2.1.358.md, sections 1 and 2). One that is not short
 * has no column narrower than its longest word, nor than its text where that is under `LONG_COLUMN` cells, and may then be
 * wider than the room. Where it is wrong it says cut of a table that is whole: a word of wide characters may be broken there.
 */
function isCut(texts: Texts, room: number): boolean {
  const widest = mostIn(texts, cellsOf)
  const least = mostIn(texts, wordCells).map((longest, i) => Math.max(longest, Math.min(widest[i] ?? 0, LONG_COLUMN)))

  if (bordersOf(least.length) + sumOf(least) <= room) {
    return false
  }

  const widths = widthsOf(texts, room)

  return widths === undefined || texts.some(row => row.some((text, i) => wrapped(text, widths[i] ?? 0).length > ROWS_MAX))
}

/**
 * What takes the icons out of each of `tables` that Claude Code would cut in a reply's `room` with them (Doofess/better-tui#140):
 * whole without them, or losing no more than one with no icon in it. In doubt they go too: where a link may be to an artifact,
 * which Claude Code draws a mark before.
 */
export function cutIcons(tables: readonly IconTable[], { room, icons }: Space): Swap[] {
  const markOf = (piece: Piece) => (piece.is === 'link' ? artifactMark(piece.href) : '')
  const textsOf = ({ rows }: IconTable) => rows.map(row => row.map(cell => cell.map(piece => `${markOf(piece)}${asToday(piece, icons)}`).join('')))
  const isInDoubt = ({ rows }: IconTable) => rows.some(row => row.some(cell => cell.some(piece => markOf(piece) === undefined)))

  return tables.flatMap(table => (isInDoubt(table) || isCut(textsOf(table), room) ? table.iconsOut : []))
}

/** A line across the table. */
const across = (widths: readonly number[], from: string, between: string, to: string): Span[] => [plain(`${from}${widths.map(width => '─'.repeat(width + 2)).join(between)}${to}`)]

/**
 * The rows that draw a table in a reply's `room`, undefined for one that is long with its names as the plugin draws them,
 * each with all that stands beside it. Its head's cells stand in the middle, a cell of fewer rows than those beside it in the
 * middle of them, and a line between any two rows.
 */
export function tableRows({ aligned, rows }: Table, { room, icons }: Space): Span[][] | undefined {
  const laid = laidOut(
    rows.map(row => row.map(cell => spansOf(cell, { room: Number.POSITIVE_INFINITY, icons }))),
    room,
  )

  if (laid === undefined) {
    return undefined
  }

  const { widths } = laid
  const drawn = laid.rows.flatMap((row, n) => {
    const height = Math.max(...row.map(({ length }) => length))
    const lines = Array.from({ length: height }, (_, y) =>
      inLooks([
        plain('│'),
        ...row.flatMap((cell, i) => {
          const own = cell[y - Math.floor((height - cell.length) / 2)] ?? []
          const left = (widths[i] ?? 0) - cellsOf(textOf(own))
          const align = n === 0 ? 'center' : aligned[i]
          const before = align === 'center' ? Math.floor(left / 2) : align === 'right' ? left : 0

          return [plain(` ${' '.repeat(before)}`), ...own, plain(`${' '.repeat(left - before)} │`)]
        }),
      ]),
    )

    return n === 0 ? lines : [across(widths, '├', '┼', '┤'), ...lines]
  })

  return [across(widths, '┌', '┬', '┐'), ...drawn, across(widths, '└', '┴', '┘')]
}
