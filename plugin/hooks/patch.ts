/**
 * What the diff the mod draws holds (#416, spec #409), before a colour or an element: the patch of an Edit or Write result
 * (`diffRows`), or of each file a shell command changed (`rowsTogether`, Doofess/better-tui#127), as the rows it is drawn
 * in, each line cut into pieces where its fill or the kind of its code changes (Doofess/better-tui#118). diff.tsx draws them.
 */
import { type CodeRun, splitWhole } from './code'
import { keeping } from './kept'
import { fits, lengthOf, type Size } from './limits'
import { shownLine, shownPieces } from './shown'

/**
 * One hunk of a patch as an Edit or Write result carries it (d.ts 2.1.352 BuiltinToolResults: Edit's
 * `structuredPatch` at 31086, Write's at 32366): where it starts and how many lines it spans in the old file and the
 * new, and its lines, each a unified diff's (` `, `+` or `-` then the line, or `\ No newline at end of file`).
 */
type Hunk = { oldStart: number; oldLines: number; newStart: number; newLines: number; lines: string[] }

/** A result's patch, and the path of the file it changed. */
export type Patch = { filePath: string; hunks: readonly Hunk[] }

/** A line a hunk may hold: context, added, removed, or the note that a file ends with no newline. */
const LINE = /^[ +\-\\]/

const isHunk = (hunk: unknown): hunk is Hunk => {
  const h = hunk as Partial<Record<keyof Hunk, unknown>> | null

  return (
    typeof h === 'object' &&
    h !== null &&
    [h.oldStart, h.oldLines, h.newStart, h.newLines].every(n => Number.isInteger(n)) &&
    Array.isArray(h.lines) &&
    h.lines.every(line => typeof line === 'string' && LINE.test(line))
  )
}

/**
 * The patch of a result the mod draws: an Edit's, or a Write's that updated a file, where it is a list of hunks in the
 * shape above, none empty. Undefined for anything else, which Claude Code draws: another tool's result, a Write that
 * made a file (Claude Code lists its lines, no diff), one held for review (`staged`), a patch that is empty (nothing
 * changed, or the diff timed out) or of a shape this does not know.
 */
export function patchOf(tool: string, output: unknown): Patch | undefined {
  if ((tool !== 'Edit' && tool !== 'Write') || typeof output !== 'object' || output === null) {
    return undefined
  }

  const { filePath, type, staged, structuredPatch: hunks } = output as { filePath?: unknown; type?: unknown; staged?: unknown; structuredPatch?: unknown }

  if (typeof filePath !== 'string' || staged === true || (tool === 'Write' && type !== 'update')) {
    return undefined
  }

  const whole = hunksFrom(hunks)

  return whole === undefined || whole.length === 0 ? undefined : { filePath, hunks: whole }
}

/** `hunks` where it is a list of them in the shape above, be it an empty one; else undefined. */
export const hunksFrom = (hunks: unknown): readonly Hunk[] | undefined => (Array.isArray(hunks) && hunks.every(isHunk) ? hunks : undefined)

/** Whether a patch holds each line its hunks say they span, none cut off. */
export const isUncut = ({ hunks }: Patch): boolean =>
  hunks.every(({ oldLines, newLines, lines }) => {
    const spanned = (other: string) => lines.filter(line => !line.startsWith(other) && !line.startsWith('\\')).length

    return spanned('+') === oldLines && spanned('-') === newLines
  })

/** A run of a diff line's text, and whether it is a changed word, drawn on the word fill. */
type DiffSpan = { text: string; changed: boolean }

/** A piece of a diff line: a run of one kind of code, on the line's fill or a changed word's. */
type DiffPiece = CodeRun & DiffSpan

/** A line of the diff: its number, its text, and the line it is paired with (`pair`), whose changed words it shows. */
type Line = { kind: 'context' | 'added' | 'removed'; number: number; text: string; pair?: string }

/** The note under a file's last line, which is no line of it. */
type Note = { kind: 'note'; text: string }

/** What a hunk holds. */
type HunkRow = Line | Note

/** What stands for the lines a folded diff leaves out: how many, and the diff's highest line number, shown or not. */
type Fold = { kind: 'fold'; lines: number; number: number }

/**
 * What is drawn of a patch: its hunks, and the fold after them where that is not all; and what is `read` of it for the kinds
 * of its code, a little more where it is folded.
 */
type Shown = { hunks: readonly (readonly HunkRow[])[]; read: readonly (readonly HunkRow[])[]; fold?: Fold }

