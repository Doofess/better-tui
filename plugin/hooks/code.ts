/**
 * Code split into its kinds (Doofess/better-tui#117), for whoever draws code: a diff, a new file's preview, a code block.
 *
 * Each line is read by itself (highlighting.ts), as Claude Code's own previews read it, but for one thing: a comment or a
 * string over several lines stays one to its end. A line that goes on with one is read behind what opened it, so that
 * highlight.js finds its end, its escapes and the code put into it as in one text.
 */

import { charactersOf } from './bar'
import { type CodeKind, type Language, languageOf, type Reading, readingOf, type Span } from './highlighting'
import { keeping } from './kept'

/** A run of a line's text, all of one kind. */
export type CodeRun = { readonly text: string; readonly kind: CodeKind }

/** The runs of each line. */
export type CodeLines = readonly (readonly CodeRun[])[]

/** A line's runs, and what goes on after it: the rows from the next line on that are in it, or undefined where none is. */
type Row = { runs: readonly CodeRun[]; goesOn?: () => Row[] | undefined }

/**
 * A comment or a string that may go on over several lines: `opens` matches what opens it, at the start of its own text (the
 * group, where it has one). `quote` is set where the same mark ends it, so that one mark left alone would turn all the
 * code after it into a string: `block` for one made for several lines, `line` for one that mostly ends on its line.
 */
type Long = { opens: RegExp; quote?: 'block' | 'line'; notAfter?: RegExp }

