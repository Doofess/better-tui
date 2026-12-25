/**
 * The status bar (#322): its pieces, their drop order, the meters and the auto-compact window, and where the pieces
 * a narrow window drops go on the hint line. Pure: the hooks module gathers the figures (BarData) on events and a
 * minute timer, and lays them out here once per footer width, the one layout the StatusLine and PromptHint draws
 * share. A layout converts no colour: the colours come in as a built palette.
 *
 * The line reads left to right: repo (owner/name) │ git branch │ model, a bolt, effort │ a context meter with tokens
 * used out of the auto-compact point │ the 5-hour and 7-day plan meters with the time until each resets │ cost, and at
 * the line's right end, after blank cells, how long the session has run. Each piece has an icon in front, or a word
 * label (`Repo → owner/name │ Branch → main`, #466), from the icon set the whole plugin shares (icons.ts).
 */

import type { BarData } from '../types'
import type { Level, Palette, Role, Tracks } from './colour'
import { type IconSet, iconAt, type Site } from './icons'

export type { BarData }

/** One run of one style: `colour` a `#rrggbb` from the palette, or null for none (NO_COLOR). */
export type Span = { text: string; colour: string | null; bold: boolean; underline?: boolean }

/** The colours a layout draws in: the palette and the meter tracks, or none of either under NO_COLOR. */
export type BarInk = { [R in keyof Palette]: string | undefined } & { tracks: { [L in Level]: string | undefined } }

export const barInk = (palette: Palette, levels: Tracks): BarInk => ({ ...palette, tracks: { ...levels } })

/** A plan window, by its meter's key. */
type Window = '5h' | '7d'

/**
 * What a piece of the line is: `layout` moves the effort, the model and the branch to the hint line by it and puts the
 * session time at the line's right end, and the hint line places a meter's reset time under its meter by the window
 * each names.
 */
type PieceRole = 'repo' | 'branch' | 'model' | 'effort' | 'cost' | 'time' | `meter:${'ctx' | Window}` | `reset:${Window}`

/**
 * One piece of the line: priority 0 never drops for room (though `layout` takes some of those off the bar where they
 * cannot fit), a higher number drops sooner, but for the session time, whose number ranks it on the hint line alone
 * (P_TIME); a group's pieces sit together.
 */
type Segment = { spans: Span[]; priority: number; group: number; role: PieceRole }

// Drop order, least important first (the owner's call: cost, then reset times, then the meters). The repo, the branch,
// the model with its effort and the context meter drop for no priority (0); where they cannot fit even so, the repo
// goes, then the effort, the model and the branch move to the hint line (`layout`), then the session time, and only the
// context meter always stays. The session time's number is its rank on the hint line alone, where it drops first: on
// the bar `layout` keeps its room for it.
const P_TIME = 6
const P_COST = 5
const P_7D_RESET = 4
const P_5H_RESET = 3
const P_7D = 2
const P_5H = 1
const [G_REPO, G_BRANCH, G_MODEL, G_CONTEXT, G_5H, G_7D, G_COST, G_TIME] = [0, 1, 2, 3, 4, 5, 6, 7]

/** Cells the engine keeps for itself around the status line: the hint line's room is the window less these. */
export const MARGIN = 4
/** Screen column of the status line's first cell, and of the hint line's (measured on 2.1.310). */
const STATUS_X = 2

const SEPARATOR = ' │ '
const BLOCK = '█'

/** The plan meters' names, after their icons. */
const WINDOWS = { '5h': '5H', '7d': '7D' } as const

/**
 * Each model family's colour, the one map the status bar and the agent rows both draw a model in: every colour is a
 * role of the colour module's palette, worked out from the terminal background. Fable's is its gold gradient's first
 * stop, its robot's, the letters after it running on to amber (`goldLetters`, #467, the owner's, reversing #407's red).
 */
const FAMILIES = { opus: 'claude', sonnet: 'ide', haiku: 'planMode', fable: 'fableGold1', mythos: 'text' } as const satisfies Record<string, Role>

/**
 * Each effort level's colour, the one map the status bar and the agent rows both draw a level and its bolt in: high
 * is the red of `bypass permissions on`. xhigh and max are drawn as still frames of the /effort picker's animations,
 * each line its own (the bar's in `segments`, the rows' in register.tsx's `effortLetters`); max's colour here is the
 * rows' bolt and the red its rainbow starts from.
 */
