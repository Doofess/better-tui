/**
 * A text with names in it as the spans a Text draws (Doofess/better-tui#112, #128, #131), a plain one's (named.tsx) and a
 * reply's (reply.tsx), before a colour or an element.
 */
import type { Size } from './limits'
import type { TextLine } from './lines'
import { artifactMark, type Marks, nameIn } from './links'
import type { Icon, Piece } from './pieces'

/**
 * A stretch of a text in one look, with the `marks` Claude gave it, bold and the like: text, inline code, a link or a part of
 * one, which leads to `href`, a file that `runs`, a file's `name` alone, or the `bar` of a quote. Each has its whole look, as
 * one inside another would take on the other's.
 */
export type Span = { text: string; marks: Marks } & ({ is: 'text' | 'code' | 'runs' | 'name' | 'bar' } | { is: 'link'; href: string })

/** A piece of a plain text that no reply has: a file's name with its icon and no more, as no one knows which file it is. */
export type NameAlone = { is: 'name'; icon: Icon; text: string }

/** The marks Claude Code gives the text of a heading, by its level. */
export const headingMarks = (level: number): Marks => (level === 1 ? { bold: true, italic: true, underline: true } : { bold: true })

/** The room a line has, in cells, and what stands before a name (`labelIcon`). */
export type Space = { room: number; icons: Readonly<Record<Icon, string>> }

/**
 * What stands before and after a link's `name`. The blanks at the ends of its fill are U+00A0, as those in `icon` are: no
 * line ends at one, so a name moves to the next line whole, with its icon and the comma after it, and no filled blank stays
 * behind (2.1.358, observed: agent-wiki shared/notes/claude-code/
 * 2026-12-31-a-name-that-wraps-and-a-live-reply-drawn-by-the-plugin-2.1.358.md, section 1). The name's own blanks stay, as
 * a copied name is to be the file's. One wider than a line of `room` cells gives up what `nameIn` says, and is then
 * Claude Code's to break: it is never cut short.
 */
function endsOf(name: string, icon: string, room: number): [before: string, after: string] {
  const more = (nameIn(name, icon, room, 'link') ?? name).length - name.length

  return more > icon.length ? [`\u00A0${icon}`, '\u00A0'] : [more > 0 ? icon : '', '']
}

/** The spans that draw a piece, `around` the marks of the text it stands in. */
function spansOfPiece(piece: Piece | NameAlone, { room, icons }: Space, around: Marks): Span[] {
  if (piece.is === 'text') {
    const { is, text, code, ...marks } = piece
    return [{ is: code ? 'code' : is, text, marks: { ...around, ...marks } }]
  }

  const icon = piece.icon === undefined ? '' : icons[piece.icon]

  if (piece.is === 'name') {
    return [{ is: 'name', text: nameIn(piece.text, icon, room, 'plain') ?? piece.text, marks: around }]
  }

  if (piece.is === 'runs') {
    const { is, text, code: _code, icon: _icon, ...marks } = piece
    // A line under it would make a link of it to the eye, in a title too.
    const { underline: _underline, ...others } = around
    return [{ is, text: `${icon}${text}`, marks: { ...others, ...marks } }]
  }

  const { href, label } = piece
  // A `Link` takes no line break, so a label of two lines is two of them.
  const spans = label.flatMap(({ text, code: _code, ...marks }) =>
    text
      .split(/(\n)/)
      .filter(own => own !== '')
      .map((own): Span => ({ ...(own === '\n' ? { is: 'text' } : { is: 'link', href }), text: own, marks: { ...around, ...marks } })),
  )
  const links = spans.filter(({ is }) => is === 'link')
  // Before the name and no part of it: the name has the look it has everywhere.
  const mark = artifactMark(href) ?? ''
  const [before, after] = endsOf(label.map(({ text }) => text).join('').replaceAll('\n', ' '), icon, room - mark.length)

  return spans.flatMap((span): Span[] => [
    ...(mark !== '' && span === links[0] ? [{ is: 'text' as const, text: mark, marks: span.marks }] : []),
    { ...span, text: `${span === links[0] ? before : ''}${span.text}${span === links.at(-1) ? after : ''}` },
  ])
}

/** The spans that draw `pieces` in the lines of a Text. */
export const spansOf = (pieces: readonly (Piece | NameAlone)[], space: Space, around: Marks = {}): Span[] => pieces.flatMap(piece => spansOfPiece(piece, space, around))

/** The spans of a line of a reply's block, in `room` cells with its lead. */
export const spansIn = ({ lead, text, marks }: TextLine, { room, icons }: Space): Span[] => spansOf(text, { room: room - lead.length, icons }, marks)

/** What a span comes to as it is drawn: a link's Text, its Link and the label, any other's Text and its string. */
export const sizeOf = ({ is, text }: Span): Size => ({ nodes: is === 'link' ? 3 : 2, characters: text.length })
