import { atom, derive, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionContextBreakdown, Timer } from 'claude-code'

import type { BarData, PromptTimes, TurnRecord } from '../types'
import {
  barInk,
  BLOCKS,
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
  type Moved,
  type Overflow,
  SEPARATOR,
  type Span,
  type Time,
  toBlock,
  type TopBlocks,
  widthOf,
  withName,
  withoutBrackets,
  withTime,
} from './bar'
import { envBackground, fragmentFolders, isSettingsText, readBackground, resolveBackground, terminalBackground, terminalSettings, themeBackground, themeFile, themeKind } from './background'
import { nerdFont, terminalFont, vscodeFont, vscodeSettings } from './font'
import { type IconSet, iconAt, iconText, labelIcon, type SymbolSet, type ToolSite } from './icons'
import { type AgentColour, chipFill, chipOf, conversions, correct, type DiffInk, diffInk, type Kind, kindOf, PILL_COLOUR, palette, REFERENCE, REFERENCE_COLOURS, tracks, type Palette, type Role } from './colour'
import { addPlugin, colourOf, type Definitions, definitions, keptColour, lookedUpBefore } from './definitions'
import { diffTree, patchOf } from './diff'
import { callRow, fetchTree, field, fileOfRow, fileRow, groupTree, noticeTree, readTree, SHELL_TOOLS, searchTree, shellTree } from './results'
import { folders, noColourIn } from './home'
import { type FileAt, fileAt, type Files, isFileAt, LINK_BLUE, type Linked, linkTree, outdate, placeAt, relative, webLink } from './links'
import { badgeLinks, gitlabHost, remoteRepo } from './remotes'
import { linkedReply } from './replies'
import { clickRuns, isScript, namesScript, type Opening, scriptEditors } from './runs'
import { type Found, themeFor, type Themed } from './theme'

export type { BarData, Overflow, Palette, Role, TurnRecord }
export { chipFill, conversions, correct, kindOf, PILL_COLOUR, palette, REFERENCE, REFERENCE_COLOURS, tracks }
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
 * The colours of the last background asked for: the palette, the status bar's (the palette and the meter tracks), and
 * a diff's (colour.ts `diffInk`, #416), the one cache of all three. Built when the background is found, before the
 * draws that read it, so a draw only reads them (after a hot reload, which empties the module, the first draw builds
 * them again).
 */
let inks: { background: string; ink: Palette; bar: BarInk; diff: DiffInk } | undefined

