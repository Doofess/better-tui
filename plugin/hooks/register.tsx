import { atom, derive, read, update } from 'claude-code'
import type { Elements, EngineInterface, Register, RenderElement, SessionContextBreakdown, Timer } from 'claude-code'

import type { BarData, PromptTimes, TurnRecord } from '../types'
import {
  barInk,
  cellsOf,
  effortRole,
  familyOf,
  goldLetters,
  HEADROOM,
  modelRole,
  type BarInk,
  layout,
  type Layout,
  MARGIN,
  type Overflow,
  widthOf,
  withoutBrackets,
} from './bar'
import { envBackground, fragmentFolders, isSettingsText, readBackground, resolveBackground, terminalBackground, terminalSettings, themeBackground, themeFile, themeKind } from './background'
import { nerdFont, terminalFont, vscodeFont, vscodeSettings } from './font'
import { type IconSet, iconAt, iconText, labelIcon, type SymbolSet, type ToolSite } from './icons'
import { type AgentColour, chipFill, chipOf, type CodeInk, codeInk, conversions, correct, type DiffInk, diffInk, type Kind, kindOf, type NameInk, nameInk, PILL_COLOUR, palette, REFERENCE, REFERENCE_COLOURS, tracks, type Palette, type Role } from './colour'
import { changedRows, changedTree } from './changed'
import { changedFiles } from './changes'
import { answersOf, noticeOf, printedOf, printedTree, refusedOf, saidTree, taskNoticeTree } from './claude-rows'
import { addPlugin, colourOf, type Definitions, definitions, keptColour, lookedUpBefore } from './definitions'
import { diffTree } from './diff'
import { foldersRanIn } from './folder'
import { movesTree } from './gitstep'
import { field } from './records'
import { callRow, fetchTree, fileOfRow, fileRow, groupTree, isPlan, madeFile, madeTree, noticeTree, previewTree, readTree, SHELL_TOOLS, searchTree, shellTree, wroteHeading, wroteTree } from './results'
import { CYCLE_HINT, DEFAULT_HINT, hintLine, type HintPiece } from './hint'
import { folders, noColourIn } from './home'
import { cutName, cutTo, type FileAt, fileAt, type Files, isNetwork, type Linked, linkTree, nameOnRow, outdate, pathOutside, pathShown, placeAt, relative, type RowName, webLink, whatIsAt } from './links'
import { namedPieces, namedText, type PiecedText, plainText } from './named'
import { type Base, fileGiven, fileNamesIn, inOneLine, piecesOf, piecesOfFile, type TextPiece, WHOLE } from './names'
import { badgeLinks, gitlabHost, remoteRepo } from './remotes'
import { patchOf } from './patch'
import { type Reply, replyReader, replyTree } from './reply'
import { separatorSpan } from './row'
import { clickRuns, isScript, namesScript, type Opening, scriptEditors } from './runs'
import { shownLine, shownText } from './shown'
import { type Found, themeFor, type Themed } from './theme'

export type { BarData, Overflow, Palette, Role, TurnRecord }
export { chipFill, codeInk, conversions, correct, diffInk, kindOf, nameInk, PILL_COLOUR, palette, REFERENCE, REFERENCE_COLOURS, tracks }
export { barInk, fmtReset, fmtSession, layout } from './bar'
export { remoteRepo } from './remotes'
export { envBackground, resolveBackground, terminalBackground, terminalSettings, themeBackground, themeFile }
export { LIGHT_REFERENCE } from './background'
export { fileAt, looksLikePath, shortAddress } from './links'
export { clickRuns, editorsIn } from './runs'

/**
 * The terminal background the mod draws on (background.ts finds it): every draw reads it, so a new one draws every
 * row again in its colours. REFERENCE, today's dark background, until the session's start finds the terminal's; a new
 * conversation in the same process empties it, and `putBack` writes it again.
 */
const backgroundAtom = atom({ plugin: 'better-tui', key: 'background' } as const, REFERENCE)

/**
 * The colours of the last background asked for: the palette, the status bar's (the palette and the meter tracks), a
 * diff's (colour.ts `diffInk`, #416), the code's in it (`codeInk`, Doofess/better-tui#118) and a tool row's names'
 * (`nameInk`, Doofess/better-tui#112), the one cache of all five. Built when the background is found, before the draws
 * that read it, so a draw only reads them (after a hot reload, which empties the module, the first draw builds them again).
 */
type Inks = { ink: Palette; bar: BarInk; diff: DiffInk; code: CodeInk; names: NameInk }

let inks: (Inks & { background: string }) | undefined

function inkFor(background: string): Inks {
  if (inks?.background !== background) {
    const ink = palette(background)
    inks = { background, ink, bar: barInk(ink, tracks(background)), diff: diffInk(background), code: codeInk(background), names: nameInk(background) }
  }

  return inks
}

/** What a draw reads under NO_COLOR: no colour for any role. */
const NO_INK = Object.fromEntries(Object.keys(inkFor(REFERENCE).ink).map(role => [role, undefined])) as Readonly<Record<keyof Palette, undefined>>

type Ink = Palette | typeof NO_INK

/** The status bar's colours under NO_COLOR: none. */
const NO_BAR_INK: BarInk = { ...NO_INK, tracks: { low: undefined, mid: undefined, high: undefined, max: undefined, spent: undefined } }

/**
 * The palette key a mark (an icon, a card border) of a role's colour is drawn in: its hue's mark, which on a light
 * background reads at 4.5:1 where its word reads at 7:1 (orange's word at 4.5:1 too, #385), and on dark is its word's
 * colour; a grey's is the grey.
 */
const markOf = (role: Role): keyof Palette => (role === 'text' || role === 'dim' ? role : `${role}Mark`)

/**
 * An agent's name on its row, after the verb, as runs of Text (#348): where its definition sets a colour and colour is
 * drawn, a chip (the name in black on its colour's fill, a space each side), else the name in the text colour; before
 * it either way, outside the chip, an arrow with a space each side in the text colour (#363; the arrow for the colon,
 * U+2192, one cell, #408, the owner's: `Running Subagent → <chip>`). A row too narrow for it whole takes `nameCut`
 * cells off the name, which ends in `…` and keeps at least that (#408, Q30, the owner's).
 */
function agentName(ink: Ink, colour: AgentColour | undefined, type: string, nameCut = 0): { text: string; color?: string; backgroundColor?: string }[] {
  const fill = colour === undefined ? undefined : ink[chipOf(colour)]
  const name = nameCut > 0 ? cut(type, Math.max(1, type.length - nameCut)) : type

  return fill === undefined
    ? [{ text: ` → ${name}`, color: ink.text }]
    : [
        { text: ' → ', color: ink.text },
        { text: ` ${name} `, color: ink.chipText, backgroundColor: fill },
      ]
}

/** The spaces between an agent row's head and its activity, the transcript's and the task list's. */
const ACTION_GAP = 2
/** The spaces before an agent row's time and tokens after its activity; in the task list the fewest. */
const TAIL_GAP = 3
/** The fewest spaces before a narrow agent row's time and tokens, its activity gone (#408, Q30, the owner's). */
const NARROW_GAP = 1

/**
 * How a row with no room for its activity fits `spare` cells (its columns less its head and tail, no gap): the gap
 * before the tail, at most `widest` and at least NARROW_GAP, then `nameCut`, the cells the name gives up, at most
 * `nameMax` (it keeps its `…`). Where that is not enough, last of all the token count drops with its separator,
 * `tokenCells` cells (`keepTokens` false), and the name takes back what that frees, before the gap does (#408, the
 * owner's Q30 and Q31). A row whose `tokenCells` is 0 keeps its tokens.
 */
const narrowFit = (spare: number, widest: number, nameMax: number, tokenCells: number): { gap: number; nameCut: number; keepTokens: boolean } => {
  const fit = (cells: number) => {
    const gap = Math.max(NARROW_GAP, Math.min(widest, cells))

    return { gap, nameCut: Math.max(0, gap - cells) }
  }
  const kept = fit(spare)

  if (kept.nameCut <= nameMax || tokenCells === 0) {
    return { gap: kept.gap, nameCut: Math.min(nameMax, kept.nameCut), keepTokens: true }
  }

  const dropped = fit(spare + tokenCells)

  return { gap: dropped.gap, nameCut: Math.min(nameMax, dropped.nameCut), keepTokens: false }
}

/** One run of an agent row's Text: its words, colours and boldness. */
type Run = { text: string; color?: string; backgroundColor?: string; bold?: boolean }

/** What an agent row is laid out from (`fitAgentRow`). */
type AgentRowParts = {
  /** The cells the row has, the task list's after its nesting; infinite where the engine gives none. */
  columns: number
  /** The cells the row draws whatever its width besides its head and figures: the transcript's icon and mark. */
  fixed: number
  /** The head with its name whole, and the same head with `nameCut` cells off the name. */
  head: Run[]
  cutHead: (nameCut: number) => Promise<Run[]>
  /** The agent's type, the name the head shows. */
  type: string
  /** What the agent does now, the files it names among it. */
  activity: PiecedText
  /** Its elapsed time; undefined where it has none to keep (a finished agent the mod never saw), its tokens alone. */
  time: string | undefined
  /** Its token figure (`72k`). */
  tokens: string
  /** Whether the gap before the figures reaches the right edge (the task list's) rather than being TAIL_GAP. */
  toEdge: boolean
}

/**
 * An agent row laid out to its columns, the transcript's and the task list's (#408, the owner's Q30 and Q31): the
 * activity cut first, then, with no cell left for it, dropped with its gap, then the gap before the figures narrowed,
 * then the name cut, then last of all the tokens dropped (`narrowFit`), so the row stays one line. `activity` is as the row
 * draws it (`inOneLine`), undefined when dropped; `gap` is the spaces before `figures`.
 */
async function fitAgentRow(parts: AgentRowParts): Promise<{ head: Run[]; activity?: readonly TextPiece[]; gap: number; figures: string }> {
  const tokenText = parts.time === undefined ? parts.tokens : ` · ${parts.tokens}`
  const whole = `${parts.time ?? ''}${tokenText}`
  // The row's cells but for the activity, its gap and the gap before the figures.
  const spare = parts.columns - parts.fixed - widthOf(parts.head) - whole.length
  const room = spare - ACTION_GAP - TAIL_GAP

  if (room >= 1) {
    const { pieces, cells } = inOneLine(parts.activity.pieces, parts.activity.icon, room)
    const gap = parts.toEdge && Number.isFinite(spare) ? Math.max(TAIL_GAP, spare - ACTION_GAP - cells) : TAIL_GAP

    return { head: parts.head, activity: pieces, gap, figures: whole }
  }

  const fit = narrowFit(spare, parts.toEdge ? Number.POSITIVE_INFINITY : TAIL_GAP, parts.type.length - 1, parts.time === undefined ? 0 : tokenText.length)

  return {
    head: fit.nameCut > 0 ? await parts.cutHead(fit.nameCut) : parts.head,
    gap: fit.gap,
    figures: fit.keepTokens ? whole : (parts.time ?? ''),
  }
}

/** What an agent row draws of what the agent does, its pieces as the row has room for them, after the gap. */
const activityTree = (el: Pick<Elements['terminal'], 'Text' | 'Link'>, pieces: readonly TextPiece[], text: string | undefined, names: Partial<NameInk>) => (
  <el.Text color={text}>
    {' '.repeat(ACTION_GAP)}
    {namedPieces(el, pieces, names)}
  </el.Text>
)

/** Where an agent row is drawn: the transcript's tool row, or the task list under the hint line. */
type AgentPlace = 'transcript' | 'taskList'

/**
 * The head of an agent row, the transcript's or the task list's by `place` (#356): the state word bold in the text
 * colour, as the arrow after it (#369, Doofess/better-tui#108, the owner's), the agent's name (`agentName`), then the
 * model after its icon in its family's colour (Fable's in the bar's still gold gradient, bold, running or finished,
 * #467) and the effort level after its icon in the level's, both icons the status bar's own, of the set `icons`. In the
 * task list the state word is `Subagent` alone, running or finished (#408, the owner's).
 */
function agentHead(ink: Ink, colour: AgentColour | undefined, row: ReturnType<typeof agentRow>, icons: IconSet, place: AgentPlace, nameCut = 0): Run[] {
  const modelRole = (row.model === undefined ? undefined : modelColour(row.model)) ?? 'text'
  const effortRole = (row.effort === undefined ? undefined : effortColour(row.effort)) ?? 'text'
  // Fable's name in the bar's gold gradient, its icon in the first letter's colour, the bar's word colour (#467);
  // every other model's name in its family's colour, its icon in that colour's mark.
  const gold = row.model !== undefined && familyOf(row.model) === 'fable' ? goldLetters(row.model) : undefined
  const model: Run[] =
    row.model === undefined ? [] : gold === undefined ? [{ text: row.model, color: ink[modelRole], bold: false }] : gold.map(letter => ({ text: letter.text, color: ink[letter.color], bold: true }))
  const modelIcon: Run = { text: iconText(icons, 'model'), color: gold === undefined ? ink[markOf(modelRole)] : ink[gold[0]?.color ?? modelRole] }
  const effortIcon: Run = { text: ` ${iconText(icons, 'effort')}`, color: ink[markOf(effortRole)] }

  return [
    { text: place === 'taskList' ? 'Subagent' : row.verb, color: ink.text, bold: true },
    ...agentName(ink, colour, row.type, nameCut),
    ...(row.model === undefined
      ? []
      : [
          { text: ' · ', color: ink.text },
          modelIcon,
          ...model,
        ]),
    ...(row.effort === undefined
      ? []
      : [effortIcon, ...effortLetters(row.effort).map(run => ({ text: run.text, color: ink[run.color], bold: run.bold }))]),
  ]
}

/** Claude Code's own wrapper lines around a pasted block: `<pasted_content …>` and `</pasted_content …>`. */
const WRAPPER = /^[ \t]*<\/?pasted_content\b[^>\n]*>[ \t]*(?:\r?\n|$)/gm

/** The prompt as typed, with the paste wrapper lines taken out. */
export function promptText(text: string): string {
  return text.replace(WRAPPER, '')
}

/**
 * A prompt's key in the store: its length and the 64-bit FNV-1a hash of its text (one UTF-16 unit a step), so the store
 * never holds the text. Two prompts of one length that share 32 bits of hash (`declinate`, `macallums`) would share
 * records; 64 bits make that about 4e9 times less likely. The sum runs in four 16-bit limbs, lowest first, as no
 * Number holds 64 bits: the prime is 2^40 + 0x1b3.
 */
function promptKey(text: string): string {
  let [v0, v1, v2, v3] = [0x2325, 0x8422, 0x9ce4, 0xcbf2]

  for (let i = 0; i < text.length; i++) {
    v0 ^= text.charCodeAt(i)
    const t0 = v0 * 0x1b3
    const t1 = v1 * 0x1b3 + (t0 >>> 16)
    const t2 = v2 * 0x1b3 + (v0 << 8) + (t1 >>> 16)
    v3 = (v3 * 0x1b3 + (v1 << 8) + (t2 >>> 16)) & 0xffff
    v0 = t0 & 0xffff
    v1 = t1 & 0xffff
    v2 = t2 & 0xffff
  }

  const hex = [v3, v2, v1, v0].map(limb => limb.toString(16).padStart(4, '0')).join('')

  return `${text.length}:${hex}`
}

/** `HH:MM`, 24-hour, in the machine's local time. */
export function clock(ms: number): string {
  const at = new Date(ms)
  const two = (n: number) => String(n).padStart(2, '0')

  return `${two(at.getHours())}:${two(at.getMinutes())}`
}

/** `isSentence`: the detail is a sentence in Claude's own words, and no name, address or command. */
type Described = { site: ToolSite; verb: [string, string]; detail: string; isSentence?: true }
type RowState = 'running' | 'done' | 'failed' | 'stopped'

const asString = (value: unknown): string => (typeof value === 'string' ? value : '')

/** The cut to `width` cells: the end becomes `…` when anything was dropped. */
function cut(text: string, width: number): string {
  if (text.length <= width) {
    return text
  }

  return width <= 0 ? '' : `${text.slice(0, width - 1)}…`
}

const firstLine = (text: string): string => (text.split(/\r?\n/)[0] ?? '').trim()

/**
 * Drops a map's or set's oldest entries (by first insertion) until it holds `cap`, but none that `live` names: a
 * row's claim on a record still kept, which dropped would let the row claim again. Returns what it dropped.
 */
export function capMap(map: Map<string, unknown> | Set<string>, cap: number, live: (key: string) => boolean = () => false): string[] {
  const dropped: string[] = []

  for (const key of [...map.keys()]) {
    if (map.size <= cap) {
      break
    }

    if (!live(key)) {
      map.delete(key)
      dropped.push(key)
    }
  }

  return dropped
}

/** The path a call that works on one file was given: a notebook's, or any other file's. */
const givenPath = (input: unknown): string => asString(field(input, 'file_path') ?? field(input, 'notebook_path'))

/** The folders a row shows its paths from: the one its work is in, and the home folder, '' where nothing says it. */
type RowBase = Pick<Base, 'root' | 'home'>

/** Those of a row of the session's own. */
const rowBase = async ($: EngineInterface): Promise<RowBase> => ({ root: await $.session.root(), home: (await folders($)).home })

/**
 * The place in the icon set (icons.ts), a verb pair (present, past) and a detail for one tool call, in plain words, a path
 * in it from the folder `root` or from the home folder `home` after a `~` (`pathOutside`), whole where that is not known.
 */
export function describeTool(tool: string, input: unknown, { root, home }: RowBase): Described {
  const path = (value: unknown) => {
    const given = asString(value)
    const within = relative(given, root)

    return within.length < given.length || !WHOLE.test(given) ? within : pathOutside(given, home)
  }

  switch (tool) {
    case 'Bash':
    case 'PowerShell': {
      const description = firstLine(asString(field(input, 'description')))
      const said = { site: 'shell', verb: ['Running', 'Ran'] } satisfies Partial<Described>

      return description !== '' ? { ...said, detail: description, isSentence: true } : { ...said, detail: firstLine(asString(field(input, 'command'))) }
    }
    case 'Edit':
    case 'MultiEdit':
      return { site: 'edit', verb: ['Editing', 'Edited'], detail: path(field(input, 'file_path')) }
    case 'Write':
      return { site: 'write', verb: ['Writing', 'Wrote'], detail: path(field(input, 'file_path')) }
    case 'NotebookEdit':
      return { site: 'edit', verb: ['Editing', 'Edited'], detail: path(field(input, 'notebook_path')) }
    case 'Read':
      return { site: 'read', verb: ['Reading', 'Read'], detail: path(field(input, 'file_path')) }
    case 'Glob':
    case 'Grep': {
      const where = path(field(input, 'path'))

      return { site: 'search', verb: ['Searching', 'Searched'], detail: `${asString(field(input, 'pattern'))}${where === '' ? '' : ` in ${where}`}` }
    }
    case 'Skill':
      return { site: 'skill', verb: ['Using skill', 'Used skill'], detail: asString(field(input, 'skill')) }
    case 'AskUserQuestion': {
      const questions = field(input, 'questions')

      return { site: 'question', verb: ['Asking you', 'Asked you'], detail: Array.isArray(questions) ? asString(field(questions[0], 'question')) : '', isSentence: true }
    }
    case 'WebFetch':
      return { site: 'webFetch', verb: ['Fetching', 'Fetched'], detail: asString(field(input, 'url')) }
    case 'WebSearch':
      return { site: 'webSearch', verb: ['Searching', 'Searched'], detail: asString(field(input, 'query')), isSentence: true }
  }

  if (tool.startsWith('mcp__')) {
    const split = tool.indexOf('__', 5)
    const detail = split < 0 ? tool.slice(5) : `${tool.slice(5, split)} ${tool.slice(split + 2)}`

    return { site: 'mcp', verb: ['Calling', 'Called'], detail }
  }

  const values = typeof input === 'object' && input !== null ? Object.values(input) : []
  const first = values.find((value): value is string => typeof value === 'string' && value !== '' && value.length < 60)

  return { site: 'tool', verb: ['Using', 'Used'], detail: first === undefined ? tool : `${tool} ${first}` }
}

