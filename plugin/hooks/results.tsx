/**
 * The other tool results, a notice and the folded tool line, drawn by the mod in its palette's colours (#419, spec
 * #409), their text and layout as Claude Code draws them: each shape the mod knows, where the engine's own colours are
 * the theme's (unreadable on a theme of the wrong kind) or the terminal's foreground drawn faint (#666666 on Campbell,
 * 3.41:1). Each function answers undefined for a shape it does not know, which Claude Code then draws.
 */
import type { Elements, RenderElement } from 'claude-code'

import { cellsOf, charactersOf } from './bar'
import type { CodeInk, NameInk } from './colour'
import { CONNECTOR } from './diff'
import { fileAt, linkTree } from './links'
import { type Named, namedPieces } from './named'
import { inOneLine } from './names'
import { BLANK, NUMBER_AT, type Preview, previewOf } from './preview'
import { shownLine } from './shown'

/**
 * The colours these draw in: the palette's dim grey, where Claude Code draws its theme's `inactive`. The words Claude
 * Code draws in no colour (a result's text, a tool's name and argument, a bold count) the mod draws in none too: the
 * terminal's own foreground, readable on its own background (agent-wiki
 * shared/notes/claude-code/2026-12-20-tool-result-pictures-2.1.353.md, section 1).
 */
type DimInk = { dim: string }

/** The tools that run a shell command: their rows, results and folded lines are drawn alike. */
export const SHELL_TOOLS: ReadonlySet<string> = new Set(['Bash', 'PowerShell'])

/** A call's input field `key` (or any record's), undefined where the input is no object. */
export const field = (input: unknown, key: string): unknown =>
  typeof input === 'object' && input !== null ? (input as Record<string, unknown>)[key] : undefined

/** A piece of a line: its text, bold or not. */
type Run = { text: string; bold?: boolean }

/** The terminal's Box and Text. */
type El = Pick<Elements['terminal'], 'Box' | 'Text'>

/** The terminal's Text and Link. */
type LinkEl = Pick<Elements['terminal'], 'Text' | 'Link'>

/** A call of a folded group, as much of it as the line reads (d.ts 2.1.353 ToolGroupCall at 21370). */
type Call = { tool: string; input: unknown; isRunning: boolean; isErrored: boolean; isInterrupted: boolean; output?: unknown }

/** The file a Read call names (its input's `file_path`), or undefined. */
const readPath = (input: unknown) => {
  const path = field(input, 'file_path')
  return typeof path === 'string' && path !== '' ? path : undefined
}

/**
 * The fields of a shell result (d.ts 2.1.353 BuiltinToolResults Bash at 30967, PowerShell at 31668) that change
 * nothing Claude Code draws under the row: the output, the run's flags and the notes only the model reads. A result
 * with any other field set, not false (an image, the background, a saved or structured output, an exit code's meaning, a git
 * operation, a time-out) is drawn from more than its output, so it stays the engine's.
 */
const PLAIN = new Set(['stdout', 'stderr', 'interrupted', 'noOutputExpected', 'dangerouslyDisableSandbox', 'staleReadFileStateHint', 'ghRateLimitHint', 'triggeredNote', 'bashEditDiff'])

/**
 * Whether a line holds a character whose cells the mod does not count as one: a control code (a colour's escape, a
 * tab) or a glyph that may be wide (from U+1100, the first wide block).
 */
const uncounted = (line: string) =>
  [...line].some(char => {
    const code = char.codePointAt(0) ?? 0
    return code < 0x20 || (code >= 0x7f && code < 0xa0) || code >= 0x1100
  })

/** Whether every line fits the row after the connector and holds only characters whose cells the mod counts. */
const fits = (lines: readonly string[], columns: number) => lines.every(line => !uncounted(line) && line.length <= columns - CONNECTOR.length)

/**
 * A result block as Claude Code draws it under a tool's row in its full view (2.1.353, the pictures of agent-wiki
 * shared/notes/claude-code/2026-12-20-tool-result-pictures-2.1.353.md, section 2.2): `  ⎿  ` in the dim grey, then the
 * head line, then each line after it five cells in, blank ones kept, all in no colour, the terminal's own foreground,
 * as Claude Code draws them. The head is runs, a bold one drawn bold.
 */
function block(el: El, head: readonly Run[], lines: readonly string[], ink: DimInk) {
  const { Box, Text } = el

  return (
    <Box flexDirection="column">
      <Box flexDirection="row">
        <Text color={ink.dim}>{CONNECTOR}</Text>
        {head.map(run => (run.bold ? <Text bold>{run.text}</Text> : <Text>{run.text}</Text>))}
      </Box>
      {lines.map(line => (
        <Box flexDirection="row">
          <Text>{' '.repeat(CONNECTOR.length)}</Text>
          {line !== '' && <Text>{line}</Text>}
        </Box>
      ))}
    </Box>
  )
}

