/**
 * The status bar (#322): its pieces, their drop order, the meters, and the pieces for the second row, the hint line.
 * Pure: the hooks module gathers the figures (BarData) on events and a minute timer, and lays them out here once per
 * footer width, the one layout the StatusLine and PromptHint draws share. A layout converts no colour: the colours come
 * in as a built palette.
 *
 * The line reads left to right: repo (owner/name, in a narrow window a shorter form) │ git branch │ model, a bolt, effort │
 * a context meter with an arrow to the tokens used out of its limit (BarData), figures it gives up in a narrow window │ the
 * 5-hour and 7-day plan meters with the time until each resets, and at the line's right end, after blank cells, how long
 * the session has run. The second row holds the cache meter, the share left of the prompt cache's life with the time until
 * it expires, and the cost, however wide the window (the owner, 2026-12-27, Doofess/better-tui#73), and the pieces a narrow
 * window takes off the line, but the repo and the branch, which never move; where a plan meter has no room on either row,
 * the cache meter gives way (the owner, 2026-12-28, Doofess/better-tui#82), and where the model has none, the effort and
 * every meter do (the owner, 2026-12-29, Doofess/better-tui#84). Its pieces line up with the first row's (the owner,
 * 2026-12-29, Doofess/better-tui#85). Each piece has an icon in front, or a word
 * label (`Repo → owner/name │ Branch → main`, Doofess/claude-setup#466), from the icon set the whole plugin shares
 * (icons.ts).
 */

import type { BarData, PromptCache } from '../types'
import type { Level, Palette, Role, Tracks } from './colour'
import { type IconSet, iconAt, iconText, iconTexts, repoAlone, type Site } from './icons'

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

/** What a piece of the line is: `layout` takes the pieces off the bar by it (`LEAVING`). */
type PieceRole = 'repo' | 'branch' | 'model' | 'effort' | 'context' | Window

/**
 * One piece of the line but the session time (`sessionTime`), `cells` the width of its `spans`: `rank` is its place in the
 * second row's drop order, a higher number dropping sooner; a group's pieces sit together, `gap` blank cells before one that
 * comes after another. `moved` is a plan meter as the second row has it; any other piece's `spans` serve for both, and the
 * model's `shorter` names for the second row alone (`shorterNames`). A piece of the second row may line up under the text after
 * the `icon`'s cells and under a meter's `last` cells, what it says after its arrow; `hasPercent` is a meter with its
 * percentage before that (NO_COLOR).
 */
type Segment = {
  spans: Span[]
  cells: number
  gap?: number
  rank: number
  group: number
  role: PieceRole
  moved?: Moved
  shorter?: Span[][]
  icon?: number | undefined
  last?: number | undefined
  hasPercent?: boolean
}

/** A piece with its cells counted, once: `layout` adds them up for each try at the line. */
const segment = (spans: Span[], rest: Omit<Segment, 'spans' | 'cells'>): Segment => ({ spans, cells: widthOf(spans), ...rest })

// Drop order, least important first (the owner's call, Doofess/better-tui#30, Doofess/better-tui#73,
// Doofess/better-tui#76, Doofess/better-tui#79 and Doofess/better-tui#81). On the bar the repo shortens first, down to its
// last form, which stays; then the 7-day meter goes, then the 5-hour one, each with its time as one piece; then the branch's
// end is cut, and the effort and the model move to the second row (`layout`), the repo in its last form
// alone for as long as the model is there. The branch moves nowhere: the context meter gives up its limit for it, then its
// tokens, then the session time moves. Only past that does the branch go. The repo and the context meter's blocks stay, and
// the context meter alone where the two do not fit.
//
// The ranks are the second row's order alone. The model has the lowest (0), so it stays longest, and with no room for it
// neither the effort nor a meter is drawn, though it would fit (the owner, 2026-12-29, Doofess/better-tui#84); the repo, the
// branch and the context meter, never there, have it too. The cache's time drops first, then the effort, before any meter: a
// level is the person's own choice, and a meter tells what they cannot know (the ruling of 2026-12-28,
// Doofess/better-tui#79). Then the cache meter, its name and all (Doofess/better-tui#93), which is never drawn while a plan
// meter is on neither row (the owner, 2026-12-28, Doofess/better-tui#82), or where it would leave the plan meters no blocks
// to stand under (the owner, 2026-12-29, Doofess/better-tui#85). The cost under a session time on the bar drops for none of
// them (`placeRow`): the two are a pair (the owner, 2026-12-28, Doofess/better-tui#73). Its rank and the session time's, the first to drop, hold where the time is off the bar, and in the
// engine's grey tail (`fitPieces`), where alone a plan meter's time has a rank of its own.
const TIME_RANK = 10
const COST_RANK = 9
const CACHE_TIME_RANK = 8
const EFFORT_RANK = 7
const CACHE_RANK = 6
const RESET_RANKS = { '5h': 4, '7d': 5 } as const
const PLAN_RANKS = { '5h': 1, '7d': 2 } as const
const [G_REPO, G_BRANCH, G_MODEL, G_CONTEXT] = [0, 1, 2, 3]
const PLAN_GROUPS = { '5h': 4, '7d': 5 } as const

