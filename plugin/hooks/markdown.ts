/**
 * Where the text of a reply is, among its code, HTML and links (Doofess/better-tui#65), for replies.ts, which changes
 * single places of it. Claude Code reads a reply with a parser of its own (2.1.358, read: its names are those of the
 * `marked` library), which no mod can ask, so this finds the stretches that are text for either, and passes over every
 * one the two could read differently.
 */

/**
 * A stretch of a reply that Markdown reads by itself: a paragraph, a heading, a table's cell. `at` is its place. In lines that
 * look like a table, `table` says up to which place the row's backticks pair as those of its code do (`ticksTo`), as one that
 * comes or goes past it may split the row otherwise, and where the lines are text the first `|` of each that stands as if under
 * a head (`unders`), none for a table: a `\` before it has them stay text, whatever becomes of the other lines.
 */
export type Run = { at: number; text: string; table?: { ticksTo: number; unders: number[] } }

/** A line of a reply without its end, `eol`, at its place `at`, and how many blank ones stand before it, set as it is read. */
type Line = { at: number; text: string; eol: string; blanks: number }

/** Where the cells of a table's column stand, as its delimiters say. */
export type Align = 'left' | 'center' | 'right' | undefined

/**
 * What a block is, with what stands in it, each text in it a `Text`: here its place in the reply, and in pieces.ts what is
 * drawn of it. A list has its mark (`-`, or what follows its numbers) and the `first` of its numbers, undefined with none;
 * a table's first row is its head. Code, and what else is drawn as it is written, HTML and a rule (`other`), has its own
 * lines as `source`, without the marks and the indent of what it stands in. `isApart` where a blank line parts it from the
 * block before it.
 */
export type Outline<Text = Run> = { isApart: boolean } & (
  | { kind: 'paragraph'; text: Text }
  | { kind: 'heading'; level: number; text: Text }
  | { kind: 'list'; mark: string; first: number | undefined; items: Item<Text>[] }
  | { kind: 'quote'; blocks: Outline<Text>[] }
  | { kind: 'table'; aligned: Align[]; rows: Text[][] }
  | { kind: 'code' | 'other'; source: string }
)

/** An item of a list: how many blank lines part it from the one before it, and its blocks, none in an empty one. */
export type Item<Text = Run> = { blanks: number; blocks: Outline<Text>[] }

/**
 * A block at the top level of a reply, from the `start` of its first line to the `end` of its last. Its `outline` is
 * undefined where some may read the text otherwise: what stands in it, or where it ends, up to `end`.
 */
export type TopBlock = { start: number; end: number; kind: Outline['kind']; outline: Outline | undefined }

function linesOf(reply: string): Line[] {
  const lines: Line[] = []
  let at = 0

  for (const end of reply.matchAll(/\r\n|\r|\n/g)) {
    lines.push({ at, text: reply.slice(at, end.index), eol: end[0], blanks: 0 })
    at = end.index + end[0].length
  }

  return [...lines, { at, text: reply.slice(at), eol: '', blanks: 0 }]
}

/** Past the blanks at `pos` of `text`, which is at column `column`: a tab reaches the next fourth column. */
function pastBlanks(text: string, pos: number, column: number): { pos: number; column: number } {
  let to = pos
  let at = column

  for (; text[to] === ' ' || text[to] === '\t'; to++) {
    at += text[to] === '\t' ? 4 - (at % 4) : 1
  }

  return { pos: to, column: at }
}

/** Past the marks of the quotes that `text` stands in, `most` of them, and how many they are. */
function pastQuotes(text: string, most = Number.POSITIVE_INFINITY): { pos: number; depth: number } {
  let pos = 0
  let depth = 0

  while (depth < most) {
    const mark = /^ {0,3}> ?/.exec(text.slice(pos, pos + 5))

    if (mark === null) {
      break
    }

    pos += mark[0].length
    depth++
  }

  return { pos, depth }
}

/** A code fence's first line, and three of its characters anywhere, which a fence read differently may be. */
const FENCE = /^(?:(`{3,})[^`]*|(~{3,}).*)$/
const FENCE_LIKE = /`{3}|~{3}/
/** Three backticks at the start of a line: where that holds more, less those a link takes off, it would start a fence. */
export const FENCE_START = /^[ \t]*`{3}/m
const RULE = /^(?:(?:-[ \t]*){3,}|(?:_[ \t]*){3,}|(?:\*[ \t]*){3,})$/
const HEADING = /^#{1,6}(?:[ \t]|$)/
const BULLET = /^(?:[*+-]|\d{1,9}[.)])(?=[ \t]|$)/
/** A tag, a comment or a declaration, not an address in angle brackets. */
const HTML = /^<(?![a-z][a-z\d+.-]*:[^\s<>]*>|[^\s<>@]+@[^\s<>]+>)[a-z/?!]/i
/**
 * A link's definition at the start of a paragraph: its name, where it leads, which may stand on the next line, and a title
 * or none. What goes on after that is text (`[1]: Smith et al.`).
 */
const DEFINITION =
  /^[ \t]*\[((?!\s*\])(?:\\[\s\S]|[^[\]\\])+)\]:[ \t]*(?:(?:\r\n|\r|\n)[ \t]*)?(?:<(.*?)>|([^<\s]\S*))(?:(?:[ \t]+|[ \t]*(?:\r\n|\r|\n)[ \t]*)(?:"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\((?:\\[\s\S]|[^()\\])*\)))?[ \t]*(?:\r\n|\r|\n|$)/
/** The line under a table's head. */
const DELIMITERS = /^\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/
const BLANK_LINE = /^[ \t]*$/
/** The deepest list read: each level reads its line anew, and no reply nests so far. */
const NESTED_MAX = 50

/** The HTML that goes on past a blank line, by its start, and where it ends; any other ends at the first blank line. */
const LONG_HTML = [
  [/^<pre(?=[\s>]|$)/i, /<\/pre>/i],
  [/^<script(?=[\s>]|$)/i, /<\/script>/i],
  [/^<style(?=[\s>]|$)/i, /<\/style>/i],
  [/^<textarea(?=[\s>]|$)/i, /<\/textarea>/i],
  [/^<!--/, /-->/],
  [/^<\?/, /\?>/],
  [/^<!\[CDATA\[/, /\]\]>/],
  [/^<![a-z]/i, />/],
] as const

/** The tags that start HTML wherever they start a line; any other does so alone on its line, and is text's in a paragraph. */
const BLOCK_TAG =
  /^<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|meta|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?=[\s/>]|$)/i
const LONE_TAG = /^<\/?[a-z][a-z\d-]*(?:\s[^<>]*)?>[ \t]*$/i

/** The start of HTML that goes on past a blank line (`LONG_HTML`), anywhere in a text. */
export const LONG_TAG = /<(?:[!?]|(?:pre|script|style|textarea)(?=[\s>]|$))/i

export const startsBlock = (rest: string): boolean => rest.startsWith('>') || FENCE.test(rest) || RULE.test(rest) || HEADING.test(rest) || BULLET.test(rest) || HTML.test(rest)

/** A link definition anywhere in a reply: brackets with no address may then be a link. */
const DEFINITIONS =/^[ \t>]*(?:(?:[*+-]|\d{1,9}[.)])[ \t]+)*\[(?:\\.|[^[\]\\])+\]:/m

