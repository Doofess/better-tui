/**
 * A line of a file as it is drawn (Doofess/better-tui#119), for whoever draws lines: the diff, a new file's preview, a tool
 * row's name or command. What a terminal does not draw as a character of its own is drawn as Claude Code's preview of a new file draws it (2.1.358,
 * observed: agent-wiki shared/notes/claude-code/2026-12-31-unnamed-code-blocks-and-the-write-preview-2.1.358.md, section 2).
 */
import { cellsOf } from './bar'

/**
 * What is drawn as something else: a tab, the control characters, for any other of which Claude Code refuses a plugin's
 * whole drawing, and characters no one sees. Those are the ones Claude Code was seen to spell out (that note, and beside it
 * 2026-12-24-hint-line-blank-cells-2.1.357.md) and the others of their kinds, which turn a text's direction or join two
 * words. The joiners in an emoji or a word (U+200C, U+200D) and the marks that change a character are left alone, as what
 * they stand between says whether they are seen. One that is not here Claude Code spells out itself, in inverse.
 */
const UNSEEN = /[\p{Cc}\u00AD\u061C\u180E\u200B\u200E\u200F\u2028-\u202E\u2060-\u2064\u2066-\u2069\u3164\uFEFF\uFFA0]|\u034F/u
const EACH_UNSEEN = new RegExp(UNSEEN.source, 'gu')

/** Cells from one tab stop to the next, and those a tab takes that only tabs stand before. */
const TAB_STOP = 8
const TAB_AT_START = 2

/** The picture of a control character (`␛`), or the code of a character that has none (`<U+200B>`). */
function pictureOf(character: string): string {
  const code = character.charCodeAt(0)

  return code < 0x20 ? String.fromCharCode(0x2400 + code) : code === 0x7f ? '␡' : `<U+${code.toString(16).toUpperCase().padStart(4, '0')}>`
}

/**
 * The pieces of one line as they are drawn, each with all it had but its text: a control character as its picture, one that
 * is not seen as its code, a tab as the blanks to where it leads, counted in cells from the line's first piece on. The
 * carriage returns at the line's end are left out, and a piece of nothing else with them. A line with none of these is
 * given back as it is.
 */
export function shownPieces<P extends { readonly text: string }>(pieces: readonly P[]): readonly P[] {
  if (!pieces.some(({ text }) => UNSEEN.test(text))) {
    return pieces
  }

  const line = pieces.map(({ text }) => text).join('')
  let end = line.length

  while (line[end - 1] === '\r') {
    end--
  }

  // Counted on the whole line, as a character of several parts (a keycap) may stand in two pieces.
  const drawn = new Map<number, string>()
  let [at, cells, isStart] = [0, 0, true]

  for (const { 0: character, index } of line.slice(0, end).matchAll(EACH_UNSEEN)) {
    cells += cellsOf(line.slice(at, index))
    isStart &&= index === at && character === '\t'
    const text = character === '\t' ? ' '.repeat(isStart ? TAB_AT_START : TAB_STOP - (cells % TAB_STOP)) : pictureOf(character)
    drawn.set(index, text)
    cells += text.length
    at = index + 1
  }

  let start = 0

  return pieces.flatMap(piece => {
    const from = start
    start += piece.text.length
    const text = piece.text.slice(0, Math.max(0, end - from)).replace(EACH_UNSEEN, (_, index: number) => drawn.get(from + index) as string)

    return text === '' ? [] : [{ ...piece, text }]
  })
}