/** Cells the engine keeps for itself around the status line: the hint line's room is the window less these. */
export const MARGIN = 4
/** Screen column of the status line's first cell, and of the hint line's (measured on 2.1.310). */
const STATUS_X = 2

export const SEPARATOR = ' │ '
const BLOCK = '█'

/** The blocks of every meter, at every width, so that one in the second row covers the one above it (Doofess/better-tui#73). */
export const BLOCKS = 5

/** The plan meters' names, after their icons. */
const WINDOWS = { '5h': '5H', '7d': '7D' } as const

/**
 * The cache meter's, which it says wherever it is drawn: its icon alone does not tell what it is (the owner, 2026-12-29,
 * Doofess/better-tui#93, in place of Doofess/better-tui#80's rule that the name gives way first).
 */
const CACHE_NAME = 'Cache'

/**
 * Each model family's colour, the one map the status bar and the agent rows both draw a model in: every colour is a
 * role of the colour module's palette, worked out from the terminal background. Fable's is its gold gradient's first
 * stop, its robot's, the letters after it running on to amber (`goldLetters`, #467, the owner's, reversing #407's red).
 */
const FAMILIES = { opus: 'claude', sonnet: 'ide', haiku: 'planMode', fable: 'fableGold1', mythos: 'text' } as const satisfies Record<string, Role>

/**
 * Each effort level's colour, the one map the status bar and the agent rows both draw a level and its bolt in: high
 * is the red of `bypass permissions on`. xhigh and max are drawn as still frames of the /effort picker's animations,
 * each line its own (the bar's in `steady`, the rows' in register.tsx's `effortLetters`); max's colour here is the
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
 * A mark or joiner that takes no cell of its own. Of the spacing marks (Mc) these are signs of India's scripts, most of
 * them vowels: Bun 1.4.2's `stringWidth` (why Bun's: `TWO_CELLS`) gives a cell or two to every one outside U+0900 to
 * U+0D4F, and to the eleven named here (asked of each on 2026-12-30).
 */
const MARK =
  /[\p{Mn}\p{Me}\p{Cf}\u1160-\u11FF]|(?![\u0903\u094E\u094F\u0983\u0A03\u0A83\u0B03\u0C03\u0C83\u0CF3\u0D03])(?=\p{Mc})[\u0900-\u0D4F]/u

/**
 * A text's characters as a terminal places them, each with the marks and joiners that take no cell after it (`MARK`): a
 * flag's two letters, a keycap, an emoji with its skin tone and all a joiner ties to it, or any one code point.
 */
const CHARACTERS = new RegExp(
  `(?:\\p{RI}{2}|[0-9#*]\\uFE0F?\\u20E3|\\p{ExtPict}[\\uFE0F\\p{EMod}]?(?:\\u200D\\p{ExtPict}[\\uFE0F\\p{EMod}]?)*|.)(?:${MARK.source})*`,
  'gsu',
)

/** A character that is only marks and joiners, with nothing before them to sit on. */
const NO_CELL = new RegExp(`^(?:${MARK.source})`, 'u')

/**
 * A character Claude Code counts as two cells: an emoji, a keycap, or East Asian wide text, ☰ (U+2630) and ☷ (U+2637)
 * among it, the only two of the plugin's icons (icons.ts). A hooks module has no width function to ask (claude-code.d.ts
 * 2.1.358, "The globals of a hooks module's environment"), so the ranges are those Bun 1.4.2's `stringWidth` counts as
 * two, Claude Code being a Bun binary; its own count was observed for U+2600 to U+27BF alone (2.1.357: agent-wiki
 * shared/notes/claude-code/2026-12-24-symbol-icon-cell-widths.md), where it adds the emoji a skin tone can follow.
 */
const TWO_CELLS =
  /[\p{EPres}\p{EBase}\u1100-\u115F\u2329\u232A\u2630-\u2637\u268A-\u268F\u2E80-\u303E\u3041-\uA4C6\uA960-\uA97C\uAC00-\uD7A3\uF900-\uFAFF\uFE10-\uFE19\uFE30-\uFE6B\uFF01-\uFF60\uFFE0-\uFFE6\u{16FE0}-\u{18DF2}\u{1AFF0}-\u{1B2FB}\u{1D300}-\u{1D376}\u{1F200}-\u{1F265}\u{20000}-\u{3FFFD}]|\p{ExtPict}\uFE0F|\u20E3/u