/** The lines read past a fold, as past a preview's (preview.ts): a string that ends there is one, as it is unfolded. */
const AHEAD = 50

/** A row of the diff that is no line of the file. */
type Between = Note | { kind: 'gap' } | Fold

/**
 * A row of the diff: a line cut into its pieces, a note, the gap between two hunks, or the fold. The text of each is the
 * patch's own, and `shownPieces` (shown.ts) says what is drawn for it, in as many pieces or fewer.
 */
export type DiffRow = { kind: Line['kind']; number: number; pieces: readonly DiffPiece[] } | Between

/** The words, the runs of spaces and each other character of a line: what a changed word is made of. */
const TOKENS = /\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu

/** The most token pairs a line pair is compared over; a longer pair is drawn with no changed words. */
const MOST_PAIRS = 40_000

/**
 * The share of a line pair's characters past which it has no changed words: lines that different were rewritten, not
 * edited, and a fill over most of each would hide what stayed. The share is the mod's own.
 */
const REWRITTEN = 0.4

/** A line's runs, each changed or not, against the line it replaced or was replaced by (`other`), if any. */
function spansOf(text: string, other: string | undefined): DiffSpan[] {
  const whole = [{ text, changed: false }]

  if (other === undefined) {
    return whole
  }

  const a = text.match(TOKENS) ?? []
  const b = other.match(TOKENS) ?? []

  if (a.length * b.length > MOST_PAIRS) {
    return whole
  }

  // The most tokens the two share in order, for a's tokens from i and b's from j (`shared(i, j)`).
  const across = b.length + 1
  const table = new Array<number>((a.length + 1) * across).fill(0)
  const shared = (i: number, j: number) => table[i * across + j] ?? 0

  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i * across + j] = a[i] === b[j] ? shared(i + 1, j + 1) + 1 : Math.max(shared(i + 1, j), shared(i, j + 1))
    }
  }

  const spans: DiffSpan[] = []
  const push = (token: string, changed: boolean) => {
    const last = spans[spans.length - 1]

    if (last !== undefined && last.changed === changed) {
      last.text += token
    } else {
      spans.push({ text: token, changed })
    }
  }
  let [i, j, kept] = [0, 0, 0]

  while (i < a.length) {
    const token = a[i] as string

    if (j < b.length && token === b[j]) {
      kept += token.length
      push(token, false)
      i++
      j++
    } else if (j < b.length && shared(i, j + 1) >= shared(i + 1, j)) {
      j++
    } else {
      push(token, true)
      i++
    }
  }

  const changed = text.length + other.length - 2 * kept

  return changed / Math.max(1, text.length + other.length) > REWRITTEN ? whole : spans
}

/**
 * A hunk's rows: each line numbered as Claude Code numbers it (a removed line by the old file, the others by the new),
 * and each removed line paired with the added line in the same place of the run that follows it, whose changed words
 * both draw.
 */
function linesOf({ oldStart, newStart, lines }: Hunk): HunkRow[] {
  const rows: HunkRow[] = []
  let [old, now] = [oldStart, newStart]

  for (let at = 0; at < lines.length; ) {
    const line = lines[at] as string

    if (line.startsWith('\\')) {
      rows.push({ kind: 'note', text: line })
      at++
      continue
    }

    if (!line.startsWith('-')) {
      const added = line.startsWith('+')
      rows.push({ kind: added ? 'added' : 'context', number: now++, text: line.slice(1) })
      old += added ? 0 : 1
      at++
      continue
    }

    // A run of removed lines, then the added lines that replace it, notes between them kept in place.
    const run = (mark: string, from: number) => {
      let end = from

      while (end < lines.length && ((lines[end] as string).startsWith(mark) || (lines[end] as string).startsWith('\\'))) {
        end++
      }

      return end
    }
    const removedEnd = run('-', at)
    const addedEnd = run('+', removedEnd)
    const texts = (from: number, to: number) => lines.slice(from, to).filter(l => !l.startsWith('\\')).map(l => l.slice(1))
    const [gone, come] = [texts(at, removedEnd), texts(removedEnd, addedEnd)]
    let [g, c] = [0, 0]

    for (let k = at; k < addedEnd; k++) {
      const l = lines[k] as string

      if (l.startsWith('\\')) {
        rows.push({ kind: 'note', text: l })
      } else if (k < removedEnd) {
        rows.push({ kind: 'removed', number: old++, text: l.slice(1), pair: come[g] })
        g++
      } else {
        rows.push({ kind: 'added', number: now++, text: l.slice(1), pair: gone[c] })
        c++
      }
    }

    at = addedEnd
  }

  return rows
}