const EFFORTS: Record<string, Role> = { low: 'success', medium: 'warning', high: 'error', xhigh: 'autoAccept', max: 'error' }

/** A model family named in a model name or id (`claude-fable-5-1`, `Sonnet 5`), undefined when none is. */
export const familyOf = (name: string) => (Object.keys(FAMILIES) as (keyof typeof FAMILIES)[]).find(family => name.toLowerCase().includes(family))

/** The palette role of a model name or id, undefined when its family is unknown. */
export const modelRole = (name: string): Role | undefined => {
  const family = familyOf(name)
  return family === undefined ? undefined : FAMILIES[family]
}

/** The palette role of an effort level, undefined when the level is unknown. */
export const effortRole = (level: string): Role | undefined => EFFORTS[level]

// The bar's three effects, still frames of the /effort picker's animations (the owner's Q83, #322): xhigh's shimmer
// light on its middle letter, max's rainbow from the bolt's red on through the word, and Fable's gold gradient in five
// stops.
const RAINBOW: Role[] = ['rainbowRed', 'rainbowOrange', 'rainbowYellow', 'rainbowGreen']
const GOLD: Role[] = ['fableGold1', 'fableGold2', 'fableGold3', 'fableGold4', 'fableGold5']

/** The gold stop (0 to 4) of each of `letters` letters: gold to amber, first letter to last, linear. */
const goldStops = (letters: number): number[] =>
  Array.from({ length: letters }, (_, i) => Math.round((i / Math.max(letters - 1, 1)) * (GOLD.length - 1)))

/**
 * Fable's name as the bar and the agent rows both draw it (#467, the owner's): each letter bold in its gold stop, gold
 * to amber along the name, held still; the robot before it takes the first letter's colour.
 */
export const goldLetters = (name: string): { text: string; color: Role; bold: true }[] => {
  const letters = [...name]
  const stops = goldStops(letters.length)
  return letters.map((text, i) => ({ text, color: GOLD[stops[i] as number] as Role, bold: true }))
}

/**
 * A text's characters as a terminal places them, each with the marks and joiners that take no cell after it: a flag's
 * two letters, a keycap, an emoji with its skin tone and all a joiner ties to it, or any one code point.
 */