/** A text's characters, none of them cut in two (`CHARACTERS`). */
export const charactersOf = (text: string): string[] => text.match(CHARACTERS) ?? []

/** A text of printable ASCII and the bar's own separator, blocks, arrow and ellipsis: a cell for each, none of them a mark. */
const PLAIN = /^[ -~│█→…]*$/

const countOf = (text: string): number =>
  charactersOf(text).reduce((sum, character) => sum + (NO_CELL.test(character) ? 0 : TWO_CELLS.test(character) ? 2 : 1), 0)

/** The cells of each icon with those after it, as every piece of the bar opens with one. The icons alone, so it never grows. */
const ICON_CELLS: ReadonlyMap<string, number> = new Map(iconTexts().map(text => [text, countOf(text)]))

/**
 * Cells a text takes as Claude Code counts them, which is where it puts what follows: two for each of TWO_CELLS, none
 * for a mark, one for any other, a Nerd Font icon past U+FFFF too. In doubt it counts the more: a cell too many leaves a
 * blank, one too few has the engine cut the line's end off. A PLAIN text, as most of the bar's are, is its length, and an
 * icon's cells are known (`ICON_CELLS`): a layout counts its pieces many times over.
 */
export const cellsOf = (text: string): number => (PLAIN.test(text) ? text.length : (ICON_CELLS.get(text) ?? countOf(text)))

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

/**
 * `text` in at most `room` cells, cut with an ellipsis, no character of it cut in two; its first letter stays however
 * little room there is, unless `mayGo`.
 */
export function cutEnd(text: string, room: number, mayGo = false): string {
  if (cellsOf(text) <= room) {
    return text
  }

  let kept = ''

  for (const character of charactersOf(text)) {
    if (cellsOf(kept + character) > room - 1 && (kept !== '' || mayGo)) {
      break
    }

    kept += character
  }

  return `${kept}…`
}

/**
 * A model's name without a `(…)` at its end, as the bar, the logo and the agent rows draw it (the owner, 2026-12-29,
 * Doofess/better-tui#84: "just don't draw the brackets"): `Fable 5.2 (1M context)` is `Fable 5.2`, and the context meter's
 * limit says how large the window is. A name of nothing but brackets is kept.
 */
export const withoutBrackets = (name: string): string => /^(.*\S)\s*\([^()]*\)\s*$/u.exec(name)?.[1] ?? name

/** The cells an id drawn as the model's name is cut to at last, enough for `claude-opus-5-6…`. */
const MODEL_CELLS = 16

/**
 * The shorter forms of a model's `name` for a second row too narrow for it, the longest first; none for a short one. An id is
 * drawn as the name until Claude Code says the model's: it goes from `claude-` on, and then, like any long name, cut to
 * MODEL_CELLS (Doofess/better-tui#85, the review of pull request 78).
 */
const shorterNames = (name: string): string[] => {
  const id = /claude-.*/u.exec(name)?.[0] ?? name
  return [id, cutEnd(id, MODEL_CELLS)].filter((form, i, forms) => form !== name && forms.indexOf(form) === i)
}

/** A meter's blocks at `level`, `filled` of them in its fill and the rest in its track. */
const blocksOf = (filled: number, level: Level, ink: BarInk): Span[] => [
  ...(filled > 0 ? [span(BLOCK.repeat(filled), ink[FILLS[level]])] : []),
  ...(filled < BLOCKS ? [span(BLOCK.repeat(BLOCKS - filled), ink.tracks[level])] : []),
]

/**
 * The cache meter, for the second row alone, with the time until the cache expires; no time once it has expired. Both its forms
 * have its name, so that where its cells run short its time goes, then its blocks, then the whole meter (Doofess/better-tui#93).
 */
function cacheMeter(cache: PromptCache, now: number, ink: BarInk, set: IconSet): Moved {
  // It drains, and says its percentage, the one meter that does where there is colour (the owner's Q143,
  // Doofess/better-tui#30). The blocks and the colour come from that same whole percent, so the three agree; the blocks
  // are plainly rounded, but one at least until it expires, since empty means expired.
  const share = lifeLeft(cache, now)
  const level = drainedLevel(share)
  const fill = ink[FILLS[level]]
  const front = [span(iconText(set, 'cache'), fill), span(`${CACHE_NAME} `, fill)]
  const filled = share > 0 ? Math.max(1, halfUp((share / 100) * BLOCKS)) : 0
  const time: Time = { role: 'until', spans: [span(fmtReset(cache.expiresAt, now), ink.text)], gap: 2, rank: CACHE_TIME_RANK, mayDrop: true }

  return {
    role: 'cache',
    spans: [...front, span(`${share}%`, fill)],
    stacked: [...front, ...blocksOf(filled, level, ink), span(` ${share}%`, fill)],
    rank: CACHE_RANK,
    ...(share > 0 ? { time } : {}),
  }
}