/**
 * The first `most` lines of a patch's hunks, and the fold that stands for the others. A removed line stays paired with the
 * line that took its place, shown or not.
 */
function foldedAt(most: number, hunks: readonly (readonly HunkRow[])[]): Shown {
  const lines = hunks.flat().filter(row => row.kind !== 'note')

  if (lines.length <= most) {
    return { hunks, read: hunks }
  }

  // A note is the last line's before it, and no line itself.
  const upTo = (end: number) => {
    let count = 0
    return hunks.map(rows => rows.filter(row => (row.kind === 'note' ? count : ++count) <= end))
  }
  const highest = lines.reduce((high, { number }) => Math.max(high, number), 1)

  return { hunks: upTo(most), read: upTo(most + AHEAD), fold: { kind: 'fold', lines: lines.length - most, number: highest } }
}

/** A line cut where its changed words start and end and where the kind of its code changes. */
function piecesOf(spans: readonly DiffSpan[], runs: readonly CodeRun[]): DiffPiece[] {
  const pieces: DiffPiece[] = []
  let [run, left] = [0, runs[0]?.text.length ?? 0]

  for (const { text, changed } of spans) {
    for (let at = 0; at < text.length; ) {
      while (left === 0) {
        left = (runs[++run] as CodeRun).text.length
      }

      const cut = text.slice(at, at + left)
      pieces.push({ text: cut, changed, kind: (runs[run] as CodeRun).kind })
      at += cut.length
      left -= cut.length
    }
  }

  return pieces
}

/** `1 line`, `2 lines`. */
const lineCount = (n: number) => `${n} ${n === 1 ? 'line' : 'lines'}`

/** The lines a patch added, and those it removed. */
export function countsOf({ hunks }: Patch): { added: number; removed: number } {
  const marked = (mark: string) => hunks.reduce((sum, { lines }) => sum + lines.filter(line => line.startsWith(mark)).length, 0)

  return { added: marked('+'), removed: marked('-') }
}

