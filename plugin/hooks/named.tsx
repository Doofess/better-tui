/**
 * A text with names in it drawn in the look of a tool row's (Doofess/better-tui#112, #128, #131): a plain one with the files it
 * names (names.ts), as the prompt card's and a row of one line (Doofess/better-tui#130), and a line of a reply's block
 * (reply.tsx).
 */
import type { Elements } from 'claude-code'

import type { NameInk } from './colour'
import { fits } from './limits'
import { linkTree } from './links'
import { inItsRows, type TextPiece } from './names'
import type { Piece } from './pieces'
import { shownLine } from './shown'
import { type NameAlone, sizeOf, type Span, spansOf } from './spans'

type El = Pick<Elements['terminal'], 'Text' | 'Link'>

/** A text in pieces, the icon a file's name in it has (`labelIcon`), and the colours of one. */
export type PiecedText = { pieces: readonly TextPiece[]; icon: string; ink: Partial<NameInk> }

/** A text drawn with no name in it. */
export const plainText = (text: string): PiecedText => ({ pieces: [{ kind: 'text', text }], icon: '', ink: {} })

/** What a caller puts around the text: its boxes, and a head of a few words. */
const AROUND = { nodes: 20, characters: 100 }

/** The children of a Text that draw `spans`, text with no marks as its string alone. */
export function spanTrees(el: El, spans: readonly Span[], ink: Partial<NameInk>) {
  const { Text } = el

  return spans.map(span => {
    const { is, text, marks } = span

    switch (is) {
      case 'link':
        return linkTree(el, { text, href: span.href }, ink, marks)
      case 'runs':
      case 'name':
        // From the left, as a link is.
        return (
          <Text {...marks} color={is === 'runs' ? ink.runs : undefined} dir="ltr">
            {text}
          </Text>
        )
      case 'bar':
        // Claude Code's is faint, which no mod can be: this is a grey of its own (2.1.358, observed; the owner's Q218 on
        // Doofess/better-tui#124).
        return (
          <Text {...marks} dimColor>
            {text}
          </Text>
        )
      case 'code':
        // The colour Claude Code gives inline code in a reply, by its name in the theme (2.1.358, observed).
        return (
          <Text {...marks} color="permission">
            {text}
          </Text>
        )
      default:
        return Object.keys(marks).length === 0 ? text : <Text {...marks}>{text}</Text>
    }
  })
}

/** A piece of a plain text as one of a reply, a file's name as it is shown. */
function asPiece(piece: TextPiece): Piece | NameAlone {
  switch (piece.kind) {
    case 'link':
      return { is: 'link', icon: 'file', href: piece.href, label: [{ text: shownLine(piece.text) }] }
    case 'text':
      return { is: 'text', text: piece.text }
    default:
      return { is: piece.kind, icon: 'file', text: shownLine(piece.text) }
  }
}

/** The children of a Text that draw pieces, each name's text as it is to stand (`inOneLine`, `inItsRows`). */
export const namedPieces = (el: El, pieces: readonly TextPiece[], ink: Partial<NameInk>) => spanTrees(el, pieces.map(asItStands), ink)

/** Such a piece as a span. */
const asItStands = (piece: TextPiece): Span =>
  piece.kind === 'link' ? { is: 'link', href: piece.href, text: piece.text, marks: {} } : { is: piece.kind, text: piece.text, marks: {} }

const hasNames = (pieces: readonly TextPiece[]): boolean => pieces.some(({ kind }) => kind !== 'text')

/**
 * The children of a Text that draw a text in lines of `room` cells, for Claude Code to break. Undefined where the text names
 * no file, and where its names would be more than Claude Code takes.
 */
export function withNames(el: El, { pieces, icon, ink }: PiecedText, room: number) {
  const spans = spansOf(pieces.map(asPiece), { room, icons: { web: '', file: icon } })

  return hasNames(pieces) && fits(spans, sizeOf, AROUND) ? spanTrees(el, spans, ink) : undefined
}

/** The same for a text that takes no more rows than its words alone (`inItsRows`). */
export function withNamesInRows(el: El, { pieces, icon, ink }: PiecedText, room: number) {
  if (!hasNames(pieces)) {
    return undefined
  }

  const spans = inItsRows(pieces, icon, room).map(asItStands)
  return fits(spans, sizeOf, AROUND) ? spanTrees(el, spans, ink) : undefined
}

/** The children of a Text that draw the words alone of a text. */
export const wordsOf = ({ pieces }: PiecedText) => [pieces.map(({ text }) => text).join('')]

/** What `withNames` draws for a text that is the mod's own to draw, the words alone where it draws none. */
export const namedText = (el: El, named: PiecedText, room: number) => withNames(el, named, room) ?? wordsOf(named)