/**
 * The cost, its dollar sign in as many cells as the session time's icon, so that the two stand icon under icon and digit
 * under digit, from the 0.00 a session starts with (the owner, 2026-12-28, Doofess/better-tui#73). None where the host
 * keeps no cost, which the CLI always does (d.ts `SessionUsage.cost`, 2.1.358).
 */
function costOf(cost: number | undefined, ink: BarInk, set: IconSet): Moved[] {
  if (cost === undefined) {
    return []
  }

  const amount = cost.toFixed(2)
  const spans = [span('$'.padEnd(cellsOf(iconText(set, 'time'))), ink.success), span(amount, ink.text)]
  return [{ role: 'cost', spans, rank: COST_RANK, ...(amount === '0.00' ? { isZero: true } : {}) }]
}

/**
 * The repo's forms, longest first, each shorter than the one before (the owner, 2026-12-28, Doofess/better-tui#76):
 * `owner/name`, the name, and `alone`, with no name (`repoAlone`). `front` stands before a name.
 */
function repoForms(path: string, front: Span[], alone: Span, colour: string | undefined): Segment[] {
  const forms = [...[path, path.split('/').at(-1) ?? path].map(name => [...front, span(name, colour)]), [alone]].map(spans =>
    segment(spans, { rank: 0, group: G_REPO, role: 'repo' }),
  )
  return forms.filter((form, i) => forms.slice(0, i).every(longer => form.cells < longer.cells))
}

/**
 * The context meter's figures, the longest first: the tokens out of the limit, the tokens alone, or none, its blocks left
 * (with no colour its percentage too).
 */
const FIGURES = ['limit', 'tokens', 'none'] as const

/**
 * One way to draw the line: the pieces `off` it, the cells the branch's name keeps at `least` where its end is cut, and the
 * context meter's `figures`.
 */
type Try = { off: readonly PieceRole[]; least: number; figures: (typeof FIGURES)[number] }

/** The line whole. */
const WHOLE: Try = { off: [], least: Number.POSITIVE_INFINITY, figures: 'limit' }

/**
 * The repo and the branch but those `off` the bar, `shrink` cells taken off them as far as they give way: the word labels',
 * the repo's form, then the branch's end down to `least` cells. No other piece gives up a cell of its own, so these alone
 * are made anew for each try at the line (`steady`). With a model that is off the bar the repo is its last form, and neither
 * has a word label, however much room there is: a longer one moves the blocks right, and with them the cells the model has in
 * the second row (the review of pull request 78). With no repo nothing changes.
 */
function names(data: BarData, ink: BarInk, set: IconSet, shrink: number, { off, least }: Pick<Try, 'off' | 'least'>): Segment[] {
  // A piece that is off gives up no cells for the others.
  const [repo, branch] = [off.includes('repo') ? undefined : data.repo, off.includes('branch') ? undefined : data.branch]
  const out: Segment[] = []
  const isLast = repo !== undefined && data.model !== undefined && off.includes('model')
  let left = shrink
  // What stands in front of the two: the set's icon and the cells after it, in the piece's `colour` or the set's own; or
  // a word label, its word in that colour, its arrow in the text colour. A word label gives up the cells `left` asks for
  // (#466, the owner's decision 3) before any name does: its word cut with an ellipsis down to one letter, then, where
  // that is not enough, the whole label gone.
  const mark = (site: Site, colour: string | undefined): Span[] => {
    const { text, after, isWord, ink: own } = iconAt(set, site)
    const painted = own === undefined ? colour : ink[own]

    if (!isWord) {
      return [span(`${text}${after}`, painted)]
    }

    // Gone already, so it gives up none of the cells asked for.
    if (isLast) {
      return []
    }

    if (left > Math.max(cellsOf(text) - 2, 0)) {
      left -= cellsOf(text) + cellsOf(after)
      return []
    }

    const word = left > 0 ? cutEnd(text, cellsOf(text) - left) : text
    left = Math.min(left, 0)
    return [span(word, painted), span(after, ink.text)]
  }
  // The repo's mark gives up its cells before the branch's, and both before the repo's form or the branch's end.
  const repoColour = repo?.kind === 'gitlab' ? ink.gitlab : ink.permission
  const repoSite = repo === undefined || repo.kind === 'other' ? 'git' : repo.kind
  const repoMark = repo === undefined ? [] : mark(repoSite, repoColour)
  const branchMark = branch === undefined ? [] : mark('branch', ink.meterMid)

  if (repo !== undefined) {
    // The longest form that gives up the cells, or the shortest: no name is cut.
    const forms = repoForms(repo.path, repoMark, span(repoAlone(set, repoSite), repoColour), repoColour).slice(isLast ? -1 : 0)
    const whole = forms[0]?.cells ?? 0
    const form = forms.find(({ cells }) => whole - cells >= left) ?? forms.at(-1)

    if (form !== undefined) {
      left -= whole - form.cells
      out.push(form)
    }
  }

  if (branch !== undefined) {
    // What the repo at its shortest cannot give up comes off the branch's end, so the line fits its row: one too wide
    // would be cut by the engine at the row's edge, through the context meter (live check of #322 at 80 columns).
    const name = left > 0 ? cutEnd(branch, Math.max(cellsOf(branch) - left, least)) : branch
    const icon = branchMark.length === 0 ? undefined : widthOf(branchMark)
    out.push(segment([...branchMark, span(name, ink.text)], { rank: 0, group: G_BRANCH, role: 'branch', icon }))
  }

  return out
}