const MARK = { running: '', done: '', failed: ' ✗', stopped: ' (stopped)' } as const

/** The row as plain text: `<icon> <Verb> <detail>` plus the mark, cut to `width`, its icon `icons`'s. */
export function rowText(icons: IconSet, d: Described, state: RowState, width: number): string {
  const verb = state === 'running' ? d.verb[0] : d.verb[1]

  return cut(`${iconText(icons, d.site)}${verb} ${d.detail}${MARK[state]}`, width)
}

// Every colour the mod draws is a role of the colour module's palette (./colour.ts), worked out from the terminal
// background; the roles are named after the theme keys whose dark colours they keep on REFERENCE. A model's and an
// effort level's come from the one map the status bar draws them by (./bar.ts).

// An agent row's max: yellow and green in turn, after its icon's red. The row draws every effort colour apart from
// every model's but Fable's (palette.test.tsx), so its rainbow leaves out the bar's orange (Opus's). Fable's name is
// the bar's gold gradient (#467), the owner's gold kept, whose second stop, #ffc400, is all but medium's `warning`,
// #ffc107, as on the bar.
const RAINBOW: Role[] = ['warning', 'success']

/** The palette role for a model name or id, undefined when unknown. */
export const modelColour = modelRole

/** The palette role for an effort level, undefined when unknown. */
export const effortColour = effortRole

/**
 * An effort level as runs of palette roles: xhigh and max letter by letter, as the /effort picker draws them, held
 * still: xhigh's middle letter bold, max's rainbow in the two colours an agent row keeps apart from its model's.
 */
export function effortLetters(level: string): { text: string; color: Role; bold?: true }[] {
  const letters = [...level]

  if (level === 'xhigh') {
    return letters.map((text, i) =>
      i === Math.floor(letters.length / 2) ? { text, color: 'autoAccept', bold: true } : { text, color: 'autoAccept' },
    )
  }

  if (level === 'max') {
    return letters.map((text, i) => ({ text, color: RAINBOW[i % RAINBOW.length] as Role }))
  }

  return [{ text: level, color: effortColour(level) ?? 'text' }]
}

/** The family capitalised (`Sonnet`), or the model as given when the family is unknown, but for a `(…)` at its end. */
function modelName(model: string): string {
  const family = familyOf(model)

  return family === undefined ? withoutBrackets(model) : family.charAt(0).toUpperCase() + family.slice(1)
}

/** The welcome logo's model without a `(…)` at the end of its name, which its effort may follow (`Fable 5.2 with high effort`). */
function logoModel(model: string): string {
  const effort = / with \S+ effort$/.exec(model)?.[0] ?? ''

  return `${withoutBrackets(model.slice(0, model.length - effort.length))}${effort}`
}

/** `0s`, `48s`, `1m 0s`, `12m 5s`, `1h 2m`. */
export function fmtElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))

  if (seconds < 60) {
    return `${seconds}s`
  }

  const minutes = Math.floor(seconds / 60)

  return minutes < 60 ? `${minutes}m ${seconds % 60}s` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

/** `950`, `72k`, `1.2M`, rounded as the status bar does. */
export function fmtTokens(n: number): string {
  if (n < 1000) {
    return String(n)
  }

  if (Math.floor(n / 1000 + 0.5) < 1000) {
    return `${Math.floor(n / 1000 + 0.5)}k`
  }

  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
}

/** What the mod knows of one subagent. */
export type AgentRecord = {
  type: string
  description: string
  model?: string
  effort?: string
  background: boolean
  startedAt: number
  finishedAt?: number
  tokens: number
  action?: string
  /** The file `action` ends with, for a tool that takes one. */
  file?: GivenFile
  /** Whether `action` ends with words of Claude's that may name files (`isInWords`), and not with a command, say, or a pattern. */
  isInWords?: boolean
  /**
   * The folder it works in, its own copy of the project's or the session's, as the session said at its last step; none
   * where that is not known.
   */
  cwd?: string
  /** The id of the agent whose loop spawned it (agent.spawn's `parentAgentId`); absent when the main loop did. */
  parent?: string
  /** Ended by a stop, not by its own answer (TaskStop, a kill): its rows read `(stopped)` (#424). */
  stopped?: true
}

/** The task statuses (d.ts AgentInfo.taskStatus) of an agent that still runs: any other has ended. */
const LIVE: ReadonlySet<string> = new Set(['running', 'pending', 'paused'])

/** The task status (d.ts AgentInfo.taskStatus) of an agent that was stopped (TaskStop, a kill): its rows read `(stopped)`. */
const KILLED = 'killed'

/** An agent row's state word (#348, #408, the owner's): `Running Subagent` while it runs, then `Ran Subagent`. */
const agentVerb = (running: boolean) => (running ? 'Running Subagent' : 'Ran Subagent')

/**
 * The words of an agent row, as they are drawn (`shownLine`: a control character in one costs the row,
 * Doofess/better-tui#123): `finishedAt` set means finished. `definition` is the agent's type as given, which its colour is
 * kept by.
 */
export function agentRow(a: AgentRecord, now: number) {
  const finished = a.finishedAt !== undefined

  return {
    verb: agentVerb(!finished),
    type: shownLine(a.type),
    definition: a.type,
    model: a.model === undefined ? undefined : shownLine(modelName(a.model)),
    effort: a.effort,
    action: finished ? (a.action === 'remote' ? 'remote' : 'done') : shownLine(a.action ?? a.description),
    file: finished || a.action === undefined ? undefined : a.file,
    // What the agent was asked to do is Claude's words too.
    isInWords: a.action === undefined || a.isInWords === true,
    elapsed: fmtElapsed((a.finishedAt ?? now) - a.startedAt),
    tokens: fmtTokens(a.tokens),
  }
}

/** The words of a turn-end line: the duration and the time it ended as `12:34 PM`. */
export function turnLine(r: TurnRecord): { duration: string; done: string } {
  return {
    duration: fmtElapsed(r.durationMs),
    // Newer ICU puts a narrow no-break space before PM; the engine's line has a plain one.
    done: new Date(r.endedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/ /g, ' '),
  }
}

/** Bumped on every change to an agent record and once a second while one runs. */
const agentTick = atom({ plugin: 'better-tui', key: 'agentTick' } as const, 0)

/**
 * Bumped when a finished agent's record changes (a SendMessage resume brings it new steps and a second end), and
 * at the finish itself. Finished rows read this one, not the tick, so they redraw then and not every second.
 */
const agentChange = atom({ plugin: 'better-tui', key: 'agentChange' } as const, 0)

/**
 * Runs `work` once the draw that asks for it is over, as a draw reads no file (#353): what a draw lacks (a type's
 * colour, the font) is read then, and `work` draws the rows again with it. `pending` holds `key` from the ask to the
 * end of the work, so the draws between ask once. A clock that refuses the wait leaves the rows as drawn.
 */
function afterDraw($: EngineInterface, pending: Set<string>, key: string, work: () => Promise<void>): void {
  if (pending.has(key)) {
    return
  }

  pending.add(key)
  const run = async () => {
    try {
      await work()
    } finally {
      pending.delete(key)
    }
  }

  try {
    $.clock.after(0, () => void run().catch(() => undefined))
  } catch {
    pending.delete(key)
  }
}

/**
 * The colour a draw gives agent `type`: the one kept, read with no file. A type with none kept (a row the mod never
 * saw spawn, as after a hot reload, or one dropped past the thousand kept) is looked up after the draw (`afterDraw`).
 */
function drawnColour($: EngineInterface, defs: Definitions, pending: Set<string>, type: string): Promise<AgentColour | undefined> {
  const kept = keptColour(defs, type)

  if (kept !== undefined) {
    return kept
  }

  afterDraw($, pending, `colour:${type}`, () => lookUpLater($, defs, type))
  return Promise.resolve(undefined)
}

/**
 * Looks agent `type` up after a draw, and draws every agent row, running or finished, again where it has a colour.
 * Not a refill of a type looked up before and since dropped past the thousand kept: that would drop another, whose
 * row's draw would look it up and draw every row again, without end where more than a thousand types are on screen.
 * The refilled type's chip waits for the next redraw.
 */
async function lookUpLater($: EngineInterface, defs: Definitions, type: string): Promise<void> {
  const refill = lookedUpBefore(defs, type)

  if ((await colourOf($, defs, type)) !== undefined && !refill) {
    await update($, agentTick, n => n + 1)
    await update($, agentChange, n => n + 1)
  }
}

/** A record changed: running rows redraw on the tick; a finished record's change reaches its row through agentChange. */
async function bump($: Parameters<typeof update>[0], record: AgentRecord): Promise<void> {
  await update($, agentTick, n => n + 1)

  if (record.finishedAt !== undefined) {
    await update($, agentChange, n => n + 1)
  }
}

/**
 * The folder the agent `id` works in (d.ts 2.1.358 AgentInfo.cwd at 277: "The directory it works in: its own (a worktree),
 * else the session's"), undefined where the session's list refuses or does not hold it.
 */
const folderOf = async ($: EngineInterface, id: string): Promise<string | undefined> => (await $.agent.list().catch(() => [])).find(agent => agent.id === id)?.cwd

/** Ends a record that still runs, as of now. */
async function end($: EngineInterface, record: AgentRecord): Promise<void> {
  if (record.finishedAt === undefined) {
    record.finishedAt = await $.clock.now()
    await bump($, record)
  }
}

/**
 * Binds the row a kept prompt became to it, at the row's `session.append` (which "fires ... before it is stored", with
 * the row's `uuid`, "the same in the transcript file and on every later read"; d.ts 2.1.346). The row's `ui.render`
 * `requestId` is that uuid (engine-scout, 2.1.346: agent-wiki `shared/notes/claude-code/2026-12-14-prompt-typed-over-
 * running-turn.md`).
 *
 * A prompt typed while the session is idle comes in by the door `prompt`, the person's (`composer`, or `unclassified`
 * from a channel the engine cannot attest): it binds the oldest unbound prompt of its text typed while idle, else one
 * typed over a turn that ended before taking it (not probed), else, the person's, the newest typed while idle (a row
 * whose text a later hook rewrote). One typed over a running turn
 * (`mid`) is delivered into it, by the door `delivery`, as a `queued_command` attachment whose text holds the prompt's
 * (its origin is the engine's, d.ts `PromptAttachmentOrigin`, so the text tells it from a notification's): it binds
 * the oldest unbound such prompt whose text (`pending`) the delivery holds. One whose text a hot reload forgot stays
 * unbound, and its row draws by its text (`rowTime`).
 */
async function bindRow(
  $: EngineInterface,
  row: { uuid: string; door: string; name?: string; origin: string; text: string },
  pending: Map<number, string>,
): Promise<void> {
  const delivered = row.door === 'delivery' && row.name === 'queued_command'

  if (!delivered && !(row.door === 'prompt' && (row.origin === 'composer' || row.origin === 'unclassified'))) {
    return
  }

  const ref = { plugin: 'better-tui', key: 'promptTimes' } as const
  const { value } = await $.state.get(ref)
  const kept: PromptTimes = Array.isArray(value) ? value : []
  const open = kept.filter(r => r.row === undefined)
  const idle = open.filter(r => r.mid !== true)
  let bound: PromptTimes[number] | undefined

  if (delivered) {
    bound = open.find(r => {
      const typed = pending.get(r.seq)
      return r.mid === true && typed !== undefined && row.text.includes(typed)
    })
  } else {
    const key = promptKey(row.text)
    bound =
      idle.find(r => r.key === key) ??
      open.find(r => r.mid === true && r.key === key) ??
      (row.origin === 'composer' ? idle.at(-1) : undefined)
  }

  if (bound !== undefined) {
    pending.delete(bound.seq)
    await $.state.set(ref, kept.map(r => (r === bound ? { ...r, row: row.uuid } : r)))
  }
}

/**
 * The time a prompt row draws: its bound prompt's (`bindRow`). A row not bound yet draws the time of the prompt it
 * will be, should the screen show it before its `session.append` (d.ts: "may show the row just before its rewrite"):
 * the newest kept prompt when that is unbound, typed while idle and of its text (a fresh prompt's `placeholder` draws
 * too); a prompt typed over a running turn waiting for its delivery, whose row draws under a new id each time
 * (engine-scout, same note), the oldest unbound such prompt of its text. Any other row has none: an earlier session's
 * (`claude --continue`), or one whose record dropped out. Nothing is cached, so a row draws its time once bound.
 */
export function rowTime(kept: PromptTimes, requestId: string, key: string): number | null {
  const bound = kept.find(r => r.row === requestId)

  if (bound !== undefined) {
    return bound.at
  }

  const newest = kept.at(-1)

  if (newest !== undefined && newest.row === undefined && newest.mid !== true && newest.key === key) {
    return newest.at
  }

  return kept.find(r => r.row === undefined && r.mid === true && r.key === key)?.at ?? null
}

/** Takes back a kept prompt that never entered (a hook's `{ drop }`, a throw beneath): it has no row. */
async function forget($: EngineInterface, seq: number): Promise<void> {
  const ref = { plugin: 'better-tui', key: 'promptTimes' } as const
  const { value } = await $.state.get(ref)
  await $.state.set(ref, (Array.isArray(value) ? value : []).filter(r => r.seq !== seq))
}

/** One of the mod's `$.clock.every` timers, and the time it ticked to: its start plus a period for each tick. */
type Ticker = { timer?: Timer; at: number }

/**
 * Starts `ticker`, every `ms`, while `needed()` holds: each period runs `tick`, and the first that finds nothing
 * needs it cancels it. A refused period ends the interval with no word to the mod (d.ts, `$.clock.every`), so one
 * three periods behind the clock is taken as ended and started again.
 */
async function keepTicking(
  $: EngineInterface,
  ticker: Ticker,
  ms: number,
  needed: () => boolean,
  tick: () => Promise<unknown>,
): Promise<void> {
  if (!needed()) {
    return
  }

  const now = await $.clock.now()

  if (ticker.timer !== undefined && now - ticker.at <= 3 * ms) {
    return
  }

  ticker.timer?.cancel()
  ticker.at = now
  const timer = $.clock.every(ms, () => {
    if (needed()) {
      ticker.at += ms
      return tick()
    }

    timer.cancel()

    if (ticker.timer === timer) {
      ticker.timer = undefined
    }
  })
  ticker.timer = timer
}

/**
 * An agent row's head as a draw makes it, the transcript's or the task list's by `place` (`agentHead`): the agent's
 * name on the chip of the colour kept for its type (`drawnColour`, its lookups pending in `pending`), `nameCut`
 * cells taken off the name.
 */
async function drawnHead(
  $: EngineInterface,
  ink: Ink,
  defs: Definitions,
  pending: Set<string>,
  row: ReturnType<typeof agentRow>,
  icons: IconSet,
  place: AgentPlace,
  nameCut = 0,
): Promise<Run[]> {
  return agentHead(ink, await drawnColour($, defs, pending, row.definition), row, icons, place, nameCut)
}

/** The ids of the background shells that run now: the turn-end lines read it, so they redraw as one starts or ends. */
const runningShells = atom({ plugin: 'better-tui', key: 'runningShells' } as const, [] as string[])

/** The status bar's figures, gathered on events and each minute (`gather`); null until first gathered. */
const barAtom = atom({ plugin: 'better-tui', key: 'bar' } as const, null as BarData | null)

/**
 * The status line as its last draw found it: the footer's width (`columns`, the setting's padding among them) and
 * whether a status line command printed (`aside`, its `text` non-null). Only a draw sees them, and a draw cannot write
 * (2.1.346 observed: `state.set: denied ... drawing is pure`), so the status line's draw asks a timer to write them
 * once it has ended (`tell`): the hint line reads them, so it lays out at the status line's own width and drops its
 * pieces as soon as a command prints. Null until the status line is first drawn.
 */
const footerAtom = atom({ plugin: 'better-tui', key: 'footer' } as const, null as { columns: number; aside: boolean } | null)

/** The theme mismatch hint (#415) the status line draws above the bar until `until`; null for none. */
const themeHintAtom = atom({ plugin: 'better-tui', key: 'themeHint' } as const, null as { text: string; until: number } | null)

/** How long the theme mismatch hint shows: it shows as the session starts, maybe before anyone looks. */
const HINT_MS = 15_000

/**
 * The bar's figures with its names as they are drawn (`shownLine`), which the layout then counts: a control character in one
 * costs the whole line (Doofess/better-tui#123). A branch's name may hold any, and a model's what the person's settings say.
 */
const shownNames = ({ repo, branch, model, effort, ...figures }: BarData): BarData => ({
  ...figures,
  ...(repo === undefined ? {} : { repo: { ...repo, path: shownLine(repo.path) } }),
  ...(branch === undefined ? {} : { branch: shownLine(branch) }),
  ...(model === undefined ? {} : { model: { ...model, label: shownLine(model.label) } }),
  ...(effort === undefined ? {} : { effort: shownLine(effort) }),
})

/** The bar's layout at a footer width, drawn in colour or not, in an icon set (icons.ts). */
type LayoutAt = (columns: number, colourless: boolean, set: IconSet) => Layout

/**
 * The bar laid out from the figures and the background, the one layout the status line and the hint line both draw:
 * derived from both atoms, so a gather or a new background draws both lines again. The width is a draw's alone (no
 * other event carries it but `command.run`), so the layout is made once per width asked, and both lines asking at the
 * status line's width share it. Null until the figures are first gathered, and for figures a better-tui before 1.2.7
 * left (a hot reload keeps them), which hold no `limit`: the status line's draw then asks for a gather.
 */
const barLayout = derive([barAtom, backgroundAtom], (data, background): LayoutAt | null => {
  if (typeof data?.limit !== 'number') {
    return null
  }

  const shown = shownNames(data)
  const made = new Map<string, Layout>()

  return (columns, colourless, set) => {
    const key = `${columns} ${colourless} ${set}`
    let out = made.get(key)

    if (out === undefined) {
      // A resize asks a width at a time; the two lines' widths are all that is ever asked again.
      if (made.size >= 4) {
        made.clear()
      }

      out = layout(shown, colourless ? NO_BAR_INK : inkFor(background).bar, set, columns)
      made.set(key, out)
    }

    return out
  }
})

/** Tries for a timer's write while a draw is still running (refused then), and the wait between them. */
const WRITE_TRIES = 40
const WRITE_RETRY_MS = 50

/**
 * Runs `write` now, and while a draw still runs, which refuses a write (2.1.346 observed: `drawing is pure`), again
 * each WRITE_RETRY_MS, WRITE_TRIES tries in all; one still refused then is dropped, till the next draw asks again.
 */
async function written($: EngineInterface, write: () => Promise<void>, tries = 1): Promise<void> {
  try {
    await write()
  } catch {
    if (tries < WRITE_TRIES) {
      $.clock.after(WRITE_RETRY_MS, () => void written($, write, tries + 1))
    }
  }
}

/** Writes what the status line's draw saw, once no draw runs (`written`); the readers draw again on the write. */
const tell = ($: EngineInterface, seen: { columns: number; aside: boolean }): Promise<void> =>
  written($, async () => {
    const now = await read($, footerAtom)

    if (now?.columns !== seen.columns || now.aside !== seen.aside) {
      await update($, footerAtom, () => seen)
    }
  })

/**
 * Cells of the mode label the engine draws before the hint, its ` · ` among them, by the live permission mode (measured
 * on 2.1.358, the note row.ts's `rowEnd` names). The default mode's is `⏸ manual mode on · `, before `? for shortcuts` too
 * (observed on 2.1.358, the note hint.ts's `HINTS` names).
 */
const LABEL_CELLS: Record<string, number> = { default: 19, acceptEdits: 21, auto: 18, bypassPermissions: 27, dontAsk: 18, plan: 17 }

/**
 * Cells of the mode label the engine draws in front of the hint on the same row, the widest one with its
 * separator (`⏵⏵ bypass permissions on · `, 27 on 2.1.358), where the host serves no permission mode (LABEL_CELLS has
 * the rest). The hint text leaves the label out, so it is reserved in front of every hint, a background shell's `1 shell`
 * in any mode, but shell mode's `! for shell mode`, which has no label (2.1.358, the same note).
 */
const MODE_LABEL = 27