const CHARACTERS =
  /(?:\p{RI}{2}|[0-9#*]\uFE0F?\u20E3|\p{ExtPict}[\uFE0F\p{EMod}]?(?:\u200D\p{ExtPict}[\uFE0F\p{EMod}]?)*|.)[\p{Mn}\p{Me}\p{Cf}\u1160-\u11FF]*/gsu

/** A character that is only marks and joiners, with nothing before them to sit on. */
const NO_CELL = /^[\p{Mn}\p{Me}\p{Cf}\u1160-\u11FF]/u

/**
 * A character Claude Code counts as two cells: an emoji, a keycap, or East Asian wide text, ☰ (U+2630) and ☷ (U+2637)
 * among it, the only two of the plugin's icons (icons.ts). A hooks module has no width function to ask (claude-code.d.ts
 * 2.1.358, "The globals of a hooks module's environment"), so the ranges are those Bun 1.4.2's `stringWidth` counts as
 * two, Claude Code being a Bun binary; its own count was observed for U+2600 to U+27BF alone (2.1.357: agent-wiki
 * shared/notes/claude-code/2026-12-24-symbol-icon-cell-widths.md), where it adds the emoji a skin tone can follow.
 */
const TWO_CELLS =
  /[\p{EPres}\p{EBase}\u1100-\u115F\u2329\u232A\u2630-\u2637\u268A-\u268F\u2E80-\u303E\u3041-\uA4C6\uA960-\uA97C\uAC00-\uD7A3\uF900-\uFAFF\uFE10-\uFE19\uFE30-\uFE6B\uFF01-\uFF60\uFFE0-\uFFE6\u{16FE0}-\u{18DF2}\u{1AFF0}-\u{1B2FB}\u{1D300}-\u{1D376}\u{1F200}-\u{1F265}\u{20000}-\u{3FFFD}]|\p{ExtPict}\uFE0F|\u20E3/u

const charactersOf = (text: string): string[] => text.match(CHARACTERS) ?? []

/**
 * Cells a text takes as Claude Code counts them, which is where it puts what follows: two for each of TWO_CELLS, none
 * for a mark, one for any other, a Nerd Font icon past U+FFFF too. In doubt it counts the more: a cell too many leaves a
 * blank, one too few has the engine cut the line's end off.
 */
export const cellsOf = (text: string): number =>
  charactersOf(text).reduce((sum, character) => sum + (NO_CELL.test(character) ? 0 : TWO_CELLS.test(character) ? 2 : 1), 0)

/** Cells a run of texts takes, a piece of the bar's or an agent row's head, each counted by `cellsOf`. */
export const widthOf = (spans: readonly { text: string }[]): number => spans.reduce((sum, span) => sum + cellsOf(span.text), 0)

const halfUp = (x: number) => Math.floor(x + 0.5)

/** 950, 12k, 1.2M. */
export function fmtTokens(n: number): string {
  if (n < 1000) {
    return String(n)
  }

  if (halfUp(n / 1000) < 1000) {
    return `${halfUp(n / 1000)}k`
  }

  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
}

/** Time until a window resets, from ms: → 45m, → 2h10m, → 3d4h, → 5d; under a minute or past, →now. */
export function fmtReset(resetsAt: number, now: number): string {
  const minutes = Math.floor(Math.trunc((resetsAt - now) / 1000) / 60)

  if (minutes < 1) {
    return '→now'
  }

  if (minutes < 60) {
    return `→ ${minutes}m`
  }

  const hours = Math.floor(minutes / 60)

  if (hours < 24) {
    return `→ ${hours}h${minutes % 60}m`
  }

  const days = Math.floor(hours / 24)

  return `→ ${days}d${hours % 24 ? `${hours % 24}h` : ''}`
}

/** How long the session has run: 0m, 12m, 1h33m, 1d2h, 1d. */
export function fmtSession(ms: number): string {
  const minutes = Math.floor(Math.floor(ms) / 60_000)

  if (minutes < 60) {
    return `${minutes}m`
  }

  const hours = Math.floor(minutes / 60)

  if (hours < 24) {
    return `${hours}h${minutes % 60}m`
  }

  const days = Math.floor(hours / 24)

  return hours % 24 ? `${days}d${hours % 24}h` : `${days}d`
}

/** The meter level at pct: green below 50, yellow from 50, orange from 70, red from 90. */
const levelOf = (pct: number): Level => (pct >= 90 ? 'max' : pct >= 70 ? 'high' : pct >= 50 ? 'mid' : 'low')
const FILLS: Record<Level, Role> = { low: 'meterLow', mid: 'meterMid', high: 'claude', max: 'error' }

/** The repo in at most `room` cells: whole, then without its owner, then cut with an ellipsis (one letter at least). */
export function shortRepo(repo: string, room: number): string {
  if (cellsOf(repo) <= room) {
    return repo
  }

  return cutEnd(repo.split('/').at(-1) ?? repo, room)
}

/** `text` in at most `room` cells, cut with an ellipsis (one letter at least), no character of it cut in two. */
function cutEnd(text: string, room: number): string {
  if (cellsOf(text) <= room) {
    return text
  }

  const [first = '', ...rest] = charactersOf(text)
  let kept = first

  for (const character of rest) {
    if (cellsOf(kept + character) > room - 1) {
      break
    }

    kept += character
  }

  return `${kept}…`
}

function segments(data: BarData, ink: BarInk, set: IconSet, shrink: number): Segment[] {
  const out: Segment[] = []
  const span = (text: string, colour: string | undefined, bold = false): Span => ({ text, colour: colour ?? null, bold })
  let left = shrink
  // What stands in front of a piece: the set's icon and the cells after it, in the piece's `colour` or the set's own; or
  // a word label, its word in that colour, its arrow in the text colour. A word label gives up the cells `left` asks for
  // (#466, the owner's decision 3) before any name does: its word cut with an ellipsis down to one letter, then, where
  // that is not enough, the whole label gone.
  const mark = (site: Site, colour: string | undefined): Span[] => {
    const { text, after, isWord, ink: own } = iconAt(set, site)
    const painted = own === undefined ? colour : ink[own]

    if (!isWord) {
      return [span(`${text}${after}`, painted)]
    }

    if (left > Math.max(cellsOf(text) - 2, 0)) {
      left -= cellsOf(text) + cellsOf(after)
      return []
    }

    const word = left > 0 ? cutEnd(text, cellsOf(text) - left) : text
    left = Math.min(left, 0)
    return [span(word, painted), span(after, ink.text)]
  }
  // The repo's mark gives up its cells before the branch's, and both before either name.
  const repoColour = data.repo?.kind === 'gitlab' ? ink.gitlab : ink.permission
  const repoMark = data.repo === undefined ? [] : mark(data.repo.kind === 'other' ? 'git' : data.repo.kind, repoColour)
  const branchMark = data.branch === undefined ? [] : mark('branch', ink.meterMid)

  if (data.repo !== undefined) {
    const repo = left > 0 ? shortRepo(data.repo.path, cellsOf(data.repo.path) - left) : data.repo.path
    left -= cellsOf(data.repo.path) - cellsOf(repo)
    out.push({ spans: [...repoMark, span(repo, repoColour)], priority: 0, group: G_REPO, role: 'repo' })
  }

  if (data.branch !== undefined) {
    // What the repo at its shortest cannot give up comes off the branch's end, so the line fits its row: one too wide
    // would be cut by the engine at the row's edge, through the context meter (live check of #322 at 80 columns).
    const branch = left > 0 ? cutEnd(data.branch, cellsOf(data.branch) - left) : data.branch
    out.push({ spans: [...branchMark, span(branch, ink.text)], priority: 0, group: G_BRANCH, role: 'branch' })
  }

  if (data.model !== undefined) {
    const family = familyOf(data.model.id) ?? familyOf(data.model.label)
    const role = family === undefined ? undefined : FAMILIES[family]

    if (family === 'fable') {
      // Fable's name in the gold gradient (goldLetters); the icon takes the first letter's colour.
      const letters = goldLetters(data.model.label).map(letter => span(letter.text, ink[letter.color], true))
      out.push({ spans: [...mark('model', letters[0]?.colour ?? ink.text), ...letters], priority: 0, group: G_MODEL, role: 'model' })
    } else {
      const colour = role === undefined ? ink.text : ink[role]
      out.push({ spans: [...mark('model', colour), span(data.model.label, colour, true)], priority: 0, group: G_MODEL, role: 'model' })
    }

    if (data.effort !== undefined) {
      const level = data.effort.toLowerCase()
      const letters = [...data.effort]
      const role = effortRole(level)
      // xhigh and max held still: xhigh's shimmer light on its middle letter, max's rainbow going on from the bolt's red
      // (orange, yellow, green, and round again past three letters).
      const word =
        level === 'xhigh'
          ? letters.map((c, i) => span(c, i === Math.floor(letters.length / 2) ? ink.autoAcceptShimmer : ink.autoAccept))
          : level === 'max'
            ? letters.map((c, i) => span(c, ink[RAINBOW[1 + (i % 3)] as Role]))
            : [span(data.effort, role === undefined ? ink.text : ink[role])]
      // The bolt takes the level's colour (max's: the rainbow's red).
      const bolt = level === 'max' ? ink.rainbowRed : role === undefined ? ink.text : ink[role]
      out.push({ spans: [...mark('effort', bolt), ...word], priority: 0, group: G_MODEL, role: 'effort' })
    }
  }

  const meter = (key: 'ctx' | Window, pct: number, detail: string, name: string) => {
    const level = levelOf(pct)
    const fill = ink[FILLS[level]]
    const filled = Math.max(0, Math.min(8, halfUp((pct / 100) * 8)))

    return [
      ...mark(key, fill),
      ...(name !== '' ? [span(name, fill), span(' ', undefined)] : []),
      ...(filled > 0 ? [span(BLOCK.repeat(filled), fill)] : []),
      ...(filled < 8 ? [span(BLOCK.repeat(8 - filled), ink.tracks[level])] : []),
      span(` ${halfUp(pct)}%${detail === '' ? '' : `  ${detail}`}`, fill),
    ]
  }

  // The context meter runs to the point where Claude Code auto-compacts: the window less 33,000 tokens.
  const used = Math.max(0, Math.trunc(data.tokens))
  const limit = data.compact - HEADROOM
  const pct = used > 0 && limit > 0 ? (used / limit) * 100 : 0
  out.push({ spans: meter('ctx', pct, `${fmtTokens(used)}/${fmtTokens(Math.max(limit, 0))}`, ''), priority: 0, group: G_CONTEXT, role: 'meter:ctx' })

  for (const [key, mark5, group, meterPriority, resetPriority] of [
    ['five_hour', '5h', G_5H, P_5H, P_5H_RESET],
    ['seven_day', '7d', G_7D, P_7D, P_7D_RESET],
  ] as const) {
    const plan = data.plans[key]

    if (plan === undefined) {
      continue // no such window reported: the piece is left out
    }

    // Past its reset with no new report, the window is empty again and its reset time unknown.
    const past = plan.resetsAt !== undefined && plan.resetsAt <= data.now
    out.push({ spans: meter(mark5, past ? 0 : plan.percent, '', WINDOWS[mark5]), priority: meterPriority, group, role: `meter:${mark5}` })

    if (plan.resetsAt !== undefined && !past) {
      out.push({ spans: [span(fmtReset(plan.resetsAt, data.now), ink.text)], priority: resetPriority, group, role: `reset:${mark5}` })
    }
  }

  if (data.cost !== undefined) {
    // The dollar sign is the cost's icon: green, with a space after it; the amount is in the text colour.
    out.push({ spans: [span('$ ', ink.success), span(data.cost.toFixed(2), ink.text)], priority: P_COST, group: G_COST, role: 'cost' })
  }

  if (typeof data.startedAt === 'number' && Number.isFinite(data.startedAt) && data.now >= data.startedAt) {
    const time = fmtSession(data.now - data.startedAt)
    // The clock and the time are the repo's violet.
    out.push({ spans: [...mark('time', ink.permission), span(time, ink.permission)], priority: P_TIME, group: G_TIME, role: 'time' })
  }

  return out
}

/** The pieces joined: a group's by two spaces (the model and its effort by one), groups by the separator. */
function join(kept: Segment[], separator: Span): Span[] {
  const groups = new Map<number, Span[][]>()

  for (const s of kept) {
    groups.set(s.group, [...(groups.get(s.group) ?? []), s.spans])
  }

  return [...groups].flatMap(([group, pieces], i) => [
    ...(i === 0 ? [] : [separator]),
    ...pieces.flatMap((spans, j) => (j === 0 ? spans : [{ text: group === G_MODEL ? ' ' : '  ', colour: null, bold: false }, ...spans])),
  ])
}

/**
 * The pieces fitted to `room` cells: drops the highest priority number until the line fits, then puts back, most
 * important first, each dropped piece that still fits (a reset time only beside its meter). Returns what it kept.
 */
function fit(row: Segment[], room: number, separator: Span): Segment[] {
  let kept = [...row]
  const dropped: Segment[] = []

  while (widthOf(join(kept, separator)) > room) {
    const droppable = kept.filter(s => s.priority > 0)

    if (droppable.length === 0) {
      break
    }

    const victim = droppable.reduce((a, b) => (b.priority > a.priority ? b : a))
    kept = kept.filter(s => s !== victim)
    dropped.push(victim)
  }

  for (const candidate of [...dropped].sort((a, b) => a.priority - b.priority)) {
    const [kind, window] = candidate.role.split(':')

    if (kind === 'reset' && !kept.some(s => s.role === `meter:${window}`)) {
      continue
    }

    const trial = row.filter(s => kept.includes(s) || s === candidate)

    if (widthOf(join(trial, separator)) <= room) {
      kept = trial
    }
  }

  return kept
}

/** A moved piece of the bar on the hint line: `col` a screen column, `rank` its drop priority (higher drops first). */
export type Placed = { col: number; spans: Span[] }
export type Ranked = { rank: number; spans: Span[] }

/**
 * The pieces a narrow window dropped, and where the hint line draws each: `under` a kept meter (its reset time after its
 * window's name, `7D → 3d4h`, at the screen column of the meter's own name: Doofess/better-tui#42), `bars` (a dropped
 * meter with its reset, the first one's first block under the last kept meter's, each next a separator after the one
 * before), `right` (the rest). `pieces` is the flat list, for the engine's dim tail. `pull` is where a pull request's
 * number goes after, in a GitHub repo.
 */
export type Overflow = {
  pieces: Span[][]
  label?: number
  under?: (Placed & Ranked)[]
  bars?: (Placed & Ranked)[]
  right?: Ranked[]
  pull?: string
}

/** The bar laid out at a width: the line it draws, and what the hint line draws of the rest. */
export type Layout = { line: Span[]; overflow: Overflow }

const toBlock = (spans: Span[]) => cellsOf(spans.map(s => s.text).join('').split(BLOCK)[0] ?? '')

function overflowOf(row: Segment[], kept: Segment[], separator: Span, pull: string | undefined): Overflow {
  const dropped = row.filter(s => !kept.includes(s))
  const startOf = (meter: Segment) => {
    const upto = kept.slice(0, kept.indexOf(meter) + 1) // a meter is its group's first piece, so this line ends with it
    return STATUS_X + widthOf(join(upto, separator)) - widthOf(meter.spans)
  }
  const firstBlock = (meter: Segment) => startOf(meter) + toBlock(meter.spans)
  const meters = new Map(kept.filter(s => s.role.startsWith('meter:')).map(s => [s.role.split(':')[1], s]))
  const last = [...kept].reverse().find(s => s.role.startsWith('meter:'))
  const resets = new Map(dropped.filter(s => s.role.startsWith('reset:')).map(s => [s.role.split(':')[1], s]))
  const under: (Placed & Ranked)[] = []
  const bars: (Placed & Ranked)[] = []
  const right: Ranked[] = []
  const pieces: Span[][] = []

  for (const s of dropped) {
    const [kind, window = ''] = s.role.split(':')
    const meter = meters.get(window)

    if (kind === 'reset' && meter !== undefined) {
      // The name as the meter on the bar draws it, a space, then the reset time as the bar writes it.
      const at = meter.spans.findIndex(span => span.text === WINDOWS[window as Window])
      const spans = [...meter.spans.slice(at, at + 1), { text: ' ', colour: null, bold: false }, ...s.spans]
      under.push({ col: startOf(meter) + widthOf(meter.spans.slice(0, at)), rank: s.priority, spans })
      pieces.push(spans)
      continue
    }

    pieces.push(s.spans)

    if (kind === 'meter' && last !== undefined) {
      const reset = resets.get(window)
      const spans = reset === undefined ? s.spans : [...s.spans, { text: '  ', colour: null, bold: false }, ...reset.spans]
      // The first lines up under the last kept meter, unless that meter's own reset is there: then it starts a
      // separator after the reset times.
      const clear = Math.max(0, ...under.map(u => u.col + widthOf(u.spans) + 3))
      const before = bars.at(-1)
      const col = before !== undefined ? before.col + widthOf(before.spans) + 3 : Math.max(firstBlock(last) - toBlock(s.spans), clear)
      bars.push({ col, rank: s.priority, spans })
    } else if (kind === 'reset' && last !== undefined) {
      // drawn after its meter in bars
    } else {
      right.push({ rank: s.priority, spans: s.spans })
    }
  }

  return { pieces, under, bars, right, ...(pull === undefined ? {} : { pull }) }
}

/** The pieces `layout` moves to the hint line where the line is too wide even without the repo, one more each step. */
const MOVES: readonly (readonly PieceRole[])[] = [[], ['effort'], ['effort', 'model'], ['effort', 'model', 'branch']]

/** Blank cells at least between the bar's other pieces and the session time at its right end. */
const TIME_GAP = 2

/**
 * The bar at `room` cells: the fitted line and the overflow. The session time ends at the room's last cell, the cells
 * before it blank (the owner's Q105 to Q108, Doofess/better-tui#43): its own cells and TIME_GAP are taken off the room
 * first, and the other pieces fit in the rest. Where not even the context meter alone fits beside it, the session time
 * goes to the hint line and the context meter has the bar to itself: no piece that gave way before comes back.
 *
 * Where even the pieces that always stay are too wide, their word labels give up the difference first, the repo's then
 * the branch's, each word cut with an ellipsis, then the label gone (#466); then the repo: its owner first, then its
 * name is cut with an ellipsis; what is left after that comes off the branch's end. Where the line is too wide even
 * then, the repo goes and the branch takes back what room it leaves (the owner's Q89, #317: the repo does not change in
 * a session, and the branch tells worktrees and pull requests apart), so the model, its effort and the context stay
 * whole where they can. Past that, so the engine never cuts a figure at the row's edge (the owner's Q40), the effort,
 * then the model, then the branch move whole to the hint line, the branch taking back the room each leaves; the context
 * alone stays, cut by the engine only where even it is too wide. `set`: the icon set drawn (icons.ts), whose cells after
 * an icon count as its piece's.
 */
export function layout(data: BarData, ink: BarInk, set: IconSet, room: number): Layout {
  const separator: Span = { text: SEPARATOR, colour: ink.text ?? null, bold: false }
  // The pieces of `rowOf`'s row but the session time, fitted to `cells`, those whose role `moved` holds left out (to the
  // hint line), and with them every piece that drops sooner, so none comes back to the bar in their room.
  const fitted = (rowOf: (shrink: number) => Segment[], cells: number, moved: readonly PieceRole[] = []) => {
    const stays = (s: Segment) => s.role !== 'time' && !moved.includes(s.role) && (moved.length === 0 || s.priority === 0)
    const fitOf = (row: Segment[]) => fit(row.filter(stays), cells, separator)
    let row = rowOf(0)
    let kept = fitOf(row)
    const over = widthOf(join(kept, separator)) - cells

    if (over > 0) {
      row = rowOf(over)
      kept = fitOf(row)
    }

    return { row, kept, fits: widthOf(join(kept, separator)) <= cells }
  }
  const whole = (shrink: number) => segments(data, ink, set, shrink)
  const noRepo = (shrink: number) => segments({ ...data, repo: undefined }, ink, set, shrink)
  const timeOf = (row: Segment[]) => row.find(s => s.role === 'time')
  const timeCells = widthOf(timeOf(whole(0))?.spans ?? [])
  const beside = timeCells === 0 ? room : room - timeCells - TIME_GAP
  let laid = fitted(whole, beside)

  for (const moved of MOVES) {
    if (laid.fits) {
      break
    }

    laid = fitted(noRepo, beside, moved)
  }

  const time = laid.fits ? timeOf(laid.row) : undefined

  if (!laid.fits) {
    laid = fitted(noRepo, room, MOVES.at(-1))
  }

  const { row, kept } = laid
  const line = join(kept, separator)
  const pull = data.repo?.kind === 'github' ? `https://github.com/${data.repo.path}/pull/` : undefined

  if (time === undefined) {
    return { line, overflow: overflowOf(row, kept, separator, pull) }
  }

  const blank: Span = { text: ' '.repeat(room - widthOf(line) - timeCells), colour: null, bold: false }
  return { line: [...line, blank, ...time.spans], overflow: overflowOf(row, [...kept, time], separator, pull) }
}

// Claude Code compacts at (auto-compact window - 13,000), measured against the context plus the 20,000 tokens it
// keeps for the reply. Counted against the context alone, that is window - 33,000.
export const HEADROOM = 33_000
const MIN_WINDOW = 100_000
const SAFE_INTEGER = Number.MAX_SAFE_INTEGER

/**
 * A model id or modelSettings key as the engine reads it, in its order: lowercase, then a dot right after the major
 * turned into a hyphen (the engine's own rewrite, unanchored, run with any [1m] still in the string), then [1m] and
 * [2m] removed anywhere (agent-wiki notes/claude-code/2026-12-04-auto-compact-window-parsing-5.md, section 4). A
 * digit is any Unicode decimal digit, as the engine's own `\d` matches (its traces, -5.md section 4).
 */
const canonical = (name: string) => name.toLowerCase().replace(/(claude-(?:[a-z]+-)?\p{Nd}{1,2})\.(?=\p{Nd})/gu, '$1-').replace(/\[[12]m\]/g, '')

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The modelSettings value for the running model, or undefined, by the owner's #168 rule (as engine 2.1.336 matches
 * a key): the canonical key wins; else the first key in file order that contains the
 * canonical id with no digit or version segment right after it. A trailing -YYYYMMDD of the id is dropped first.
 */
export function modelEntry<T>(byModel: ReadonlyMap<string, T>, modelId: string): T | undefined {
  const model = canonical(modelId).replace(/-\p{Nd}{8}$/u, '')

  if (byModel.has(model)) {
    return byModel.get(model)
  }

  const contained = new RegExp(`${literal(model)}(?![0-9]|-[0-9]{1,2}(?![0-9]))`)

  for (const [key, entry] of byModel) {
    const c = canonical(key)

    if (c === model || (model !== '' && contained.test(c))) {
      return entry
    }
  }

  return undefined
}

/** A window from a settings file as Claude Code keeps it: a safe integer of 100,000 or more, or "auto" in an entry. */
function settingWindow(value: unknown, allowAuto = false): number | 'auto' | undefined {
  if (allowAuto && value === 'auto') {
    return 'auto'
  }

  return typeof value === 'number' && Number.isInteger(value) && value >= MIN_WINDOW && value <= SAFE_INTEGER ? value : undefined
}

/** Claude Code's reading of a size without a suffix (engine 2.1.336): an exponent form, digit groups, else the leading integer. */
function envNumber(text: string): number | undefined {
  if (text.length <= 32) {
    if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)[eE][+-]?\d+$/.test(text)) {
      const n = Number(text)
      return Number.isInteger(n) ? n : undefined
    }

    if (/^[+-]?\d{1,3}([_,\u00a0\u202f ])\d{3}(?:\1\d{3})*$/.test(text)) {
      return Number(text.replace(/[_,\u00a0\u202f ]/g, ''))
    }
  }

  const lead = /^[ \t\n\r\f\v]*([+-]?\d+)/.exec(text)
  return lead === null ? undefined : Number(lead[1])
}