/**
 * The bar's pieces but the repo and the branch (`names`), each the same in every try at the line: the model and its effort,
 * the context meter with each of its figures, and the plan meters.
 */
function steady(data: BarData, ink: BarInk, set: IconSet): { model: Segment[]; context: Record<Try['figures'], Segment>; plans: Segment[] } {
  const model: Segment[] = []
  const plans: Segment[] = []
  // A piece's icon and the cells after it. The sets have word labels for the repo and the branch alone.
  const mark = (site: Site, colour: string | undefined): Span => {
    const { text, after, ink: own } = iconAt(set, site)
    return span(`${text}${after}`, own === undefined ? colour : ink[own])
  }
  const iconCells = (site: Site) => cellsOf(iconText(set, site))

  if (data.model !== undefined) {
    const family = familyOf(data.model.id) ?? familyOf(data.model.label)
    const role = family === undefined ? undefined : FAMILIES[family]
    const colour = role === undefined ? ink.text : ink[role]
    const drawn = (name: string) => {
      // Fable's name in the gold gradient (goldLetters); the icon takes the first letter's colour.
      const letters = family === 'fable' ? goldLetters(name).map(letter => span(letter.text, ink[letter.color], true)) : [span(name, colour, true)]
      return [mark('model', letters[0]?.colour ?? ink.text), ...letters]
    }
    const shorter = shorterNames(data.model.label).map(drawn)
    model.push(segment(drawn(data.model.label), { rank: 0, group: G_MODEL, role: 'model', icon: iconCells('model'), ...(shorter.length === 0 ? {} : { shorter }) }))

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
      model.push(segment([mark('effort', bolt), ...word], { gap: 1, rank: EFFORT_RANK, group: G_MODEL, role: 'effort', icon: iconCells('effort') }))
    }
  }

  // The context's `figures` come after an arrow (the owner, Doofess/better-tui#61). The blocks alone say how full the
  // meter is; where the full and the empty ones look the same (NO_COLOR) its percentage follows them, two blank cells
  // between it and what comes after, as every meter had it before that. `flat` has the percentage for the blocks.
  const meter = (key: 'ctx' | Window, pct: number, figures: string, name: string) => {
    const level = levelOf(pct)
    const fill = ink[FILLS[level]]
    const track = ink.tracks[level]
    // Rounded, but full only at 100% and empty only at 0%, as no percentage beside them tells 94% from 100% or 6% from 0%.
    const filled = pct <= 0 ? 0 : pct >= 100 ? BLOCKS : Math.max(1, Math.min(BLOCKS - 1, halfUp((pct / 100) * BLOCKS)))
    const named = name !== '' ? [span(name, fill), span(' ', undefined)] : []
    const front = [mark(key, fill), ...named]
    const percent = `${halfUp(pct)}%`
    // What follows the blocks, what joins the figures to it, and the blank cells before a reset time.
    const { said, joint, gap } = fill === track ? { said: ` ${percent}`, joint: '  ', gap: 2 } : { said: '', joint: ' → ', gap: 1 }
    const after = figures === '' ? said : `${said}${joint}${figures}`
    const gauge = [...blocksOf(filled, level, ink), ...(after === '' ? [] : [span(after, fill)])]

    return { spans: [...front, ...gauge], noIcon: [...named, ...gauge], flat: [...front, span(percent, fill)], gap, hasPercent: said !== '' }
  }

  // The count is the last response's input side, as `/context` counts it, so the two agree. Claude Code compacts on that
  // plus the response's output and what was added since (2.1.358, observed: agent-wiki shared/notes/claude-code/
  // 2026-12-25-session-usage-breakdown-auto-compact-point-2.1.358.md, "Trigger"), so it can come a little before
  // the meter is full.
  const used = Math.max(0, Math.trunc(data.tokens))
  const pct = used > 0 && data.limit > 0 ? (used / data.limit) * 100 : 0
  const tokens = fmtTokens(used)
  const context = (figures: string) => {
    const { spans, hasPercent } = meter('ctx', pct, figures, '')
    return segment(spans, { rank: 0, group: G_CONTEXT, role: 'context', last: figures === '' ? undefined : cellsOf(figures), hasPercent })
  }

  for (const [key, window] of [['five_hour', '5h'], ['seven_day', '7d']] as const) {
    const plan = data.plans[key]

    if (plan === undefined) {
      continue // no such window reported: the piece is left out
    }

    // Past its reset with no new report, the window is empty again and its reset time unknown.
    const past = plan.resetsAt !== undefined && plan.resetsAt <= data.now
    const { spans: stacked, noIcon, flat, gap, hasPercent } = meter(window, past ? 0 : plan.percent, '', WINDOWS[window])
    const until = plan.resetsAt === undefined || past ? undefined : fmtReset(plan.resetsAt, data.now)
    const time: Time | undefined = until === undefined ? undefined : { role: 'until', spans: [span(until, ink.text)], gap, rank: RESET_RANKS[window] }
    const rank = PLAN_RANKS[window]
    const moved: Moved = { role: window, spans: flat, stacked, noIcon, rank, ...(time === undefined ? {} : { time }) }
    const last = until === undefined ? undefined : cellsOf(until.replace(/^→ ?/, ''))
    plans.push(segment(withTime(stacked, time), { rank, group: PLAN_GROUPS[window], role: window, moved, icon: iconCells(window), last, hasPercent }))
  }

  return { model, context: { limit: context(`${tokens}/${fmtTokens(Math.max(data.limit, 0))}`), tokens: context(tokens), none: context('') }, plans }
}

