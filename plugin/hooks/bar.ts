/**
 * The status bar (#322): its pieces, their drop order, the meters, and where the pieces
 * a narrow window drops go on the hint line. Pure: the hooks module gathers the figures (BarData) on events and a
 * minute timer, and lays them out here once per footer width, the one layout the StatusLine and PromptHint draws
 * share. A layout converts no colour: the colours come in as a built palette.
 *
 * The line reads left to right: repo (owner/name) │ git branch │ model, a bolt, effort │ a context meter with an arrow
 * to the tokens used out of its limit (BarData) │ the cache meter, the share left of the prompt cache's life, and the time
 * until it expires (Doofess/better-tui#30) │ the 5-hour and 7-day plan meters with the time until each resets │ cost, and
 * at the line's right end, after blank cells, how long the session has run. Each piece has an icon in front, or a word
 * label (`Repo → owner/name │ Branch → main`, Doofess/claude-setup#466), from the icon set the whole plugin shares
 * (icons.ts).
 */

import type { BarData, PromptCache } from '../types'
import type { Level, Palette, Role, Tracks } from './colour'
import { type IconSet, iconAt, iconText, type Site } from './icons'

export type { BarData }

/** One run of one style: `colour` a `#rrggbb` from the palette, or null for none (NO_COLOR). */
export type Span = { text: string; colour: string | null; bold: boolean; underline?: boolean }

const span = (text: string, colour: string | undefined, bold = false): Span => ({ text, colour: colour ?? null, bold })
const blank = (cells: number): Span => span(' '.repeat(cells), undefined)

/** The colours a layout draws in: the palette and the meter tracks, or none of either under NO_COLOR. */
export type BarInk = { [R in keyof Palette]: string | undefined } & { tracks: { [L in Level]: string | undefined } }

export const barInk = (palette: Palette, levels: Tracks): BarInk => ({ ...palette, tracks: { ...levels } })

/** A plan window, by its meter's key. */
type Window = '5h' | '7d'

/** A meter with a time after it, by its key: a plan window until it resets, the prompt cache until it expires. */
type Timed = 'cache' | Window

/**
 * What a piece of the line is: `layout` moves the effort, the model and the branch to the hint line by it, and the hint
 * line places a meter's time (`reset:`, the cache's until it expires too) under its meter by the key each names.
 */
type PieceRole = 'repo' | 'branch' | 'model' | 'effort' | 'cost' | `meter:${'ctx' | Timed}` | `reset:${Timed}`

/**
 * One piece of the line but the session time (`sessionTime`): priority 0 never drops for room (though `layout` takes
 * some of those off the bar where they cannot fit), a higher number drops sooner; a group's pieces sit together, `gap`
 * blank cells before one that comes after another. `tail` is what the engine's dim tail draws in place of `spans`: a plan
 * meter's or the cache meter's percentage without the blocks, as the tail is one grey, where full and empty blocks look
 * the same.
 */
type Segment = { spans: Span[]; tail?: Span[]; gap?: number; priority: number; group: number; role: PieceRole }

// Drop order, least important first (the owner's call: cost, then the times, the cache's first, then the meters, the
// cache's first: Doofess/better-tui#30). The repo, the branch, the model with its effort and the context meter drop for no
// priority (0); where they cannot fit even so, the repo goes, then the effort, the model and the branch move to the hint
// line (`layout`), then the session time, and only the context meter always stays. The session time's number is its rank
// on the hint line, where it drops first: on the bar `layout` keeps its room for it.
//
// P_CACHE holds on the bar alone; MOVED_CACHE_RANK is the cache meter's rank once it has moved, on the row the mod draws
// and in the engine's grey tail. The meter that is new gives way before what 1.2.8 drew, so there it comes after every plan
// meter and reset time, one under a plan meter still on the bar too, and only the cost and the session time give way to it
// (the lead, 2026-12-26, Doofess/better-tui#30).
const TIME_RANK = 9
const P_COST = 8
const P_CACHE_TIME = 7
const MOVED_CACHE_RANK = 6
const P_7D_RESET = 5
const P_5H_RESET = 4
const P_CACHE = 3
const P_7D = 2
const P_5H = 1
const [G_REPO, G_BRANCH, G_MODEL, G_CONTEXT, G_CACHE, G_5H, G_7D, G_COST] = [0, 1, 2, 3, 4, 5, 6, 7]