/**
 * A table's row: its `cells`, each its own run, the place up to which its backticks pair as its code's (`Run`), and whether it
 * `isUnsure` how Claude Code splits it.
 */
type Row = { cells: Run[]; ticksTo: number; isUnsure: boolean }

/** One below a table's head, its `text` and where that starts. */
type RowBelow = Row & { at: number; text: string }

/**
 * The row `text` of a table as Claude Code splits it (2.1.358, observed: agent-wiki shared/notes/claude-code/
 * 2027-01-01-pipes-in-a-reply-table-cells-2.1.358.md): a `|` ends a cell, but not `\|`, nor one between two runs of as many
 * backticks, which pair over the whole row, behind a `\` too. Every reader of cells goes by this one. Not sure are a run with no
 * end, one behind a `\` whose end has none before it or that is longer than the one backtick, and a `|` after three `\`.
 */
function rowOf(at: number, text: string): Row {
  // Where the next run of each length ends, looked for from the last on, and by its place where the one that ends a run does.
  const next = new Map<number, number>()
  const ends = new Map<number, number>()

  for (const { 0: run, index } of [...text.matchAll(/`+/g)].reverse()) {
    const end = next.get(run.length)

    if (end !== undefined) {
      ends.set(index, end)
    }

    next.set(run.length, index + run.length)
  }

  const spans: { from: number; to: number }[] = []
  const marks = /\\[^`]|`+|\|/g
  let from = 0
  // Where the mark before ends: a `\` right behind it is no half of `\\`.
  let past = 0
  let ticksTo = Number.POSITIVE_INFINITY

  for (let found = marks.exec(text); found !== null; found = marks.exec(text)) {
    const { 0: mark, index } = found

    if (mark === '|') {
      spans.push({ from, to: index })
      from = index + 1
    } else if (mark.startsWith('`')) {
      const end = ends.get(index)
      const isEscaped = index > past && text[index - 1] === '\\'

      // Behind a `\` it starts no code, which then starts at its end: from there on the pairs are not those of the code.
      if (end === undefined || (isEscaped && (mark.length > 1 || text[end - 2] !== '\\'))) {
        ticksTo = Math.min(ticksTo, at + index)
      }

      marks.lastIndex = end ?? marks.lastIndex
    }

    past = marks.lastIndex
  }

  const isUnsure = ticksTo < Number.POSITIVE_INFINITY || /\\{3}\|/.test(text)

  spans.push({ from, to: text.length })

  const cells = spans
    .map(({ from, to }): Run => ({ at: at + from, text: text.slice(from, to), table: { ticksTo, unders: [] } }))
    // What stands before a row's first `|` and after its last is no cell.
    .filter((cell, i) => (i > 0 && i < spans.length - 1) || !BLANK_LINE.test(cell.text))

  return { cells, ticksTo, isUnsure }
}

/** Whether the backticks of `text` pair in it, as its code's do. */
export const hasEnds = (text: string): boolean => rowOf(0, text).ticksTo === Number.POSITIVE_INFINITY

/** How many columns a row needs: as many as its cells, blank ones at its end aside. */
const columnsOf = ({ cells }: Row): number => cells.findLastIndex(({ text }) => !BLANK_LINE.test(text)) + 1

/**
 * The cells of a row under a head of `count`, blank ones past these left out. Undefined where one past them is not blank: for
 * Claude Code the whole is no table then (observed, as above).
 */
const cellsUnder = (count: number, row: Row): Run[] | undefined => (columnsOf(row) <= count ? row.cells.slice(0, count) : undefined)

/** A link's definition: its place and its own text, its name (`definitionName`) and where it leads. */
type Definition = Run & { name: string; address: string }

/**
 * A reply's `runs`, its link `definitions`, the lines that are surely `code`: in a fence, indented, or in HTML, and what is
 * `guarded`: text that may end elsewhere for some, a quote in a list, as one run whose lines may be `runs` too, and the cells of
 * what looks like a table where that is a text no one can read. `tops` are its blocks as they stand in one another, and
 * `tables` the rows of each table in no quote, its head first, one in a block that is in doubt too, and one that may be text.
 */
export type Blocks = { runs: Run[]; definitions: Definition[]; code: Run[]; guarded: Run[]; tops: TopBlock[]; tables: Run[][][] }

