/**
 * The rows Claude Code writes in its own words that may name a file: the notice of a background task, the result of Claude's
 * questions, and what a slash command printed. The mod draws one only to give the files the look of a tool row's
 * (Doofess/better-tui#130, #136, #139), all else to the cell as Claude Code does: its marks, its words, the rows they take
 * and where they stand (2.1.358, observed: agent-wiki shared/notes/claude-code/
 * 2027-01-01-how-claude-code-draws-question-answers-and-task-notices-2.1.358.md, and for a command's output
 * 2026-12-31-every-place-a-file-name-shows-2.1.358.md, its folded row 12, and the note `printedOf` names). So each has a
 * reader, undefined for a row of a shape not seen there, and a drawing, undefined where the row names no file: both are then
 * Claude Code's.
 *
 * The dot of the first two and a command's error have the theme's own colour, by its name there, and not the palette's: one
 * conversation holds the same rows drawn by Claude Code, and two greens in it look like two meanings. The words in grey have
 * the palette's, as every other the mod draws.
 */
import type { Elements, RenderElement, RenderPropsOf, ThemeKey } from 'claude-code'

import { CONNECTOR } from './diff'
import { startsBlock } from './markdown'
import { type PiecedText, withNames } from './named'
import { LOOSE_UNDERSCORE } from './names'
import { field, only } from './records'
import { isShownAsIs } from './shown'

type El = Pick<Elements['terminal'], 'Box' | 'Text' | 'Link'>

/** The dot before such a row, where it was seen: on a Mac the mod draws neither (register.tsx, `hasBullet`). */
const DOT = '● '

/**
 * `text` with a blank for each line's end, as Claude Code draws a question and a notice. Undefined where one stands at an end or
 * beside another blank, as whether it draws both was not seen.
 */
const inOneRow = (text: string): string | undefined => (/^\n|\s\n|\n\s|\n$/.test(text) ? undefined : text.replace(/\n/g, ' '))

/**
 * `body` after `mark`, as Claude Code sets a text: it breaks the text by words, from the column after the mark to the last one
 * of the window's `columns`, and begins every line of it there.
 */
function afterMark({ Box, Text }: El, mark: string, colour: string | undefined, body: RenderElement, columns: number) {
  return (
    <Box flexDirection="row">
      <Box flexShrink={0}>
        <Text color={colour}>{mark}</Text>
      </Box>
      <Box width={Math.max(1, columns - mark.length)}>{body}</Box>
    </Box>
  )
}

/** What a notice says: its dot's colour by how the task ended, whether the task is an agent, its words, and how long it ran where Claude Code says so. */
export type Notice = { dot: ThemeKey; isAgent: boolean; text: string; time: string | undefined }

/** The dot of each end (d.ts 2.1.358 UserMessageTask.status at 23705) but `stopped`, which no notice that names a file was seen with. */
const DOTS: Readonly<Record<string, ThemeKey>> = { completed: 'success', failed: 'error', killed: 'warning' }

/**
 * `0s`, `1m 5s`, `1h 22m 57s`, `1d 1h 1m`: a duration as Claude Code's notice has it, its first unit and the two after it, by
 * whole seconds under a minute and by the nearest one from there on (the note above, section 2).
 */
function ranFor(ms: number): string {
  const seconds = ms < 60_000 ? Math.max(0, Math.floor(ms / 1000)) : Math.round(ms / 1000)
  const units = [
    [Math.floor(seconds / 86_400), 'd'],
    [Math.floor(seconds / 3600) % 24, 'h'],
    [Math.floor(seconds / 60) % 60, 'm'],
    [seconds % 60, 's'],
  ] as const
  const first = units.findIndex(([count]) => count > 0)

  return units
    .slice(first)
    .slice(0, 3)
    .map(([count, unit]) => `${count}${unit}`)
    .join(' ')
}

/**
 * What a message says that is the notice of an agent or of a background command, whatever way it ended. Undefined for any
 * other, some notices among them: one that stands for several, which names none, a monitor's, a workflow's, and the full
 * view's.
 */
export function noticeOf({ text, origin, isExpanded, task }: RenderPropsOf['UserMessage']): Notice | undefined {
  const [, kind] = /^(Agent|Background command) "/.exec(text) ?? []
  const status = task?.status ?? ''
  const dot = Object.hasOwn(DOTS, status) ? DOTS[status] : undefined
  const row = inOneRow(text)

  // A task that says its kind is no shell and no agent of this PC's.
  if (origin.kind !== 'task-notification' || isExpanded || task === undefined || task.type !== undefined || kind === undefined || dot === undefined || row === undefined || !isShownAsIs(row)) {
    return undefined
  }

  return { dot, isAgent: kind === 'Agent', text: row, time: task.durationMs === undefined ? undefined : ranFor(task.durationMs) }
}

/** That notice with its files' names, `named` being its text's: undefined where it names none. */
export function taskNoticeTree(el: El, { dot, time }: Notice, named: PiecedText, columns: number, dim: string | undefined) {
  const { Box, Text } = el
  const ran = time === undefined ? '' : `· ${time}`
  const text = withNames(el, named, columns - DOT.length, ran && ` ${ran}`)

  return (
    text && (
      <Box marginTop={1}>
        {afterMark(
          el,
          DOT,
          dot,
          <Text>
            {text}
            {ran !== '' && ' '}
            {ran !== '' && <Text color={dim}>{ran}</Text>}
          </Text>,
          columns,
        )}
      </Box>
    )
  )
}

/** What the result of Claude's questions says: its heading, and a line for each question, one in a text of its own. */
export type Said = { heading: string; text: string }