/** Cells the engine keeps for itself around the status line: the hint line's room is the window less these. */
export const MARGIN = 4
/** Screen column of the status line's first cell, and of the hint line's (measured on 2.1.310). */
const STATUS_X = 2

export const SEPARATOR = ' │ '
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

/** A text of printable ASCII and the bar's own separator, blocks, arrow and ellipsis: a cell for each, none of them a mark. */
const PLAIN = /^[ -~│█→…]*$/

/**
 * Cells a text takes as Claude Code counts them, which is where it puts what follows: two for each of TWO_CELLS, none
 * for a mark, one for any other, a Nerd Font icon past U+FFFF too. In doubt it counts the more: a cell too many leaves a
 * blank, one too few has the engine cut the line's end off. A PLAIN text, as most of the bar's are, is its length: a
 * layout counts its pieces hundreds of times over.
 */
export const cellsOf = (text: string): number =>
  PLAIN.test(text)
    ? text.length
    : charactersOf(text).reduce((sum, character) => sum + (NO_CELL.test(character) ? 0 : TWO_CELLS.test(character) ? 2 : 1), 0)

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

/**
 * Time until a plan window resets or the prompt cache expires, from ms: → 45m, → 2h10m, → 3d4h, → 5d; under a minute or
 * past, →now.
 */
export function fmtReset(endsAt: number, now: number): string {
  const minutes = Math.floor(Math.trunc((endsAt - now) / 1000) / 60)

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
const FILLS: Record<Level, Role> = { low: 'meterLow', mid: 'meterMid', high: 'claude', max: 'error', spent: 'dim' }

/** The cache meter's level with `left` percent of the cache's life left: green from 50, yellow under it, orange under 30, red under 10, grey at none. */
const drainedLevel = (left: number): Level => (left >= 50 ? 'low' : left >= 30 ? 'mid' : left >= 10 ? 'high' : left > 0 ? 'max' : 'spent')

/** The share of the prompt cache's life left at `now`, in whole percent: 0 once it has expired, 1 at least before. */
function lifeLeft({ expiresAt, ttl, isWarm }: PromptCache, now: number): number {
  return isWarm && expiresAt > now ? Math.min(100, Math.max(1, halfUp(((expiresAt - now) / ttl) * 100))) : 0
}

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
      out.push({ spans: [...mark('effort', bolt), ...word], gap: 1, priority: 0, group: G_MODEL, role: 'effort' })
    }
  }

  /** A meter's eight blocks at `level`, `filled` of them in its fill and the rest in its track. */
  const blocksOf = (filled: number, level: Level): Span[] => [
    ...(filled > 0 ? [span(BLOCK.repeat(filled), ink[FILLS[level]])] : []),
    ...(filled < 8 ? [span(BLOCK.repeat(8 - filled), ink.tracks[level])] : []),
  ]

  // One span for the icon, one for a plan window's name and one for the space after it, then the blocks: `overflowOf`
  // takes the name from the second. The context's `figures` come after an arrow (the owner, Doofess/better-tui#61).
  // The blocks alone say how full the meter is; where the full and the empty ones look the same (NO_COLOR) its
  // percentage follows them, two blank cells between it and what comes after, as every meter had it before that.
  const meter = (key: 'ctx' | Window, pct: number, figures: string, name: string) => {
    const level = levelOf(pct)
    const fill = ink[FILLS[level]]
    const track = ink.tracks[level]
    // Rounded, but full only at 100% and empty only at 0%, as no percentage beside them tells 94% from 100% or 6% from 0%.
    const filled = pct <= 0 ? 0 : pct >= 100 ? 8 : Math.max(1, Math.min(7, halfUp((pct / 100) * 8)))
    const front = [...mark(key, fill), ...(name !== '' ? [span(name, fill), span(' ', undefined)] : [])]
    const percent = `${halfUp(pct)}%`
    // What follows the blocks, what joins the figures to it, and the blank cells before a reset time.
    const { said, joint, gap } = fill === track ? { said: ` ${percent}`, joint: '  ', gap: 2 } : { said: '', joint: ' → ', gap: 1 }
    const after = figures === '' ? said : `${said}${joint}${figures}`

    return {
      spans: [...front, ...blocksOf(filled, level), ...(after === '' ? [] : [span(after, fill)])],
      tail: [...front, span(percent, fill)],
      gap,
    }
  }

  // The count is the last response's input side, as `/context` counts it, so the two agree. Claude Code compacts on that
  // plus the response's output and what was added since (2.1.358, observed: agent-wiki shared/notes/claude-code/
  // 2026-12-25-session-usage-breakdown-auto-compact-point-2.1.358.md, "Trigger"), so it can come a little before
  // the meter is full.
  const used = Math.max(0, Math.trunc(data.tokens))
  const pct = used > 0 && data.limit > 0 ? (used / data.limit) * 100 : 0
  const context = meter('ctx', pct, `${fmtTokens(used)}/${fmtTokens(Math.max(data.limit, 0))}`, '')
  out.push({ spans: context.spans, priority: 0, group: G_CONTEXT, role: 'meter:ctx' })

  if (data.cache !== undefined) {
    // It drains, and says its percentage, the one meter that does where there is colour (the owner's Q143,
    // Doofess/better-tui#30). The blocks and the colour come from that same whole percent, so the three agree; the blocks
    // are plainly rounded, but one at least until it expires, since empty means expired.
    const share = lifeLeft(data.cache, data.now)
    const level = drainedLevel(share)
    const fill = ink[FILLS[level]]
    const filled = share > 0 ? Math.max(1, halfUp((share / 100) * 8)) : 0
    const front = mark('cache', fill)
    const percent = `${share}%`
    out.push({
      spans: [...front, ...blocksOf(filled, level), span(` ${percent}`, fill)],
      tail: [...front, span(percent, fill)],
      priority: P_CACHE,
      group: G_CACHE,
      role: 'meter:cache',
    })

    if (share > 0) {
      out.push({ spans: [span(fmtReset(data.cache.expiresAt, data.now), ink.text)], gap: 2, priority: P_CACHE_TIME, group: G_CACHE, role: 'reset:cache' })
    }
  }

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
    const { spans, tail, gap } = meter(mark5, past ? 0 : plan.percent, '', WINDOWS[mark5])
    out.push({ spans, tail, priority: meterPriority, group, role: `meter:${mark5}` })

    if (plan.resetsAt !== undefined && !past) {
      out.push({ spans: [span(fmtReset(plan.resetsAt, data.now), ink.text)], gap, priority: resetPriority, group, role: `reset:${mark5}` })
    }
  }

  if (data.cost !== undefined) {
    // The dollar sign is the cost's icon: green, with a space after it; the amount is in the text colour.
    out.push({ spans: [span('$ ', ink.success), span(data.cost.toFixed(2), ink.text)], priority: P_COST, group: G_COST, role: 'cost' })
  }

  return out
}

