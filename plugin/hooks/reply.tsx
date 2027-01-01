/**
 * One of Claude's replies as the screen shows it (Doofess/better-tui#131, #132, #133): the blocks that hold a link or a
 * file's name drawn by the plugin, in the look of a tool row's, and every other by Claude Code (parts.ts says which), cell
 * for cell where it stood. Nothing lies over Claude Code's drawing.
 */
import type { Elements, RenderElement } from 'claude-code'

import type { NameInk } from './colour'
import { keeping } from './kept'
import { fits, type Size } from './limits'
import type { OwnLine } from './lines'
import { spanTrees } from './named'
import { INDENT, layoutOf, type ReplyPart } from './parts'
import { type Linking, shownReply } from './replies'
import { sizeOf, type Space, type Span, spansIn } from './spans'

/** Claude Code's bullet where it was seen, on Windows; a Mac's was not, and is likely another. */
const BULLET = '●'

/** A reply read: today's `markdown`, from which Claude Code draws it whole, and the `parts` it is drawn in, undefined where it is Claude Code's alone. */
export type Reply = { markdown: string; parts: readonly ReplyPart[] | undefined }
/** Where a reply is drawn: a window of `columns`, undefined where it was not measured, on a system whose bullet is known or not. */
export type View = { columns: number | undefined; hasBullet: boolean }

/** The characters of the replies kept, the last drawn. */
const KEPT_MAX = 1_000_000

async function readFor(text: string, linking: Linking, { columns, hasBullet }: View): Promise<Reply> {
  const { markdown, shown, blocks } = await shownReply(text, linking, columns)

  try {
    const icons = { web: linking.web, file: linking.file }
    return { markdown, parts: columns === undefined ? undefined : layoutOf({ markdown: shown, blocks: blocks() }, { columns, hasBullet, icons }) }
  } catch {
    // A guard: Claude Code then draws the reply whole, with none but the links that may be clicked.
    return { markdown, parts: undefined }
  }
}

/**
 * Reads replies, each once for as long as it is kept, as Claude Code asks for one again at each step of a scroll. `known` is
 * all that changes what is read beside the text and the view. One that failed is read anew.
 */
export function replyReader(): (text: string, linking: Linking, view: View, known: readonly unknown[]) => Promise<Reply> {
  const once = keeping<Promise<Reply>>(KEPT_MAX)
  let failed = 0

  return (text, linking, view, known) =>
    once(JSON.stringify([failed, view, known, text]), () => {
      const reply = readFor(text, linking, view)
      reply.catch(() => failed++)
      return reply
    })
}

type El = Pick<Elements['terminal'], 'Box' | 'Text' | 'Link' | 'Markdown'>
/** How the plugin's blocks look: the names' `ink`, the icons before them, and the window's `columns`. */
type Look = { ink: Partial<NameInk>; icons: Space['icons']; columns: number }

/** The boxes and the bullet around a part, and the box around them all. */
const AROUND: Size = { nodes: 8, characters: 2 }

/** A line of a block with its text's spans. */
type Drawn = { line: OwnLine; spans: readonly Span[] }

/** What a line comes to besides its spans: its Text, its boxes and its lead, or code. The Text of a paragraph or a heading is of `AROUND`. */
const aroundLine = (line: OwnLine): Size =>
  'row' in line
    ? { nodes: 1, characters: 0 }
    : 'code' in line
      ? { nodes: 2, characters: line.code.length }
      : line.lead === ''
        ? { nodes: 0, characters: 0 }
        : { nodes: 6, characters: line.lead.length }

/** What a part comes to. */
const sizesOf = (part: ReplyPart, lines: readonly Drawn[]): Size[] => [
  AROUND,
  ...(part.by === 'claude' ? [{ nodes: 1, characters: part.markdown.length }] : []),
  ...lines.flatMap(({ line, spans }) => [aroundLine(line), ...spans.map(sizeOf)]),
]

/** A line in `room` cells: a row as it was laid out; or a text, in a list beside its lead, so that its later rows stand under the lead's end. */
function lineTree(el: El, { line, spans }: Drawn, ink: Look['ink'], room: number): RenderElement {
  const { Box, Text, Markdown } = el

  if ('row' in line) {
    // Never broken again, where a character took more cells than were counted.
    return <Text wrap="truncate-end">{spanTrees(el, spans, ink)}</Text>
  }

  if ('code' in line) {
    // Code alone: it holds no link, and a reply with a tag Claude Code hides is never drawn here (parts.ts, `HIDDEN_TAG`).
    return (
      <Box marginTop={line.gap} flexDirection="column">
        <Markdown text={line.code} />
      </Box>
    )
  }

  const text = <Text>{spanTrees(el, spans, ink)}</Text>

  return line.lead === '' ? (
    text
  ) : (
    <Box flexDirection="row" marginTop={line.gap}>
      <Box width={line.lead.length} flexShrink={0}>
        <Text>{line.lead}</Text>
      </Box>
      <Box width={room - line.lead.length} flexShrink={0}>
        {text}
      </Box>
    </Box>
  )
}

/**
 * The tree of a reply in `parts`, `claudeRow` the drawing of one that is a row of Claude Code's own, the reply's first or
 * not. Undefined where it is more than Claude Code takes, which would leave out its end, and so found before any row is asked
 * for. The boxes are those that were seen to draw a reply cell for cell (agent-wiki shared/notes/claude-code/
 * 2026-12-31-replies-drawn-by-the-plugin-to-the-cell-2.1.358.md): Claude Code refuses a row of its own in a Box with a width.
 */
export async function replyTree(
  el: El,
  parts: readonly ReplyPart[],
  { ink, icons, columns }: Look,
  claudeRow: (markdown: string, isFirst: boolean) => Promise<RenderElement>,
): Promise<RenderElement | undefined> {
  const { Box, Text, Markdown } = el
  const room = columns - INDENT
  const drawn = parts.map(part => ({
    part,
    lines: part.by === 'plugin' ? part.lines.map((line): Drawn => ({ line, spans: 'row' in line ? line.row : 'code' in line ? [] : spansIn(line, { room, icons }) })) : [],
  }))

  if (!fits(drawn.flatMap(({ part, lines }) => sizesOf(part, lines)), size => size, AROUND)) {
    return undefined
  }

  const trees: RenderElement[] = []

  for (const [i, { part, lines }] of drawn.entries()) {
    const isFirst = i === 0

    if (part.by === 'plugin') {
      trees.push(
        <Box flexDirection="row" marginTop={part.gap}>
          <Box width={INDENT} flexShrink={0}>
            <Text color="text">{isFirst ? BULLET : ' '}</Text>
          </Box>
          <Box width={room} flexDirection="column">
            {lines.map(line => lineTree(el, line, ink, room))}
          </Box>
        </Box>,
      )
    } else if (part.isRow) {
      const row = await claudeRow(part.markdown, isFirst)
      trees.push(isFirst ? row : <Box paddingLeft={INDENT}>{row}</Box>)
    } else {
      trees.push(
        <Box marginTop={part.gap} paddingLeft={INDENT} flexDirection="column">
          <Markdown text={part.markdown.replace(/\r\n?/g, '\n')} />
        </Box>,
      )
    }
  }

  return <Box flexDirection="column">{trees}</Box>
}
