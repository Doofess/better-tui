/**
 * A plain text with the files it names (names.ts) drawn in the look of a tool row's (Doofess/better-tui#112, #128): the
 * prompt card's text, a row of one line (Doofess/better-tui#130), and any other the mod draws.
 */
import type { Elements } from 'claude-code'

import type { NameInk } from './colour'
import { fits } from './limits'
import { linkTree } from './links'
import { inLines, type TextPiece } from './names'

type El = Pick<Elements['terminal'], 'Text' | 'Link'>

/** A text in pieces, the icon a file's name in it has (`labelIcon`), and the colours of one. */
export type Named = { pieces: readonly TextPiece[]; icon: string; ink: Partial<NameInk> }

/** A text drawn with no name in it. */
export const plainText = (text: string): Named => ({ pieces: [{ kind: 'text', text }], icon: '', ink: {} })

/** What a caller puts around the text: its boxes, and a head of a few words. */
const AROUND = { nodes: 20, characters: 100 }
/** The most nodes one piece takes: a link's Text, its Link and the label. */
const NODES = 3

/** The children of a Text that draw `pieces`, each name's text as it is to stand (`inLines`, `inOneLine`). */
export function namedPieces(el: El, pieces: readonly TextPiece[], ink: Partial<NameInk>) {
  const { Text } = el

  return pieces.map(piece => {
    if (piece.kind === 'text') {
      return piece.text
    }

    // From the left, as a link is.
    return piece.kind === 'link' ? (
      linkTree(el, piece, ink)
    ) : (
      <Text color={piece.kind === 'runs' ? ink.runs : undefined} dir="ltr">
        {piece.text}
      </Text>
    )
  })
}

/**
 * The children of a Text that draw a text in lines of `room` cells, the words alone where its names would be more than
 * Claude Code takes.
 */
export function namedText(el: El, { pieces, icon, ink }: Named, room: number) {
  const drawn = inLines(pieces, icon, room)

  return fits(drawn, ({ text }) => ({ nodes: NODES, characters: text.length }), AROUND) ? namedPieces(el, drawn, ink) : [pieces.map(({ text }) => text).join('')]
}