/** The session time, its clock in front, both in the repo's violet; empty where the session's start is not a time. */
function sessionTime({ startedAt, now }: BarData, ink: BarInk, set: IconSet): Span[] {
  if (typeof startedAt !== 'number' || !Number.isFinite(startedAt) || now < startedAt) {
    return []
  }

  return [span(iconText(set, 'time'), ink.permission), span(fmtSession(now - startedAt), ink.permission)]
}

/** A piece as it follows another of its group: its `gap` of blank cells, then its spans. */
const following = ({ gap = 0, spans }: Segment): Span[] => [blank(gap), ...spans]

/** The pieces joined: a group's by the gap each has, groups by the separator. */
function join(kept: Segment[], separator: Span): Span[] {
  const groups = new Map<number, Segment[]>()

  for (const s of kept) {
    groups.set(s.group, [...(groups.get(s.group) ?? []), s])
  }

  return [...groups.values()].flatMap((pieces, i) => [
    ...(i === 0 ? [] : [separator]),
    ...pieces.flatMap((s, j) => (j === 0 ? s.spans : following(s))),
  ])
}

/**
 * The pieces fitted to `room` cells: drops the highest priority number until the line fits, then puts back, most
 * important first, each dropped piece that still fits (a reset time only beside its meter). The cache meter, which can be
 * narrower than a plan meter, never comes back while one is off the bar: it drops before them (the lead, 2026-12-26,
 * Doofess/better-tui#30). Returns what it kept.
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
    const [kind, key] = candidate.role.split(':')

    if (kind === 'reset' && !kept.some(s => s.role === `meter:${key}`)) {
      continue
    }

    if (candidate.role === 'meter:cache' && dropped.some(s => (s.role === 'meter:5h' || s.role === 'meter:7d') && !kept.includes(s))) {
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
 * A moved meter, a plan window's with its reset time: `col` puts its first block under the last kept meter's, the cache
 * meter's under the context meter's. The cache meter's `time` stands after it where there is room for that too, by a rank
 * of its own: it drops before the plan windows' reset times do, so it may not take the room of one
 * (Doofess/better-tui#30).
 */