/** The mark of a PR badge that is no link in the palette's yellow, its number in its text colour. */
const BADGE_MARK: Role = 'warning'
const BADGE_NUMBER: Role = 'text'

/**
 * Whether the font lacks the Nerd Font glyphs (font.ts): BETTER_TUI_NERD_FONT at 1 or 0 says so either way; else the
 * terminal's font setting, where it names a Nerd Font, has them, and any other font, or one the mod cannot read, not.
 */
async function noGlyphsIn($: EngineInterface, terminal?: TerminalFiles): Promise<boolean> {
  const none = await noGlyphsBySetting($)

  if (none !== undefined) {
    return none
  }

  const font = await fontIn($, terminal)
  return font === undefined || !nerdFont(font)
}

/**
 * Whether the font lacks the glyphs as BETTER_TUI_NERD_FONT says it, with no file read: true at 0, false at 1, else
 * undefined (the font decides).
 */
async function noGlyphsBySetting($: EngineInterface): Promise<boolean | undefined> {
  const set = await envOf($.env.get('BETTER_TUI_NERD_FONT'))

  return set === '1' || set === '0' ? set === '0' : undefined
}

/**
 * Whether the font lacks the Nerd Font icons, and the set of Symbol icons the environment draws where it does
 * (`symbols`), as last found; each undefined until found.
 */
type Glyphs = { none?: boolean; symbols?: SymbolSet }

/**
 * The set of Symbol icons the environment draws, the one place it is chosen, by the operating system and the terminal:
 * - Linux's own on Linux, whatever the terminal, VS Code's too (Doofess/better-tui#35);
 * - the variant for VS Code's terminal in one on Windows, which squeezes some of the base set's symbols
 *   (Doofess/better-tui#36), and under WSL, whose VS Code window is Windows' own (the owner's Q100);
 * - elsewhere the base set: on a Mac, and in Windows Terminal, under WSL too, which draws ⚷ and ☍ from its own fonts
 *   (the Fable agent's DirectWrite probe of 2026-12-19 for ⚷; the owner's pictures of 2026-12-23, Doofess/better-tui#28,
 *   for ☍).
 * The platform is the engine's (d.ts SessionInfo.platform, 2.1.352); where it cannot be read, the base set.
 */
async function symbolsIn($: EngineInterface): Promise<SymbolSet> {
  const platform = (await $.session.info().catch(() => undefined))?.platform

  if (platform === 'linux') {
    return 'linux'
  }

  return (platform === 'windows' || platform === 'wsl') && (await inVscode($)) ? 'vscodeWindows' : 'symbols'
}

/**
 * The one icon set every draw takes its icons from (icons.ts): the Nerd Font icons where the font has them
 * (`drawnGlyphs`), else the environment's Symbol icons, as the session's start found them. After a hot reload, until
 * they are found, the set with word labels, which any font draws; they are found after the draw, as the font is, and
 * the rows drawn again.
 */
async function drawnIcons($: EngineInterface, glyphs: Glyphs, pending: Set<string>): Promise<IconSet> {
  if (!(await drawnGlyphs($, glyphs, pending))) {
    return 'nerd'
  }

  if (glyphs.symbols !== undefined) {
    return glyphs.symbols
  }

  await read($, fontFound)
  afterDraw($, pending, 'symbols', async () => {
    glyphs.symbols ??= await symbolsIn($)
    await update($, fontFound, n => n + 1)
  })

  return 'words'
}

/** Bumped when the font or the Symbol icons are found after a draw that wanted them (after a hot reload): those rows redraw. */
const fontFound = atom({ plugin: 'better-tui', key: 'fontFound' } as const, 0)

/**
 * Whether a draw goes without the glyphs: as the session's start found it, or BETTER_TUI_NERD_FONT says. Where neither
 * has (after a hot reload, which raises no session.start), without them, as a draw reads no file (#353): the font is
 * found after the draw (`afterDraw`), and the rows are drawn again with it.
 */
async function drawnGlyphs($: EngineInterface, glyphs: Glyphs, pending: Set<string>): Promise<boolean> {
  glyphs.none ??= await noGlyphsBySetting($)

  if (glyphs.none !== undefined) {
    return glyphs.none
  }

  await read($, fontFound)
  afterDraw($, pending, 'font', () => findGlyphs($, glyphs))

  return true
}

async function findGlyphs($: EngineInterface, glyphs: Glyphs): Promise<void> {
  glyphs.none ??= await noGlyphsIn($)
  await update($, fontFound, n => n + 1)
}

/**
 * The terminal's font setting: in VS Code's terminal (`inVscode`), its terminal font family; in a Windows
 * Terminal window, the face its files (`terminal`, as read already, else read now) give WT_PROFILE_ID's profile
 * (font.ts's terminalFont). Undefined where it cannot be read.
 */
async function fontIn($: EngineInterface, terminal?: TerminalFiles): Promise<string | undefined> {
  if (await inVscode($)) {
    const appData = (await envOf($.env.get('APPDATA'))) ?? ''
    const text = appData === '' ? undefined : await $.fs.read(vscodeSettings(appData)).catch(() => undefined)
    return text === undefined ? undefined : vscodeFont(text)
  }

  const { profileId, settings, fragments } = terminal ?? (await readTerminal($))
  return terminalFont(settings.map(file => file.text), profileId, fragments)
}

/** Whether NO_COLOR is set, as last read: at the session's start, or at the first draw after a hot reload (which raises none). */
type Colouring = { none?: boolean }

/** The colours a draw uses: the terminal background's palette, or none under NO_COLOR. */
async function inkOf($: EngineInterface, colouring: Colouring): Promise<Ink> {
  colouring.none ??= await noColourIn($)

  return colouring.none ? NO_INK : inkFor(await read($, backgroundAtom)).ink
}

/** The colours of a link and of a file that runs in a tool row, a new file's heading and a text, none under NO_COLOR. */
async function namesInk($: EngineInterface, colouring: Colouring): Promise<Partial<NameInk>> {
  colouring.none ??= await noColourIn($)

  return colouring.none ? {} : inkFor(await read($, backgroundAtom)).names
}

/**
 * What a gather does not ask the engine for each time: whether anything draws the session, the minute, the last gather
 * asked for (`queue`), which the next waits for, the live welcome logo's model line last heard (`logo`,
 * `heardWelcome`), whether the engine is swapping the conversation (`swapping`, inside `session.load`), and the bar,
 * the terminal background, the status line's width, whether the terminal shows links and the scripts an editor opens, as
 * last found (`bar`, `background`, `footer`, `links`, `editors`): the module's own copies, which outlive the session state
 * where a new conversation in the same process empties it (`carried`, `putBack`).
 */
type Sources = {
  interactive?: boolean
  minute: Ticker
  /** The wait for the prompt cache's expiry (`awaitExpiry`), and the time it ends at. */
  expiry?: { at: number; timer: Timer }
  queue?: Promise<void>
  logo?: string
  swapping?: boolean
  bar?: BarData
  background?: string
  footer?: { columns: number; aside: boolean }
  links?: boolean
  /** The operating system Claude Code runs on, and on Windows the endings of the scripts that open in an editor there. */
  platform?: string
  editors?: string[]
}

/**
 * What the bar keeps from `last`, its last figures, where a new conversation emptied the session state (`/clear`): what
 * no engine call answers, or may fail to, and is not the old conversation's. That is the plan windows' last report, the
 * account's, the context meter's limit by model, and the effort, the session's; for another model's conversation (a
 * resume) not the effort, which was said for the last.
 */
function carried(last: BarData | undefined, model: string): Partial<BarData> | undefined {
  if (last === undefined || last.model?.id === model) {
    return last
  }

  return { plans: last.plans, ...(last.limitByModel === undefined ? {} : { limitByModel: last.limitByModel }) }
}

/** An env value, or undefined where it is unset or the read is refused. */
const envOf = (value: Promise<string | undefined>) => value.catch(() => undefined)

/** Whether the terminal names itself as VS Code's (TERM_PROGRAM vscode), as Cursor's and Devin Desktop's do too. */
const inVscode = async ($: EngineInterface): Promise<boolean> => (await envOf($.env.get('TERM_PROGRAM'))) === 'vscode'

/** A path as the engine or the mod may spell it, for comparing: forward slashes, one case (Windows' paths are not cased). */
const samePath = (a: string, b: string) => a.replace(/\\/g, '/').toLowerCase() === b.replace(/\\/g, '/').toLowerCase()

/**
 * A Windows Terminal window's profile (WT_PROFILE_ID) and Terminal's settings files, which say how it draws it: none
 * where TERM_PROGRAM says another terminal draws the window (VS Code's, an ssh session), or Terminal is not there.
 */
async function terminalWindow($: EngineInterface) {
  const termProgram = await envOf($.env.get('TERM_PROGRAM'))
  const profileId = (await envOf($.env.get('WT_PROFILE_ID'))) ?? ''
  const local = (await envOf($.env.get('LOCALAPPDATA'))) ?? ''
  const skip = (termProgram ?? '') !== '' || profileId === '' || local === ''
  const programData = skip ? '' : ((await envOf($.env.get('ProgramData'))) ?? '')

  return { termProgram, profileId, files: skip ? [] : terminalSettings(local), fragments: skip ? [] : fragmentFolders(local, programData) }
}

/** The text of each JSON file in Terminal's fragment folders (fragmentFolders): each app's folder, listed, then read. */
async function fragmentTexts($: EngineInterface, roots: readonly string[]): Promise<(string | undefined)[]> {
  const texts: (string | undefined)[] = []

  for (const root of roots) {
    for (const app of await $.fs.list(root).catch(() => [])) {
      if (app.kind !== 'dir') {
        continue
      }

      for (const file of await $.fs.list(`${root}/${app.name}`).catch(() => [])) {
        if (file.kind === 'file' && file.name.toLowerCase().endsWith('.json')) {
          texts.push(await $.fs.read(`${root}/${app.name}/${file.name}`).catch(() => undefined))
        }
      }
    }
  }

  return texts
}

/**
 * What Windows Terminal's files say of the window, read once for the font and the background alike: its profile
 * (WT_PROFILE_ID), each settings file's text by path, and each fragment file's text; no file where Terminal does not
 * draw the window (terminalWindow).
 */
type TerminalFiles = { profileId: string; settings: { path: string; text: string | undefined }[]; fragments: (string | undefined)[] }

async function readTerminal($: EngineInterface): Promise<TerminalFiles> {
  const { profileId, files, fragments } = await terminalWindow($)
  const settings: TerminalFiles['settings'] = []

  for (const path of files) {
    settings.push({ path, text: await $.fs.read(path).catch(() => undefined) })
  }

  return { profileId, settings, fragments: await fragmentTexts($, fragments) }
}

/** Windows Terminal's settings files the background comes from: none where TERMINAL_BACKGROUND sets it. */
async function backgroundFiles($: EngineInterface): Promise<string[]> {
  const own = envBackground(await envOf($.env.get('TERMINAL_BACKGROUND'))) !== undefined
  return own ? [] : (await terminalWindow($)).files
}

/**
 * The terminal background (background.ts): TERMINAL_BACKGROUND, Windows Terminal's settings (`terminal`, as read
 * already, else read now), then the fallback from Claude Code's theme, with whether it was read (not the fallback).
 * Undefined where `changed`, one of Terminal's settings files, cannot be read now (gone, or no longer settings text):
 * the last background stays. A plugin's theme is read under its root in `roots` (`readTheme`).
 */
async function findBackground($: EngineInterface, roots: ReadonlyMap<string, string>, changed?: string, terminal?: TerminalFiles): Promise<Found | undefined> {
  const env = await envOf($.env.get('TERMINAL_BACKGROUND'))
  const termProgram = await envOf($.env.get('TERM_PROGRAM'))
  const { profileId, settings, fragments } = envBackground(env) !== undefined ? { profileId: '', settings: [], fragments: [] } : (terminal ?? (await readTerminal($)))

  for (const { path, text } of settings) {
    if (changed !== undefined && samePath(path, changed) && (text === undefined || !isSettingsText(text))) {
      return undefined
    }
  }

  const read = readBackground({ env, termProgram, profileId, terminal: settings.map(s => s.text), fragments })

  if (read !== undefined) {
    return { background: read, read: true }
  }

  const { setting, file } = await readTheme($, roots)
  return { background: themeBackground(setting, file), read: false }
}

/**
 * Claude Code's theme setting (`/config`'s row) and, for a custom theme, its file's text where it reads: the user's,
 * or a plugin's under its root in `roots` (`themeFile`).
 */
async function readTheme($: EngineInterface, roots: ReadonlyMap<string, string>): Promise<{ setting?: string; file?: string }> {
  const theme = (await $.config.list().catch(() => [])).find(row => row.key === 'theme')?.value
  const setting = typeof theme === 'string' ? theme : undefined
  const { config } = await folders($)
  const path = config === '' ? undefined : themeFile(setting, config, roots)
  const file = path === undefined ? undefined : await $.fs.read(path).catch(() => undefined)

  return { ...(setting === undefined ? {} : { setting }), ...(file === undefined ? {} : { file }) }
}

/**
 * The hint where the drawn theme's kind is not the terminal's (#415, the owner's Q15): one line at the session's start
 * naming the fix, for HINT_MS, which changes no setting. The status line draws it, above the bar, in the palette's text
 * colour: an engine toast is drawn in the theme's grey, which the mismatched theme leaves unreadable (#415's live checks
 * on 2.1.353: 2.18:1 on light, 3.06:1 on dark), and takes no colour. None where the background was not read, as the
 * fallback comes from the theme itself, nor where the kind of the theme (`theme`) is not known: `auto` among them.
 */
async function hintTheme($: EngineInterface, found: Found | undefined, theme: Kind | undefined): Promise<void> {
  const terminal = found === undefined ? undefined : kindOf(found.background)
  const now = await $.clock.now()
  const hint =
    found?.read !== true || theme === undefined || theme === terminal
      ? null
      : { text: `better-tui: This terminal is ${terminal} but your theme is ${theme}: pick Auto in /theme`, until: now + HINT_MS }

  if (hint !== null || (await read($, themeHintAtom)) !== null) {
    await update($, themeHintAtom, () => hint)
  }

  if (hint !== null) {
    $.clock.after(HINT_MS, () => void endHint($, hint.until))
  }
}

/**
 * Takes the theme hint off once its time is up, unless a later session's start set another. Tried again while a draw
 * runs (`written`), as `tell` is.
 */
const endHint = ($: EngineInterface, until: number): Promise<void> =>
  written($, async () => {
    if ((await read($, themeHintAtom))?.until === until) {
      await update($, themeHintAtom, () => null)
    }
  })

/** Draws the mod on `background`: its colours built first, so the draws the change sets off only read them. */
async function useBackground($: EngineInterface, sources: Sources, background: string | undefined): Promise<void> {
  if (background === undefined) {
    return
  }

  inkFor(background)
  const { value } = await $.state.get({ plugin: 'better-tui', key: 'background' })

  if (value !== background) {
    await update($, backgroundAtom, () => background)
  }

  // Last, so a state with no background while the module holds one is an emptied one, never one being filled.
  sources.background = background
}

/**
 * Whether a new conversation emptied the session state (`/clear` among them): it holds no background, though the
 * module has written one. The background tells, as the session's start always writes it and little else does.
 */
async function isEmptied($: EngineInterface, sources: Sources): Promise<boolean> {
  return sources.background !== undefined && (await $.state.get({ plugin: 'better-tui', key: 'background' })).value === undefined
}

/** Whether the terminal shows links, which the rows that link what they name read (Doofess/better-tui#66). */
const linksAtom = atom({ plugin: 'better-tui', key: 'links' } as const, false)

/** The test link's address in the band above the prompt (testlink.tsx). */
const TEST_LINK = 'links'

/**
 * The endings of the scripts that open in an editor on this Windows PC (`scriptEditors`), null until it has said: read by
 * the rows and replies that name a script alone, so the answer draws those again, once, and no other.
 */
const editorsAtom = atom({ plugin: 'better-tui', key: 'editors' } as const, null as string[] | null)

/** The system this runs on, as Claude Code names it; undefined where it does not say. */
async function platformOf($: EngineInterface, sources: Sources): Promise<string | undefined> {
  sources.platform ??= (await $.session.info().catch(() => undefined))?.platform

  return sources.platform
}

/**
 * Whether Claude Code draws the `●` here that the mod puts before a reply, a notice and the result of a question: it was seen
 * on Windows, and a Mac's is likely another, so there each that starts with one is Claude Code's to draw.
 */
async function hasBullet($: EngineInterface, sources: Sources): Promise<boolean> {
  const platform = await platformOf($, sources)

  return platform === 'windows' || platform === 'linux' || platform === 'wsl'
}

/**
 * How files open here (`clickRuns`), for a draw that names a script (`hasScript`) or none. As a draw starts no process, the
 * first that names one on Windows has it asked once the draw is over, and until then no script opens in an editor; the
 * answer, none among them, stands for as long as the module does, so one process is started, not one a conversation.
 */
async function openingOf($: EngineInterface, sources: Sources, pending: Set<string>, hasScript: boolean): Promise<Opening> {
  const platform = await platformOf($, sources)

  if (platform !== 'windows' || !hasScript) {
    return { isMac: platform === 'macos', editors: null }
  }

  const editors = (await read($, editorsAtom)) ?? sources.editors ?? null

  if (editors === null) {
    afterDraw($, pending, 'editors', async () => {
      sources.editors ??= await scriptEditors($)
      await written($, () => putHeard($, sources))
    })
  }

  return { isMac: false, editors }
}

/**
 * Where a link to `path`, as a tool gave it, may lead, there or not: `barred` where none may, as a click would run it, or
 * reach another PC or a device, and undefined where it has no address.
 */
async function linkTarget($: EngineInterface, sources: Sources, pending: Set<string>, path: string): Promise<FileAt | 'barred' | undefined> {
  const place = placeAt(path, await $.session.root(), path.startsWith('~') ? (await folders($)).home : '')
  const isBarred = place === 'never' || (place !== undefined && clickRuns(place.path, await openingOf($, sources, pending, isScript(place.path))))

  return isBarred ? 'barred' : place
}

/** Writes whether the terminal shows links and the scripts an editor opens, as last heard, each when it is news. */
async function putHeard($: EngineInterface, { links, editors }: Sources): Promise<void> {
  if (editors !== undefined && (await read($, editorsAtom)) === null) {
    await update($, editorsAtom, () => editors)
  }

  if (links !== undefined && links !== (await read($, linksAtom))) {
    await update($, linksAtom, () => links)
  }
}

/**
 * The host of the session's own GitLab remote, null for none, by which replies and tool rows shorten its addresses
 * (`shortAddress`). Apart from the bar, which is written each minute and would draw them all again.
 */
const gitlabHostAtom = atom({ plugin: 'better-tui', key: 'gitlabHost' } as const, null as string | null)

/**
 * Bumped when a lookup after the draw says other than rows and cards were drawn by, a file there or gone, when a new file's
 * row is drawn after its result (`isNamedAbove`), and when a shell call starts whose row was drawn before (`whereRan`): those
 * redraw.
 */
const filesChanged = atom({ plugin: 'better-tui', key: 'filesChanged' } as const, 0)

/** The tool rows whose detail is a file's path. */
const FILE_SITES: ReadonlySet<ToolSite> = new Set<ToolSite>(['edit', 'write', 'read'])
/** The tools whose detail, where it is a sentence of Claude's, is read for the files it names; a web search's is not. */
const NAMING_SITES: ReadonlySet<ToolSite> = new Set<ToolSite>(['question', 'shell'])
/** Whether a call's detail is such a sentence, and no command, pattern or query: a word of those may look like a file and be none. */
const isInWords = (d: Described): boolean => d.isSentence === true && NAMING_SITES.has(d.site)

/** The file a tool row's detail names, whatever its name, as the tool gave the path whole; undefined for any other row. */
async function fileNamed($: EngineInterface, d: Described, root: string): Promise<FileAt | undefined> {
  if (!FILE_SITES.has(d.site)) {
    return undefined
  }

  return fileAt(d.detail, root, d.detail.startsWith('~') ? (await folders($)).home : '')
}

