/**
 * A text with names in it drawn in the look of a tool row's (Doofess/better-tui#112, #128, #131): the prompt card's, with the
 * files a plain text names (names.ts), and a line of a reply's block (reply.tsx).
 */
import type { Elements } from 'claude-code'

import type { NameInk } from './colour'
import { fits } from './limits'
import { linkTree } from './links'
import type { TextPiece } from './names'
import type { Piece } from './pieces'
import { shownLine } from './shown'
import { sizeOf, type Span, spansOf } from './spans'

/** What a caller puts around the text: its boxes, and a head of a few words. */
const AROUND = { nodes: 20, characters: 100 }

/** The children of a Text that draw `spans`, text with no marks as its string alone. */
export function spanTrees(el: Pick<Elements['terminal'], 'Text' | 'Link'>, spans: readonly Span[], ink: Partial<NameInk>) {
  const { Text } = el

  return spans.map(span => {
    const { is, text, marks } = span

    switch (is) {
      case 'link':
        return linkTree(el, { text, href: span.href }, ink, marks)
      case 'runs':
        // From the left, as a link is.
        return (
          <Text {...marks} color={ink.runs} dir="ltr">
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
function asPiece(piece: TextPiece): Piece {
  if (piece.kind === 'link') {
    return { is: 'link', icon: 'file', href: piece.href, label: [{ text: shownLine(piece.text) }] }
  }

  return piece.kind === 'runs' ? { is: 'runs', icon: 'file', text: shownLine(piece.text) } : { is: 'text', text: piece.text }
}

/**
 * The children of a Text that draw `pieces` in lines of `room` cells, each file's name after the `icon` a label has
 * (`labelIcon`). The words alone where the names would be more than Claude Code takes.
 */
export function namedText(el: Pick<Elements['terminal'], 'Text' | 'Link'>, pieces: readonly TextPiece[], icon: string, ink: Partial<NameInk>, room: number) {
  const spans = spansOf(pieces.map(asPiece), { room, icons: { web: '', file: icon } })

  return fits(spans, sizeOf, AROUND) ? spanTrees(el, spans, ink) : [pieces.map(({ text }) => text).join('')]
}