/** What a diff did, as Claude Code's line above its diff says it: `Added 1 line, removed 1 line`. */
export function summaryOf(patch: Patch): string {
  const { added, removed } = countsOf(patch)
  const words = [added > 0 ? `added ${lineCount(added)}` : '', removed > 0 ? `removed ${lineCount(removed)}` : ''].filter(w => w !== '').join(', ')

  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`
}

/** The digits of the highest line number, in which every number of the diff stands. */
export const digitsOf = (rows: readonly DiffRow[]): number => String(rows.reduce((most, row) => ('number' in row ? Math.max(most, row.number) : most), 1)).length

/** What is said in a row that is no line of the file, a gap and a fold as Claude Code says them. */
export function wordsOf(row: Between): string {
  return row.kind === 'gap' ? '...' : row.kind === 'fold' ? `… +${lineCount(row.lines)}` : shownLine(row.text)
}

/**
 * What `diffTree` (diff.tsx) draws but for the text of the rows: around them, its characters the connector's, with the
 * summary's to come; for a line without its pieces, its characters the blank after the number and the mark, with the
 * number's to come; the nodes of a piece, and those of a row that is no line.
 */
const FRAME: Size = { nodes: 6, characters: 5 }
const LINE_AROUND: Size = { nodes: 7, characters: 2 }
const NODES = { piece: 2, between: 3 }

/**
 * Whether Claude Code draws the whole of `diffs` in one tree with what is `around` them, their characters those of what
 * `shownPieces` makes of their text.
 */
function areDrawnWhole(diffs: readonly (readonly DiffRow[])[], around: Size): boolean {
  const all = diffs.flatMap(rows => {
    const digits = digitsOf(rows)

    return rows.map(row => ({ row, digits }))
  })

  return fits(
    all,
    ({ row, digits }) => {
      if (!('pieces' in row)) {
        return { nodes: NODES.between, characters: wordsOf(row).length }
      }

      const pieces = shownPieces(row.pieces)

      return { nodes: LINE_AROUND.nodes + NODES.piece * pieces.length, characters: LINE_AROUND.characters + digits + lengthOf(pieces) }
    },
    around,
  )
}

/** The rows of the lines shown, a gap between two hunks, each line cut into the pieces `cut` gives for it, then the fold. */
const rowsOf = ({ hunks, fold }: Shown, cut: (line: Line) => readonly DiffPiece[]): DiffRow[] => [
  ...hunks.flatMap((rows, h) => [
    ...(h === 0 || rows.length === 0 ? [] : [{ kind: 'gap' } as const]),
    ...rows.map((row): DiffRow => (row.kind === 'note' ? row : { kind: row.kind, number: row.number, pieces: cut(row) })),
  ]),
  ...(fold === undefined ? [] : [fold]),
]

/** The runs of each line of the hunks by the kind of its code; undefined where the file's is not known, or is too much to read. */
function codeOf({ filePath, hunks }: Patch, rowsIn: readonly (readonly HunkRow[])[]): ReadonlyMap<Line, readonly CodeRun[]> | undefined {
  // Each hunk's old side, then its new, each a text of its own: a comment over several lines is one on both.
  const sides = rowsIn.flatMap(rows => (['added', 'removed'] as const).map(other => rows.filter((row): row is Line => row.kind !== 'note' && row.kind !== other)))
  // Where each side starts in its file; one with no line in it starts at 0.
  const starts = hunks.flatMap(({ oldStart, newStart }) => [oldStart, newStart])
  const code = splitWhole(
    filePath,
    sides.map((lines, s) => ({ lines: lines.map(({ text }) => text), isTop: (starts[s] as number) <= 1 })),
  )

  // The new side stands after the old, so an unchanged line, which is in both, is as the new one reads it.
  return code && new Map(sides.flatMap((lines, s) => lines.map((line, i) => [line, code[s]?.[i] ?? []] as const)))
}

/** The characters of patches whose rows are kept, the last drawn: some ten of the longest drawn. */
const KEPT_MAX = 1_000_000

const once = keeping<readonly (readonly DiffRow[])[] | undefined>(KEPT_MAX)

/**
 * The rows of each patch of those drawn in one tree with what is `around` them, each folded after `most` lines, worked out
 * once for as long as they are kept. The code is in its kinds in the whole of a diff or in none of it: a diff whose code is
 * more than `splitWhole` reads is all plain, and so are all of them where their pieces are more than Claude Code takes.
 * Undefined where they are too long even so, and Claude Code's to draw.
 */
export function rowsTogether(patches: readonly Patch[], around: Size, most = Number.POSITIVE_INFINITY): readonly (readonly DiffRow[])[] | undefined {
  const key = JSON.stringify([patches.map(({ filePath, hunks }) => [filePath, hunks]), around.nodes, around.characters, most])

  return once(key, () => {
    const shown = patches.map(({ hunks }) => foldedAt(most, hunks.map(linesOf)))

    // Before the words of thousands of pairs are compared for nothing.
    if (!areDrawnWhole(shown.map(each => rowsOf(each, ({ text }) => [{ text, changed: false, kind: 'plain' }])), around)) {
      return undefined
    }

    const spans = new Map(shown.flatMap(({ hunks }) => hunks.flat()).flatMap(row => (row.kind === 'note' ? [] : [[row, spansOf(row.text, row.pair)] as const])))
    const spansIn = (line: Line) => spans.get(line) as DiffSpan[]
    const plain = shown.map(each => rowsOf(each, line => spansIn(line).map(span => ({ ...span, kind: 'plain' }))))

    if (!areDrawnWhole(plain, around)) {
      return undefined
    }

    const coloured = patches.map((patch, p) => {
      const [each, inOneColour] = [shown[p] as Shown, plain[p] as DiffRow[]]

      // A guard: a fault in the colouring costs the colours, where a hook that fails shows the user an error line.
      try {
        // Lines past the fold that are too much to read cost the ones above it no colours.
        const code = codeOf(patch, each.read) ?? (each.fold && codeOf(patch, each.hunks))

        return code === undefined ? inOneColour : rowsOf(each, line => piecesOf(spansIn(line), code.get(line) as readonly CodeRun[]))
      } catch {
        return inOneColour
      }
    })

    return areDrawnWhole(coloured, around) ? coloured : plain
  })
}

/** The rows of a patch that `diffTree` (diff.tsx) draws alone (`rowsTogether`). */
export const diffRows = (patch: Patch): readonly DiffRow[] | undefined =>
  rowsTogether([patch], { nodes: FRAME.nodes, characters: FRAME.characters + summaryOf(patch).length })?.[0]