export type Moved = Placed & Ranked & { isCache?: true; time?: Ranked }

/**
 * The cache meter's icon and the cells after it, for its moved time out of its place under the meter: it has no window's
 * name to say whose it is. `from` up to `to` are the columns of the meter, still on the bar.
 */
export type Icon = { spans: Span[]; from: number; to: number }

/** A piece as it stands out of its place, the cache's time after its icon. */
export const withIcon = ({ spans, icon }: { spans: Span[]; icon?: Icon }): Span[] => [...(icon?.spans ?? []), ...spans]

/**
 * Whether a time that starts at column `col`, after its `icon`, is under its own meter all the same. The meter above names
 * it then, and the icon, which would stand under the meter's own, is not drawn (the owner, 2026-12-27,
 * Doofess/better-tui#71); its cells count for the row's room either way, so no piece comes or goes with it.
 */
export const isUnderMeter = (icon: Icon, col: number): boolean => col >= icon.from && col < icon.to

/** A moved time whose meter stays on the bar, `col` its place under it, where it has no icon. */
export type Under = Placed & Ranked & { icon?: Icon }

/** A piece in the engine's dim tail: a moved meter's time has the `meter` it stands behind, and is not drawn without it. */
export type Flat = Ranked & { meter?: Ranked; icon?: Icon }

/**
 * The pieces a narrow window dropped, and the place the hint line has for each: `under` a kept meter (its reset time after
 * its window's name, `7D → 3d4h`, at the screen column of the meter's own name: Doofess/better-tui#42; the cache meter's
 * time alone, under the meter's first block: Doofess/better-tui#71), `bars` (the moved meters, in the order they stand in:
 * the cache meter first while a plan meter is on the bar, else last), `right` (the rest). One with no room in its place
 * goes to the row's end (`placeRow`). `pieces` is the flat list, for the engine's dim tail: a meter with its percentage
 * and without its blocks (Segment's `tail`). `pull` is where a pull request's number goes after, in a GitHub repo.
 */
export type Overflow = {
  pieces: Flat[]
  label?: number
  under?: Under[]
  bars?: Moved[]
  right?: Ranked[]
  pull?: string
}

/** The bar laid out at a width: the line it draws, and what the hint line draws of the rest. */
export type Layout = { line: Span[]; overflow: Overflow }

const toBlock = (spans: Span[]) => cellsOf(spans.map(s => s.text).join('').split(BLOCK)[0] ?? '')