/**
 * Whether a shell result is plain: its output and flags alone (PLAIN), no standard error, run whole, not a command
 * expected to print nothing, no files changed.
 */
function plainShell(output: unknown): output is { stdout: string } {
  if (typeof output !== 'object' || output === null) {
    return false
  }

  const result = output as Record<string, unknown>
  const edits = result.bashEditDiff as { files?: unknown; moreFiles?: unknown } | undefined

  // A flag stored false (`isImage: false`, on most stored results of 2.1.351 to 2.1.353) is no flag.
  return (
    Object.entries(result).every(([key, value]) => PLAIN.has(key) || value === false || value === undefined) &&
    typeof result.stdout === 'string' &&
    result.stderr === '' &&
    result.interrupted === false &&
    result.noOutputExpected !== true &&
    (edits === undefined || (Array.isArray(edits.files) && edits.files.length === 0 && edits.moreFiles === 0 && Object.keys(edits).length === 2))
  )
}

/**
 * A shell command's result in the full view (ctrl+o), as Claude Code draws it (2.1.353, bash-long-dark-ctrlo.png and
 * ps-long-light-ctrlo.png: all 21 lines of `python -I -m this`, no fold): its output's lines in a block (`block`).
 * Undefined for any other result: not plain (`plainShell`), no output (`(No output)` is in the 2.1.353 binary's string
 * pool at 110068042, but no picture shows it) or a blank first line, a line wider than the row (wrapped or cut, no
 * picture shows), or a character whose width the mod does not count.
 */
export function shellTree(el: El, output: unknown, columns: number, ink: DimInk) {
  if (!plainShell(output)) {
    return undefined
  }

  // A Windows program's line ends (\r\n) are line ends; a lone \r stays, a control code the mod does not draw.
  const stdout = output.stdout.replace(/\r\n/g, '\n').replace(/\n+$/, '')
  const [first, ...rest] = stdout.split('\n')

  if (first === undefined || first === '' || !fits([first, ...rest], columns)) {
    return undefined
  }

  return block(el, [{ text: first }], rest, ink)
}

/** Whether a value is a record whose keys are all among `keys`, one of no value aside: a stored record leaves it out. */
const only = (value: unknown, keys: readonly string[]): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && Object.entries(value).every(([key, set]) => keys.includes(key) || set === undefined)

/**
 * A Read's result in the full view, as Claude Code draws a whole text file's (2.1.353, read-dark-ctrlo.png and
 * read-light-ctrlo.png): `Read 3 lines`, its count bold, in a block (`block`). The count is the content's lines: a
 * three-line file stored with its last line end has `numLines` 4 (the demo's stored record, d.ts 2.1.353 Read at
 * 31845), so the mod draws only a content that ends in one line end, whose count the two readings agree on. Undefined
 * for any other: one line (no picture shows its singular), a last line with no line end or a blank one, part of a file,
 * a file cut at the token cap, not text or an Artifact's, an image, a notebook, a PDF.
 */
export function readTree(el: El, output: unknown, ink: DimInk) {
  if (!only(output, ['type', 'file']) || output.type !== 'text' || !only(output.file, ['filePath', 'content', 'numLines', 'startLine', 'totalLines'])) {
    return undefined
  }

  const { content, numLines, startLine, totalLines } = output.file
  const ends = typeof content === 'string' ? content.split('\n').length - 1 : 0

  if (typeof content !== 'string' || !content.endsWith('\n') || content.endsWith('\n\n') || startLine !== 1 || numLines !== totalLines || numLines !== ends + 1 || ends < 2) {
    return undefined
  }

  return block(el, [{ text: 'Read ' }, { text: String(ends), bold: true }, { text: ' lines' }], [], ink)
}

/** A found count's head line: `Found 2 lines`, the count bold. */
const found = (count: number, noun: string): Run[] => [{ text: 'Found ' }, { text: String(count), bold: true }, { text: ` ${noun}` }]

/**
 * A Grep's or a Glob's result in the full view, as Claude Code draws them (2.1.353, grep-dark-ctrlo.png and
 * glob-dark-ctrlo.png): `Found 2 lines` then each matching line, or `Found 3 files` then each file, in a block
 * (`block`), from the records the demo stored (d.ts 2.1.353 Grep at 31408, in content mode, and Glob at 31390). Undefined
 * for any other: one or none found (no picture shows their words), another mode, a list cut at a limit or a time
 * limit, a count that is a floor or disagrees with the list, a folder of its own (`cwd`), a line that does not fit.
 */
