/**
 * Code split into its kinds (Doofess/better-tui#117), for whoever draws code: a diff, a new file's preview, a code block.
 *
 * Each line is read by itself (highlighting.ts), as Claude Code's own previews read it, but for one thing: a comment or a
 * string over several lines stays one to its end. A line that goes on with one is read behind what opened it, so that
 * highlight.js finds its end, its escapes and the code put into it as in one text.
 */

import { charactersOf } from './bar'
import { type CodeKind, type Language, languageOf, type Reading, readingOf, type Span } from './highlighting'

/** A run of a line's text, all of one kind. */
export type CodeRun = { readonly text: string; readonly kind: CodeKind }

/** The runs of each line. */
export type CodeLines = readonly (readonly CodeRun[])[]

/** Lines that stand one after another in a file; `isTop` where the first is the file's first, with nothing open above it. */
export type CodeText = { readonly lines: readonly string[]; readonly isTop: boolean }

/** A line's runs, and what goes on after it: the rows from the next line on that are in it, or undefined where none is. */
type Row = { runs: readonly CodeRun[]; goesOn?: () => Row[] | undefined }

/**
 * A comment or a string that may go on over several lines: `opens` matches what opens it, at the start of its own text (the
 * group, where it has one). `quote` is set where the same mark ends it, so that one mark left alone would turn all the
 * code after it into a string: `block` for one made for several lines, `line` for one that mostly ends on its line.
 */
type Long = { opens: RegExp; quote?: 'block' | 'line'; notAfter?: RegExp }

