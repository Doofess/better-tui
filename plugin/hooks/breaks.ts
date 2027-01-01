/**
 * Where a reply's text breaks into rows. The plugin breaks it itself (Doofess/better-tui#132) where what stands beside each
 * row must be known: a bar before it in a quote, the blanks and borders around it in a table. Any other Claude Code breaks.
 */
import { cellsOf } from './bar'
import type { Piece } from './pieces'
import type { Span } from './spans'

/**
 * A number that reads as an item's mark, and the blank before it: in an item Claude Code makes that U+00A0, so that no row
 * starts with such a number (2.1.358, read: the binary's offset 117544544, and what takes its place beside `list_item` at
 * 109576002; observed: agent-wiki shared/notes/claude-code/2026-12-31-a-name-that-wraps-and-a-live-reply-drawn-by-the-
 * plugin-2.1.358.md).
 */
const MARK_LIKE = / (\d{1,9}[.)])(?!\w)/g

/** Whether `piece` holds such a number. Code is as it was written (observed), and a link's label is a name's. */
const holdsMarkLike = (piece: Piece): boolean => piece.is === 'text' && !piece.code && piece.text.search(MARK_LIKE) >= 0

/** Whether Claude Code draws an item's text otherwise than as it stands (`inItem`). */
export const isOtherInItem = (pieces: readonly Piece[]): boolean => pieces.some(holdsMarkLike)

/** An item's text as Claude Code draws it. */
export const inItem = (pieces: readonly Piece[]): Piece[] => pieces.map(piece => (piece.is === 'text' && holdsMarkLike(piece) ? { ...piece, text: piece.text.replace(MARK_LIKE, '\u00A0$1') } : piece))

/** A word, a blank or a line's end: its `parts`, each of one span, and the cells it takes. */
type Token = { is: 'word' | 'blank' | 'end'; parts: Span[]; cells: number }

function tokensOf(spans: readonly Span[]): Token[] {
  const tokens: Token[] = []

  for (const span of spans) {
    for (const text of span.text.split(/([ \n])/)) {
      const last = tokens.at(-1)

      if (text === ' ' || text === '\n') {
        tokens.push({ is: text === ' ' ? 'blank' : 'end', parts: [{ ...span, text }], cells: 1 })
      } else if (text !== '' && last?.is === 'word') {
        last.parts.push({ ...span, text })
      } else if (text !== '') {
        tokens.push({ is: 'word', parts: [{ ...span, text }], cells: 0 })
      }
    }
  }

  // A word's parts as one text, as a character may have its marks in the next.
  return tokens.map(token => (token.is === 'word' ? { ...token, cells: cellsOf(token.parts.map(({ text }) => text).join('')) } : token))
}

/** Whether `b` goes on with `a` in one look. */
const isOneWith = (a: Span, b: Span): boolean =>
  a.is === b.is &&
  (a.is === 'link' && b.is === 'link' ? a.href === b.href : true) &&
  a.marks.bold === b.marks.bold &&
  a.marks.italic === b.marks.italic &&
  a.marks.underline === b.marks.underline &&
  a.marks.strikethrough === b.marks.strikethrough

/** `spans` with those beside each other of one look as one. */
export function joined(spans: readonly Span[]): Span[] {
  const kept: Span[] = []

  for (const span of spans) {
    const last = kept.at(-1)

    if (last !== undefined && isOneWith(last, span)) {
      kept[kept.length - 1] = { ...last, text: last.text + span.text }
    } else {
      kept.push(span)
    }
  }

  return kept
}

/** The spans of a row: the blanks at its ends are no part of a name, so that no filled blank stands apart from it. */
function spansOfRow(tokens: readonly Token[]): Span[] {
  const [first, last] = [tokens.findIndex(({ is }) => is === 'word'), tokens.findLastIndex(({ is }) => is === 'word')]
  return joined(tokens.flatMap(({ parts }, i) => (i < first || i > last ? parts.map((span): Span => ({ is: 'text', text: span.text, marks: span.marks })) : parts)))
}

/**
 * The rows Claude Code breaks a text into in `width` cells (2.1.358, observed: agent-wiki shared/notes/claude-code/
 * 2026-12-31-replies-drawn-by-the-plugin-to-the-cell-2.1.358.md, section 2, and 2026-12-31-a-name-that-wraps-and-a-live-
 * reply-drawn-by-the-plugin-2.1.358.md): at a line's end, and at a blank before the word that does not fit, which stays at
 * the row's end. One past a full row starts the next, where a table `keepsBlanks`; a quote shows none there. Undefined where
 * that was not seen: a word wider than a row, a row of blanks alone, and more than one blank past a full row, or in a quote,
 * where the blank not shown may take a cell, a word for which that cell counts.
 */
export function rowsOf(spans: readonly Span[], width: number, keepsBlanks: boolean): Span[][] | undefined {
  const tokens = tokensOf(spans)
  const rows: Token[][] = [[]]
  let used = 0
  // The cell of a blank that is not shown.
  let unsure = 0

  const next = () => {
    rows.push([])
    used = 0
    unsure = 0
  }

  for (const [i, token] of tokens.entries()) {
    if (token.is === 'end') {
      next()
      continue
    }

    if (token.is === 'blank' && used === width) {
      if (tokens[i - 1]?.is !== 'word' || tokens[i + 1]?.is !== 'word') {
        return undefined
      }

      next()

      if (!keepsBlanks) {
        unsure = 1
        continue
      }
    } else if (token.is === 'word' && used + token.cells > width) {
      if (token.cells > width || !rows.at(-1)?.some(({ is }) => is === 'word')) {
        return undefined
      }

      next()
    } else if (used + token.cells + unsure > width) {
      return undefined
    }

    rows.at(-1)?.push(token)
    used += token.cells
  }

  return rows.map(row => spansOfRow(keepsBlanks ? row : row.slice(0, row.findLastIndex(({ is }) => is === 'word') + 1)))
}