export function searchTree(el: El, tool: string, output: unknown, columns: number, ink: DimInk) {
  if (tool === 'Grep' && only(output, ['mode', 'numFiles', 'filenames', 'content', 'numLines', 'totalLines']) && output.mode === 'content' && typeof output.content === 'string') {
    const lines = output.content.split('\n')

    if (output.numLines === lines.length && output.totalLines === lines.length && lines.length >= 2 && fits(lines, columns)) {
      return block(el, found(lines.length, 'lines'), lines, ink)
    }
  }

  if (tool === 'Glob' && only(output, ['filenames', 'durationMs', 'numFiles', 'truncated', 'totalMatches', 'countIsComplete']) && Array.isArray(output.filenames)) {
    const files = output.filenames.filter(name => typeof name === 'string')
    const whole = output.truncated === false && output.countIsComplete !== false && (output.totalMatches === undefined || output.totalMatches === files.length)

    if (whole && files.length === output.filenames.length && output.numFiles === files.length && files.length >= 2 && fits(files, columns)) {
      return block(el, found(files.length, 'files'), files, ink)
    }
  }

  return undefined
}

/**
 * A WebFetch's result in the folded view, as Claude Code draws it under the call's row (2.1.353,
 * nomod-fetchdirect-dark-collapsed.png and its light picture): `Received 577 bytes (200 OK)`, `577 bytes` bold, in a
 * block (`block`), from the record the demo stored (d.ts 2.1.353 WebFetch at 32400). Undefined for any other: a status
 * but 200 OK, a size from 1000 bytes (whose words no picture shows) or of one byte, any field the demo's record did not
 * hold.
 */
export function fetchTree(el: El, output: unknown, ink: DimInk) {
  if (!only(output, ['bytes', 'code', 'codeText', 'result', 'durationMs', 'url']) || output.code !== 200 || output.codeText !== 'OK') {
    return undefined
  }

  const { bytes } = output

  if (typeof bytes !== 'number' || !Number.isInteger(bytes) || bytes < 2 || bytes > 999) {
    return undefined
  }

  return block(el, [{ text: 'Received ' }, { text: `${bytes} bytes`, bold: true }, { text: ' (200 OK)' }], [], ink)
}

/** The palette's marks a call's row draws its bullet in, where Claude Code draws its theme's `success` or `error`. */
type RowInk = { success: string; error: string }

/**
 * The name and argument Claude Code's full view writes on a call's row, as its pictures show them (2.1.353, section 2.2
 * of the note): `Bash(python --version)`, `PowerShell(…)` (the command alone, its description left out), and for a
 * Grep or a Glob `Search(pattern: "beta")` (a Grep's output mode left out). Undefined for any other call: a Read (its
 * path is a link whose address no picture shows), a fetch (its row writes every field of the input, and a reply is
 * drawn under its result), an input field no picture shows on the row, a command of more than one line, a pattern
 * holding a quote or a backslash (how Claude Code escapes them, no picture shows).
 */