/**
 * The link of a tool row's detail (Doofess/better-tui#66): a fetch's page under its short address, or a file's path where
 * the file is there; `runs` where that file is one a click would run, which `opening` says and which is coloured alone
 * (Doofess/better-tui#86). Undefined where the terminal shows no links or there is none. As a draw reads no file, a row is
 * drawn by the last answer, none being no file, and one from before a tool call finished, or none yet, as in a resumed
 * conversation, is asked once the draw is over (`lookUpAfter`).
 */
async function linkOf($: EngineInterface, files: Files, d: Described, root: string, opening: (path: string) => Promise<Opening>): Promise<Linked | 'runs' | undefined> {
  if ((d.site !== 'webFetch' && !FILE_SITES.has(d.site)) || !(await read($, linksAtom))) {
    return undefined
  }

  const file = await fileNamed($, d, root)

  if (file === undefined) {
    return d.site === 'webFetch' ? webLink(d.detail, await read($, gitlabHostAtom)) : undefined
  }

  if (!(await filesAmong($, files, [file.path])).has(file.path)) {
    return undefined
  }

  return clickRuns(file.path, await opening(file.path)) ? 'runs' : { text: d.detail, href: file.href }
}

/**
 * The row of the call `d` in `state` as it stands in a window of `columns`: its icon and its words, the cells between them
 * that its detail may take (`room`), and the detail as it is said there, a link with its address. A finished call's file or
 * page is a link (`linkOf`) where it fits whole; else the row says it as far as it fits. A file that runs has a colour of
 * its own and never a link. The file icon stands before every file's name, linked or not, and a page's before its link
 * alone (Doofess/better-tui#112). `isFoundWhole` is whether the detail is a file's or a page's that was `found`, whole.
 */
async function rowIn($: EngineInterface, { sources, files, glyphs, pending }: Naming, d: Described, state: RowState, root: string, columns: number) {
  const icons = await drawnIcons($, glyphs, pending)
  const lead = iconText(icons, d.site)
  const verb = state === 'running' ? d.verb[0] : d.verb[1]
  const mark = MARK[state]
  const room = columns - cellsOf(`${lead}${verb} `) - mark.length
  const found = state === 'running' ? undefined : await linkOf($, files, d, root, path => openingOf($, sources, pending, isScript(path)))
  const icon = iconText(icons, d.site === 'webFetch' ? 'web' : 'file')
  // A control character in a name or a command has Claude Code refuse the row (Doofess/better-tui#119).
  const detail = shownLine(d.detail)
  const isFile = FILE_SITES.has(d.site) && detail !== ''
  const cut = (text: string) => cutTo(text, room)
  const said = isFile || found !== undefined ? nameOnRow({ text: d.detail, found }, icon, room, isFile ? cutName : cut) : { text: cut(detail), isWhole: false }

  return { lead, verb, mark, room, detail, said: said.text, href: said.href, runsOnClick: found === 'runs', isFoundWhole: found !== undefined && said.isWhole }
}

/** What the rows of the `Write` calls tell the results under them: the input of each one `drawn`, and the calls whose row is `awaited`. */
type WriteRows = { drawn: Map<string, unknown>; awaited: Set<string> }

/** The most calls kept whose row is awaited, as it may never come: another plugin may draw it. */
const AWAITED_MAX = 1000

/**
 * Whether the row above the result of the `Write` call `id`, which made the file at `path`, names that file whole, a link or
 * one that runs, in a window of `columns` (Doofess/better-tui#135). Worked out as the row is (`rowIn`), by the input the row
 * was drawn from, so that the two agree at every width and once the file is looked up, whichever is drawn first. Of a row
 * the mod has not drawn, as another plugin has or as it is yet to come, no one knows: no, until it is drawn.
 */
async function isNamedAbove($: EngineInterface, naming: Naming, { drawn, awaited }: WriteRows, { id, path }: { id: string; path: string }, columns: number): Promise<boolean> {
  if (!drawn.has(id)) {
    awaited.add(id)
    capMap(awaited, AWAITED_MAX)
    await read($, filesChanged)
  }

  // The row may have been drawn meanwhile.
  if (!drawn.has(id)) {
    return false
  }

  const base = await rowBase($)
  const row = describeTool('Write', drawn.get(id), base)

  // A relative path the call gave may be another file's from the folder the row reads it from.
  return row.detail === describeTool('Write', { file_path: path }, base).detail && (await rowIn($, naming, row, 'done', base.root, columns)).isFoundWhole
}

/** Which of `paths` are files, by the last answers, for a draw, which reads none: any other is asked for once it is over. */
async function filesAmong($: EngineInterface, files: Files, paths: readonly string[]): Promise<ReadonlySet<string>> {
  const there = new Set(paths.filter(path => files.known.get(path)?.what === 'file'))
  const old = paths.filter(path => files.known.get(path)?.round !== files.round)

  // Only what waits for an answer is drawn again with it: one changed file does not have every row ask anew.
  if (old.length > 0) {
    await read($, filesChanged)
  }

  for (const path of old) {
    lookUpAfter($, files, path, there.has(path))
  }

  return there
}

/** The one result of a session, by its call, with Claude Code's note on the files a command changed. */
type Noted = { session?: string; id?: string }

/**
 * Whether each Bash call's command has a git step that can move the working tree (`movesTree`), by the call's id: undefined
 * where that is not known, or no command was found for the id. `reading` is a read of the transcript under way.
 */
type GitSteps = { known: Map<string, boolean | undefined>; reading?: Promise<void> }

/**
 * The most calls kept: more than the transcript's rows that one read gives (4096, d.ts 2.1.358, 3862), or the oldest would
 * have it read at each draw.
 */
const STEPS_KEPT = 10_000

/** Keeps what the `input` of the Bash call `id` says of its git steps. */
function keepSteps({ known }: GitSteps, id: string, input: unknown): void {
  const command = field(input, 'command')
  known.set(id, typeof command === 'string' ? movesTree(command) : undefined)
  capMap(known, STEPS_KEPT)
}

/**
 * What is known of the git steps of the Bash call `id`, whose result has no command (d.ts 2.1.358 ToolResult, 15468). The
 * call's row has told it (`keepSteps`), but for a result drawn before its row, as a resumed session's may be, or after a hot
 * reload: then the transcript is read, once for all the results drawn meanwhile. Rejects where it cannot be.
 */
async function stepsOf($: EngineInterface, steps: GitSteps, id: string): Promise<boolean | undefined> {
  if (!steps.known.has(id)) {
    const readAll = async () => {
      for (const { tool_use_id, tool, input } of (await $.session.messages()).flatMap(({ toolUses }) => toolUses)) {
        if (tool === 'Bash' && !steps.known.has(tool_use_id)) {
          keepSteps(steps, tool_use_id, input)
        }
      }
    }

    steps.reading ??= readAll().finally(() => {
      steps.reading = undefined
    })
    await steps.reading

    // One the transcript does not hold is not looked for again at each draw.
    if (!steps.known.has(id)) {
      steps.known.set(id, undefined)
    }
  }

  return steps.known.get(id)
}

/**
 * Where each shell call ran, by the call's id, as nothing its row is drawn from says it: in the folder of an agent, by that
 * agent's id, or in one of the session's own conversation, null where no one says which. `awaited` are the calls drawn before
 * they started, and `reading` a read of the transcript under way.
 */
type ShellCalls = { ran: Map<string, { agentId: string } | { folder: string | null }>; awaited: Set<string>; reading?: Promise<void> }

/**
 * Where the shell call `id` ran. An agent's conversation has told it as it kept the call, and the session's own as the call
 * started, in the folder the shell stood in then. One of neither is of a conversation that was resumed, or from before a hot
 * reload, and then the transcript is read, once for all those drawn meanwhile: it holds the session's own calls
 * (`foldersRanIn`), so one it does not hold may be any agent's. One that is yet to start is drawn again once it has.
 */
async function whereRan($: EngineInterface, calls: ShellCalls, id: string, isRunning: boolean): Promise<{ agentId: string } | { folder: string | null }> {
  const { ran, awaited } = calls

  if (!ran.has(id) && isRunning) {
    awaited.add(id)
    capMap(awaited, AWAITED_MAX)
    await read($, filesChanged)
  } else if (!ran.has(id)) {
    const readAll = async () => {
      for (const [each, folder] of foldersRanIn(await $.session.messages(), await $.session.root(), SHELL_TOOLS)) {
        if (!ran.has(each)) {
          ran.set(each, { folder })
        }
      }
    }

    // A transcript that cannot be read says nothing of any.
    calls.reading ??= readAll()
      .catch(() => undefined)
      .finally(() => {
        calls.reading = undefined
      })
    await calls.reading

    // One the transcript does not hold is not looked for again at each draw.
    if (!ran.has(id)) {
      ran.set(id, { folder: null })
    }

    capMap(ran, STEPS_KEPT)
  }

  return ran.get(id) ?? { folder: null }
}

/** What the mod holds for a text with files' names in it: how files open, what was looked up, the colours and the icons. */
type Naming = { sources: Sources; files: Files; colouring: Colouring; glyphs: Glyphs; pending: Set<string> }

/** The file a tool was given, by its path as given, where a text ends with its name, which stands from `at` on. */
type GivenFile = { path: string; at: number }

/**
 * `text`, plain and as it is shown (shown.ts), with the files it names in the look of a tool row's (`fileNamesIn`,
 * Doofess/better-tui#128): a relative path from the folder `from`, the session's with none given, null for one not known. The
 * one at its end is a tool's own where `given` says so. A file is there by the last answer, as for a tool row
 * (`filesAmong`). The text alone under NO_COLOR, where the terminal shows no links, and where anything fails.
 */
async function findNames($: EngineInterface, { sources, files, colouring, glyphs, pending }: Naming, text: string, from?: string | null, given?: GivenFile): Promise<PiecedText> {
  try {
    const ink = await namesInk($, colouring)

    if (colouring.none || !(await read($, linksAtom))) {
      return plainText(text)
    }

    const root = await $.session.root()
    const base = { from: from === undefined ? root : from, root, home: (given?.path ?? text).includes('~') ? (await folders($)).home : '' }
    const own = given && fileGiven(given.path, base)
    const found = given === undefined ? fileNamesIn(text, base) : []
    const there = await filesAmong($, files, [...new Set([...found.map(({ file }) => file.path), ...(own === undefined ? [] : [own.path])])])
    const opening = await openingOf($, sources, pending, [...there].some(isScript))
    const kindAt = (path: string) => (there.has(path) ? (clickRuns(path, opening) ? 'runs' : 'link') : undefined)
    const pieces = given === undefined ? piecesOf(text, found, kindAt) : piecesOfFile(text, given.at, own, kindAt)

    return { pieces, icon: labelIcon(await drawnIcons($, glyphs, pending), 'file'), ink }
  } catch {
    // A guard: a hook that fails shows the user an error line, and costs the whole card.
    return plainText(text)
  }
}

/** What an agent's row says it does (`agentRow`), with the files of its folder `from` where a tool was given one or Claude's words name them. */
const activityOf = async ($: EngineInterface, naming: Naming, row: ReturnType<typeof agentRow>, from: string | null): Promise<PiecedText> =>
  row.file !== undefined || row.isInWords ? findNames($, naming, row.action, from, row.file) : plainText(row.action)

/**
 * The rows of the files a shell command changed (`changedRows`, Doofess/better-tui#127), each name written and looked up as
 * an Edit's row has it, by what the hooks module holds. Not under NO_COLOR, as the fills are a diff's reading. The note
 * under them stands where `noted` says, which the first result of a session that is drawn, the call `id`'s, sets. Undefined
 * for a result that is Claude Code's to draw: too long a one, and one whose git steps (`steps`) it may tell of or not.
 */
async function changedIn(
  $: EngineInterface,
  { changes, printed }: NonNullable<ReturnType<typeof changedFiles>>,
  { id, columns }: { id: string; columns: number },
  { sources, files, glyphs, pending }: Naming,
  { noted, steps }: { noted: Noted; steps: GitSteps },
  el: Parameters<typeof changedRows>[0],
) {
  const isGits = await stepsOf($, steps, id)

  if (isGits === undefined) {
    return undefined
  }

  const base = await rowBase($)
  const named = new Map<string, RowName>()

  for (const { filePath, what } of [...changes.files, ...changes.others.named]) {
    const row = describeTool('Edit', { file_path: filePath }, base)
    // One the command removed is told of as gone, whatever came to its place since.
    const found = what === 'deleted' ? undefined : await linkOf($, files, row, base.root, path => openingOf($, sources, pending, isScript(path)))
    named.set(filePath, { text: row.detail, found })
  }

  const { ink, diff, code, names } = inkFor(await read($, backgroundAtom))
  const icon = iconText(await drawnIcons($, glyphs, pending), 'file')
  const inks = { ...diff, ...names, code, gutter: ink.dim, connector: ink.dim, success: ink.success, error: ink.error }

  const characters = printed === undefined ? 0 : printed.stdout.length + printed.stderr.length
  const session = await $.session.id()

  // Nothing is waited for from here on, so of results drawn at the same time one alone takes the note, and one that is
  // Claude Code's to draw after all takes none.
  const hasNote = noted.session !== session || noted.id === id
  const rows = changedRows(el, changes, path => named.get(path) as RowName, { icon, printed: characters, columns, isGits, hasNote }, inks)

  if (hasNote && rows !== undefined) {
    noted.session = session
    noted.id = id
  }

  return rows
}

/**
 * One of Claude's replies as it is to be drawn in a window of `columns` (`replyReader`), as written where the terminal shows
 * no links and where anything fails.
 */
async function replyFor($: EngineInterface, { sources, files, glyphs, pending }: Naming, readOnce: ReturnType<typeof replyReader>, text: string, columns: number | undefined): Promise<Reply> {
  try {
    if (await read($, linksAtom)) {
      const icons = await drawnIcons($, glyphs, pending)
      const opening = await openingOf($, sources, pending, namesScript(text))
      const said = {
        isMac: opening.isMac,
        web: labelIcon(icons, 'web'),
        file: labelIcon(icons, 'file'),
        ownGitlab: await read($, gitlabHostAtom),
        // The folder the session started in, as for a tool row's path: a shell's `cd` does not move it.
        root: await $.session.root(),
        home: text.includes('~') ? (await folders($)).home : '',
      }
      const linking = { ...said, runs: (path: string) => clickRuns(path, opening), whatIsAt: (path: string) => whatIsAt($, files, path) }

      return await readOnce(text, linking, { columns, hasBullet: await hasBullet($, sources) }, [said, opening.editors, files.round])
    }
  } catch {
    // As written.
  }

  return { markdown: text, parts: undefined }
}

/**
 * The tree of a reply with a part of the mod's own (`replyTree`), undefined where Claude Code draws the whole of it, as it did
 * before the mod drew any: what has none, a summary, whose mark only its own drawing has, under NO_COLOR, for a screen
 * reader, which names who speaks by it, where `maxProseWidth` narrows its text and not a mod's (2.1.358, observed), one that
 * goes on after another block of the reply, which was never seen, and where anything fails.
 */
async function drawnReply(
  $: EngineInterface,
  { colouring, glyphs, pending }: Naming,
  el: Parameters<typeof replyTree>[0],
  { parts }: Reply,
  { props, viewport }: { props: { isFirstOfReply: boolean; isSummary?: boolean }; viewport?: { columns: number } },
  claudeRow: Parameters<typeof replyTree>[3],
): Promise<RenderElement | undefined> {
  try {
    if (parts === undefined || viewport === undefined || !props.isFirstOfReply || props.isSummary) {
      return undefined
    }

    const ink = await namesInk($, colouring)

    // Read at each draw, as either may be set while the session runs.
    if (colouring.none || (await $.session.info()).isScreenReader || ((await $.settings.read({ key: 'maxProseWidth' })) ?? null) !== null) {
      return undefined
    }

    const icons = await drawnIcons($, glyphs, pending)

    return await replyTree(el, parts, { ink, icons: { web: labelIcon(icons, 'web'), file: labelIcon(icons, 'file') }, columns: viewport.columns }, claudeRow)
  } catch {
    // A guard: a hook that fails shows the user an error line, and costs the whole reply.
    return undefined
  }
}

/**
 * Looks `path` up once the draw that asks for it is over, with every other asked for by then (`files.wanted`), side by
 * side, and draws the rows again once where any answer is not what its row was drawn by (`isFile`): a long
 * conversation's rows redraw once, not once a file, and none where nothing changed. By what the row was drawn by, as a
 * reply may have asked since. A clock that refuses the wait leaves the rows as drawn.
 */
function lookUpAfter($: EngineInterface, files: Files, path: string, isFile: boolean): void {
  const { wanted } = files
  const isFirst = wanted.size === 0
  wanted.set(path, isFile)

  if (!isFirst) {
    return
  }

  const run = async () => {
    const drawn = [...wanted]
    wanted.clear()
    const changed = await Promise.all(drawn.map(async ([each, was]) => ((await whatIsAt($, files, each)) === 'file') !== was))

    if (changed.includes(true)) {
      await written($, async () => void (await update($, filesChanged, n => n + 1)))
    }
  }

  try {
    $.clock.after(0, () => void run().catch(() => undefined))
  } catch {
    wanted.clear()
  }
}

/**
 * Puts back what is the terminal's where a new conversation emptied the session state, from the module's own copies:
 * what the status line's draw saw, unless one has drawn since, whether links work and the scripts an editor opens, as
 * the test link posts its width once, then the background, last, as its lack is what tells.
 * A state that still stands (a `/compact`) is left, and so is one the session's start has yet to fill.
 */
async function putBack($: EngineInterface, sources: Sources): Promise<void> {
  if (!(await isEmptied($, sources))) {
    return
  }

  const { footer } = sources

  if (footer !== undefined) {
    await update($, footerAtom, now => now ?? footer)
  }

  await putHeard($, sources)

  await useBackground($, sources, sources.background)
}

/**
 * The tokens the context meter is full at, as Claude Code's own breakdown says them: where it compacts, or with
 * auto-compact off the model's whole window (the owner's Q123 on Doofess/better-tui#51). Undefined where it says neither.
 */
const limitIn = (breakdown: SessionContextBreakdown | undefined): number | undefined =>
  breakdown?.autoCompactThreshold ?? (breakdown?.isAutoCompactEnabled === false ? breakdown.rawMaxTokens : undefined)

/**
 * Waits for the moment the gathered prompt cache expires, to gather the bar again then: the engine raises no event at it
 * (2.1.357, observed: agent-wiki shared/notes/claude-code/2026-12-24-prompt-cache-lifetime-for-a-mod.md, section 3), and
 * the minute's tick would leave the meter warm up to a minute after it. One wait at a time: a new expiry replaces it, and
 * with no cache left to expire it is taken back. None in a session no one sees, as for the minute.
 */
function awaitExpiry($: EngineInterface, sources: Sources, { cache, now }: BarData): void {
  const at = sources.interactive === true && cache !== undefined && cache.isWarm && cache.expiresAt > now ? cache.expiresAt : undefined

  if (sources.expiry?.at === at) {
    return
  }

  sources.expiry?.timer.cancel()
  sources.expiry = undefined

  if (at !== undefined) {
    const timer = $.clock.after(at - now, () => {
      // Forgotten first, so a gather that finds the cache still warm waits again.
      sources.expiry = undefined
      void regather($, sources)
    })
    sources.expiry = { at, timer }
  }
}

/** How long a prompt cache lives after a request, in ms, by the engine's name for it (d.ts SessionPromptCache `ttl`). */
const CACHE_LIFE = { '5m': 5 * 60_000, '1h': 60 * 60_000 } as const

/**
 * Gathers the bar where the screen may be drawn at that moment, as a new conversation in the same process begins or
 * after the status line drew figures an earlier version left (`barLayout`): a write refused then is tried again
 * (`written`).
 */
const regather = ($: EngineInterface, sources: Sources): Promise<void> => written($, () => gather($, sources))

/**
 * Gathers the bar's figures and writes them to `barAtom` when they changed: usage, the model and its display name,
 * the working copy, the context meter's limit, and the effort (`effort` given: a request or `/effort` said it, null for
 * none; not given, the last one, or before any said it the welcome logo's, `welcome` given when the logo said one, null
 * for none). A plan window keeps its last report. While the session is drawn it keeps one timer going, each minute:
 * the session time, the reset times and the prompt cache's share left move with the clock; and one wait, for the moment
 * that cache expires (`awaitExpiry`).
 *
 * One gather at a time, in the order they are asked for: each reads the bar, waits on the engine, then writes the bar
 * from what it read, so one running beside another (usage moved as `/effort` ran) would undo the other's write.
 */