/** The session time, its clock in front, both in the repo's violet; empty where the session's start is not a time. */
function sessionTime({ startedAt, now }: BarData, ink: BarInk, set: IconSet): Span[] {
  if (typeof startedAt !== 'number' || !Number.isFinite(startedAt) || now < startedAt) {
    return []
  }

  return [span(iconText(set, 'time'), ink.permission), span(fmtSession(now - startedAt), ink.permission)]
}

/** A meter's `spans`, then its time, `gap` blank cells between them. */
export const withTime = (spans: Span[], time: Time | undefined): Span[] => (time === undefined ? spans : [...spans, blank(time.gap), ...time.spans])

/** The pieces joined: a group's by the gap each has, groups by the separator. */
function join(kept: Segment[], separator: Span): Span[] {
  const groups = new Map<number, Segment[]>()

  for (const s of kept) {
    groups.set(s.group, [...(groups.get(s.group) ?? []), s])
  }

  return [...groups.values()].flatMap((pieces, i) => [
    ...(i === 0 ? [] : [separator]),
    ...pieces.flatMap((s, j) => (j === 0 ? s.spans : [blank(s.gap ?? 0), ...s.spans])),
  ])
}

/** The cells between a piece and the one `before` it on the line. */
const gapBefore = ({ group, gap }: Segment, before: Segment | undefined): number =>
  before === undefined ? 0 : group === before.group ? (gap ?? 0) : SEPARATOR.length

/** The cells of the pieces joined, each piece's own already counted. */
const cellsJoined = (kept: Segment[]): number => kept.reduce((sum, piece, i) => sum + gapBefore(piece, kept[i - 1]) + piece.cells, 0)

/**
 * A meter's time, until its window resets or the cache expires: `gap` blank cells after the meter, never apart from it. Where
 * the row is short of room, one that `mayDrop` goes and its meter stays; in the engine's grey tail (`fitPieces`) any may.
 */
export type Time = { role: 'until'; spans: Span[]; gap: number; rank: number; mayDrop?: true }

/** What a piece of the second row is: a meter, the plan windows' by their keys, or another. row.ts goes by it alone. */
export type MovedRole = 'model' | 'effort' | 'cache' | Window | 'cost' | 'time'

/**
 * A piece of the second row, what it is said by its `role`, a higher `rank` dropping sooner. One with a `col` stands at that
 * screen column or not at all, and has its cells before any other piece has a place: the cost, under the session time.
 * `isZero` is a cost of 0.00, which tells nothing yet. A meter has two forms: `stacked`, with its blocks, for a place right
 * under a meter's of the top row, and `spans`, its percentage in their stead, for anywhere else and for the engine's grey
 * tail, where full and empty blocks look the same. The two open with one span, its icon, then its name. A plan meter has
 * `noIcon` too, `stacked` without the icon, for a row that holds neither of the two with its time (`FORMS` in row.ts). Every
 * piece opens with its icon, and a meter, the model or the effort lines up under the top row's `texts` (Overflow) where it can;
 * the cache meter's percentage, the last of its `stacked`, under what is `said` there (TopBlocks). The effort and every meter
 * wait for the model (Doofess/better-tui#84), which has `shorter` forms where its name is long, the longest first. The session time,
 * off the bar, has no `col`: like the cost, it waits for no piece and lines up under none.
 */