function written(tool: string, input: unknown): { name: string; argument: string } | undefined {
  if (SHELL_TOOLS.has(tool) && only(input, ['command', 'description']) && typeof input.command === 'string' && /^[^\n\r]+$/.test(input.command)) {
    return { name: tool, argument: input.command }
  }

  const pattern = field(input, 'pattern')

  if (isSearch(tool, input) && typeof pattern === 'string' && !/["\\]/.test(pattern)) {
    return { name: 'Search', argument: `pattern: "${pattern}"` }
  }

  return undefined
}

/**
 * A finished call's row in the full view (ctrl+o), as Claude Code draws it (2.1.353, bash-short-dark-ctrlo.png,
 * grep-dark-ctrlo.png, glob-dark-ctrlo.png, bash-exit1-dark-ctrlo.png and their light pictures): `● ` in the success
 * mark, or the error mark for a call that errored, then the tool's name bold and its argument in brackets, both in no
 * colour. Only for a row whose result is its own ToolResult: the caller hands an expanded group's rows, which draw their
 * result inline, to Claude Code. Undefined for a call `written` does not know, one still running or stopped (whose
 * bullet no picture shows), or a row wider than the view (wrapped or cut, no picture shows).
 */
export function callRow(el: El, tool: string, input: unknown, state: { isRunning: boolean; isErrored: boolean; isInterrupted: boolean }, columns: number, ink: RowInk) {
  const { Box, Text } = el
  const words = written(tool, input)

  if (words === undefined || state.isRunning || state.isInterrupted || uncounted(words.argument) || `● ${words.name}(${words.argument})`.length > columns) {
    return undefined
  }

  return (
    <Box flexDirection="row">
      <Text color={state.isErrored ? ink.error : ink.success}>{'● '}</Text>
      <Text bold>{words.name}</Text>
      <Text>{`(${words.argument})`}</Text>
    </Box>
  )
}

/** The tools whose full view row names a file alone, by the name Claude Code writes there, with the input fields they take. */
const FILE_ROWS: Readonly<Record<string, { name: string; fields: readonly string[] }>> = {
  Read: { name: 'Read', fields: ['file_path'] },
  Write: { name: 'Write', fields: ['file_path', 'content'] },
  Edit: { name: 'Update', fields: ['file_path', 'old_string', 'new_string', 'replace_all'] },
}

/** The file such a row names, as the tool gave it; undefined for a row that may say more, as a Read of some lines may. */
export function fileOfRow(tool: string, input: unknown): string | undefined {
  const row = Object.hasOwn(FILE_ROWS, tool) ? FILE_ROWS[tool] : undefined

  if (row === undefined || !only(input, row.fields) || typeof input.file_path !== 'string' || /\p{Cc}/u.test(input.file_path)) {
    return undefined
  }

  // An Edit of no text makes a file, which no picture shows the row of.
  return tool === 'Edit' && (typeof input.old_string !== 'string' || input.old_string === '') ? undefined : input.file_path
}

/**
 * A finished call's row in the full view that names `path` (`fileOfRow`), for a file a click would run
 * (Doofess/better-tui#86): as Claude Code writes it, `● Read(C:\dev\setup.exe)`, less its link, which it puts on the path
 * whatever the file (2.1.358, observed: agent-wiki shared/notes/claude-code/
 * 2026-12-29-plain-click-on-a-file-link-mod-handler-2.1.358.md, section 3). A path wider than the view goes on in the next
 * line, where Claude Code cuts it.
 */
export function fileRow(el: El, tool: string, path: string, isErrored: boolean, ink: Partial<RowInk>) {
  const { Text } = el

  return (
    <Text>
      <Text color={isErrored ? ink.error : ink.success}>{'● '}</Text>
      <Text bold>{FILE_ROWS[tool]?.name}</Text>
      {`(${path})`}
    </Text>
  )
}

/**
 * A `Write`'s output (d.ts 2.1.358 BuiltinToolResults Write at 32517) where Claude Code draws it under a heading that names
 * the file, over its preview: one that made a file, not held for review.
 */
export function madeFile(tool: string, output: unknown): { filePath: string; content: string } | undefined {
  const { type, filePath, content, staged } = (output ?? {}) as Record<string, unknown>
  const isMade = tool === 'Write' && type === 'create' && staged !== true && typeof filePath === 'string' && typeof content === 'string'

  return isMade ? { ...(output as object), filePath, content } : undefined
}

/**
 * Whether Claude Code shows the new file at `path` as a plan, `/plan to preview` alone (2.1.358, observed): its path begins
 * with the plans folder's, letter for letter, so not where it has other slashes or its drive another case. The folder is
 * the one the `plansDirectory` setting names from the session's folder `root`, where that is in `root`, `~` a name as any
 * other; else `plans` in the config folder `config`.
 */
export function isPlan(path: string, setting: unknown, root: string, config: string): boolean {
  const folder = (text: string) => fileAt(`${text}/plan.md`, root, '')?.path.slice(0, -'plan.md'.length)
  const project = folder('.')
  const named = typeof setting === 'string' && setting !== '' ? folder(/^(?:[A-Za-z]:)?[\\/]/.test(setting) ? setting : `./${setting}`) : undefined
  const plans = project !== undefined && named?.startsWith(project) ? named : config === '' ? undefined : folder(`${config}/plans`)

  return plans !== undefined && path.startsWith(/^[A-Za-z]:/.test(plans) ? plans.replace(/\//g, '\\') : plans)
}

/**
 * The cells at a row's right end that Claude Code leaves blank past a new file's heading, and past what stands under a fold of
 * its preview (2.1.358, observed at 20 to 130 columns).
 */
const RIGHT = 5

/** The cells of a row for the words of those two, which begin where the heading's do after the connector. */
const besideConnector = (columns: number) => Math.max(1, columns - CONNECTOR.length - RIGHT)

/** What Claude Code says of a new file, in a heading `wroteHeading` draws, before the file's path. */
function wroteWords(content: string): Run[] {
  // A line end closes a line and begins none, and an empty file has no line (2.1.358, observed).
  const count = content === '' ? 0 : content.split('\n').length - (content.endsWith('\n') ? 1 : 0)

  return [{ text: 'Wrote ' }, { text: `${count} `, bold: true }, { text: `${count === 1 ? 'line' : 'lines'} to ` }]
}

/**
 * `text` in the rows Claude Code breaks it into where a row holds `width` cells (2.1.358, observed on its own headings at
 * 20 to 130 columns): between words, whose blank stays at its row's end; a word longer than a row is cut anywhere, and
 * begins on a row of its own only where that takes no more rows. After a full row the blank begins the next one, and
 * takes a cell there, though it is not drawn. The rows together are `text`.
 */
function wrapped(text: string, width: number): string[] {
  const rows: string[] = []
  let row = ''
  const end = () => {
    rows.push(row)
    row = ''
  }

  text.split(' ').forEach((word, i) => {
    if (i > 0) {
      if (cellsOf(row) >= width) {
        end()
      }

      row += ' '
    }

    const cells = cellsOf(word)
    const room = width - cellsOf(row)

    if (cells <= width) {
      if (cells > room) {
        end()
      }

      row += word
      return
    }

    if (Math.floor((cells - 1) / width) <= Math.floor((cells - room - 1) / width)) {
      end()
    }

    for (const character of charactersOf(word)) {
      if (cellsOf(row + character) > width) {
        end()
      }

      row += character
    }
  })

  return [...rows, row]
}

/**
 * The path Claude Code is handed in place of `path`, for the heading that `wroteHeading`'s is laid over: a relative one,
 * which it draws as it is and with no link (2.1.358, observed; a whole path is a link, whatever the file). It is the
 * file's name, by whose ending Claude Code colours the preview, or by the whole of it (`Makefile`, `CMakeLists.txt`,
 * `Dockerfile.dev`: the 2.1.358 binary's globs at 71338993 and 71340529). A file that runs (`runs`) has its ending
 * alone, or its name where it has none, so that where the plugin fails nothing names it.
 *
 * It never takes more rows than `path` would, at any width: it is one word, no wider than the name, and each of its
 * characters is one cell, so it fills its rows and leaves no cell blank. Hence `_` for a blank, where Claude Code could
 * break it, and for what is not ASCII, as two cells may not fit at a row's end; no known ending or name has either.
 */
export function standIn(path: string, runs: boolean): string {
  const name = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1)
  const word = charactersOf(name)
    .map(character => (/^[!-~]$/.test(character) ? character : '_'.repeat(Math.min(cellsOf(character), 1))))
    .join('')
  const dot = word.lastIndexOf('.')

  return runs && dot > 0 ? `_${word.slice(dot)}` : word
}

/** The part of `text` a row draws that holds the characters `from` to `to` of a line, where `text` begins at `start`. */
const partOf = (text: string, start: number, from: number, to: number) => text.slice(Math.max(0, from - start), Math.max(0, to - start))

/** The parts of a line's first texts, `runs`, on the row that holds its characters `from` to `to`. */
function runsOf(runs: readonly Run[], from: number, to: number): Run[] {
  const parts: Run[] = []
  let start = 0

  for (const run of runs) {
    parts.push({ ...run, text: partOf(run.text, start, from, to) })
    start += run.text.length
  }

  return parts
}

/**
 * The heading of a new file (Doofess/better-tui#100, #112), which `wroteTree` lays over Claude Code's own: Claude Code's
 * words, `icon` and the path as `shown`, as a tool row has a name: a link to `href`, on each row the path takes, or with
 * no `href`, for a file that a click would run, in that file's colour alone. Its `rows` are each blank to the end; `path`
 * is what Claude Code is handed in place of the file's (`standIn`), and `covers` the rows its own heading takes for that.
 *
 * The rows break where Claude Code's own heading for the file breaks, so that nothing under them moves; the icon and the
 * blanks at the two ends of a link's fill break none, as they stand in the blank cells at a row's end. In a window too
 * narrow for that the blanks go, then the icon.
 *
 * With no icon it is Claude Code's own heading in a terminal that shows no links, the path bold: for over a preview of the
 * mod's there, and over one of a file that has no address.
 */
export function wroteHeading(el: LinkEl, content: string, shown: string, icon: string, columns: number, ink: DimInk & Partial<NameInk>, href?: string) {
  const { Text } = el
  const words = wroteWords(content)
  const before = words.map(run => run.text).join('')
  const pathStart = before.length
  const rowsFor = (path: string) => wrapped(`${before}${path}`, besideConnector(columns))
  const path = standIn(shown, href === undefined)
  let at = 0

  const parts = rowsFor(shown).map((row, i) => {
    // The heading's part this row draws, without the blank a full row left it (`wrapped`).
    const from = i > 0 && row.startsWith(' ') ? at + 1 : at
    const to = at + row.length
    at = to
    return { said: runsOf(words, from, to), isStart: from <= pathStart && pathStart < to, name: partOf(shown, pathStart, from, to) }
  })
  const end = parts.map(({ name }) => name !== '').lastIndexOf(true)
  const drawn = (mark: string, blank: string) =>
    parts.map(({ said, isStart, name }, i) => {
      const label = `${isStart ? `${blank}${mark}` : ''}${name}${i === end ? blank : ''}`
      return { said, label, cells: cellsOf(`${CONNECTOR}${said.map(run => run.text).join('')}${label}`) }
    })
  const forms = href === undefined ? [drawn(icon, '')] : [drawn(icon, ' '), drawn(icon, ''), drawn('', '')]
  const form = forms.find(rows => rows.every(({ cells }) => cells <= columns)) ?? forms.at(-1) ?? []
  const rows: RenderElement[] = form.map(({ said, label, cells }, i) => (
    // `dir`: without it Claude Code, which orders right-to-left letters itself on Windows Terminal, moves the blanks that
    // fill a row that starts with a Hebrew or Arabic letter before its text (2.1.358, observed).
    <Text wrap="truncate-end" dir="ltr">
      <Text color={ink.dim}>{i === 0 ? CONNECTOR : ' '.repeat(CONNECTOR.length)}</Text>
      {said.map(run => (run.bold ? <Text bold>{run.text}</Text> : run.text))}
      {label !== '' && (href !== undefined ? linkTree(el, { text: label, href }, ink) : icon === '' ? <Text bold>{label}</Text> : <Text color={ink.runs}>{label}</Text>)}
      {' '.repeat(Math.max(0, columns - cells))}
    </Text>
  ))

  return { path, covers: rowsFor(path).length, rows }
}

/**
 * The result of a `Write` that made a file: Claude Code's own block, `beneath`, drawn for the heading's `path`, with its
 * heading covered by this one. No tree can take the link off Claude Code's heading or change its look, and it alone draws
 * the preview, but for the mod's own on a light background (`previewTree`, `madeTree`).
 *
 * The heading covers the other as it stands later in the tree and each of its rows is blank to the end; `beneath` is pulled
 * up under it, by layout. An absolute Box would cover it too, but paints over the preview once its top has scrolled away
 * (2.1.358, observed: agent-wiki shared/notes/claude-code/2026-12-30-wrote-row-without-its-link-probes-2.1.358.md).
 */
export function wroteTree({ Box }: El, beneath: RenderElement, { covers, rows }: Pick<ReturnType<typeof wroteHeading>, 'covers' | 'rows'>) {
  return (
    <Box flexDirection="column-reverse">
      <Box flexDirection="column" marginTop={-covers}>
        {beneath}
      </Box>
      <Box flexDirection="column">{rows}</Box>
    </Box>
  )
}

/** The preview of a new file, as `previewTree` draws it. */
type PreviewInk = DimInk & { code: CodeInk['background'] }

/**
 * The preview under a new file's heading in the owner's colours of code (Doofess/better-tui#120), where preview.ts has one.
 * The line numbers have the palette's dim grey, as a plugin has no way to draw the terminal's own colour faint; plain text
 * has none, as Claude Code's. Undefined where Claude Code draws it, as it does where nothing says how wide the window is.
 *
 * On the main screen Claude Code's is the same, but for what a fold says last (2.1.358, observed at 90 and 130 columns).
 * No prop says which key shows the rest there, so a person who has bound another reads Claude Code's own default.
 */
export function previewTree(el: El, { filePath, content }: { filePath: string; content: string }, viewport: { columns: number; isFullscreen?: boolean } | undefined, isExpanded: boolean, ink: PreviewInk) {
  const { Box, Text } = el
  let preview: Preview | undefined

  // A guard: a fault here costs the colours alone, where a hook that fails shows the user an error line.
  try {
    preview = viewport && previewOf(filePath, content, viewport.columns, isExpanded)
  } catch {
    return undefined
  }

  if (viewport === undefined || preview === undefined) {
    return undefined
  }

  const { digits, rows, more } = preview
  const under = more === undefined ? [] : wrapped(`${more}${viewport.isFullscreen === true ? '' : ' (ctrl+o to expand)'}`, besideConnector(viewport.columns))

  // The numbers stand apart from the code, as a row with Hebrew in it is ordered from the right (2.1.358, observed), and in one
  // Text, as Claude Code takes only so many nodes: what a row is made of is counted in preview.ts (`NODES`).
  return (
    <Box flexDirection="column">
      <Box flexDirection="row">
        {/* Never narrower than the numbers are: one of them on two rows would move all under it off their lines. */}
        <Box flexShrink={0}>
          <Text color={ink.dim}>{rows.map(({ number }) => `${' '.repeat(NUMBER_AT)}${number.padStart(digits)} `).join('\n')}</Text>
        </Box>
        <Box flexDirection="column">
          {rows.map(({ runs }) => (
            // Never of two rows, so that each stands by its number, and never of none.
            <Text wrap="truncate-end">
              {runs.length === 0 ? BLANK : runs.map(({ text, kind }) => (kind === 'plain' ? text : <Text color={ink.code[kind]}>{text}</Text>))}
            </Text>
          ))}
        </Box>
      </Box>
      {under.length > 0 && <Text color={ink.dim}>{under.map(row => `${' '.repeat(CONNECTOR.length)}${row.trim()}`).join('\n')}</Text>}
    </Box>
  )
}

/** The result of a `Write` that made a file where all of it is the mod's: the heading's `rows`, then the `preview`. */
export function madeTree({ Box }: El, { rows }: Pick<ReturnType<typeof wroteHeading>, 'rows'>, preview: RenderElement) {
  return (
    <Box flexDirection="column">
      <Box flexDirection="column">{rows}</Box>
      {preview}
    </Box>
  )
}

/**
 * A notice under the logo (d.ts 2.1.352 InfoNotice, 15665): its text, then its slash command after a dot, all in the dim
 * grey, as the d.ts describes Claude Code's: "one dim status line under the logo (the model source, an experiment
 * enrollment, a settings hint), with a trailing `/command`" (15660). The ` · ` before the command is the separator
 * Claude Code's other dim lines use (the welcome logo's `· /rc`, the turn-end line's `· done`); no picture of a notice
 * shows it yet.
 */
export function noticeTree(el: El, text: string, command: string | null, ink: DimInk) {
  const { Box, Text } = el

  return (
    <Box flexDirection="row">
      <Text color={ink.dim}>{command === null ? text : `${text} · /${command.replace(/^\//, '')}`}</Text>
    </Box>
  )
}

/**
 * The line a file's name in it is drawn in, whole and with all a name has: undefined where it holds no name, so that nothing
 * is the mod's to change, and where it takes more than `room` cells, as how Claude Code breaks it no picture shows.
 */
function namedLine(el: LinkEl, { pieces, icon, ink }: Named, room: number) {
  const line = inOneLine(pieces, icon, Number.POSITIVE_INFINITY)

  return pieces.every(({ kind }) => kind === 'text') || line.cells > room ? undefined : namedPieces(el, line.pieces, ink)
}

/** The dot before a row of Claude Code's own words. */
const DOT = '● '

/**
 * Whether a message is the notice of a background command that ended well, in the words and with the task Claude Code gives it
 * (2.1.358, observed: agent-wiki shared/notes/claude-code/2026-12-31-every-place-a-file-name-shows-2.1.358.md, row 9; d.ts
 * 2.1.358 UserMessageTask at 23695: a shell's leaves out `type`, and a `durationMs` is drawn after the words). Every other
 * notice, and the full view's, is Claude Code's.
 */
export const isCommandDone = ({ text, origin, isExpanded, task }: { text: string; origin: { kind: string }; isExpanded?: boolean; task?: { status?: string; type?: string; durationMs?: number } }) =>
  origin.kind === 'task-notification' &&
  isExpanded !== true &&
  task?.status === 'completed' &&
  task.type === undefined &&
  task.durationMs === undefined &&
  /^Background command ".+" completed(?: \(exit code 0\))?$/.test(text) &&
  shownLine(text) === text

/**
 * The row of that notice as Claude Code draws it (the same note): a blank line, the dot in its `success`, here the palette's,
 * and its words in no colour, the files they name in the look of a tool row's (Doofess/better-tui#130). Undefined where the
 * row is Claude Code's (`namedLine`).
 */
export function commandDoneTree(el: El & LinkEl, named: Named, columns: number, success: string | undefined) {
  const { Box, Text } = el
  const line = namedLine(el, named, columns - DOT.length)

  return (
    line && (
      <Box flexDirection="row" marginTop={1}>
        <Text color={success}>{DOT}</Text>
        <Text>{line}</Text>
      </Box>
    )
  )
}

/**
 * What Claude Code writes under its heading for one question answered by one of the options it gave (2.1.358, observed: the
 * same note, row 3; d.ts 2.1.358 BuiltinToolResults AskUserQuestion at 30921). Undefined for any other result: several
 * questions or answers, a typed one, notes, words in place of an answer, a time-out, another round, a line's end in either.
 */
export function answerLine(tool: string, output: unknown): string | undefined {
  if (tool !== 'AskUserQuestion' || !only(output, ['questions', 'answers', 'annotations']) || !only(output.annotations ?? {}, []) || !Array.isArray(output.questions)) {
    return undefined
  }

  const [asked, ...others] = output.questions
  const question = field(asked, 'question')
  const options = field(asked, 'options')

  if (others.length > 0 || typeof question !== 'string' || field(asked, 'multiSelect') !== false || !Array.isArray(options) || !only(output.answers, [question])) {
    return undefined
  }

  const answer = output.answers[question]
  const line = `· ${question} → ${answer}`

  return typeof answer === 'string' && options.some(option => field(option, 'label') === answer) && shownLine(line) === line ? line : undefined
}

/**
 * The result of that question as Claude Code draws it (the same note): a blank line, its dot and the answer's line in the dim
 * grey, its heading in no colour, the files the line names in the look of a tool row's (Doofess/better-tui#130). Undefined
 * where it is Claude Code's (`namedLine`).
 */
export function answerTree(el: El & LinkEl, named: Named, columns: number, ink: DimInk) {
  const { Box, Text } = el
  const line = namedLine(el, named, besideConnector(columns))

  return (
    line && (
      <Box flexDirection="column" marginTop={1}>
        <Box flexDirection="row">
          <Text color={ink.dim}>{DOT}</Text>
          <Text>Answered Claude's questions:</Text>
        </Box>
        <Box flexDirection="row">
          <Text color={ink.dim}>{CONNECTOR}</Text>
          <Text color={ink.dim}>{line}</Text>
        </Box>
      </Box>
    )
  )
}

/** Whether a Grep call names a pattern (its input's `pattern`, d.ts 2.1.353 Grep input at 26391). */
const hasPattern = (input: unknown) => {
  const pattern = field(input, 'pattern')
  return typeof pattern === 'string' && pattern !== ''
}

/**
 * Whether a call is a search the folded line counts as Claude Code's pictures show it: a Glob of a pattern alone, or a
 * Grep of a pattern and at most its output mode (2.1.353's demo calls, `{ pattern: '*' }` and `{ pattern: 'beta',
 * output_mode: 'content' }`; d.ts 2.1.353 Glob and Grep input at 26385 and 26391). A folder or a filter of its own the
 * line may name (the d.ts ToolGroup's `isCallsOnly`: the line shows "paths, patterns" from the calls' input).
 */
const isSearch = (tool: string, input: unknown) =>
  ((tool === 'Glob' && only(input, ['pattern'])) || (tool === 'Grep' && only(input, ['pattern', 'output_mode']))) && hasPattern(input)

/**
 * Whether a call is a shell command the folded line counts as Claude Code's pictures show it: a Bash or PowerShell
 * call of a command and its description alone (2.1.353's demo calls; d.ts 2.1.353 Bash input at 26236), whose result is
 * plain (`plainShell`): no background run or time-out, and no git result the line may show.
 */
const isShell = (call: Call) =>
  SHELL_TOOLS.has(call.tool) &&
  only(call.input, ['command', 'description']) &&
  typeof call.input.command === 'string' &&
  call.input.command !== '' &&
  plainShell(call.output)

/** A folded line, two cells in, its runs in the dim grey, a count's bold. */
function line(el: El, runs: readonly Run[], ink: DimInk) {
  const { Box, Text } = el

  return (
    <Box flexDirection="row">
      <Text color={ink.dim}>{'  '}</Text>
      {runs.map(run => (
        <Text color={ink.dim} bold={run.bold}>
          {run.text}
        </Text>
      ))}
    </Box>
  )
}

/**
 * The folded line of a group of calls, two cells in, its counts bold, all in the dim grey, as Claude Code draws it:
 * - `Read 2 files` for reads alone (2.1.348 and 2.1.353 pictures: docs/images/session-cards.png,
 *   read-dark-collapsed.png; the d.ts 2.1.353 ToolGroup's own example, `Read 3 files`, at 15512);
 * - `Searched for 1 pattern, read 1 file` for one Grep then one Read (2.1.353, the live check of 2026-12-19 on #419,
 *   its line measured in agent-wiki shared/notes/claude-code/2026-12-19-tool-result-draw-shapes-2.1.353.md, section 1;
 *   `Searched for` in the binary's string pool at offset 113073453);
 * - `Ran 1 shell command` for Bash or PowerShell calls alone (2.1.353, bash-short-dark-collapsed.png and
 *   ps-short-dark-collapsed.png, light too), `Ran 2 shell commands` for more (the d.ts example's `ran 2 shell
 *   commands`);
 * - `Searched for 1 pattern` for one Glob or one Grep alone (2.1.353, glob-dark-collapsed.png, grep-dark-collapsed.png).
 * Undefined for a group holding any other call or order of calls, more than one search, a search and more than one
 * read, shell commands with other calls (no picture shows their plurals or order), one still running, failed or
 * stopped, reads that do not each name a file of their own (whether Claude Code counts the same file twice, no picture
 * shows), or a call the line may show more of (`isSearch`, `isShell`): its words are the engine's.
 */
export function groupTree(el: El, calls: readonly Call[], ink: DimInk) {
  if (calls.length === 0 || calls.some(call => call.isRunning || call.isErrored || call.isInterrupted)) {
    return undefined
  }

  const count = (n: number): Run => ({ text: String(n), bold: true })
  const [search, read] = calls

  if (calls.length === 2 && search?.tool === 'Grep' && isSearch(search.tool, search.input) && read?.tool === 'Read' && readPath(read.input) !== undefined) {
    return line(el, [{ text: 'Searched for ' }, count(1), { text: ' pattern, read ' }, count(1), { text: ' file' }], ink)
  }

  if (calls.length === 1 && search !== undefined && isSearch(search.tool, search.input)) {
    return line(el, [{ text: 'Searched for ' }, count(1), { text: ' pattern' }], ink)
  }

  if (calls.every(isShell)) {
    return line(el, [{ text: 'Ran ' }, count(calls.length), { text: calls.length === 1 ? ' shell command' : ' shell commands' }], ink)
  }

  const paths = calls.map(call => readPath(call.input))

  if (calls.some(call => call.tool !== 'Read') || paths.some(path => path === undefined) || new Set(paths).size !== paths.length) {
    return undefined
  }

  return line(el, [{ text: 'Read ' }, count(calls.length), { text: calls.length === 1 ? ' file' : ' files' }], ink)
}
