/**
 * Text that is not the mod's own as it is drawn (Doofess/better-tui#119, Doofess/better-tui#123): a line of a file, a
 * command, a name, a prompt. Every drawing that holds one takes it from here, as Claude Code refuses the whole of a drawing
 * for one control character and shows an error in its place. What a terminal does not draw as a character of its own is
 * drawn as Claude Code's preview of a new file draws it (2.1.358, observed: agent-wiki shared/notes/claude-code/
 * 2026-12-31-unnamed-code-blocks-and-the-write-preview-2.1.358.md, section 2).
 */
import { cellsOf } from './bar'

/**
 * What is drawn as something else: a tab, the control characters, for any other of which but the ends of a line Claude Code
 * refuses a plugin's whole drawing, U+10EEEE, the place holder of a terminal's pictures, for which it does too, and
 * characters no one sees. Those are the ones Claude Code was seen to spell out (that note, and beside it
 * 2026-12-24-hint-line-blank-cells-2.1.357.md) and the others of their kinds, which turn a text's direction or join two
 * words. The joiners in an emoji or a word (U+200C, U+200D) and the marks that change a character are left alone, as what
 * they stand between says whether they are seen. One that is not here Claude Code spells out itself, in inverse.
 */
const UNSEEN = /[\p{Cc}\u00AD\u061C\u180E\u200B\u200E\u200F\u2028-\u202E\u2060-\u2064\u2066-\u2069\u3164\uFEFF\uFFA0\u{10EEEE}]|\u034F/u
const EACH_UNSEEN = new RegExp(UNSEEN.source, 'gu')

/** Cells from one tab stop to the next, and those a tab takes that only tabs stand before. */
const TAB_STOP = 8
const TAB_AT_START = 2

/** The picture of a control character (`␛`), or the code of a character that has none (`<U+200B>`). */
function pictureOf(character: string): string {
  const code = character.codePointAt(0) ?? 0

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
    at = index + character.length
  }

  let start = 0

  return pieces.flatMap(piece => {
    const from = start
    start += piece.text.length
    const text = piece.text.slice(0, Math.max(0, end - from)).replace(EACH_UNSEEN, (_, index: number) => drawn.get(from + index) as string)

    return text === '' ? [] : [{ ...piece, text }]
  })
}

/** `text` as a row of one line draws it (`shownPieces`), a line break in it as its picture too. */
export const shownLine = (text: string): string => shownPieces([{ text }])[0]?.text ?? ''

/** `text` with none of those characters, as where a terminal draws nothing for them: to count its cells by, not to draw. */
export const withoutUnseen = (text: string): string => text.replace(EACH_UNSEEN, '')

/** Whether every character of `text` is drawn as itself, the ends of its lines aside. */
export const isShownAsIs = (text: string): boolean => text.split('\n').every(line => shownLine(line) === line)

/** The characters for one of which Claude Code refuses a text (`UNSEEN`): it draws a tab and the ends of a line. */
const EACH_REFUSED = /[^\P{Cc}\t\n\r]|\u{10EEEE}/gu

/**
 * Markdown for Claude Code to draw, each character it would refuse the text for as its picture and all else byte for byte: a
 * carriage return ends a line there, and what is not seen otherwise Claude Code spells out itself, as no cells are counted.
 */
export const shownMarkdown = (text: string): string => text.replace(EACH_REFUSED, pictureOf)

/**
 * A text of several lines as a card draws it: `shownMarkdown`'s, less the carriage returns at a line's end, and with any
 * other, which would break its row, as its picture.
 */
export const shownText = (text: string): string => shownMarkdown(text.replace(/\r+(?=\n|$)/g, '')).replace(/\r/g, pictureOf)