/** A heading's text, its marks before and after it left out. */
function headingRun(at: number, text: string): Run {
  const start = /^#*[ \t]*/.exec(text)?.[0].length ?? 0
  const own = text.slice(start).trimEnd()
  const bare = own.replace(/#+$/, '')

  return { at: at + start, text: bare === '' || /[ \t]$/.test(bare) ? bare.trimEnd() : own }
}

/** How each column of a table is aligned, by the row under its head. */
const alignedBy = (delimiters: string): Align[] =>
  rowOf(0, delimiters).cells.map(({ text }) => {
    const [isFromLeft, isFromRight] = [text.trim().startsWith(':'), text.trim().endsWith(':')]
    return isFromLeft && isFromRight ? 'center' : isFromRight ? 'right' : isFromLeft ? 'left' : undefined
  })

/**
 * The top blocks of a reply, noted line by line as `blocksOf` finds them, and what of it is in doubt: of the blocks that
 * such a stretch touches one is made, with no outline.
 */
class TopBlocks {
  private readonly tops: { start: number; end: number; outline: Outline }[] = []
  private readonly doubts: { start: number; end: number; next: number }[] = []
  private readonly reply: string

  constructor(reply: string) {
    this.reply = reply
  }

  /** Adds `block`, on the lines from `first` to `last`, to the blocks it stands in, `around`, or as a top block. */
  add(block: Outline, around: Outline[] | undefined, first: Line, last = first) {
    if (around === undefined) {
      this.tops.push({ start: first.at, end: last.at + last.text.length, outline: block })
    } else {
      block.isApart &&= around.length > 0
      around.push(block)
      this.reach(last)
    }
  }

  /** The last top block goes on to the end of `line`. */
  reach(line: Line) {
    const top = this.tops.at(-1)

    if (top !== undefined) {
      top.end = Math.max(top.end, line.at + line.text.length)
    }
  }

  last(): Outline | undefined {
    return this.tops.at(-1)?.outline
  }

  /**
   * The lines from `first` to `last` may be read otherwise, and so the last top block too, unless `first` starts a block of
   * its own for all: at the left edge after a blank line, with nothing open before it (`isOpen`).
   */
  doubt(first: Line, last: Line, isOpen: boolean) {
    const isOwn = !isOpen && first.blanks > 0 && /^\S/.test(first.text)
    const end = last.at + last.text.length
    const doubt = { start: isOwn ? first.at : Math.min(first.at, this.tops.at(-1)?.start ?? first.at), end, next: end + last.eol.length }

    // One that begins where the last ends goes on with it.
    for (let last = this.doubts.at(-1); last !== undefined && last.next >= doubt.start; last = this.doubts.at(-1)) {
      doubt.start = Math.min(doubt.start, last.start)
      this.doubts.pop()
    }

    this.doubts.push(doubt)
  }

  read(): TopBlock[] {
    const stretches = [...this.tops, ...this.doubts.map(doubt => ({ ...doubt, outline: undefined }))].sort((a, b) => a.start - b.start)
    // Those that touch, as one, and with one in doubt what may go on with it: the next line, and after a blank one, where it
    // is a list, another item or text further in.
    const joined: { start: number; end: number; outlines: (Outline | undefined)[] }[] = []

    for (const { start, end, outline } of stretches) {
      const last = joined.at(-1)
      const mayGoOn = outline?.isApart === false || outline?.kind === 'list' || /[ \t]/.test(this.reply.charAt(start))

      if (last === undefined || (start >= last.end && !(mayGoOn && last.outlines.includes(undefined)))) {
        joined.push({ start, end, outlines: [outline] })
      } else {
        last.end = Math.max(last.end, end)
        last.outlines.push(outline)
      }
    }

    return joined.map(({ start, end, outlines }) => {
      const [outline, other] = outlines.flatMap(one => one ?? [])
      return { start, end, kind: outline === undefined || other !== undefined ? 'other' : outline.kind, outline: outlines.length === 1 ? outline : undefined }
    })
  }
}

/** What a line of a quote in a list opens with, before its text: its own marks, and those of a list or a heading in it. */
const LISTED_MARKS = /^(?:>[ \t]?|(?:[*+-]|\d{1,9}[.)])[ \t]{1,4}(?=\S)|#{1,6}[ \t]+(?=\S)| {1,3}(?=\S))+/

/**
 * The blocks of `reply`. Its runs are its text, without fenced and indented code, HTML, link definitions and quotes in
 * lists (`guarded`). A paragraph's run holds blanks for the quote marks and the indent its later lines start with. They end early
 * where a fence may be open for Claude Code and closed here, or the other way round: from there code and text could be
 * swapped. All that is passed over so, or is not sure to be read as here, is in doubt in `tops` too.
 */
export function blocksOf(reply: string): Blocks {
  const runs: Run[] = []
  const definitions: Definition[] = []
  const code: Run[] = []
  const guarded: Run[] = []
  const noted = new TopBlocks(reply)
  const lines = linesOf(reply)
  const tables: Run[][][] = []
  const blocks = (): Blocks => ({ runs, definitions, code, guarded, tops: noted.read(), tables })
  // The quotes a line stands in, and the column each list item around it starts its text at.
  let quotes = 0
  let items: number[] = []
  // Whether the last line was a list item's mark alone, whether it was blank, and whether the list around may be none.
  let isBare = false
  let isAfterBlank = false
  let isDoubtful = false
  let fence: string | undefined
  // The end of what is being passed over, and whether that is HTML.
  let skipTo: RegExp | undefined
  let isHtml = false
  // Its lines from where their text starts, each `isOdd` that some may read with blanks of its own, or as another block's.
  let paragraph: { line: Line; from: number; isOdd: boolean }[] = []
  let isTable = false
  // The cells in the paragraph read whose lines look like a table's and are none, and the line the last such end before.
  let likeTable: { cells: Run[]; unders: number[] } | undefined
  let likeTableTo = 0
  // The paragraph of a quote in a list, or of an item after one, while its lines go on, and the columns such items start at.
  let listed: Run | undefined
  let outer: number[] = []
  // The fence open in such a quote: its first marks, what a line in it starts with, and how far in its item's text starts.
  let listedFence: { mark: string; quoted: RegExp; base: number } | undefined

  // For the outline: the blocks of each quote open and of each item in `items`, those the paragraph or table read stands
  // in, the table's rows, the code or HTML whose lines go on, the last such code that is so by its indent, and the line that
  // `isDoubtful` starts with.
  const inQuotes: Outline[][] = []
  const inItems: Outline[][] = []
  let home: Outline[] | undefined
  let rows: Run[][] = []
  let written: { block: { source: string }; line: number } | undefined
  let indented: { source: string } | undefined
  let doubtful: Line | undefined

  /** The blocks that what stands here is one of, undefined at the top level. */
  const around = () => inItems[items.length - 1] ?? inQuotes[quotes - 1]

  /** The lines from `first` to `last` may be read otherwise. */
  const doubt = (first: Line, last = first) => noted.doubt(first, last, fence !== undefined || skipTo !== undefined || listedFence !== undefined)

  /** The last of the first `count` lines that holds anything. */
  const lastOf = (count: number) => lines.findLast(({ text }, nth) => nth < count && !BLANK_LINE.test(text))

  /** Ends what `isDoubtful` says before line `nth`. */
  const endDoubt = (nth: number) => {
    if (doubtful !== undefined) {
      doubt(doubtful, lastOf(nth))
    }

    doubtful = undefined
    isDoubtful = false
  }

  /** Ends the reading at `line`: the rest of the reply may be read otherwise. */
  const unread = (line: Line): Blocks => {
    const first = doubtful ?? paragraph[0]?.line ?? line
    noteParagraph()
    doubt(first, lastOf(lines.length))
    return blocks()
  }

  /** What `line` holds past `pos`, without the indent of the item it stands in. */
  const ownText = ({ text }: Line, pos: number): string => {
    const base = pos + (items.at(-1) ?? 0)
    let from = pos

    while (from < base && text[from] === ' ') {
      from++
    }

    return text.slice(from)
  }

  /** Notes code or HTML that starts on `line`, its text from `pos` on, `nth` of the reply's lines. */
  const noteWritten = (kind: 'code' | 'other', line: Line, pos: number, nth: number) => {
    const block = { kind, isApart: line.blanks > 0, source: ownText(line, pos) }
    noted.add(block, around(), line)
    written = { block, line: nth }
  }

  /** Adds `line` to it, with the blank ones passed since. */
  const goOn = (line: Line, pos: number, nth: number) => {
    if (written !== undefined) {
      written.block.source += `${'\n'.repeat(nth - written.line)}${ownText(line, pos)}`
      written.line = nth
      noted.reach(line)
    }
  }

  /** Notes the paragraph read, or the heading of `level` it is by the line under it. */
  const noteParagraph = (level = 0) => {
    const [first, last] = [paragraph[0], paragraph.at(-1)]

    if (first === undefined || last === undefined) {
      return
    }

    const text = { at: first.line.at + first.from, text: joined(paragraph) }
    const isApart = first.line.blanks > 0
    noted.add(level === 0 ? { kind: 'paragraph', isApart, text } : { kind: 'heading', isApart, level, text }, home, first.line, last.line)

    for (const { line } of paragraph.filter(({ isOdd }) => isOdd)) {
      doubt(line)
    }
  }

  /**
   * Ends the lines that look like a table's in the paragraph read, `text`, undefined for one passed over. One no one can read,
   * as with a backtick that has no end, has its cells `guarded`: a link there to a file that runs is a link for Claude Code.
   */
  const endLikeTable = (text?: string) => {
    if (likeTable !== undefined && (text === undefined || FENCE_START.test(text) || partsOf(text) === undefined)) {
      for (const cell of likeTable.cells) {
        guarded.push({ ...cell, table: { ticksTo: 0, unders: likeTable.unders } })
      }
    }

    likeTable = undefined
  }

  /** Passes over the paragraph read, which some may read otherwise. */
  const drop = () => {
    endLikeTable()
    noteParagraph()

    for (const { line } of paragraph) {
      doubt(line)
    }

    paragraph = []
  }

  /** Notes an item that starts on `line` with `mark`, in the list before it where that is one of the same mark. */
  const noteItem = (line: Line, mark: string) => {
    const siblings = around()
    const list = siblings === undefined ? noted.last() : siblings.at(-1)
    const own: Outline[] = []
    const kind = mark.slice(-1)

    if (list?.kind === 'list' && list.mark === kind) {
      list.items.push({ blanks: line.blanks, blocks: own })
      noted.reach(line)
    } else {
      noted.add({ kind: 'list', isApart: line.blanks > 0, mark: kind, first: mark.length > 1 ? Number.parseInt(mark, 10) : undefined, items: [{ blanks: 0, blocks: own }] }, siblings, line)
    }

    inItems[items.length] = own
  }

  /** Whether `rest`, a quote in a list, is a fence's first line, which it then opens. */
  const opensListed = (rest: string): boolean => {
    const [, marks = '', held = ''] = /^((?:> {0,4})+)(.*)$/.exec(rest) ?? []
    const [, ticks, tildes] = FENCE.exec(held) ?? []
    const [mark, base] = [ticks ?? tildes, items.at(-1)]

    if (mark === undefined || base === undefined || isDoubtful) {
      return false
    }

    listedFence = { mark, quoted: new RegExp(`^${marks.replace(/ +/g, '').split('').join(' {0,4}')}(.*)$`), base }
    return true
  }

  /** Starts such a paragraph at `at` of `line`, past the marks it opens with, unless it goes on from the line before or is code or HTML. */
  const guard = (line: Line, at: number) => {
    const from = at + (LISTED_MARKS.exec(line.text.slice(at))?.[0].length ?? 0)
    const rest = line.text.slice(from)

    if (listed === undefined && !/^[ \t]|^$/.test(rest) && !HTML.test(rest)) {
      listed = { at: line.at + from, text: `${rest}${line.eol}` }
      guarded.push(listed)
    }
  }

  const joined = (lines: typeof paragraph) => lines.map(({ line, from }, i) => `${i === 0 ? '' : ' '.repeat(from)}${line.text.slice(from)}${line.eol}`).join('')

  const flush = (level = 0) => {
    const [first] = paragraph

    if (first !== undefined) {
      noteParagraph(level)
      let text = joined(paragraph)
      let at = first.line.at + first.from

      // Definitions stand at a paragraph's start alone, one after another.
      for (let found = DEFINITION.exec(text); found !== null; found = DEFINITION.exec(text)) {
        const [whole, label = '', wrapped, bare] = found
        const start = whole.indexOf('[')
        definitions.push({ at: at + start, text: whole.slice(start), name: definitionName(label), address: unescaped(wrapped ?? bare ?? '') })
        at += whole.length
        text = text.slice(whole.length)
      }

      if (text !== '') {
        const ticksTo = likeTable?.cells.reduce((least, { table }) => Math.min(least, table?.ticksTo ?? least), Number.POSITIVE_INFINITY)
        runs.push(ticksTo === undefined ? { at, text } : { at, text, table: { ticksTo, unders: likeTable?.unders ?? [] } })
      }

      endLikeTable(text)
    }

    paragraph = []
    isTable = false
  }

  /** The rows below line `nth`, the one under a table's head, and the line they end before: as `isTable` has them below. */
  const rowsBelow = (nth: number): { rows: RowBelow[]; end: number } => {
    const below: RowBelow[] = []
    let end = nth + 1

    for (let line = lines[end]; line !== undefined; line = lines[end]) {
      const { pos, depth } = pastQuotes(line.text)
      const { pos: from, column } = pastBlanks(line.text, pos, 0)
      const text = line.text.slice(from)

      if (text === '' || depth !== quotes || column - (items.at(-1) ?? 0) >= 4 || startsBlock(text)) {
        break
      }

      below.push({ ...rowOf(line.at + from, text), at: line.at + from, text })
      end++
    }

    return { rows: below, end }
  }

  /**
   * The rows by which lines that look like a table and are none for Claude Code may be one after all, its `head` and those
   * `below` under a row of `count` cells: where it is not sure how one is split, or where a row of them may be another's head.
   * What a row has past the head's cells is one with its last. Undefined where they are surely none, as all of them are with a
   * `\` at `under`, the first `|` under the head.
   */
  const mayBeRows = (head: Row, count: number, below: RowBelow[], under: number): Run[][] | undefined => {
    const isHeadUnsure = head.cells.length > count && cellsUnder(count, head) !== undefined

    if (isHeadUnsure || [head, ...below].some(({ isUnsure }) => isUnsure)) {
      return [head, ...below].map(row => inColumns(row, count).map(cell => ({ ...cell, table: { ticksTo: row.ticksTo, unders: [under] } })))
    }

    /** How many cells the row above one of `below` has: of the first that is the one under the head. */
    const above = (i: number) => (i === 0 ? count : (below[i - 1]?.cells.length ?? 0))
    const inner = below.findIndex(({ text }, i) => text.includes('|') && DELIMITERS.test(text) && alignedBy(text).length === above(i))

    return inner < 0 ? undefined : below.slice(Math.max(0, inner - 1)).map(row => inColumns(row, above(inner)))
  }

  /** The first `|` of each row `below` one of `count` cells that stands as if under a head, and with that one and the rows under it is surely no table. */
  const undersOf = (count: number, below: RowBelow[]): number[] => {
    const unders: number[] = []
    // How many columns the rows under it need.
    let most = 0

    for (const [i, row] of [...below.entries()].reverse()) {
      const columns = row.text.includes('|') && DELIMITERS.test(row.text) ? alignedBy(row.text).length : undefined

      if (columns !== undefined && (most > columns || (below[i - 1]?.cells.length ?? count) !== columns)) {
        unders.push(row.at + row.text.indexOf('|'))
      }

      most = Math.max(most, columnsOf(row))
    }

    return unders
  }

  /** The cells of a row, what it has past `count` of them one with the last. */
  const inColumns = ({ cells }: Row, count: number): Run[] => {
    const [last, end] = [cells[count - 1], cells.at(-1)]
    return last === undefined || end === undefined ? cells : [...cells.slice(0, count - 1), { ...last, text: reply.slice(last.at, end.at + end.text.length) }]
  }

  let blanks = 0

  for (const [nth, line] of lines.entries()) {
    const { text } = line

    if (listed !== undefined) {
      const from = /^[ \t]*(?:>[ \t]*)*/.exec(text)?.[0].length ?? 0

      if (from === text.length || startsBlock(text.slice(from))) {
        listed = undefined
      } else {
        listed.text += `${' '.repeat(from)}${text.slice(from)}${line.eol}`
        doubt(line)
      }
    }

    // Inside a fence or HTML a `>` past its own quotes is part of it.
    const { pos, depth } = pastQuotes(text, fence === undefined && listedFence === undefined && skipTo === undefined ? undefined : quotes)
    let { pos: at, column } = pastBlanks(text, pos, 0)
    const isBlank = at === text.length
    line.blanks = blanks
    blanks = isBlank ? blanks + 1 : 0

    if (listedFence !== undefined) {
      doubt(line)
      const { mark, quoted, base } = listedFence
      const held = depth === quotes && column >= base && column - base < 4 ? quoted.exec(text.slice(at))?.[1] : undefined

      // Its quote ends first: so does the fence for some, and goes on for others.
      if (held === undefined) {
        return unread(line)
      }

      code.push(line)
      const [, end] = /^ {0,4}(`{3,}|~{3,}) *$/.exec(held) ?? []
      listedFence = end?.startsWith(mark) ? undefined : listedFence
      continue
    }

    // A paragraph goes on without its quote's marks, unless another block starts.
    if (depth !== quotes && (depth > quotes || paragraph.length === 0 || isBlank || (column < 4 && startsBlock(text.slice(at))))) {
      flush()

      if (fence !== undefined || (skipTo !== undefined && skipTo !== BLANK_LINE)) {
        return unread(line)
      }

      // HTML in a quote is over with its marks for some.
      if (skipTo !== undefined && !isBlank) {
        doubt(line)
      }

      if (quotes === 0) {
        const mark = pastBlanks(text, 0, 0).column
        outer = [...outer, ...items].filter(item => item <= mark)
      }

      items = []

      // As far in as an item before it, a quote is that one's.
      if (depth > 0 && outer.length > 0) {
        doubt(line)
      }

      for (quotes = Math.min(quotes, depth); quotes < depth; quotes++) {
        const inQuote: Outline[] = []
        noted.add({ kind: 'quote', isApart: line.blanks > 0, blocks: inQuote }, around(), line)
        inQuotes[quotes] = inQuote
      }
    }

    // Left of an item's text it is over, but for a paragraph that goes on.
    if (depth === 0 && !isBlank && (paragraph.length === 0 || startsBlock(text.slice(at)))) {
      outer = outer.filter(item => item <= column)
    }

    // The item's own text after the quote in it, where no list is known any more.
    if (depth === 0 && !isBlank && outer.length > 0) {
      doubt(line)
    }

    if (fence !== undefined) {
      const base = items.at(-1) ?? 0
      const rest = text.slice(at)

      // Code left of its list item's text: the fence ends there for some, and goes on for others.
      if (!isBlank && column < base) {
        return unread(line)
      }

      code.push(line)
      goOn(line, pos, nth)

      if (rest.startsWith(fence) && column - base < 4 && /^[`~]+[ \t]*$/.test(rest)) {
        const marks = rest.trimEnd()

        if (marks !== marks.charAt(0).repeat(marks.length) || rest.includes('\t')) {
          return unread(line)
        }

        fence = undefined
      }

      continue
    }

    if (skipTo !== undefined) {
      // Left of its item's text the HTML is over for some.
      if (!isBlank && column < (items.at(-1) ?? 0)) {
        doubt(line)
      }

      while (!isBlank && column < (items.at(-1) ?? 0)) {
        items.pop()
      }

      if (isHtml) {
        code.push(line)
      }

      if (!isHtml && !isBlank) {
        doubt(line)
      } else if (!(isBlank && skipTo === BLANK_LINE)) {
        goOn(line, pos, nth)
      }

      if (skipTo.test(text.slice(pos))) {
        skipTo = undefined
        isHtml = false
      } else if (skipTo === BLANK_LINE && !isHtml && column - (items.at(-1) ?? 0) < 4 && opensListed(text.slice(at))) {
        continue
      } else if (skipTo === BLANK_LINE && (FENCE_LIKE.test(text) || LONG_TAG.test(text))) {
        return unread(line)
      } else if (skipTo === BLANK_LINE && !isHtml && text.startsWith('>', at)) {
        // Another paragraph of a quote in a list whose first came after the item's own text.
        guard(line, at)
      }

      continue
    }

    if (isBlank) {
      flush()

      // An item with nothing on its first line ends at a blank one.
      if (isBare) {
        items.pop()
        isBare = false
      }

      isAfterBlank = true
      continue
    }

    // What an item holds from the line under its mark on: some draw it there, and not beside the mark.
    if (isBare && depth === quotes && column >= (items.at(-1) ?? 0)) {
      doubt(line)
    }

    isBare = false
    const isFirst = isAfterBlank
    isAfterBlank = false
    const head = paragraph.at(-1)

    if (head !== undefined && nth >= likeTableTo && depth === quotes && column >= (items.at(-1) ?? 0) && text.includes('|', at) && DELIMITERS.test(text.slice(at))) {
      const own = rowOf(head.line.at + head.from, head.line.text.slice(head.from))
      const aligned = alignedBy(text.slice(at))
      const { rows: below, end } = rowsBelow(nth)
      // No table where a text goes on over it: that of a quote in a list, and one whose next line is as far in as code, which
      // the outline has as a table all the same. Right below an item, left of its text, a table may be the item's text too: it
      // is among these, as names with no icon are less to lose than the end of each row.
      const mayBeCut = quotes === 0 && listed === undefined && column - (items.at(-1) ?? 0) < 4

      if (own.cells.length === aligned.length && below.every(row => cellsUnder(aligned.length, row) !== undefined)) {
        paragraph.pop()
        flush()
        runs.push(...own.cells)
        isTable = true
        rows = [own.cells]

        if (mayBeCut) {
          tables.push(rows)
        }

        // `- |` is an item for some.
        if (head.isOdd || BULLET.test(text.slice(at))) {
          doubt(head.line, line)
        }

        noted.add({ kind: 'table', isApart: head.line.blanks > 0, aligned, rows }, home, head.line, line)

        if ([own, ...below].some(({ isUnsure }) => isUnsure)) {
          doubt(head.line, lines[end - 1])
        }

        continue
      }

      // With another number of cells under the head, or more in any row, all of it is text, which goes on below.
      const under = line.at + text.indexOf('|', at)
      const rowsOfText = mayBeCut ? mayBeRows(own, aligned.length, below, under) : undefined
      likeTable ??= { cells: [], unders: [] }
      // The last row of other such lines may be the head of these.
      const past = likeTable.cells.at(-1)?.at ?? -1

      for (const cell of [own, ...below].flatMap(({ cells }) => cells)) {
        if (cell.at > past) {
          likeTable.cells.push(cell)
        }
      }

      for (const place of [under, ...undersOf(aligned.length, below)]) {
        likeTable.unders.push(place)
      }

      likeTableTo = end

      if (rowsOfText !== undefined) {
        tables.push(rowsOfText)
      }

      if (BULLET.test(text.slice(at))) {
        doubt(paragraph[0]?.line ?? head.line, line)
      }
    }

    let isMarked = false

    // Each turn takes one list item's mark off the line.
    for (;;) {
      const rest = text.slice(at)
      const isBlock = startsBlock(rest)
      const before = items.length

      // A line left of an item's text ends the item, but one that goes on with its paragraph.
      while (column < (items.at(-1) ?? 0) && (isBlock || (paragraph.length === 0 && !isTable))) {
        items.pop()
      }

      if (items.length === 0 && isFirst) {
        endDoubt(nth)
      }

      const isFarIn = column - (isDoubtful && !isMarked ? 0 : (items.at(-1) ?? 0)) >= 4

      if (isDoubtful && /^=+[ \t]*$/.test(rest)) {
        flush()
        break
      }

      // Indented code, a quote in a list, or in a paragraph what would start a block further left.
      if ((isFarIn && (paragraph.length === 0 || isBlock)) || rest.startsWith('>')) {
        const isListed = rest.startsWith('>') && items.length > 0 && !isFarIn

        if (paragraph.length > 0) {
          const [first] = paragraph

          if (isListed && first !== undefined) {
            const own = joined(paragraph)
            guarded.push({ at: first.line.at + first.from, text: own })
            endLikeTable(own)
          }

          drop()
          doubt(line)
          skipTo = BLANK_LINE
        }

        flush()

        if (isListed && opensListed(rest)) {
          doubt(line)
          break
        }

        if (FENCE_LIKE.test(rest)) {
          return unread(line)
        }

        // After a quote in it an item's own text goes on, where no list is known any more.
        const base = outer.at(-1)
        const isOfItem = depth === 0 && items.length === 0 && base !== undefined && column - base < 4

        if (isListed || isOfItem) {
          guard(line, at)
        }

        // How far in a list code starts is not sure.
        if (skipTo === undefined && items.length === 0 && !isDoubtful && !isOfItem && !rest.startsWith('>')) {
          code.push(line)
          const siblings = around()

          // Lines of it with nothing but blank ones between them are one block.
          if (written !== undefined && (siblings === undefined ? noted.last() : siblings.at(-1)) === written.block && indented === written.block) {
            goOn(line, pos, nth)
          } else {
            noteWritten('code', line, pos, nth)
            indented = written?.block
          }
        } else {
          doubt(line)
        }

        break
      }

      if (paragraph.length > 0 && !isFarIn && items.length === before && column >= (items.at(-1) ?? 0) && depth === quotes) {
        // The line under a heading's text.
        if (/^(?:=+|-+)[ \t]*$/.test(rest)) {
          // Under an address in angle brackets it is a rule for some.
          if (paragraph.some(({ line: held, from }) => held.text.startsWith('<', from))) {
            drop()
            doubt(line)
          }

          flush(rest.startsWith('=') ? 1 : 2)
          noted.reach(line)
          break
        }

        // A list that starts empty, or not at 1, ends a paragraph for some and is part of it for others: what the
        // paragraph leaves open could then end after it, and what is as far in as code be code.
        if (/^(?:(?!1[.)])\d|(?:[*+-]|\d+[.)])[ \t]*$)/.test(rest) && isBlock) {
          if (partsOf(paragraph.map(({ line: held, from }) => held.text.slice(from)).join('\n')) === undefined) {
            return unread(line)
          }

          doubtful ??= paragraph[0]?.line ?? line
          doubt(doubtful)
          isDoubtful = true
        }
      }

      const opened = FENCE.exec(rest)

      if (opened !== null) {
        // Beside an item's mark that is text for some, it opens none for them.
        if (isDoubtful && isMarked) {
          return unread(line)
        }

        flush()
        noteWritten('code', line, isMarked ? at : pos, nth)
        fence = opened[1] ?? opened[2]
        break
      }

      if (RULE.test(rest)) {
        flush()
        noteWritten('other', line, isMarked ? at : pos, nth)
        break
      }

      if (HEADING.test(rest)) {
        flush()
        runs.push({ at: line.at + at, text: rest })
        noted.add({ kind: 'heading', isApart: line.blanks > 0, level: /^#+/.exec(rest)?.[0].length ?? 1, text: headingRun(line.at + at, rest) }, around(), line)
        break
      }

      const bullet = BULLET.exec(rest)?.[0].length

      if (bullet !== undefined) {
        flush()
        const after = pastBlanks(text, at + bullet, column + bullet)
        const gap = after.column - column - bullet
        const isEmpty = after.pos === text.length
        noteItem(line, rest.slice(0, bullet))
        items.push(column + bullet + (isEmpty || gap > 4 ? 1 : gap))

        if (items.length > NESTED_MAX) {
          return unread(line)
        }

        if (isEmpty) {
          isBare = true
          break
        }

        const blanks = text.slice(at + bullet, after.pos)

        // After a tab some keep blanks of the text.
        if (blanks.includes('\t')) {
          doubt(line)
        }

        // A tab beside another blank: what follows is indented code for some, text for others.
        if (blanks.includes('\t') && blanks !== '\t') {
          if (FENCE_LIKE.test(rest) || LONG_TAG.test(rest)) {
            return unread(line)
          }

          skipTo = BLANK_LINE
          break
        }

        at = after.pos
        column = after.column
        isMarked = true
        continue
      }

      if (HTML.test(rest)) {
        flush()
        const end = LONG_HTML.find(([from]) => from.test(rest))?.[1]
        const isOpen = end !== undefined && !end.test(rest)

        // A tag the line does not end, or longer HTML in a quote, a list or another tag: where it ends is not sure.
        if (!/>|^<[!?]/.test(rest) || (isOpen && (quotes > 0 || items.length > 0)) || (end === undefined && LONG_TAG.test(rest))) {
          return unread(line)
        }

        // Text for some, and that of the paragraph or the table right before it. And after a comment in an item some read
        // the next line as the item's, wherever it starts.
        if (end === undefined ? !BLOCK_TAG.test(rest) && ((!isMarked && line.blanks === 0) || !LONE_TAG.test(rest)) : items.length > 0) {
          doubt(line)
        }

        noteWritten('other', line, isMarked ? at : pos, nth)

        skipTo = end === undefined ? BLANK_LINE : isOpen ? end : undefined
        isHtml = skipTo !== undefined
        break
      }

      if (isTable) {
        const row = rowOf(line.at + at, rest)
        const fitting = cellsUnder(rows[0]?.length ?? 0, row)

        // A guard: one with more was looked for before the table was taken for one (`rowsBelow`), and none is left out here.
        if (fitting === undefined) {
          doubt(line)
        }

        const cells = fitting ?? row.cells
        runs.push(...cells)
        rows.push(cells)
        noted.reach(line)

        if (depth !== quotes || column < (items.at(-1) ?? 0)) {
          doubt(line)
        }

        break
      }

      // Left of its list item's text, an address in angle brackets, or a line as far in as code: it ends the item for
      // some, and goes on with it for others.
      if (column < (items.at(-1) ?? 0) && (rest.startsWith('<') || column - (items.filter(item => item <= column).at(-1) ?? 0) >= 4)) {
        flush()

        if (FENCE_LIKE.test(rest) || LONG_TAG.test(rest)) {
          return unread(line)
        }

        doubt(line)
        skipTo = BLANK_LINE
        break
      }

      const base = items.at(-1) ?? 0

      if (paragraph.length === 0) {
        home = around()
      }

      // Further in than its block's text, or behind a tab, its blanks show for some (2.1.358 keeps those of `> a\n    b`), and
      // what looks like the row under a table's head is one where a list's item goes on with its text.
      const isOdd = (column !== base && column !== 0) || text.slice(pos, at).includes('\t') || (rest.includes('|') && DELIMITERS.test(rest))
      paragraph.push({ line, from: at, isOdd })
      break
    }
  }

  flush()
  endDoubt(lines.length)

  return blocks()
}