export type Moved = {
  role: MovedRole
  spans: Span[]
  rank: number
  shorter?: Span[][]
  col?: number
  isZero?: boolean
  stacked?: Span[]
  noIcon?: Span[]
  time?: Time
}

/**
 * A meter's blocks on the top row, by screen column: the `first` of them, and what is `said` after the arrow behind them, the
 * tokens or the reset time; none where nothing is, or where with no colour the meter's percentage comes before it.
 */
export type TopBlocks = { first: number; said?: number | undefined }

/**
 * What the second row, the hint line, is laid out from (`placeRow`): its pieces in the bar's order, the cache meter before
 * the plan meters; the `blocks` of each meter on the top row; `texts`, the screen columns from left to right that a text of
 * the second row lines up under, each that of a text after an icon or an arrow (the owner, 2026-12-29, Doofess/better-tui#85),
 * but the repo's, always over the mode label, and the session time's, where the cost stands; `label`, the cells of the mode
 * label before the row; and `badgeLinks`, what the PR badge's number goes after in its link (BarData).
 */
export type Overflow = { pieces: Moved[]; blocks?: TopBlocks[]; texts?: number[]; label?: number; badgeLinks?: BarData['badgeLinks'] }

/** The bar laid out at a width: the line it draws, and what the hint line draws of the rest. */
export type Layout = { line: Span[]; overflow: Overflow }

/**
 * Cells before a meter's first block, or of the icon before a piece without blocks, its first span; counted span by span, so
 * that the icon is a text `cellsOf` knows.
 */
export const toBlock = (spans: Span[]): number => {
  const at = spans.findIndex(({ text }) => text.includes(BLOCK))
  return at < 0 ? cellsOf(spans[0]?.text ?? '') : widthOf(spans.slice(0, at)) + cellsOf(spans[at]?.text.split(BLOCK)[0] ?? '')
}

/** Cells a branch's name keeps, its `…` among them, before the context meter gives up its limit. */
const BRANCH_CELLS = 8

/**
 * The pieces that leave the bar for the second row where it is too narrow, in the order they go, before the session time.
 * The 7-day meter never stays without the 5-hour one, the more important (the review of Doofess/better-tui#72).
 */
const LEAVING: readonly PieceRole[] = ['7d', '5h', 'effort', 'model']

/**
 * The line without the model, narrower each time, for the branch to stay on it: its end cut down to BRANCH_CELLS; the
 * context meter's limit gone, and the end cut down to one letter; the meter's tokens gone too. An end is cut only by what
 * has no room (`names`).
 */
const FOR_BRANCH: readonly Try[] = FIGURES.map(figures => ({ off: LEAVING, least: figures === 'limit' ? BRANCH_CELLS : 1, figures }))

/** The tries at the line beside the session time, the first that fits drawn. The branch is cut only once no plan meter is left. */
const BESIDE_TIME: readonly Try[] = [
  WHOLE,
  { ...WHOLE, off: LEAVING.slice(0, 1) },
  { ...WHOLE, off: LEAVING.slice(0, 2), least: 1 },
  { ...WHOLE, off: LEAVING.slice(0, 3), least: 1 },
  ...FOR_BRANCH,
]

/** The tries in the room the session time leaves: the same for the branch, then no branch, then the context meter alone. */
const WITHOUT_TIME: readonly Try[] = [
  ...FOR_BRANCH,
  ...FIGURES.map((figures): Try => ({ off: [...LEAVING, 'branch'], least: 1, figures })),
  ...FIGURES.map((figures): Try => ({ off: [...LEAVING, 'branch', 'repo'], least: 1, figures })),
]

/** Blank cells at least between the bar's other pieces and the session time at its right end. */
const TIME_GAP = 2

/**
 * The bar at `room` cells: the fitted line and the overflow. The session time stands at the room's end, the cells before
 * it blank (the owner's Q105 to Q108, Doofess/better-tui#43), and the cost right under it, the longer of the two ending at
 * the last cell (Doofess/better-tui#73): the cells of the longer and TIME_GAP are taken off the room first, and the other
 * pieces fit in the rest. Where not even the repo's last form, the branch's first letter and the context meter's blocks fit
 * beside it, the session time goes to the hint line: no piece that moved there before comes back.
 *
 * Where the pieces are too wide, the word labels give up the difference first, the repo's then the branch's, each word cut
 * with an ellipsis, then the label gone (#466); then the repo, in whole forms: its owner first, then its name, the host's
 * icon or the word `Git` left (the owner, 2026-12-28, Doofess/better-tui#76). That last form never leaves the bar (the
 * owner, 2026-12-28, Doofess/better-tui#79, in place of the end of his Q89, Doofess/claude-setup#317), and a longer one
 * comes back only into room that no other piece needs: none while the model is off the bar, nor a word label, as the blocks
 * would move into the model's cells in the second row (the review of pull request 78). Only where the line is too wide with
 * the last form does a plan meter go (`LEAVING`). With no plan meter left, what the repo cannot give up comes off the branch's
 * end. Past that, so the engine never cuts a figure at the row's edge (the owner's Q40), the effort, then the model move whole
 * to the hint line.
 *
 * The branch never does (the owner, 2026-12-28, Doofess/better-tui#81): the context meter gives up its limit for it, as the
 * blocks still say how full it is, then its tokens, and then the session time moves (`BESIDE_TIME`), the figures back where
 * its room holds them (`WITHOUT_TIME`). The branch takes back the room each leaves, and goes only where its first letter has
 * none. The same with no repo, and with no branch either. The one exception to the repo staying is a room that does not
 * hold its last form and the context meter's blocks together: there the context meter has the bar to itself, cut by the
 * engine only where even its blocks are too wide. `set`: the icon set drawn (icons.ts), whose cells after an icon count as
 * its piece's.
 */