/**
 * CLAUDE_CODE_AUTO_COMPACT_WINDOW in tokens, as Claude Code reads it: a trailing k or m multiplies the leading number
 * (rounded), a bare number is tokens, the result raised to 100,000; undefined when unusable (abc, 0.5, auto, empty).
 */
function envWindow(value: string | undefined): number | undefined {
  if (value === undefined) {
    return undefined
  }

  const text = value.trim()
  const suffix = text.slice(-1).toLowerCase()
  let number: number | undefined

  if (suffix === 'k' || suffix === 'm') {
    const lead = /^[ \t\n\r\f\v]*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)/.exec(text.slice(0, -1))
    number = lead === null ? undefined : Number(lead[1]) * (suffix === 'k' ? 1_000 : 1_000_000)
  } else {
    number = envNumber(text)
  }

  // "At least 1" is judged before rounding: 0.0007k is 0.7, unusable.
  if (number === undefined || !Number.isFinite(number) || number < 1) {
    return undefined
  }

  const tokens = Math.floor(number + 0.5)
  return tokens > SAFE_INTEGER ? undefined : Math.max(tokens, MIN_WINDOW)
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}

/**
 * The auto-compact window in tokens: the env value, else the settings files' (lowest precedence first; each file picks
 * its own entry for the model, then a later file overrides, and a top-level value discards earlier per-model ones),
 * capped at the model's window; "auto" or nothing is the model's window.
 */