/** The questions of a call or of its result, their options' labels with them; undefined for a question that gives none. */
function questionsOf(value: unknown): { question: string; labels: string[] }[] | undefined {
  const asked = field(value, 'questions')

  if (!Array.isArray(asked)) {
    return undefined
  }

  const questions = asked.flatMap(each => {
    const question = field(each, 'question')
    const options = field(each, 'options')
    const labels = Array.isArray(options) ? options.map(option => field(option, 'label')) : []

    return typeof question === 'string' && labels.length > 0 && labels.every(label => typeof label === 'string') ? [{ question, labels }] : []
  })

  return questions.length === asked.length ? questions : undefined
}

/** Such a result of `lines`, undefined where one of them is not known or there is none. */
function saidOf(heading: string, lines: readonly (string | undefined)[]): Said | undefined {
  const text = lines.join('\n')

  return lines.length === 0 || lines.includes(undefined) || !isShownAsIs(text) ? undefined : { heading, text }
}

/**
 * What Claude Code says of Claude's questions once they are answered, by the result's `output`: each question that has an
 * answer, and the answer as it is stored, be it an option, several or the person's own words. Undefined for a result that
 * holds more, of which it says more: notes, words in place of an answer, a time-out, another round.
 */
export function answersOf(output: unknown): Said | undefined {
  const questions = questionsOf(output)

  if (questions === undefined || !only(output, ['questions', 'answers', 'annotations'])) {
    return undefined
  }

  const { answers, annotations = {} } = output
  const asked = questions.map(({ question }) => question)

  // An option's preview it does not say.
  if (!only(answers, asked) || !only(annotations, asked) || !Object.values(annotations).every(each => only(each, ['preview']))) {
    return undefined
  }

  const answered = Object.entries(answers)

  // One after another as they were asked: how it orders any others was not seen.
  if (answered.map(([question]) => question).join('\n') !== asked.filter(question => Object.hasOwn(answers, question)).join('\n')) {
    return undefined
  }

  return saidOf(
    "Answered Claude's questions:",
    answered.map(([question, answer]) => {
      const row = inOneRow(question)
      return row === undefined || typeof answer !== 'string' || answer === '' ? undefined : `· ${row} → ${answer}`
    }),
  )
}

/** The results of a call the person refused, as they are stored; any other error Claude Code draws in its own words. */
const REFUSED = /^(?:User rejected tool use$|Error: The user doesn't want to proceed with this tool use\. )/

/**
 * What Claude Code says of Claude's questions where the person refused them, which their result `output` says and no more:
 * each question of the call's `input`, its options after it.
 */
export function refusedOf(input: unknown, output: unknown): Said | undefined {
  const questions = questionsOf(input)

  if (questions === undefined || typeof output !== 'string' || !REFUSED.test(output)) {
    return undefined
  }

  return saidOf(
    "Declined to answer Claude's questions:",
    questions.map(({ question, labels }) => {
      const row = inOneRow(question)
      return row === undefined || labels.join('').includes('\n') ? undefined : `· ${row} (${labels.join(' / ')})`
    }),
  )
}

/** Such a result with its files' names, `named` being its text's: undefined where it names none. */
export function saidTree(el: El, heading: string, named: PiecedText, columns: number, dim: string | undefined) {
  const { Box, Text } = el
  const text = withNames(el, named, columns - CONNECTOR.length)

  return (
    text && (
      <Box flexDirection="column" marginTop={1}>
        <Box flexDirection="row">
          <Text color="inactive">{DOT}</Text>
          <Text>{heading}</Text>
        </Box>
        {afterMark(el, CONNECTOR, dim, <Text color={dim}>{text}</Text>, columns)}
      </Box>
    )
  )
}

/**
 * What may be drawn as other than itself where Claude Code reads a command's output as Markdown: the marks of code, emphasis,
 * links, tags, entities and tables, an address, an issue's number, and a `\` before a mark or a line's end. Not one before a
 * full stop, which it was seen to keep (`~\.claude\CLAUDE.md`). Two marks of a pair may stand on two lines.
 */
const MARKS = /[`*[\]<|&@]|~.*~|:\/\/|www\.|#\d|\\[\n!-\-/:-@[-`{-~]/is
/** A line that makes the one above it a heading, or the head of a table of one column. */
const UNDER = /^(?:=+|:?-+:?)$/

/**
 * What a slash command printed, where it is plain text, in any number of rows. Undefined for any other, which stays Claude
 * Code's own: one in which its reading as Markdown may change a character, and one of a shape whose cells were not seen, with
 * a blank line, with a line that starts or ends in a blank, or an error of several lines (2.1.358, observed: agent-wiki
 * shared/notes/claude-code/2027-01-01-names-in-shell-descriptions-and-command-cards-2.1.358.md, "Claude Code's own cells in
 * the card").
 */
export function printedOf({ text, isErrored }: RenderPropsOf['CommandOutput']): string | undefined {
  const lines = text.split('\n')
  const isPlain = lines.every(line => /^\S(?:.*\S)?$/.test(line) && !startsBlock(line) && !UNDER.test(line)) && isShownAsIs(text) && !MARKS.test(text) && !LOOSE_UNDERSCORE.test(text)

  return isPlain && !(isErrored && lines.length > 1) ? text : undefined
}

/**
 * That output with its files' names, `named` being its text's, in a card's `room`, an error in the theme's own red, as Claude
 * Code's is: undefined where it names none.
 */
export function printedTree(el: El, named: PiecedText, room: number, dim: string | undefined, isErrored: boolean) {
  const text = withNames(el, named, room - CONNECTOR.length)

  return text && afterMark(el, CONNECTOR, dim, <el.Text color={isErrored ? 'error' : undefined}>{text}</el.Text>, room)
}