const COMMENT: Long = { opens: /^\/\*/ }
const TEMPLATE: Long = { opens: /^`/, quote: 'block' }
const TRIPLE: Long = { opens: /^[a-z]{0,2}(?:"""|''')/i, quote: 'block' }
const MARKUP_COMMENT: Long = { opens: /^<!--/ }
// `notAfter`: in the text of a tag (`<p>image/*</p>`), which one line does not show to be one, no comment opens.
const SCRIPT: readonly Long[] = [{ ...COMMENT, notAfter: /[\w.]$/ }, TEMPLATE]

const LONG: Partial<Record<Language, readonly Long[]>> = {
  javascript: SCRIPT,
  typescript: SCRIPT,
  css: [COMMENT],
  rust: [COMMENT, { opens: /^[bc]?r#+"/ }, { opens: /^[bc]?r?"/, quote: 'line' }],
  python: [TRIPLE],
  ini: [TRIPLE],
  powershell: [{ opens: /^<#/ }, { opens: /^(@["'])[^\S\n]*(?:\n|$)/ }],
  bash: [{ opens: /^["']/, quote: 'line' }],
  xml: [MARKUP_COMMENT],
}

/** What ends a comment or a here-string, and what opens it: an end with none before it shows that the lines above are in it. */
type Stray = { ends: RegExp; opens: RegExp; prefix: (end: string) => string }

/** A line of Markdown up to the comment it opens (its group), which none in inline code does. */
const OPENS_MARKUP_COMMENT = /^((?:[^`]|`[^`]*(?:`|$))*?)<!--/

const STRAY_COMMENT: Stray = { ends: /\*\//, opens: /\/\*/, prefix: () => '/*' }

const STRAY: Partial<Record<Language, readonly Stray[]>> = {
  javascript: [STRAY_COMMENT],
  typescript: [STRAY_COMMENT],
  css: [STRAY_COMMENT],
  rust: [STRAY_COMMENT],
  powershell: [
    { ends: /#>/, opens: /<#/, prefix: () => '<#' },
    { ends: /^["']@(?!\w)/, opens: /@["']\s*$/, prefix: end => `@${end.charAt(0)}` },
  ],
  xml: [{ ends: /-->(?=\s*(?:$|<))/, opens: /<!--/, prefix: () => '<!--' }],
  // An arrow is common in prose, so only a line that starts with one ends a comment.
  markdown: [{ ends: /^\s*-->/, opens: OPENS_MARKUP_COMMENT, prefix: () => '<!--' }],
}

/** The quotes made for several lines, the first of which in the lines may be the end of one (`strayQuote`). */
const BLOCK_QUOTES: Partial<Record<Language, RegExp>> = { javascript: /`/, typescript: /`/, python: /"""|'''/, ini: /"""|'''/ }

const SCRIPT_CODE =
  /^\s*(?:[})\]]|\/\/|(?:import|export|const|let|var|function|class|return|if|for|while|switch|type|interface|async|case|throw|fn|pub|use|impl|struct|match)\b.*(?:[=([;]|(?<!\$)\{))|(?:[;{([]|=>)\s*$/
/**
 * What prose does not read as: a sign that a line is code, and in no string. It decides only where the quotes alone leave
 * that open, and errs to code, which is read line by line as Claude Code reads it.
 */
const CODE: Partial<Record<Language, RegExp>> = {
  javascript: SCRIPT_CODE,
  typescript: SCRIPT_CODE,
  css: SCRIPT_CODE,
  rust: SCRIPT_CODE,
  python:
    /^\s*(?:(?:async\s+)?(?:def|class|if|for|while|with|elif|except)\b.*:\s*(?:#.*)?$|(?:else|try|finally):|(?:from\s+[\w.]+\s+)?import\s+\w|return\b(?!\s+(?:an?|the)\s)|raise\s|self\.|@\w|[\w.[\]]+\s*[-+*/|]?=\s|[)\]}]|[\w.]+\(.*\)\s*$)/,
  ini: /^\s*(?:[\w."'-]+\s*=\s|\[)/,
}

/** What stands before a quote that opens a string, and after one that ends none. */
const BEFORE_OPENING = /(?:[=([{,:?&|+>]|\b(?:return|in))$/
const AFTER_OPENING = /^[\w$"'`\\{<]/

/** The languages whose comments may be written with a ` * ` before each line, and such a line: one past where code is indented to. */
const STARRED_IN: readonly Language[] = ['javascript', 'typescript', 'css', 'rust']
const STARRED = /^(?:\t| {2})* \*(?:\s|\/|$)/

/** A line that opens or ends a code block of Markdown: its marks, then what it says. */
const FENCE = /^\s*(?:(?:[-*+]|\d+[.)])\s+)?(`{3,}|~{3,})([^`]*)$/

/** How deep code blocks are read in code blocks of Markdown. */
const DEPTH_MAX = 2

/** How many comments, strings and braces, one in the other, a line hands on to the next. */
const NESTED_MAX = 20

/** The longest line read: longer ones are written by machines, and some take highlight.js the square of their length. */
const LINE_MAX = 2000
/** What one call reads of the lines at most, by their `costOf`: some 1,100 long lines of code, 2,000 of a usual length. */
const TEXT_MAX = 100_000
/** What the library reads for one call at most, as a line is read again where its first reading was wrong. */
const WORK_MAX = 2 * TEXT_MAX
/** What a line costs to read, in characters: a short one takes time too, and a long one up to its length's square. */
const costOf = ({ length }: string) => 20 + length + Math.min(length, LINE_MAX) ** 2 / 1000
/** The characters of code whose runs are kept, the last drawn. */
const KEPT_MAX = 500_000

/** Adds `text` to a line's runs, to the last one where it is of the same kind or only a blank stands between the two. */
function add(runs: CodeRun[], text: string, kind: CodeKind) {
  const [before, last] = [runs.at(-2), runs.at(-1)]

  if (last?.kind === kind) {
    runs[runs.length - 1] = { text: last.text + text, kind }
  } else if (before?.kind === kind && last?.kind === 'plain' && last.text.trim() === '') {
    runs.splice(-2, 2, { text: before.text + last.text + text, kind })
  } else if (text !== '') {
    runs.push({ text, kind })
  }
}

/**
 * The runs of a line with no character cut in two, each of the kind it starts as: the library knows no mark that sits on
 * the letter before it, nor a pair of code units, and a terminal cannot draw half a character in each of two colours.
 */
function onCharacters(runs: readonly CodeRun[]): readonly CodeRun[] {
  // What follows a cut in a character is never ASCII.
  if (!runs.some(({ text }, i) => i > 0 && text.charCodeAt(0) > 0x7f)) {
    return runs
  }

  const whole: CodeRun[] = []
  let [run, end, at] = [-1, 0, 0]

  for (const character of charactersOf(runs.map(({ text }) => text).join(''))) {
    while (at >= end) {
      end += (runs[++run] as CodeRun).text.length
    }

    add(whole, character, (runs[run] as CodeRun).kind)
    at += character.length
  }

  return whole
}

/** A line all of one kind. */
const allOf = (text: string, kind: CodeKind): Row => ({ runs: text === '' ? [] : [{ text, kind }] })

/** Whether the string `span` of a line ends on it: before the line does, or with the quote it starts with (`r#"a"#`). */
const isClosed = (line: string, { from, to }: Span) => to < line.length || /^[^"'`]{0,4}(["'`]).*\1#*$/.test(line.slice(from, to))

/**
 * A line as the library reads it, behind what it goes on with: its runs, the place where that ends (undefined where it does
 * not, or where it goes on with nothing), and what the line leaves open, with what to read the next one behind.
 */
type LineRead = { runs: CodeRun[]; end: number | undefined; open?: { long: Long; prefix: string } }

/**
 * The rows of `lines` in `language`, in order. `work` is what the library may still read: once it is used up a line is
 * plain, as where the library fails. `depth` counts the Markdown code blocks the lines stand in.
 */
function rowsOf(language: Language, lines: readonly string[], work: { left: number }, depth = 0): Row[] {
  const longs = LONG[language] ?? []
  const isScript = language === 'javascript' || language === 'typescript'
  const lineAt = (at: number) => lines[at] as string
  const isCode = (line: string) => CODE[language]?.test(line) ?? false
  const hasCode = (from: number, to: number) => lines.slice(from, to).some(isCode)

  const read = (text: string): Reading | undefined => {
    work.left -= costOf(text)

    return work.left < 0 ? undefined : readingOf(language, text)
  }

  /** What opened each of `spans`, one in the other: the next line is read behind it. Of too many, the outer ones. */
  const prefixOf = (text: string, spans: readonly Span[]) => {
    let prefix = ''

    for (const { scope, from, braces } of spans.slice(0, NESTED_MAX)) {
      const rest = text.slice(from)
      const opened = longs.map(({ opens }) => opens.exec(rest)).find(match => match !== null)

      if (scope === 'subst' && isScript) {
        prefix += `\${${'{'.repeat(Math.min(Math.max(0, braces - 1), NESTED_MAX))}`
      } else if (opened) {
        prefix += opened[1] ?? opened[0]
      } else {
        break
      }
    }

    return prefix
  }

  /** A line of Markdown, `isIn` a comment from its start or not: the library finds no comment in one. */
  const readMarkdown = (line: string, isIn: boolean): LineRead | undefined => {
    const runs: CodeRun[] = []
    let [at, isComment] = [0, isIn]
    let end: number | undefined

    while (at < line.length) {
      const rest = line.slice(at)

      if (isComment) {
        const closed = rest.indexOf('-->', at === 0 && isIn ? 0 : 4)

        if (closed < 0) {
          break
        }

        add(runs, rest.slice(0, closed + 3), 'comment')
        end ??= isIn ? closed + 3 : undefined
        at += closed + 3
      } else {
        const text = OPENS_MARKUP_COMMENT.exec(rest)?.[1] ?? rest
        const reading = read(text)

        if (reading === undefined) {
          return undefined
        }

        for (const part of reading.parts) {
          add(runs, part.text, part.kind)
        }

        at += text.length
      }

      isComment = !isComment
    }

    if (isComment && at < line.length) {
      add(runs, line.slice(at), 'comment')
    }

    // The loop left off in a comment, or at the end of a line that opened none.
    return isComment && (at < line.length || (isIn && end === undefined)) ? { runs, end, open: { long: MARKUP_COMMENT, prefix: '<!--' } } : { runs, end }
  }

  /** Undefined for a line that is not read: one too long, or past what the library may read, or that it fails on. */
  const readLine = (at: number, prefix = ''): LineRead | undefined => {
    const line = lineAt(at)

    if (language === 'markdown' && line.length <= LINE_MAX) {
      return readMarkdown(line, prefix !== '')
    }

    // TOML has a string only as a key's value.
    const lead = language === 'ini' && prefix !== '' ? 'a = ' : ''
    const skip = prefix === '' ? 0 : lead.length + prefix.length + 1
    const text = prefix === '' ? line : `${lead}${prefix}\n${line}`
    const reading = line.length > LINE_MAX ? undefined : read(text)

    if (reading === undefined) {
      return undefined
    }

    // The comment or string the line ends in, if a line after this one would still be in it.
    const tail = reading.spans.findLast(({ outer, to }) => outer && to === text.length)
    const long = tail && longs.find(({ opens, notAfter }) => opens.test(text.slice(tail.from)) && !notAfter?.test(text.slice(0, tail.from)))
    const beyond = long && read(`${text}\nx`)?.last
    const isOpen = beyond?.[0] !== undefined && beyond[0].from === tail?.from
    const runs: CodeRun[] = []
    let offset = 0

    for (const { text: words, kind, span } of reading.parts) {
      const isLong = span?.outer === true && ((skip > 0 && span.from === lead.length) || (isOpen && span.from === tail?.from))
      // One over several lines is all comment, a type named in it too; and a string has no comment in it (Python's `>>>`).
      const own = isLong && span.scope === 'comment' ? 'comment' : isLong && kind === 'comment' ? 'string' : kind
      add(runs, words.slice(Math.max(0, skip - offset)), own)
      offset += words.length
    }

    const first = reading.spans[0]
    const isIn = skip > 0 && first?.from === lead.length
    const end = isIn && !(isOpen && tail === first) ? first.to - skip : undefined

    if (isOpen && long !== undefined) {
      return { runs, end, open: { long, prefix: prefixOf(text, beyond) } }
    }

    // highlight.js reads the text of these as the language they name, with no string around it.
    const tagged = isScript && reading.last.length === 0 ? /(?:css|html|gql)`(?:[^`\\]|\\.)*$/.exec(text) : null

    return { runs, end, ...(tagged !== null && tagged.index >= skip ? { open: { long: TEMPLATE, prefix: '`' } } : {}) }
  }

  const rowOf = (at: number, { runs, open }: LineRead): Row => (open === undefined ? { runs } : { runs, goesOn: () => carried(at + 1, open.prefix, open.long) })

  /** What stands before a place: `before` on its line, or else the line above it that is not blank. */
  const contextOf = (at: number, before: string) => (before.trim() === '' ? (lines.slice(0, at).findLast(line => line.trim() !== '') ?? '') : before).trim()

  /** Whether a quote at `end` of line `at` ends a string open since line `from`, and opens none of its own. */
  const isEnd = (from: number, at: number, end: number) => {
    const after = lineAt(at).slice(end)
    const before = lineAt(at).slice(0, end).replace(/["'`]+$/, '')

    if (language === 'bash') {
      // A shell's words stand side by side: a quote after a blank opens one.
      return !/^\w/.test(after) && !/(?:\S\s+|=)$/.test(before)
    }

    return !AFTER_OPENING.test(after) && !(BEFORE_OPENING.test(contextOf(at, before)) && (hasCode(from, at) || isCode(before)))
  }

  /**
   * The rows from line `from` of what `prefix` opened, to the one it ends on. Undefined for a string where that one does not
   * look like its end, and where none is and the lines look like code: its quote then stands alone, and costs its own line.
   */
  const carried = (from: number, prefix: string, { quote }: Long): Row[] | undefined => {
    const rows: Row[] = []
    let behind = prefix

    for (let at = from; at < lines.length; at++) {
      const line = readLine(at, behind)

      if (line === undefined) {
        // Never lets go of what is read already, but for a string that no end has proved.
        return quote === undefined && rows.length > 0 ? rows : undefined
      }

      if (line.end !== undefined) {
        return quote === undefined || isEnd(from, at, line.end) ? [...rows, rowOf(at, line)] : undefined
      }

      rows.push({ runs: line.runs })
      behind = line.open?.prefix ?? behind
    }

    return rows.length === 0 || quote === 'line' || (quote === 'block' && hasCode(from, lines.length)) ? undefined : rows
  }

  /** Two or more lines from `from` that start with ` * `: the middle of a comment, to its end where one of them has it. */
  const starred = (from: number): Row[] | undefined => {
    const isStarred = (at: number) => at < lines.length && STARRED.test(lineAt(at))

    if (!STARRED_IN.includes(language) || !isStarred(from) || !isStarred(from + 1)) {
      return undefined
    }

    const rows: Row[] = []

    for (let at = from; isStarred(at); at++) {
      const line = readLine(at, '/*')

      if (line === undefined || line.end !== undefined) {
        return line === undefined ? rows : [...rows, rowOf(at, line)]
      }

      rows.push({ runs: line.runs })
    }

    return rows
  }

  /** The lines from `from` while `isIn` holds, each all a string. */
  const stringWhile = (from: number, isIn: (line: string) => boolean): Row[] => {
    const end = lines.findIndex((line, at) => at >= from && !isIn(line))

    return lines.slice(from, end < 0 ? lines.length : end).map(line => allOf(line, 'string'))
  }

  /** What a line of a shell script (`<<EOF`) or of YAML (`run: |`) opens, whose text is the lines after it. */
  const textAfter = (at: number, runs: readonly CodeRun[]): Row['goesOn'] => {
    const line = lineAt(at)
    const here = language === 'bash' ? /(?<!<)<<-?\s*(["']?)([A-Za-z_]\w*)\1/.exec(line) : null

    if (here !== null && !line.slice(0, here.index).includes('((')) {
      let start = 0
      const isPlain = runs.some(({ text, kind }) => {
        start += text.length

        return start > here.index && start - text.length <= here.index && kind === 'plain'
      })

      return isPlain
        ? () => {
            const rows = stringWhile(at + 1, l => l.trim() !== here[2])
            const end = at + 1 + rows.length

            return end < lines.length ? [...rows, allOf(lineAt(end), 'string')] : rows
          }
        : undefined
    }

    const block = language === 'yaml' ? /^(\s*(?:-\s+)*)([^\s#].*:)?\s*[|>][-+\d]{0,2}\s*(?:#.*)?$/.exec(line) : null

    if (block === null) {
      return undefined
    }

    // The text stands deeper than its key does, or than its dash where it has no key.
    const indent = block[2] === undefined ? (block[1] as string).trimEnd().length - 1 : (block[1] as string).length

    return () => stringWhile(at + 1, l => l.trim() === '' || l.search(/\S/) > indent)
  }

  /** The rows of a code block of Markdown whose first mark is on line `at`, read in the language it names. */
  const codeBlock = (at: number): Row | undefined => {
    const [, mark = '', says = ''] = (language === 'markdown' && FENCE.exec(lineAt(at))) || []

    if (mark === '') {
      return undefined
    }

    const goesOn = () => {
      const isLast = (line: string) => line.trim().startsWith(mark) && line.trim().replaceAll(mark.charAt(0), '') === ''
      const found = lines.findIndex((line, i) => i > at && isLast(line))
      const end = found < 0 ? lines.length : found
      const body = lines.slice(at + 1, end)
      const inside = depth < DEPTH_MAX ? languageOf(/[\w+#-]+/.exec(says)?.[0] ?? '') : undefined
      const rows = inside === undefined ? body.map(line => allOf(line, 'plain')) : rowsOf(inside, body, work, depth + 1).map(({ runs }) => ({ runs }))

      return end < lines.length ? [...rows, allOf(lineAt(end), 'plain')] : rows
    }

    return { ...allOf(lineAt(at), 'plain'), goesOn }
  }

  const rowAt = (at: number): Row => {
    const block = codeBlock(at)
    const line = block === undefined ? readLine(at) : undefined

    if (block !== undefined || line === undefined) {
      return block ?? allOf(lineAt(at), 'plain')
    }

    const goesOn = textAfter(at, line.runs)

    return goesOn === undefined ? rowOf(at, line) : { runs: line.runs, goesOn }
  }

  /** The comment, string or regular expression that place `at` of a line stands in, read by itself. */
  const spanAt = (line: string, at: number) => (line.length > LINE_MAX ? undefined : read(line)?.spans.find(({ outer, from, to }) => outer && from <= at && at < to))

  /** Whether `line` has one of `opens` that does open: not one in another string or comment. */
  const opensOne = (line: string, { opens }: Stray) => {
    const at = line.search(opens)

    return at >= 0 && (language === 'markdown' || spanAt(line, at)?.from === at)
  }

  /** Whether the end of a comment at `at` of `line` is no part of a string, a regular expression or a comment of the line's own. */
  const isLoose = (line: string, at: number) => {
    if (STARRED.test(line)) {
      return true
    }

    const span = spanAt(line, at)

    // `//` in an address opens no comment; and a regular expression that starts a line is not read as one.
    return span?.from === at || (span === undefined ? !line.trimStart().startsWith('/') : span.scope === 'string' ? !isClosed(line, span) : span.scope === 'comment' && line.charAt(span.from - 1) === ':')
  }

  /** Where the lines start in the middle of a comment or a here-string, as its end stands in them and what opens it does not. */
  const strayEnd = (stray: Stray): { at: number; rows: () => Row[] | undefined } | undefined => {
    for (const [i, line] of lines.entries()) {
      const at = line.search(stray.ends)
      const opening = line.search(stray.opens)

      if (codeBlockAt(i) || (opening >= 0 && (at < 0 || opening < at) && opensOne(line, stray))) {
        return undefined
      }

      if (at >= 0 && (opening < 0 || at < opening) && isLoose(line, at)) {
        let from = i

        while (from > 0 && STARRED.test(lineAt(from - 1))) {
          from--
        }

        // With code above lines that start with ` * `, the comment starts with those.
        const isCodeAbove = from < i && isCode(contextOf(from, ''))

        return { at: isCodeAbove ? from : 0, rows: () => carried(isCodeAbove ? from : 0, stray.prefix(line.slice(at)), { opens: stray.opens }) }
      }
    }

    return undefined
  }

  const codeBlockAt = (at: number) => language === 'markdown' && FENCE.test(lineAt(at))

  /** The same for a string whose end is the mark that opens one: only where what stands around the first of them shows it. */
  const strayQuote = (marks: RegExp): { at: number; rows: () => Row[] | undefined } | undefined => {
    for (const [i, line] of lines.entries()) {
      const mark = marks.exec(line)

      if (mark === null) {
        continue
      }

      const span = spanAt(line, mark.index)

      // One in a comment, a regular expression or another string is no mark. One by itself is in no string of TOML's.
      if (span === undefined ? language !== 'ini' : span.scope !== 'string' || (span.from < mark.index && isClosed(line, span))) {
        continue
      }

      const end = mark.index + mark[0].length
      const before = line.slice(0, mark.index)
      const context = contextOf(i, before)
      const isStray = context !== '' && !AFTER_OPENING.test(line.slice(end)) && !BEFORE_OPENING.test(context) && !hasCode(0, i) && !isCode(before)

      return isStray ? { at: 0, rows: () => carried(0, mark[0], TRIPLE) } : undefined
    }

    return undefined
  }

  /** A code block's end with no start above it: the next mark names a language, so this one opens nothing. */
  const strayBlock = (): { at: number; rows: () => Row[] | undefined } | undefined => {
    const first = lines.findIndex((_, at) => codeBlockAt(at))
    const next = lines.findIndex((_, at) => at > first && codeBlockAt(at))
    const says = (at: number) => FENCE.exec(lineAt(at))?.[2]?.trim()

    return first >= 0 && next >= 0 && says(first) === '' && says(next) !== '' ? { at: 0, rows: () => lines.slice(0, first + 1).map(line => allOf(line, 'plain')) } : undefined
  }

  const quotes = BLOCK_QUOTES[language]
  const start = (language === 'markdown' ? strayBlock() : undefined) ?? STRAY[language]?.map(strayEnd).find(found => found !== undefined) ?? (quotes && strayQuote(quotes))
  const rows: Row[] = []

  while (rows.length < lines.length) {
    const at = rows.length
    const more = (start?.at === at ? start.rows() : rows.at(-1)?.goesOn?.()) ?? starred(at) ?? [rowAt(at)]
    rows.push(...(more.length > 0 ? more : [rowAt(at)]))
  }

  return rows
}

/** A line's end, which the library is not given. */
const LINE_END = /(?:\r\n|\n|\r)$/

/** The lines of one text or of several, each text read by itself. */
type Texts = readonly (readonly string[])[]

const plainLine = (line: string): readonly CodeRun[] => allOf(line, 'plain').runs

const once = keeping<CodeLines>(KEPT_MAX)

/** The runs of `lines` in `language`, read once for as long as they are kept. */
const readOnce = (language: Language, lines: readonly string[]): CodeLines =>
  // As JSON, since the same characters may be cut into other lines where one holds a line's end.
  once(JSON.stringify([language, lines]), () => read(language, [lines]).rows[0] as CodeLines)

/** The runs of the lines of each text, and whether all of them were read: what was not is plain. */
function read(language: Language, texts: Texts): { rows: readonly CodeLines[]; isWhole: boolean } {
  const work = { left: WORK_MAX }
  const readText = (lines: readonly string[]): CodeLines =>
    rowsOf(
      language,
      lines.map(line => line.replace(LINE_END, '')),
      work,
    ).map((row, i) => {
      const line = lines[i] as string
      const runs = onCharacters(row.runs)
      const end = LINE_END.exec(line)?.[0] ?? ''
      const last = runs.at(-1)

      return end === '' ? runs : last === undefined ? plainLine(line) : [...runs.slice(0, -1), { text: last.text + end, kind: last.kind }]
    })

  try {
    const rows = texts.map(readText)

    return { rows, isWhole: work.left >= 0 }
  } catch {
    // Colour is never worth a drawing: a fault here leaves the lines plain.
    return { rows: texts.map(lines => lines.map(plainLine)), isWhole: false }
  }
}

/**
 * The runs of each of `lines`, in order, by the ending of a file's name or by a language's name (`ts`, `python`).
 * Undefined where the name says no language this knows: the caller draws the lines as it would without this.
 *
 * The runs of a line joined are the line. `lines` are those of one text, one after another; those of several, as a diff's,
 * are `splitWhole`'s. The same lines again are not read again. Lines past `TEXT_MAX`, and one longer than `LINE_MAX`, are
 * plain.
 */
export function splitCode(name: string, lines: readonly string[]): CodeLines | undefined {
  const language = languageOf(name)

  if (language === undefined) {
    return undefined
  }

  let size = 0
  const past = lines.findIndex(line => {
    size += costOf(line)

    return size > TEXT_MAX
  })

  return past < 0 ? readOnce(language, lines) : [...readOnce(language, lines.slice(0, past)), ...lines.slice(past).map(plainLine)]
}

/**
 * The same for the lines of several `texts`, all of them or none, so that what is drawn of them is not coloured up to some
 * row and plain from there on. A diff's: the old side's and the new side's of a hunk are two texts, as in one the end of a
 * comment would be read after both its starts. Undefined too where the texts together come to more than one call of
 * `splitCode` reads. Read anew at each call: the caller keeps what it makes of them.
 */
export function splitWhole(name: string, texts: Texts): readonly CodeLines[] | undefined {
  const language = languageOf(name)
  const size = texts.reduce((sum, lines) => lines.reduce((s, line) => s + costOf(line), sum), 0)

  if (language === undefined || size > TEXT_MAX) {
    return undefined
  }

  const { rows, isWhole } = read(language, texts)

  return isWhole ? rows : undefined
}