export function compactWindow(modelId: string, windowSize: number, env: string | undefined, files: readonly unknown[]): number {
  let fallback: number | undefined
  let entry: number | 'auto' | undefined

  for (const file of files) {
    const f = record(file)
    const top = settingWindow(f.autoCompactWindow)

    if (top !== undefined) {
      fallback = top as number
      entry = undefined
    }

    const inFile = new Map<string, number | 'auto'>()

    for (const [key, value] of Object.entries(record(f.modelSettings))) {
      const w = settingWindow(record(value).autoCompactWindow, true)

      if (w !== undefined && typeof value === 'object' && value !== null) {
        inFile.set(key, w)
      }
    }

    const found = modelEntry(inFile, modelId)

    if (found !== undefined) {
      entry = found
    }
  }

  const value = envWindow(env) ?? entry ?? fallback
  return value === undefined || value === 'auto' ? windowSize : Math.min(value, windowSize)
}

/**
 * The settings files in precedence order, lowest first: the user's (`~/.claude/settings.json`), the project's, its
 * local one, and the managed one where the OS keeps it (Windows', macOS's or Linux's, told by the home folder's form).
 */
export function settingsFiles(home: string, project: string): string[] {
  const windows = /^[A-Za-z]:/.test(home)
  const managed = windows
    ? 'C:/ProgramData/ClaudeCode/managed-settings.json'
    : home.startsWith('/Users/')
      ? '/Library/Application Support/ClaudeCode/managed-settings.json'
      : '/etc/claude-code/managed-settings.json'
  const slash = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '')

  return [`${slash(home)}/.claude/settings.json`, `${slash(project)}/.claude/settings.json`, `${slash(project)}/.claude/settings.local.json`, managed]
}

/** (host kind, "owner/name") of a remote URL, https or scp style; undefined when it names no path. */
export function remoteRepo(url: string): BarData['repo'] {
  const match = /^[\w+.-]+:\/\/(?:[^@/]*@)?([^/:]+)(?::\d+)?\/(.+)$/.exec(url) ?? /^(?:[^@/:]+@)?([^/:]+):(?!\/\/)(.+)$/.exec(url)

  if (match === null) {
    return undefined
  }

  const host = (match[1] ?? '').toLowerCase()
  const path = (match[2] ?? '').replace(/^\/+|\/+$/g, '').replace(/\.git$/, '')

  if (path === '') {
    return undefined
  }

  return { kind: host === 'github.com' ? 'github' : host === 'gitlab.com' || host.includes('gitlab') ? 'gitlab' : 'other', path }
}
