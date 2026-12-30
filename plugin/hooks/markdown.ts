/**
 * Where the text of a reply is, among its code, HTML and links (Doofess/better-tui#65), for replies.ts, which changes
 * single places of it. Claude Code reads a reply with a parser of its own (2.1.358, read: its names are those of the
 * `marked` library), which no mod can ask, so this finds the stretches that are text for either, and passes over every
 * one the two could read differently.
 */

/** A stretch of a reply that Markdown reads by itself: a paragraph, a heading, a table's cell. `at` is its place. */
export type Run = { at: number; text: string }

/** A line of a reply without its end, `eol`, at its place `at`. */
type Line = { at: number; text: string; eol: string }

function linesOf(reply: string): Line[] {
  const lines: Line[] = []
  let at = 0

  for (const end of reply.matchAll(/\r\n|\r|\n/g)) {
    lines.push({ at, text: reply.slice(at, end.index), eol: end[0] })
    at = end.index + end[0].length
  }

  return [...lines, { at, text: reply.slice(at), eol: '' }]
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

/** A code fence's first line, and three of its characters anywhere, which a fence read differently may be. */
const FENCE = /^(?:(`{3,})[^`]*|(~{3,}).*)$/
const FENCE_LIKE = /`{3}|~{3}/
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

/** The start of such HTML, anywhere in a line. */
const LONG_TAG = /<(?:[!?]|(?:pre|script|style|textarea)(?=[\s>]|$))/i

const startsBlock = (rest: string): boolean => rest.startsWith('>') || FENCE.test(rest) || RULE.test(rest) || HEADING.test(rest) || BULLET.test(rest) || HTML.test(rest)

/** A link definition anywhere in a reply: brackets with no address may then be a link. */
const DEFINITIONS =/^[ \t>]*(?:(?:[*+-]|\d{1,9}[.)])[ \t]+)*\[(?:\\.|[^[\]\\])+\]:/m

/** The cells of a table's row, each its own run: a `|` ends one, but not `\|`. */
function cellsIn(at: number, row: string): Run[] {
  const cells: Run[] = []
  let from = 0

  for (const { 0: found, index } of row.matchAll(/\\.|\|/g)) {
    if (found === '|') {
      cells.push({ at: at + from, text: row.slice(from, index) })
      from = index + 1
    }
  }

  cells.push({ at: at + from, text: row.slice(from) })

  // What stands before a row's first `|` and after its last is no cell.
  const isCell = ({ text }: Run, i: number) => (i > 0 && i < cells.length - 1) || !BLANK_LINE.test(text)

  return cells.filter(isCell)
}

/** A link's definition: its place and its own text, its name (`definitionName`) and where it leads. */
type Definition = Run & { name: string; address: string }

/**
 * A reply's `runs`, its link `definitions`, the lines that are surely `code`: in a fence, indented, or in HTML, and what is
 * `guarded`: text that may end elsewhere for some, a quote in a list, as one run whose lines may be `runs` too.
 */
export type Blocks = { runs: Run[]; definitions: Definition[]; code: Run[]; guarded: Run[] }

/** What a line of a quote in a list opens with, before its text: its own marks, and those of a list or a heading in it. */
const LISTED_MARKS = /^(?:>[ \t]?|(?:[*+-]|\d{1,9}[.)])[ \t]{1,4}(?=\S)|#{1,6}[ \t]+(?=\S)| {1,3}(?=\S))+/

/**
 * The blocks of `reply`. Its runs are its text, without fenced and indented code, HTML, link definitions and quotes in
 * lists (`guarded`). A paragraph's run holds blanks for the quote marks and the indent its later lines start with. They end early
 * where a fence may be open for Claude Code and closed here, or the other way round: from there code and text could be
 * swapped.
 */
export function blocksOf(reply: string): Blocks {
  const runs: Run[] = []
  const definitions: Definition[] = []
  const code: Run[] = []
  const guarded: Run[] = []
  const blocks = { runs, definitions, code, guarded }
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
  let paragraph: { line: Line; from: number }[] = []
  let isTable = false
  // The paragraph of a quote in a list, or of an item after one, while its lines go on, and the columns such items start at.
  let listed: Run | undefined
  let outer: number[] = []
  // The fence open in such a quote: its first marks, what a line in it starts with, and how far in its item's text starts.
  let listedFence: { mark: string; quoted: RegExp; base: number } | undefined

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

  const flush = () => {
    const [first] = paragraph

    if (first !== undefined) {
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
        runs.push({ at, text })
      }
    }

    paragraph = []
    isTable = false
  }

  for (const line of linesOf(reply)) {
    const { text } = line
    let pos = 0
    let depth = 0

    if (listed !== undefined) {
      const from = /^[ \t]*(?:>[ \t]*)*/.exec(text)?.[0].length ?? 0

      if (from === text.length || startsBlock(text.slice(from))) {
        listed = undefined
      } else {
        listed.text += `${' '.repeat(from)}${text.slice(from)}${line.eol}`
      }
    }

    // Inside a fence or HTML a `>` past its own quotes is part of it.
    while ((fence === undefined && listedFence === undefined && skipTo === undefined) || depth < quotes) {
      const mark = /^ {0,3}> ?/.exec(text.slice(pos, pos + 5))

      if (mark === null) {
        break
      }

      pos += mark[0].length
      depth++
    }

    let { pos: at, column } = pastBlanks(text, pos, 0)
    const isBlank = at === text.length

    if (listedFence !== undefined) {
      const { mark, quoted, base } = listedFence
      const held = depth === quotes && column >= base && column - base < 4 ? quoted.exec(text.slice(at))?.[1] : undefined

      // Its quote ends first: so does the fence for some, and goes on for others.
      if (held === undefined) {
        return blocks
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
        return blocks
      }

      if (quotes === 0) {
        const mark = pastBlanks(text, 0, 0).column
        outer = [...outer, ...items].filter(item => item <= mark)
      }

      quotes = depth
      items = []
    }

    // Left of an item's text it is over, but for a paragraph that goes on.
    if (depth === 0 && !isBlank && (paragraph.length === 0 || startsBlock(text.slice(at)))) {
      outer = outer.filter(item => item <= column)
    }

    if (fence !== undefined) {
      const base = items.at(-1) ?? 0
      const rest = text.slice(at)

      // Code left of its list item's text: the fence ends there for some, and goes on for others.
      if (!isBlank && column < base) {
        return blocks
      }

      code.push(line)

      if (rest.startsWith(fence) && column - base < 4 && /^[`~]+[ \t]*$/.test(rest)) {
        const marks = rest.trimEnd()

        if (marks !== marks.charAt(0).repeat(marks.length) || rest.includes('\t')) {
          return blocks
        }

        fence = undefined
      }

      continue
    }

    if (skipTo !== undefined) {
      while (!isBlank && column < (items.at(-1) ?? 0)) {
        items.pop()
      }

      if (isHtml) {
        code.push(line)
      }

      if (skipTo.test(text.slice(pos))) {
        skipTo = undefined
        isHtml = false
      } else if (skipTo === BLANK_LINE && !isHtml && column - (items.at(-1) ?? 0) < 4 && opensListed(text.slice(at))) {
        continue
      } else if (skipTo === BLANK_LINE && (FENCE_LIKE.test(text) || LONG_TAG.test(text))) {
        return blocks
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

    isBare = false
    const isFirst = isAfterBlank
    isAfterBlank = false
    const head = paragraph.at(-1)

    if (head !== undefined && depth === quotes && column >= (items.at(-1) ?? 0) && text.includes('|', at) && DELIMITERS.test(text.slice(at))) {
      const cells = cellsIn(head.line.at + head.from, head.line.text.slice(head.from))

      // As many cells as the head, or it is no table, or one the two read differently.
      if (cells.length !== cellsIn(0, text.slice(at)).length) {
        paragraph = []
        skipTo = BLANK_LINE
        continue
      }

      paragraph.pop()
      flush()
      runs.push(...cells)
      isTable = true
      continue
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
        isDoubtful = false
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
            guarded.push({ at: first.line.at + first.from, text: joined(paragraph) })
          }

          paragraph = []
          skipTo = BLANK_LINE
        }

        flush()

        if (isListed && opensListed(rest)) {
          break
        }

        if (FENCE_LIKE.test(rest)) {
          return blocks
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
        }

        break
      }

      if (paragraph.length > 0 && !isFarIn && items.length === before && column >= (items.at(-1) ?? 0) && depth === quotes) {
        // The line under a heading's text.
        if (/^(?:=+|-+)[ \t]*$/.test(rest)) {
          // Under an address in angle brackets it is a rule for some.
          if (paragraph.some(({ line: held, from }) => held.text.startsWith('<', from))) {
            paragraph = []
          }

          flush()
          break
        }

        // A list that starts empty, or not at 1, ends a paragraph for some and is part of it for others: what the
        // paragraph leaves open could then end after it, and what is as far in as code be code.
        if (/^(?:(?!1[.)])\d|(?:[*+-]|\d+[.)])[ \t]*$)/.test(rest) && isBlock) {
          if (partsOf(paragraph.map(({ line: held, from }) => held.text.slice(from)).join('\n')) === undefined) {
            return blocks
          }

          isDoubtful = true
        }
      }

      const opened = FENCE.exec(rest)

      if (opened !== null) {
        flush()
        fence = opened[1] ?? opened[2]
        break
      }

      if (RULE.test(rest)) {
        flush()
        break
      }

      if (HEADING.test(rest)) {
        flush()
        runs.push({ at: line.at + at, text: rest })
        break
      }

      const bullet = BULLET.exec(rest)?.[0].length

      if (bullet !== undefined) {
        flush()
        const after = pastBlanks(text, at + bullet, column + bullet)
        const gap = after.column - column - bullet
        const isEmpty = after.pos === text.length
        items.push(column + bullet + (isEmpty || gap > 4 ? 1 : gap))

        if (items.length > NESTED_MAX) {
          return blocks
        }

        if (isEmpty) {
          isBare = true
          break
        }

        const blanks = text.slice(at + bullet, after.pos)

        // A tab beside another blank: what follows is indented code for some, text for others.
        if (blanks.includes('\t') && blanks !== '\t') {
          if (FENCE_LIKE.test(rest) || LONG_TAG.test(rest)) {
            return blocks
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
          return blocks
        }

        skipTo = end === undefined ? BLANK_LINE : isOpen ? end : undefined
        isHtml = skipTo !== undefined
        break
      }

      if (isTable) {
        runs.push(...cellsIn(line.at + at, rest))
        break
      }

      // Left of its list item's text, an address in angle brackets, or a line as far in as code: it ends the item for
      // some, and goes on with it for others.
      if (column < (items.at(-1) ?? 0) && (rest.startsWith('<') || column - (items.filter(item => item <= column).at(-1) ?? 0) >= 4)) {
        flush()

        if (FENCE_LIKE.test(rest) || LONG_TAG.test(rest)) {
          return blocks
        }

        skipTo = BLANK_LINE
        break
      }

      paragraph.push({ line, from: at })
      break
    }
  }

  flush()

  return blocks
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
