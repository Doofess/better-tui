/**
 * What the preview of a new file the mod draws holds (Doofess/better-tui#120), before a colour or an element: its lines in
 * the rows Claude Code's own breaks them into, each row in runs of one kind of code. results.tsx draws them.
 *
 * It is Claude Code's preview cell for cell (2.1.358, observed at 24 to 170 columns: agent-wiki
 * shared/notes/claude-code/2026-12-31-unnamed-code-blocks-and-the-write-preview-2.1.358.md, section 2; tests/preview-cells.mjs
 * has the captures). Where one of its cells was not seen, as for an emoji joined of several, the preview is what this counts,
 * maybe a cell off in that line: a file left to Claude Code for it would have other colours than the rest with no reason a
 * user could see (the owner, 2026-12-31). What is left to it says why, here (`COLUMNS_MIN`, `fits`, `previewOf`) and in the
 * hook that draws it.
 */
import { cellsOf, charactersOf } from './bar'
import { type CodeLines, type CodeRun, splitWhole } from './code'
import { languageOf } from './highlighting'
import { keeping } from './kept'
import { NODES_MAX } from './patch'
import { shownPieces } from './shown'

/** A row of a preview: its line's number, on the first row of the line alone, and its text. */
export type PreviewRow = { readonly number: string; readonly runs: readonly CodeRun[] }

/** A preview: the cells its line numbers have, its rows, and what stands under them where not all lines do. */
export type Preview = { readonly digits: number; readonly rows: readonly PreviewRow[]; readonly more?: string }

/** The cells before a line's number, and all of a row's that are not its number's or its text's. */
export const NUMBER_AT = 6
const AROUND = 14

/** The rows of a folded preview. */
const ROWS = 10

/**
 * The narrowest window with a preview. A guard: in a narrower one Claude Code's breaks its rows elsewhere (at 20 columns,
 * unfolded, after nine cells and not five), and what is left there shows next to no code.
 */
const COLUMNS_MIN = 24

/** The characters of a line that are drawn, before a note of how many are not. */
const LINE_MAX = 2000

/** The characters of a KB, as the size of what a fold hides is counted. */
const KB = 1000

/** Lines a fold reads past those it shows, and their characters: a string that ends there is one, as it is unfolded. */
const AHEAD = { lines: 50, characters: 5000 }

/** The most characters Claude Code draws of a plugin's tree (2.1.358, observed). */
const CHARACTERS_MAX = 100_000

/** The nodes results.tsx draws for a row and for each run of it (`NODES_MAX`), and room for all that is not a row, the heading. */
const NODES = { row: 1, coloured: 2, plain: 1 }
const AROUND_ROWS = { nodes: 300, characters: 3000 }

const ASCII = /^[ -~]*$/

/**
 * Where each row of `shown`, a line as it is drawn, begins where a row holds `room` cells: a row is full before the next one
 * begins, in a word too. A character of several parts (an emoji joined of two, a flag) may be other cells to Claude Code
 * than it is here. Nothing is cut off for it: there are cells to spare to the right of the rows.
 */
function startsOf(shown: string, room: number): number[] {
  if (ASCII.test(shown)) {
    return Array.from({ length: Math.max(1, Math.ceil(shown.length / room)) }, (_, i) => i * room)
  }

  const starts = [0]
  let [at, cells] = [0, 0]

  for (const character of charactersOf(shown)) {
    const width = cellsOf(character)

    if (cells + width > room) {
      starts.push(at)
      cells = 0
    }

    at += character.length
    cells += width
  }

  return starts
}

/** A line of the file as it is read, the note after it where that is not all of it, and where its rows begin. */
type Laid = { line: string; note: string; starts: number[] }

/** A line cut as Claude Code cuts it unfolded. In a fold wide enough to show the cut, its own was never seen. */
function laidLine(whole: string, room: number): Laid {
  // Never between the two halves of a character, one of which alone is none.
  const line = whole.length > LINE_MAX ? whole.slice(0, LINE_MAX).replace(/[\uD800-\uDBFF]$/, '') : whole
  const note = line === whole ? '' : ` … [+${whole.length - line.length} chars]`

  return { line, note, starts: startsOf(`${shownPieces([{ text: line }])[0]?.text ?? ''}${note}`, room) }
}

/** The part of a line's runs from the character `from` to `to`. */
function runsIn(runs: readonly CodeRun[], from: number, to: number): CodeRun[] {
  let start = 0

  return runs.flatMap(({ text, kind }) => {
    const cut = text.slice(Math.max(0, from - start), Math.max(0, to - start))
    start += text.length

    return cut === '' ? [] : [{ text: cut, kind }]
  })
}

/**
 * The digits a fold's line numbers have room for: those of the lines, ten at most, that begin in the first characters of the
 * file, as many as ten rows and a little more hold.
 */
function foldDigits(lines: readonly string[], columns: number): number {
  const before = lines.slice(0, ROWS - 1).reduce((sum, line) => sum + line.length + 1, 0)

  return lines.length >= ROWS && before < ROWS * (columns - 11) ? 2 : 1
}

