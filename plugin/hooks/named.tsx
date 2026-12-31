/**
 * A plain text with the files it names (names.ts) drawn in the look of a tool row's (Doofess/better-tui#112, #128): the
 * prompt card's text, and any other the mod draws.
 */
import type { Elements } from 'claude-code'

import type { NameInk } from './colour'
import { fits } from './limits'
import { linkTree, nameIn } from './links'
import type { TextPiece } from './names'
import { shownLine } from './shown'

/** What a caller puts around the text: its boxes, and a head of a few words. */
const AROUND = { nodes: 20, characters: 100 }
/** The most nodes one piece takes: a link's Text, its Link and the label. */
const NODES = 3

/**
 * A piece as running text draws it, a name after its `icon`. The blanks at the ends of a link's fill are U+00A0, as those
 * in `icon` are: no line ends at one, so a name moves to the next line whole, with its icon and the comma after it, and no
 * filled blank stays behind (2.1.358, observed: agent-wiki shared/notes/claude-code/
 * 2026-12-31-a-name-that-wraps-and-a-live-reply-drawn-by-the-plugin-2.1.358.md, section 1). The name's own blanks stay, as
 * a copied name is to be the file's. One wider than a line of `room` cells gives up what `nameIn` says, and is then
 * Claude Code's to break: it is never cut short.
 */
function drawnText(piece: TextPiece, icon: string, room: number): string {
  if (piece.kind === 'text') {
    return piece.text
  }

  const name = shownLine(piece.text)

  return piece.kind === 'runs' ? `${icon}${name}` : (nameIn(name, icon, room, 'link') ?? name).replace(/^ | $/g, '\u00A0')
}

/**
 * The children of a Text that draw `pieces` in lines of `room` cells, each file's name after the `icon` a label has
 * (`labelIcon`). The words alone where the names would be more than Claude Code takes.
 */
export function namedText(el: Pick<Elements['terminal'], 'Text' | 'Link'>, pieces: readonly TextPiece[], icon: string, ink: Partial<NameInk>, room: number) {
  const { Text } = el

  if (!fits(pieces, piece => ({ nodes: NODES, characters: drawnText(piece, icon, room).length }), AROUND)) {
    return [pieces.map(({ text }) => text).join('')]
  }

  return pieces.map(piece => {
    const text = drawnText(piece, icon, room)

    if (piece.kind === 'link') {
      return linkTree(el, { text, href: piece.href }, ink)
    }

    // From the left, as a link is.
    return piece.kind === 'runs' ? (
      <Text color={ink.runs} dir="ltr">
        {text}
      </Text>
    ) : (
      text
    )
  })
}