function inkFor(background: string): { ink: Palette; bar: BarInk; diff: DiffInk } {
  if (inks?.background !== background) {
    const ink = palette(background)
    inks = { background, ink, bar: barInk(ink, tracks(background)), diff: diffInk(background) }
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
  /** What the agent does now. */
  activity: string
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
 * then the name cut, then last of all the tokens dropped (`narrowFit`), so the row stays one line. `activity` comes
 * with its gap, empty when dropped; `gap` is the spaces before `figures`.
 */
async function fitAgentRow(parts: AgentRowParts): Promise<{ head: Run[]; activity: string; gap: number; figures: string }> {
  const tokenText = parts.time === undefined ? parts.tokens : ` · ${parts.tokens}`
  const whole = `${parts.time ?? ''}${tokenText}`
  // The row's cells but for the activity, its gap and the gap before the figures.
  const spare = parts.columns - parts.fixed - widthOf(parts.head) - whole.length
  const room = spare - ACTION_GAP - TAIL_GAP

  if (room >= 1) {
    const activity = `${' '.repeat(ACTION_GAP)}${cut(parts.activity, room)}`
    const gap = parts.toEdge && Number.isFinite(spare) ? Math.max(TAIL_GAP, spare - [...activity].length) : TAIL_GAP

    return { head: parts.head, activity, gap, figures: whole }
  }

  const fit = narrowFit(spare, parts.toEdge ? Number.POSITIVE_INFINITY : TAIL_GAP, parts.type.length - 1, parts.time === undefined ? 0 : tokenText.length)

  return {
    head: fit.nameCut > 0 ? await parts.cutHead(fit.nameCut) : parts.head,
    activity: '',
    gap: fit.gap,
    figures: fit.keepTokens ? whole : (parts.time ?? ''),
  }
}

/** Where an agent row is drawn: the transcript's tool row, or the task list under the hint line. */
type AgentPlace = 'transcript' | 'taskList'

/**
 * The head of an agent row, the transcript's or the task list's by `place` (#356): the state word bold in the
 * permission colour, the agent's name (`agentName`), then the model after its icon in its family's colour (Fable's in
 * the bar's still gold gradient, bold, running or finished, #467) and the effort level after its icon in the level's,
 * both icons the status bar's own, of the set `icons`. In the task list the state word is `Subagent` alone, running or
 * finished, in the text colour as the arrow after it (#369, #408, the owner's).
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
    place === 'taskList' ? { text: 'Subagent', color: ink.text, bold: true } : { text: row.verb, color: ink.permission, bold: true },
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

type Described = { site: ToolSite; verb: [string, string]; detail: string }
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

/** The place in the icon set (icons.ts), a verb pair (present, past) and a detail for one tool call, in plain words. */
export function describeTool(tool: string, input: unknown, cwd: string): Described {
  const path = (value: unknown) => relative(asString(value), cwd)

  switch (tool) {
    case 'Bash':
    case 'PowerShell': {
      const description = firstLine(asString(field(input, 'description')))

      return { site: 'shell', verb: ['Running', 'Ran'], detail: description !== '' ? description : firstLine(asString(field(input, 'command'))) }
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

      return { site: 'question', verb: ['Asking you', 'Asked you'], detail: Array.isArray(questions) ? asString(field(questions[0], 'question')) : '' }
    }
    case 'WebFetch':
      return { site: 'webFetch', verb: ['Fetching', 'Fetched'], detail: asString(field(input, 'url')) }
    case 'WebSearch':
      return { site: 'webSearch', verb: ['Searching', 'Searched'], detail: asString(field(input, 'query')) }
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

/** The words of an agent row: `finishedAt` set means finished. */
export function agentRow(a: AgentRecord, now: number) {
  const finished = a.finishedAt !== undefined

  return {
    verb: agentVerb(!finished),
    type: a.type,
    model: a.model === undefined ? undefined : modelName(a.model),
    effort: a.effort,
    action: finished ? (a.action === 'remote' ? 'remote' : 'done') : a.action ?? a.description,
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
  return agentHead(ink, await drawnColour($, defs, pending, row.type), row, icons, place, nameCut)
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

  const made = new Map<string, Layout>()

  return (columns, colourless, set) => {
    const key = `${columns} ${colourless} ${set}`
    let out = made.get(key)

    if (out === undefined) {
      // A resize asks a width at a time; the two lines' widths are all that is ever asked again.
      if (made.size >= 4) {
        made.clear()
      }

      out = layout(data, colourless ? NO_BAR_INK : inkFor(background).bar, set, columns)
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
 * on 2.1.358, the note `rowEnd` names). The default mode's is `⏸ manual mode on · `, before `? for shortcuts` too
 * (observed on 2.1.358, the note `HINTS` names).
 */
const LABEL_CELLS: Record<string, number> = { default: 19, acceptEdits: 21, auto: 18, bypassPermissions: 27, dontAsk: 18, plan: 17 }

/** Screen column where the engine starts the mode label, or the hint when there is none (measured on 2.1.310). */
const HINT_X = 2

/**
 * The hint line's right limit for a tree of the hook's own, in a window `columns` wide: the screen column after the last
 * cell, the status line's own last, so the two lines' right ends stand in one column. A cell past it is cut with an
 * ellipsis, and some four to eight wrap the mode label onto a second row (measured on 2.1.358 at 60 to 200 columns:
 * agent-wiki shared/notes/claude-code/2026-12-25-hint-line-right-limit-2.1.358.md).
 */
const rowEnd = (columns: number) => HINT_X + columns - MARGIN

/**
 * The same limit for the engine's own dim `tail`, a cell short of the bar's end: the engine keeps that cell for itself and
 * ends a longer tail in an ellipsis there (measured on 2.1.358, the same note).
 */
const tailEnd = (columns: number) => rowEnd(columns) - 1

/**
 * Cells of the mode label the engine draws in front of the hint on the same row, the widest one with its
 * separator (`⏵⏵ bypass permissions on · `, 27 on 2.1.358), where the host serves no permission mode (LABEL_CELLS has
 * the rest). The hint text leaves the label out, so it is reserved in front of every hint, a background shell's `1 shell`
 * in any mode, but shell mode's `! for shell mode`, which has no label (2.1.358, the same note).
 */
const MODE_LABEL = 27

/** The default permission mode's hint, which no other mode has. */
const DEFAULT_HINT = '? for shortcuts'
/** The hint of every permission mode but the default one. */
const CYCLE_HINT = '(shift+tab to cycle)'

/**
 * The hints: parts of Claude Code's `hint` that only name a key. None stands on a row with a piece of the bar, whether or
 * not the pieces need the room (the owner, 2026-12-27, Doofess/better-tui#67), but beside a `$ 0.00` alone, which tells
 * nothing yet (2026-12-28, Doofess/better-tui#73). Observed on 2.1.358, in each mode, idle and while a turn runs:
 * agent-wiki shared/notes/claude-code/2026-12-27-hint-line-hint-strings-and-pills-2.1.358.md. Left out on purpose, so a
 * line with one stays Claude Code's: shell mode's `! for shell mode`, and `enter to view tasks`, there while the pill is
 * selected.
 */
const HINTS: ReadonlySet<string> = new Set([
  CYCLE_HINT,
  DEFAULT_HINT,
  'esc to interrupt',
  '← for agents',
  '↓ to manage',
  'ctrl+t to hide tasks',
  'ctrl+t to show tasks',
])

/**
 * What `hint` keeps on a row with a piece of the bar, the pill and the PR badge; null where another part is there too,
 * information the plugin does not know.
 */
const withoutHints = (hint: string): string | null => {
  const kept = hint.split(' · ').filter(part => part !== '' && !HINTS.has(part))
  return kept.every(part => PILL.test(part) || PR_BADGE.test(part)) ? kept.join(' · ') : null
}

/**
 * The background-tasks pill as the engine labels it: shells and monitors, agents, workflows, teams, MCP tasks, a
 * count of tasks, cloud sessions and ultraplan behind a ◇ or ◆, or a lone task with no count (`dreaming`). Read from
 * 2.1.332's label switch on 2026-11-30; `local agents` is 2.1.310's.
 */
const PILL = new RegExp(
  '^(?:' +
    [
      String.raw`\d+ shells?(?:, \d+ monitors?)?`,
      String.raw`\d+ (?:(?:Artifact comment )?monitors?|teams?|(?:local|background) agents?|background dynamic workflows?|MCP tasks?|(?:background|scheduled) tasks?)`,
      String.raw`◇ \d+ cloud (?:sessions?|dynamic workflows?)`,
      '◇ ultraplan(?: needs your input)?|◆ ultraplan ready',
      'dreaming|auto-mode scan|saving memories',
    ].join('|') +
    ')$',
  'u',
)

/** The PR badge as the hint line reads it: `PR #12`, or GitLab's `MR !12`. */
const PR_BADGE = /^([PM]R) ([#!])(\d+)$/

/** The PR badge's mark in the palette's yellow, its number in its text colour. */
const BADGE_MARK: Role = 'warning'
const BADGE_NUMBER: Role = 'text'

/** One part of a hint the hook draws: dim text, the PR badge, or the background-tasks pill. */
export type HintPiece =
  | { kind: 'text'; text: string }
  | { kind: 'badge'; word: string; mark: string; number: string }
  | { kind: 'pill'; text: string }

/** The hint's ` · `-separated parts as pieces, with the separators in the text pieces around them. */
export function hintPieces(hint: string): HintPiece[] {
  const pieces: HintPiece[] = []
  const text = (more: string) => {
    const last = pieces[pieces.length - 1]

    if (last?.kind === 'text') {
      last.text += more
    } else if (more !== '') {
      pieces.push({ kind: 'text', text: more })
    }
  }

  hint.split(' · ').forEach((part, i) => {
    text(i === 0 ? '' : ' · ')
    const badge = PR_BADGE.exec(part)

    if (PILL.test(part)) {
      pieces.push({ kind: 'pill', text: part })
    } else if (badge !== null) {
      // The regex's three groups always match; the defaults only satisfy the index type.
      const [, word = '', mark = '', number = ''] = badge
      pieces.push({ kind: 'badge', word, mark, number })
    } else {
      text(part)
    }
  })

  return pieces
}

/**
 * The separator `inRow` puts between two pieces. It has no colour of its own: a draw gives it the text colour of the background
 * it draws on.
 */
const separatorSpan: Span = { text: SEPARATOR, colour: null, bold: false }

/** Spans at a column of the hook's tree. */
type Placed = { col: number; spans: Span[] }

/** Spans, the cells they take, and those of the `icon` before their blocks or their text (`toBlock`). */
type Counted = { spans: Span[]; cells: number; icon: number }
const countedOf = (spans: Span[]): Counted => ({ spans, cells: widthOf(spans), icon: toBlock(spans) })

/** A meter, among a row's pieces and their times. */
const isMeter = (piece: Moved | Time): piece is Moved => 'stacked' in piece

/**
 * Whether a piece lines up with the top row: the meters, the model and the effort. The cost, and a session time that has left
 * the top row, keep the row's right end (Doofess/better-tui#73).
 */
const mayLineUp = (piece: Moved) => piece.role !== undefined || isMeter(piece)

/** A `piece` as it is drawn, with its `time` or without, its cells counted. */
type Loose = Counted & { piece: Moved; time: Time | undefined }

/**
 * One at a column of the hook's tree, a stacked meter's blocks `under` some of the top row's: `isNamed`, its name drawn after
 * its icon; and `isLined`, its text under a text of the top row (`linedUp`).
 */
type Standing = Loose & { col: number; under?: TopBlocks; isNamed?: boolean; isLined?: boolean }

/** The column after a piece's last cell. */
const endOf = (piece: Standing) => piece.col + piece.cells

/** Blank cells at least after a piece, and after the row's own front. */
const ROW_GAP = 2

/**
 * Blank cells enough on either side of a piece that lines up with the top row, and between the cache meter's percentage there
 * and its time: the rows line up to the column, and one cell off reads as a mistake (the live checks of Doofess/better-tui#84
 * and Doofess/better-tui#85, 2026-12-29).
 */
const LINED_GAP = 1

/** The first column with `gap` blank cells after what ends before the column `end`; 0 where nothing stands before it. */
const clearOf = (end: number, gap = ROW_GAP) => (end === 0 ? 0 : end + gap)

/**
 * What the second row is laid out in, by the column of the hook's tree: its cells after its own `front` up to `end`, and the
 * top row's `blocks` above it, and its `texts` (Overflow), still by the screen column, of which the tree's first is `origin`.
 * `isOneWindow` is one plan window reported, its meter in the second row: the blocks above are the context meter's alone.
 */
type Room = { front: number; end: number; blocks: TopBlocks[]; texts: number[]; origin: number; isOneWindow: boolean }

/** Whether any of the `cells` from the column `col` on is under one of `blocks`, but for its `own`. */
const isUnderAny = (blocks: TopBlocks[], col: number, cells: number, own?: TopBlocks) =>
  blocks.some(above => above !== own && col < above.first + BLOCKS && col + cells > above.first)

/**
 * The cells the piece at `at` in `row` may take, up to the column `to`: `gap` blank ones after what stands before it, and
 * LINED_GAP before the next piece.
 */
const freeAt = (row: Standing[], at: number, gap: number, { front, end }: Room) => {
  const [before, after] = [row[at - 1], row[at + 1]]
  return { from: clearOf(before === undefined ? front : endOf(before), gap), to: after === undefined ? end : after.col - LINED_GAP }
}

/**
 * The pieces at a column of their own, left to right, or null where one has no place there: nothing but blocks stands under the
 * top row's blocks.
 */
function standingIn({ front, end, blocks }: Room, standing: Standing[]): Standing[] | null {
  const row = standing.toSorted((a, b) => a.col - b.col)
  let before = front

  for (const piece of row) {
    if (piece.col < clearOf(before) || isUnderAny(blocks, piece.col, piece.cells, piece.under)) {
      return null
    }

    before = endOf(piece)
  }

  return before > end ? null : row
}

/**
 * The one placement step: the second row, left to right, with the `loose` pieces beside those `standing` (`standingIn`), or
 * null where not all have a place. Nothing but blocks stands under the top row's blocks. In order from the right, each of the
 * loose stands as far right as it has a place, a separator's cells before the piece after it. The 5-hour meter stands left of
 * the 7-day one, wherever that stands, and the meter of a plan window reported alone left of the cache meter's blocks where it
 * has a place there (the owner, 2026-12-29, Doofess/better-tui#85).
 *
 * With `lined`, a loose piece may stand in line with the top row too, with LINED_GAP on either side: the places the row has once
 * its pieces are lined up, so that none is missing that fits there. `lined.beforeCost` is the cells before a cost at its own
 * column for a piece not in line.
 *
 * Written with plain loops: it runs up to some 25 times a draw, and a spread or a callback costs the plugin's runtime far more
 * than it does Node.
 */
function inRow(standing: readonly Standing[], loose: Loose[], room: Room, lined?: { beforeCost: number }): Standing[] | null {
  if (loose.length === 0) {
    return [...standing]
  }

  const { front, end, blocks, texts, origin, isOneWindow } = room
  const gap = lined === undefined ? ROW_GAP : LINED_GAP
  const last = standing.at(-1)?.col ?? 0
  let start = clearOf(front, gap)
  let least = -gap

  for (const { cells } of standing) {
    least += cells + gap
  }

  for (const { cells } of loose) {
    least += cells + gap
  }

  // Blocks above with none of these under them leave the row blank there: it starts after them, or has a gap as wide.
  for (const above of blocks) {
    const to = above.first + BLOCKS

    if (to > start && to <= last && !standing.some(({ under }) => under === above)) {
      if (above.first <= start) {
        start = to
      } else {
        least += BLOCKS - gap
      }
    }
  }

  // The fewest cells they all take: a row too short for them is mostly so by far, and no place is looked for in it.
  if (start + least > end) {
    return null
  }

  const row = [...standing]

  // The cells a loose piece may not reach into: under the blocks above, and the standing pieces with the cells around them.
  const taken: { from: number; to: number }[] = []

  for (const { first } of blocks) {
    taken.push({ from: first, to: first + BLOCKS })
  }

  for (const { piece, col, cells } of row) {
    taken.push({ from: col - (piece.col === undefined || lined === undefined ? SEPARATOR.length : lined.beforeCost), to: col + cells + ROW_GAP })
  }

  /** The column furthest right where `cells` have a place that ends at `limit` or before it, undefined where none is left. */
  const lastBefore = (limit: number, cells: number) => {
    let col = limit - cells

    for (let i = 0; i < taken.length; i++) {
      const { from, to } = taken[i] as (typeof taken)[number]

      if (col < to && col + cells > from) {
        col = from - cells
        i = -1 // left of this one, any other may be in the way
      }
    }

    return col < clearOf(front) ? undefined : col
  }
  /** The same for a piece in line, its `icon` before a text of the top row. */
  const lastLined = (limit: number, { cells, icon }: Loose) => {
    for (let i = texts.length - 1; i >= 0; i--) {
      const col = (texts[i] as number) - origin - icon

      if (
        col + cells <= limit &&
        col >= clearOf(front, LINED_GAP) &&
        !isUnderAny(blocks, col, cells) &&
        standing.every(piece => col >= endOf(piece) + LINED_GAP || col + cells + LINED_GAP <= piece.col)
      ) {
        return col
      }
    }

    return undefined
  }
  const plan = standing.find(({ piece }) => isPlanMeter(piece))
  const cache = isOneWindow ? standing.find(({ under }) => under !== undefined) : undefined

  /**
   * Stands the first `count` of the loose pieces, `after` the piece right of them, false where they have no place. The place
   * further right leaves the pieces before it more room; but one in line needs fewer cells around it, so a piece with a place
   * not in line further right may still have to stand in line.
   */
  const stand = (count: number, after: { col: number; isLined?: boolean } | undefined): boolean => {
    const one = loose[count - 1]

    if (one === undefined) {
      return true
    }

    const { piece, cells } = one
    const other = isPlanMeter(piece) ? plan : undefined
    /** Whether the one and those left of it have places with the one at `col`. */
    const standsAt = (col: number | undefined, isLined: boolean) => {
      if (col === undefined || (other !== undefined && other.piece.rank < piece.rank && col < other.col)) {
        return false
      }

      const placed = { ...one, col, isLined }
      row.push(placed)

      if (stand(count - 1, placed)) {
        return true
      }

      row.pop()
      return false
    }
    /** The same with the one at its place furthest right before the column `to` of a standing piece, if any, or at the next. */
    const standsBefore = (to: number) => {
      const edge = after === undefined ? end : after.col - (after.isLined ? LINED_GAP : SEPARATOR.length)
      const col = lastBefore(Math.min(edge, to - SEPARATOR.length), cells)

      if (lined === undefined || !mayLineUp(piece)) {
        return standsAt(col, false)
      }

      const inLine = lastLined(Math.min(after === undefined ? end : after.col - LINED_GAP, to - LINED_GAP), one)

      if (inLine !== undefined && (col === undefined || inLine >= col)) {
        return standsAt(inLine, true)
      }

      return standsAt(col, false) || standsAt(inLine, true)
    }

    return (cache !== undefined && isPlanMeter(piece) && standsBefore(cache.col)) || standsBefore(other !== undefined && other.piece.rank > piece.rank ? other.col : Number.POSITIVE_INFINITY)
  }

  return stand(loose.length, undefined) ? row.sort((a, b) => a.col - b.col) : null
}

/**
 * The piece at `at` in a laid-out `row` with its name (the cache meter's) in the blank cells before it, its icon moved to their
 * start; undefined where it has none to say, or its cells are not blank or stand under the top row's blocks: the name costs no
 * piece its place, its time or its blocks (the owner, 2026-12-28, Doofess/better-tui#80).
 */
function named(row: Standing[], at: number, room: Room): Standing | undefined {
  const placed = row[at]

  if (placed?.piece.name === undefined || placed.isNamed) {
    return undefined
  }

  const { piece, under } = placed
  const more = cellsOf(placed.piece.name.text)
  const wider = { ...placed, col: placed.col - more, cells: placed.cells + more }

  if (wider.col < freeAt(row, at, ROW_GAP, room).from || isUnderAny(room.blocks, wider.col, more)) {
    return undefined
  }

  // Without blocks its icon and its name line up, not its percentage, so it is lined up anew.
  return { ...wider, spans: withName(placed.spans, piece.name), isNamed: true, isLined: under !== undefined && placed.isLined }
}

/**
 * The piece at `at` in a laid-out `row` lined up with the top row (the owner, 2026-12-29, Doofess/better-tui#85), undefined
 * where it is, or has no place for it. The cache meter's percentage, behind blocks, moves right to stand under what the top
 * row says after its arrow. A piece without blocks has its text under the nearest text of the top row, its icon under the icon
 * or the arrow before that.
 */
function linedUp(row: Standing[], at: number, room: Room): Standing | undefined {
  const placed = row[at]

  if (placed === undefined || placed.isLined) {
    return undefined
  }

  const { blocks, texts, origin } = room
  const { piece, under, time } = placed

  if (under !== undefined) {
    const [said, percent] = [under.said, piece.stacked?.at(-1)]

    if (said === undefined || percent === undefined || isPlanMeter(piece)) {
      return undefined
    }

    const past = under.first + BLOCKS
    const text = `${' '.repeat(said - past)}${percent.text.trimStart()}`
    const cells = placed.cells + text.length - percent.text.length + (time === undefined ? 0 : LINED_GAP - time.gap)

    if (placed.col + cells > freeAt(row, at, LINED_GAP, room).to || isUnderAny(blocks, past, placed.col + cells - past)) {
      return undefined
    }

    const whole = withTime([...(piece.stacked ?? []).slice(0, -1), { ...percent, text }], time === undefined ? undefined : { ...time, gap: LINED_GAP })
    return { ...placed, spans: placed.isNamed ? withName(whole, piece.name) : whole, cells, isLined: true }
  }

  const { from, to } = freeAt(row, at, LINED_GAP, room)
  let nearest: number | undefined

  for (const text of texts) {
    const col = text - origin - placed.icon

    if (col >= from && col + placed.cells <= to && !isUnderAny(blocks, col, placed.cells)) {
      nearest = nearest === undefined || Math.abs(col - placed.col) < Math.abs(nearest - placed.col) ? col : nearest
    }
  }

  return nearest === undefined ? undefined : { ...placed, col: nearest, isLined: true }
}

/**
 * A laid-out `row` with its pieces lined up with the top row (`linedUp`), and the cache meter's name before that (`named`), as
 * lining up costs no piece anything: each takes only cells that are blank. The more important of two pieces goes first, and
 * each move may give another its place, so they are asked again until none moves. They keep their order.
 */
function settled(row: Standing[], room: Room): Standing[] {
  const now = [...row]
  const byRank = [...now.keys()]
    .filter(at => row[at] !== undefined && mayLineUp(row[at].piece))
    .sort((a, b) => (row[a]?.piece.rank ?? 0) - (row[b]?.piece.rank ?? 0))
  const withNames = byRank.filter(at => row[at]?.piece.name !== undefined)
  /** Moves the first of the pieces `at` that `step` has a place for, false where it has none. */
  const moveFirst = (pieces: number[], step: typeof named) => {
    for (const at of pieces) {
      const moved = step(now, at, room)

      if (moved !== undefined) {
        now[at] = moved
        return true
      }
    }

    return false
  }

  while (moveFirst(withNames, named) || moveFirst(byRank, linedUp)) {
    // Each move is one of the few a piece has: its name, then its one place in line.
  }

  return now
}

/** A laid-out `row` with a separator between two pieces just its cells apart. */
const withSeparators = (row: Standing[]): Placed[] =>
  row.map((piece, i) => ({ col: piece.col, spans: row[i + 1]?.col === endOf(piece) + SEPARATOR.length ? [...piece.spans, separatorSpan] : piece.spans }))

/**
 * The forms of a plan meter in the second row, in the order they are tried (Doofess/better-tui#82): whole, with its blocks
 * or its percentage, as every other meter always is; then its blocks without its icon; then its percentage without its time.
 */
const FORMS = ['whole', 'noIcon', 'noTime'] as const
type Forms = ReadonlyMap<Moved, (typeof FORMS)[number]>

/** A meter with its blocks in the form `form`: none without its time, nor for a meter that has no such form. */
const stackedIn = (meter: Moved, form: (typeof FORMS)[number]) => (form === 'noTime' ? undefined : form === 'noIcon' ? meter.noIcon : meter.stacked)

/** One way to try a row: the plan meters `formed`, each meter in its one of `places`, and the cells `beforeCost` (`inRow`). */
type Way = { formed: Forms; places: (TopBlocks | undefined)[]; beforeCost: number }

/** Every way to give the plan meters `plans` a form each: the first keeps the earliest of its forms the longest. */
const formings = ([first, ...rest]: Moved[]): Forms[] =>
  first === undefined ? [new Map()] : FORMS.flatMap(form => formings(rest).map(others => new Map([[first, form], ...others])))

/**
 * Every way to put `meters` each in one of its `placesOf`, no two under the same blocks: the first meter chooses first.
 */
function stackings([meter, ...rest]: Moved[], placesOf: (meter: Moved) => (TopBlocks | undefined)[]): (TopBlocks | undefined)[][] {
  if (meter === undefined) {
    return [[]]
  }

  const others = stackings(rest, placesOf)
  return placesOf(meter).flatMap(under => others.filter(places => under === undefined || !places.includes(under)).map(places => [under, ...places]))
}

/** Of the meters, only the plan meters have shorter forms (`FORMS`). */
const isPlanMeter = (piece: Moved | Time) => 'noIcon' in piece

/**
 * Whether `piece` waits for another that is not among the `drawn`. A time never stands without its meter, nor a meter
 * without the more important ones: the 7-day meter waits for the 5-hour one (the review of Doofess/better-tui#72), and the
 * cache meter for both (the owner, 2026-12-28, Doofess/better-tui#82). And nothing stands in for a missing model: the effort
 * and every meter wait for it (the owner, 2026-12-29, Doofess/better-tui#84). One on the top row, or a model not known yet,
 * is not among the `pieces`.
 */
const isHeldBack = (piece: Moved | Time, pieces: Moved[], drawn: ReadonlySet<Moved | Time>) => {
  const isOfModel = isMeter(piece) || ('role' in piece && piece.role === 'effort')
  return pieces.some(
    other =>
      !drawn.has(other) &&
      (other.time === piece || (isMeter(piece) && isMeter(other) && other.rank < piece.rank) || (isOfModel && other.role === 'model')),
  )
}

/**
 * The second row (null where no piece has a place), as offsets inside the hook's tree, which starts after the mode label at
 * screen column `HINT_X + record.label` and opens with `front` cells of its own (the shield, the pill, the PR badge) and
 * ROW_GAP blank cells, or with the pieces where it has none.
 *
 * The owner's rules (2026-12-27, Doofess/better-tui#73): a meter's blocks here stand right under a meter's of the top row,
 * first block under first block; a time stands right after its own meter; the cost stands under the session time; and
 * nothing else stands under blocks. A meter with no place under blocks has its percentage for its own and stands with the other
 * pieces, as far right as they have a place (`inRow`).
 *
 * A plan meter stands under blocks wherever one fits there (the owner, 2026-12-29, Doofess/better-tui#85): of the ways that
 * fit, those with one under blocks come first (`isPlanUnder`), whichever blocks, so that the 7-day one keeps its icon under the
 * 5-hour one's where it has no place for it under the context meter's. The cache meter then takes the leftmost blocks that
 * leave a plan meter some: the context meter's where the 7-day one has a place under the 5-hour one's. It does not come in
 * where it would cost the plan meters their last, but for a plan window reported alone, whose meter leaves the context meter's
 * to it and stands to its left.
 *
 * A piece has a place where the row has one for it with a separator's cells between the pieces or, failing that, with the
 * pieces in line and LINED_GAP around them (`firstOf`): none is missing that the lined-up row has the cells for, and none
 * gives way to a less important one there (the review of pull request 78). Nor does a plan meter lack its icon or its
 * time there, but for the other one's (`saysMore`). The model, or a plan meter, that needs them
 * stands ROW_GAP before the cost too: that it is drawn counts for more than the gap (the lead, 2026-12-29, of the plan meters).
 *
 * The cost under the session time goes in before any other piece, as the two are a pair (the owner, 2026-12-28): only
 * `front` keeps it off. Then by rank, the lowest first (`TIME_RANK` in bar.ts), each piece is drawn that has a place beside
 * those already in. A meter coming in may move those before it, or cost one its blocks, as a meter without them still says
 * how full it is. No other piece costs a meter its place or its blocks: the effort (Doofess/better-tui#79), then the
 * cache's time, take only the room the meters leave, though a meter without blocks may stand further left for the effort.
 * Some pieces wait for another (`isHeldBack`): with no place for the model there is neither an effort nor a meter.
 *
 * Once all are in, the cache meter says its name, and each piece lines up with the top row, in cells they all leave blank
 * (`settled`).
 *
 * A plan meter gives up its icon or its time where it has no place whole (`FORMS`), and the 5-hour one its own where only
 * that leaves the 7-day one a place, as two percentages say more than one with its time, or the blocks above it. The cache
 * meter never costs a plan meter either, and is not drawn while one is on neither row (the owner, 2026-12-28,
 * Doofess/better-tui#82). A model with a long name takes a shorter form before it, or a plan meter, has no place (`inNames`).
 */
export function placeRow(record: Overflow, front: number, columns: number): Placed[] | null {
  const row = inNames(record.pieces, pieces => rowOf({ ...record, pieces }, front, columns), row => row?.map(({ piece }) => piece) ?? [])
  return row === null ? null : withSeparators(row)
}

/**
 * What `lay` makes of a second row's `pieces`, with the model's name in the longest of its forms (`shorter`) that leaves
 * neither it nor a plan meter out, or the fewest of them: names shrink before information goes (the review of pull request
 * 78). `drawnIn` is the pieces a row has.
 */
function inNames<Row>(pieces: Moved[], lay: (pieces: Moved[]) => Row, drawnIn: (row: Row) => (Moved | Time)[]): Row {
  let row = lay(pieces)
  const shorter = pieces.find(({ role }) => role === 'model')?.shorter

  if (shorter === undefined) {
    return row
  }

  const isKept = (piece: Moved | Time) => isPlanMeter(piece) || ('role' in piece && piece.role === 'model')
  let most = drawnIn(row).filter(isKept).length

  for (const spans of shorter) {
    if (most === pieces.filter(isKept).length) {
      break
    }

    const next = lay(pieces.map(piece => (piece.role === 'model' ? { ...piece, spans } : piece)))
    const kept = drawnIn(next).filter(isKept).length

    if (kept > most) {
      ;[row, most] = [next, kept]
    }
  }

  return row
}

/** The second row as `placeRow` says, its pieces `settled`, for one form of the model's name. */
function rowOf(record: Overflow, front: number, columns: number): Standing[] | null {
  const origin = HINT_X + (record.label ?? 0)
  const room: Room = {
    front,
    end: rowEnd(columns) - origin,
    blocks: (record.blocks ?? []).map(({ first, said }) => ({ first: first - origin, said: said === undefined ? undefined : said - origin })),
    texts: record.texts ?? [],
    origin,
    isOneWindow: record.blocks?.length === 1 && record.pieces.filter(isPlanMeter).length === 1,
  }
  const { blocks } = room
  // The meters first: one without blocks then has the cells before a model or effort that is loose too.
  const pieces = [...record.pieces.filter(isMeter), ...record.pieces.filter(piece => !isMeter(piece))]

  // A `piece` drawn as `spans`, its own or its stacked ones, with its time after them or not. Counted once for all the rows
  // tried here, as a crowded row is tried in many forms, under many blocks.
  const [bare, timed] = [new Map<Span[], Loose>(), new Map<Span[], Loose>()]
  const counted = (piece: Moved, spans: Span[], time: Time | undefined): Loose => {
    const counts = time === undefined ? bare : timed
    const known = counts.get(spans)

    if (known !== undefined) {
      return known
    }

    const count = { piece, time, ...countedOf(withTime(spans, time)) }
    counts.set(spans, count)
    return count
  }

  const model = pieces.find(piece => piece.role === 'model')
  const placesKnown = new Map<Span[], (TopBlocks | undefined)[]>()

  /**
   * The pieces `shown`, the meters first, with the times among the `drawn`: those with a column of their own, each meter in its
   * one of the forms `formed` and under its one of `places`, and the loose ones.
   */
  const partsOf = (shown: Moved[], drawn: ReadonlySet<Moved | Time>, { formed, places }: Way) => {
    const standing: Standing[] = []
    const loose: Loose[] = []

    for (const [i, piece] of shown.entries()) {
      const form = formed.get(piece) ?? 'whole'
      const time = form === 'noTime' || (piece.time?.mayDrop === true && !drawn.has(piece.time)) ? undefined : piece.time
      const stacked = stackedIn(piece, form)
      const above = places[i]

      if (above !== undefined && stacked !== undefined) {
        const count = counted(piece, stacked, time)
        standing.push({ ...count, col: above.first - count.icon, under: above })
      } else if (piece.col !== undefined) {
        standing.push({ ...counted(piece, piece.spans, undefined), col: piece.col - origin })
      } else {
        loose.push(counted(piece, piece.spans, time))
      }
    }

    return { standing, loose }
  }

  /**
   * Where `meter` may stand in the form `form`: under each of the top row's blocks with the cells for it, the leftmost first,
   * and last under none (undefined). Without its icon it has a place under blocks alone, and without its time under none.
   */
  const placesOf = (meter: Moved, form: (typeof FORMS)[number]) => {
    const stacked = stackedIn(meter, form)

    if (stacked === undefined) {
      return [undefined]
    }

    const known = placesKnown.get(stacked)

    if (known !== undefined) {
      return known
    }

    const { cells, icon } = counted(meter, stacked, meter.time?.mayDrop === true ? undefined : meter.time)
    const places: (TopBlocks | undefined)[] = blocks.filter(({ first }) => first - icon >= clearOf(front) && first - icon + cells <= room.end)

    if (form === 'whole') {
      places.push(undefined)
    }

    placesKnown.set(stacked, places)
    return places
  }

  /** Whether a plan meter among `meters` stands under blocks. */
  const isPlanUnder = (meters: Moved[], places: (TopBlocks | undefined)[]) =>
    places.some((place, i) => place !== undefined && isPlanMeter(meters[i] as Moved))

  // The cells the meters have between `front` and the cost, or the row's end, less the model's, and the fewest that `meters` take
  // `formed` so, blank ones and all. A row too short for one more meter mostly is so by far: no row is tried for those.
  const cost = pieces.find(({ col }) => col !== undefined)
  const cellsForMeters =
    (cost?.col === undefined ? room.end + LINED_GAP : cost.col - origin) - clearOf(front, LINED_GAP) - (model === undefined ? 0 : counted(model, model.spans, undefined).cells + LINED_GAP)
  const cellsAtLeast = (meters: Moved[], formed: Forms) => {
    let cells = 0

    for (const meter of meters) {
      const form = formed.get(meter)
      const spans = (form === 'noIcon' ? stackedIn(meter, form) : undefined) ?? meter.spans
      cells += counted(meter, spans, form === 'noTime' || meter.time?.mayDrop === true ? undefined : meter.time).cells + LINED_GAP
    }

    return cells
  }

  /** The ways to have all of `meters` with the plan meters `formed` so, but for that as they stand `now`. */
  const waysOf = (meters: Moved[], formed: Forms, now: Way): Way[] =>
    stackings(meters, meter => placesOf(meter, formed.get(meter) ?? 'whole')).map(places => ({ ...now, formed, places }))

  /** The ways for a plan meter coming in, in each of `forms`, with one of the `meters` under blocks; the others go in `none`. */
  const waysForPlan = function* (meters: Moved[], forms: Forms[], now: Way, none: Way[]): Iterable<Way> {
    for (const formed of forms) {
      for (const way of waysOf(meters, formed, now)) {
        if (isPlanUnder(meters, way.places)) {
          yield way
        } else {
          none.push(way)
        }
      }
    }
  }

  /** Whether a meter says more one `way` than the `other`, with its icon, its time or blocks to stand under, and none says less. */
  const saysMore = (way: Way, other: Way) => {
    let isMore = false

    for (const [meter, form] of other.formed) {
      const own = way.formed.get(meter) ?? 'whole'

      if (own !== form) {
        if (own !== 'whole') {
          return false
        }

        isMore = true
      }
    }

    for (const [i, place] of other.places.entries()) {
      if ((place === undefined) !== (way.places[i] === undefined)) {
        if (place !== undefined) {
          return false
        }

        isMore = true
      }
    }

    return isMore
  }

  /** The ways for the cache meter, `piece`: the forms are settled before it comes in, so it takes only the room they leave. */
  const waysForCache = (piece: Moved, meters: Moved[], now: Way): Way[] => {
    const ways = waysOf(meters, now.formed, now)

    if (!isPlanUnder(meters.filter(other => other !== piece), now.places)) {
      return ways
    }

    // A plan meter keeps its blocks, but for the meter of a window reported alone, which leaves the context meter's to the cache
    // meter. With the cache meter under blocks, a plan meter may have its icon back.
    const isKept = ({ places }: Way) => isPlanUnder(meters, places)
    const at = meters.indexOf(piece)
    const isWhole = [...now.formed.values()].every(form => form === 'whole')
    const whole = isWhole ? ways : waysOf(meters, new Map(), now)
    return [...whole.filter(way => way.places[at] !== undefined && (room.isOneWindow || isKept(way))), ...ways.filter(isKept)]
  }

  /**
   * The first of `ways` that has a place for all of `shown`, and its row: with a separator's cells between the pieces, or where
   * none has, with the pieces in line (`inRow`). One before it in which a meter `saysMore` comes first with the pieces in line,
   * so that no meter gives up its icon or its time for the gaps alone.
   */
  const firstOf = (ways: Iterable<Way>, shown: Moved[], drawn: ReadonlySet<Moved | Time>, beforeCost: number) => {
    const tried: { way: Way; standing: Standing[]; loose: Loose[] }[] = []
    const firstInLine = (than?: Way) => {
      for (const { way, standing, loose } of tried) {
        const row = than === undefined || saysMore(way, than) ? inRow(standing, loose, room, { beforeCost }) : null

        if (row !== null) {
          return { way: { ...way, beforeCost }, row }
        }
      }

      return undefined
    }

    for (const way of ways) {
      const { standing: own, loose } = partsOf(shown, drawn, way)
      const standing = standingIn(room, own)

      if (standing === null) {
        continue
      }

      const row = inRow(standing, loose, room)

      if (row !== null) {
        return firstInLine(way) ?? { way, row }
      }

      tried.push({ way, standing, loose })
    }

    return firstInLine()
  }

  let drawn: ReadonlySet<Moved | Time> = new Set()
  let now: Way = { formed: new Map(), places: [], beforeCost: SEPARATOR.length }
  let row: Standing[] | null = null
  const hasColumn = (piece: Moved | Time) => Number('col' in piece)
  const byRank = pieces.flatMap(piece => (piece.time?.mayDrop === true ? [piece, piece.time] : [piece])).sort((a, b) => hasColumn(b) - hasColumn(a) || a.rank - b.rank)

  for (const piece of byRank) {
    if (isHeldBack(piece, pieces, drawn)) {
      continue
    }

    const more = new Set([...drawn, piece])
    const shown = pieces.filter(other => more.has(other))
    const meters = isMeter(piece) ? shown.filter(isMeter) : []
    let first: ReturnType<typeof firstOf>

    if (isPlanMeter(piece)) {
      const forms = formings(meters.filter(isPlanMeter)).filter(formed => cellsAtLeast(meters, formed) <= cellsForMeters)
      const none: Way[] = []
      first = firstOf(waysForPlan(meters, forms, now, none), shown, more, ROW_GAP) ?? firstOf(none, shown, more, ROW_GAP)
    } else {
      first = firstOf(isMeter(piece) ? waysForCache(piece, meters, now) : [now], shown, more, piece === model ? ROW_GAP : now.beforeCost)
    }

    if (first !== undefined) {
      ;[drawn, now, row] = [more, first.way, first.row]
    }
  }

  return row === null ? null : settled(row, room)
}

/**
 * The pieces that fit between the screen columns `start` and `end`, joined by the separator in the bar's order; '' where
 * none does. By rank, the lowest first, as on the row the mod draws (`placeRow`), each is kept that has room beside those
 * already kept, and a meter's time, here a piece of its own for a plan meter too, only right after its meter, the cache
 * meter only beside every plan meter, and the effort and every meter only beside a model that left the bar (`isHeldBack`).
 * The cache meter's name comes last, where the whole still fits with it. The engine squeezes the tail's spaces, so they are
 * squeezed before they are counted. A long name of the model is as short as `inNames` has it.
 */
export function fitPieces(pieces: Moved[], start: number, end: number): string {
  return inNames(pieces, pieces => tailOf(pieces, start, end), ({ kept }) => [...kept]).text
}

/** The tail as `fitPieces` says, for one form of the model's name, and what is `kept` in it. */
function tailOf(pieces: Moved[], start: number, end: number): { text: string; kept: ReadonlySet<Moved | Time> } {
  const text = (kept: ReadonlySet<Moved | Time>, isNamed = false) =>
    pieces
      .filter(piece => kept.has(piece))
      .map(({ spans, name, time }) => withTime(withName(spans, isNamed ? name : undefined), time !== undefined && kept.has(time) ? time : undefined))
      .map(spans => spans.map(span => span.text).join('').replace(/ {2,}/g, ' '))
      .join(SEPARATOR)
  let kept: ReadonlySet<Moved | Time> = new Set()

  for (const piece of pieces.flatMap(piece => [piece, ...(piece.time === undefined ? [] : [piece.time])]).sort((a, b) => a.rank - b.rank)) {
    const more = new Set([...kept, piece])

    if (!isHeldBack(piece, pieces, kept) && start + cellsOf(text(more)) <= end) {
      kept = more
    }
  }

  const named = text(kept, true)
  return { text: start + cellsOf(named) <= end ? named : text(kept), kept }
}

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

/**
 * What a gather does not ask the engine for each time: whether anything draws the session, the minute, the last gather
 * asked for (`queue`), which the next waits for, the live welcome logo's model line last heard (`logo`,
 * `heardWelcome`), whether the engine is swapping the conversation (`swapping`, inside `session.load`), and the bar,
 * the terminal background, the status line's width, whether the terminal shows links, the theme's kind and the scripts an
 * editor opens, as last found (`bar`, `background`, `footer`, `links`, `theme`, `editors`): the module's own copies, which
 * outlive the session state where a new conversation in the same process empties it (`carried`, `putBack`).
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
  theme?: Kind | null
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

/** The kind of the theme Claude Code draws, null where it is not known (`learnTheme`). */
const themeKindAtom = atom({ plugin: 'better-tui', key: 'themeKind' } as const, null as Kind | null)

/**
 * The endings of the scripts that open in an editor on this Windows PC (`scriptEditors`), null until it has said: read by
 * the rows and replies that name a script alone, so the answer draws those again, once, and no other.
 */
const editorsAtom = atom({ plugin: 'better-tui', key: 'editors' } as const, null as string[] | null)

/**
 * How files open here (`clickRuns`), for a draw that names a script (`hasScript`) or none. As a draw starts no process, the
 * first that names one on Windows has it asked once the draw is over, and until then no script opens in an editor; the
 * answer, none among them, stands for as long as the module does, so one process is started, not one a conversation.
 */
async function openingOf($: EngineInterface, sources: Sources, pending: Set<string>, hasScript: boolean): Promise<Opening> {
  sources.platform ??= (await $.session.info().catch(() => undefined))?.platform
  const { platform } = sources

  if (platform !== 'windows' || !hasScript) {
    return { isMac: platform === 'macos', editors: null }
  }

  const editors = (await read($, editorsAtom)) ?? sources.editors ?? null

  if (editors === null) {
    afterDraw($, pending, 'editors', async () => {
      sources.editors ??= await scriptEditors($)
      await written($, () => putLinksAndTheme($, sources))
    })
  }

  return { isMac: false, editors }
}

/** Whether no link may lead to `path`, as a tool gave it, there or not: a click would run it, or reach another PC or a device. */
async function isBarred($: EngineInterface, sources: Sources, pending: Set<string>, path: string): Promise<boolean> {
  const place = placeAt(path, await $.session.root(), path.startsWith('~') ? (await folders($)).home : '')

  return place === 'never' || (place !== undefined && clickRuns(place.path, await openingOf($, sources, pending, isScript(place.path))))
}

/**
 * Writes whether the terminal shows links, the kind of the theme and the scripts an editor opens, as last heard, each when
 * it is news.
 */
async function putLinksAndTheme($: EngineInterface, { links, theme, editors }: Sources): Promise<void> {
  if (editors !== undefined && (await read($, editorsAtom)) === null) {
    await update($, editorsAtom, () => editors)
  }

  if (links !== undefined && links !== (await read($, linksAtom))) {
    await update($, linksAtom, () => links)
  }

  if (theme !== undefined && theme !== (await read($, themeKindAtom))) {
    await update($, themeKindAtom, () => theme)
  }
}

/**
 * The host of the session's own GitLab remote, null for none, by which replies and tool rows shorten its addresses
 * (`shortAddress`). Apart from the bar, which is written each minute and would draw them all again.
 */
const gitlabHostAtom = atom({ plugin: 'better-tui', key: 'gitlabHost' } as const, null as string | null)

/** Bumped when a lookup after the draw says other than tool rows were drawn by, a file there or gone: those rows redraw. */
const filesChanged = atom({ plugin: 'better-tui', key: 'filesChanged' } as const, 0)

/** The tool rows whose detail is a file's path. */
const FILE_SITES: ReadonlySet<ToolSite> = new Set<ToolSite>(['edit', 'write', 'read'])

/** The file a tool row's detail names, whatever its name, as the tool gave the path whole; undefined for any other row. */
async function fileNamed($: EngineInterface, d: Described, root: string): Promise<FileAt | undefined> {
  if (!FILE_SITES.has(d.site)) {
    return undefined
  }

  return fileAt(d.detail, root, d.detail.startsWith('~') ? (await folders($)).home : '')
}

/**
 * The link of a tool row's detail (Doofess/better-tui#66): a fetch's page under its short address, or a file's path where
 * the file is there; `runs` where that file is one a click would run, which `opening` says and which is highlighted alone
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

  const known = files.known.get(file.path)
  const isFile = known?.isFile === true

  // Only a row that waits for an answer is drawn again with it: one changed file does not have every row ask anew.
  if (known?.round !== files.round) {
    await read($, filesChanged)
    lookUpAfter($, files, file.path, isFile)
  }

  if (!isFile) {
    return undefined
  }

  return clickRuns(file.path, await opening(file.path)) ? 'runs' : { text: d.detail, href: file.href }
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
    const changed = await Promise.all(drawn.map(async ([each, was]) => (await isFileAt($, files, each)) !== was))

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

/** Reads the kind of the theme Claude Code draws, which a link's blue goes by, and keeps it; undefined where it cannot say. */
async function learnTheme($: EngineInterface, sources: Sources, roots: ReadonlyMap<string, string>): Promise<Kind | undefined> {
  const { setting, file } = await readTheme($, roots)
  const kind = themeKind(setting, file)
  sources.theme = kind ?? null
  await written($, () => putLinksAndTheme($, sources))

  return kind
}

/**
 * The blue of a link in Claude Code's own replies (`LINK_BLUE`): by its theme's kind, or, where that is not known, the
 * kind of the terminal's background, which `auto` follows. None under NO_COLOR.
 */
async function linkBlue($: EngineInterface, colouring: Colouring): Promise<string | undefined> {
  colouring.none ??= await noColourIn($)

  return colouring.none ? undefined : LINK_BLUE[(await read($, themeKindAtom)) ?? kindOf(await read($, backgroundAtom))]
}

/**
 * Puts back what is the terminal's where a new conversation emptied the session state, from the module's own copies:
 * what the status line's draw saw, unless one has drawn since, whether links work, the theme's kind and the scripts an
 * editor opens, as the test link posts its width once, then the background, last, as its lack is what tells.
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

  await putLinksAndTheme($, sources)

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
    const theme = e.isInteractive && !colouring.none ? await learnTheme($, sources, defs.roots) : undefined
    await hintTheme($, found, theme)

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
  on('session.append', async ($, e, next) => {
    const text = e.message.content.map(block => (block.type === 'text' ? block.text : '')).join('')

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

      // `/theme` stores the same kind of row (this PC's transcripts, 2.1.340; the words, a custom theme's too, in the
      // 2.1.358 binary at 116101119): the links take the blue of the theme picked.
      if (/Theme set to |(?:Using|Saved) custom theme "/.test(text) && !colouring.none) {
        await learnTheme($, sources, defs.roots)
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

    // The effort is the step's own, known before it streams: the row shows it from the first step's start.
    if (record !== undefined && e.effort !== undefined && record.effort !== String(e.effort)) {
      record.effort = String(e.effort)
      await bump($, record)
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
      const d = describeTool(last.name, last.input as Record<string, unknown>, await $.session.cwd())
      record.action = `${d.verb[0]} ${d.detail}`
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

  // A call that went to the background (run_in_background, ctrl+b, a timeout) answers with the task's id.
  const backgrounded = (answer: { result?: unknown }) => {
    const id = answer.result === undefined ? undefined : (answer.result as { backgroundTaskId?: string }).backgroundTaskId

    if (id !== undefined && id !== '') {
      shells.add(id)
    }

    return id !== undefined && id !== ''
  }

  // The files the tool rows (`linkOf`) and the replies link, as last looked up.
  const files: Files = { known: new Map(), round: 0, asked: new Map(), wanted: new Map() }

  // Any tool call may have written, renamed or deleted a file, so once it finishes each is asked for again by the next
  // draw that wants it. Its own file is looked up here, before its finished row is drawn, as a draw reads no file. The
  // call's answer waits on no failure of this.
  on('tool.call', async ($, e, next) => {
    const answer = await next(e)
    outdate(files)

    try {
      if (await read($, linksAtom)) {
        const root = await $.session.root()
        const file = await fileNamed($, describeTool(e.tool, e, root), root)

        if (file !== undefined) {
          await isFileAt($, files, file.path)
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
    const ink = await inkOf($, colouring)
    const { Box, Text } = $.ui.resolve(e)

    // The engine's line keeps a blank line above it; the row it replaces is that whole line.
    return (
      <Box flexDirection="row" width="100%" marginTop={1}>
        <Box minWidth={2}>
          <Text color={ink.claudeMark}>✻</Text>
        </Box>
        <Text color={ink.dim}>{`${word} for`}</Text>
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
    // `@<agent> · ` (2.1.353, the same live check, #417's Q43); the name in the prompt's border is the engine's.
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
            <Text color={ink.dim}>{` v${version}`}</Text>
          </Text>
          <Text color={ink.dim} wrap="truncate-end">
            {[logoModel(model), plan].filter(part => part !== '').join(' · ')}
          </Text>
          <Text color={ink.dim} wrap="truncate-end">
            {[agent === null ? '' : `@${agent}`, cwd].filter(part => part !== '').join(' · ')}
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
  // command.run, the engine's own too (d.ts), so the names go stale once it has run.
  on('command.run', async (_, e, next) => {
    try {
      return await next(e)
    } finally {
      commandsFresh = false
    }
  })

  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    // The engine reports a finished background task as a notification row: its id ends the shell.
    const ended = e.props.origin.kind === 'task-notification' ? e.props.task?.id : undefined

    if (ended !== undefined) {
      shells.delete(ended)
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

    if (name !== undefined && commandNames.has(name)) {
      return (
        <Box borderStyle="round" borderColor={ink.permissionMark} paddingX={1}>
          <Text color={ink.permission} bold>
            {`${iconText(icons, 'command')}You ran ${text}`}
          </Text>
        </Box>
      )
    }

    // Read at every draw, so a row the screen showed before its `session.append` draws its time once bound.
    const { value } = await $.state.get({ plugin: 'better-tui', key: 'promptTimes' })
    const at = rowTime(Array.isArray(value) ? value : [], e.requestId, promptKey(text))
    const header = `${iconText(icons, 'prompt')}You prompted${at === null ? '' : ` · ${clock(at)}`}`

    return (
      <Box flexDirection="column" borderStyle="round" borderColor={ink.claudeMark} paddingX={1}>
        <Text color={ink.claude} bold>
          {header}
        </Text>
        <Text>{promptText(text)}</Text>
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
    const colour = ink[role]
    const icons = await drawnIcons($, glyphs, waiting)

    return (
      <Box flexDirection="column" borderStyle="round" borderColor={ink[markOf(role)]} paddingX={1}>
        <Text color={colour} bold>
          {`${iconText(icons, 'command')}/${command}${args === '' ? '' : ` ${args}`}`}
        </Text>
        {inner}
      </Box>
    )
  })

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    const { tool, input, isErrored, isInterrupted, isExpanded } = e.props
    // A call with its output is finished (d.ts: undefined while it runs): any plugin's session.append hook leaves
    // `isRunning` true on a finished call (2.1.353, agent-wiki
    // shared/notes/claude-code/2026-12-20-q419-group-lines-verbose-webfetch-2.1.353.md, #443).
    const stillRunning = e.props.isRunning === true && e.props.output === undefined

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

      if (path !== undefined && (await read($, linksAtom)) && (await isBarred($, sources, waiting, path))) {
        const { successMark, errorMark } = await inkOf($, colouring)
        return fileRow($.ui.resolve(e), tool, path, isErrored, { success: successMark, error: errorMark })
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

    const { Box, Text } = $.ui.resolve(e)
    const ink = await inkOf($, colouring)
    const icons = await drawnIcons($, glyphs, waiting)

    // Every row the mod draws here puts its icon and verb in the permission colour, an Agent row's too. Reads, searches
    // and (in fullscreen) shell commands fold into the engine's ToolGroup count line, which the ToolGroup hook below
    // redraws in Claude Code's words or leaves to the engine.
    if (tool === 'Agent') {
      const columns = e.viewport?.columns ?? 120
      const record = agents.get(e.props.tool_use_id)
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
        const type = asString(field(input, 'subagent_type')) || 'general-purpose'
        const verb = agentVerb(stillRunning)
        const colour = await drawnColour($, defs, waiting, type)
        const full = cellsOf(`${agentIcon}${verb}`) + widthOf(agentName(ink, colour, type))
        const room = columns - full - ACTION_GAP
        // With no cell left for the description, it drops whole with its gap, then the name shortens (#408, Q30), as on
        // a seen agent's row.
        const name = agentName(ink, colour, type, Math.max(0, full - columns))

        return (
          <Box flexDirection="row">
            <Text color={ink.permissionMark}>{agentIcon}</Text>
            <Text color={ink.permission} bold>
              {verb}
            </Text>
            {name.map(run => <Text color={run.color} backgroundColor={run.backgroundColor}>{run.text}</Text>)}
            {room >= 1 && <Text color={ink.text}>{`${' '.repeat(ACTION_GAP)}${cut(asString(field(input, 'description')), room)}`}</Text>}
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
      // Laid out to the row's columns, so it stays one line (`fitAgentRow`: the engine wraps a row wider than its
      // columns, and puts nothing before a ToolUse tree, 2.1.353).
      const fit = await fitAgentRow({
        columns,
        fixed: cellsOf(`${agentIcon}${mark}`),
        head: await drawnHead($, ink, defs, waiting, row, icons, 'transcript'),
        cutHead: nameCut => drawnHead($, ink, defs, waiting, row, icons, 'transcript', nameCut),
        type: row.type,
        activity: row.action,
        time: row.elapsed,
        tokens: row.tokens,
        toEdge: false,
      })

      return (
        <Box flexDirection="row">
          <Text color={ink.permissionMark}>{agentIcon}</Text>
          {fit.head.map(run => <Text color={run.color} backgroundColor={run.backgroundColor} bold={run.bold}>{run.text}</Text>)}
          {fit.activity !== '' && <Text color={ink.text}>{fit.activity}</Text>}
          {mark === ' ✗' && <Text color={ink.errorMark}>{mark}</Text>}
          {mark === ' (stopped)' && <Text color={ink.text}>{mark}</Text>}
          <Text color={ink.text}>{`${' '.repeat(fit.gap)}${fit.figures}`}</Text>
        </Box>
      )
    }

    // The folder the session started in, which a shell's `cd` does not move (d.ts 2.1.358, 3900): a finished row drawn
    // again keeps its path, and every path on screen starts from one folder.
    const root = await $.session.root()
    const d = describeTool(tool, input, root)
    const state: RowState = isInterrupted ? 'stopped' : isErrored ? 'failed' : stillRunning ? 'running' : 'done'
    const verb = state === 'running' ? d.verb[0] : d.verb[1]
    const mark = MARK[state]
    const lead = iconText(icons, d.site)
    const room = (e.viewport?.columns ?? 120) - cellsOf(`${lead}${verb} `) - mark.length
    // A finished call's file or page is a link (`linkOf`) where it fits whole; else the row says it as far as it fits. A
    // file that runs has the file icon and the verb's colour, which inline code has in a reply too, and never a link.
    const found = state === 'running' ? undefined : await linkOf($, files, d, root, path => openingOf($, sources, waiting, isScript(path)))
    const icon = found === 'runs' ? iconText(icons, 'file') : ''
    const highlight = icon !== '' && cellsOf(icon) < room ? `${icon}${cut(d.detail, room - cellsOf(icon))}` : undefined
    const link = found !== undefined && found !== 'runs' && cellsOf(found.text) <= room ? found : undefined

    // The icon and the verb in the permission colour (lavender on the dark reference), the detail in text.
    return (
      <Box flexDirection="row">
        <Text color={ink.permissionMark}>{lead}</Text>
        <Text color={ink.permission} bold>
          {verb}
        </Text>
        <Text color={ink.text}>{link === undefined && highlight === undefined ? ` ${cut(d.detail, room)}` : ' '}</Text>
        {link !== undefined && linkTree($.ui.resolve(e), link, await linkBlue($, colouring))}
        {highlight !== undefined && <Text color={ink.permission}>{highlight}</Text>}
        {state === 'failed' && <Text color={ink.errorMark}>{mark}</Text>}
        {state === 'stopped' && <Text color={ink.text}>{mark}</Text>}
      </Box>
    )
  })

  // A tool's result block under its row (d.ts 2.1.353 ToolResult, 15468), drawn by the mod in its own colours under any
  // theme: an Edit or Write diff (#416, `diffTree`), and (#419, hooks/results.tsx) a shell's, a whole file's read's and a
  // search's block in the full view and a fetch's line in the folded view. Every other result, and one whose shape the
  // mod does not know, stays the engine's, as do an error's text (the d.ts: an errored result "draws the error text and
  // not `output`", a text no prop holds), the other surfaces and NO_COLOR, under which a diff's fills are its reading.
  on('ui.render', { component: 'ToolResult' }, async ($, e, next) => {
    const { tool, output, isErrored, isExpanded } = e.props
    // The palette's dim grey, which NO_COLOR leaves undefined, as it does every colour.
    const { dim } = e.surface === 'terminal' && !isErrored ? await inkOf($, colouring) : NO_INK

    if (dim === undefined) {
      return next(e)
    }

    const columns = e.viewport?.columns ?? 120
    const hunks = patchOf(tool, output)

    if (hunks !== undefined) {
      const { diff } = inkFor(await read($, backgroundAtom))

      return diffTree($.ui.resolve(e), hunks, { ...diff, gutter: dim, connector: dim }, columns)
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

    return noticeTree($.ui.resolve(e), e.props.text, e.props.command, { dim })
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
    // Laid out as the transcript's row (`fitAgentRow`), but that the gap before the time and tokens reaches the body's
    // right edge. A finished agent the mod never saw has no time to keep: its tokens alone, which then never drop.
    const fit = await fitAgentRow({
      columns: props.columns === undefined ? Number.POSITIVE_INFINITY : props.columns - NEST_CELLS * depth,
      fixed: mark.length,
      head: await drawnHead($, ink, defs, waiting, row, icons, 'taskList'),
      cutHead: nameCut => drawnHead($, ink, defs, waiting, row, icons, 'taskList', nameCut),
      type: row.type,
      activity: row.action,
      time: record === undefined && !running ? undefined : row.elapsed,
      tokens: row.tokens,
      toEdge: true,
    })

    return (
      <Box flexDirection="row">
        {fit.head.map(run => <Text color={run.color} backgroundColor={run.backgroundColor} bold={run.bold}>{run.text}</Text>)}
        {fit.activity !== '' && <Text color={ink.text}>{fit.activity}</Text>}
        {mark !== '' && <Text color={ink.text}>{mark}</Text>}
        <Text color={ink.text}>{`${' '.repeat(fit.gap)}${fit.figures}`}</Text>
      </Box>
    )
  })

  // A reply's links and files (d.ts 2.1.358 AssistantMessage, 15315), each with its icon, in the Markdown Claude Code
  // draws the reply from (`linkedReply`), a file a click would run highlighted with no link, one Claude wrote to it taken
  // off (Doofess/better-tui#86); the stored message and `/copy` keep the original. Only where the terminal
  // shows links, as Claude Code writes the address after every label where it does not. A rewrite that fails leaves the
  // reply as written.
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    let { text } = e.props

    if (e.surface === 'terminal' && (await read($, linksAtom))) {
      try {
        const icons = await drawnIcons($, glyphs, waiting)
        const opening = await openingOf($, sources, waiting, namesScript(text))
        text = await linkedReply(text, {
          runs: path => clickRuns(path, opening),
          web: labelIcon(icons, 'web'),
          file: labelIcon(icons, 'file'),
          ownGitlab: await read($, gitlabHostAtom),
          // The folder the session started in, as for a tool row's path: a shell's `cd` does not move it.
          root: await $.session.root(),
          home: text.includes('~') ? (await folders($)).home : '',
          isFile: path => isFileAt($, files, path),
        })
      } catch {
        // As written.
      }
    }

    return next(text === e.props.text ? e : { ...e, props: { ...e.props, text } })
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
    await written($, () => putLinksAndTheme($, sources))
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

    const { hint } = e.props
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
    const engineLine = () => next(whole === hint ? e : { ...e, props: { ...e.props, hint: whole } })

    if (laidAt === null || footer?.aside === true) {
      return engineLine()
    }

    const columns = e.viewport?.columns ?? 80
    colouring.none ??= await noColourIn($)
    // The status line's own width, as its last draw found it; before that draw, the footer's as the engine keeps it.
    const record: Overflow = { ...laidAt(footer?.columns ?? columns - MARGIN, colouring.none, icons).overflow, label }

    const overflow: Overflow = record // for the closures below
    const withTail = () => {
      // The engine squeezes the tail's spaces, so no blocks could line up under others: the flat list packs left.
      // The tail is one dim grey, so the list has each meter's percentage for its blocks.
      // The engine draws a ` · ` of its own between the hint and the tail; with an empty hint the tail comes right after
      // the label's (2.1.358, on the screens recorded for the note `rowEnd` names).
      const start = HINT_X + label + (whole === '' ? 0 : cellsOf(whole) + ' · '.length)
      const tail = fitPieces(overflow.pieces, start, tailEnd(columns))
      return next(tail === '' ? e : { ...e, props: { ...e.props, tail } })
    }

    // A row with a piece of the bar that tells something keeps the pill and the PR badge, and no hint (`HINTS`), idle and
    // while a turn runs. Only a line with a part the plugin does not know, which may be live (a cloud session, the bridge),
    // keeps its hints (`kept` null), with the pieces in the engine's tail; where it opens with the mode's own hint, which
    // the engine draws as plain text, they are drawn here, after all of it.
    const kept = withoutHints(hint)

    if (kept === null && !hint.startsWith(DEFAULT_HINT) && !hint.startsWith(CYCLE_HINT)) {
      return withTail()
    }

    const rowAfter = (after: string) => {
      const front = after === '' ? shield.text : `${shield.text}${shield.after}${after}`
      return { after, front, cells: cellsOf(front), placed: placeRow(record, cellsOf(front), columns) }
    }
    const withoutHint = rowAfter(kept ?? hint)
    // A `$ 0.00` alone tells nothing yet, so the hints stay beside it, while the two fit (2026-12-28, Doofess/better-tui#73).
    const zero = overflow.pieces.find(piece => piece.isZero)?.spans
    const withHint = withoutHint.placed?.every(piece => piece.spans === zero) === true ? rowAfter(hint) : null
    const { after, front, cells, placed } = withHint === null || withHint.placed === null ? withoutHint : withHint

    if (placed === null) {
      // With no hint on it the engine's line may still have a piece in its tail, which may stand under blocks.
      return kept === hint ? withTail() : engineLine()
    }

    // The shield apart from the rest, as a PR badge is told by a part of its own.
    const mark = front.slice(0, front.length - after.length)
    const parts: HintPiece[] = [...(mark === '' ? [] : [{ kind: 'text' as const, text: mark }]), ...hintPieces(after)]

    const { Box, Text, Link, Button } = $.ui.resolve(e)
    const ink = await inkOf($, colouring)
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

    // The hint dim, but the PR badge: its mark in the palette's yellow and its number in its text colour, underlined and a
    // link to the PR where its repo is known (the engine's badge is a link, which a rewritten line loses; `badgeLinks`). And
    // the pill as the engine draws it at rest (#420): its words in the palette's pill, the engine's cyan (PILL_COLOUR)
    // corrected to the background, with no inverse and no fill.
    const run = (part: HintPiece) => {
      if (part.kind !== 'badge') {
        return <Text color={part.kind === 'pill' ? ink.pill : ink.dim}>{part.text}</Text>
      }

      const before = overflow.badgeLinks?.[part.mark]
      const href = before === undefined ? undefined : `${before}${part.number}`
      const number = [
        <Text color={ink[markOf(BADGE_MARK)]}>{part.mark}</Text>,
        <Text color={ink[BADGE_NUMBER]} underline={href !== undefined}>
          {part.number}
        </Text>,
      ]
      return [<Text color={ink.dim}>{`${part.word} `}</Text>, href === undefined ? number : <Link href={href}>{number}</Link>]
    }

    // While a turn runs the pill is text and no button: a press would only queue /tasks until the turn ends (the owner's
    // Q149, 2026-12-27, Doofess/better-tui#67). ↓ then Enter opens the list then too (the note `HINTS` names).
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