function gather($: EngineInterface, sources: Sources, effort?: string | null, welcome?: string | null): Promise<void> {
  const run = (sources.queue ?? Promise.resolve()).then(() => gatherNow($, sources, effort, welcome))
  sources.queue = run.catch(() => undefined)

  return run
}

async function gatherNow($: EngineInterface, sources: Sources, effort?: string | null, welcome?: string | null): Promise<void> {
  // After a hot reload no session.start says whether anything draws the session: the session's surfaces do ("Empty
  // in a plain -p run", d.ts `$.session.surfaces`); a call another mod's hook refuses counts as none.
  sources.interactive ??= (await $.session.surfaces().catch(() => [])).length > 0

  if (sources.interactive) {
    await keepTicking($, sources.minute, 60_000, () => true, () => gather($, sources))
  }

  // Before the bar, so an emptied state's bar is not drawn first in the reference background's colours. Every gather
  // does it, so the state is whole again by the next minute's whatever event said, or did not say, that it was emptied.
  await putBack($, sources)

  const { value: shown } = await $.state.get({ plugin: 'better-tui', key: 'bar' })
  // The summary holds all the bare usage does and the breakdown beside it, estimated with no request (d.ts 2.1.358
  // SessionUsageArgs), so the bare one is asked for only where the summary fails.
  const figures = await $.session.usage({ breakdown: 'summary' }).catch(() => $.session.usage().catch(() => undefined))
  const id = await $.session.model().catch(() => '')
  const before = shown ?? carried(sources.bar, id)
  const breakdown = figures?.context.breakdown
  const cwd = await $.session.cwd().catch(() => '')
  const copy = cwd === '' ? null : await $.vcs.detect({ path: cwd }).catch(() => null)
  const window = figures?.context.window || 200_000
  // With no breakdown the model keeps its name, unless another ran since, and the limit last said for it. A limit worked
  // out here is not kept, as nobody said it.
  const lastLabel = before?.model?.id === id ? before.model.label : id
  const said = limitIn(breakdown)
  const limitByModel = said === undefined || id === '' ? before?.limitByModel : { ...before?.limitByModel, [id]: said }
  const limit = said ?? limitByModel?.[id] ?? window - HEADROOM
  const plans = { ...before?.plans }

  for (const plan of figures?.rateLimits ?? []) {
    if (plan.kind === 'five_hour' || plan.kind === 'seven_day') {
      const resetsAt = plan.resetsAt === undefined ? Number.NaN : Date.parse(plan.resetsAt)
      plans[plan.kind] = Number.isFinite(resetsAt) ? { percent: plan.percentUsed, resetsAt } : { percent: plan.percentUsed }
    }
  }

  // The usage's own alone, never the last figures': before a conversation's first response it holds none, and the last
  // are the old conversation's (`carried`).
  const cache = figures?.promptCache

  // Before a request or `/effort` says it, the effort is the welcome logo's, the one the engine will use (#472: the
  // settings files do not say it, as the user file's top-level effortLevel does not reach Fable or Sonnet), and only
  // for the model the logo said it for: after a `/model` the bar shows none until the logo names the new one's, or the
  // session is back on the model it named it for.
  const stepped = effort !== undefined || before?.stepped === true
  const heard = stepped ? undefined : welcome === undefined ? before?.welcome : { model: id, ...(welcome === null ? {} : { effort: welcome }) }
  const level = effort !== undefined ? (effort ?? undefined) : stepped ? before?.effort : heard?.model === id ? heard.effort : undefined
  const origin = copy?.remote ?? undefined
  const repo = origin === undefined ? undefined : remoteRepo(origin)
  // The main working tree's config serves its linked worktrees too. One that cannot be read says nothing of a fork.
  const config = copy === null ? undefined : await $.fs.read(`${copy.mainRoot ?? copy.root}/.git/config`).catch(() => undefined)
  const links = badgeLinks(origin, typeof config === 'string' ? config : '')
  const branch = copy?.branch ?? copy?.revision?.slice(0, 7) ?? undefined
  const data: BarData = {
    ...(repo === undefined ? {} : { repo }),
    ...(Object.keys(links).length === 0 ? {} : { badgeLinks: links }),
    ...(branch === undefined ? {} : { branch }),
    ...(id === '' ? {} : { model: { id, label: withoutBrackets(breakdown === undefined ? lastLabel : (breakdown.modelLabel ?? id)) } }),
    ...(level === undefined ? {} : { effort: level }),
    ...(stepped ? { stepped } : {}),
    ...(heard === undefined ? {} : { welcome: heard }),
    tokens: figures?.context.tokens ?? 0,
    window,
    limit,
    ...(limitByModel === undefined ? {} : { limitByModel }),
    ...(cache?.expiresAt === undefined ? {} : { cache: { expiresAt: cache.expiresAt, ttl: CACHE_LIFE[cache.ttl], isWarm: cache.isWarm } }),
    plans,
    ...(figures?.cost === undefined ? {} : { cost: figures.cost.usd }),
    // Only a time: NaN would reach the state as null (JSON), and an infinite start is none.
    ...(figures !== undefined && Number.isFinite(figures.startedAt) ? { startedAt: figures.startedAt } : {}),
    now: await $.clock.now(),
  }

  sources.bar = data
  awaitExpiry($, sources, data)

  // Against what the state holds, not `before`: an emptied state is written even where the figures are the last ones.
  if (JSON.stringify(data) !== JSON.stringify(shown)) {
    await update($, barAtom, () => data)
  }

  // The remote of the folder the session started in, as for a reply's paths: a shell's `cd` moves the bar's repo, and would
  // change the addresses already on screen.
  const root = await $.session.root().catch(() => cwd)
  const own = root === cwd ? origin : (await $.vcs.detect({ path: root }).catch(() => null))?.remote
  const gitlab = (own ? gitlabHost(own) : undefined) ?? null

  if (gitlab !== (await read($, gitlabHostAtom))) {
    await update($, gitlabHostAtom, () => gitlab)
  }
}

/**
 * Gathers the bar with the effort the welcome logo's `model` line named (`level`, null where it named none), when that
 * is news and no request or `/effort` has said one. A timer runs it once the logo's draw has ended, as a draw cannot
 * write (`tell`), and again while a draw still runs (`written`).
 */
const heardWelcome = ($: EngineInterface, sources: Sources, level: string | null): Promise<void> =>
  written($, async () => {
    const shown = await read($, barAtom)

    if (shown?.stepped === true) {
      return
    }

    const id = await $.session.model().catch(() => '')

    if (shown?.welcome?.model !== id || (shown.welcome.effort ?? null) !== level) {
      await gather($, sources, undefined, level)
    }
  })

/**
 * The welcome logo's mascot, its three rows as Claude Code 2.1.353 holds them (one string joined by newlines, UTF-16 at
 * byte offset 109241768 of the binary): its eyes are the quadrants the two U+259B cells leave out.
 */
const MASCOT = [' \u2590\u259B\u2588\u2588\u2588\u259B\u2588', '\u259D\u259C\u2588\u2588\u2588\u2588\u2588\u2588\u2580', ' \u259D\u259D   \u259D\u259D '] as const

/** The cells the mascot takes, its widest row. */
const MASCOT_CELLS = 9

