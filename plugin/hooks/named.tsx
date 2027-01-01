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
import { sizeOf, type Span } from './spans'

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

/** The children of a Text that draw pieces, each name's text as it is to stand (`inOneLine`, `inItsRows`). */
export const namedPieces = (el: El, pieces: readonly TextPiece[], ink: Partial<NameInk>) => spanTrees(el, pieces.map(asItStands), ink)

/** Such a piece as a span. */
const asItStands = (piece: TextPiece): Span =>
  piece.kind === 'link' ? { is: 'link', href: piece.href, text: piece.text, marks: {} } : { is: piece.kind, text: piece.text, marks: {} }

/**
 * The children of a Text that draw a text in lines of `room` cells, for Claude Code to break, in no more rows than its words
 * alone take (`inItsRows`), `after` being what the caller draws behind it in the same lines. Undefined where the text names no
 * file, and where its names would be more than Claude Code takes.
 */
export function withNames(el: El, { pieces, icon, ink }: PiecedText, room: number, after = '') {
  if (pieces.every(({ kind }) => kind === 'text')) {
    return undefined
  }

  const spans = inItsRows([...pieces, { kind: 'text', text: after }], icon, room).slice(0, -1).map(asItStands)
  return fits(spans, sizeOf, AROUND) ? spanTrees(el, spans, ink) : undefined
}

/** What `withNames` draws for a text that is the mod's own to draw, its words alone where it draws none. */
export const namedText = (el: El, named: PiecedText, room: number) => withNames(el, named, room) ?? [named.pieces.map(({ text }) => text).join('')]