/** The record of what `kept` leaves of `row`, and of the session `time`, empty where that is on the bar or there is none. */
function overflowOf(row: Segment[], kept: Segment[], time: Span[], separator: Span, pull: string | undefined): Overflow {
  const dropped = row.filter(s => !kept.includes(s))
  const startOf = (meter: Segment) => {
    const upto = kept.slice(0, kept.indexOf(meter) + 1) // a meter is its group's first piece, so this line ends with it
    return STATUS_X + widthOf(join(upto, separator)) - widthOf(meter.spans)
  }
  const firstBlock = (meter: Segment) => startOf(meter) + toBlock(meter.spans)
  const meters = new Map(kept.filter(s => s.role.startsWith('meter:')).map(s => [s.role.split(':')[1], s]))
  const last = [...kept].reverse().find(s => s.role.startsWith('meter:'))
  const resets = new Map(dropped.filter(s => s.role.startsWith('reset:')).map(s => [s.role.split(':')[1], s]))
  const under: Under[] = []
  const plans: Moved[] = []
  const cache: Moved[] = []
  const right: Ranked[] = []
  const pieces: Flat[] = []
  const flatMeters = new Map<string, Flat>()

  for (const s of dropped) {
    const [kind, key = ''] = s.role.split(':')
    const meter = meters.get(key)

    if (kind === 'reset' && meter !== undefined) {
      if (key === 'cache') {
        const icon = { spans: meter.spans.slice(0, 1), from: startOf(meter), to: startOf(meter) + widthOf(meter.spans) }
        under.push({ col: firstBlock(meter), rank: s.priority, spans: s.spans, icon })
        pieces.push({ rank: s.priority, spans: s.spans, icon })
      } else {
        // The meter's name and the space after it, as the meter on the bar draws them, then the time as the bar writes it.
        const spans = [...meter.spans.slice(1, 3), ...s.spans]
        under.push({ col: startOf(meter) + widthOf(meter.spans.slice(0, 1)), rank: s.priority, spans })
        pieces.push({ rank: s.priority, spans })
      }

      continue
    }

    const isCache = s.role === 'meter:cache'
    const rank = isCache ? MOVED_CACHE_RANK : s.priority
    const behind = kind === 'reset' ? flatMeters.get(key) : undefined
    const flat: Flat = { rank, spans: s.tail ?? s.spans, ...(behind === undefined ? {} : { meter: behind }) }
    pieces.push(flat)

    if (kind === 'meter') {
      flatMeters.set(key, flat)
    }

    if (kind === 'meter' && last !== undefined) {
      const reset = resets.get(key)
      const after = reset === undefined ? [] : following(reset)
      // The cache meter's place is under the context meter, which it follows on the bar: under a plan meter it would take
      // the place of that one's reset time (the lead's answers of 2026-12-26, Doofess/better-tui#30).
      const col = firstBlock((isCache ? meters.get('ctx') : undefined) ?? last) - toBlock(s.spans)

      if (isCache) {
        // Its time drops before a plan window's reset time does, so it is no part of the meter here.
        cache.push({ col, rank, spans: s.spans, isCache, ...(reset === undefined ? {} : { time: { rank: reset.priority, spans: after } }) })
      } else {
        plans.push({ col, rank, spans: [...s.spans, ...after] })
      }
    } else if (kind === 'reset' && last !== undefined) {
      // drawn after its meter in bars
    } else {
      right.push({ rank, spans: s.spans })
    }
  }

  if (time.length > 0) {
    pieces.push({ rank: TIME_RANK, spans: time })
    right.push({ rank: TIME_RANK, spans: time })
  }

  // With no plan meter on the bar the moved ones have the place under the context meter, as before there was a cache meter.
  const bars = meters.has('5h') || meters.has('7d') ? [...cache, ...plans] : [...plans, ...cache]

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
  const separator = span(SEPARATOR, ink.text)
  // The pieces of `rowOf`'s row fitted to `cells`, those whose role `moved` holds left out (to the hint line), and with
  // them every piece that drops sooner, so none comes back to the bar in their room.
  const fitted = (rowOf: (shrink: number) => Segment[], cells: number, moved: readonly PieceRole[] = []) => {
    const stays = (s: Segment) => !moved.includes(s.role) && (moved.length === 0 || s.priority === 0)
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
  const time = sessionTime(data, ink, set)
  const timeCells = widthOf(time)
  const beside = timeCells === 0 ? room : room - timeCells - TIME_GAP
  let laid = fitted(whole, beside)

  for (const moved of MOVES) {
    if (laid.fits) {
      break
    }

    laid = fitted(noRepo, beside, moved)
  }

  const isBeside = laid.fits

  if (!isBeside) {
    laid = fitted(noRepo, room, MOVES.at(-1))
  }

  const { row, kept } = laid
  const line = join(kept, separator)
  const pull = data.repo?.kind === 'github' ? `https://github.com/${data.repo.path}/pull/` : undefined
  const overflow = overflowOf(row, kept, isBeside ? [] : time, separator, pull)

  return { line: isBeside && timeCells > 0 ? [...line, blank(room - widthOf(line) - timeCells), ...time] : line, overflow }
}

/**
 * What Claude Code keeps free below the auto-compact window: 13,000 tokens, and 20,000 for the reply. The context
 * meter's limit is the model's window less these only where Claude Code has not said where it compacts.
 */
export const HEADROOM = 33_000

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