export function layout(data: BarData, ink: BarInk, set: IconSet, room: number): Layout {
  const { model, context, plans } = steady(data, ink, set)
  const whole = names(data, ink, set, 0, WHOLE)
  /** The pieces of a try at the line, the names `shrink` cells narrower. Those of one without the model are not the `whole` ones. */
  const piecesOf = (one: Try, shrink = 0) =>
    [...(shrink > 0 || one.off.includes('model') ? names(data, ink, set, shrink, one) : whole), ...model, context[one.figures], ...plans].filter(({ role }) => !one.off.includes(role))
  // The first of `tries` that fits in `cells`, or the last: each with its names whole where it fits so, else shrunk by what it
  // is over.
  const fitted = (cells: number, tries: readonly Try[]) => {
    let row: { kept: Segment[]; over: number } = { kept: [], over: 0 }

    for (const one of tries) {
      const rowOf = (shrink: number) => {
        const kept = piecesOf(one, shrink)
        return { kept, over: cellsJoined(kept) - cells }
      }
      row = rowOf(0)

      if (row.over > 0) {
        row = rowOf(row.over)
      }

      if (row.over <= 0) {
        break
      }
    }

    return row
  }
  const time = sessionTime(data, ink, set)
  const cost = costOf(data.cost, ink, set)
  const endCells = time.length === 0 ? 0 : Math.max(widthOf(time), ...cost.map(({ spans }) => widthOf(spans)))
  const beside = endCells === 0 ? room : room - endCells - TIME_GAP
  const first = fitted(beside, BESIDE_TIME)
  const isTimeOnBar = first.over <= 0 && endCells > 0
  const { kept } = first.over > 0 ? fitted(room, WITHOUT_TIME) : first
  const line = join(kept, span(SEPARATOR, ink.text))
  // A repo or a branch that is off the bar moves nowhere.
  const dropped = piecesOf({ ...WHOLE, off: ['repo', 'branch', ...kept.map(s => s.role)] })
  const pieces: Moved[] = [
    ...dropped.flatMap(({ spans, rank, role, shorter }) => (role === 'model' || role === 'effort' ? [{ spans, rank, role, ...(shorter === undefined ? {} : { shorter }) }] : [])),
    ...(data.cache === undefined ? [] : [cacheMeter(data.cache, data.now, ink, set)]),
    ...dropped.flatMap(s => s.moved ?? []),
    ...cost.map(piece => (isTimeOnBar ? { ...piece, col: STATUS_X + room - endCells } : piece)),
    ...(time.length === 0 || isTimeOnBar ? [] : [{ role: 'time' as const, spans: time, rank: TIME_RANK }]),
  ]
  const blocks: TopBlocks[] = []
  const texts: number[] = []

  let end = STATUS_X

  for (const [i, s] of kept.entries()) {
    const start = end + gapBefore(s, kept[i - 1])
    end = start + s.cells

    if (s.icon !== undefined) {
      texts.push(start + s.icon)
    }

    if (s.last !== undefined) {
      texts.push(end - s.last)
    }

    if (s.role === 'context' || s.moved !== undefined) {
      blocks.push({ first: start + toBlock(s.spans), said: s.last === undefined || s.hasPercent ? undefined : end - s.last })
    }
  }

  return {
    line: isTimeOnBar ? [...line, blank(room - cellsJoined(kept) - endCells), ...time] : line,
    overflow: { pieces, blocks, texts, ...(data.badgeLinks === undefined ? {} : { badgeLinks: data.badgeLinks }) },
  }
}

/**
 * What Claude Code keeps free below the auto-compact window: 13,000 tokens, and 20,000 for the reply. The context
 * meter's limit is the model's window less these only where Claude Code has not said where it compacts.
 */
export const HEADROOM = 33_000
