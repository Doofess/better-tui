/**
 * What the preview of a new file the mod draws holds (Doofess/better-tui#120), before a colour or an element: its lines in
 * the rows Claude Code's own breaks them into, each row in runs of one kind of code. results.tsx draws them.
 *
 * It is Claude Code's preview cell for cell (2.1.358, observed at 30, 60, 130 and 170 columns: agent-wiki
 * shared/notes/claude-code/2026-12-31-unnamed-code-blocks-and-the-write-preview-2.1.358.md, section 2; tests/preview-cells.mjs
 * has the captures). Where what it would draw was not seen, there is no preview, and the file is left to it.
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

/** The narrowest window the preview was seen in. */
const COLUMNS_MIN = 30

/** The characters of a line that are drawn, before a note of how many are not. */
const LINE_MAX = 2000

/**
 * The hidden characters past which a fold that ends inside a line may add their size (`(~2 KB)`): it had none at 891, and
 * one at 951. A fold that ends with a line has none, whatever is hidden.
 */
const SIZED_PAST = 891

/** Lines a fold reads past those it shows, and their characters: a string that ends there is one, as it is unfolded. */
const AHEAD = { lines: 50, characters: 5000 }

/** The most characters Claude Code draws of a plugin's tree (2.1.358, observed). */
const CHARACTERS_MAX = 100_000

/** The nodes results.tsx draws for a row and for each run of it (`NODES_MAX`), and room for all that is not a row, the heading. */
const NODES = { row: 1, coloured: 2, plain: 1 }
const AROUND_ROWS = { nodes: 300, characters: 3000 }

const ASCII = /^[ -~]*$/
const RIGHT_TO_LEFT = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u
const FIRST_LETTER = /[\p{L}\u0590-\u08FF]/u

/** What a text may be counted as at most: whether Claude Code counts characters, cells or bytes was not seen. */
const mostOf = (text: string) => text.replace(/[^\0-\x7F]/g, '...').replace(/\t/g, ' '.repeat(8)).length

/** Whether a text reads from the right, as its first letter does; undefined where it has none. */
const isFromRight = (text: string) => {
  const letter = FIRST_LETTER.exec(text)?.[0]

  return letter === undefined ? undefined : RIGHT_TO_LEFT.test(letter)
}

/**
 * Where each row of `shown`, a line as it is drawn, begins where a row holds `room` cells: a row is full before the next one
 * begins, in a word too. Undefined where that is a guess: in a line of several rows, for a character of several parts (an
 * emoji joined of two, a flag, a mark on a letter), and for a row that reads from the other side than its line does.
 */
function startsOf(shown: string, room: number): number[] | undefined {
  if (ASCII.test(shown)) {
    return Array.from({ length: Math.max(1, Math.ceil(shown.length / room)) }, (_, i) => i * room)
  }

  const starts = [0]
  let [at, cells, most, isSure] = [0, 0, 0, true]

  for (const character of charactersOf(shown)) {
    const [width, parts] = [cellsOf(character), [...character].length]

    if (cells + width > room) {
      starts.push(at)
      cells = 0
    }

    isSure &&= parts === 1 && width > 0
    at += character.length
    cells += width
    most += parts === 1 ? Math.max(1, width) : 2 * parts
  }

  if (!isSure && most > room) {
    return undefined
  }

  const isOneWay = !RIGHT_TO_LEFT.test(shown) || starts.every((start, i) => isFromRight(shown.slice(start, starts[i + 1])) === isFromRight(shown))

  return starts.length === 1 || isOneWay ? starts : undefined
}

/** A line of the file as it is read, the note after it where that is not all of it, and where its rows begin. */
type Laid = { line: string; note: string; starts: number[] }

function laidLine(line: string, room: number, isExpanded: boolean): Laid | undefined {
  const shown = shownPieces([{ text: line }])[0]?.text ?? ''

  if (Math.max(line.length, shown.length) > LINE_MAX) {
    // How the 2,000 are counted was seen in ASCII alone, and a fold of a window wide enough to show the cut never was.
    if (!isExpanded || !ASCII.test(line)) {
      return undefined
    }

    const [kept, note] = [line.slice(0, LINE_MAX), ` … [+${line.length - LINE_MAX} chars]`]

    return { line: kept, note, starts: startsOf(kept + note, room) as number[] }
  }

  // A tab leads on from the cells before it, which for such a character are a guess.
  const isGuess = /[^\t]\t/.test(line) && !ASCII.test(shown) && charactersOf(line).some(character => [...character].length > 1)
  const starts = isGuess ? undefined : startsOf(shown, room)

  return starts && { line, note: '', starts }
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
 * file, as many as ten rows and a little more hold. Undefined where the tenth begins about there.
 */
function foldDigits(lines: readonly string[], columns: number): number | undefined {
  if (lines.length < ROWS) {
    return 1
  }

  const [before, end] = [`${lines.slice(0, ROWS - 1).join('\n')}\n`, ROWS * (columns - 11)]

  return mostOf(before) < end ? 2 : [...before].length > end ? 1 : undefined
}

/**
 * The preview of `content` in a window `columns` wide, whole or folded, its code read by `read`: that of the lines shown and
 * a few more, or of all. Undefined where Claude Code's own was not seen, or where `read` answers so.
 */
export function laidOut(content: string, columns: number, isExpanded: boolean, read: (lines: readonly string[]) => CodeLines | undefined): Preview | undefined {
  const lines = content.split('\n')

  if (lines.at(-1) === '') {
    lines.pop()
  }

  const digits = isExpanded ? String(lines.length).length : foldDigits(lines, columns)

  if (columns < COLUMNS_MIN || lines.length === 0 || digits === undefined) {
    return undefined
  }

  const most = isExpanded ? Number.POSITIVE_INFINITY : ROWS
  const laid: Laid[] = []
  let count = 0

  for (const line of lines) {
    const next = count < most ? laidLine(line, columns - AROUND - digits, isExpanded) : null

    if (next === undefined) {
      return undefined
    }

    if (next === null) {
      break
    }

    laid.push(next)
    count += next.starts.length
  }

  const cut = laid.at(-1) as Laid
  const isCut = count > most
  const before = laid.slice(0, -1).reduce((sum, { line }) => sum + line.length + 1, 0)

  if (isCut && mostOf(content) - before - (cut.starts[most - count + cut.starts.length] as number) > SIZED_PAST) {
    return undefined
  }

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

  return { digits, rows: rows.slice(0, most), ...(left === 0 ? {} : { more: `… +${left} ${left === 1 ? 'line' : 'lines'}` }) }
}

/** Whether Claude Code draws the whole of it. */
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
 * so that Claude Code's stays: a file of a kind it does not read (`languageOf`), one with nothing to colour in the first
 * rows, one of more code than is read at once, or than Claude Code draws, and whatever `laidOut` leaves to it.
 */
export function previewOf(path: string, content: string, columns: number, isExpanded: boolean): Preview | undefined {
  if (languageOf(path) === undefined) {
    return undefined
  }

  return once(JSON.stringify([path, columns, isExpanded, content]), () => {
    const preview = laidOut(content, columns, isExpanded, lines => splitWhole(path, [lines])?.[0]?.map(onLight))
    const isColoured = preview?.rows.slice(0, ROWS).some(({ runs }) => runs.some(({ kind }) => kind !== 'plain'))

    return preview !== undefined && isColoured && fits(preview) ? preview : undefined
  })
}
