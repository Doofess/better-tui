/**
 * A quote of a reply as the rows Claude Code 2.1.358 was seen to draw one in (Doofess/better-tui#132; agent-wiki shared/
 * notes/claude-code/2026-12-31-a-name-that-wraps-and-a-live-reply-drawn-by-the-plugin-2.1.358.md, its last section): all in
 * italics behind a bar on each row. What a quote or a list in it puts before a line is a part of that line's text, so that
 * where the line goes on, on a row of its own, there is none, and no indent.
 */
import { isOtherInItem, rowsOf } from './breaks'
import type { Told } from './lines'
import type { Marks } from './links'
import { headingMarks, type Space, type Span, spansOf } from './spans'

type Block<Kind extends Told['kind']> = Extract<Told, { kind: Kind }>
/** A text of a quote, a heading's with its `marks`, and what stands before each of its lines: nothing, the bar of a quote in the quote, or an item's mark. */
type Quoted = { is: 'text' | 'bar' | 'item'; lead: string; text: Block<'paragraph'>['text']; marks?: Marks }

const BAR = '▎ '

/** The blocks seen one below the other in a quote, ` . ` tight and ` _ ` with a blank line between them. */
const IN_QUOTE: ReadonlySet<string> = new Set([
  'paragraph . list',
  'paragraph . quote',
  'paragraph . heading',
  'paragraph _ paragraph',
  'paragraph _ list',
  'heading . paragraph',
  'heading _ paragraph',
  'list . list',
  'list _ paragraph',
] satisfies `${Told['kind']} ${'.' | '_'} ${Told['kind']}`[])

/**
 * The items of a list in a quote whose marks stand after `edge`. Seen were tight ones, each of one text, with lists of `-`
 * in them; undefined for any other.
 */
function itemsIn({ first, items }: Block<'list'>, edge: string): Quoted[] | undefined {
  const quoted: Quoted[] = []

  if (first !== undefined && (first < 1 || edge !== '')) {
    return undefined
  }

  for (const [i, { blanks, blocks }] of items.entries()) {
    const [text, list, more] = blocks

    if ((i > 0 && blanks > 0) || text?.kind !== 'paragraph' || more !== undefined || (list !== undefined && (list.kind !== 'list' || list.isApart))) {
      return undefined
    }

    const lead = `${edge}${first === undefined ? '-' : `${first + i}.`} `
    const inner = list === undefined ? [] : itemsIn(list, ' '.repeat(lead.length))

    if (inner === undefined) {
      return undefined
    }

    quoted.push({ is: 'item', lead, text: text.text }, ...inner)
  }

  return quoted
}

/** The texts of a block of a quote, undefined where it was not seen in one. */
function textsIn(block: Told): Quoted[] | undefined {
  switch (block.kind) {
    case 'paragraph':
      return [{ is: 'text', lead: '', text: block.text }]
    case 'heading':
      return [{ is: 'text', lead: '', text: block.text, marks: headingMarks(block.level) }]
    case 'list':
      return itemsIn(block, '')
    case 'quote': {
      const [only, more] = block.blocks
      return only?.kind === 'paragraph' && more === undefined ? [{ is: 'bar', lead: BAR, text: only.text }] : undefined
    }
    default:
      return undefined
  }
}

/** The rows of a text in `room` cells, without the quote's own bar. */
function rowsIn({ is, lead, text, marks: ofHeading }: Quoted, { room, icons }: Space): Span[][] | undefined {
  const marks: Marks = { ...ofHeading, italic: true }
  const start: Span[] = is === 'text' ? [] : [{ is: is === 'bar' ? 'bar' : 'text', text: lead, marks }]
  const spans = spansOf(text, { room: room - lead.length, icons }, marks)
  const saidOf = (own: readonly Span[]) => own.map(span => span.text).join('')

  // An item's text over two lines, and one Claude Code draws with another blank outside a quote: neither was seen in one.
  if (is === 'item' && (saidOf(spans).includes('\n') || isOtherInItem(text))) {
    return undefined
  }

  const lines = spans.flatMap(span => span.text.split(/(?<=\n)/).flatMap((own): Span[] => [{ ...span, text: own }, ...(own.endsWith('\n') ? start : [])]))
  const rows = rowsOf([...start, ...lines], room, false)

  // A row of no more than the lead, before a word with no room beside it.
  return lead !== '' && rows?.some(row => saidOf(row) === lead.trimEnd()) ? undefined : rows
}

/** The rows that draw a quote in the `room` of a reply's text, undefined where one of them was not seen. */
export function quoteRows({ blocks }: Block<'quote'>, { room, icons }: Space): Span[][] | undefined {
  const rows: Span[][] = []

  for (const [i, block] of blocks.entries()) {
    const above = blocks[i - 1]

    if (above !== undefined && !IN_QUOTE.has(`${above.kind} ${block.isApart ? '_' : '.'} ${block.kind}`)) {
      return undefined
    }

    // A row of its bar alone, below a heading with no blank line there too.
    if (above !== undefined && (above.kind === 'heading' || block.isApart)) {
      rows.push([])
    }

    const own = textsIn(block)?.map(text => rowsIn(text, { room: room - BAR.length, icons }))

    if (own === undefined || own.includes(undefined)) {
      return undefined
    }

    rows.push(...own.flatMap(one => one ?? []))
  }

  return rows.length === 0 ? undefined : rows.map(row => [{ is: 'bar', text: BAR, marks: {} }, ...row])
}