// `notAfter` in every one: a pattern of files (`**/*.ts`) opens no comment.
const COMMENT: Long = { opens: /^\/\*/, notAfter: /\*$/ }
const TEMPLATE: Long = { opens: /^`/, quote: 'block' }
const TRIPLE: Long = { opens: /^[a-z]{0,2}(?:"""|''')/i, quote: 'block' }
const MARKUP_COMMENT: Long = { opens: /^<!--/ }
// Nor does one in the text of a tag (`<p>image/*</p>`), which one line does not show to be one.
const SCRIPT: readonly Long[] = [{ ...COMMENT, notAfter: /[\w.*]$/ }, TEMPLATE]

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

/**
 * What ends a comment or a here-string open above the lines: `mark` matches it wherever it would end one, `ends` where it
 * looks to do so as well (where that is not the same), and `prefix` is what opened it.
 */
type Stray = { mark: RegExp; ends?: RegExp; prefix: (mark: string) => string }

/** A line of Markdown up to the comment it opens (its group), which none in inline code does. */
const OPENS_MARKUP_COMMENT = /^((?:[^`]|`[^`]*(?:`|$))*?)<!--/

// Not the one in a pattern of files (`src/**/*.ts`), which a string or a page's text may hold.
const STRAY_COMMENT: Stray = { mark: /\*\//, ends: /\*\/(?![\w*.{@!])/, prefix: () => '/*' }

const STRAY: Partial<Record<Language, readonly Stray[]>> = {
  javascript: [STRAY_COMMENT],
  typescript: [STRAY_COMMENT],
  css: [STRAY_COMMENT],
  rust: [STRAY_COMMENT],
  powershell: [
    { mark: /#>/, prefix: () => '<#' },
    { mark: /^["']@/, ends: /^["']@(?!["'\w])/, prefix: mark => `@${mark.charAt(0)}` },
  ],
  // An arrow is common in the text of a page and in prose: in the one it ends no comment in a tag that its line opens and
  // leaves open (`<p>Next --></p>`), in the other only at the start of a line.
  xml: [{ mark: /-->/, ends: /(?<=(?:^|<\/[^<>]*>|\/>)[^<>]*)-->(?=\s*(?:$|<))/, prefix: () => '<!--' }],
  markdown: [{ mark: /-->/, ends: /(?<=^\s*)-->/, prefix: () => '<!--' }],
}

/** The quotes made for several lines, the first of which in the lines may be the end of one. */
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

/** What a shell reads the next lines as text after (`<<EOF`), up to its end word: one in quotes (2), or as it stands (3). */
const HERE_DOCUMENT = /(?<!<)<<-?[^\S\n]*(?:(["'])(.+?)\1|(?![\d=$])((?:\\.|[^\s\\"'`;&|<>()])+))/

/** Whether what stands before a `<<` on its line makes it a shift: `let`, or a `((` or a `$[` that is still open. */
const isInArithmetic = (before: string) =>
  before.lastIndexOf('((') > before.lastIndexOf('))') || before.lastIndexOf('$[') > before.lastIndexOf(']') || /(?:^|[;&|({]|\b(?:then|do|else))\s*let\s[^;&|]*$/.test(before)

/** How deep code blocks are read in code blocks of Markdown. A guard: each is a call in the last, and lines of marks alone would stack them up. */
const DEPTH_MAX = 2

/**
 * How many comments, strings and braces, one in the other, a line hands on to the next. A guard: what a line is read behind
 * would else grow with every line that opens more, and each line's reading with it.
 */
const NESTED_MAX = 20

/** The longest line read: longer ones are written by machines, and some take highlight.js the square of their length. */
const LINE_MAX = 2000
/** What one call reads of the lines at most, by their `costOf`: some 1,100 long lines of code, 2,000 of a usual length. */
const TEXT_MAX = 100_000
/** What the library reads for one call at most, as a line is read again where its first reading was wrong. */
const WORK_MAX = 2 * TEXT_MAX
/** What a line costs to read, in characters: a short one takes time too, and a long one up to its length's square. */
const costOf = ({ length }: string) => 20 + length + Math.min(length, LINE_MAX) ** 2 / 1000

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
type LineRead = {
  runs: CodeRun[]
  end: number | undefined
  open?: { long: Long; prefix: string }
  /** The outermost comments, strings and regular expressions, in the line's own places. */
  spans: readonly Span[]
}

/**
 * The rows of `lines` in `language`, in order. Where they are not `isTop` they may start in a comment or a string opened
 * above them, which only its end shows. So they are read as if nothing was open; at a mark that ends one, where the lines
 * read so far hold nothing it could end, they are read again from the first as in what it ends. Where that cannot be told,
 * they stay as they were read: one line in the wrong colour is less than all above it.
 *
 * `work` is what the library may still read: once it is used up a line is plain, as where the library fails. `depth` counts
 * the Markdown code blocks the lines stand in.
 */
function rowsOf(language: Language, lines: readonly string[], isTop: boolean, work: { left: number }, depth = 0): Row[] {
  const longs = LONG[language] ?? []
  const isScript = language === 'javascript' || language === 'typescript'
  const lineAt = (at: number) => lines[at] as string
  const isCode = (line: string) => CODE[language]?.test(line) ?? false
  const hasCode = (from: number, to: number) => lines.slice(from, to).some(isCode)

  // What was read stays read, for the lines that are read again as in what a mark ends.
  const readings = new Map<string, Reading | undefined>()
  const readingIn = (text: string): Reading | undefined => {
    if (!readings.has(text)) {
      work.left -= costOf(text)
      readings.set(text, work.left < 0 ? undefined : readingOf(language, text))
    }

    return readings.get(text)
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
        const reading = readingIn(text)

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
    const isOpen = isComment && (at < line.length || (isIn && end === undefined))

    return { runs, end, spans: [], ...(isOpen ? { open: { long: MARKUP_COMMENT, prefix: '<!--' } } : {}) }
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
    const reading = line.length > LINE_MAX ? undefined : readingIn(text)

    if (reading === undefined) {
      return undefined
    }

    // The comment or string the line ends in, if a line after this one would still be in it.
    const tail = reading.spans.findLast(({ outer, to }) => outer && to === text.length)
    const long = tail && longs.find(({ opens, notAfter }) => opens.test(text.slice(tail.from)) && !notAfter?.test(text.slice(0, tail.from)))
    const beyond = long && readingIn(`${text}\nx`)?.last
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
    const spans = reading.spans.filter(({ outer }) => outer).map(span => ({ ...span, from: span.from - skip, to: span.to - skip }))

    if (isOpen && long !== undefined) {
      return { runs, end, spans, open: { long, prefix: prefixOf(text, beyond) } }
    }

    // highlight.js reads the text of these as the language they name, with no string around it.
    const tagged = isScript && reading.last.length === 0 ? /(?:css|html|gql)`(?:[^`\\]|\\.)*$/.exec(text) : null

    return { runs, end, spans, ...(tagged !== null && tagged.index >= skip ? { open: { long: TEMPLATE, prefix: '`' } } : {}) }
  }

  const rowOf = (at: number, line: LineRead): Row => {
    const { runs, open, spans } = line
    judge(at, line)

    if (open === undefined) {
      return { runs }
    }

    return {
      runs,
      goesOn: () => {
        const rows = carried(at + 1, open.prefix, open.long)
        const start = spans.at(-1)?.from

        // A quote with nothing before it that a string follows may be a word of a comment, as a code fence in one is.
        if (rows !== undefined && open.long.quote !== undefined && start !== undefined && !BEFORE_OPENING.test(contextOf(at, lineAt(at).slice(0, start)))) {
          judgeIn(at, at + rows.length)
        }

        return rows
      },
    }
  }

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
  const carried = (from: number, prefix: string, { quote }: Pick<Long, 'quote'>): Row[] | undefined => {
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

      if (line === undefined) {
        return rows
      }

      if (line.end !== undefined) {
        // Where the first of them has other lines of the comment above it, and no code, those are in it too.
        if (from > 0 && ends.some(end => end.at === at) && !isCode(contextOf(from, ''))) {
          above = { prefix: '/*' }
        }

        return [...rows, rowOf(at, line)]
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
    const here = language === 'bash' ? HERE_DOCUMENT.exec(line) : null

    if (here !== null && !isInArithmetic(line.slice(0, here.index))) {
      const word = here[2] ?? (here[3] as string).replaceAll('\\', '')
      let start = 0
      const isPlain = runs.some(({ text, kind }) => {
        start += text.length

        return start > here.index && start - text.length <= here.index && kind === 'plain'
      })

      return isPlain
        ? () => {
            const rows = stringWhile(at + 1, l => l.trim() !== word)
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

  /** The line with the last mark of a code block of Markdown whose first is `mark`, on line `at`; the lines' end where none has it. */
  const blockEnd = (at: number, mark: string) => {
    const isLast = (line: string) => line.trim().startsWith(mark) && line.trim().replaceAll(mark.charAt(0), '') === ''
    const end = lines.findIndex((line, i) => i > at && isLast(line))

    return end < 0 ? lines.length : end
  }

  /** The rows of a code block of Markdown whose first mark is on line `at`, read in the language it names. */
  const codeBlock = (at: number): Row | undefined => {
    const [, mark = '', says = ''] = (language === 'markdown' && FENCE.exec(lineAt(at))) || []

    if (mark === '') {
      return undefined
    }

    // A comment is not looked for around code blocks: one of theirs may hold its mark.
    ends = []

    const goesOn = () => {
      const end = blockEnd(at, mark)
      const body = lines.slice(at + 1, end)
      const inside = depth < DEPTH_MAX ? languageOf(/[\w+#-]+/.exec(says)?.[0] ?? '') : undefined
      const rows = inside === undefined ? body.map(line => allOf(line, 'plain')) : rowsOf(inside, body, true, work, depth + 1).map(({ runs }) => ({ runs }))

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

  /** The first place in the lines that `mark` matches, and what it matches there. */
  const firstOf = (mark: RegExp) => {
    const at = lines.findIndex(line => mark.test(line))
    const match = mark.exec(lines[at] ?? '')

    return match === null ? [] : [{ at, from: match.index, text: match[0] }]
  }

  /**
   * The marks that may end what is open above the lines, of each kind the first alone: had one been open it ended there, so
   * where the lines account for that one, by what opens it above it or by a string it is in, none was. `quotes` is the same
   * for the mark of a string that also opens one.
   */
  let ends = isTop ? [] : (STRAY[language] ?? []).flatMap(stray => firstOf(stray.mark).map(first => ({ ...first, stray })))
  let quotes = isTop || BLOCK_QUOTES[language] === undefined ? [] : firstOf(BLOCK_QUOTES[language])

  /** What was open above the lines, once a mark shows it: what the first of them is read behind. */
  let above: { prefix: string; quote?: 'block' } | undefined
  let aboveQuote: typeof above

  /** Whether one of `ends` looks as if it ends something, and stands in no string, regular expression or comment of its `line`. */
  const isLast = ({ at, from, stray }: (typeof ends)[number], { spans, open }: LineRead) => {
    const text = lineAt(at)

    if (text.search(stray.ends ?? stray.mark) !== from) {
      return false
    }

    if (STARRED.test(text)) {
      return true
    }

    const span = spans.find(own => own.from <= from && from < own.to)

    // A regular expression that starts a line is not read as one.
    if (span === undefined || span.from === from) {
      return span !== undefined || !text.trimStart().startsWith('/')
    }

    // An apostrophe opens a string to the line's end, but none that goes on; and `//` in an address opens no comment.
    return span.scope === 'string' ? open === undefined && !isClosed(text, span) : span.scope === 'comment' && text.charAt(span.from - 1) === ':'
  }

  /** Whether the mark of a string at `from` of line `at` ends one, which only what stands around it can show. */
  const isLastQuote = (at: number, from: number, mark: string, { spans }: LineRead) => {
    const text = lineAt(at)
    const span = spans.find(own => own.from <= from && from < own.to)

    // One in a comment, a regular expression or another string is no mark. One by itself is in no string of TOML's.
    if (span === undefined ? language !== 'ini' : span.scope !== 'string' || (span.from < from && isClosed(text, span))) {
      return false
    }

    const before = text.slice(0, from)
    const context = contextOf(at, before)

    return context !== '' && !AFTER_OPENING.test(text.slice(from + mark.length)) && !BEFORE_OPENING.test(context) && !hasCode(0, at) && !isCode(before)
  }

  /** Looks at the marks that end a comment on the lines `from` to `to`, read as a string, where none of them opens one. */
  const judgeIn = (from: number, to: number) => {
    for (const mark of ends.filter(({ at }) => at > from && at <= to)) {
      const prefix = mark.stray.prefix(mark.text)
      const line = lines.slice(from, mark.at + 1).some(text => text.includes(prefix)) ? undefined : readLine(mark.at)
      above ??= line !== undefined && isLast(mark, line) ? { prefix } : undefined
    }
  }

  /** Looks at the marks of line `at` past what it goes on with, as it is read. */
  const judge = (at: number, line: LineRead) => {
    const isPast = (mark: { at: number; from: number }) => mark.at === at && mark.from >= (line.end ?? 0)

    for (const mark of ends.filter(isPast)) {
      above ??= isLast(mark, line) ? { prefix: mark.stray.prefix(mark.text) } : undefined
    }

    for (const { from, text } of quotes.filter(isPast)) {
      if (isLastQuote(at, from, text, line)) {
        aboveQuote = { prefix: text, quote: 'block' }
      }
    }
  }

  /**
   * The rows to a code block's end with no start above it, as another block that names a language starts before the one it
   * would open ends: no block holds a mark as long as its own that does.
   */
  const blockAbove = (): Row[] => {
    const at = isTop || language !== 'markdown' ? -1 : lines.findIndex(line => FENCE.test(line))
    const [, mark = '', says = ''] = FENCE.exec(lines[at] ?? '') ?? []
    const isNext = (line: string) => {
      const [, other = '', named = ''] = FENCE.exec(line) ?? []

      return other.startsWith(mark) && named.trim() !== ''
    }

    return mark !== '' && says.trim() === '' && lines.slice(at + 1, blockEnd(at, mark)).some(isNext) ? lines.slice(0, at + 1).map(line => allOf(line, 'plain')) : []
  }

  const rows = blockAbove()
  ends = rows.length > 0 ? [] : ends

  while (rows.length < lines.length) {
    const at = rows.length
    const more = rows.at(-1)?.goesOn?.() ?? (isTop ? undefined : starred(at)) ?? [rowAt(at)]
    rows.push(...(more.length > 0 ? more : [rowAt(at)]))
    ends = ends.filter(end => end.at >= rows.length)

    // A quote is as likely one of a comment's words, so it waits for what may end a comment below it.
    const open = above ?? (ends.length === 0 ? aboveQuote : undefined)

    if (open !== undefined) {
      const again = carried(0, open.prefix, open)
      ;[above, aboveQuote, ends, quotes] = [undefined, undefined, [], []]
      rows.splice(0, again === undefined ? 0 : rows.length, ...(again ?? []))
    }
  }

  return rows
}

/** A line's end, which the library is not given. */
const LINE_END = /(?:\r\n|\n|\r)$/

/** The runs of a text's lines, the ends of which the library is not given. */
const runsOf = (language: Language, { lines, isTop }: CodeText, work: { left: number }): CodeLines =>
  rowsOf(
    language,
    lines.map(line => line.replace(LINE_END, '')),
    isTop,
    work,
  ).map((row, i) => {
    const line = lines[i] as string
    const runs = onCharacters(row.runs)
    const end = LINE_END.exec(line)?.[0] ?? ''
    const last = runs.at(-1)

    return end === '' ? runs : last === undefined ? allOf(line, 'plain').runs : [...runs.slice(0, -1), { text: last.text + end, kind: last.kind }]
  })

/**
 * The runs of each line of `texts`, in order, by the ending of a file's name or by a language's name (`ts`, `python`). The
 * runs of a line joined are the line. A preview is one text; the old side and the new side of a diff's hunk are two, as in
 * one the end of a comment would be read after both its starts.
 *
 * All of the texts or none, so that what is drawn of them is not coloured up to some row and plain from there on: undefined
 * where the name says no language this knows and where they come to more than `TEXT_MAX`, and the caller draws them in one
 * colour. Only a line longer than `LINE_MAX`, or that the library fails on, is plain among the others. Read anew at each
 * call: the caller keeps what it makes of them.
 */
export function splitWhole(name: string, texts: readonly CodeText[]): readonly CodeLines[] | undefined {
  const language = languageOf(name)
  const size = texts.reduce((sum, { lines }) => lines.reduce((s, line) => s + costOf(line), sum), 0)

  if (language === undefined || size > TEXT_MAX) {
    return undefined
  }

  const work = { left: WORK_MAX }

  try {
    const rows = texts.map(text => runsOf(language, text, work))

    return work.left < 0 ? undefined : rows
  } catch {
    // Colour is never worth a drawing: a fault here leaves the lines in one colour.
    return undefined
  }
}