/**
 * The size of the `hidden` characters under a fold that ends inside a line, where a row holds `room` cells (` (~2 KB)`), and
 * nothing for one of less than a KB. The half row fits every capture (tests/preview-cells.mjs, `FOLDS`): none at 891 hidden
 * and 1 at 951, 2 at 1,451 and 18 at 18,473. Why it is so was not seen. A fold that ends with a line has none at all,
 * whatever it hides.
 */
function sizeOf(hidden: number, room: number): string {
  const size = (hidden + room / 2) / KB

  return size < 1 ? '' : ` (~${Math.round(size)} KB)`
}

/**
 * The preview of `content` in a window `columns` wide, whole or folded, its code read by `read`: that of the lines shown and
 * a few more, or of all. Undefined for an empty file, of which Claude Code says `(No content)`, in a window too narrow
 * (`COLUMNS_MIN`), and where `read` answers so.
 */
export function laidOut(content: string, columns: number, isExpanded: boolean, read: (lines: readonly string[]) => CodeLines | undefined): Preview | undefined {
  const lines = content.split('\n')

  if (lines.at(-1) === '') {
    lines.pop()
  }

  if (columns < COLUMNS_MIN || lines.length === 0) {
    return undefined
  }

  const digits = isExpanded ? String(lines.length).length : foldDigits(lines, columns)
  const room = columns - AROUND - digits
  const most = isExpanded ? Number.POSITIVE_INFINITY : ROWS
  const laid: Laid[] = []
  let [count, before] = [0, 0]

  for (const line of lines) {
    if (count >= most) {
      break
    }

    const next = laidLine(line, room)
    laid.push(next)
    count += next.starts.length
    // Where the last of the lines shown begins in the file, which is where a fold ends that ends inside one.
    before += count > most ? 0 : line.length + 1
  }

  const isCut = count > most
  const size = isCut ? sizeOf(content.length - before - ((laid.at(-1) as Laid).starts.at(most - count) as number), room) : ''
  let ahead = 0
  const beyond = lines.slice(laid.length, laid.length + AHEAD.lines).filter(({ length }) => {
    ahead += length

    return ahead <= AHEAD.characters
  })
  const code = read([...laid.map(({ line }) => line), ...beyond])

  if (code === undefined) {
    return undefined
  }

  const rows = laid.flatMap(({ note, starts }, i) => {
    const runs = [...shownPieces(code[i] as readonly CodeRun[]), ...(note === '' ? [] : [{ text: note, kind: 'plain' } as const])]

    return starts.map((start, row) => ({ number: row === 0 ? String(i + 1) : '', runs: runsIn(runs, start, starts[row + 1] ?? Number.POSITIVE_INFINITY) }))
  })
  const left = lines.length - laid.length + (isCut ? 1 : 0)

  return { digits, rows: rows.slice(0, most), ...(left === 0 ? {} : { more: `… +${left} ${left === 1 ? 'line' : 'lines'}${size}` }) }
}

/** Whether Claude Code draws the whole of it. A guard: it refuses a tree of more, or leaves the end of the text out. */
function fits({ digits, rows }: Preview): boolean {
  let { nodes, characters } = AROUND_ROWS

  for (const { runs } of rows) {
    // A blank row is drawn with a blank in it.
    nodes += runs.length === 0 ? NODES.row + NODES.plain : runs.reduce((sum, { kind }) => sum + (kind === 'plain' ? NODES.plain : NODES.coloured), NODES.row)
    characters += runs.reduce((sum, { text }) => sum + text.length, NUMBER_AT + digits + 2)
  }

  return nodes <= NODES_MAX && characters <= CHARACTERS_MAX
}

/**
 * A line's runs as they are drawn on a light background, the only one a preview is: a parameter has plain text's colour
 * there (colour.ts, `CODE`), so it is part of that.
 */
function onLight(runs: readonly CodeRun[]): readonly CodeRun[] {
  const drawn: CodeRun[] = []

  for (const { text, kind } of runs) {
    const last = drawn.at(-1)
    const isPlain = kind === 'plain' || kind === 'parameter'

    if (isPlain && last?.kind === 'plain') {
      drawn[drawn.length - 1] = { text: last.text + text, kind: 'plain' }
    } else {
      drawn.push({ text, kind: isPlain ? 'plain' : kind })
    }
  }

  return drawn
}

/** The characters of the files whose previews are kept, the last drawn. */
const KEPT_MAX = 1_000_000

const once = keeping<Preview | undefined>(KEPT_MAX)

/**
 * The preview of the new file at `path`, worked out once for as long as it is kept. Undefined where the plugin draws none,
 * so that Claude Code's stays: a file of a kind it does not read (`languageOf`), one with nothing to colour in the rows that
 * show, whose two previews look the same, one of more code than is read at once (`splitWhole`), or than Claude Code draws
 * (`fits`), and what `laidOut` leaves to it.
 */
export function previewOf(path: string, content: string, columns: number, isExpanded: boolean): Preview | undefined {
  if (languageOf(path) === undefined) {
    return undefined
  }

  return once(JSON.stringify([path, columns, isExpanded, content]), () => {
    const preview = laidOut(content, columns, isExpanded, lines => splitWhole(path, [lines])?.[0]?.map(onLight))
    const isColoured = preview?.rows.some(({ runs }) => runs.some(({ kind }) => kind !== 'plain'))

    return preview !== undefined && isColoured && fits(preview) ? preview : undefined
  })
}