export const register: Register = on => {
  const colouring: Colouring = {}

  // What the mod knows of each subagent, by the Agent call's tool_use_id, and
  // the subagent id its loop's events carry, mapped back to that tool_use_id.
  // A hot reload empties both; rows are then the unknown kind until the next spawn.
  const agents = new Map<string, AgentRecord>()
  const byAgentId = new Map<string, string>()
  const runs = (a: AgentRecord) => a.finishedAt === undefined
  const any = (test: (a: AgentRecord) => boolean) => [...agents.values()].some(test)

  // The colour each agent type's definition sets (definitions.ts), read once per type, and the plugin roots its
  // plugin agents' definitions are under. A hot reload empties both: the next spawn of a type, or the lookup after a
  // draw of one (`drawnColour`), reads it again.
  const defs = definitions()
  // What draws have asked to be read once they are over (`afterDraw`: a type's colour, the font), until it is read.
  const waiting = new Set<string>()

  // The newest AGENTS_KEPT finished records stay, and every running one; an older finished row is then drawn as the
  // kind the mod never saw, on a redraw that reaches it (a resize redraws the whole transcript). A record is a few
  // hundred bytes, so a thousand stay small.
  const AGENTS_KEPT = 1000
  const prune = () => {
    let finished = [...agents.values()].filter(a => !runs(a)).length

    for (const [id, a] of agents) {
      if (finished <= AGENTS_KEPT) {
        break
      }

      if (!runs(a)) {
        agents.delete(id)
        finished--
      }
    }

    for (const [agentId, id] of byAgentId) {
      if (!agents.has(id)) {
        byAgentId.delete(agentId)
      }
    }
  }

  // Each timer period is a dispatch through the host, so a timer runs only while something needs it, and none in a
  // session no one sees. `every` stops at a hot reload, which starts these over too. A reload raises no session.start,
  // so `interactive` starts unknown (no timer) and the first spawn or gather asks the session whether anything draws it.
  let interactive: boolean | undefined
  // A running agent's row shows its elapsed time: a tick each second while one runs, which lapses once none does. A
  // spawn starts it, and so does a step, should another mod's hook have ended it by refusing a period.
  const seconds: Ticker = { at: 0 }

  // The status bar's sources (Sources), and whether the font has the Nerd Font glyphs.
  const sources: Sources = { minute: { at: 0 } }
  const glyphs: Glyphs = {}

  // The session's slash command names, asked for at most once a turn: the first row that needs them asks, and they
  // go stale at the main loop's turn end (or a session start), as commands come and go between turns (a skill
  // written, a plugin turned off). /clear, /resume and /branch raise no session.start, and empty every value the mod
  // keeps in $.state, while this module, its hooks and its timers go on; they raise session.load around a
  // classic.SessionStart of source `clear`, `resume` or `fork`, which fill the state again (2.1.358, observed:
  // agent-wiki shared/notes/claude-code/2026-12-24-clear-wipes-mod-state.md and 2026-12-24-resume-branch-mod-state.md).
  // /compact empties nothing.
  let commandNames = new Set<string>()
  let commandsFresh = false

  // The background the session last kept its generated theme current for (`themeFor`).
  const themed: Themed = {}

  on('session.start', async ($, e, next) => {
    interactive = e.isInteractive
    colouring.none = await noColourIn($)
    commandsFresh = false
    const result = await next(e)

    // Windows Terminal's files, read once: whether the font has the Nerd Font glyphs, and the terminal background,
    // from which every colour the mod draws comes.
    const terminal = await readTerminal($)
    glyphs.none = await noGlyphsIn($, terminal)
    glyphs.symbols = await symbolsIn($)
    const found = await findBackground($, defs.roots, undefined, terminal)
    await useBackground($, sources, found?.background)
    themed.background = undefined
    themed.read = undefined
    await themeFor($, themed, found)
    // Not in a session no one sees (`claude -p`, the SDK), nor under NO_COLOR, where no theme draws.
    const theme = e.isInteractive && !colouring.none ? await readTheme($, defs.roots) : undefined
    await hintTheme($, found, themeKind(theme?.setting, theme?.file))

    // The bar's figures, and from now on each minute: its session time, its reset times and the prompt cache's share left
    // move with the clock.
    sources.interactive = interactive
    await gather($, sources)

    return result
  })

  // The session watches Windows Terminal's settings files that are there, where the background comes from them: a
  // SessionStart's `watchPaths`, after which each change raises FileChanged (2.1.346, observed for a file outside the
  // folder: agent-wiki shared/notes/claude-code/2026-12-13-mod-bg-colour-sources-2.1.346.md, section 2).
  //
  // A new conversation has emptied the state by now (above), seen only after `next`: a read before it can still show the
  // old values (2026-12-24-resume-branch-mod-state.md, "Inside a classic.SessionStart hook"). What is the terminal's is
  // put back at once, for the conversation's cards. The usage is still that of the conversation just left (there
  // too), so the bar waits for `session.load`'s end; a SessionStart outside one fills it here.
  on('classic.SessionStart', async ($, e, next) => {
    const result = await next(e)

    if (await isEmptied($, sources)) {
      await (sources.swapping === true ? written($, () => putBack($, sources)) : regather($, sources))
    }

    const watched: string[] = []

    for (const path of await backgroundFiles($)) {
      if (await $.fs.exists(path).catch(() => false)) {
        watched.push(path)
      }
    }

    return watched.length === 0 ? result : { ...result, watchPaths: [...(result.watchPaths ?? []), ...watched] }
  })

  // The conversation is swapped in the same process (/clear, /resume, /branch, a rewind): once `next` resolves the new
  // one is bound, so the bar is gathered then. That the usage is its own by then was observed at /resume and /branch
  // (the same note); for /clear it rests on the d.ts alone (2.1.358, `session.load`: `next` resolves "once the new one
  // is bound"). One a hook refused (`skip`) gathers what the bar shows already.
  on('session.load', async ($, e, next) => {
    sources.swapping = true

    try {
      return await next(e)
    } finally {
      sources.swapping = false
      await regather($, sources)
    }
  })

  // Terminal's settings changed (a scheme picked, a profile's colours): the background again, and the mod drawn in its
  // colours; a file that cannot be read now keeps the last.
  on('classic.FileChanged', async ($, e, next) => {
    const result = await next(e)

    if ((await backgroundFiles($)).some(path => samePath(path, e.file_path))) {
      const found = await findBackground($, defs.roots, e.file_path)
      await useBackground($, sources, found?.background)
      await themeFor($, themed, found)
    }

    return result
  })

  // Usage moved: the first request's and the turn's end (2.1.346, observed; not each request mid-turn).
  on('session.measure', async ($, e, next) => {
    const result = await next(e)
    await gather($, sources)
    return result
  })

  // A prompt's row is bound to its prompt before it goes on, as the screen may draw it before it is stored (`bindRow`).
  // A slash command's result row: `/effort` and `/model` say what they set, the picker's choice too, with no turn
  // (2.1.346, observed: agent-wiki shared/notes/claude-code/2026-12-14-mod-effort-model-live-signals-2.1.346.md, A2).
  // Only the main conversation's own output row, a user row at the door `command` whose text is the output's
  // (observed there: no agentId, door `command`): a response, a tool result or a prompt that quotes one sets nothing.
  // A notice is of the conversation that keeps it: an agent's, of a command that agent ran, or the session's (`noticeOwners`).
  on('session.append', async ($, e, next) => {
    const text = e.message.content.map(block => (block.type === 'text' ? block.text : '')).join('')

    if (text.includes('<task-notification>')) {
      noticeOwners.set(e.uuid, e.agentId ?? null)
      capMap(noticeOwners, ROW_RESULTS_KEPT)
    }

    if (e.agentId !== undefined) {
      for (const { type, id, name } of e.message.content) {
        if (type === 'tool_use' && SHELL_TOOLS.has(asString(name))) {
          shellCalls.ran.set(asString(id), { agentId: e.agentId })
        }
      }

      capMap(shellCalls.ran, STEPS_KEPT)
    }

    if (e.agentId === undefined && (e.door === 'prompt' || e.door === 'delivery')) {
      const row = { uuid: e.uuid, door: e.door, name: e.message.name, origin: e.origin.kind, text }
      await serial(() => bindRow($, row, pending)).catch(() => undefined)
    }

    const result = await next(e)

    if (e.agentId === undefined && e.door === 'command' && e.message.type === 'user' && text.startsWith('<local-command-stdout>')) {
      const effort = /Set effort level to (\w+)/.exec(text)?.[1]

      if (effort !== undefined || /Set model to /.test(text)) {
        await gather($, sources, effort)
      }
    }

    return result
  })

  // The model changed (2.1.346, observed for `/model sonnet`, A3): its id and display name.
  on('classic.PostModelSwitch', async ($, e, next) => {
    const result = await next(e)
    await gather($, sources)
    return result
  })

  // A plugin the engine loads: its agents' definitions are under its root (`<plugin>:<agent>` types). The mod hears
  // this for every plugin with no hooks module of its own (an agents-only one among them), whatever its order, and for
  // one with a hooks module ordered after the mod, but not for one with a hooks module ordered before it, and the
  // engine replays none (2.1.346 and 2.1.353, observed: agent-wiki shared/notes/claude-code/
  // 2026-12-14-plugin-register-roots.md, section 1, and 2026-12-20-plugin-register-themes-only-2.1.353.md, sections 1
  // and 2); a bundled plugin's root is `builtin`, no folder.
  on('plugin.register', async ($, e, next) => {
    const result = await next(e)

    if (result.refuse === undefined && e.root !== 'builtin') {
      addPlugin(defs, e.name, e.root)
    }

    return result
  })

  const known = (agentId: string | undefined) => {
    const toolUseId = agentId === undefined ? undefined : byAgentId.get(agentId)

    return toolUseId === undefined ? undefined : agents.get(toolUseId)
  }

  // The Agent call wraps the agent's whole run: it returns at completion, or at
  // once when the agent was backgrounded (from the start or by ctrl+b mid-run).
  // Any other end of the call (an error, a deny, a throw beneath) ends the run too:
  // no turn.complete may follow, and a record left running keeps the timers on.
  on('tool.call', { tool: 'Agent' }, async ($, e, next) => {
    let answer: Awaited<ReturnType<typeof next>>

    try {
      answer = await next(e)
    } catch (error) {
      const record = agents.get(e.tool_use_id)

      if (record !== undefined) {
        await end($, record)
      }

      throw error
    }

    const record = agents.get(e.tool_use_id)
    const status = answer.result === undefined ? undefined : (answer.result as { status?: string }).status

    if (record === undefined) {
      return answer
    }

    if (answer.isError === true || answer.deny !== undefined || answer.result === undefined) {
      await end($, record)
    } else if (status !== undefined) {
      const now = await $.clock.now()

      if (status === 'async_launched' || status === 'remote_launched') {
        record.background = true
      }

      // A remote agent has no local loop: no event will ever end its row.
      if (status === 'remote_launched') {
        record.action = 'remote'
        record.finishedAt ??= now
      }

      if (status === 'completed') {
        record.finishedAt ??= now
      }

      await bump($, record)
    }

    return answer
  })

  on('agent.spawn', async ($, e, next) => {
    const result = await next(e)
    const now = await $.clock.now()

    // A SendMessage resume raises the spawn again, with `resume` naming the agent (d.ts, 2.1.337) and, by the resumed
    // run's notification, the SendMessage call's tool_use_id: the run belongs to the record its Agent row already
    // draws, found by the agent id, which runs again from now, in
    // the background (the message's answer comes as a notification). A resume of an agent the mod never saw (spawned
    // before a reload) makes no record: no Agent row of this session would draw it.
    if (e.resume !== undefined) {
      const toolUseId = byAgentId.get(e.resume.agentId)
      const record = toolUseId === undefined ? undefined : agents.get(toolUseId)

      if (toolUseId === undefined || record === undefined) {
        return result
      }

      // The record moves last, so `prune` drops it by this run, not by its first spawn.
      agents.delete(toolUseId)
      agents.set(toolUseId, record)

      // The resumed run has done nothing yet: until its first step ends the row says what the agent was asked to do,
      // not the last run's action. A message to an agent that still runs goes on with its run and keeps its start.
      if (!runs(record)) {
        record.startedAt = now
      }

      record.finishedAt = undefined
      record.background = true
      record.action = undefined
      // A stopped agent a message wakes runs again: its next end is its own (#424).
      delete record.stopped
      // The finished row reads agentChange, not the tick: this draws it again, running, and from then on it reads the tick.
      await update($, agentChange, n => n + 1)
    } else {
      agents.set(e.tool_use_id, {
        type: e.subagentType,
        description: e.description,
        model: result.model,
        background: e.background,
        startedAt: now,
        tokens: 0,
        ...(e.parentAgentId === undefined ? {} : { parent: e.parentAgentId }),
      })

      if (result.agentId !== undefined) {
        byAgentId.set(result.agentId, e.tool_use_id)
      }

      prune()
      // The type's colour, read now (once per type), so its row's first draw reads no file.
      await colourOf($, defs, e.subagentType)
    }

    // "Empty in a plain -p run" (d.ts, `$.session.surfaces`); a call another mod's hook refuses counts as none. A
    // gather may have asked already.
    interactive ??= sources.interactive ?? (await $.session.surfaces().catch(() => [])).length > 0
    sources.interactive = interactive

    if (interactive) {
      await keepTicking($, seconds, 1000, () => any(runs), () => update($, agentTick, n => n + 1))
    }

    await update($, agentTick, n => n + 1)

    return result
  })

  // A subagent's step moves its row. A main-loop step (no agentId) says the effort the request asks for, the
  // authoritative one (a cap or CLAUDE_CODE_EFFORT_LEVEL can differ from what /effort said; d.ts TurnStepInput.effort,
  // absent for none), and moves the usage the bar shows (d.ts: read `$.session.usage()` after the step's `next`).
  on('turn.step', async function* ($, e, next) {
    if (e.agentId === undefined) {
      const effort = e.effort === undefined ? null : String(e.effort)
      const { value: shown } = await $.state.get({ plugin: 'better-tui', key: 'bar' })

      if (shown !== null && shown !== undefined && (shown.effort ?? null) !== effort) {
        await update($, barAtom, d => (d === null ? d : { ...d, effort: effort ?? undefined, stepped: true }))
      }

      const result = yield* next(e)
      await gather($, sources, effort)
      return result
    }

    const record = known(e.agentId)

    if (interactive && record !== undefined && runs(record)) {
      await keepTicking($, seconds, 1000, () => any(runs), () => update($, agentTick, n => n + 1))
    }

    // The effort is the step's own, known before it streams: the row shows it from the first step's start, and from then on
    // the files it names in the agent's own folder. The tools of the step before have run, and may have changed files: those
    // of an agent in the foreground raise no tool.call here (below).
    if (record !== undefined) {
      const effort = e.effort === undefined ? record.effort : String(e.effort)
      const cwd = await folderOf($, e.agentId)
      const isNews = record.effort !== effort || record.cwd !== cwd
      record.effort = effort
      record.cwd = cwd
      outdate(files)

      if (isNews) {
        await bump($, record)
      }
    }

    const result = yield* next(e)

    if (record === undefined) {
      return result
    }

    const before = `${record.tokens}|${record.action}`

    if (result.usage !== null) {
      const u = result.usage
      // The latest step's counts: each call reads the whole context again, so a sum would count it once per step.
      record.tokens = u.input_tokens + u.output_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens
    }

    // A subagent runs nested inside this mod's own tool.call frame for the Agent
    // call, so its tool.call never reaches a hook: the step's tool uses say what it does.
    const last = result.toolUses.at(-1)

    if (last !== undefined) {
      const d = describeTool(last.name, last.input, { root: record.cwd ?? (await $.session.cwd()), home: (await folders($)).home })
      record.action = `${d.verb[0]} ${d.detail}`
      record.file = FILE_SITES.has(d.site) && d.detail !== '' ? { path: givenPath(last.input), at: d.verb[0].length + 1 } : undefined
      record.isInWords = isInWords(d)
    }

    // One bump when the step ends, and none when it changed nothing the row shows.
    if (`${record.tokens}|${record.action}` !== before) {
      await bump($, record)
    }

    return result
  })

  // The next turn's number, at least: a new conversation empties `turns` but not the rows' claims on them
  // (`claimedTurns`), so a number that began again would be one an old row holds, and its own row would find no turn.
  let nextTurn = 0

  on('turn.complete', async ($, e, next) => {
    // A subagent's turn is not the main loop's: no turn-end line, so no record.
    if (e.agentId === undefined) {
      commandsFresh = false

      const key = { plugin: 'better-tui', key: 'turns' } as const
      const { value = [] } = await $.state.get(key)
      const seq = Math.max(nextTurn, (value.at(-1)?.seq ?? -1) + 1)
      nextTurn = seq + 1
      const kept = [...value, { seq, durationMs: e.durationMs, endedAt: await $.clock.now() }].slice(-TURNS_KEPT)
      await $.state.set(key, kept)

      // A row whose record dropped out keeps a marker, not nothing: with no claim it would claim again on its next
      // redraw, and take a newer record of the same length. The markers go only past the cap, the oldest first.
      const oldest = kept[0]?.seq ?? 0

      for (const [row, at] of claimedTurns) {
        if (at < oldest && at !== DROPPED) {
          claimedTurns.set(row, DROPPED)
        }
      }

      // A claim on a kept record stays whatever the cap: only markers go, the oldest first. A row whose marker went
      // (past MARKS_KEPT rows) can claim again, and takes a record of its length only while that one's own row has
      // not been drawn.
      capMap(claimedTurns, MARKS_KEPT, row => claimedTurns.get(row) !== DROPPED)
    }

    const record = known(e.agentId)

    if (record !== undefined) {
      // A record already ended keeps its time: a TaskStop result may end it before its aborted run's end comes (#424).
      if (runs(record)) {
        record.finishedAt = await $.clock.now()
      }

      // A run that ended by interruption was stopped (TaskStop, the task list's stop): its rows say so (#424).
      if (e.isAborted) {
        record.stopped = true
      }

      await bump($, record)
    }

    const result = await next(e)

    // The main turn's end: its tools may have moved the branch.
    if (e.agentId === undefined) {
      await gather($, sources)
    }

    return result
  })

  // Background shells that run now, by the id the Bash/PowerShell result gave.
  // Event hooks publish the set to `runningShells`, which the turn-end lines
  // read, so they redraw as shells start and end. A ui.render hook may not
  // write $.state but may write the module, so the task-notification row can
  // end one too; the lines count from here and show it on their next redraw.
  const shells = new Set<string>()
  const all = () => [...shells]

  // How each call's row draws its result, as the last group that listed it was drawn (#419): `inline` for an expanded
  // group's (--verbose, a group a hook unfolded), whose rows draw their results inline and get no ToolResult;
  // `standalone` for a folded group's, whose calls the fullscreen full view (ctrl+o) draws as rows of their own, each
  // result its own ToolResult (d.ts 2.1.353 ToolGroup's remark at 15518). A ui.render hook may not write $.state, so the
  // ToolGroup hook keeps them here. Only a `standalone` row takes the mod's full-view row: one whose group the mod has
  // not seen (drawn before its group, or after a hot reload, which empties the map) is the engine's, as nothing says the
  // group is drawn first (engine-scout saw it so in six demos of 2.1.353, no reload or scroll tried: agent-wiki
  // shared/notes/claude-code/2026-12-20-q419-group-lines-verbose-webfetch-2.1.353.md, Q2).
  const rowResults = new Map<string, 'inline' | 'standalone'>()
  /** The most ids kept: the oldest go past it, as a row that old has long scrolled away. */
  const ROW_RESULTS_KEPT = 2000

  // The input of each call that asks Claude's questions, by its id, as its row was last drawn: a refused call's result holds
  // no question (`refusedOf`), and is drawn after the row (2.1.358, observed). A hot reload empties it, and draws both again.
  const asked = new Map<string, unknown>()

  // The input of each Write whose row the mod has drawn as its own, by the call's id, and the results drawn before that
  // row (`isNamedAbove`).
  const writeRows: WriteRows = { drawn: new Map(), awaited: new Set() }

  // Whose conversation keeps a notice, by the row's id, as nothing the row is drawn from says it: an agent's, by its id, of
  // whose folder a file the notice names then is, or the session's own (null). One that is not here may be either's: a
  // conversation that was resumed keeps none of its rows anew, and a hot reload empties the map.
  const noticeOwners = new Map<string, string | null>()

  // Of whose folder the files are that a shell command's description names (`whereRan`).
  const shellCalls: ShellCalls = { ran: new Map(), awaited: new Set() }

  // A call that went to the background (run_in_background, ctrl+b, a timeout) answers with the task's id.
  const backgrounded = (answer: { result?: unknown }) => {
    const id = answer.result === undefined ? undefined : (answer.result as { backgroundTaskId?: string }).backgroundTaskId

    if (id !== undefined && id !== '') {
      shells.add(id)
    }

    return id !== undefined && id !== ''
  }

  // The files the tool rows (`linkOf`), the cards and the replies link, as last looked up.
  const files: Files = { known: new Map(), round: 0, asked: new Map(), wanted: new Map() }
  /** What a text with files' names in it is drawn by (`findNames`). */
  const naming: Naming = { sources, files, colouring, glyphs, pending: waiting }
  const noted: Noted = {}
  const steps: GitSteps = { known: new Map() }
  const readOnce = replyReader()

  // Any tool call may have written, renamed or deleted a file, so once it finishes each is asked for again by the next
  // draw that wants it. Its own file is looked up here, before its finished row is drawn, as a draw reads no file. The
  // call's answer waits on no failure of this.
  //
  // Before a shell command of the session's own conversation runs, the folder it runs in is kept (`whereRan`): a `cd` in it, or
  // in one before it, moves the shell (d.ts 2.1.358 `$.session.cwd()` at 3892).
  on('tool.call', async ($, e, next) => {
    if (e.agentId === undefined && e.tool_use_id !== undefined && SHELL_TOOLS.has(e.tool)) {
      shellCalls.ran.set(e.tool_use_id, { folder: await $.session.cwd().catch(() => null) })
      capMap(shellCalls.ran, STEPS_KEPT)

      if (shellCalls.awaited.delete(e.tool_use_id)) {
        await written($, async () => void (await update($, filesChanged, n => n + 1)))
      }
    }

    const answer = await next(e)
    outdate(files)

    try {
      if (await read($, linksAtom)) {
        const base = await rowBase($)
        const file = await fileNamed($, describeTool(e.tool, e, base), base.root)

        if (file !== undefined) {
          await whatIsAt($, files, file.path)
        }
      }
    } catch {
      // The row's draw asks again.
    }

    return answer
  })

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const answer = await next(e)

    if (backgrounded(answer)) {
      await update($, runningShells, all)
    }

    return answer
  })

  on('tool.call', { tool: 'PowerShell' }, async ($, e, next) => {
    const answer = await next(e)

    if (backgrounded(answer)) {
      await update($, runningShells, all)
    }

    return answer
  })

  on('tool.call', { tool: 'TaskStop' }, async ($, e, next) => {
    const answer = await next(e)
    const id = answer.result === undefined ? undefined : (answer.result as { task_id?: string }).task_id

    if (id !== undefined && shells.delete(id)) {
      await update($, runningShells, all)
    }

    // A background agent's task is its one id (d.ts, AgentInfo.id): the stop ends its record, which then reads
    // `(stopped)` (#424, the owner's Q38). Its aborted run may have ended the record first, as done: still stopped.
    const record = answer.isError === true ? undefined : known(id)

    if (record !== undefined && record.stopped !== true) {
      record.stopped = true

      if (runs(record)) {
        await end($, record)
      } else {
        await bump($, record)
      }
    }

    return answer
  })

  // A shell whose notification never came (the engine lost it, or the mod reloaded between) must not run on here
  // forever: the engine's Stop lists the background work still in flight, so a shell missing there has ended (its
  // `id` is the Bash result's backgroundTaskId, observed on 2.1.337). The field is optional: absent, it says nothing.
  on('classic.Stop', async ($, e, next) => {
    // A background agent stopped with no turn.complete (TaskStop, a kill) would run on here forever: the session's own
    // list says which agents still run, by the id agent.spawn answered (d.ts, AgentInfo). One it no longer lists, or
    // lists as ended, is over; one it lists as `killed` (d.ts 2.1.352, AgentInfo.taskStatus) was stopped, and its rows
    // say so (#424). A list another mod's hook refuses, or one that throws, says nothing: no agent ends.
    const background = [...byAgentId].filter(([, id]) => {
      const a = agents.get(id)
      return a?.background && runs(a)
    })
    const listed = background.length === 0 ? undefined : await $.agent.list().catch(() => undefined)

    if (listed !== undefined) {
      const live = new Set(listed.filter(a => LIVE.has(a.taskStatus)).map(a => a.id))
      const killed = new Set(listed.filter(a => a.taskStatus === KILLED).map(a => a.id))

      for (const [agentId, id] of background) {
        const record = agents.get(id)

        if (record !== undefined && !live.has(agentId)) {
          if (killed.has(agentId)) {
            record.stopped = true
          }

          await end($, record)
        }
      }
    }

    const tasks = e.background_tasks

    if (tasks !== undefined) {
      const live = new Set(tasks.map(task => task.id))
      const gone = all().filter(id => !live.has(id))

      if (gone.length > 0) {
        for (const id of gone) {
          shells.delete(id)
        }

        await update($, runningShells, all)
      }
    }

    return next(e)
  })

  // Rows of the turn-end line pair with `turns` the way prompts pair with their times:
  // `claimedTurns` pins a row (e.requestId) to its record's `seq`, so each row keeps
  // its own record on every redraw, and as the cap drops the oldest.
  const TURNS_KEPT = 200
  const claimedTurns = new Map<string, number>()
  /** The claim of a turn-end row whose record dropped out: the row is the engine's line from then on. */
  const DROPPED = -1

  on('ui.render', { component: 'TurnDuration' }, async ($, e, next) => {
    const { word, durationMs, isExpanded, waitingFor } = e.props

    if (e.surface !== 'terminal' || isExpanded === true || waitingFor !== undefined) {
      return next(e)
    }

    const { value = [] } = await $.state.get({ plugin: 'better-tui', key: 'turns' })
    let at = claimedTurns.get(e.requestId)

    if (at === DROPPED) {
      return next(e)
    }

    if (at === undefined) {
      const used = new Set(claimedTurns.values())
      const found = value.find(r => r.durationMs === durationMs && !used.has(r.seq))

      if (found === undefined) {
        return next(e)
      }

      at = found.seq
      claimedTurns.set(e.requestId, at)
    }

    const record = value.find(r => r.seq === at)

    // A background agent still ran when the turn ended: the engine's line says so
    // (`Waiting for 1 background agent to finish`), and only it knows when one ends.
    const waiting = (r: TurnRecord) => [...agents.values()].some(a => a.background && a.finishedAt === undefined && a.startedAt <= r.endedAt)

    if (record === undefined || waiting(record)) {
      return next(e)
    }

    // As the engine's line does, every turn-end line says while a background shell runs.
    // Reading the state redraws the line when a shell starts or ends; the count is the module's.
    await read($, runningShells)
    const running = shells.size

    const line = turnLine(record)
    // The word may be the person's own, from their settings, where a control character would cost the line.
    const said = shownLine(word)
    const ink = await inkOf($, colouring)
    const { Box, Text } = $.ui.resolve(e)

    // The engine's line keeps a blank line above it; the row it replaces is that whole line.
    return (
      <Box flexDirection="row" width="100%" marginTop={1}>
        <Box minWidth={2}>
          <Text color={ink.claudeMark}>✻</Text>
        </Box>
        <Text color={ink.dim}>{`${said} for`}</Text>
        <Text>{' '}</Text>
        <Text bold color={ink.text}>
          {line.duration}
        </Text>
        <Text color={ink.success}>{` · done ${line.done}`}</Text>
        {running > 0 && <Text color={ink.dim}>{` · ${running} ${running === 1 ? 'shell' : 'shells'} still running`}</Text>}
      </Box>
    )
  })

  // The welcome logo (#417): the engine's, its mascot in Claude orange as the palette moves it to the background (on a
  // light one Anthropic's orange darkened only to 4.5:1, #397), where built-in light draws the dark theme's #d77757 at
  // 2.89:1. The props carry every line the logo shows (d.ts 2.1.352, `Welcome`, 15707); the engine draws its own dim
  // line after the tree for what the person must see (an expired trial, Remote Control's status).
  on('ui.render', { component: 'Welcome' }, async ($, e, next) => {
    const { version, model, plan, cwd, agent, isLive } = e.props

    // Before any request the bar shows the effort the logo names (#472): the engine's own, "with its effort where the
    // logo names one" (d.ts 2.1.353 `Welcome.model`, 15776), as `Fable 5.2 with medium effort` (agent-wiki
    // shared/notes/claude-code/2026-12-20-fable-effort-welcome-vs-bar-2.1.353.md). Only the session's own header: a
    // copy (`isLive` false: the `/resume` preview, an export) is another's; and not once a request or `/effort` said it.
    // The draw reads no state, which would draw the logo again at each of the bar's writes.
    if (isLive && model !== '' && sources.logo !== model) {
      sources.logo = model
      $.clock.after(0, () => void heardWelcome($, sources, / with (\S+) effort$/.exec(model)?.[1] ?? null))
    }

    if (e.surface !== 'terminal') {
      return next(e)
    }

    const ink = await inkOf($, colouring)
    const { Box, Text } = $.ui.resolve(e)

    // As the engine's logo lays it out: the mascot, two cells, then the name and version, the model and plan, and the
    // folder, each cut to the width (the d.ts 2.1.353 `Welcome`, 15750: "the mascot, and the version, model, plan and
    // folder lines"). The version, model and folder words dim, as the engine draws them in the theme's `inactive`
    // (2.1.348: agent-wiki shared/notes/claude-code/2026-12-16-light-bg-grey-text-2.1.348.md, section 3), the name bold
    // in the text colour, as #417's live check of 2026-12-19 passed it (agent-wiki
    // claude-setup/2026-12-18-better-tui-bundled-font.md, spec #409). In a session run as an agent the folder line starts
    // `@<agent> · ` (2.1.353, the same live check, #417's Q43); the name in the prompt's border is the engine's. A folder's
    // name may hold a control character on a Mac and on Linux, which would cost the logo (`shownLine`).
    return (
      <Box flexDirection="row">
        <Box flexDirection="column" width={MASCOT_CELLS} marginRight={2} flexShrink={0}>
          {MASCOT.map(row => (
            <Text color={ink.claudeMark}>{row}</Text>
          ))}
        </Box>
        <Box flexDirection="column">
          <Text wrap="truncate-end">
            <Text bold color={ink.text}>
              Claude Code
            </Text>
            <Text color={ink.dim}>{` v${shownLine(version)}`}</Text>
          </Text>
          <Text color={ink.dim} wrap="truncate-end">
            {shownLine([logoModel(model), plan].filter(part => part !== '').join(' · '))}
          </Text>
          <Text color={ink.dim} wrap="truncate-end">
            {shownLine([agent === null ? '' : `@${agent}`, cwd].filter(part => part !== '').join(' · '))}
          </Text>
        </Box>
      </Box>
    )
  })

  // Each kept prompt is bound to the row it became, by that row's uuid, at its `session.append` (`bindRow`), and a
  // row draws its bound prompt's time (`rowTime`). So identical prompts show their own times whatever order their rows
  // are drawn in (a hot reload's and lazy fullscreen drawing's too: the binding is in $.state), and a row with no kept
  // prompt behind it (an earlier session's, a record that dropped out) shows none.
  //
  // A turn-end row whose record dropped out keeps a marker (above); the markers have a cap of their own, MARKS_KEPT,
  // far past a session's rows.
  const PROMPTS_KEPT = 200
  const MARKS_KEPT = 10_000
  /**
   * The text of each kept prompt typed over a running turn until its delivery binds it, by its `seq`: the delivery's
   * text frames it. In the module alone, as the store never holds a prompt's text; a hot reload empties it.
   */
  const pending = new Map<number, string>()
  /**
   * Runs `work` on the kept prompts once the work before it is done: a prompt kept and a row bound together each read
   * and write the whole store, and one would undo the other.
   */
  let queue: Promise<void> = Promise.resolve()
  const serial = <T,>(work: () => Promise<T>): Promise<T> => {
    const run = queue.then(work)
    queue = run.then(
      () => undefined,
      () => undefined,
    )

    return run
  }

  on('prompt.submit', async ($, e, next) => {
    let stored: number | undefined

    // Only the composer's prompts get a card, so only theirs are kept.
    if (e.origin.kind === 'composer') {
      const at = await $.clock.now()

      stored = await serial(async () => {
        const ref = { plugin: 'better-tui', key: 'promptTimes' } as const
        const { value } = await $.state.get(ref)
        // An older copy of the mod kept { text: times }: that store starts over.
        const kept: PromptTimes = Array.isArray(value) ? value : []
        const seq = (kept.at(-1)?.seq ?? -1) + 1
        // Typed over a running turn (`turnId` set): delivered into it, with no user row of its own (engine-scout,
        // 2.1.346: the same with the queue key). A turn that only waits for a background agent has ended: no `turnId`.
        const mid = e.turnId !== undefined

        if (mid) {
          pending.set(seq, e.text)
        }

        for (const s of pending.keys()) {
          if (s <= seq - PROMPTS_KEPT) {
            pending.delete(s)
          }
        }

        await $.state.set(ref, [...kept, { seq, key: promptKey(e.text), at, ...(mid ? { mid: true as const } : {}) }].slice(-PROMPTS_KEPT))
        return seq
      })
    }

    // A finished background task reaches the session as a notification naming it.
    const ended = e.origin.kind === 'task-notification' ? /<task-id>([^<]+)<\/task-id>/.exec(e.text)?.[1] : undefined

    if (ended !== undefined && shells.delete(ended)) {
      await update($, runningShells, all)
    }

    // The prompt is kept before it goes on, as its row is appended and may draw before `next` resolves. One that does
    // not enter (a hook's `{ drop }`, or a throw beneath) has no row: its record goes.
    let result: Awaited<ReturnType<typeof next>> | undefined

    try {
      result = await next(e)
      return result
    } finally {
      const dropped = stored

      if (dropped !== undefined && (result === undefined || result.drop !== undefined)) {
        pending.delete(dropped)
        await serial(() => forget($, dropped))
      }
    }
  })

  // A slash command may change the commands with no turn to end (/plugin, /reload-plugins, /clear): every one raises
  // command.run, the engine's own too (d.ts), so the names go stale once it has run. So does what is known of the files, as
  // after a tool call: `/export` writes one, and its card names it.
  on('command.run', async (_, e, next) => {
    try {
      return await next(e)
    } finally {
      commandsFresh = false
      outdate(files)
    }
  })

  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    // The engine reports a finished background task as a notification row: its id ends the shell.
    const ended = e.props.origin.kind === 'task-notification' ? e.props.task?.id : undefined

    if (ended !== undefined) {
      shells.delete(ended)
    }

    const notice = e.surface === 'terminal' ? noticeOf(e.props) : undefined

    if (e.surface === 'terminal' && notice !== undefined && (await hasBullet($, sources))) {
      // What an agent did, or ran, is of its own folder (`AgentRecord.cwd`), not known for one the mod never saw at work, nor
      // where no one says who ran a command.
      const owner = notice.isAgent ? ended : noticeOwners.get(e.requestId)
      const named = await findNames($, naming, notice.text, owner === null ? undefined : (known(owner)?.cwd ?? null))

      return taskNoticeTree($.ui.resolve(e), notice, named, e.viewport?.columns ?? 120, (await inkOf($, colouring)).dim) ?? next(e)
    }

    if (e.surface !== 'terminal' || e.props.origin.kind !== 'composer') {
      return next(e)
    }

    const { Box, Text } = $.ui.resolve(e)
    const ink = await inkOf($, colouring)
    const { text } = e.props
    // A slash command's row (the one /compact keeps reaches here; a typed one is the engine's echo) is a card in the
    // permission violet of the command output cards. A prompt that starts with a path (`/tmp is full`) names no command.
    const name = /^\/(\S+)/.exec(text)?.[1]

    if (name !== undefined && !commandsFresh) {
      commandNames = new Set((await $.command.list()).map(c => c.name))
      commandsFresh = true
    }

    const icons = await drawnIcons($, glyphs, waiting)

    // A control character in the text, as in a pasted log, has Claude Code refuse the card (Doofess/better-tui#123).
    if (name !== undefined && commandNames.has(name)) {
      return (
        <Box borderStyle="round" borderColor={ink.permissionMark} paddingX={1}>
          <Text color={ink.permission} bold>
            {`${iconText(icons, 'command')}You ran ${shownText(text)}`}
          </Text>
        </Box>
      )
    }

    // Read at every draw, so a row the screen showed before its `session.append` draws its time once bound.
    const { value } = await $.state.get({ plugin: 'better-tui', key: 'promptTimes' })
    const at = rowTime(Array.isArray(value) ? value : [], e.requestId, promptKey(text))
    const header = `${iconText(icons, 'prompt')}You prompted${at === null ? '' : ` · ${clock(at)}`}`
    // Between the card's bars and the blank beside each.
    const room = (e.viewport?.columns ?? 120) - 4
    const body = namedText($.ui.resolve(e), await findNames($, naming, shownText(promptText(text))), room)

    return (
      <Box flexDirection="column" borderStyle="round" borderColor={ink.claudeMark} paddingX={1}>
        <Text color={ink.claude} bold>
          {header}
        </Text>
        <Text>{body}</Text>
      </Box>
    )
  })

  on('ui.render', { component: 'CommandOutput' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }

    const inner = await next(e)

    // A row the engine drew empty (a Box with no children) stays empty.
    if (inner.type === 'Box' && !inner.children?.length) {
      return inner
    }

    const { Box, Text } = $.ui.resolve(e)
    const ink = await inkOf($, colouring)
    const { command, args, isErrored } = e.props
    const role: Role = isErrored ? 'error' : 'permission'
    const icons = await drawnIcons($, glyphs, waiting)
    // Between the card's bars and the blank beside each.
    const room = (e.viewport?.columns ?? 120) - 4
    // The arguments alone are read for files' names (Doofess/better-tui#136): `/export` reads as a path from the drive. From
    // the session's folder, as nothing says from which a command reads them (d.ts 2.1.358 CommandRunInput at 2521).
    const given = await findNames($, naming, shownText(args))
    const before = { kind: 'text', text: shownText(`${iconText(icons, 'command')}/${command}${args === '' ? '' : ' '}`) } as const
    const head = { ...given, pieces: [before, ...given.pieces] }
    // Another plugin's own drawing of its command's output stays: Claude Code's is a node of its own (d.ts 2.1.358 at 15067,
    // "The component core draws itself").
    const printed = inner.type === 'engine' ? printedOf(e.props) : undefined
    const output = printed === undefined ? undefined : printedTree($.ui.resolve(e), await findNames($, naming, printed), room, ink.dim, isErrored)

    return (
      <Box flexDirection="column" borderStyle="round" borderColor={ink[markOf(role)]} paddingX={1}>
        <Text color={ink[role]} bold>
          {namedText($.ui.resolve(e), head, room)}
        </Text>
        {output ?? inner}
      </Box>
    )
  })

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    const { tool, input, isErrored, isInterrupted, isExpanded } = e.props

    // For its result, which has no command (`stepsOf`): here, whoever draws the row.
    if (tool === 'Bash') {
      keepSteps(steps, e.props.tool_use_id, input)
    }

    // A call with its output is finished (d.ts: undefined while it runs): any plugin's session.append hook leaves
    // `isRunning` true on a finished call (2.1.353, agent-wiki
    // shared/notes/claude-code/2026-12-20-q419-group-lines-verbose-webfetch-2.1.353.md, #443).
    const stillRunning = e.props.isRunning === true && e.props.output === undefined

    if (tool === 'AskUserQuestion') {
      asked.set(e.props.tool_use_id, input)
      capMap(asked, ROW_RESULTS_KEPT)
    }

    // The full view (ctrl+o) in the fullscreen layout, where each call is a row of its own and its result its own
    // ToolResult (d.ts 2.1.353 ToolGroup, 15518): the rows Claude Code's pictures show, in its words and the palette's
    // colours (`callRow`, #419), for a row a folded group listed (`rowResults`). A row an expanded group listed draws
    // its result inline, and one no group the mod saw listed may: both stay the engine's, as do the main screen's
    // expanded rows, NO_COLOR's and the tasks'.
    //
    // First a row that names a file a click would run, or one on another PC, whose link Claude Code would draw
    // (`fileRow`, Doofess/better-tui#86), under NO_COLOR too. A Write's or an Edit's is in no group, so its result is its
    // own ToolResult (d.ts 2.1.358 ToolUse `output`), unless a group said otherwise.
    const place = rowResults.get(e.props.tool_use_id)

    if (e.surface === 'terminal' && isExpanded === true && e.viewport?.isFullscreen === true && !stillRunning && !isInterrupted && place !== 'inline') {
      const path = place === 'standalone' || tool !== 'Read' ? fileOfRow(tool, input) : undefined

      if (path !== undefined && (await read($, linksAtom)) && (await linkTarget($, sources, waiting, path)) === 'barred') {
        const { successMark, errorMark } = await inkOf($, colouring)
        return fileRow($.ui.resolve(e), tool, shownLine(path), isErrored, { success: successMark, error: errorMark })
      }
    }

    if (e.surface === 'terminal' && isExpanded === true && e.viewport?.isFullscreen === true && rowResults.get(e.props.tool_use_id) === 'standalone') {
      const { successMark, errorMark } = await inkOf($, colouring)
      const row =
        successMark === undefined || errorMark === undefined
          ? undefined
          : callRow($.ui.resolve(e), tool, input, { isRunning: stillRunning, isErrored, isInterrupted }, e.viewport.columns, { success: successMark, error: errorMark })

      return row ?? next(e)
    }

    if (e.surface !== 'terminal' || isExpanded === true || tool === 'Task') {
      return next(e)
    }

    // For its result, which names the file where this row cannot (`isNamedAbove`). One drawn first goes by it from now on.
    if (tool === 'Write') {
      writeRows.drawn.set(e.props.tool_use_id, input)
      capMap(writeRows.drawn, ROW_RESULTS_KEPT)

      if (writeRows.awaited.delete(e.props.tool_use_id)) {
        afterDraw($, waiting, 'above', () => written($, async () => void (await update($, filesChanged, n => n + 1))))
      }
    }

    const { Box, Text } = $.ui.resolve(e)
    const ink = await inkOf($, colouring)

    // Every row the mod draws here puts its icon and verb in the text colour, an Agent row's too. Reads, searches
    // and (in fullscreen) shell commands fold into the engine's ToolGroup count line, which the ToolGroup hook below
    // redraws in Claude Code's words or leaves to the engine.
    if (tool === 'Agent') {
      const columns = e.viewport?.columns ?? 120
      const record = agents.get(e.props.tool_use_id)
      const icons = await drawnIcons($, glyphs, waiting)
      const agentIcon = iconText(icons, 'agent')

      // Only a running row reads the tick, so a finished one is not drawn again each second. A finished row with a
      // record reads agentChange: its end, and any change after it (a SendMessage resume), draw it again.
      // A finished row the mod never saw spawn reads agentChange too: its type's colour, looked up after its draw.
      if (record === undefined ? stillRunning : runs(record)) {
        await read($, agentTick)
      } else {
        await read($, agentChange)
      }

      // A spawn the mod never saw: the call's description and nothing else, the name in its definition's colour.
      if (record === undefined) {
        const definition = asString(field(input, 'subagent_type')) || 'general-purpose'
        const type = shownLine(definition)
        const verb = agentVerb(stillRunning)
        const colour = await drawnColour($, defs, waiting, definition)
        const full = cellsOf(`${agentIcon}${verb}`) + widthOf(agentName(ink, colour, type))
        const room = columns - full - ACTION_GAP
        // With no cell left for the description, it drops whole with its gap, then the name shortens (#408, Q30), as on
        // a seen agent's row.
        const name = agentName(ink, colour, type, Math.max(0, full - columns))
        // The call says a folder only where it kept the agent's own (d.ts 2.1.358 BuiltinToolResults Agent `worktreePath` at
        // 27200): with none, the agent may have worked in the session's, or in a copy since removed.
        const task = await findNames($, naming, shownLine(asString(field(input, 'description'))), asString(field(e.props.output, 'worktreePath')) || null)

        return (
          <Box flexDirection="row">
            <Text color={ink.text}>{agentIcon}</Text>
            <Text color={ink.text} bold>
              {verb}
            </Text>
            {name.map(run => <Text color={run.color} backgroundColor={run.backgroundColor}>{run.text}</Text>)}
            {room >= 1 && activityTree($.ui.resolve(e), inOneLine(task.pieces, task.icon, room).pieces, ink.text, task.ink)}
          </Box>
        )
      }

      const now = await $.clock.now()
      // Last resort: a foreground call whose row stopped running without the Agent
      // call's result reaching the mod is over all the same, and the time is kept.
      // A background call's row stops running at launch; its turn.complete ends it.
      if (!stillRunning && !record.background && record.finishedAt === undefined) {
        record.finishedAt = now
      }

      const row = agentRow(record, now)
      // The agent's name on a chip of the colour its definition sets (#331, #348), else in the text colour.
      // A background agent's row never stops running by interruption: its stop is the record's (#424).
      const mark = isInterrupted || record.stopped === true ? ' (stopped)' : isErrored ? ' ✗' : ''
      const activity = await activityOf($, naming, row, record.cwd ?? null)
      // Laid out to the row's columns, so it stays one line (`fitAgentRow`: the engine wraps a row wider than its
      // columns, and puts nothing before a ToolUse tree, 2.1.353).
      const fit = await fitAgentRow({
        columns,
        fixed: cellsOf(`${agentIcon}${mark}`),
        head: await drawnHead($, ink, defs, waiting, row, icons, 'transcript'),
        cutHead: nameCut => drawnHead($, ink, defs, waiting, row, icons, 'transcript', nameCut),
        type: row.type,
        activity,
        time: row.elapsed,
        tokens: row.tokens,
        toEdge: false,
      })

      return (
        <Box flexDirection="row">
          <Text color={ink.text}>{agentIcon}</Text>
          {fit.head.map(run => <Text color={run.color} backgroundColor={run.backgroundColor} bold={run.bold}>{run.text}</Text>)}
          {fit.activity !== undefined && activityTree($.ui.resolve(e), fit.activity, ink.text, activity.ink)}
          {mark === ' ✗' && <Text color={ink.errorMark}>{mark}</Text>}
          {mark === ' (stopped)' && <Text color={ink.text}>{mark}</Text>}
          <Text color={ink.text}>{`${' '.repeat(fit.gap)}${fit.figures}`}</Text>
        </Box>
      )
    }

    // The folder the session started in, which a shell's `cd` does not move (d.ts 2.1.358, 3900): a finished row drawn
    // again keeps its path, and every path on screen starts from one folder.
    const base = await rowBase($)
    const d = describeTool(tool, input, base)
    const state: RowState = isInterrupted ? 'stopped' : isErrored ? 'failed' : stillRunning ? 'running' : 'done'
    const { lead, verb, mark, room, detail, said, href, runsOnClick } = await rowIn($, naming, d, state, base.root, e.viewport?.columns ?? 120)
    const names = await namesInk($, colouring)
    // The files a question (Doofess/better-tui#130) or a shell command's description (Doofess/better-tui#136) names are in
    // its words, which are cut as any row's. Any other detail, a command itself among them, is no text to find names in.
    const isText = isInWords(d) && detail !== ''
    const ran = isText && SHELL_TOOLS.has(tool) && (await read($, linksAtom)) ? await whereRan($, shellCalls, e.props.tool_use_id, stillRunning) : undefined
    const from = ran === undefined ? undefined : 'agentId' in ran ? (known(ran.agentId)?.cwd ?? null) : ran.folder
    const sentence = isText ? await findNames($, naming, detail, from) : undefined

    // The icon, the verb and a plain detail in the text colour: a verb in the lavender (`permission`) stood too near the
    // link's blue (Doofess/better-tui#108, the owner's Q202). A name, an address or a command is drawn from the left, as a
    // link is (`linkTree`), one of a tool the plugin does not know too, as its name stands first; a sentence from the end
    // its first strong letter gives it, or its pieces stand in the wrong order (Doofess/better-tui#112). The blank before
    // it is a Text of its own, as one in a Text that reads from the right goes to its other end.
    return (
      <Box flexDirection="row">
        <Text color={ink.text}>{lead}</Text>
        <Text color={ink.text} bold>
          {verb}
        </Text>
        <Text color={ink.text}> </Text>
        {href !== undefined && linkTree($.ui.resolve(e), { text: said, href }, names)}
        {sentence !== undefined && <Text color={ink.text}>{namedPieces($.ui.resolve(e), inOneLine(sentence.pieces, sentence.icon, room).pieces, names)}</Text>}
        {sentence === undefined && href === undefined && said !== '' && (
          <Text color={runsOnClick ? names.runs : ink.text} dir={d.isSentence ? undefined : 'ltr'}>
            {said}
          </Text>
        )}
        {state === 'failed' && <Text color={ink.errorMark}>{mark}</Text>}
        {state === 'stopped' && <Text color={ink.text}>{mark}</Text>}
      </Box>
    )
  })

  // A tool's result block under its row (d.ts 2.1.353 ToolResult, 15468), drawn by the mod in its own colours under any
  // theme: an Edit or Write diff (#416, `diffTree`), and (#419, hooks/results.tsx) a shell's, a whole file's read's and a
  // search's block in the full view and a fetch's line in the folded view. Of a file a Write made, the heading
  // (Doofess/better-tui#100 and #112, `wroteTree`), which names the file only where the row above does not
  // (Doofess/better-tui#135, `isNamedAbove`), and on a light background the preview of its code under that
  // (Doofess/better-tui#120, `previewTree`). Of a shell command's, the files it changed (hooks/changed.tsx). Of Claude's
  // questions, answered or refused, one that names a file, in the folded view (Doofess/better-tui#130, `saidTree`). Every
  // other result, and one whose shape the mod does not know, stays the engine's, as do any other error's text (the d.ts: an
  // errored result "draws the error text and not `output`", a text no prop holds), the other surfaces and NO_COLOR, under
  // which a diff's fills are its reading.
  on('ui.render', { component: 'ToolResult' }, async ($, e, next) => {
    const { tool, output, isErrored, isExpanded } = e.props
    const columns = e.viewport?.columns ?? 120

    if (e.surface === 'terminal' && tool === 'AskUserQuestion') {
      const said = isExpanded === true || !(await hasBullet($, sources)) ? undefined : isErrored ? refusedOf(asked.get(e.props.tool_use_id), output) : answersOf(output)

      return (said && saidTree($.ui.resolve(e), said.heading, await findNames($, naming, said.text), columns, (await inkOf($, colouring)).dim)) ?? next(e)
    }

    // The palette's dim grey, which NO_COLOR leaves undefined, as it does every colour.
    const { dim } = e.surface === 'terminal' && !isErrored ? await inkOf($, colouring) : NO_INK

    if (dim === undefined) {
      return next(e)
    }

    const patch = patchOf(tool, output)

    if (patch !== undefined) {
      const { diff, code } = inkFor(await read($, backgroundAtom))

      return diffTree($.ui.resolve(e), patch, { ...diff, code, gutter: dim, connector: dim }, columns) ?? next(e)
    }

    // The files a shell command changed, in the folded view (`changedRows`, Doofess/better-tui#127). A guard: whatever fails
    // stands before `next` is handed the output alone, or the files would be gone from the screen.
    const changed = isExpanded === true ? undefined : changedFiles(tool, output)

    if (changed !== undefined) {
      const { printed } = changed
      const rows = await changedIn($, changed, { id: e.props.tool_use_id, columns }, naming, { noted, steps }, $.ui.resolve(e)).catch(() => undefined)

      return rows === undefined ? next(e) : changedTree($.ui.resolve(e), printed && (await next({ ...e, props: { ...e.props, output: printed } })), rows)
    }

    // A new file (`wroteHeading`, Doofess/better-tui#100, #112): in every view, as each has one. On a light background its
    // code is in the owner's colours (`previewTree`, Doofess/better-tui#120); on a dark one he likes Claude Code's.
    const made = madeFile(tool, output)

    if (made !== undefined) {
      const el = $.ui.resolve(e)
      const background = await read($, backgroundAtom)
      const isLinked = await read($, linksAtom)
      const preview = kindOf(background) === 'light' ? previewTree(el, made, e.viewport, isExpanded === true, { dim, code: inkFor(background).code.background }) : undefined
      let heading: ReturnType<typeof wroteHeading> | undefined

      if (!isLinked && preview === undefined) {
        return next(e)
      }

      // A guard: whatever fails leaves Claude Code's result whole. So all that can fail stands here, before `next` is
      // handed the stand-in path: a hook that fails after it leaves what `next` answered on screen, `Wrote 2 lines to _.bat`.
      try {
        // Where a link to it leads, undefined for one that has none: a file with no address, or one on another PC, which has
        // none in Claude Code's heading either (2.1.358, observed). That heading then stays, but over the mod's preview.
        const place = isNetwork(made.filePath) ? undefined : await linkTarget($, sources, waiting, made.filePath)
        const { home, config } = await folders($)
        const root = await $.session.root()

        // A guard: Claude Code has a result of its own for a new plan (`isPlan`), and a stand-in path would hide that it is
        // one. A file that runs is asked no setting, as one that cannot be read would give it Claude Code's link.
        if (place === 'barred' || ((place ?? preview) !== undefined && !isPlan(made.filePath, await $.settings.read({ key: 'plansDirectory' }), root, config))) {
          // The full view's heading has the path whole, as given (2.1.358, observed), and this one breaks into its rows. A
          // guard: a control character in the name costs the whole result.
          const shown = shownLine(isExpanded === true ? made.filePath : pathShown(made.filePath, root, home))
          const icon = isLinked && place !== undefined ? iconText(await drawnIcons($, glyphs, waiting), 'file') : ''
          const names = await namesInk($, colouring)
          const href = isLinked && typeof place === 'object' ? place.href : undefined
          const headed = (isSaid: boolean) => wroteHeading(el, made.content, { shown, icon, href, isSaid }, columns, { ...names, dim })
          // No second time under a row that names it, but in the full view, where the name stays under every file's row, Claude
          // Code's own and the mod's of a file that runs (`fileRow`). In a window so narrow that Claude Code's heading would
          // show past the words alone, the name stays and fills those rows.
          const bare = isExpanded !== true && (await isNamedAbove($, naming, writeRows, { id: e.props.tool_use_id, path: made.filePath }, columns)) ? headed(false) : undefined
          heading = bare !== undefined && (preview !== undefined || bare.covers <= bare.rows.length) ? bare : headed(true)
        }
      } catch {
        // Claude Code's.
      }

      if (heading !== undefined && preview !== undefined) {
        return madeTree(el, heading, preview)
      }

      if (heading !== undefined) {
        return wroteTree(el, await next({ ...e, props: { ...e.props, output: { ...made, filePath: heading.path } } }), heading)
      }
    }

    // Every picture of Claude Code's blocks was taken in the fullscreen layout, where its full view (ctrl+o) draws each
    // call's row and result block apart (d.ts 2.1.353 ToolGroup, 15518) and its folded view folds a shell call, a read
    // or a search into the count line (ToolGroup); the main screen's views, no picture shows.
    if (e.viewport?.isFullscreen !== true) {
      return next(e)
    }

    const el = $.ui.resolve(e)
    const shell = SHELL_TOOLS.has(tool)
    // The folded view's: a fetch's line. The full view's: a shell's, a read's and a search's blocks (a fetch's draws the
    // reply under it, unindented, and no prop says which component draws that).
    const block =
      isExpanded !== true
        ? tool === 'WebFetch'
          ? fetchTree(el, output, { dim })
          : undefined
        : shell
          ? shellTree(el, output, columns, { dim })
          : tool === 'Read'
            ? readTree(el, output, { dim })
            : searchTree(el, tool, output, columns, { dim })

    return block ?? next(e)
  })

  // The folded line of a run of calls (d.ts 2.1.353 ToolGroup, 15523), drawn in the palette's dim grey where its calls
  // are all reads, all shell commands, one search, or one search then one read (`groupTree`): only a finished group of
  // calls alone, folded, takes a tree of the mod's (its `isCallsOnly`, which the d.ts asks of a hook that draws a group
  // its own way, and which a failed call makes false: so ` · 1 failed` and a refused call's `Did not run` stay the
  // engine's); a live group, which can show the current task's summary, an unfolded one, the other surfaces and NO_COLOR
  // are the engine's, as is every other group.
  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    const { calls, isActive, isExpanded, isCallsOnly } = e.props

    // An expanded group's rows draw their results inline, with no ToolResult (d.ts 2.1.353 ToolUse `output`), a folded
    // group's in the full view their own: each call's kind is kept, the latest draw's, for the ToolUse hook
    // (`rowResults`).
    if (e.surface === 'terminal') {
      for (const call of calls) {
        if (call.tool_use_id !== undefined) {
          rowResults.delete(call.tool_use_id)
          rowResults.set(call.tool_use_id, isExpanded ? 'inline' : 'standalone')
        }
      }

      capMap(rowResults, ROW_RESULTS_KEPT)
    }

    if (e.surface !== 'terminal' || isActive || isExpanded || isCallsOnly !== true) {
      return next(e)
    }

    const { dim } = await inkOf($, colouring)
    const tree = dim === undefined ? undefined : groupTree($.ui.resolve(e), calls, { dim })

    return tree ?? next(e)
  })

  // A notice under the logo (d.ts 2.1.352 InfoNotice, 15665), its text and command in the palette's dim grey
  // (`noticeTree`), where Claude Code draws it in the theme's; NO_COLOR leaves it the engine's.
  on('ui.render', { component: 'InfoNotice' }, async ($, e, next) => {
    const { dim } = e.surface === 'terminal' ? await inkOf($, colouring) : NO_INK

    if (dim === undefined) {
      return next(e)
    }

    // It may name a model as the person's own settings do, and a control character in that would cost the line.
    const { text, command } = e.props

    return noticeTree($.ui.resolve(e), shownLine(text), command === null ? null : shownLine(command), { dim })
  })

  /** The cells a nested task-list row's connector takes for each level it is nested (d.ts 2.1.348, AgentRow `columns`). */
  const NEST_CELLS = 2
  /** The most levels of nesting a task-list row counts: a bound on the walk up its parents, should their ids loop. */
  const MAX_DEPTH = 16

  // A subagent's row in the task list under the hint line (#356): its agent row, as the transcript draws it but headed
  // `Subagent →` in the text colour, running or finished (#369, #408), after the engine's pointer, connector and bullet, which stay the engine's as the `● main` row does (d.ts 2.1.348 AgentRow: a
  // tree "stands for everything after the row's pointer, connector and bullet"; not raised for `main`). A tree loses the
  // engine's right column (observed, agent-wiki shared/notes/claude-code/2026-12-16-light-bg-grey-text-2.1.348.md,
  // section 3), so the mod draws the time and tokens there itself, at the body's right edge. The draw reads only what
  // the mod holds: the agent's record, the props, the colour its type's lookup kept (`drawnColour`), the palette; no file.
  on('ui.render', { component: 'AgentRow' }, async ($, e, next) => {
    const props = e.props

    // The engine's: a hidden row, one whose `body` the person's settings draw, a teammate's (running between its turns,
    // which no agent row says), and the other surfaces' rows.
    if (e.surface !== 'terminal' || props.isHidden || props.body !== undefined || props.kind !== 'local_agent') {
      return next(e)
    }

    const { Box, Text } = $.ui.resolve(e)
    const ink = await inkOf($, colouring)
    // The set the session's start chose; a draw reads no font setting, so before that (after a hot reload) the Symbol
    // icons, until the font is found after the draw.
    const icons = await drawnIcons($, glyphs, waiting)
    const now = await $.clock.now()
    // The agent's record; for one the mod never saw spawn (after a hot reload), the same words from its props, whose
    // finished agent's end is not among them.
    const record = known(props.id)

    // A task the engine holds as killed is over, though no word of its stop reached the mod yet (no TaskStop result,
    // its aborted run's end still to come): its record ends here, as stopped, its time fixed now (#424). A draw may
    // write the module, not $.state: its transcript row, running, redraws on the next tick.
    if (record !== undefined && runs(record) && props.taskStatus === KILLED) {
      record.finishedAt = now
      record.stopped = true
    }

    const running = record === undefined ? LIVE.has(props.taskStatus) : runs(record)
    const effort = props.effort ?? props.lastRequest?.effort
    const seen: AgentRecord = record ?? {
      type: props.type,
      description: firstLine(props.label) || props.description,
      ...(props.model === undefined ? {} : { model: props.model }),
      ...(effort === undefined ? {} : { effort: String(effort) }),
      background: true,
      startedAt: props.startTime,
      ...(running ? {} : { finishedAt: now }),
      tokens: props.tokenCount,
    }

    // A running row redraws each second, a finished one only when its record changes (as the transcript's).
    if (running) {
      await read($, agentTick)
    } else {
      await read($, agentChange)
    }

    const row = agentRow(seen, now)
    // `columns` is a top-level row's body; a nested row's connector takes NEST_CELLS of them a level (d.ts 2.1.348,
    // AgentRow). The levels: its parent, then each parent's own as the mod saw it spawn (a parent it never saw ends the
    // count).
    let depth = 0

    for (let parent = props.parentId; parent !== undefined && depth < MAX_DEPTH; parent = known(parent)?.parent) {
      depth++
    }

    // A stopped agent reads `(stopped)` after its activity, as on its transcript row (#424): its record's stop, or the
    // task's own status, `killed` (d.ts 2.1.352, AgentInfo.taskStatus), for one the mod never saw or whose stop it missed.
    const mark = record?.stopped === true || props.taskStatus === KILLED ? ' (stopped)' : ''
    const activity = await activityOf($, naming, row, props.cwd)
    // Laid out as the transcript's row (`fitAgentRow`), but that the gap before the time and tokens reaches the body's
    // right edge. A finished agent the mod never saw has no time to keep: its tokens alone, which then never drop.
    const fit = await fitAgentRow({
      columns: props.columns === undefined ? Number.POSITIVE_INFINITY : props.columns - NEST_CELLS * depth,
      fixed: mark.length,
      head: await drawnHead($, ink, defs, waiting, row, icons, 'taskList'),
      cutHead: nameCut => drawnHead($, ink, defs, waiting, row, icons, 'taskList', nameCut),
      type: row.type,
      activity,
      time: record === undefined && !running ? undefined : row.elapsed,
      tokens: row.tokens,
      toEdge: true,
    })

    return (
      <Box flexDirection="row">
        {fit.head.map(run => <Text color={run.color} backgroundColor={run.backgroundColor} bold={run.bold}>{run.text}</Text>)}
        {fit.activity !== undefined && activityTree($.ui.resolve(e), fit.activity, ink.text, activity.ink)}
        {mark !== '' && <Text color={ink.text}>{mark}</Text>}
        <Text color={ink.text}>{`${' '.repeat(fit.gap)}${fit.figures}`}</Text>
      </Box>
    )
  })

  // A reply's links and files (d.ts 2.1.358 AssistantMessage, 15315), each with its icon, in the Markdown Claude Code
  // draws the reply from (replies.ts), a file a click would run highlighted with no link, one Claude wrote to it taken off
  // (Doofess/better-tui#86), and the paragraphs, headings, lists, quotes and short tables that hold one drawn here, in a tool
  // row's look (reply.tsx, Doofess/better-tui#131 to #133); the stored message and `/copy` keep the original. Only where the
  // terminal shows links, as Claude Code writes the address after every label where it does not. A reading that fails leaves
  // the reply as written, and a drawing that does, or that is not the mod's to make (`drawnReply`), leaves the whole of it to
  // Claude Code.
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }

    const { text } = e.props
    const reply = await replyFor($, naming, readOnce, text, e.viewport?.columns)
    const claudeRow = async (markdown: string, isFirstOfReply: boolean) => next({ ...e, props: { ...e.props, text: markdown, isFirstOfReply } })

    return (await drawnReply($, naming, $.ui.resolve(e), reply, e, claudeRow)) ?? next(reply.markdown === text ? e : { ...e, props: { ...e.props, text: reply.markdown } })
  })

  // The mod's row of the band above the prompt (d.ts 2.1.353 AbovePrompt, 15968: each plugin that hooks it is asked for
  // its own): the test link (testlink.tsx) in a box of no height, which takes no row of the screen (2.1.358, observed),
  // so that Claude Code says whether the terminal shows links. A survey has the band to itself.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || e.plugin !== 'better-tui' || interactive === false || e.props.hasSurvey) {
      return next(e)
    }

    const { Box, Client } = $.ui.resolve(e)

    return (
      <Box flexDirection="column">
        <Box height={0} overflow="hidden" flexDirection="row">
          <Client key={TEST_LINK} module="./testlink.tsx" />
        </Box>
        {await next(e)}
      </Box>
    )
  })

  // The test link's width: one cell, its label alone, means the terminal shows links. The newest answer counts, as
  // Claude Code may learn the terminal's name after the first draw; the rows that read it are drawn again.
  on('ui.message', { element: TEST_LINK }, async ($, e, next) => {
    sources.links = field(e.data, 'columns') === 1
    await written($, () => putHeard($, sources))
    return next(e)
  })

  // The status bar: the bar's figures laid out at the footer's width, or, where the person's status line command
  // printed something (`text` non-null; null with no command, an empty or failing one, and before its first output,
  // 2.1.346 observed), that output untouched, and none of the bar's pieces on the hint line.
  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }

    // What this draw sees goes to the hint line through `footerAtom`, written by a timer once the draw has ended.
    const seen = { columns: e.props.columns, aside: e.props.text !== null }
    const told = await read($, footerAtom)
    sources.footer = seen

    if (told?.columns !== seen.columns || told.aside !== seen.aside) {
      $.clock.after(0, () => void tell($, seen))
    }

    const at = await read($, barLayout)

    // Figures an earlier version left (`barLayout`): gathered again at once, as no event may come in an idle session.
    if (at === null && (await read($, barAtom)) !== null) {
      afterDraw($, waiting, 'bar', () => regather($, sources))
    }

    if (seen.aside || at === null) {
      return next(e)
    }

    colouring.none ??= await noColourIn($)
    const { line } = at(e.props.columns, colouring.none, await drawnIcons($, glyphs, waiting))
    const { Box, Text } = $.ui.resolve(e)

    // One Text, so a row narrower than the layout cuts its end instead of wrapping onto a second line.
    const row = (
      <Text wrap="truncate-end">
        {line.map(span => (
          <Text color={span.colour ?? undefined} bold={span.bold}>
            {span.text}
          </Text>
        ))}
      </Text>
    )
    // The theme mismatch hint, a row above the bar, so the bar stays next to the hint line its pieces line up on;
    // only where a second row is to spare (`maxRows`, d.ts 2.1.352 StatusLine: fewer where more would push the hint
    // line off the screen). Its time is also held against the bar's last gather, so a hot reload, which drops the
    // timer that ends it, ends it by the next minute's.
    const hint = await read($, themeHintAtom)
    const gathered = (await read($, barAtom))?.now ?? 0

    if (hint === null || gathered >= hint.until || e.props.maxRows < 2) {
      return row
    }

    return (
      <Box flexDirection="column">
        <Text wrap="truncate-end" color={(await inkOf($, colouring)).text}>
          {hint.text}
        </Text>
        {row}
      </Box>
    )
  })

  on('ui.render', { component: 'PromptHint' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }

    const laidAt = await read($, barLayout)
    const footer = await read($, footerAtom)
    // The live permission mode: a get while drawing redraws the line on Shift+Tab (2.1.346, observed within 4 ms).
    const { value: mode } = await $.state.get({ plugin: 'engine', key: 'mode' })
    const icons = await drawnIcons($, glyphs, waiting)

    // A control character in it would cost the line, drawn by the mod or handed on with a tail.
    const hint = shownLine(e.props.hint)
    // Shell mode has no label. Where no mode is served, the default mode's own hint names it, and before any other the
    // widest label is reserved (`MODE_LABEL`).
    const served = typeof mode === 'string' ? mode : hint.startsWith(DEFAULT_HINT) ? 'default' : ''
    const label = e.props.isShellMode === true ? 0 : (LABEL_CELLS[served] ?? MODE_LABEL)
    // The permissions shield stands behind the label of every mode but the default one, whose hint is never the cycle one,
    // and before no pill, whose click a rewritten hint ends. The engine draws the label's ` · ` itself, outside this hook,
    // so the shield follows the dot: `⏵⏵ bypass permissions on · <shield> (…)`. The mode is not on the event, so the shield
    // is dim like the hint rather than in the mode's colour.
    const shield = label > 0 && hint.startsWith(CYCLE_HINT) ? iconAt(icons, 'shield') : { text: '', after: '' }
    const whole = `${shield.text}${shield.after}${hint}`
    // Claude Code's own line, the same string where no shield is put before it, as a pill in a changed one takes no click.
    const engineLine = (tail = '') => next(whole === e.props.hint && tail === '' ? e : { ...e, props: { ...e.props, hint: whole, ...(tail === '' ? {} : { tail }) } })

    if (laidAt === null || footer?.aside === true) {
      return engineLine()
    }

    const columns = e.viewport?.columns ?? 80
    colouring.none ??= await noColourIn($)
    // The status line's own width, as its last draw found it; before that draw, the footer's as the engine keeps it.
    const { badgeLinks: known, ...overflow } = laidAt(footer?.columns ?? columns - MARGIN, colouring.none, icons).overflow
    // A PR badge is a link only where the terminal shows links, as on a tool row: elsewhere Claude Code writes the address after
    // it (d.ts 2.1.358 LinkProps, 8644), past the cells the row has for it.
    const isLinked = known !== undefined && (await read($, linksAtom))
    const record: Overflow = { ...overflow, label, ...(isLinked ? { badgeLinks: known } : {}) }
    const drawn = hintLine(record, hint, shield, columns, labelIcon(icons, 'web'))

    if ('tail' in drawn) {
      return engineLine(drawn.tail)
    }

    const { parts, cells, placed } = drawn
    const el = $.ui.resolve(e)
    const { Box, Text, Button } = el
    const ink = await inkOf($, colouring)
    const names = await namesInk($, colouring)
    const colourless = ink === NO_INK
    let at = cells

    // The pieces keep the bar's own colours, the palette's; under NO_COLOR they have none.
    const rest = placed.map(piece => {
      const gap = piece.col - at
      at = piece.col + widthOf(piece.spans)
      return [
        <Text>{' '.repeat(gap)}</Text>,
        ...piece.spans.map(span => (
          <Text
            color={colourless ? undefined : (span.colour ?? (span === separatorSpan ? ink.text : undefined))}
            bold={span.bold === true}
            underline={span.underline === true}
          >
            {span.text}
          </Text>
        )),
      ]
    })

    // The hint dim, but the PR badge: where its repo is known a link as the transcript's are (Doofess/better-tui#143; the
    // engine's badge is a link, which a rewritten line loses; `badgeLinks`), else its mark in the palette's yellow and its
    // number in its text colour. And the pill as the engine draws it at rest (#420): its words in the palette's pill, the
    // engine's cyan (PILL_COLOUR) corrected to the background, with no inverse and no fill.
    const run = (part: HintPiece) => {
      if (part.kind === 'link') {
        return linkTree(el, part, names)
      }

      if (part.kind !== 'badge') {
        return <Text color={part.kind === 'pill' ? ink.pill : ink.dim}>{part.text}</Text>
      }

      return [
        <Text color={ink.dim}>{`${part.word} `}</Text>,
        <Text color={ink[markOf(BADGE_MARK)]}>{part.mark}</Text>,
        <Text color={ink[BADGE_NUMBER]}>{part.number}</Text>,
      ]
    }

    // While a turn runs the pill is text and no button: a press would only queue /tasks until the turn ends (the owner's
    // Q149, 2026-12-27, Doofess/better-tui#67). ↓ then Enter opens the list then too (the note hint.ts's `HINTS` names).
    if (e.props.isWorking || !parts.some(part => part.kind === 'pill')) {
      // One Text, so a row narrower than the estimate cuts its end instead of wrapping onto a second line.
      return (
        <Text wrap="truncate-end">
          {parts.map(run)}
          {rest}
        </Text>
      )
    }

    // Idle, a press of the pill opens the background tasks list.
    return (
      <Box flexDirection="row">
        {parts.map(part =>
          part.kind === 'pill' ? (
            <Button key="tasks" plain onPress={() => void $.command.run({ command: 'tasks' })}>
              {run(part)}
            </Button>
          ) : (
            <Text>{run(part)}</Text>
          ),
        )}
        <Text wrap="truncate-end">{rest}</Text>
      </Box>
    )
  })
}