/** What may be a link's definition (`DEFINITION`) anywhere in a reply, in any list or quote. */
const LIKE_DEFINITION =
  /^[ \t>]*(?:(?:[*+-]|\d{1,9}[.)])[ \t>]+)*\[((?:\\.|[^[\]\\])+)\]:[ \t]*(?:\r?\n[ \t>]*)?(?:<([^<>\r\n]*)>|([^<\s]\S*))(?=[ \t]*$|[ \t]*\r?\n?[ \t>]*["'(])/gm

/** `text` without the backslashes that write its marks. */
export const unescaped = (text: string): string => text.replace(/\\([!-/:-@[-`{-~])/g, '$1')

/** The name a link's definition goes by: in any case, its blanks as one. */
export const definitionName = (label: string): string => label.trim().replace(/\s+/g, ' ').toLowerCase()

/**
 * Where a link by each name (`definitionName`) may lead: by the first definition of the name, and by any before it that
 * may be one, in what `blocks` passes over as not sure. Null for a reply with none.
 */
export function definitionsIn(reply: string, { runs, definitions, code }: Blocks): Map<string, string[]> | null {
  if (definitions.length === 0 && !DEFINITIONS.test(reply)) {
    return null
  }

  const known = new Set(definitions.map(({ at }) => at))
  // What is surely text or code, in order, and the first of it that ends past the place looked at.
  const read = [...runs, ...code].sort((a, b) => a.at - b.at)
  let next = 0

  const mayBe = [...reply.matchAll(LIKE_DEFINITION)].flatMap(({ 0: whole, 1: label = '', 2: wrapped, 3: bare, index }): Definition[] => {
    const at = index + whole.indexOf('[')

    for (let held = read[next]; held !== undefined && held.at + held.text.length <= at; held = read[next]) {
      next++
    }

    return known.has(at) || (read[next]?.at ?? reply.length) <= at ? [] : [{ at, text: whole.trimStart(), name: definitionName(label), address: unescaped(wrapped ?? bare ?? '') }]
  })

  const found = new Map<string, string[]>()
  const settled = new Set<string>()

  for (const { at, name, address } of [...definitions, ...mayBe].sort((a, b) => a.at - b.at)) {
    if (!settled.has(name)) {
      found.set(name, [...(found.get(name) ?? []), address])
    }

    if (known.has(at)) {
      settled.add(name)
    }
  }

  return found
}

/**
 * What a run holds that is more than text: `code` in backticks, an `address` in angle brackets, a `tag` with what it
 * holds, and `brackets`, whose `end` is past their `]`. `text` is what stands inside, and for a tag nothing, but for an
 * address of another scheme than the web's (`<file:///C:/a.ts>`), and what only reads as one (`<run.py:3>`), the address.
 */
export type Part = { kind: 'code' | 'address' | 'tag' | 'brackets'; start: number; end: number; text: string }

const TAG = /<\/?([a-z][\w:-]*)(?:\s(?:"[^"]*"|'[^']*'|[^'"<>])*)?\/?>/iy
const ADDRESS = /<(https?:\/\/[^\s<>]*)>/iy
const OTHER_ADDRESS = /<(?:[a-z][a-z\d+.-]*:[^\s<>]*|[^\s<>@]+@[^\s<>]+)>/iy
/** A ~ of its own right before a backtick, which some then read as text (marked 15). */
const LONE_TILDE = /(?:^|[^~])~`/
/** The tags after which text is not read as text until their end: where there is none, no more of the run is. */
const HOLDS = new Set(['a', 'pre', 'code', 'kbd', 'script', 'style', 'textarea'])

/** What `rule`, a sticky or a global one, finds in `text` from `at` on. */
export const matchAt = (rule: RegExp, text: string, at: number): RegExpExecArray | null => {
  rule.lastIndex = at
  return rule.exec(text)
}

/**
 * The parts of a run, by where they start, the brackets of a link's label before what the label holds; brackets with no
 * end are none. Undefined where code, a comment or a tag has no end, a tag holds a backtick, or a ~ or ~~ alone hides one: more
 * of the run may then be code than it says, as where a reply is cut off.
 */
export function partsOf(text: string): Part[] | undefined {
  if (LONE_TILDE.test(text) || text.startsWith('~~`', text.lastIndexOf('~~'))) {
    return undefined
  }

  const parts: Part[] = []
  const open: Part[] = []
  // The tags no end was found for, so that each is looked for once.
  const endless = new Set<string>()
  const ticks = [...text.matchAll(/`+/g)]
  let tick = 0
  let at = 0

  for (let next = matchAt(/[\\`<[\]]/g, text, at); next !== null; next = matchAt(/[\\`<[\]]/g, text, at)) {
    const start = next.index
    at = start + 1

    if (next[0] === '\\') {
      at = start + 2
    } else if (next[0] === '[') {
      const part: Part = { kind: 'brackets', start, end: -1, text: '' }
      parts.push(part)
      open.push(part)
    } else if (next[0] === ']') {
      const part = open.pop()

      if (part !== undefined) {
        part.end = start + 1
        part.text = text.slice(part.start + 1, start)
      }
    } else if (next[0] === '`') {
      const length = matchAt(/`+/y, text, start)?.[0].length ?? 1

      while (tick < ticks.length && ((ticks[tick]?.index ?? 0) < start + length || ticks[tick]?.[0].length !== length)) {
        tick++
      }

      const close = ticks[tick]?.index

      if (close === undefined) {
        return undefined
      }

      at = close + length
      parts.push({ kind: 'code', start, end: at, text: text.slice(start + length, close) })
    } else {
      const address = matchAt(ADDRESS, text, start) ?? matchAt(OTHER_ADDRESS, text, start)
      const tag = matchAt(TAG, text, start)

      if (address !== null) {
        at = start + address[0].length
        parts.push({ kind: address[1] === undefined ? 'tag' : 'address', start, end: at, text: address[0].slice(1, -1) })
      } else if (/[!?]/.test(text[at] ?? '')) {
        const mark = text.startsWith('<!--', start) ? '-->' : '>'
        const close = text.indexOf(mark, start)

        if (close < 0) {
          return undefined
        }

        at = close + mark.length
        parts.push({ kind: 'tag', start, end: at, text: '' })
      } else if (tag !== null) {
        const name = (tag[1] ?? '').toLowerCase()
        at = start + tag[0].length

        if (!tag[0].startsWith('</') && !tag[0].endsWith('/>') && !endless.has(name)) {
          const close = matchAt(new RegExp(`</${name}`, 'gi'), text, at)
          const end = close === null ? -1 : text.indexOf('>', close.index)

          if (end >= 0 && !text.slice(at, end).includes('`')) {
            at = end + 1
          } else if (end >= 0 || HOLDS.has(name)) {
            return undefined
          } else {
            endless.add(name)
          }
        }

        parts.push({ kind: 'tag', start, end: at, text: '' })
      }
    }
  }

  return parts.filter(part => part.end >= 0)
}

/**
 * Where a link leads, from its `(`: an address, in angle brackets or not, and a title. A `\` in the address is a Windows
 * path's, or, before a mark, writes that mark (`targetAt`).
 */
const TARGET =
  /\(\s*(?:<((?:[^<>\\\n]|\\[^\r\n])*)>|((?:[^\s\\()<>`]|\\[^\s`]|\((?:[^\s\\()<>`]|\([^\s\\()<>`]*\))*\))*))(\s+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^()\\])*\)))?\s*\)/y

/**
 * The target that starts at `at` of `text`: its address, its title with the blank before it, and its end. Undefined for
 * one of another shape, which may be a link for Claude Code all the same.
 */
export function targetAt(text: string, at: number): { address: string; title: string; end: number } | undefined {
  const found = matchAt(TARGET, text, at)
  return found === null ? undefined : { address: unescaped(found[1] ?? found[2] ?? ''), title: found[3] ?? '', end: at + found[0].length }
}
