import { expect, test } from 'claude-code/testing'
import type { IconSet } from '../hooks/icons'
import { type BarData, barInk, hintPieces, layout, PILL_COLOUR, palette, REFERENCE, tracks } from '../hooks/register'
import { fitPieces, placeRow } from '../hooks/row'
import { breakdown, conversations, copy, CWD, engine, HINT_ROW, IN_VSCODE, LONG, measure, NOW, type On, opened, promptCache, type Raise, resized, STATUS, start, USER_SETTINGS, usage } from './engine'

/** The palette on the dark reference background, which a session that finds no other draws on. */
const INK = palette(REFERENCE)

const HINT = '? for shortcuts'
const BYPASS = '(shift+tab to cycle)'
const SHIELD = '\u{F0BC5}'
const CLOCK = '\u{F0150}'
/**
 * Where the engine starts the status line and the hint line, and the cells it keeps around them, half of them at each
 * side (measured on 2.1.310, and on 2.1.358): a row the mod draws has the window's cells less MARGIN, as the bar has.
 */
const HINT_X = 2
const MARGIN = 4

/** The hint line while a turn runs. */
const WORKING = (hint: string, columns: number) => HINT_ROW(hint, columns, { props: { isDraft: false, isWorking: true, hint } })

/** A hint the plugin does not know, as wide as `1 shell`: Claude Code's own line stays, with the pieces in its grey tail. */
const UNKNOWN = '◉ cloud'
const TAILED = (columns: number) => HINT_ROW(UNKNOWN, columns)

type Texts = { findAll: (q: { type: 'Text' }) => Promise<{ text: string }[]> }

// The row is one Text holding the hint and the pieces; its text is the whole line.
const line = async (ui: Texts) => (await ui.findAll({ type: 'Text' }))[0]?.text ?? ''

/** A drawing's whole line, the drawing let go. */
const drawnLine = async ($: Raise, target: Parameters<Raise['ui']['mount']>[0]) => {
  const ui = await $.ui.mount(target)
  const text = await line(ui as never)
  await ui.unmount()
  return text
}

const cellsOf = (text: string) => [...text].length

/** Screen column of the first meter block after `name` on the status line. */
const blockColumn = (bar: string, name: string) => HINT_X + cellsOf(bar.slice(0, bar.indexOf('█', bar.indexOf(name))))

/** Cells a drawn line has before `text`. */
const cellsBefore = (line: string, text: string) => cellsOf(line.slice(0, line.indexOf(text)))

/** Screen column of `text` on the hint line, behind a mode label of `label` cells. */
const hintColumn = (row: string, text: string, label: number) => HINT_X + label + cellsBefore(row, text)

// At a 101-column window the bar keeps the 5-hour meter and gives up the 7-day one, which stands under the context meter
// with its time after it; the cost, always on this row, stands under the session time (Doofess/better-tui#73).
test('the pieces a narrow window drops go on the hint line: the meter with its time under a meter of the bar, beside the cost under the session time', async ($, on) => {
  const time = engine(on)
  await opened($, time)

  const bar = await drawnLine($, STATUS(97))
  const ui = await $.ui.mount(HINT_ROW(HINT, 101))
  const row = await line(ui as never)
  expect(bar).toMatch(new RegExp(`5H █{5} → 2h10m {2,}${CLOCK} 1h33m$`, 'u'))
  expect(row).toMatch(/^ {2,}\S 7D █{5} → 3d4h {2,}\$ 1\.23$/u)
  expect(hintColumn(row, '█', 19)).toBe(blockColumn(bar, 'high'))
  expect(hintColumn(row, '$', 19)).toBe(HINT_X + cellsBefore(bar, CLOCK))
  // In the colours the bar has them in.
  for (const [text, colour] of [['7D', INK.meterLow], ['→ 3d4h', INK.text], ['$ ', INK.success], ['1.23', INK.text]] as const) {
    expect([text, (await ui.find({ type: 'Text', text: new RegExp(`^${text.replace('$', '\\$')}$`) }))?.props.color]).toEqual([text, colour])
  }
  await ui.unmount()
})

/** Screen column after a drawn line's last cell, `label` cells of the engine's before it: ☷ is two cells to Claude Code. */
const endColumn = (text: string, label = 0) => HINT_X + label + cellsOf(text) + (text.match(/☷/g)?.length ?? 0)

// Doofess/better-tui#43: outside a repo the session time leaves the bar last, where the context meter does not fit beside it,
// its limit and then its tokens given up first (Doofess/better-tui#81). The Linux set's 20-cell meter, two blank cells and the
// time's 8 are 30, and the 8 cells of its blocks alone make 18. With no plan window or cost reported, the model alone is on
// the hint line before it. The hint line lays out at the status line's own width; it is drawn in a wider window here, so
// there is room to see the time on it.
test('one column too narrow for the context meter\'s blocks and the session time, the time goes to the hint line, behind the pieces that went before', async ($, on) => {
  const time = engine(on, {
    usage: () => usage({ rateLimits: [], cost: undefined }),
    vcs: () => null,
    env: { BETTER_TUI_NERD_FONT: '0' },
    platform: () => 'linux',
    mode: () => 'default',
  })
  await start($)

  expect(await drawnLine($, STATUS(30))).toBe('≡  █████ → 112k/267k  ◴  1h33m')
  expect(await drawnLine($, STATUS(29))).toBe('≡  █████ → 112k      ◴  1h33m')
  expect(await drawnLine($, STATUS(18))).toBe('≡  █████  ◴  1h33m')
  await time.advance(100)
  expect(await drawnLine($, TAILED(52))).toBe(`engine ${UNKNOWN} · ✻ Opus`)

  expect(await drawnLine($, STATUS(17))).toBe('≡  █████ → 112k')
  await time.advance(100)
  // In the engine's own tail one cell after each symbol; on the row the mod draws, in its colour.
  expect(await drawnLine($, TAILED(52))).toBe(`engine ${UNKNOWN} · ✻ Opus │ ◴ 1h33m`)
  const ui = await $.ui.mount(HINT_ROW('1 shell', 52))
  const texts = (await ui.findAll({ type: 'Text' })).map(t => [t.text, t.props.color])
  expect(texts.slice(-2)).toEqual([['◴  ', INK.permission], ['1h33m', INK.permission]])
  await ui.unmount()
})

/** The widest window, from 204 columns down, whose bar passes `test`: that bar, and the hint line there, the default mode's. */
const widest = async ($: Raise, test: (bar: string) => boolean) => {
  const statusLine = await resized($)

  for (let columns = 204; columns > 60; columns--) {
    const bar = await statusLine.lineAt(columns - MARGIN)

    if (test(bar)) {
      await statusLine.unmount()
      return { columns, bar, row: await drawnLine($, HINT_ROW(HINT, columns)) }
    }
  }

  throw new Error('no such width')
}

/** Screen column of the first block after `name` on the hint line, less the mode label's cells. */
const hintBlock = (row: string, name: string) => HINT_X + cellsOf(row.slice(0, row.indexOf('█', row.indexOf(name))))

// statusbar.py's test_meter_and_reset_move_together, end to end: the bar's own layout, drawn on both lines.
test('a meter the bar drops moves to the hint line with its reset time, and neither stays behind', async ($, on) => {
  engine(on)
  await start($)

  const { bar, row } = await widest($, bar => !bar.includes('7D'))
  expect(row).toContain('7D █████ → 3d4h')
  expect(bar).not.toContain('3d4h')
  // Once only: the reset is not also under a meter or at the margin.
  expect(row.split('3d4h').length).toBe(2)
})

// statusbar.py's test_moved_bar_lines_up_under_the_last_top_bar, now under the first one (Doofess/better-tui#73).
test('a moved meter lines up on the hint line under the context meter', async ($, on) => {
  engine(on)
  await start($)

  const { bar, row } = await widest($, bar => !bar.includes('7D'))
  expect(bar).toContain('5H █')
  expect(hintBlock(row, '7D') + 19).toBe(blockColumn(bar, ''))
})

/** The figures of the owner's session of Doofess/better-tui#55: the 7-day window alone, no request made yet. */
const oneWindow = (cost = 0) =>
  usage({
    startedAt: NOW - 8 * 60_000,
    context: { tokens: 0, window: 1_000_000, percent: 0 },
    rateLimits: [{ kind: 'seven_day', percentUsed: 20, resetsAt: new Date(NOW + (5 * 86400 + 3 * 3600 + 30) * 1000).toISOString() }],
    cost: { usd: cost },
  })

/** A branch as long, with no repo before it, as `Doofess/better-tui │ ☍ main` is: the bar keeps it whole while a meter is on it. */
const LONG_BRANCH = 'feat-cache-meter-second-row'

/** That session, its repo on `branch`. */
const owners = (on: On, options: Parameters<typeof engine>[1] = {}, branch = 'main', cost = 0) =>
  engine(on, {
    usage: () => oneWindow(cost),
    label: () => 'Opus 5.6',
    vcs: () => copy('https://github.com/Doofess/better-tui.git', branch),
    mode: () => 'bypassPermissions',
    env: { BETTER_TUI_NERD_FONT: '0' },
    ...options,
  })

/** The bar and the hint line of one window, the bar drawn first, as the hint line lays out at the bar's own width. */
const stacked = async ($: Raise, time: ReturnType<typeof engine>, columns: number, hint: string = BYPASS) => {
  const bar = await drawnLine($, STATUS(columns - MARGIN))
  await time.advance(100)
  return { bar, row: await drawnLine($, HINT_ROW(hint, columns)) }
}

/** The 7-day meter of `owners`' session as the hint line draws it. */
const SEVEN = '▦ 7D █████ → 5d3h'

/** `row` with a `$ 0.00` at the end of a window's row, behind a mode label of `label` cells: `owners`' session time is `◴ 8m`, the shorter. */
const withZero = (row: string, label: number, columns: number) => `${row.padEnd(columns - MARGIN - '$ 0.00'.length - label)}$ 0.00`

/** A drawn hint line's whole text, the pill's Button among it. */
const rowText = async ($: Raise, target: Parameters<Raise['ui']['mount']>[0]) => {
  const ui = await $.ui.mount(target)
  const text = (await ui.find({ type: 'Box' }))?.text ?? (await line(ui as never))
  await ui.unmount()
  return text
}

// Doofess/better-tui#67 (the owner, 2026-12-27: "Always hide the hints ... If there's nothing else to show, then we can
// show the hints"). A `$ 0.00` tells nothing yet, so alone it leaves them (2026-12-28, Doofess/better-tui#73). Each hint as 2.1.358 hands it, in each mode it was seen in, idle and while a turn runs (observed:
// agent-wiki shared/notes/claude-code/2026-12-27-hint-line-hint-strings-and-pills-2.1.358.md, section 1). At 82 columns
// the 7-day meter stands under the context meter, 49 cells after the line's start: 22 after the bypass label's 27.
const CYCLE_HINTS = [
  [false, BYPASS],
  [false, `${BYPASS} · ← for agents`],
  [false, `${BYPASS} · ↓ to manage`],
  [false, `${BYPASS} · ctrl+t to hide tasks`],
  [false, `${BYPASS} · ctrl+t to show tasks`],
  [true, `${BYPASS} · esc to interrupt`],
  [true, `${BYPASS} · esc to interrupt · ↓ to manage`],
  [true, `${BYPASS} · esc to interrupt · ctrl+t to hide tasks`],
] as const
const DEFAULT_HINTS = [
  [false, ''],
  [false, '← for agents'],
  [false, HINT],
  [false, `${HINT} · ← for agents`],
  [false, '↓ to manage'],
  [true, 'esc to interrupt'],
  [true, 'esc to interrupt · ↓ to manage'],
] as const
const MODES = [
  ['bypassPermissions', 27, CYCLE_HINTS, '⛊'],
  ['acceptEdits', 21, CYCLE_HINTS, '⛊'],
  ['auto', 18, CYCLE_HINTS, '⛊'],
  ['dontAsk', 18, CYCLE_HINTS, '⛊'],
  ['plan', 17, CYCLE_HINTS, '⛊'],
  ['default', 19, DEFAULT_HINTS, ''],
] as const

for (const [mode, label, hints, shield] of MODES) {
  test(`in ${mode} a row with a piece of the bar holds no hint, but for a $ 0.00 alone, which leaves the hint at the left`, async ($, on) => {
    const time = owners(on, { mode: () => mode })
    await opened($, time, 'Opus 5.6 with high effort')

    for (const [isWorking, hint] of hints) {
      const asked = (columns: number) => HINT_ROW(hint, columns, { props: { isDraft: false, isWorking, hint } })
      await drawnLine($, STATUS(82 - MARGIN))
      await time.advance(100)
      expect([hint, isWorking, await drawnLine($, asked(82))]).toEqual([hint, isWorking, withZero(`${shield.padEnd(49 - label)}${SEVEN}`, label, 82)])

      await drawnLine($, STATUS(200 - MARGIN))
      await time.advance(100)
      expect([hint, isWorking, await drawnLine($, asked(200))]).toEqual([hint, isWorking, withZero(`${shield === '' ? '' : `${shield} `}${hint}`, label, 200)])
    }
  })
}

// Doofess/better-tui#55 (the owner's Q124, 2026-12-26): a moved meter stands under the context meter. The hint line
// starts after the bypass label's 27 cells.
for (const columns of [82, 78, 63]) {
  test(`at ${columns} columns the 7-day meter stands under the context meter, the shield alone before it`, async ($, on) => {
    const time = owners(on)
    await opened($, time, 'Opus 5.6 with high effort')

    const { bar, row } = await stacked($, time, columns)
    expect(bar).not.toContain('7D')
    expect(row).toMatch(/▦ 7D █{5} → 5d3h/)
    expect(row.split(/ {2,}/)[0]).toBe('⛊')
    expect(hintBlock(row, '7D') + 27).toBe(blockColumn(bar, '≡'))
  })
}

// Doofess/better-tui#61: with no colour the full and the empty blocks look the same, so the percentage stays.
test('with no colour a moved meter says in percent how full it is', async ($, on) => {
  const time = owners(on, { env: { BETTER_TUI_NERD_FONT: '0', NO_COLOR: '1' } })
  await opened($, time, 'Opus 5.6 with high effort')

  const { bar, row } = await stacked($, time, 89)
  expect(bar).toMatch(/≡ █{5} 0% {2}0\/267k {2,}◴ 8m$/)
  expect(row).toBe(withZero(`⛊${' '.repeat(21)}▦ 7D █████ 20%  → 5d3h`, 27, 89))
  expect(hintBlock(row, '7D') + 27).toBe(blockColumn(bar, '≡'))
})

/** The cells of a text as Claude Code counts them, ☷'s two among them, where `cellsOf` counts characters. */
const engineCells = (text: string) => endColumn(text) - HINT_X

/** The owner's session with a 5-hour window too, a turn's tokens and cost, an hour and a half in. */
const twoWindows = () =>
  usage({
    startedAt: NOW - 93 * 60_000,
    context: { tokens: 125_000, window: 1_000_000, percent: 12.5 },
    rateLimits: [
      // Half a minute past the whole one, so the times read the same for as long as a test runs.
      { kind: 'five_hour', percentUsed: 23, resetsAt: new Date(NOW + (130 * 60 + 30) * 1000).toISOString() },
      { kind: 'seven_day', percentUsed: 20, resetsAt: new Date(NOW + (5 * 86400 + 3 * 3600 + 30) * 1000).toISOString() },
    ],
    cost: { usd: 1.23 },
  })

/** A plan window as the engine reports it, its reset `minutes` away and half of one, as `twoWindows` has them. */
const limitAt = (kind: string, percentUsed: number, minutes: number) => ({ kind, percentUsed, resetsAt: new Date(NOW + (minutes * 60 + 30) * 1000).toISOString() })

/** The bar's colours, and those of one drawn under NO_COLOR: none. */
const BAR_INK = barInk(INK, tracks(REFERENCE))
const NO_INK = { tracks: {} } as unknown as typeof BAR_INK

/** A usage of `owners`' session as the mod gathers it for the bar: what `layout` draws. */
const gathered = (figures: ReturnType<typeof usage> & { promptCache?: ReturnType<typeof promptCache> }, effort: string | null = 'high', repo: string | null = 'Doofess/better-tui'): BarData => {
  const plan = (kind: string) => {
    const limit = figures.rateLimits.find(l => l.kind === kind)
    return limit === undefined ? undefined : { percent: limit.percentUsed, resetsAt: Date.parse(limit.resetsAt) }
  }
  const [five_hour, seven_day] = [plan('five_hour'), plan('seven_day')]
  const cache = figures.promptCache
  return {
    ...(repo === null ? {} : { repo: { kind: 'github', path: repo } }),
    branch: 'main',
    model: { id: 'claude-opus-5-5', label: 'Opus 5.6' },
    ...(effort === null ? {} : { effort }),
    tokens: figures.context.tokens,
    window: 300_000,
    limit: 267_000,
    ...(cache === undefined ? {} : { cache: { expiresAt: cache.expiresAt, ttl: (cache.ttl === '1h' ? 60 : 5) * 60_000, isWarm: cache.isWarm } }),
    plans: { ...(five_hour ? { five_hour } : {}), ...(seven_day ? { seven_day } : {}) },
    cost: figures.cost.usd,
    startedAt: figures.startedAt,
    now: NOW,
  }
}

/** A prompt cache of an hour at 62%, 37 minutes left for as long as a test runs, and one that has expired. */
const [WARM, EXPIRED] = [promptCache(37.25 * 60_000), promptCache(-1)]
/** As right after each response: 100% with 59 minutes left, and with 4 of a cache that lives 5. */
const [FULL, FULL_OF_5] = [promptCache(59.75 * 60_000), promptCache(4.99 * 60_000, '5m')]

const textOf = (spans: readonly { text: string }[]) => spans.map(span => span.text).join('')

/**
 * The two rows of a window of `columns` as the mod works them out, with no session and no drawing: the bar, the hint line
 * behind a mode label of `label` cells with `front` before the pieces (`whole`, Claude Code's own line, where there is
 * none, and with no piece that reads as `leftOut`), and the engine's grey tail after `hint`. `without` the `name`, the
 * cache meter has none to say, as before Doofess/better-tui#80; without `noIcon`, a plan meter has only its whole forms, as
 * before Doofess/better-tui#82, and is a plan meter no more: the 5-hour one need not stand left of the 7-day one, nor either
 * under blocks where another piece would. The same layout each time, its pieces less that, or these very rows where no piece
 * has it. Without the `texts` of the top row the second row has nothing to line up under, as before Doofess/better-tui#84 and
 * Doofess/better-tui#85: what has a place with none in line. `inName`, the model has one form of its name alone, 0 the whole.
 */
const laidOut = (data: BarData, set: IconSet, ink: typeof BAR_INK, columns: number) => {
  const { line, overflow: whole } = layout(data, ink, set, columns - MARGIN)
  const bar = textOf(line)
  type Rows = {
    bar: string
    rowOf: (label: number, front: string, whole?: string, leftOut?: RegExp) => string
    tailOf: (label: number, hint: string) => string
    without: (left: 'name' | 'noIcon' | 'texts') => Rows
    inName: (form: number) => Rows
  }
  const rows = (overflow: typeof whole): Rows => ({
    bar,
    rowOf: (label: number, front: string, whole = front, leftOut?: RegExp) => {
      const kept = leftOut === undefined ? overflow.pieces : overflow.pieces.filter(piece => !leftOut.test(textOf(piece.spans)))
      const pieces = placeRow({ ...overflow, pieces: kept, label }, engineCells(front), columns)
      return pieces === null ? whole : pieces.reduce((row, piece) => `${row}${' '.repeat(piece.col - engineCells(row))}${textOf(piece.spans)}`, front)
    },
    // The line starts at HINT_X, a ` · ` stands before the tail, and Claude Code draws one whole up to the window's
    // columns less 3 (the test of the tail that fills its room, below).
    tailOf: (label: number, hint: string) => fitPieces(overflow.pieces, HINT_X + label + engineCells(hint) + 3, columns - 3),
    without(left) {
      if (left === 'texts') {
        return rows({ ...overflow, blocks: overflow.blocks?.map(({ first }) => ({ first })) ?? [], texts: [] })
      }

      // A meter of whole forms alone is laid out as the cache meter is.
      const role = left === 'noIcon' ? { role: 'cache' } : {}
      return overflow.pieces.some(piece => left in piece)
        ? rows({ ...overflow, pieces: overflow.pieces.map(({ [left]: gone, ...piece }) => ({ ...piece, ...(gone === undefined ? {} : role) }) as typeof whole.pieces[number]) })
        : this
    },
    inName: form => rows({ ...overflow, pieces: overflow.pieces.map(({ shorter = [], ...piece }) => ({ ...piece, spans: [piece.spans, ...shorter][form] ?? piece.spans })) }),
  })
  return rows(whole)
}

const LINUX_MARKS = { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux' }
const LABELS = { default: 19, acceptEdits: 21, auto: 18, bypassPermissions: 27, dontAsk: 18, plan: 17 }
const COMMON = [['bypassPermissions', BYPASS], ['default', HINT]] as const
/** The figures the widths are swept with: one plan window or two, each with no cache, a warm one and an expired one. */
const FIGURES = [1, 2].flatMap(windows =>
  ([['no cache', undefined], ['a warm cache', WARM], ['an expired cache', EXPIRED]] as const).map(
    ([cached, cache]) => [windows, cached, cache, { ...(windows === 2 ? twoWindows() : oneWindow(1.23)), promptCache: cache }] as const,
  ),
)
const SETUPS = [
  ['the Symbol icons', {}, 'symbols', '⛊ ', COMMON],
  ['the Nerd Font icons', { env: { BETTER_TUI_NERD_FONT: '1' } }, 'nerd', `${SHIELD} `, COMMON],
  ["Linux's Symbol icons", LINUX_MARKS, 'linux', '♜  ', COMMON],
  ["the Symbol icons of VS Code's terminal on Windows", { env: IN_VSCODE }, 'vscodeWindows', '⛊  ', COMMON],
  ['the word labels', {}, 'words', '⛊ ', COMMON],
  ['no colour', { env: { BETTER_TUI_NERD_FONT: '0', NO_COLOR: '1' } }, 'symbols', '⛊ ', COMMON],
  ['the modes acceptEdits, auto and dontAsk', {}, 'symbols', '⛊ ', [['acceptEdits', BYPASS], ['auto', BYPASS], ['dontAsk', BYPASS]]],
  ['the mode plan, and a pill behind the default mode\'s label', {}, 'symbols', '⛊ ', [['plan', BYPASS], ['default', '1 shell · ↓ to manage']]],
] as const
/** The cells of an icon of each set's plan meters and model, with the blank ones after it. */
const ICON_CELLS = { symbols: 2, nerd: 2, linux: 3, vscodeWindows: 3, words: 2 } as const satisfies Record<IconSet, number>
/** The cells of a mode's label, what the row has of `hint` before the pieces, and the line with no piece, behind the shield `mark`. */
const drawnBehind = (mode: keyof typeof LABELS, hint: string, mark: string) => ({
  label: LABELS[mode],
  ...(hint === BYPASS ? { front: mark.trimEnd(), whole: `${mark}${BYPASS}` } : { front: hint === HINT ? '' : '1 shell', whole: hint }),
})

// The two rows of every window, one column at a time, held to the owner's rules (Doofess/better-tui#73, 2026-12-27) by the
// screen column of each cell, ☷'s two among them. The rows are `layout`'s and `placeRow`'s own, with no session and no
// drawing (`laidOut`), as a drawing at every width took the suite over a minute; the test after this one holds what a
// session draws to them. Each rule is read off the two texts alone, never worked out as the plugin places the pieces.

/** A text's cells, a two-cell character's second one empty. */
const cellTexts = (text: string) => [...text].flatMap(character => (character === '☷' ? [character, ''] : [character]))

/**
 * The whole pieces the second row may hold, never the branch (Doofess/better-tui#81): the cache meter with its name or
 * without, and with its blocks or its percentage alone; a plan meter with its blocks (with no colour, its percentage too)
 * and its time, with its icon or without, or with its percentage alone, always behind its icon, with its time or without
 * (Doofess/better-tui#82). The cache meter's percentage and its time stand a cell after its blocks and two after that, or,
 * under what the top row says after its arrow, three and one (Doofess/better-tui#85).
 */
const CACHE_PIECE = /[↻\u{F01E}] {1,2}(?:Cache )?(█{5} (?: {2})?)?(?:62|0)%( {1,2}→ 37m)?/u
const PLAN_PIECE =
  /(?:[◷⧗\u{F017}▦☷\u{F073}] {1,2})?(?:5H █{5}(?: 23%)? {1,2}→ 2h10m|7D █{5}(?: 20%)? {1,2}→ 5d3h)|[◷⧗\u{F017}▦☷\u{F073}] {1,2}(?:5H 23%(?: {1,2}→ 2h10m)?|7D 20%(?: {1,2}→ 5d3h)?)/gu
/** The same of windows past their reset with no new report: empty, and with no time. */
const RESET_PIECE = /(?:[◷⧗\u{F017}▦☷\u{F073}] {1,2})?(?:5H|7D) █{5}(?: 0%)?|[◷⧗\u{F017}▦☷\u{F073}] {1,2}(?:5H|7D) 0%/gu
const OTHER_PIECES = /\$ {1,2}\d+\.\d\d|[✻\u{F06A9}] {1,2}Opus 5\.6|[↯\u{F0E7}] {1,2}high|[◴✇\u{F0150}] {1,2}1h33m/gu

/** Of `windows` plan windows (the 7-day one alone where there is one), those with no meter in `rows`. */
const unseen = (rows: string, windows: number) => ['7D', '5H'].slice(0, windows).filter(name => !rows.includes(name))
/** Whether `rows` have the model, without which no meter is in the second row (Doofess/better-tui#84, swept below). */
const hasModel = (rows: string) => rows.includes('Opus 5.6')

/** What breaks a rule in the two rows of one window: `row` after a label of `label` cells and the row's own `front`. */
const broken = (bar: string, row: string, label: number, front: string, columns: number, isWarm: boolean | undefined, cost: number, isReset: boolean, windows: number): string[] => {
  const out: string[] = []
  const above = cellTexts(bar).slice(label)
  const end = columns - MARGIN - label
  const start = front === '' ? 0 : engineCells(front) + 2
  const cells = cellTexts(row)
  const isBlock = (col: number) => above[col] === '█'
  const blocksOn = (texts: string[]) => texts.flatMap((text, col) => (text === '█' && texts[col - 1] !== '█' ? [col] : []))
  const isBlank = (from: number, to: number, texts = cells) => texts.slice(Math.max(from, start), Math.min(to, end)).every(text => text === ' ')
  /** Whether a text of `length` cells has a place at `col`: blank there, two cells before and three after, and no block above. */
  const hasPlace = (col: number, length: number, texts = cells) =>
    col >= start && col + length <= end && isBlank(col - 2, col + length + 3, texts) && !Array.from({ length }, (_, i) => isBlock(col + i)).includes(true)
  const own = row.slice(front.length)

  // Rule 1, and 5: neither the cache meter nor the cost on the bar. No meter's icon twice.
  if (/[↻\u{F01E}$]/u.test(bar)) out.push('the cache meter or the cost on the bar')
  if (['↻\u{F01E}', '◷⧗\u{F017}', '▦☷\u{F073}'].some(icons => (`${bar}${row}`.match(new RegExp(`[${icons}]`, 'gu')) ?? []).length > 1)) out.push('an icon twice')

  // Every meter five blocks (rule 4), those of the second row right under some of the top row's (rule 2), and nothing else
  // of the plugin's under blocks (rule 3).
  if (/(?<!█)(?:█{1,4}|█{6,})(?!█)/.test(`${bar} ${row}`)) out.push('a meter not of five blocks')
  if (!blocksOn(cells).every(col => isBlock(col) && !isBlock(col - 1))) out.push('blocks not under blocks')
  if (cells.some((text, col) => col >= start && text !== ' ' && text !== '█' && isBlock(col))) out.push('a text under blocks')

  // Nothing but whole pieces, a time only after its own meter (rule 3), and nothing past the row's end.
  if (!row.startsWith(front) || !/^[ │]*$/.test(own.replace(CACHE_PIECE, '').replace(isReset ? RESET_PIECE : PLAN_PIECE, '').replace(OTHER_PIECES, ''))) out.push('something other than whole pieces')
  // With no piece the row is Claude Code's own, whatever its cells. Two blank cells after its front, or one before a piece
  // without blocks, which lines up with the top row there alone (Doofess/better-tui#84 and Doofess/better-tui#85, swept below).
  if (own !== '' && (cells.length > end || !own.startsWith(front === '' ? '' : /^ (?!(?:[^ ] {1,2})?(?:Cache |[57][HD] )?█)[^ $]/u.test(own) ? ' ' : '  '))) out.push('past the row\'s ends')

  // Rule 5: the cost under the session time, icon under icon and digit under digit, the longer of the two at the right edge.
  const clock = above.findIndex(text => /[◴✇\u{F0150}]/u.test(text))
  const dollar = cells.indexOf('$')
  const digit = (texts: string[], from: number) => texts.findIndex((text, col) => col > from && /\d/.test(text))
  if (clock >= 0 && dollar >= 0 && (clock !== dollar || digit(above, clock) !== digit(cells, dollar))) out.push('the cost not under the session time')
  if (dollar >= 0 && Math.max(cells.length, clock < 0 ? 0 : above.length) !== end) out.push('neither the cost nor the time at the right edge')

  // No piece is missing that has a place, by the cells left blank.
  const has = (texts: string[], length: number) => texts.some((_, col) => hasPlace(col, length, texts))
  const blanked = (piece: RegExp) => cellTexts(`${row.replace(piece, text => ' '.repeat(engineCells(text)))}${' '.repeat(Math.max(0, end))}`).slice(0, Math.max(0, end))
  const free = blanked(/$^/)
  const [cache, , time] = CACHE_PIECE.exec(own) ?? []
  const cacheCells = isWarm === true ? 5 : 4
  // Without its blocks it keeps the bar's order, before the plan meters that have none either.
  const plan = own.search(/[57][HD] \d/)
  const isAhead = (_: string, col: number) => plan < 0 || col < engineCells(`${front}${own.slice(0, plan)}`)
  // Beside a plan window with no meter on either row it is never drawn (Doofess/better-tui#82, swept below), nor with the
  // model on neither.
  if (isWarm !== undefined && cache === undefined && hasModel(`${bar}${row}`) && unseen(`${bar}${row}`, windows).length === 0 && has(free.map((text, col) => (isAhead(text, col) ? text : 'x')), cacheCells + 1)) out.push('no cache meter, with a place for it')
  // The two are a pair: the cost goes only where the row's own front, Claude Code's label before it, reaches its place.
  if (clock >= start && dollar < 0) out.push('a session time with no cost under it')
  if (dollar >= 0 && !row.trimEnd().endsWith(cost.toFixed(2))) out.push('another cost')

  if (isWarm === true && cache !== undefined && time === undefined) {
    const after = engineCells(`${front}${own.slice(0, own.indexOf(cache) + cache.length)}`)
    if (isBlank(after, after + 12, free) && after + 7 <= end && ![2, 3, 4, 5, 6].some(i => isBlock(after + i))) out.push('no cache time, with a place for it')
  }

  // A meter without its blocks has none free above it: no place under a meter's, were it not there itself.
  const plans = isReset
    ? ([[/[◷⧗\u{F017}] {1,2}5H (?:█{5}(?: 0%)?|0%)/u, 5, 0], [/[▦☷\u{F073}] {1,2}7D (?:█{5}(?: 0%)?|0%)/u, 5, 0]] as const)
    : ([[/[◷⧗\u{F017}] {1,2}5H[^│$]*?2h10m/u, 5, 8], [/[▦☷\u{F073}] {1,2}7D[^│$]*?5d3h/u, 5, 7]] as const)
  for (const [piece, icon, after] of [[CACHE_PIECE, 2, cacheCells - 1] as const, ...plans]) {
    const drawn = piece.exec(own)?.[0]

    if (drawn !== undefined && !drawn.includes('█')) {
      const without = blanked(piece)
      const past = after + (piece !== CACHE_PIECE && /█ \d/.test(bar) ? (isReset ? ' 0%' : ' 23% ').length : 0) // with no colour, the percentage too
      const wider = engineCells(drawn.replace('Cache ', '').split(/\d+%/)[0] ?? '') - icon // the cells after an icon of two, or ☷'s second; blocks never wait for the name's
      const isFree = blocksOn(above).some(
        col => cells[col] !== '█' && col - icon - wider >= start && col + 5 + past <= end &&
          isBlank(col - icon - wider - 2, col + 5 + past + 3, without) && !Array.from({ length: icon + wider }, (_, i) => isBlock(col - 1 - i)).includes(true) && !Array.from({ length: past }, (_, i) => isBlock(col + 5 + i)).includes(true),
      )
      if (isFree) out.push(`${drawn} with blocks free above it`)
    }
  }

  return out
}

/** The meters of a row, wherever each stands, and whether it has its blocks; the cache meter's name, which gives way to any piece, left out. */
const metersOf = (row: string) => (row.replace('Cache ', '').match(/[↻\u{F01E}] {1,2}(?:█|\d)|[57][HD] (?:█|\d)/gu) ?? []).sort().join(', ')

/** Each hint line the rows are swept behind: the label's cells, and what the row opens with, `mark` the shield and its cells. */
const frontsOf = (mark: string) =>
  [
    [LABELS.default, ''],
    [LABELS.default, '1 shell'],
    [LABELS.plan, mark.trimEnd()],
    [LABELS.dontAsk, `${mark}PR #55`],
    [LABELS.bypassPermissions, mark.trimEnd()],
    [LABELS.bypassPermissions, `${mark}1 shell · PR #55`],
  ] as const

for (const [name, , set, mark] of SETUPS.slice(0, 6)) {
  // What stands before the context meter moves every width a piece goes at: no repo and no branch, no repo, a short one, a
  // long one. The word labels are drawn after a hot reload, when no effort is known yet (the test below).
  for (const [place, repo, branch] of [['no repo and no branch', null, undefined], ['no repo', null, 'main'], ['a short repo', 'a/b', 'main'], ['a long repo', 'Doofess/better-tui', 'worktree-spec-73']] as const) {
    // `LONG`: a row is laid out behind each of six hint lines at some 400 windows, and read again for each rule.
    test(`with ${name} and ${place}, at every width the cache meter and the cost stand in the second row, blocks there under blocks, each time after its meter and the cost under the session time`, LONG, () => {
      const wrong: unknown[] = [] // checked once at the end: an expect at each width would take most of the test's time
      const met = new Set<string>()
      // Every fourth width, each set of figures one further on, as every width of each would take the test most of its 5
      // seconds: the figures, repos and icon sets between them meet them all.
      let from = 175 + SETUPS.findIndex(setup => setup[0] === name)

      for (const [windows, cost, isReset] of [[0, 0, false], [1, 123.45, false], [2, 1.23, false], [2, 1.23, true]] as const) {
        for (const cache of [undefined, WARM, EXPIRED]) {
          const figures = twoWindows()
          const rateLimits = isReset ? figures.rateLimits.map(limit => ({ ...limit, resetsAt: new Date(NOW - 60_000).toISOString() })) : figures.rateLimits
          const { branch: _, ...rest } = gathered({ ...figures, rateLimits: windows === 0 ? [] : rateLimits.slice(-windows), promptCache: cache }, set === 'words' ? null : 'high', repo)
          const data = { ...rest, ...(branch === undefined ? {} : { branch }), cost }

          from--

          for (let columns = from; columns >= 40; columns -= 4) {
            const { bar, rowOf } = laidOut(data, set, name === 'no colour' ? NO_INK : BAR_INK, columns)

            for (const [label, front] of frontsOf(mark)) {
              const row = rowOf(label, front)
              const faults = broken(bar, row, label, front, columns, cache?.isWarm, cost, isReset, windows)
              // The review of Doofess/better-tui#72: the 5-hour meter gives way after the 7-day one, on the two rows together.
              const both = `${bar}${row}`
              if (windows === 2 && both.includes('7D') && !both.includes('5H')) faults.push('the 7-day meter without the 5-hour one')
              // The ruling of 2026-12-28 (Doofess/better-tui#79): the effort stands only beside the meters the row has without it.
              if (row.includes('high')) {
                met.add('the effort')
                if (metersOf(row) !== metersOf(rowOf(label, front, front, /high/))) faults.push('the effort in the cells of a meter')
              }

              if (faults.length > 0) {
                wrong.push([columns, label, faults, bar, `${' '.repeat(label)}${row}`])
              }

              const [drawn, blocks, time] = CACHE_PIECE.exec(row) ?? []
              met.add(drawn === undefined ? 'no cache meter' : blocks === undefined ? 'the cache meter without blocks' : time === undefined ? 'the cache meter under blocks, with no time' : 'the cache meter under blocks, with its time')
              met.add(/(?:5H|7D) █/.test(row) ? 'a plan meter under blocks' : /(?:5H|7D) \d/.test(row) ? 'a plan meter without blocks' : 'no plan meter')
            }
          }
        }
      }

      expect([wrong.length, wrong.slice(0, 4)]).toEqual([0, []])
      // Each kind of row is met in some window, so the sweep has not passed by meeting none.
      expect([...met].sort()).toEqual([
        'a plan meter under blocks', 'a plan meter without blocks', 'no cache meter', 'no plan meter', 'the cache meter under blocks, with its time', 'the cache meter under blocks, with no time', 'the cache meter without blocks',
        ...(set === 'words' ? [] : ['the effort']),
      ])
    })
  }
}

// Doofess/better-tui#80 (the owner, 2026-12-28): the cache meter says its name, `↻ Cache`, in blank cells alone. With the
// word taken out each row is the one the same pieces make with no name to say, and the word is missing only where its cells
// are taken, read off the two rows' texts: another piece's or the row's own front, the two blank cells after either, or a
// place under blocks. In the engine's tail, which packs left, it is missing only where the line would be too long with it.
const CACHE_NAME = /([↻\u{F01E}] {1,2})Cache /u

for (const [name, , set, mark] of SETUPS.slice(0, 6)) {
  for (const [place, repo, branch] of [['no repo', null, 'main'], ['a long repo', 'Doofess/better-tui', 'worktree-spec-73']] as const) {
    // `LONG`: some 9,800 rows are laid out, each as drawn, before its pieces line up, and that with no name to say.
    test(`with ${name} and ${place}, at every width the cache meter says its name where the cells for it are blank, and nothing moves for it`, LONG, () => {
      const wrong: unknown[] = []
      const met = new Set<string>()
      const ink = name === 'no colour' ? NO_INK : BAR_INK

      for (const windows of [0, 1, 2]) {
        for (const cache of [WARM, EXPIRED]) {
          const figures = twoWindows()
          const data = { ...gathered({ ...figures, rateLimits: windows === 0 ? [] : figures.rateLimits.slice(-windows), promptCache: cache }, set === 'words' ? null : 'high', repo), branch }

          for (let columns = 175; columns >= 40; columns--) {
            const now = laidOut(data, set, ink, columns)
            const unlined = now.without('texts')
            const before = unlined.without('name')
            const above = cellTexts(now.bar)

            for (const [label, front] of frontsOf(mark)) {
              const [lined, row, bare] = [now.rowOf(label, front), unlined.rowOf(label, front), before.rowOf(label, front)]
              /** Whether the cells for the name are blank in a row that lacks it. */
              const hasRoomIn = (text: string) => {
                const cells = cellTexts(text)
                const icon = cells.findIndex(text => /[↻\u{F01E}]/u.test(text))
                const first = icon - 'Cache '.length
                const isTaken = first < (front === '' ? 0 : engineCells(front) + 2) || cells.slice(Math.max(0, first - 2), icon).some(text => text !== ' ')
                return icon >= 0 && !isTaken && !above.slice(label + first, label + icon).includes('█')
              }
              const [hasName, isNamed] = [CACHE_NAME.test(row), CACHE_NAME.test(lined)]

              // A separator stands wherever just its cells are blank, so the word may leave them to one (Doofess/better-tui#85).
              if (now.bar !== before.bar || row.replace(CACHE_NAME, `${' '.repeat('Cache '.length)}$1`).replaceAll('│', ' ') !== bare.replaceAll('│', ' ')) wrong.push([columns, label, 'a piece moved', row, bare])
              if (hasName !== hasRoomIn(bare)) wrong.push([columns, label, hasName ? 'the name in cells that are taken' : 'no name, with a place for it', row, bare])
              // Once the pieces line up with the top row the name is still there, and may have come with the cells they leave; it
              // goes only for a piece, a form or a time that the row in line alone has a place for.
              const saidIn = (text: string) => text.replace(CACHE_NAME, '$1').replace(/[ │]+/gu, '')
              if (!isNamed && ((hasName && saidIn(lined) === saidIn(row)) || hasRoomIn(lined))) wrong.push([columns, label, 'no name once the pieces line up, with a place for it', lined, row])
              if (/[↻\u{F01E}]/u.test(bare)) met.add(`${hasName ? 'the name' : 'no name'}, ${/[↻\u{F01E}] {1,2}█/u.test(bare) ? 'blocks' : 'no blocks'}`)
            }

            for (const hint of [UNKNOWN, `${UNKNOWN} · 1 shell`]) {
              const [tail, bare] = [now.tailOf(LABELS.bypassPermissions, hint), before.tailOf(LABELS.bypassPermissions, hint)]
              // Two cells before the line, the label's, the hint's, a ` · `, and three after the tail (the engine's limit).
              const hasRoom = /[↻\u{F01E}]/u.test(bare) && 2 + LABELS.bypassPermissions + engineCells(hint) + 3 + engineCells(bare) + 'Cache '.length <= columns - 3
              if (tail.replace(CACHE_NAME, '$1') !== bare || CACHE_NAME.test(tail) !== hasRoom) wrong.push([columns, 'the tail', tail, bare])
              if (/[↻\u{F01E}]/u.test(bare)) met.add(`${hasRoom ? 'the name' : 'no name'}, the tail`)
            }
          }
        }
      }

      expect([wrong.length, wrong.slice(0, 4)]).toEqual([0, []])
      expect([...met].sort()).toEqual(['no name, blocks', 'no name, no blocks', 'no name, the tail', 'the name, blocks', 'the name, no blocks', 'the name, the tail'])
    })
  }
}

// Doofess/better-tui#82 (the owner, 2026-12-28: "the 7D should never get hidden before the cache prompt does"): his window
// of 60 columns in a GitLab repo with a merge request's number.
test("at 60 columns beside a merge request's number the 7-day meter stands without its icon, and no cache meter in its place", async ($, on) => {
  const seven = { kind: 'seven_day', percentUsed: 35, resetsAt: new Date(NOW + (75 * 3600 + 30) * 1000).toISOString() }
  const figures = { ...usage({ startedAt: NOW - 20_000, context: { tokens: 34_000, window: 1_000_000, percent: 3.4 }, rateLimits: [seven], cost: { usd: 0.05 } }), promptCache: promptCache(59.5 * 60_000) }
  const time = owners(on, {
    usage: () => figures, breakdown: () => breakdown(400_000, 367_000), mode: () => 'dontAsk', env: { BETTER_TUI_NERD_FONT: '1' },
    vcs: () => copy('https://gitlab.com/Doofess/better-tui.git', 'mr-test'),
  })
  await opened($, time, 'Opus 5.6 with high effort')

  const { bar, row } = await stacked($, time, 60, `${BYPASS} · MR !1`)
  expect(bar).toBe('\u{F296} │ \u{E0A0} mr-test │ \u{F06A9} Opus 5.6 │ \u{F1C0} █████ → 34k/367k   \u{F0150} 0m')
  // The number is a link, whose text here has its address before it.
  expect(row.replace(/https:\S+(?=!1)/, '')).toBe(`${SHIELD} MR !1   7D █████ → 3d3h       $ 0.05`)
})

// The same repo with both plan windows, narrower and narrower: the shorter forms of each meter, and what the cache meter has
// left.
for (const [columns, row] of [
  // Both stand whole, the 7-day one under the blocks, a blank cell after the 5-hour one: no icon goes for a separator (the
  // review of pull request 78).
  [77, '⛊ MR !1  ◷ 5H 23% → 2h10m ▦ 7D █████ → 3d3h      $ 0.05'],
  // The cache meter lines up with the effort, a blank cell before the 5-hour one (Doofess/better-tui#85).
  [76, '⛊ MR !1    ↻ 99% ◷ 5H █████ → 2h10m  ▦ 7D 35% │ $ 0.05'],
  // The 5-hour one gives up its time too, where the 7-day one has no place beside it otherwise.
  [73, '⛊ MR !1    ◷ 5H 23%         ▦ 7D 35% → 3d3h  $ 0.05'],
  [67, '⛊ MR !1   ◷ 5H 23%         ▦ 7D 35%    $ 0.05'],
] as const) {
  test(`at ${columns} columns with both plan windows both stand, in a shorter form, and the cache meter has only what is left`, async ($, on) => {
    const figures = { ...usage({ startedAt: NOW - 20_000, context: { tokens: 34_000, window: 1_000_000, percent: 3.4 }, rateLimits: [limitAt('five_hour', 23, 130), limitAt('seven_day', 35, 75 * 60)], cost: { usd: 0.05 } }), promptCache: promptCache(59.5 * 60_000) }
    const time = owners(on, { usage: () => figures, breakdown: () => breakdown(400_000, 367_000), mode: () => 'dontAsk', vcs: () => copy('https://gitlab.com/Doofess/better-tui.git', 'mr-test') })
    await opened($, time, 'Opus 5.6 with high effort')

    expect((await stacked($, time, columns, `${BYPASS} · MR !1`)).row.replace(/https:\S+(?=!1)/, '')).toBe(row)
  })
}

// And where the branch has the top row's room (Doofess/better-tui#81), the model none on either: no meter is in the second
// row (Doofess/better-tui#84), though the 7-day one would fit at 43 columns, at its shortest, and the cache meter's
// percentage alone at 42.
for (const [columns, bar, row] of [
  [43, 'Git │ ☍ main │ ≡ █████ → 39k     ◴ 10m', `${'⛊'.padEnd(43 - MARGIN - 18 - 6)}$ 0.42`],
  [42, 'Git │ ☍ main │ ≡ █████ → 39k    ◴ 10m', `${'⛊'.padEnd(42 - MARGIN - 18 - 6)}$ 0.42`],
  [40, 'Git │ ☍ main │ ≡ █████ → 39k  ◴ 10m', `${'⛊'.padEnd(40 - MARGIN - 18 - 6)}$ 0.42`],
] as const) {
  test(`at ${columns} columns neither the 7-day meter nor the cache meter stands in for the model, which has no room`, async ($, on) => {
    const seven = { kind: 'seven_day', percentUsed: 35, resetsAt: new Date(NOW + (86 * 3600 + 30) * 1000).toISOString() }
    const figures = { ...usage({ startedAt: NOW - 605_000, context: { tokens: 39_000, window: 1_000_000, percent: 3.9 }, rateLimits: [seven], cost: { usd: 0.42 } }), promptCache: WARM }
    const time = owners(on, { usage: () => figures, breakdown: () => breakdown(400_000, 367_000), mode: () => 'dontAsk' })
    await opened($, time, 'Opus 5.6')

    expect(await stacked($, time, columns)).toEqual({ bar, row })
  })
}

// The same at every width: no cache meter while a plan meter that is reported is on neither row; where the whole forms of
// before draw every plan meter, the rows they make; and no plan meter missing, or short of its time, that has a place, read
// off the two rows' cells. The engine's grey tail, which has no blocks, is held to the first of these alone.
const PLAN_ICONS = { '5H': '[◷⧗\u{F017}]', '7D': '[▦☷\u{F073}]' }

for (const [name, , set, mark] of SETUPS.slice(0, 6)) {
  for (const [place, repo, branch] of [['no repo', null, 'main'], ['a GitLab repo', 'a/b', 'mr-test'], ['a long repo', 'Doofess/better-tui', 'worktree-spec-73']] as const) {
    // `LONG`: a row is laid out behind each of seven hint lines at some 600 windows, and again in the whole forms alone.
    test(`with ${name} and ${place}, at no width does the cache meter stand while a plan meter is on neither row`, LONG, () => {
      const wrong: unknown[] = []
      const met = new Set<string>()
      const ink = name === 'no colour' ? NO_INK : BAR_INK
      const icon = ICON_CELLS[set]

      for (const [windows, isReset, cache] of [[1, false, WARM], [2, false, WARM], [2, false, EXPIRED], [2, true, WARM]] as const) {
        const figures = twoWindows()
        const rateLimits = figures.rateLimits.slice(-windows).map(limit => (isReset ? { ...limit, resetsAt: new Date(NOW - 60_000).toISOString() } : limit))
        const gatheredData = gathered({ ...figures, rateLimits, promptCache: cache }, set === 'words' ? null : 'high', repo)
        const data: BarData = { ...gatheredData, ...(repo === 'a/b' ? { repo: { kind: 'gitlab', path: repo } } : {}), branch }

        // Down to a window narrower than a label and the row's front, past where the context meter gives up its figures.
        for (let columns = 175; columns >= 24; columns--) {
          const now = laidOut(data, set, ink, columns)
          const before = now.without('texts').without('noIcon')

          for (const [label, front] of [...frontsOf(mark), [LABELS.dontAsk, `${mark}MR !1`]] as const) {
            const row = now.rowOf(label, front)
            const whole = before.rowOf(label, front)
            const missing = unseen(`${now.bar}${row}`, windows)
            const faults: string[] = []
            if (missing.length > 0 && /[↻\u{F01E}]/u.test(row)) faults.push('a cache meter beside a missing plan meter')
            // The 7-day meter may go where those forms have a place for it left of the 5-hour one alone (Doofess/better-tui#85).
            const isSwapped = whole.includes('5H') && whole.includes('7D') && whole.indexOf('7D') < whole.indexOf('5H')
            if (unseen(`${now.bar}${whole}`, windows).length === 0 && missing.length > 0 && !isSwapped) faults.push(`a plan meter missing that the whole forms have, ${whole}`)

            const above = cellTexts(now.bar).slice(label)
            const [start, end] = [front === '' ? 0 : engineCells(front) + 2, columns - MARGIN - label]
            const isUnder = (col: number, length: number) => above.slice(Math.max(0, col), Math.max(0, col + length)).includes('█')
            /** The row's cells once `gone` is taken off it, worked out once for all the columns looked at. */
            const without = (gone: RegExp) => cellTexts(`${front}${row.slice(front.length).replace(gone, text => ' '.repeat(engineCells(text))).replaceAll('│', ' ')}`.padEnd(200))
            /** Whether `rest` has `length` blank cells from `col` on, and a separator's to the pieces at either side. */
            const isBlank = (col: number, length: number, rest: string[]) =>
              col >= start && col + length <= end && rest.slice(Math.max(start, col - 3), Math.min(end, col + length + 3)).every(text => text === ' ')
            const hasPlace = (length: number, gone: RegExp) => {
              const rest = without(gone)
              return above.concat(Array(Math.max(0, end)).fill('')).some((_, col) => !isUnder(col, length) && isBlank(col, length, rest))
            }
            /** Whether a meter without its icon has free blocks above it: its name in the three cells before them, and its time after. */
            const hasBlocks = (time: string, gone: RegExp) => {
              const rest = without(gone)
              const after = `${ink === NO_INK ? (isReset ? ' 0%' : ' 20% ') : ''}${isReset ? '' : ` ${time}`}`.length
              return above.some((text, col) => text === '█' && above[col - 1] !== '█' && isBlank(col - 3, 3 + 5 + after, rest) && !isUnder(col - 3, 3) && !isUnder(col + 5, after))
            }
            const smallest = icon + (isReset ? '5H 0%' : '5H 23%').length
            const EFFORT = /[↯\u{F0E7}] {1,2}high/u

            // The 7-day meter waits for the 5-hour one, so a place counts for the first that is missing, and both for the model.
            if (missing.length > 0 && hasModel(`${now.bar}${row}`)) {
              if (hasPlace(smallest, EFFORT) || hasBlocks(missing.includes('5H') ? '→ 2h10m' : '→ 5d3h', EFFORT)) faults.push('a plan meter missing, with a place for it')
              // The 5-hour one gives up what it has beyond its shortest form for the 7-day one.
              const FIVE = /(?:[◷⧗\u{F017}] {1,2})?5H (?:█{5}(?: \d+%)?|\d+%)(?: {1,2}→ 2h10m)?|[↯\u{F0E7}] {1,2}high/gu
              if (row.includes('5H') && hasPlace(smallest + 3 + smallest, FIVE)) faults.push('the 7-day meter missing, with a place for both at their shortest')
              met.add('a plan meter missing')
            }

            for (const [plan, time] of [['5H', '→ 2h10m'], ['7D', '→ 5d3h']] as const) {
              const drawn = new RegExp(`(${PLAN_ICONS[plan]} {1,2})?${plan} (█)?[^│$]*?(?=  |$| │)`, 'u').exec(row)

              if (drawn === null || isReset) {
                continue
              }

              if (drawn[1] === undefined) met.add('a plan meter without its icon')

              if (drawn[2] === undefined && !new RegExp(`${plan} \\d+% {1,2}→`).test(row)) {
                met.add('a plan meter without its time')
                const own = new RegExp(`${PLAN_ICONS[plan]} {1,2}${plan} \\d+%`, 'u')
                if (hasPlace(smallest + time.length + 1 + (ink === NO_INK ? 1 : 0), own) || hasBlocks(time, own)) faults.push(`the ${plan} meter without its time, with a place for it`)
              }
            }

            if (/[↻\u{F01E}]/u.test(row)) met.add('the cache meter')
            if (faults.length > 0) wrong.push([columns, label, faults, now.bar, `${' '.repeat(label)}${row}`])
          }

          const tail = now.tailOf(LABELS.bypassPermissions, UNKNOWN)
          if (unseen(`${now.bar}${tail}`, windows).length > 0) {
            met.add('a plan meter missing, the tail')
            if (/[↻\u{F01E}]/u.test(tail)) wrong.push([columns, 'the tail', now.bar, tail])
          }
        }
      }

      expect([wrong.length, wrong.slice(0, 4)]).toEqual([0, []])
      expect([...met].sort()).toEqual(['a plan meter missing', 'a plan meter missing, the tail', 'a plan meter without its icon', 'a plan meter without its time', 'the cache meter'])
    })
  }
}

// Doofess/better-tui#84 (the owner, 2026-12-29) at every width: with a known model on neither row, neither the effort nor a
// meter is in the second row, or in the engine's grey tail; and a model in the second row has its name under the first cell
// of the context meter's amount wherever the cells for it are blank, every other piece where it is without that. Read off the
// two rows' texts: the model needs one blank cell after what stands before it, a label, a pill or a badge too, one before the
// piece after it (Doofess/better-tui#85), the cost too, and no blocks above it, and with those it is never missing. With the
// model on the bar neither rule has a say, so the second row is laid out only where it is not.
const MODEL = /[✻\u{F06A9}] {1,2}Opus 5\.6/u
const STAND_IN = /high|5H|7D|[↻\u{F01E}]/u

for (const [name, , set, mark] of SETUPS.slice(0, 6)) {
  for (const [place, repo, branch] of [
    ['no repo', null, 'main'], ['no repo and a long branch', null, LONG_BRANCH], ['a GitLab repo', 'a/b', 'mr-test'],
    ['a long repo', 'Doofess/better-tui', 'main'], ['a long repo and a long branch', 'Doofess/better-tui', 'worktree-spec-73'],
  ] as const) {
    test(`with ${name} and ${place}, at every width nothing stands in for a missing model, and one in the second row stands under the context meter's amount where the cells are blank`, () => {
      const wrong: unknown[] = []
      const met = new Set<string>()
      const ink = name === 'no colour' ? NO_INK : BAR_INK
      const icon = ICON_CELLS[set]

      for (const windows of [0, 1, 2]) {
        for (const tokens of [35_000, 125_000]) {
          const figures = twoWindows()
          const gatheredData = gathered({ ...figures, context: { ...figures.context, tokens }, rateLimits: windows === 0 ? [] : figures.rateLimits.slice(-windows), promptCache: WARM }, 'high', repo)
          const data: BarData = { ...gatheredData, ...(repo === 'a/b' ? { repo: { kind: 'gitlab', path: repo } } : {}), branch }

          for (let columns = 175; columns >= 24; columns--) {
            const now = laidOut(data, set, ink, columns)

            if (hasModel(now.bar)) {
              continue
            }

            const before = now.without('texts')
            const above = cellTexts(now.bar)
            // The amount's first digit comes after the blocks (with no colour their percentage too) and what joins the two.
            const joined = /█{5}(?: \d+%)?(?: → | {2})(?=\d)/.exec(now.bar)
            const amount = joined === null ? undefined : engineCells(now.bar.slice(0, joined.index + joined[0].length))
            const tail = now.tailOf(LABELS.bypassPermissions, UNKNOWN)
            if (!hasModel(tail) && STAND_IN.test(tail)) wrong.push([columns, 'the tail', tail])
            if (!hasModel(tail)) met.add('the tail without the model')

            // A badge with no shield before it, as with nothing to cycle on the line.
            for (const [label, front] of [...frontsOf(mark), [LABELS.dontAsk, 'MR !1']] as const) {
              const [row, plain] = [now.rowOf(label, front), before.rowOf(label, front)]
              const [drawn] = MODEL.exec(row) ?? []
              const faults: string[] = []
              /** A row's cells with neither the model nor a separator. */
              const rest = (text: string) => cellTexts(text.replace(MODEL, piece => ' '.repeat(engineCells(piece))).replaceAll('│', ' ').padEnd(columns))
              const others = rest(hasModel(plain) ? row : plain)
              const [start, end] = [front === '' ? 0 : engineCells(front) + 1, columns - MARGIN - label]
              const to = amount === undefined ? undefined : amount - label - icon
              const cells = icon + 'Opus 5.6'.length
              const isFree =
                to !== undefined && to >= start && to + cells <= end && others.slice(Math.max(start, to - 1), Math.min(end, to + cells + 1)).every(text => text === ' ') &&
                !above.slice(label + to, label + to + cells).includes('█')
              // The other pieces may line up too, and more come in for it (Doofess/better-tui#85, swept below).
              const piecesOf = (text: string) => rest(text).join('').trim().replace(/ +/g, ' ')
              const isAlike = piecesOf(row) === piecesOf(plain)
              if (row.includes('high') && !/Opus 5\.6.*high/u.test(row)) faults.push('the effort before the model')

              if (drawn === undefined) {
                if (STAND_IN.test(row)) faults.push('a piece in the place of a missing model')
                if (hasModel(plain) || isFree) faults.push('no model, with a place for it')
                met.add('no model')
              } else {
                const at = engineCells(row.slice(0, row.indexOf(drawn)))
                if (isFree ? at !== to : hasModel(plain) && isAlike && at !== engineCells(plain.slice(0, plain.indexOf(drawn)))) faults.push(isFree ? 'the model not under the amount' : 'the model moved to cells that are not blank')
                // A separator only where it just fills the cells to the next piece.
                const gap = rest(row).slice(at + cells).findIndex(text => text !== ' ')
                if ((cellTexts(row).slice(at + cells, at + cells + Math.max(0, gap)).includes('│')) !== (gap === 3)) faults.push('a separator out of place')
                met.add(isFree ? 'the model under the amount' : 'the model where it has room')
              }

              if (faults.length > 0) wrong.push([columns, label, faults, now.bar, `${' '.repeat(label)}${row}`, `${' '.repeat(label)}${plain}`])
            }
          }
        }
      }

      expect([wrong.length, wrong.slice(0, 4)]).toEqual([0, []])
      // Each rule has had a say in some window. With no repo and a short branch the amount stands too far left for a model.
      const kinds = ['no model', 'the tail without the model', ...(repo === null && branch === 'main' ? ['the model where it has room'] : ['the model under the amount'])]
      expect(kinds.filter(kind => !met.has(kind))).toEqual([])
    })
  }
}

// Doofess/better-tui#85 (the owner, 2026-12-29) at every width, read off the two rows' texts: the 5-hour meter left of the
// 7-day one; the place under the context meter's blocks empty only where no plan meter fits there, by the cells it would
// take beside the other at its shortest, or where one keeps its icon under other blocks; the cache meter there only where
// that costs no plan meter its blocks, or with one window; no plan meter missing with two cells to spare before the cost,
// and a separator's there wherever that costs none; each piece lined up with the top row, or no free place where it could
// be; and nothing lost for that.
const TOP_ICONS = /(?:[☍\u{E0A0}✻\u{F06A9}↯\u{F0E7}◷⧗\u{F017}▦☷\u{F073}] {1,2}|→ {0,2}|\d% {2})(?=[^ →█])/gu
/** The pieces of a second row by name, those without blocks that line up first; one pattern, as a row is read for each case. */
const PIECE_KINDS = [
  ['the 5-hour meter', '[◷⧗\\u{F017}] {1,2}5H \\d+%(?: {1,2}→ 2h10m)?'],
  ['the 7-day meter', '[▦☷\\u{F073}] {1,2}7D \\d+%(?: {1,2}→ 5d3h)?'],
  ['the cache meter', '[↻\\u{F01E}] {1,2}(?:Cache )?\\d+%(?: {2}→ \\d+m)?'],
  ['the model', '[✻\\u{F06A9}] {1,2}Opus 5\\.6'],
  ['the effort', '[↯\\u{F0E7}] {1,2}high'],
  ['the cost', '\\$ {1,2}\\d+\\.\\d\\d'],
  ['the session time', '[◴✇\\u{F0150}] {1,2}1h33m'],
  ['blocks', '(?:[↻\\u{F01E}◷⧗\\u{F017}▦☷\\u{F073}] {1,2})?(?:Cache |[57][HD] )?█{5}(?: {1,3}\\d+%)?(?: {1,2}→ [\\dhdm]+)?'],
] as const
const LINING = 5
const ANY_PIECE = new RegExp(PIECE_KINDS.map(([, piece]) => `(${piece})`).join('|'), 'gu')
const CACHE_ICON = /[↻\u{F01E}]/u

/** Every piece of a second row from left to right, with its cells; one that `mayLine` up has its text at the column `said`. */
const piecesIn = (row: string) =>
  [...row.matchAll(ANY_PIECE)].map(({ 0: text, index, ...groups }) => {
    const kind = PIECE_KINDS.findIndex((_, i) => (groups as Record<number, string | undefined>)[i + 1] !== undefined)
    const col = engineCells(row.slice(0, index))
    const icon = engineCells(/^[^ ] {1,2}/u.exec(text)?.[0] ?? '')
    return { name: PIECE_KINDS[kind]?.[0], text, col, icon, said: col + icon, to: col + engineCells(text), mayLine: kind < LINING }
  })

/** What the pieces of a second row say, counted, the most important first (the owner's orders of importance). */
const worthOf = (pieces: { text: string }[]) =>
  [MODEL, /5H/, /7D/, /[57][HD] █/, /[57][HD].*→/, /[◷⧗\u{F017}▦☷\u{F073}]/u, CACHE_ICON, /high/, /[↻\u{F01E}].*→/u, /Cache/].map(said => pieces.filter(({ text }) => said.test(text)).length)

/**
 * Whether one more piece, `cells` wide, has a place among `others`: at one of the columns `inLine` with one blank cell on
 * either side, or at any with a separator's, but for one before a piece in line, two after blocks or the row's front and
 * `beforeCost`. It keeps the bar's order among the pieces without blocks, by `kind`: 2 the cache meter, 1 a plan meter, both
 * left of the model and the effort; and the 5-hour meter stands left of the 7-day one, wherever each has its blocks.
 */
const hasPlaceBeside = (
  others: (ReturnType<typeof piecesIn>[number] & { isLined: boolean })[], inLine: number[],
  { kind, cells, beforeCost, after, end, isUnder }: { kind: number; cells: number; beforeCost: number; after: number; end: number; isUnder: (col: number, to: number) => boolean },
) => {
  const kindOf = ({ name, text }: { name: string | undefined; text: string }) =>
    kind === 1 && text.includes('5H') ? 2 : kind === 1 && text.includes('7D') ? 0 : name === 'the model' || name === 'the effort' ? 0 : name === 'the cache meter' ? 2 : name?.endsWith('-day meter') || name?.endsWith('-hour meter') ? 1 : undefined

  // Between the last piece that stands before it and the first that stands after it.
  for (let at = 0; at <= others.length; at++) {
    if (others.some((piece, i) => { const other = kindOf(piece); return other !== undefined && (i < at ? other < kind : other > kind) })) continue

    const [prior, next] = [others[at - 1], others[at]]
    const placeAt = (isLined: boolean) => ({
      from: prior === undefined ? (after === 0 ? 0 : after + (isLined ? 1 : 2)) : prior.to + (isLined || prior.isLined ? 1 : prior.name === 'blocks' ? 2 : 3),
      to: (next === undefined ? end : next.col - (isLined || next.isLined ? 1 : next.name === 'the cost' ? beforeCost : 3)) - cells,
    })
    const [lined, loose] = [placeAt(true), placeAt(false)]
    if (inLine.some(col => col >= lined.from && col <= lined.to && !isUnder(col, col + cells))) return true
    for (let col = loose.from; col <= loose.to; col++) if (!isUnder(col, col + cells)) return true
  }

  return false
}

for (const [name, , set, mark] of SETUPS.slice(0, 6)) {
  for (const [place, repo, branch] of [
    ['no repo', null, 'main'], ['no repo and a long branch', null, LONG_BRANCH], ['a GitLab repo', 'a/b', 'mr-test'],
    ['a long repo', 'Doofess/better-tui', 'main'], ['a long repo and a long branch', 'Doofess/better-tui', 'worktree-spec-73'],
  ] as const) {
    // `LONG`: some 10,600 rows are laid out, each as drawn and before its pieces line up.
    test(`with ${name} and ${place}, at every width the second row lines up with the first, the 5-hour meter left of the 7-day one`, LONG, () => {
      const wrong: unknown[] = []
      const met = new Set<string>()
      const ink = name === 'no colour' ? NO_INK : BAR_INK
      const icon = ICON_CELLS[set]

      for (const [windows, cache] of [[0, undefined], [0, FULL], [1, undefined], [1, WARM], [1, FULL], [1, EXPIRED], [2, undefined], [2, WARM], [2, FULL], [2, FULL_OF_5]] as const) {
        const figures = twoWindows()
        const gatheredData = gathered({ ...figures, rateLimits: windows === 0 ? [] : figures.rateLimits.slice(-windows), promptCache: cache }, 'high', repo)
        const data: BarData = { ...gatheredData, ...(repo === 'a/b' ? { repo: { kind: 'gitlab', path: repo } } : {}), branch }

        for (let columns = 175; columns >= 24; columns--) {
          const now = laidOut(data, set, ink, columns)
          const unlined = now.without('texts')
          const onBar = cellTexts(now.bar)
          const textsOnBar = [...now.bar.matchAll(TOP_ICONS)].map(({ 0: text, index }) => engineCells(now.bar.slice(0, index + text.length)))

          for (const [label, front] of [...frontsOf(mark), [LABELS.dontAsk, `${mark}MR !1`]] as const) {
            const row = now.rowOf(label, front)
            const plain = unlined.rowOf(label, front)
            const faults: string[] = []
            const [above, cells] = [onBar.slice(label), cellTexts(row)]
            const [start, end] = [front === '' ? 0 : engineCells(front), columns - MARGIN - label]
            const isUnder = (col: number, to: number) => {
              for (let at = Math.max(0, col); at < to; at++) if (above[at] === '█') return true
              return false
            }
            const texts = textsOnBar.map(text => text - label)
            const pieces = piecesIn(row).map(piece => ({ ...piece, isLined: piece.mayLine && texts.includes(piece.said) }))
            // As the row was before anything lined up.
            const unmoved = piecesIn(plain)
            const [five, seven] = ['5H', '7D'].map(window => pieces.find(({ text }) => text.includes(window)))
            const cached = pieces.find(({ text }) => CACHE_ICON.test(text))

            if (five !== undefined && seven !== undefined) {
              met.add('two plan meters')
              if (five.col > seven.col) faults.push('the 5-hour meter right of the 7-day one')
            }

            // The place under the context meter's blocks, and what stands in it.
            const first = above.findIndex((text, col) => text === '█' && above[col - 1] !== '█')
            const isEmpty = cells[first] !== '█'
            const cost = pieces.find(piece => piece.name === 'the cost')
            const last = cost === undefined ? end + 3 : cost.col
            const past = (time: string) => 5 + `${ink === NO_INK ? ' 20%  ' : ' '}${time}`.length
            const least = icon + '5H 23%'.length
            const after = start === 0 ? 0 : start + 2
            const isIn = (from: number, to: number, own = first) => from >= after && to <= last && !isUnder(from, own) && !isUnder(own + 5, to)
            /** Whether a plan meter at its shortest has a place in line with the top row between the two columns. */
            const hasLinedBetween = (from: number, to: number) => texts.some(text => text - icon >= from && text - icon + least <= to && !isUnder(text - icon, text - icon + least))

            if (first >= 0 && now.bar.includes('Opus') && (five !== undefined || seven !== undefined)) {
              const [fives, sevens] = [first + past('→ 2h10m'), first + past('→ 5d3h')]
              // One alone may stand under other blocks to keep its icon, which it never lacks where they leave it that.
              const alone = five === undefined ? seven : seven === undefined ? five : undefined
              const isWhole = alone?.name === 'blocks' && alone.icon > 0
              const ownPast = past(five === undefined ? '→ 5d3h' : '→ 2h10m')
              const fits = alone !== undefined
                ? isIn(first - 3 - (isWhole ? icon : 0), first + ownPast + 2)
                : isIn(first - 3, fives + 3 + least + 3) || (first - 3 >= after + least + 3 && isIn(first - 3, sevens + 2)) ||
                  // Or the other in line with the top row, one blank cell on either side.
                  (isIn(first - 3, sevens + 2) && hasLinedBetween(start === 0 ? 0 : start + 1, first - 4)) || (isIn(first - 3, fives) && hasLinedBetween(fives + 1, last - 1))
              if (windows === 2 && alone !== undefined && !isWhole && !hasModel(row)) {
                const hasPlace = above.some((text, col) => text === '█' && above[col - 1] !== '█' && isIn(col - icon - 3, col + ownPast + 2, col))
                if (hasPlace) faults.push('a plan meter without its icon or its blocks, with a place for both')
              }
              if (isWhole && isEmpty && isIn(first - 3, first + ownPast + 2)) met.add('a plan meter with its icon under other blocks')
              if (isEmpty && fits) faults.push('no plan meter under the context meter, with a place for one')
              if (isEmpty) met.add('the place under the context meter empty')
              const isPlanUnder = (text: string) => /[57][HD] █/.test(text)
              if (windows === 2 && cached !== undefined && !isPlanUnder(row) && isPlanUnder(now.rowOf(label, front, front, CACHE_ICON))) faults.push('the cache meter costs a plan meter its blocks')
              if (windows === 1 && cached?.text.includes('█') && seven !== undefined) {
                met.add('one plan meter beside the cache meter')
                // Left of the cache meter's icon and of what stands left of that, a separator's cells between, before any lined up.
                const beside = unmoved.find(({ to, name }) => to < first && (name === 'the model' || name === 'the effort'))
                const least = Math.min(first - icon, beside?.col ?? first) - 3 - (seven.to - seven.col)
                if (seven.col > cached.col && least >= after) faults.push('the plan meter right of the cache meter, with a place left of it')
              }
            }

            // Before any lines up, a piece has a separator's three cells before the cost, or two where a plan meter would else
            // be on neither row; and none is, with a place there at its shortest.
            const paid = unmoved.findIndex(({ name }) => name === 'the cost')
            const stackedAt = unmoved.findLastIndex(({ name }, at) => at < paid && name === 'blocks')
            const loose = unmoved.slice(stackedAt + 1, Math.max(0, paid)).filter(({ name }) => name !== 'the effort')
            const [anchor, limit] = [unmoved[stackedAt], unmoved[paid]?.col ?? 0]
            /** Whether pieces of these `widths` have a place after the last blocks, `gap` cells before the cost. */
            const hasPlaces = (widths: number[], gap: number) => {
              let to = limit - gap
              for (const width of widths.toReversed()) {
                while (to - width >= 0 && isUnder(to - width, to)) to--
                to -= width + 3
              }
              return to + 3 >= (anchor === undefined ? after : anchor.to + 2)
            }
            const widths = loose.map(({ col, to }) => to - col)
            if (paid > 0 && hasModel(`${now.bar}${row}`) && unseen(`${now.bar}${row}`, windows).length > 0) {
              const at = loose.findIndex(({ name }) => name === 'the model')
              if (hasPlaces(widths.toSpliced(at < 0 ? widths.length : at, 0, least), 2)) faults.push('a plan meter missing, with a place two cells before the cost')
            }
            // The model, the most important piece, has a place wherever a plan meter would (the review of pull request 78).
            if (!hasModel(`${now.bar}${row}`)) {
              met.add('the model missing')
              if (hasPlaces([icon + 'Opus 5.6'.length], 2)) faults.push('the model missing, with a place two cells before the cost')
            }
            if (loose.length > 0 && (unmoved[paid - 1]?.to ?? 0) === limit - 2) {
              met.add('two cells before the cost')
              if (five === undefined && seven === undefined && !hasModel(row)) faults.push('two cells before the cost for neither a plan meter nor the model')
              if (hasPlaces(widths, 3)) faults.push('two cells before the cost, with room for a separator')
            }

            // With the model in this row, a few windows in all, nor is there one beside it, on either side of the model.
            const model = pieces.find(({ name }) => name === 'the model')
            if (first >= 0 && model !== undefined && isEmpty && (five !== undefined || seven !== undefined)) {
              const [from, to] = [first - 3, first + past(windows === 1 || five === undefined ? '→ 5d3h' : '→ 2h10m')]
              const modelCells = model.to - model.col
              if (isIn(from, to + 2) && (from - 1 - modelCells >= after || to + 2 + modelCells + 2 <= last)) faults.push('no plan meter under the context meter beside the model, with a place for one')
            }

            // Every piece lined up, or nowhere to: one blank cell is enough between any two pieces, and after the row's front.
            for (const [i, piece] of pieces.entries()) {
              const [before, next] = [pieces[i - 1]?.to ?? start, pieces[i + 1]]
              const isFree = (from: number, to: number) => from >= (before === 0 ? 0 : before + 1) && to <= (next === undefined ? end : next.col - 1) && !isUnder(from, to)

              if (piece.name === 'blocks' && piece === cached) {
                const [, blank = '', percent = '', gap = '', left = ''] = /█( +)(\d+%)(?:( *)(→ \d+m))?/.exec(piece.text) ?? []
                const at = piece.to - `${percent}${gap}${left}`.length
                const said = /█ → (?=\d)/.test(now.bar) ? texts.find(text => text > at - blank.length) : undefined
                const wider = piece.to + 2 - (gap === '' ? 0 : 1)
                if (ink !== NO_INK && said !== undefined && said - at + blank.length === 3) {
                  if (blank.length === 3 ? at !== said || gap.length > 1 : isFree(piece.to, wider)) faults.push('the percentage not under the amount')
                  met.add(blank.length === 3 ? `${percent} ${left} lined up` : 'the percentage with no room to')
                } else if (blank.length !== 1) faults.push('a percentage away from its blocks')
              }

              // A separator stands wherever just its cells are between two pieces, and nowhere else.
              const between = next === undefined ? '' : cells.slice(piece.to, next.col).join('')
              if (between !== (between.length === 3 ? ' │ ' : ' '.repeat(between.length))) faults.push('a separator out of place')
              if (piece.name !== 'blocks' && isUnder(piece.col, piece.to)) faults.push('a text under blocks')
              // The cost and a session time in this row line up under no text, so one blank cell is enough only after a piece that
              // does, the cache meter's percentage too.
              const isAfterLined = pieces[i - 1]?.isLined || (cached !== undefined && pieces[i - 1] === cached)
              if ((piece.name === 'the cost' || piece.name === 'the session time') && before > 0 && piece.col - before < (isAfterLined ? 1 : 2)) faults.push(`${piece.name} a cell from what does not line up`)

              if (!piece.mayLine) continue

              const places = texts.map(text => text - piece.icon).filter(col => isFree(col, col + piece.to - piece.col))
              if (!piece.isLined && places.length > 0) faults.push(`${piece.name} not lined up, with a place for it`)
              if (piece.isLined) {
                met.add(`${piece.name} lined up`)
                const was = unmoved.find(other => other.text === piece.text)?.col ?? piece.col
                if (places.some(col => Math.abs(col - was) < Math.abs(piece.col - was))) faults.push(`${piece.name} not at the nearest place`)
              }
            }

            // Lined up, the row says no less: what it lacks of the row before, it lacks for something more important.
            const [says, said] = [worthOf(pieces), worthOf(unmoved)]
            const differs = says.findIndex((count, i) => count !== said[i])
            if (differs >= 0 && (says[differs] as number) < (said[differs] as number)) faults.push(`something lost, ${plain}`)
            if (differs >= 0) met.add('more in line than before')

            // The rule itself (the review of pull request 78): no plan meter is missing, nor the cache meter or its time, while the
            // lined-up row has the cells for it, those of a less important piece and of the cache meter's name counted as blank.
            const [percent, left] = cache === EXPIRED ? ['0%', ''] : cache === WARM ? ['62%', '  → 37m'] : cache === FULL ? ['100%', '  → 59m'] : ['100%', '  → 4m']
            const both = `${now.bar}${row}`
            const lacked = !hasModel(both) ? undefined
              : unseen(both, windows).length > 0 ? { what: 'a plan meter', kind: 1, cells: least, beforeCost: 2 }
              : cache === undefined || cached?.text.includes('█') || cached?.text.includes('→') || (cached !== undefined && left === '') ? undefined
              : cached === undefined ? { what: 'the cache meter', kind: 2, cells: icon + percent.length, beforeCost: 3 }
              : { what: 'the time of the cache meter', kind: 2, cells: icon + percent.length + left.length, beforeCost: 3 }

            if (lacked !== undefined) {
              const { what, kind, cells, beforeCost } = lacked
              const others = pieces.filter(piece => piece !== cached && (piece.name !== 'the effort' || what.includes('time')))
              met.add(`${what} missing`)
              if (hasPlaceBeside(others, texts.map(text => text - icon), { kind, cells, beforeCost, after: start, end, isUnder })) faults.push(`${what} missing, with a place for it once the row is in line`)
            }

            // Nor is a plan meter's own time, which counts for more than the cache meter and the effort.
            const gap = ink === NO_INK ? '  ' : ' '
            for (const [meter, time] of [[five, `${gap}→ 2h10m`], [seven, `${gap}→ 5d3h`]] as const) {
              if (meter === undefined || meter.text.includes('→')) continue
              met.add('the time of a plan meter missing')
              const others = pieces.filter(piece => piece !== meter && piece !== cached && piece.name !== 'the effort')
              const place = { kind: 1, cells: meter.to - meter.col + time.length, beforeCost: 2, after: start, end, isUnder }
              if (hasPlaceBeside(others, texts.map(text => text - meter.icon), place)) faults.push('the time of a plan meter missing, with a place for it once the row is in line')
            }

            if (faults.length > 0) wrong.push([columns, label, faults, now.bar, `${' '.repeat(label)}${row}`])
          }
        }
      }

      expect([wrong.length, wrong.slice(0, 4)]).toEqual([0, []])
      const kinds = [
        'the time of a plan meter missing', 'one plan meter beside the cache meter', 'the 5-hour meter lined up', 'the 7-day meter lined up', 'the effort lined up', 'the place under the context meter empty', 'two cells before the cost', 'two plan meters', 'the model missing',
        ...(place === 'no repo' ? ['a plan meter with its icon under other blocks'] : []),
        ...(ink === NO_INK ? [] : ['62% → 37m lined up', '100% → 59m lined up', '100% → 4m lined up']),
      ]
      expect(kinds.filter(kind => !met.has(kind))).toEqual([])
    })
  }
}

// Doofess/better-tui#76 and Doofess/better-tui#79 (the owner, 2026-12-28): the repo gives way before any other piece, in
// whole forms, and its last form never leaves the bar while it fits beside the context meter's blocks alone. What would fit
// is added up from the pieces as a wide window draws them, with each form spelled out here, never as `layout` works it out.
/** What stands before a repo's name in each set, a word label left out, as it goes before any name; and the last form. */
const REPO_MARKS = {
  nerd: { github: ['\u{F09B} ', '\u{F09B}'], gitlab: ['\u{F296} ', '\u{F296}'], other: ['\u{F1D3} ', '\u{F1D3}'] },
  symbols: { github: ['⚷ ', 'Git'], gitlab: ['⚷ ', 'Git'], other: ['⚷ ', 'Git'] },
  words: { github: ['', 'Git'], gitlab: ['', 'Git'], other: ['', 'Git'] },
  linux: { github: ['', 'Git'], gitlab: ['', 'Git'], other: ['', 'Git'] },
  vscodeWindows: { github: ['⚷  ', 'Git'], gitlab: ['⚷  ', 'Git'], other: ['⚷  ', 'Git'] },
} as const
/** A word label, whole or its word cut, before a repo or a branch. */
const LABEL = /^(?:R(?:epo|ep…|e…|…)|B(?:ranch|ran…|ra…|r…|…)) → +/

for (const [name, , set] of SETUPS.slice(0, 6)) {
  // `LONG`: the bar is laid out at every width for each host, repo, branch and set of plan windows.
  test(`with ${name}, at every width the repo is on the bar, in the longest whole form that costs no other piece its place there`, LONG, () => {
    const wrong: unknown[] = []
    const met = new Set<string>()
    const ink = name === 'no colour' ? NO_INK : BAR_INK

    for (const kind of ['github', 'gitlab', 'other'] as const) {
      for (const [path, short] of [['Doofess/better-tui', 'better-tui'], ['a/b', 'b']] as const) {
        const [mark, last] = REPO_MARKS[set][kind]
        // `⚷ b` is as short as `Git`, and `b` alone shorter.
        const hasLast = short !== 'b' || set === 'nerd' || set === 'vscodeWindows'
        const forms = [`${mark}${path}`, `${mark}${short}`, ...(hasLast ? [last] : [])]

        for (const branch of ['main', 'worktree-agent-ae6698831d44487a6']) {
          for (const windows of [0, 1, 2]) {
            const figures = twoWindows()
            const data: BarData = { ...gathered({ ...figures, rateLimits: windows === 0 ? [] : figures.rateLimits.slice(-windows) }), repo: { kind, path }, branch }
            const lineOf = (columns: number) => textOf(layout(data, ink, set, columns - MARGIN).line)
            const TIME = / {2,}[◴✇\u{F0150}] {1,2}1h33m$/u
            const [, branchPiece = '', model = '', context = '', ...plans] = lineOf(400).replace(TIME, '').split(' │ ')
            const bare = branchPiece.replace(LABEL, '')
            const cut = `${bare.slice(0, bare.search(/[mw]/) + 1)}…`
            const noEffort = model.slice(0, model.search(/ [↯\u{F0E7}]/u))
            // The session time, or the cost where that is the longer, and the two blank cells before it.
            const end = 2 + Math.max(...['1h33m', '1.23'].map(figure => figure.length + (set === 'linux' || set === 'vscodeWindows' ? 3 : 2)))
            const cellsIn = (pieces: string[]) => engineCells(pieces.join(' │ '))
            const last = forms.at(-1) ?? ''
            // The context meter with no limit, and with no figures at all (Doofess/better-tui#81).
            const meterForms = [context, context.split('/')[0] ?? '', context.replace(/(?: → | {2})\d+k\/\d+k$/, '')]
            const alone = cellsIn([last, meterForms[2] ?? ''])
            const narrow = [branch.length > 8 ? `${bare.slice(0, bare.search(/[mw]/) + 7)}…` : bare, cut, cut].map((name, i) => cellsIn([last, name, meterForms[i] ?? '']))
            // The cells of the repo's last form and what may stand after it beside the session time, each row the one before it
            // without the next piece to go, the branch at one letter once no plan meter is left. With no model the branch has
            // eight cells, then the context meter gives up its limit and its tokens; the same once more with no session time,
            // and then with no branch.
            const rows = [
              ...[
                ...plans.map((_, i) => [bare, model, context, ...plans.slice(0, plans.length - i)]),
                [cut, model, context], [cut, noEffort, context],
              ].map(row => cellsIn([last, ...row]) + end),
              ...narrow.map(cells => cells + end), ...narrow, ...meterForms.map(meter => cellsIn([last, meter])),
            ]

            for (let columns = 175; columns > 11; columns--) {
              const text = lineOf(columns)
              const drawn = text.replace(TIME, '').split(' │ ').map(piece => piece.replace(LABEL, ''))
              const [hasTime, room] = [TIME.test(text), columns - MARGIN]
              const meters = drawn.filter(piece => /[57][HD] █/.test(piece)).length
              const form = forms.indexOf(drawn[0] ?? '')
              const branchDrawn = drawn.find(piece => piece === bare || (piece.includes('…') && bare.startsWith(piece.split('…')[0] ?? '')))
              const isCut = branchDrawn !== undefined && branchDrawn !== bare
              // How many of `rows` come before this one: none of them fits.
              const step = text.includes('Opus')
                ? windows - meters + (text.includes('high') ? 0 : 1)
                : windows + 2 + meterForms.findIndex(meter => drawn.includes(meter)) + (hasTime ? 0 : 3) + (branchDrawn === undefined ? 3 : 0)
              const faults = [
                ...(form < 0 && (drawn.length > 1 || alone <= room) ? ['no repo, with a place for it'] : []),
                ...(rows.slice(0, form < 0 ? rows.length : step).some(cells => cells <= room) ? ['a piece gone that fits beside a shorter form'] : []),
                // While the model is off the bar, the repo has its last form alone and neither name a word label (the review of
                // pull request 78): a longer one would move the blocks the model stands beside.
                ...(!text.includes('Opus') && form >= 0 && form !== forms.length - 1 ? ['a longer form without the model'] : []),
                ...(!text.includes('Opus') && form >= 0 && text.split(' │ ').some(piece => LABEL.test(piece)) ? ['a word label without the model'] : []),
                ...(text.includes('Opus') && form > 0 && cellsIn([forms[form - 1] ?? '', ...drawn.slice(1).map(piece => (piece === branchDrawn ? bare : piece))]) + (hasTime ? end : 0) <= room ? ['a longer form fits'] : []),
                ...(isCut && (meters > 0 || form !== forms.length - 1) ? ['the branch cut before the repo is at its shortest, or beside a plan meter'] : []),
                ...(isCut && cellsIn(drawn) + (hasTime ? end : 0) !== room ? ['the branch cut shorter than its room'] : []),
                ...(drawn.some(piece => piece.includes('…') && piece !== branchDrawn) ? ['a name cut that is not the branch'] : []),
                ...(form >= 0 && cellsIn([text]) > room ? ['a line wider than its row'] : []),
              ]

              if (faults.length > 0) {
                wrong.push([columns, kind, path, branch, windows, faults, drawn.join(' │ ')])
              }

              met.add(`${form < 0 ? 'no repo' : form === 0 ? 'owner/name' : form === 1 ? 'the name' : 'no name'}, ${meters} of ${windows} meters`)
            }
          }
        }
      }
    }

    expect([wrong.length, wrong.slice(0, 4)]).toEqual([0, []])
    // Each form is met beside each number of meters, so the sweep has not passed by meeting none.
    expect([...met].sort()).toEqual([
      ...['no name', 'no repo', 'owner/name', 'the name'].flatMap(form =>
        ['0 of 0', '0 of 1', '0 of 2', '1 of 1', '1 of 2', '2 of 2'].filter(count => form !== 'no repo' || count.startsWith('0')).map(count => `${form}, ${count} meters`),
      ),
    ].sort())
  })
}

// What the sweep above works out is what a session draws: at five widths, wide to narrow, the bar, the hint line and the
// grey tail of every icon set and mode, with the figures the sweep has. A drawing puts nothing in a row by its width but
// `layout`, `placeRow` and `fitPieces`; at 150 columns with no cache no piece moves, and the cost is alone in the row.
for (const [name, options, set, mark, modes] of SETUPS) {
  test(`with ${name} a session draws the rows the sweep works out`, async ($, on) => {
    const isWords = set === 'words'
    let mode: keyof typeof LABELS = modes[0][0]
    let figures: (typeof FIGURES)[number][3] = FIGURES[0]?.[3] as (typeof FIGURES)[number][3]
    const time = owners(on, { ...options, usage: () => figures, mode: () => mode })
    // The word labels are drawn after a hot reload, with no session.start, until any time passes (the test below).
    await (isWords ? measure($) : opened($, time, 'Opus 5.6 with high effort'))

    for (const [windows, cached, , next] of FIGURES) {
      figures = next
      await measure($)
      const data = gathered(figures, isWords ? null : 'high')

      for (const columns of [150, 120, 98, 78, 57]) {
        const { bar, rowOf, tailOf } = laidOut(data, set, name === 'no colour' ? NO_INK : BAR_INK, columns)
        const at = [windows, cached, columns]
        expect([...at, await drawnLine($, STATUS(columns - MARGIN))]).toEqual([...at, bar])

        if (!isWords) {
          await time.advance(100)
        }

        for (const [now, hint] of modes) {
          mode = now
          const { label, front, whole } = drawnBehind(mode, hint, mark)
          const row = (await rowText($, HINT_ROW(hint, columns))).replace(/^engine /, '')
          expect([...at, mode, row]).toEqual([...at, mode, rowOf(label, front, whole)])
        }

        const tail = tailOf(LABELS[mode], UNKNOWN)
        expect([...at, await drawnLine($, TAILED(columns))]).toEqual([...at, `engine ${UNKNOWN}${tail === '' ? '' : ` · ${tail}`}`])
      }
    }
  })
}

// The rows as the ticket and its comments of 2026-12-27 and 2026-12-28 have them (Doofess/better-tui#73), whole, the bar without the
// mode label's 27 cells under it. The figures are `twoWindows`'; `alone` is the branch of a folder with no remote,
// which has no repo, and null the repo on `main`.
for (const [name, columns, alone, windows, cache, bar, row] of [
  [
    'at 98 columns with no repo the long mode label covers the place under the context meter, so the cache meter takes the next', 98, 'main', 1, WARM,
    '☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 125k/267k │ ▦ 7D █████ → 5d3h                   ◴ 1h33m',
    '⛊                    ↻ Cache █████   62% → 37m              $ 1.23',
  ],
  // Doofess/better-tui#76: the repo's name shrinks before a plan meter leaves the top row.
  [
    'at 98 columns with a repo and one window the owner goes, and the 7-day meter stays on the bar', 98, null, 1, WARM,
    '⚷ better-tui │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 125k/267k │ ▦ 7D █████ → 5d3h    ◴ 1h33m',
    '⛊          ↻ Cache █████   62% → 37m                        $ 1.23',
  ],
  // Doofess/better-tui#80: the cache meter's name gives way to every piece, here to the shield, below to the plan meter.
  [
    'at 87 columns the repo is the word `Git` alone, and the 7-day meter stays on the bar', 87, null, 1, WARM,
    'Git │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 125k/267k │ ▦ 7D █████ → 5d3h  ◴ 1h33m',
    '⛊       ↻ █████   62% → 37m                      $ 1.23',
  ],
  [
    'at 86 columns the 7-day meter goes, and the repo is whole again in its room', 86, null, 1, WARM,
    '⚷ Doofess/better-tui │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 125k/267k    ◴ 1h33m',
    '⛊    ▦ 7D 20% → 5d3h     ↻ █████   62% → 37m    $ 1.23',
  ],
  [
    'at 98 columns with a repo and two windows the 5-hour meter stays on the bar, the 7-day one right under it', 98, null, 2, WARM,
    '⚷ better-tui │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 125k/267k │ ◷ 5H █████ → 2h10m   ◴ 1h33m',
    '⛊          ↻ Cache █████   62% → 37m │ ▦ 7D █████ → 5d3h    $ 1.23',
  ],
  [
    'at 98 columns with a long branch the 7-day meter has no blocks free above it, and stands without blocks where the cost keeps its place', 98, LONG_BRANCH, 1, WARM,
    '☍ feat-cache-meter-second-row │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 125k/267k                ◴ 1h33m',
    '⛊    ▦ 7D 20% → 5d3h     ↻ █████   62% → 37m                $ 1.23',
  ],
  [
    // Doofess/better-tui#85: the place under the context meter is a plan meter's before the cache meter's.
    'at 98 columns with a long branch and two windows the 5-hour meter has the place under the context meter, and the cache meter none', 98, LONG_BRANCH, 2, WARM,
    '☍ feat-cache-meter-second-row │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 125k/267k                ◴ 1h33m',
    '⛊    ↻ 62%  → 37m     ◷ 5H █████ → 2h10m  ▦ 7D 20% → 5d3h │ $ 1.23',
  ],
  [
    'a moved 7-day meter stands under the 5-hour one beside the cache meter', 112, LONG_BRANCH, 2, WARM,
    '☍ feat-cache-meter-second-row │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 125k/267k │ ◷ 5H █████ → 2h10m         ◴ 1h33m',
    '⛊                  ↻ Cache █████   62% → 37m │ ▦ 7D █████ → 5d3h          $ 1.23',
  ],
  [
    'with no cache the 5-hour meter takes the place under the context meter and the 7-day one has none', 98, LONG_BRANCH, 2, undefined,
    '☍ feat-cache-meter-second-row │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 125k/267k                ◴ 1h33m',
    '⛊                     ◷ 5H █████ → 2h10m  ▦ 7D 20% → 5d3h │ $ 1.23',
  ],
  [
    'at 160 columns the cache meter and the cost are on the second row all the same', 160, null, 2, EXPIRED,
    `⚷ Doofess/better-tui │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 125k/267k │ ◷ 5H █████ → 2h10m │ ▦ 7D █████ → 5d3h${' '.repeat(37)}◴ 1h33m`,
    `⛊                  ↻ Cache █████   0%${' '.repeat(85)}$ 1.23`,
  ],
] as const) {
  test(name, async ($, on) => {
    const time = owners(on, {
      usage: () => ({ ...twoWindows(), rateLimits: twoWindows().rateLimits.slice(-windows), promptCache: cache }),
      ...(alone === null ? {} : { vcs: () => copy(null, alone) }),
    })
    await opened($, time, 'Opus 5.6 with high effort')

    expect(await stacked($, time, columns)).toEqual({ bar, row })
  })
}

// The ruling of 2026-12-28 (Doofess/better-tui#79), its drawing first: in the second row the effort gives way before any
// meter, after the cache's time, and stays where it has room beside them.
for (const [name, columns, options, bar, row] of [
  [
    'at 60 columns the 7-day meter has its place, and the effort, moved off the bar, none beside it', 60, {},
    'Git │ ☍ main │ ✻ Opus 5.6 │ ≡ █████ → 39k/367k    ◴ 10m',
    '⛊      ▦ 7D █████ → 3d14h       $ 0.42',
  ],
  [
    "with no plan window the effort takes the cells of the cache's time, beside the meter", 60, { rateLimits: [] },
    'Git │ ☍ main │ ✻ Opus 5.6 │ ≡ █████ → 39k/367k    ◴ 10m',
    '⛊   ↻ Cache █████ 62%  ↯ high │ $ 0.42',
  ],
] as const) {
  test(name, async ($, on) => {
    const seven = { kind: 'seven_day', percentUsed: 40, resetsAt: new Date(NOW + (86 * 3600 + 30) * 1000).toISOString() }
    const figures = { ...usage({ startedAt: NOW - 605_000, context: { tokens: 39_000, window: 1_000_000, percent: 3.9 }, rateLimits: [seven], cost: { usd: 0.42 }, ...options }), promptCache: WARM }
    const time = owners(on, { usage: () => figures, breakdown: () => breakdown(400_000, 367_000), mode: () => 'dontAsk' })
    await opened($, time, 'Opus 5.6 with high effort')

    expect(await stacked($, time, columns)).toEqual({ bar, row })
  })
}

// Doofess/better-tui#84 (the owner, 2026-12-29: "the effort got higher priority than the model, which I don't want to
// happen", and "I would like the model to align with the context window amount from the first row"): his two windows, in both
// icon sets. The figures have a plan window, a warm cache and an effort, so each could stand in for a missing model.
for (const [name, font, columns, bar, row] of [
  ['the Symbol icons', '0', 48, 'Git │ ☍ lc82 │ ≡ █████ → 35k/367k     ◴ 10m', '⛊    ✻ Opus 5.6     $ 0.42'],
  ['the Symbol icons', '0', 40, 'Git │ ☍ lc82 │ ≡ █████ → 35k  ◴ 10m', '⛊           $ 0.42'],
  ['the Nerd Font icons', '1', 48, '\u{F09B} │ \u{E0A0} lc82 │ \u{F1C0} █████ → 35k/367k       \u{F0150} 10m', `${SHIELD}  \u{F06A9} Opus 5.6       $ 0.42`],
  // The narrowest window for it there, two blank cells before the cost, a cell too few for a separator.
  ['the Nerd Font icons', '1', 43, '\u{F09B} │ \u{E0A0} lc82 │ \u{F1C0} █████ → 35k/367k  \u{F0150} 10m', `${SHIELD}  \u{F06A9} Opus 5.6  $ 0.42`],
  ['the Nerd Font icons', '1', 40, '\u{F09B} │ \u{E0A0} lc82 │ \u{F1C0} █████ → 35k    \u{F0150} 10m', `${SHIELD}           $ 0.42`],
] as const) {
  test(`with ${name} at ${columns} columns the model stands under the context meter's amount, or nothing stands in for it`, async ($, on) => {
    const seven = { kind: 'seven_day', percentUsed: 35, resetsAt: new Date(NOW + (86 * 3600 + 30) * 1000).toISOString() }
    const figures = { ...usage({ startedAt: NOW - 605_000, context: { tokens: 35_000, window: 1_000_000, percent: 3.5 }, rateLimits: [seven], cost: { usd: 0.42 } }), promptCache: WARM }
    const time = owners(on, { usage: () => figures, breakdown: () => breakdown(400_000, 367_000), mode: () => 'dontAsk', env: { BETTER_TUI_NERD_FONT: font } }, 'lc82')
    await opened($, time, 'Opus 5.6 with high effort')

    expect(await stacked($, time, columns)).toEqual({ bar, row })
  })
}

// Doofess/better-tui#85 (the owner, 2026-12-29: the 5-hour meter "should always be to the left", and "make sure that info from
// the first row aligns with the info from the second row"): the ticket's drawings, `new`. Its 60-column one has the 5-hour
// meter a cell further left than the row it calls `now` drew it, in a column with nothing above to line up with. The rows of
// two plan windows at 98 and 80 columns are the lead's, after the live check of 2026-12-29.
for (const [name, font, columns, windows, bar, row] of [
  [
    "the cache meter's percentage stands under the context meter's amount", '0', 98, 1,
    '⚷ better-tui │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 35k/367k │ ▦ 7D █████ → 2d7h      ◴ 10m',
    '⛊                   ↻ Cache █████   100% → 59m                        $ 0.42',
  ],
  [
    "the 7-day meter without blocks stands icon under the model's icon and text under its name", '0', 80, 1,
    '⚷ better-tui │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 35k/367k        ◴ 10m',
    '⛊     ▦ 7D 36% → 2d7h     ↻ █████   100% → 59m      $ 0.42',
  ],
  [
    "the 5-hour meter stands icon under the model's icon, a blank cell before the 7-day one's blocks, which the cache meter does not cost it", '0', 80, 2,
    '⚷ better-tui │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 35k/367k        ◴ 10m',
    '⛊     ◷ 5H 62% → 2h10m ▦ 7D █████ → 2d6h            $ 0.42',
  ],
  [
    "the cache meter's percentage stands under the amount with a blank cell before the 7-day meter", '0', 98, 2,
    '⚷ better-tui │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 35k/367k │ ◷ 5H █████ → 2h10m     ◴ 10m',
    '⛊                   ↻ Cache █████   100% → 59m ▦ 7D █████ → 2d6h      $ 0.42',
  ],
  [
    'the 5-hour meter gives up its time so that the 7-day one stands under the blocks', '0', 70, 2,
    'Git │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 35k/367k       ◴ 10m',
    '⛊  ◷ 5H 62% │ ▦ 7D █████ → 2d6h           $ 0.42',
  ],
  [
    'the 5-hour meter stands left of the 7-day one, which gives up its icon for the blocks', '1', 70, 2,
    '\u{F09B} │ \u{E0A0} main │ \u{F06A9} Opus 5.6 \u{F0E7} high │ \u{F1C0} █████ → 35k/367k         \u{F0150} 10m',
    `${SHIELD}  \u{F017} 5H 62% │ 7D █████ → 2d6h             $ 0.42`,
  ],
  [
    "the 7-day meter stands icon under the context meter's arrow and text under its amount", '0', 60, 2,
    'Git │ ☍ main │ ✻ Opus 5.6 │ ≡ █████ → 35k/367k    ◴ 10m',
    '⛊   ◷ 5H 62%      ▦ 7D 37%      $ 0.42',
  ],
] as const) {
  test(`with ${font === '1' ? 'the Nerd Font icons' : 'the Symbol icons'} at ${columns} columns and ${windows} plan window${windows === 1 ? '' : 's'} ${name}`, async ($, on) => {
    const rateLimits = windows === 1 ? [limitAt('seven_day', 36, 55 * 60)] : [limitAt('five_hour', 62, 130), limitAt('seven_day', 37, 54 * 60)]
    const figures = { ...usage({ startedAt: NOW - 605_000, context: { tokens: 35_000, window: 1_000_000, percent: 3.5 }, rateLimits, cost: { usd: 0.42 } }), promptCache: promptCache(59.75 * 60_000) }
    const time = owners(on, { usage: () => figures, breakdown: () => breakdown(400_000, 367_000), mode: () => 'dontAsk', env: { BETTER_TUI_NERD_FONT: font } })
    await opened($, time, 'Opus 5.6 with high effort')

    expect(await stacked($, time, columns)).toEqual({ bar, row })
  })
}

// What the lead settled of the three places where Doofess/better-tui#85's rules collide (2026-12-29): a plan meter that has no
// other place takes two blank cells before the cost, not a separator's three; and it stands under whichever blocks leave it
// its icon, the 5-hour meter's here.
for (const [name, columns, front, cache, bar, row] of [
  [
    'two blank cells stand before the cost, where the 7-day meter has no other place', 66, '1 shell', WARM,
    '\u{E0A0} main │ \u{F06A9} Opus 5.6 \u{F0E7} high │ \u{F1C0} █████ → 35k/367k         \u{F0150} 10m',
    '1 shell  5H █████ → 2h10m  \u{F073} 7D 20%  $ 0.42',
  ],
  [
    'a separator stands there, where the 7-day meter has room for it', 70, '1 shell', WARM,
    '\u{E0A0} main │ \u{F06A9} Opus 5.6 \u{F0E7} high │ \u{F1C0} █████ → 35k/367k             \u{F0150} 10m',
    '1 shell  5H █████ → 2h10m     \u{F073} 7D 20% │ $ 0.42',
  ],
  [
    'the 7-day meter keeps its icon under the 5-hour one, where it has no place for it under the context meter', 99, '1 shell', undefined,
    '\u{E0A0} main │ \u{F06A9} Opus 5.6 \u{F0E7} high │ \u{F1C0} █████ → 35k/367k │ \u{F017} 5H █████ → 2h10m                     \u{F0150} 10m',
    '1 shell                        \u{F073} 7D █████ → 5d3h                      $ 0.42',
  ],
] as const) {
  test(`with the Nerd Font icons at ${columns} columns behind a pill ${name}`, () => {
    const figures = { ...twoWindows(), startedAt: NOW - 605_000, context: { tokens: 35_000, window: 1_000_000, percent: 3.5 }, cost: { usd: 0.42 }, promptCache: cache }
    const { bar: drawn, rowOf } = laidOut({ ...gathered(figures, 'high', null), limit: 367_000 }, 'nerd', BAR_INK, columns)

    expect([drawn, rowOf(LABELS.default, front)]).toEqual([bar, row])
  })
}

// The same rows with a six-figure count, and without a model, worked out with no session: an effort beside a model under the
// amount, and a session whose model is not known yet has none to wait for.
for (const [name, isKnown, columns, row, tail] of [
  ['a plan meter that fits with one blank cell comes in before the effort (the review of pull request 78)', true, 55, '⛊    ▦ 7D 20% ✻ Opus 5.6  $ 1.23', '✻ Opus 5.6 │ ▦ 7D 20%'],
  ['an effort stands beside a model under the amount, with no cells for a plan meter', true, 54, '⛊    ✻ Opus 5.6 ↯ high │ $ 1.23', '✻ Opus 5.6 │ ▦ 7D 20%'],
  ['a model under the amount, two cells from the cost, has no separator', true, 46, '⛊    ✻ Opus 5.6  $ 1.23', '✻ Opus 5.6'],
  ['with no room for the model there is nothing but the cost, in the grey tail too', true, 42, '⛊            $ 1.23', '$ 1.23'],
  ['with no model known the meters have the row', false, 60, '⛊  ▦ 7D █████ → 5d3h │ ↻ 62% │ $ 1.23', '↻ 62% │ ▦ 7D 20% → 5d3h'],
  ['with no model known a meter stands as narrow as it fits', false, 44, '⛊    ▦ 7D 20%  $ 1.23', '▦ 7D 20%'],
] as const) {
  test(`at ${columns} columns ${name}`, () => {
    const figures = twoWindows()
    const { model, effort, ...rest } = gathered({ ...figures, rateLimits: figures.rateLimits.slice(-1), promptCache: WARM })
    const { rowOf, tailOf } = laidOut(isKnown && model !== undefined && effort !== undefined ? { ...rest, model, effort } : rest, 'symbols', BAR_INK, columns)

    expect([rowOf(LABELS.dontAsk, '⛊'), tailOf(LABELS.dontAsk, UNKNOWN)]).toEqual([row, tail])
  })
}

// One blank cell before a model under the amount is enough, where one cell off reads as a mistake (Doofess/better-tui#84's
// live check, 2026-12-29): the owner's GitLab repo behind a badge, and a plan meter under the context meter's blocks that
// Claude Code gives no reset time, so its blocks are the piece's last cells.
for (const [name, set, columns, branch, front, plans, bar, row] of [
  ['one cell after a badge', 'nerd', 48, 'mr-test', 'MR !1', {},'\u{F296} │ \u{E0A0} mr-test │ \u{F1C0} █████ → 34k/367k    \u{F0150} 0m', 'MR !1 \u{F06A9} Opus 5.6    $ 0.05'],
  ['behind a badge', 'symbols', 48, 'mr-test', 'MR !1', {},'Git │ ☍ mr-test │ ≡ █████ → 34k/367k  ◴ 0m', 'MR !1   ✻ Opus 5.6  $ 0.05'],
  ['one cell after a meter', 'nerd', 53, 'mr-test-one', '', { five_hour: { percent: 20 } }, '\u{F296} │ \u{E0A0} mr-test-one │ \u{F1C0} █████ → 34k/367k     \u{F0150} 0m', ' 5H █████ \u{F06A9} Opus 5.6     $ 0.05'],
] as const) {
  test(`with the ${set} icons at ${columns} columns the model stands under the amount ${name}`, () => {
    const figures = { ...twoWindows(), rateLimits: [], context: { tokens: 34_000, window: 1_000_000, percent: 3.4 }, cost: { usd: 0.05 } }
    const data: BarData = { ...gathered(figures, null), repo: { kind: 'gitlab', path: 'Doofess/better-tui' }, branch, limit: 367_000, startedAt: NOW, plans }
    const { bar: drawn, rowOf } = laidOut(data, set, BAR_INK, columns)

    expect([drawn, rowOf(LABELS.dontAsk, front)]).toEqual([bar, row])
  })
}

// The review of pull request 78: a piece that fits in the lined-up row with one blank cell on either side is there. A plan
// meter comes in before the effort, the cache's time before its name (Doofess/better-tui#80), and the place under the context
// meter's blocks is filled where a plan meter fits there without its icon.
for (const [name, set, columns, mode, front, windows, branch, bar, row] of [
  [
    'a plan meter stands in the cells the effort had', 'nerd', 53, 'dontAsk', SHIELD, 1, 'main',
    '\u{F09B} │ \u{E0A0} main │ \u{F1C0} █████ → 35k/367k            \u{F0150} 10m', `${SHIELD}  \u{F073} 7D 36%  \u{F06A9} Opus 5.6  $ 0.42`,
  ],
  [
    'and in as many a cell narrower', 'nerd', 52, 'dontAsk', SHIELD, 1, 'main',
    '\u{F09B} │ \u{E0A0} main │ \u{F1C0} █████ → 35k/367k           \u{F0150} 10m', `${SHIELD}  \u{F073} 7D 36% \u{F06A9} Opus 5.6  $ 0.42`,
  ],
  [
    "the cache's time stands in the cells of its name", 'symbols', 86, 'default', '', 2, 'worktree-spec-73',
    '⚷ better-tui │ ☍ worktree-spec-73 │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 35k/367k  ◴ 10m', '   ↻ 100%  → 59m ◷ 5H 62% → 2h10m ▦ 7D █████ → 2d6h      $ 0.42',
  ],
  [
    "the cache's time stands in cells that were blank", 'symbols', 93, 'dontAsk', '⛊', 2, 'worktree-spec-73',
    '⚷ better-tui │ ☍ worktree-spec-73 │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 35k/367k         ◴ 10m', '⛊   ↻ 100%  → 59m ◷ 5H 62% → 2h10m ▦ 7D █████ → 2d6h             $ 0.42',
  ],
  [
    'the 7-day meter stands under the context meter without its icon', 'linux', 67, 'default', 'MR !1', 2, 'main',
    'Git │ main │ ✻  Opus 5.6 ↯  high │ ≡  █████ → 35k/367k  ◴  10m', 'MR !1 ◷  5H 62% 7D █████ → 2d6h      $  0.42',
  ],
  [
    'and has its time there, where it had it without blocks', 'linux', 73, 'default', 'MR !1', 2, 'main',
    'Git │ main │ ✻  Opus 5.6 ↯  high │ ≡  █████ → 35k/367k        ◴  10m', 'MR !1 ◷  5H 62% 7D █████ → 2d6h            $  0.42',
  ],
  [
    'the model stands two blank cells before the cost, where it has no other place', 'nerd', 47, 'dontAsk', 'MR !1', 1, 'main',
    '\u{F09B} │ \u{E0A0} main │ \u{F1C0} █████ → 35k/367k      \u{F0150} 10m', 'MR !1  \u{F06A9} Opus 5.6  $ 0.42',
  ],
  [
    'the 7-day meter has its time, a blank cell before the cost', 'nerd', 60, 'default', '1 shell', 1, 'main',
    '\u{F09B} │ \u{E0A0} main │ \u{F06A9} Opus 5.6 │ \u{F1C0} █████ → 35k/367k      \u{F0150} 10m', '1 shell        \u{F073} 7D 36% → 2d7h $ 0.42',
  ],
] as const) {
  test(`with the ${set} icons at ${columns} columns in ${mode} mode ${name}`, () => {
    const rateLimits = windows === 1 ? [limitAt('seven_day', 36, 55 * 60)] : [limitAt('five_hour', 62, 130), limitAt('seven_day', 37, 54 * 60)]
    const figures = { ...twoWindows(), startedAt: NOW - 605_000, context: { tokens: 35_000, window: 1_000_000, percent: 3.5 }, rateLimits, cost: { usd: 0.42 }, promptCache: FULL }
    const { bar: drawn, rowOf } = laidOut({ ...gathered(figures), branch, limit: 367_000 }, set, BAR_INK, columns)

    expect([drawn, rowOf(LABELS[mode], front)]).toEqual([bar, row])
  })
}

// The owner, 2026-12-29 (Doofess/better-tui#84: "when they have these brackets with 1 million context, just don't draw the
// brackets"): a name with a `(…)` at its end draws the rows of the name without it, at every width. The engine names a model
// so (`Opus 4.6 (1M context)`, 2.1.358's binary at byte 109201205; d.ts SessionContextBreakdown.modelLabel at 17291).
test('a model\'s name with a "(…)" at its end draws the rows of the name without it, at every width', LONG, async ($, on) => {
  let label: string | undefined = 'Fable 5.2'
  const isRefused = () => label === undefined
  const time = owners(on, { usage: () => ({ ...twoWindows(), promptCache: WARM }), model: () => 'claude-fable-5-2', label: () => label, breakdown: () => (isRefused() ? undefined : breakdown(400_000, 367_000)) })
  await opened($, time, 'Fable 5.2 with high effort')
  const rowsAt = async () => {
    await measure($)
    const rows: Record<number, object> = {}
    for (let columns = 150; columns >= 40; columns--) rows[columns] = await stacked($, time, columns)
    return rows
  }
  const plain = await rowsAt()
  expect(JSON.stringify(plain[120])).toContain('Fable 5.2 ↯')

  label = 'Fable 5.2 (1M context)'
  expect(await rowsAt()).toEqual(plain)

  // Kept from the turn before, where Claude Code says no name.
  label = undefined
  await measure($)
  expect(await drawnLine($, STATUS(150))).toContain('✻ Fable 5.2 ↯')
})

for (const name of ['Fable (preview) 5.2', '(1M context)']) {
  test(`the model's name "${name}" is drawn as it is`, async ($, on) => {
    const time = owners(on, { label: () => name })
    await opened($, time, 'Fable 5.2 with high effort')

    expect(await drawnLine($, STATUS(150))).toContain(`✻ ${name} ↯`)
  })
}

// The review of pull request 78 (the owner: names shrink before information goes): an id drawn as the model's name, as Claude
// Code has none for it, is shorter in the second row where the whole one would cost the model or a plan meter its place: from
// `claude-` on, or cut to 16 cells. At every width the longest that costs least of them is drawn, and the effort never without it.
for (const [set, id, forms] of [
  ['symbols', 'us.anthropic.claude-opus-5-6-20261001-v1:0', ['us.anthropic.claude-opus-5-6-20261001-v1:0', 'claude-opus-5-6-20261001-v1:0', 'claude-opus-5-6…']],
  ['nerd', 'claude-fable-5-2-20261101', ['claude-fable-5-2-20261101', 'claude-fable-5-…']],
  ['linux', 'claude-opus-5-6', ['claude-opus-5-6']],
] as const) {
  test(`with the ${set} icons the id ${id} is as long in the second row as leaves the model and the plan meters there`, LONG, () => {
    const wrong: unknown[] = []
    const met = new Set<string>()

    for (const windows of [0, 1, 2]) {
      const figures = twoWindows()
      const data = { ...gathered({ ...figures, rateLimits: windows === 0 ? [] : figures.rateLimits.slice(-windows), promptCache: WARM }), model: { id, label: id } }

      for (let columns = 175; columns >= 24; columns--) {
        const now = laidOut(data, set, BAR_INK, columns)
        if (now.bar.includes(id)) continue

        const alone = forms.map((_, i) => now.inName(i))

        for (const read of [...frontsOf('⛊ ').map(([label, front]) => (rows: typeof now) => rows.rowOf(label, front)), (rows: typeof now) => rows.tailOf(LABELS.bypassPermissions, UNKNOWN)]) {
          const row = read(now)
          const drawn = alone.map(read)
          const seen = drawn.map((text, i) => Number(text.includes(forms[i] as string)) + (text.match(/[57][HD] /g) ?? []).length)
          const best = seen.indexOf(Math.max(...seen))
          met.add(seen[best] === 0 ? 'none' : (forms[best] as string))
          if (row !== drawn[best]) wrong.push([columns, now.bar, row, drawn])
          if (row.includes('high') && !row.includes(forms[best] as string)) wrong.push([columns, 'the effort without the model', row])
        }
      }
    }

    expect([wrong.length, wrong.slice(0, 4)]).toEqual([0, []])
    expect(forms.filter(form => !met.has(form))).toEqual([])
  })
}

// The live check of dd01a2b: at 53 columns the second row had `Sonnet 5.6`, and at 54 the repo took its name back, the blocks
// moved right, and the model had no cells left on either row. A window one column wider never loses the model, but below 40
// columns where the session time comes back to the bar: the cost under it has its place before any other piece (the owner,
// 2026-12-28, Doofess/better-tui#73).
for (const [name, , set, mark] of SETUPS.slice(0, 6)) {
  // `LONG`: some 95,000 rows are laid out, those with the model on the top row, where it has its place, left out.
  test(`with ${name}, a window one column wider never loses the model`, LONG, () => {
    const wrong: unknown[] = []
    const met = new Set<string>()
    const ink = name === 'no colour' ? NO_INK : BAR_INK

    for (const label of ['Opus 5.6', 'Sonnet 5.6', 'Fable 5.2', 'Haiku 5.5', 'claude-opus-5-6']) {
      for (const [repo, branch] of [[null, 'main'], ['a/b', 'main'], ['Doofess/better-tui', 'main'], ['Doofess/better-tui', 'worktree-spec-73'], ['Doofess/better-tui', undefined]] as const) {
        for (const windows of [0, 1, 2]) {
          const figures = twoWindows()
          const { branch: _, ...rest } = gathered({ ...figures, rateLimits: windows === 0 ? [] : figures.rateLimits.slice(-windows), promptCache: WARM }, 'high', repo)
          const data: BarData = { ...rest, ...(branch === undefined ? {} : { branch }), model: { id: 'claude-opus-5-6', label } }
          const had = new Map<string, string>()

          for (let columns = 24; columns <= 130; columns++) {
            const now = laidOut(data, set, ink, columns)

            for (const [cells, front] of frontsOf(mark)) {
              const row = now.bar.includes(label) ? '' : now.rowOf(cells, front)
              const [at, before] = [`${cells} ${front}`, had.get(`${cells} ${front}`)]

              if (`${now.bar}${row}`.includes(label)) {
                met.add(row === '' ? 'on the top row' : 'on the second row')
                had.set(at, `${now.bar}\n${row}`)
              } else {
                met.add('on neither')
                had.delete(at)
                const isTimeBack = columns < 40 && now.bar.includes('1h33m') && !before?.includes('1h33m')
                if (before !== undefined && !isTimeBack) wrong.push([columns, at, before, now.bar, row])
              }
            }
          }
        }
      }
    }

    expect([wrong.length, wrong.slice(0, 4)]).toEqual([0, []])
    expect([...met].sort()).toEqual(['on neither', 'on the second row', 'on the top row'])
  })
}

// Doofess/better-tui#73: a window's rows come from its width and the figures alone, never from the rows drawn before.
test('a window drawn again, made narrower or wider in between, has the rows it had', async ($, on) => {
  const time = owners(on, { usage: () => ({ ...twoWindows(), promptCache: WARM }) })
  await opened($, time, 'Opus 5.6 with high effort')
  const at: Record<number, object> = {}

  for (const columns of [160, 112, 98, 70, 98, 112, 160, 70, 160, 98]) {
    const rows = await stacked($, time, columns)
    at[columns] ??= rows
    expect([columns, rows]).toEqual([columns, at[columns]])
    // Drawn once more at the same width, as at each figure that changes.
    expect([columns, await stacked($, time, columns)]).toEqual([columns, at[columns]])
  }
})

// The contract of 2026-12-26 (Doofess/better-tui#30): the cache meter takes the room of no piece that outranks it, so all
// that the two rows draw without a cache stays, the cost under the session time too (the owner, 2026-12-28,
// Doofess/better-tui#73). In the engine's grey tail the cost drops first (the lead's message of 2026-12-26), so it may go
// there, and only where the cache meter is drawn. The effort ranks below the cache meter (Doofess/better-tui#79), so it may
// go in either place, only where that is drawn. What stands before the context meter moves every width a piece goes at, so
// the repo and the effort vary too.
for (const [name, set, ink, shield, icon, repo, effort] of [
  ['the Symbol icons', 'symbols', BAR_INK, '⛊', '↻', 'Doofess/better-tui', 'high'],
  ['the Symbol icons and no effort', 'symbols', BAR_INK, '⛊', '↻', 'Doofess/better-tui', null],
  ['the Symbol icons and no repo', 'symbols', BAR_INK, '⛊', '↻', null, 'high'],
  ['the Symbol icons and neither repo nor effort', 'symbols', BAR_INK, '⛊', '↻', null, null],
  ['the Symbol icons and a short repo', 'symbols', BAR_INK, '⛊', '↻', 'a/b', 'high'],
  ['the Symbol icons, a short repo and no effort', 'symbols', BAR_INK, '⛊', '↻', 'a/b', null],
  ['the Nerd Font icons', 'nerd', BAR_INK, SHIELD, '\u{F01E}', 'Doofess/better-tui', 'high'],
  ['no colour', 'symbols', NO_INK, '⛊', '↻', 'Doofess/better-tui', 'high'],
] as const) {
  for (const windows of [1, 2]) {
    test(`with ${name}, ${windows} plan window${windows === 1 ? '' : 's'}, a prompt cache leaves no piece out of the bar and the hint line at any width${effort === null ? '' : ' but the effort'}, nor of the grey tail but ${effort === null ? '' : 'it and '}the cost`, () => {
      const pieces = [
        ...(repo === 'Doofess/better-tui' ? ['better-tui'] : []),
        'main', 'Opus 5.6', ...(effort === null ? [] : ['high']), '125k/267k', '7D', '→ 5d3h', ...(windows === 2 ? ['5H', '→ 2h10m'] : []), '$ 1.23', '1h33m',
      ]
      /** Of each window from 175 columns down, the bar with the hint line and the bar with the grey tail, each one text. */
      const rows = (cache?: ReturnType<typeof promptCache>) => {
        const figures = twoWindows()
        const data = gathered({ ...figures, rateLimits: figures.rateLimits.slice(-windows), promptCache: cache }, effort, repo)
        return Array.from({ length: 131 }, (_, i) => {
          const { bar, rowOf, tailOf } = laidOut(data, set, ink, 175 - i)
          return { 'the hint line': `${bar}\n${rowOf(27, shield)}`, 'the grey tail': `${bar}\n${tailOf(27, UNKNOWN)}` }
        })
      }
      const without = rows()
      expect(pieces.filter(piece => !without[0]?.['the hint line'].includes(piece))).toEqual([])

      for (const cache of [WARM, EXPIRED]) {
        const withCache = rows(cache)

        for (const place of ['the hint line', 'the grey tail'] as const) {
          // The cache meter has its place in both, which some windows do not leave the effort or the cost too.
          expect([place, withCache.some(drawn => drawn[place].includes(icon))]).toEqual([place, true])

          for (const [i, drawn] of withCache.entries()) {
            const [columns, before, now] = [175 - i, without[i]?.[place] ?? '', drawn[place]]
            const missing = pieces.filter(piece => before.includes(piece) && !now.includes(piece))
            const mayGo = now.includes(icon) ? ['high', ...(place === 'the grey tail' ? ['$ 1.23'] : [])] : []
            expect([place, columns, missing.filter(piece => !mayGo.includes(piece))]).toEqual([place, columns, []])
          }
        }
      }
    })
  }
}

// The fifth icon set, the word labels: drawn after a hot reload, which runs `register` with no session.start, until the
// environment's own set is found after the draw (bar.test.tsx's hot-reload test), so no time passes here.
for (const columns of [73, 70]) {
  test(`with word labels, before a hot reload has found the icons, the meter stands under the context meter at ${columns} columns`, async ($, on) => {
    owners(on)
    await measure($)

    const bar = await drawnLine($, STATUS(columns - MARGIN))
    const row = await drawnLine($, HINT_ROW(BYPASS, columns))
    // This set's branch has a word label or, where the room is short, none: never the ☍ of the Symbol icons.
    expect(bar).toMatch(/ │ (?:Branch → )?main │ ✻ Opus 5\.6 │ /)
    expect(row.split(/ {2,}/)[0]).toBe('⛊')
    expect(hintBlock(row, '7D') + 27).toBe(blockColumn(bar, '≡'))
  })
}

// The mode label ends at column 29, so the shield and two blank cells leave a meter column 32 on, where a branch of eight
// letters puts its icon with no repo; one of seven, a cell short, so the meter gives up its icon, and starts a cell further
// in; one of six puts it at column 32. One of five leaves it no place there, nor, with its percentage and its time, between
// the context meter's blocks above and the cost, so its time goes (Doofess/better-tui#82), and what is left lines up with the
// tokens above (Doofess/better-tui#85).
test('the shield alone is counted as its own cell, with none after it', async ($, on) => {
  let branch = ''
  const time = owners(on, { vcs: () => copy(null, branch) })

  for (const [named, row] of [
    ['spec-155', '⛊  ▦ 7D █████ → 5d3h'],
    ['spec-55', '⛊   7D █████ → 5d3h'],
    ['spec-5', '⛊  7D █████ → 5d3h'],
    ['trunk', '⛊          ▦ 7D 20%      '],
  ] as const) {
    branch = named
    await (named === 'spec-155' ? opened($, time, 'Opus 5.6 with high effort') : measure($, { context: { tokens: 0, window: 1_000_000, percent: 0 }, rateLimits: [] }))
    const drawn = await stacked($, time, 62)
    expect(drawn.bar).toStartWith(`☍ ${named} │ `)
    expect(drawn.row).toBe(withZero(row, 27, 62))
  }
})

// A moved meter outranks the effort, moved too (Doofess/better-tui#79): plan mode's short label lets the shield alone line
// the meter up at this width, and the row's 28 cells, the cost's 6 at their end, hold the effort's 6 beside neither form of
// it. The context meter ends at `1M`, a model's whole window with auto-compact off, as beside a longer figure the row is
// wider when the effort leaves the bar.
test('the effort gives way to a moved meter that lines up', async ($, on) => {
  const time = owners(on, { mode: () => 'plan', breakdown: () => breakdown(1_000_000), vcs: () => copy(null, 'trunk') })
  await opened($, time, 'Opus 5.6 with high effort')

  const { bar, row } = await stacked($, time, 49)
  expect(bar).toStartWith('☍ trunk │ ✻ Opus 5.6 │ ≡ █████ → 0/1M ')
  // Two blank cells after the label's 17 and the shield, the meter's icon, `▦ 7D ` before its blocks, has its place.
  expect(17 + HINT_X + 1 + 2).toBeLessThanOrEqual(blockColumn(bar, '≡') - 5)
  expect(row).toBe(`⛊  ${SEVEN}  $ 0.00`)
})

// Doofess/better-tui#67: the row keeps the PR badge behind the shield, and no hint. The meter stands where it does beside
// any hint, 22 cells after the bypass label.
for (const hint of [`${BYPASS} · PR #55`, `${BYPASS} · PR #55 · ← for agents`]) {
  test(`beside a piece of the bar the hint ${hint} keeps the PR badge, and beside a $ 0.00 alone it is whole`, async ($, on) => {
    // On GitLab, as a Link's text carries its address.
    const time = owners(on, { vcs: () => copy('https://gitlab.com/Doofess/better-tui.git', 'main') })
    await opened($, time, 'Opus 5.6 with high effort')

    expect((await stacked($, time, 82, hint)).row).toBe(withZero(`${'⛊ PR #55'.padEnd(22)}${SEVEN}`, 27, 82))
    expect((await stacked($, time, 200, hint)).row).toBe(withZero(`⛊ ${hint}`, 27, 200))
  })
}

// The row keeps the pill too, in one place and colour: idle a Button of the plugin's own, and while a turn runs text, as
// a press would only queue /tasks until the turn ends (the owner's Q149, 2026-12-27, Doofess/better-tui#67). The strings
// as 2.1.358 hands them, the same in both modes (the note cited at `CYCLE_HINTS`); the PR badge before them as on 2.1.310.
for (const [mode, label] of [['bypassPermissions', 27], ['default', 19]] as const) {
  for (const [idle, working, shown] of [
    ['1 shell · ↓ to manage', '1 shell · esc to interrupt · ↓ to manage', '1 shell'],
    ['2 background tasks · ↓ to manage', '2 background tasks · esc to interrupt · ↓ to manage', '2 background tasks'],
    ['PR #55 · 1 shell · ↓ to manage', 'PR #55 · 1 shell · esc to interrupt · ↓ to manage', 'PR #55 · 1 shell'],
  ] as const) {
    test(`in ${mode} beside a piece of the bar the hint ${idle} keeps ${shown}, a button idle and text while a turn runs`, async ($, on) => {
      const time = owners(on, { mode: () => mode, vcs: () => copy('https://gitlab.com/Doofess/better-tui.git', 'main') })
      const commands = ran(on)
      await opened($, time, 'Opus 5.6 with high effort')
      const pill = new RegExp(`^${shown.replace('PR #55 · ', '')}$`)

      // Wide to narrow: one row, and where the meter is on it, under the context meter. At 60 columns the effort is on it, as
      // the repo stays on the bar (Doofess/better-tui#79), where it has room beside the pill.
      for (const columns of [115, 82, 78, 62, 60]) {
        await drawnLine($, STATUS(columns - MARGIN))
        await time.advance(100)
        const rows = [await rowText($, HINT_ROW(idle, columns)), await rowText($, WORKING(working, columns))]
        const room = columns - MARGIN - label
        const [effort, isBeside] = ['↯ high │ ', columns === 60 && engineCells(shown) + 2 + 9 + 6 <= room]
        // Where no other piece is on it, the hint stays beside the `$ 0.00` alone, two blank cells between them, or goes.
        const alone = [idle, working].map(hint =>
          isBeside ? `${shown.padEnd(room - 9 - 6)}${effort}$ 0.00` : withZero(engineCells(hint) <= room - 8 ? hint : shown, label, columns),
        )
        expect([columns, rows]).toEqual([columns, rows[0]?.includes('7D') ? [rows[0], rows[0]] : alone])
        expect([columns, columns === 82 ? rows[0] : '']).toEqual([columns, columns === 82 ? withZero(`${shown.padEnd(49 - label)}${SEVEN}`, label, 82) : ''])
      }

      await drawnLine($, STATUS(82 - MARGIN))
      await time.advance(100)
      const still = await $.ui.mount(HINT_ROW(idle, 82))
      expect(await still.find({ type: 'Button' })).toBeDefined()
      expect((await still.find({ type: 'Text', text: pill }))?.props.color).toBe(INK.pill)
      await still.press({ plugin: 'better-tui', key: 'tasks' })
      expect(commands).toEqual(['tasks'])
      await still.unmount()

      const running = await $.ui.mount(WORKING(working, 82))
      expect(await running.find({ type: 'Button' })).toBeUndefined()
      expect((await running.find({ type: 'Text', text: pill }))?.props.color).toBe(INK.pill)
      await running.unmount()
    })
  }
}

// Lines that stay Claude Code's own with the pieces in their tail, their hints with them (the contract of 2026-12-27,
// Doofess/better-tui#67): the pill selected with ↓, and a part the plugin does not know. The first as 2.1.358 hands it
// (the note cited at `CYCLE_HINTS`).
for (const [isWorking, hint] of [
  [false, '1 shell · enter to view tasks'],
  [true, '1 shell · enter to view tasks'],
  [false, '← for agents · something new'],
  [true, '1 shell · something new'],
] as const) {
  test(`${isWorking ? 'while a turn runs' : 'idle'} the hint ${hint} stays whole, the pieces in its tail`, async ($, on) => {
    const time = owners(on)
    await opened($, time, 'Opus 5.6 with high effort')
    await drawnLine($, STATUS(96 - MARGIN))
    await time.advance(100)

    expect(await drawnLine($, HINT_ROW(hint, 96, { props: { isDraft: false, isWorking, hint } }))).toStartWith(`engine ${hint} · `)
  })
}

// The 7-day meter at its shortest, its percentage without its time (Doofess/better-tui#82), takes 8 cells: the label, the
// front and the two blank cells after it before them, and the engine's 2 after. A column less, and the line is Claude
// Code's own, its hint whole, as no piece stands beside one. With no cost and no session time reported, the meter alone
// has moved. A column less than the 33 that hold the model on the bar beside the context meter, it has moved too, and no
// room behind the default mode's label, so the meter has no place either, though 9 cells are left (Doofess/better-tui#84).
for (const [mode, hint, columns, row] of [
  ['bypassPermissions', BYPASS, 42, '⛊  ▦ 7D 20%'],
  ['bypassPermissions', BYPASS, 41, `engine ⛊ ${BYPASS}`],
  ['bypassPermissions', '1 shell · ↓ to manage', 48, '1 shell  ▦ 7D 20%'],
  ['bypassPermissions', '1 shell · ↓ to manage', 47, 'engine 1 shell · ↓ to manage'],
  ['bypassPermissions', '1 shell', 48, '1 shell  ▦ 7D 20%'],
  ['bypassPermissions', '1 shell', 47, 'engine 1 shell'],
  ['default', '← for agents', 33, '  ▦ 7D 20%'],
  ['default', '← for agents', 32, 'engine ← for agents'],
  ['default', '', 33, '  ▦ 7D 20%'],
  ['default', '', 32, 'engine '],
] as const) {
  test(`in ${mode} at ${columns} columns, with a place for the moved meter at its shortest or a cell too little, the hint "${hint}" is drawn as "${row}"`, async ($, on) => {
    const time = owners(on, { mode: () => mode, vcs: () => null, files: {}, usage: () => ({ ...oneWindow(), cost: undefined, startedAt: Number.NaN }) })
    await start($)
    await drawnLine($, STATUS(columns - MARGIN))
    await time.advance(100)

    expect(await rowText($, HINT_ROW(hint, columns))).toBe(row)
  })
}

// As before #67. The line's 28 cells reach the meter's place, 22 in, so it stands without blocks, its text under the tokens
// (Doofess/better-tui#85), before the cost, which ends the row's 65. With no repo the bar has no name to give up, so the meter leaves it at this width.
test('a part the plugin does not know keeps the hint before it, the pieces after them in the bar\'s colours', async ($, on) => {
  const time = owners(on, { vcs: () => copy(null, LONG_BRANCH) })
  await opened($, time, 'Opus 5.6 with high effort')

  expect((await stacked($, time, 96, `${BYPASS} · new`)).row).toBe(`⛊ ${BYPASS} · new${' '.repeat(5)}▦ 7D 20% → 5d3h${' '.repeat(65 - 28 - 5 - 15 - 6)}$ 0.00`)
})

// In VS Code's terminal on Windows the 7-day meter's ☷ is two cells to Claude Code and one character to `cellsOf`
// (Doofess/better-tui#36), so a column after it on the row is one more than its characters.
test("in VS Code's terminal on Windows a moved 7-day meter lines up, and the cost after it stands under the session time, ☷'s two cells counted", async ($, on) => {
  const time = engine(on, { env: IN_VSCODE })
  await opened($, time)

  const bar = await drawnLine($, STATUS(106))
  const row = await drawnLine($, HINT_ROW(HINT, 110))
  expect(bar).toMatch(/⧗ {2}5H █{5} → 2h10m {2,}✇ {2}1h33m$/)
  expect(row).toContain('☷ 7D █████ → 3d4h')
  expect(row).toEndWith('  $  1.23')
  expect(hintBlock(row, '7D') + 19 + 1).toBe(blockColumn(bar, '≡'))
  expect(19 + cellsBefore(row, '$') + 1).toBe(cellsBefore(bar, '✇'))
})

// statusbar.py's test_put_back_never_keeps_a_reset_without_its_meter, at every width.
test('at no width does the bar keep a reset time without its meter', async ($, on) => {
  engine(on)
  await start($)
  const statusLine = await resized($)

  for (let columns = 204; columns > 60; columns--) {
    const bar = await statusLine.lineAt(columns - MARGIN)
    expect([columns, bar.includes('2h10m') && !bar.includes('5H █'), bar.includes('3d4h') && !bar.includes('7D █')]).toEqual([columns, false, false])
  }

  await statusLine.unmount()
})

// The footer's columns are the status line's props (d.ts StatusLine `columns`: "The columns of the footer's row, the
// setting's padding among them"); the hint line has only the window's. Once the status line has drawn, the hint line
// lays out at the status line's width, so the two lines are one layout whatever the footer keeps.
test('the hint line lays out at the width the status line was drawn at', async ($, on) => {
  const time = engine(on)
  await opened($, time)

  const bar = await drawnLine($, STATUS(97))
  await time.advance(100)
  // A bar of this window's own footer, 130 cells, would keep the 7-day meter, and the session time further right.
  const row = await drawnLine($, HINT_ROW(HINT, 134))
  expect(bar).not.toContain('7D')
  expect(row).toContain('7D █████ → 3d4h')
  expect(hintBlock(row, '7D') + 19).toBe(blockColumn(bar, ''))
  expect(19 + cellsBefore(row, '$')).toBe(cellsBefore(bar, CLOCK))
})

// Live at 60 columns in dontAsk mode (c60.png, the live check of f3c5690): the hint line showed none of the dropped
// pieces. The plan meters, which outrank the cost on the bar, can never fit the 12 cells after the hint, yet the cost
// and the session time dropped first, by rank, and then the meters too. Since the owner's Q40 (#414) the effort moves
// off the bar where it cannot fit, then the model, which outranks every other dropped piece but the cost under the
// session time (the owner, 2026-12-28, Doofess/better-tui#73): at 47 columns the row's 25 cells hold it and the model, and
// not the effort too. A column less the branch takes the room of the context meter's limit (Doofess/better-tui#81), whose
// blocks then stand over the model's place.
test('at a 47-column window the model has its room beside the cost, and the effort gives way', async ($, on) => {
  const time = engine(on, {
    usage: () => usage({ startedAt: NOW - 20_000, context: { tokens: 37_000, window: 1_000_000 }, cost: { usd: 0.05 } }),
    label: () => 'Opus 5.5',
    vcs: () => copy('https://github.com/Doofess/claude-setup.git', 'worktree-agent-ae6698831d44487a6'),
    files: { [USER_SETTINGS]: { effortLevel: 'high' } },
    mode: () => 'dontAsk',
  })
  await opened($, time)

  await drawnLine($, { ...STATUS(43), viewport: { columns: 47, rows: 30 } } as never)
  await time.advance(100)
  const row = await drawnLine($, HINT_ROW(BYPASS, 47))
  // `⏵⏵ don't ask on · ` (18 cells, the engine's) and the shield, then the model, under the context meter's amount, two
  // cells from the cost at the margin (Doofess/better-tui#84).
  expect(row).toBe(`${SHIELD}${' '.repeat(6)}\u{F06A9} Opus 5.5  $ 0.05`)
  expect(18 + cellsOf(row)).toBe(47 - MARGIN)
})

test('with no session time to stand under, the cost ends at the margin', async ($, on) => {
  engine(on, { usage: () => usage({ rateLimits: [], startedAt: Number.NaN }) })
  await start($)

  expect(await drawnLine($, STATUS(80 - MARGIN))).not.toContain(CLOCK)
  const row = await drawnLine($, HINT_ROW(HINT, 80))
  expect(row).toEndWith('  $ 1.23')
  expect(19 + cellsOf(row)).toBe(80 - MARGIN)
})

test('the pieces keep the bar\'s colours, and the separator is the text colour', async ($, on) => {
  const time = engine(on)
  await opened($, time)

  // At 81 columns both plan meters and the cost are there, a separator between each.
  const ui = await $.ui.mount(HINT_ROW(HINT, 81))
  expect((await ui.find({ type: 'Text', text: /^\$ $/ }))?.props.color).toBe(INK.success)
  expect((await ui.find({ type: 'Text', text: /^1\.23$/ }))?.props.color).toBe(INK.text)
  expect((await ui.find({ type: 'Text', text: /^ │ $/ }))?.props.color).toBe(INK.text)
  await ui.unmount()
})

test('the live permission mode says how wide the label in front of the hint is', async ($, on) => {
  // The engine's label (`⏵⏵ bypass permissions on · ` and the like) is left out of the hint: 17 cells in plan mode, 21
  // in acceptEdits, 27 where no mode is served (the widest), measured on 2.1.310.
  let mode: string | undefined = 'plan'
  const time = engine(on, { mode: () => mode })
  await opened($, time)
  const bar = await drawnLine($, STATUS(97))

  for (const [now, label] of [['plan', 17], ['acceptEdits', 21], ['bypassPermissions', 27]] as const) {
    mode = now
    const row = await drawnLine($, HINT_ROW(BYPASS, 101))
    expect([now, row.startsWith(`${SHIELD}  `)]).toEqual([now, true])
    expect([now, hintBlock(row, '7D') + label]).toEqual([now, blockColumn(bar, '')])
  }
})

test('where a hint the plugin does not know reaches the place of a moved meter, all of it moves and none is cut', async ($, on) => {
  const time = engine(on)
  await opened($, time)
  const bar = await drawnLine($, STATUS(97))
  // The cells after the default mode's label to the meter's icon, the 5 of ` 7D ` with it before its first block.
  const before = blockColumn(bar, '') - HINT_X - 19 - 5

  // Two blank cells after the hint, the meter still has its place under the context meter; a cell less, it stands under the
  // next one.
  const fits = await drawnLine($, HINT_ROW(HINT.padEnd(before - 2, '.'), 101))
  expect(fits).toMatch(/s\.+ {2}\S 7D █{5} → 3d4h {2,}\$ 1\.23$/u)
  const reached = await drawnLine($, HINT_ROW(HINT.padEnd(before - 1, '.'), 101))
  expect(reached).toMatch(/s\.+ {2,}\S 7D █{5} → 3d4h {2,}\$ 1\.23$/u)
  expect(hintBlock(reached, '7D') + 19).toBe(blockColumn(bar, '5H'))
})

test('the hint line redraws when the figures change, with no file to read', async ($, on) => {
  let cost = 1.23
  engine(on, { usage: () => usage({ cost: { usd: cost } }) })
  await start($)

  const ui = await $.ui.mount(HINT_ROW(HINT, 131))
  expect(await line(ui as never)).toContain('$ 1.23')

  cost = 2.5
  await measure($, usage({ cost: { usd: cost } }))
  expect(await line(ui as never)).toContain('$ 2.50')
  await ui.unmount()
})

test('no overflow file is written or read: the hint line draws from the layout in memory', async ($, on) => {
  const paths: string[] = []
  on('*', (_, e, next) => {
    for (const name of ['fs.read', 'fs.write'] as const) {
      if (next.is(name, e)) {
        paths.push(`${name} ${e.path}`)
      }
    }

    return next(e as never)
  })
  engine(on)
  await start($)
  await measure($)
  const atStart = paths.length

  await drawnLine($, STATUS(120))
  await drawnLine($, HINT_ROW(HINT, 124))
  await drawnLine($, TAILED(124))
  expect(paths.length).toBe(atStart)
  // The session's start writes its generated theme (#358, theme.test.tsx), and nothing else.
  const theme = /^fs\.write .*[\\/]themes[\\/]better-tui-dark\.json$/
  expect(paths.filter(p => (p.startsWith('fs.write') && !theme.test(p)) || p.includes('statusbar-overflow'))).toEqual([])
})

// The owner's change of 2026-12-28 (Doofess/better-tui#73): the session time and the cost are a pair from the start of a
// session, and a `$ 0.00` alone, which tells nothing yet, leaves Claude Code's hints at the left.
test('before the first answer a $ 0.00 stands under the session time with the hints at the left, and the first cost takes them off', async ($, on) => {
  let usd = 0
  const time = engine(on, { usage: () => usage({ cost: { usd } }) })
  await opened($, time)

  for (const [cost, shown] of [[0, HINT], [0.004, HINT], [0.01, '']] as const) {
    usd = cost
    await measure($)
    const bar = await drawnLine($, STATUS(200))
    const row = await drawnLine($, HINT_ROW(HINT, 204))
    expect(bar).not.toContain('$')
    expect([cost, row]).toEqual([cost, `${shown.padEnd(cellsBefore(bar, CLOCK) - 19)}$ ${cost.toFixed(2)}`])
  }
})

test('where a hint and a $ 0.00 do not both fit, the hint goes', async ($, on) => {
  const time = owners(on, { usage: () => usage({ rateLimits: [], cost: { usd: 0 } }) })
  await opened($, time, 'Opus 5.6 with high effort')
  // After the label's 27 cells and the shield's two the hint is 53 cells, and two blank ones stand before the `$ 0.00`:
  // that starts 84 in, and its 7 cells, the session time's, end at the bar's end, 91 in, of a 95-column window.
  const hint = `${BYPASS} · esc to interrupt · ↓ to manage`
  expect((await stacked($, time, 95, hint)).row).toBe(`⛊ ${hint}  $ 0.00`)
  expect((await stacked($, time, 94, hint)).row).toBe(`${'⛊'.padEnd(83 - 27)}$ 0.00`)
})

// The pill and the PR badge are no hint: they stay whatever the hint does, the pill a button of the hook's own.
test('beside a pill and a badge a $ 0.00 alone leaves the hint too', async ($, on) => {
  const time = owners(on, { usage: () => usage({ rateLimits: [], cost: { usd: 0 } }) })
  await opened($, time, 'Opus 5.6 with high effort')
  await drawnLine($, STATUS(200 - MARGIN))
  await time.advance(100)

  const asked = HINT_ROW('1 shell · PR #12 · ↓ to manage', 200)
  expect(await rowText($, asked)).toMatch(/^1 shell · PR \S*#12 · ↓ to manage {2,}\$ 0\.00$/) // a Link's text carries its address
  const ui = await $.ui.mount(asked)
  expect((await ui.findAll({ type: 'Button' })).map(button => button.text)).toEqual(['1 shell'])
  expect((await ui.findAll({ type: 'Link' })).map(link => link.props.href)).toEqual(['https://github.com/Doofess/better-tui/pull/12'])
  await ui.unmount()
})

test('the bar steps aside for a status line command that prints, and the hint line then draws none of its pieces', async ($, on) => {
  const time = engine(on)
  await start($)

  // Non-null `text`: the command's output, untouched, as the engine draws it.
  expect(await drawnLine($, STATUS(127, 'cmd-out'))).toBe('engine cmd-out')
  await time.advance(100)
  expect(await drawnLine($, HINT_ROW(HINT, 131))).toBe(`engine ${HINT}`)

  // Null (no command, an empty or failing one, or none printed yet): the mod's bar, and its pieces on the hint line.
  expect(await drawnLine($, STATUS(127))).toContain('Doofess/claude-setup')
  await time.advance(100)
  expect(await drawnLine($, HINT_ROW(HINT, 131))).toContain('$ 1.23')
})

// Nothing draws the hint line again for the status line's own props, so the status line's draw tells it, through
// state the hint line reads, written once that draw has ended (a draw's own write is refused: agent-wiki
// shared/notes/claude-code/2026-12-14-mod-statusline-redraw-text-chain-2.1.346.md, section 2).
test('a hint line already drawn loses the pieces as soon as a status line command prints, and gets them back when it stops', async ($, on) => {
  const time = engine(on)
  await start($)

  const hint = await $.ui.mount(HINT_ROW(HINT, 131))
  expect(await line(hint as never)).toContain('$ 1.23')

  // The command's first output arrives: the status line is asked again, the hint line is not.
  await drawnLine($, STATUS(127, 'cmd-out'))
  await time.advance(100)
  expect(await line(hint as never)).toBe(`engine ${HINT}`)

  // It prints nothing now (`text` null again): the bar is back, and its pieces with it.
  await drawnLine($, STATUS(127))
  await time.advance(100)
  expect(await line(hint as never)).toContain('$ 1.23')
  await hint.unmount()
})

for (const source of ['clear', 'fork'] as const) {
  test(`after a new conversation empties the session state, a SessionStart of source ${source} brings the hint line's pieces back with the bar`, async ($, on) => {
    const talk = conversations(on)
    const time = engine(on)
    await opened($, time)
    // The figures gathered at the moment the refill gathers them, so the countdowns read the same.
    await measure($)
    const before = await drawnLine($, HINT_ROW(HINT, 131))
    expect(before).toContain('$ 1.23')

    talk.wipe()
    expect(await drawnLine($, HINT_ROW(HINT, 131))).toBe(`engine ${HINT}`)
    await talk.next($, source)
    expect(await drawnLine($, HINT_ROW(HINT, 131))).toBe(before)
  })
}

test("where a status line command prints, a new conversation's hint line draws none of the pieces from its first draw", async ($, on) => {
  const talk = conversations(on)
  const time = engine(on)
  await start($)
  await drawnLine($, STATUS(127, 'cmd-out'))
  await time.advance(100)

  await talk.next($, 'clear')
  expect(await drawnLine($, HINT_ROW(HINT, 131))).toBe(`engine ${HINT}`)
})

test('a write refused while a draw still runs is made again a moment later', async ($, on) => {
  const time = engine(on)
  // The engine refuses a state write made while a draw is being dispatched (2.1.346 observed, the note above,
  // section 2: `state.set: denied: it was made while ui.render is being dispatched`); here the next two are refused.
  let refuse = 0
  on('state.set', (_, e, next) => {
    if ((e as { key: string }).key === 'footer' && refuse > 0) {
      refuse--
      return { deny: 'it was made while ui.render is being dispatched, and drawing is pure' } as never
    }

    return next(e)
  })
  await start($)

  const hint = await $.ui.mount(HINT_ROW(HINT, 131))
  refuse = 2
  await drawnLine($, STATUS(127, 'cmd-out'))
  await time.advance(1)
  expect(await line(hint as never)).toContain('$ 1.23')
  await time.advance(200)
  expect(await line(hint as never)).toBe(`engine ${HINT}`)
  await hint.unmount()
})

test('beside a hint the plugin does not know the engine\'s line stays and the pieces go in its tail, a meter without its blocks', async ($, on) => {
  engine(on)
  await start($)

  // The tail is one dim grey, so a meter's full and empty blocks would look alike: its percentage stays.
  const tail = await drawnLine($, TAILED(90))
  expect(tail).toStartWith(`engine ${UNKNOWN} · `)
  expect(tail).toContain('7D 41%')
  expect(tail).not.toContain('█')
})

// Claude Code draws the tail itself, so one cell follows a symbol there, as after the shield before its hint, where the
// two variants put two on a row the mod draws (the owner's decision of 2026-12-24, Doofess/better-tui#36).
// The widths give the tail each symbol of the bar's a turn: the plan meters', the effort's, with no plan window, as the
// meters outrank it (Doofess/better-tui#79), and the model's (the session time's is in the test of the width it leaves the
// bar at, above).
const NO_WINDOWS = { usage: () => usage({ rateLimits: [], cost: undefined }) }
for (const [name, options, tails] of [
  ['and no plan window on Linux', { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux', ...NO_WINDOWS }, [[55, '↯ high']]],
  ["and no plan window in VS Code's terminal on Windows", { env: IN_VSCODE, ...NO_WINDOWS }, [[59, '↯ high']]],
  ['on Linux', { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux' }, [
    [107, '▦ 7D 41% → 3d4h │ $ 1.23'],
    [86,'◷ 5H 23% → 2h10m │ ▦ 7D 41% → 3d4h │ $ 1.23'],
    [55, '◷ 5H 23%'],
    [48, '✻ Opus'],
  ]],
  ["in VS Code's terminal on Windows", { env: IN_VSCODE }, [
    [110, '☷ 7D 41% → 3d4h │ $ 1.23'],
    [89,'⧗ 5H 23% → 2h10m │ ☷ 7D 41% → 3d4h │ $ 1.23'],
    [59, '⧗ 5H 23% → 2h10m'],
    [50, '✻ Opus'],
  ]],
] as const) {
  test(`with no Nerd Font ${name} one cell follows each symbol in the engine's tail`, async ($, on) => {
    const time = engine(on, options)
    await opened($, time)

    for (const [columns, tail] of tails) {
      expect([columns, await drawnLine($, TAILED(columns))]).toEqual([columns, `engine ${UNKNOWN} · ${tail}`])
    }
  })
}

// By rank (the lead's answers of 2026-12-26, Doofess/better-tui#30): a narrower tail keeps each plan meter's percentage
// before a reset time, and both before the cache meter, in the bar's order, and draws no moved meter's time without the
// meter, nor a separator between the two (the lead's answer of 2026-12-27, Doofess/better-tui#73). A shorter piece of a
// lower rank stays where a longer one has no room (#60). The bar is drawn once, at a width that moves every meter but the
// context meter, so its pieces stay the same.
for (const [name, cache, tails] of [
  ['with no cache', undefined, [
    '◷ 5H 23% → 2h10m │ ▦ 7D 41% → 3d4h │ $ 1.23',
    '◷ 5H 23% → 2h10m │ ▦ 7D 41% → 3d4h',
    '◷ 5H 23% → 2h10m │ ▦ 7D 41%',
    '◷ 5H 23% │ ▦ 7D 41% → 3d4h',
    '◷ 5H 23% │ ▦ 7D 41%',
    '◷ 5H 23% → 2h10m',
    '◷ 5H 23%',
    '$ 1.23',
    '',
  ]],
  ['with a cache', promptCache(37.25 * 60_000), [
    // The name costs none of them its room (Doofess/better-tui#80), so it is back where the cost has gone.
    '↻ Cache 62% → 37m │ ◷ 5H 23% → 2h10m │ ▦ 7D 41% → 3d4h │ $ 1.23',
    '↻ 62% → 37m │ ◷ 5H 23% → 2h10m │ ▦ 7D 41% → 3d4h │ $ 1.23',
    '↻ Cache 62% → 37m │ ◷ 5H 23% → 2h10m │ ▦ 7D 41% → 3d4h',
    '↻ 62% → 37m │ ◷ 5H 23% → 2h10m │ ▦ 7D 41% → 3d4h',
    '↻ 62% │ ◷ 5H 23% → 2h10m │ ▦ 7D 41% → 3d4h',
    '◷ 5H 23% → 2h10m │ ▦ 7D 41% → 3d4h',
    '◷ 5H 23% → 2h10m │ ▦ 7D 41%',
    '◷ 5H 23% │ ▦ 7D 41% → 3d4h',
    '◷ 5H 23% │ ▦ 7D 41%',
    '◷ 5H 23% → 2h10m',
    '◷ 5H 23%',
    // No cache meter while a plan meter is on neither row (Doofess/better-tui#82), so the cost has the room.
    '$ 1.23',
    '',
  ]],
] as const) {
  test(`${name} a narrower tail keeps its pieces by rank`, async ($, on) => {
    const time = engine(on, { env: { BETTER_TUI_NERD_FONT: '0' }, usage: () => usage({ promptCache: cache }) })
    await opened($, time)
    const bar = await drawnLine($, STATUS(79))
    expect(bar).not.toMatch(/5H|7D|↻|\$/)
    await time.advance(100)
    const drawn: string[] = []

    for (let columns = 130; columns > 30; columns--) {
      const tail = (await drawnLine($, TAILED(columns))).replace(/^engine ◉ cloud(?: · )?/, '')

      if (tail !== drawn.at(-1)) {
        drawn.push(tail)
      }
    }

    expect(drawn).toEqual([...tails])
  })
}

// Doofess/better-tui#52: Claude Code draws its tail whole up to the window's columns less 3, one short of the bar's end,
// and ends a longer one in an ellipsis (2.1.358, measured: agent-wiki
// shared/notes/claude-code/2026-12-25-hint-line-right-limit-2.1.358.md). `exact` is the window that leaves the whole run
// just its cells: the 2 before the line, the mode label's (27 in bypass, 19 in the default mode), the hint's 7 and the
// ` · `'s 3, the run as the tail shows it, and the 3 after. The bar is drawn once, so its pieces stay the same at both
// windows.
for (const [name, options, footer, exact, rest] of [
  ['of one moved meter', {}, 97, 66, '\u{F073} 7D 41% → 3d4h'],
  ['behind the default mode\'s label', { mode: () => 'default' }, 97, 58, '\u{F073} 7D 41% → 3d4h'],
  // Two cells follow each symbol on the bar, and a meter's blocks stand there: the tail shows one cell and no blocks.
  ['of whole meters', { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux' }, 82, 85, '◷ 5H 23% → 2h10m │ ▦ 7D 41% → 3d4h'],
  // ☷ is two cells to Claude Code.
  ['with a two-cell symbol', { env: IN_VSCODE }, 85, 86, '⧗ 5H 23% → 2h10m │ ☷ 7D 41% → 3d4h'],
] as const) {
  test(`a tail ${name} that fills the room exactly is whole, and a cell less drops its last piece`, async ($, on) => {
    const time = engine(on, { mode: () => 'bypassPermissions', ...options })
    await opened($, time)
    await drawnLine($, STATUS(footer))
    await time.advance(100)

    expect(await drawnLine($, TAILED(exact))).toBe(`engine ${UNKNOWN} · ${rest} │ $ 1.23`)
    expect(await drawnLine($, TAILED(exact - 1))).toBe(`engine ${UNKNOWN} · ${rest}`)
  })
}

// Shell mode (after `!`) draws no mode label, its hint `! for shell mode` alone at the row's start (2.1.358, observed in
// bypass mode: the same note; `isShellMode`, d.ts 2.1.358 PromptHint), so the tail has the label's cells too: the 2
// before the line, the hint's 16, the ` · `'s 3, the run's 24 and the 3 after make 48.
for (const mode of ['default', 'bypassPermissions']) {
  test(`in shell mode no label's cells are kept off the tail, in ${mode}`, async ($, on) => {
    const time = engine(on, { mode: () => mode })
    await opened($, time)
    await drawnLine($, STATUS(97))
    await time.advance(100)

    const shell = (columns: number) =>
      HINT_ROW('', columns, { props: { isDraft: false, isShellMode: true, isWorking: false, hint: '! for shell mode' } })
    expect(await drawnLine($, shell(48))).toBe('engine ! for shell mode · \u{F073} 7D 41% → 3d4h │ $ 1.23')
    expect(await drawnLine($, shell(47))).toBe('engine ! for shell mode · \u{F073} 7D 41% → 3d4h')
  })
}

test('other surfaces pass', async ($, on) => {
  engine(on)
  await start($)

  expect(await drawnLine($, HINT_ROW(HINT, 124, { surface: 'desktop' }))).toBe(`engine ${HINT}`)
})

// The Nerd Font shield (md-shield_key_outline), or ⛊ (U+26CA, Doofess/better-tui#31) where no Nerd Font is recognised:
// each at one place, one cell before the hint, in one colour.
for (const [name, env, shield, dim] of [
  ['with a Nerd Font', { BETTER_TUI_NERD_FONT: '1' }, SHIELD, INK.dim],
  ['with no Nerd Font', { BETTER_TUI_NERD_FONT: '0' }, '⛊', INK.dim],
  ['with no Nerd Font on a light background', { BETTER_TUI_NERD_FONT: '0', TERMINAL_BACKGROUND: '#f6f5f3' }, '⛊', palette('#f6f5f3').dim],
  ['with no Nerd Font under NO_COLOR', { BETTER_TUI_NERD_FONT: '0', NO_COLOR: '1' }, '⛊', undefined],
] as const) {
  test(`${name} a mode label is followed by the permissions shield, dim like the hint`, async ($, on) => {
    // The engine draws `⏵⏵ bypass permissions on` and its own dim ` · ` before the hint; the shield starts the hint, so
    // the row reads `⏵⏵ bypass permissions on · <shield> (shift+tab to cycle)`.
    let usd = 0
    engine(on, { mode: () => 'bypassPermissions', env, usage: () => usage({ rateLimits: [], cost: { usd } }) })
    await start($)

    // 164 cells of a 204-column window's 173, the session time's 7 at their end, are left to the shield and the hint.
    expect(await drawnLine($, HINT_ROW(BYPASS, 204))).toBe(`${`${shield} ${BYPASS}`.padEnd(shield.length + 165)}$ 0.00`)
    // With a cost the hint goes: the row's first run is the shield alone.
    usd = 1.23
    await measure($)
    const ui = await $.ui.mount(HINT_ROW(BYPASS, 80))
    const [row, first] = await ui.findAll({ type: 'Text' })
    expect([first?.text, first?.props.color]).toEqual([shield, dim])
    expect(row?.text).toEndWith('  $ 1.23')
    await ui.unmount()
  })
}

test('with no Nerd Font on Linux the shield is ♜ and two cells, and the pieces the bar gives up keep their two cells beside it', async ($, on) => {
  // Doofess/better-tui#35: ♜ is U+265C.
  let usd = 0
  const time = engine(on, { mode: () => 'bypassPermissions', env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux', usage: () => usage({ cost: { usd } }) })
  await opened($, time)

  expect(await drawnLine($, HINT_ROW(BYPASS, 204))).toMatch(/^♜ {2}\(shift\+tab to cycle\) {2,}\$ {2}0\.00$/)

  // At 106 columns the bar gives up the 7-day meter: the cost starts under the session time, after the mode label's 27
  // cells (the engine's), the wider gaps counted.
  usd = 1.23
  await measure($)
  const bar = await drawnLine($, STATUS(106 - MARGIN))
  const row = await drawnLine($, HINT_ROW(BYPASS, 106))
  expect(row).toStartWith('♜  ')
  expect(row).toMatch(/ {2}▦ {2}7D █{5} → 3d\dh {2}/)
  expect(row).toEndWith('  $  1.23')
  expect(27 + cellsBefore(row, '$')).toBe(cellsBefore(bar, '◴'))
})

test("with no Nerd Font the default mode's own hint has no shield", async ($, on) => {
  engine(on, { mode: () => 'default', env: { BETTER_TUI_NERD_FONT: '0' }, usage: () => usage({ cost: undefined }) })
  await start($)

  expect(await drawnLine($, HINT_ROW(HINT, 204))).toBe(`engine ${HINT}`)
})

const ran = (on: On) => {
  const commands: string[] = []
  on('command.run', (_, e) => {
    commands.push(e.command)
    return {}
  })
  return commands
}

// The engine's pill at rest is PILL_COLOUR's (its source there): on the dark reference exactly #00CCCC, and on another
// background that cyan corrected as every word the mod draws (palette.test.tsx holds its contrast).
for (const [name, env, background] of [
  ['dark', {}, REFERENCE],
  ['light', { TERMINAL_BACKGROUND: '#F6F5F3' }, '#f6f5f3'],
] as const) {
  test(`idle, a pill hint keeps the placed row, its pill the hook's own Button in the engine's pill cyan, corrected, on ${name}`, async ($, on) => {
    engine(on, { mode: () => 'bypassPermissions', env })
    const commands = ran(on)
    await start($)

    const ui = await $.ui.mount(HINT_ROW('1 shell', 131))
    expect(await ui.find({ type: 'Text', text: /^engine / })).toBeUndefined()
    const pill = await ui.find({ type: 'Text', text: /^1 shell$/ })
    expect(pill?.props.color).toBe(background === REFERENCE ? '#00cccc' : palette(background).pill)
    expect(PILL_COLOUR).toBe('#00cccc')
    expect(pill?.props.inverse).toBeUndefined()
    expect(pill?.props.backgroundColor).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /^1\.23$/ })).toBeDefined()

    await ui.press({ plugin: 'better-tui', key: 'tasks' })
    expect(commands).toEqual(['tasks'])
    await ui.unmount()
  })
}

test('a pill hint beside a part the hook does not know keeps the engine\'s line', async ($, on) => {
  engine(on, { mode: () => 'default' })
  await start($)

  expect((await drawnLine($, HINT_ROW('1 shell · ◉ cloud', 124))).startsWith('engine 1 shell · ◉ cloud · ')).toBe(true)
})

test('the PR badge: its mark in the warning colour, its number in text and underlined, a link to the PR in a GitHub repo', async ($, on) => {
  let remote = 'https://github.com/Doofess/claude-setup.git'
  engine(on, { vcs: () => copy(remote) })
  await start($)

  const ui = await $.ui.mount(HINT_ROW(`${HINT} · PR #66`, 124))
  expect((await ui.find({ type: 'Text', text: /^PR $/ }))?.props.color).toBe(INK.dim)
  expect((await ui.find({ type: 'Text', text: /^#$/ }))?.props.color).toBe(INK.warningMark)
  const number = await ui.find({ type: 'Text', text: /^66$/ })
  expect(number?.props.color).toBe(INK.text)
  expect(number?.props.underline).toBe(true)
  expect((await ui.find({ type: 'Link' }))?.props.href).toBe('https://github.com/Doofess/claude-setup/pull/66')
  await ui.unmount()

  // Beside the pill, idle, too; a repo that is not on GitHub, no link. Its shorter name leaves the bar whole at 124.
  remote = 'https://gitlab.com/grp/proj.git'
  await measure($)
  const pill = await $.ui.mount(HINT_ROW('PR #66 · 1 shell', 110))
  expect((await pill.find({ type: 'Text', text: /^#$/ }))?.props.color).toBe(INK.warningMark)
  expect((await pill.find({ type: 'Text', text: /^1 shell$/ }))?.props.color).toBe(INK.pill)
  expect(await pill.find({ type: 'Link' })).toBeUndefined()
  await pill.unmount()
})

// The review of Doofess/better-tui#72: the row is the plugin's at every width, so the badge's click is the plugin's to
// keep. It leads to the repo the pull request is on, by the remote's host and path; `gh`, which Claude Code asks for the
// number, keeps the repo it was told of in the main working tree's `.git/config` (`gh-resolved`, as `gh repo
// set-default` writes it: https://cli.github.com/manual/gh_repo_set-default). The config is as git writes one.
const REMOTES = (...remotes: [name: string, url: string, resolved?: string][]) =>
  `[core]\n\tbare = false\n${remotes.map(([name, url, resolved]) => `[remote "${name}"]\n\turl = ${url}\n\tfetch = +refs/heads/*:refs/remotes/${name}/*\n${resolved === undefined ? '' : `\tgh-resolved = ${resolved}\n`}`).join('')}[branch "main"]\n\tremote = origin\n`
const FORK = 'https://github.com/me/better-tui.git'
const PARENT = 'https://github.com/Doofess/better-tui.git'
for (const [name, remote, badge, config, href] of [
  ['a GitLab MR leads to the merge request', 'https://gitlab.com/grp/sub/proj.git', 'MR !12', undefined, 'https://gitlab.com/grp/sub/proj/-/merge_requests/12'],
  ["a GitLab MR leads to its remote's own host, with an https address's port", 'https://gitlab.example.org:8443/a/b', 'MR !12', undefined, 'https://gitlab.example.org:8443/a/b/-/merge_requests/12'],
  ["an ssh remote's port is not the web's", 'ssh://git@gitlab.example.org:2222/a/b.git', 'MR !12', undefined, 'https://gitlab.example.org/a/b/-/merge_requests/12'],
  ['an scp remote leads to its host', 'git@github.com:Doofess/better-tui.git', 'PR #12', undefined, 'https://github.com/Doofess/better-tui/pull/12'],
  ['a PR on a GitHub Enterprise host leads there', 'git@github.example.com:a/b.git', 'PR #12', undefined, 'https://github.example.com/a/b/pull/12'],
  ['a PR on a host that is not known to be GitHub has no link', 'https://git.example.com/a/b.git', 'PR #12', undefined, undefined],
  ["a host only the user's ssh settings know has no link", 'git@github-work:a/b.git', 'PR #12', undefined, undefined],
  ['nor has a second GitHub account\'s name for the host', 'git@github.com-work:a/b.git', 'PR #12', undefined, undefined],
  ['a badge with no remote has no link', null, 'PR #12', undefined, undefined],
  ["a fork's PR leads to the repo gh resolved", FORK, 'PR #12', REMOTES(['origin', FORK], ['upstream', PARENT, 'base']), 'https://github.com/Doofess/better-tui/pull/12'],
  ['and to the fork itself where gh resolved that', FORK, 'PR #12', REMOTES(['origin', FORK, 'base'], ['upstream', PARENT]), 'https://github.com/me/better-tui/pull/12'],
  ['and to the repo gh names outright', FORK, 'PR #12', REMOTES(['origin', FORK, 'Doofess/better-tui']), 'https://github.com/Doofess/better-tui/pull/12'],
  ["a fork's PR has no link where nothing says which repo it is on", FORK, 'PR #12', REMOTES(['origin', FORK], ['upstream', 'git@github.com:Doofess/better-tui.git']), undefined],
  ["nor where the other remote's host is a name of the user's own", FORK, 'PR #12', REMOTES(['origin', FORK], ['upstream', 'git@github-work:Doofess/better-tui.git']), undefined],
  ['a copy on the disk is no other repo of the host', FORK, 'PR #12', REMOTES(['origin', FORK], ['backup', 'D:/backup/better-tui.git'], ['nas', '/mnt/nas/better-tui.git']), 'https://github.com/me/better-tui/pull/12'],
  ["a merge request's repo is not a GitHub mirror gh resolved", 'https://gitlab.com/grp/proj.git', 'MR !12', REMOTES(['origin', 'https://gitlab.com/grp/proj.git'], ['mirror', PARENT, 'base']), 'https://gitlab.com/grp/proj/-/merge_requests/12'],
  ["GitHub's host for ssh on port 443 is its web's", 'ssh://git@ssh.github.com:443/a/b.git', 'PR #12', undefined, 'https://github.com/a/b/pull/12'],
  ['a second remote of the same repo leaves the link', FORK, 'PR #12', REMOTES(['origin', FORK], ['ssh', 'git@github.com:Me/better-tui.git']), 'https://github.com/me/better-tui/pull/12'],
  ['so does one on another host', FORK, 'PR #12', REMOTES(['origin', FORK], ['heroku', 'https://git.heroku.com/app.git']), 'https://github.com/me/better-tui/pull/12'],
] as const) {
  test(`the PR badge: ${name}`, async ($, on) => {
    const files: Record<string, string> = config === undefined ? {} : { [`${CWD}/.git/config`]: config }
    const time = owners(on, { mode: () => 'default', vcs: () => (remote === null ? null : copy(remote, 'main')), files })
    await opened($, time, 'Opus 5.6 with high effort')
    await drawnLine($, STATUS(200 - MARGIN))
    await time.advance(100)

    const ui = await $.ui.mount(HINT_ROW(badge, 200))
    expect((await ui.find({ type: 'Link' }))?.props.href).toBe(href)
    // One with no link does not look like one, and the row is the plugin's all the same, the cost at its end.
    expect((await ui.find({ type: 'Text', text: /^12$/ }))?.props.underline === true).toBe(href !== undefined)
    expect(await line(ui as never)).toMatch(/^[PM]R .*12 {2,}\$ 0\.00$/)
    await ui.unmount()
  })
}

test("in a linked worktree the PR badge's repo comes from the main working tree's config", async ($, on) => {
  const main = 'C:/dev/better-tui'
  const files = { [`${main}/.git/config`]: REMOTES(['origin', FORK], ['upstream', PARENT, 'base']) }
  const time = owners(on, { mode: () => 'default', vcs: () => ({ ...copy(FORK, 'main'), mainRoot: main }), files })
  await opened($, time, 'Opus 5.6 with high effort')

  const ui = await $.ui.mount(HINT_ROW('PR #12', 200))
  expect((await ui.find({ type: 'Link' }))?.props.href).toBe('https://github.com/Doofess/better-tui/pull/12')
  await ui.unmount()
})

test('beside a hint, a badge the plugin cannot link is drawn without a link, and the hint goes', async ($, on) => {
  const time = owners(on, { mode: () => 'default', vcs: () => copy('https://git.example.com/a/bb.git', 'main') })
  await opened($, time, 'Opus 5.6 with high effort')

  for (const hint of ['PR #12', 'PR #12 · ← for agents', `${HINT} · PR #12`]) {
    const { bar, row } = await stacked($, time, 82, hint)
    expect([hint, bar.includes('7D')]).toEqual([hint, false])
    expect([hint, row]).toEqual([hint, withZero(`${'PR #12'.padEnd(blockColumn(bar, '≡') - HINT_X - 19 - 5)}${SEVEN}`, 19, 82)])
    const ui = await $.ui.mount(HINT_ROW(hint, 82))
    expect(await ui.find({ type: 'Link' })).toBeUndefined()
    await ui.unmount()
  }
})

test('a badge the plugin can link, alone in the hint, is drawn with its link beside the pieces', async ($, on) => {
  const time = owners(on, { mode: () => 'default' })
  await opened($, time, 'Opus 5.6 with high effort')

  expect((await stacked($, time, 82, 'PR #12')).row).toEndWith(`${' '.repeat(24)}${withZero(SEVEN, 49, 82)}`)
  const ui = await $.ui.mount(HINT_ROW('PR #12', 82))
  expect((await ui.find({ type: 'Link' }))?.props.href).toBe('https://github.com/Doofess/better-tui/pull/12')
  await ui.unmount()
})

// Doofess/better-tui#76: the link comes from the repo itself, not from the form the bar has room for.
test('a pull request\'s number keeps its link in every form of the repo', async ($, on) => {
  const time = owners(on, { mode: () => 'default' })
  await opened($, time, 'Opus 5.6 with high effort')

  for (const [columns, form] of [[200, '⚷ Doofess/better-tui │ '], [92, '⚷ better-tui │ '], [84, 'Git │ ']] as const) {
    expect([columns, (await stacked($, time, columns, 'PR #12')).bar.startsWith(form)]).toEqual([columns, true])
    const ui = await $.ui.mount(HINT_ROW('PR #12', columns))
    expect([columns, (await ui.find({ type: 'Link' }))?.props.href]).toEqual([columns, 'https://github.com/Doofess/better-tui/pull/12'])
    await ui.unmount()
  }
})

test('the PR badge comes from Claude Code\'s own hint, so a branch with an open PR shows it at 80 columns too', async ($, on) => {
  // The mod writes no PR piece (statusbar.py has had none since #29): Claude Code adds `· PR #328` to the hint of a
  // branch with an open PR (B80.png in #322's live check), and the mod keeps it, with its link from the remote.
  engine(on, { mode: () => 'dontAsk' })
  await start($)

  // At 80 the 7-day meter fits between it and the cost, right under the 5-hour one, with no hint beside it
  // (Doofess/better-tui#67); the badge's number is its link (a Link's text carries its href).
  for (const columns of [80, 124]) {
    const ui = await $.ui.mount(HINT_ROW(`${BYPASS} · PR #328`, columns))
    expect([columns, (await ui.find({ type: 'Link' }))?.props.href]).toEqual([columns, 'https://github.com/Doofess/claude-setup/pull/328'])
    expect([columns, (await ui.find({ type: 'Text', text: /^328$/ }))?.props.underline]).toEqual([columns, true])
    await ui.unmount()
  }
  const row = await drawnLine($, HINT_ROW(`${BYPASS} · PR #328`, 80))
  expect(row).toStartWith(`${SHIELD} PR `)
  expect(row).toMatch(/#328 {2,}\u{F073} 7D █{5} → 3d4h {2,}\$ 1\.23$/u)

  // No PR on the branch, no badge: the mod adds none of its own.
  expect(await drawnLine($, HINT_ROW(BYPASS, 80))).not.toContain('PR #')
})

// placeRow lays a layout's overflow out on the hint line (Doofess/better-tui#73), after the cells the row opens with (22 in
// most of these, so the pieces start 24 in): a meter under one of `blocks`, the top row's by the screen column of their
// first, and the other pieces as far right as they have a place. A row of `columns` has 31 cells less.
const span = (text: string, colour: string | null = null, bold = false) => ({ text, colour, bold })
const record = (pieces: object[], ...offsets: number[]) => ({ pieces, label: 27, blocks: offsets.map(offset => ({ first: offset + HINT_X + 27 })) }) as Parameters<typeof placeRow>[0]
const meter = (name: string, rank: number, time?: string) => ({
  role: 'cache' as const, // the meter with whole forms alone, whatever its name here
  rank,
  spans: [span(`${name} 41%`)],
  stacked: [span(`${name} █████`)],
  ...(time === undefined ? {} : { time: { role: 'until' as const, spans: [span(time)], gap: 1, rank } }),
})
const COST = { role: 'cost', rank: 8, spans: [span('$1.23')] }
const SESSION = { role: 'time', rank: 9, spans: [span('1h 33m')] }
const placedText = (pieces: ReturnType<typeof placeRow>) => pieces?.map(p => ({ col: p.col, text: p.spans.map(s => s.text).join('') }))

test("a meter stands with its first block under a meter's of the top row, its time after it", () => {
  const r = record([meter('7D', 2, '→ 3d4h')], 31)
  expect(placedText(placeRow(r, 22, 120))).toEqual([{ col: 28, text: '7D █████ → 3d4h' }])
  expect(placedText(placeRow({ ...r, label: 0 }, 0, 120))).toEqual([{ col: 28 + 27, text: '7D █████ → 3d4h' }])
})

test('the other pieces end at the margin, a separator between them', () => {
  expect(placedText(placeRow(record([COST, SESSION]), 22, 120))).toEqual([{ col: 75, text: '$1.23 │ ' }, { col: 83, text: '1h 33m' }])
})

test('pieces drop by rank where not all have a place', () => {
  // The meter ends 36 in. At 81 columns the row's end is 50: `$1.23 │ 1h 33m` (14) fits neither after it nor before it.
  const r = record([meter('5H', 1), COST, SESSION], 31)
  expect(placedText(placeRow(r, 22, 81))).toEqual([{ col: 28, text: '5H █████' }, { col: 45, text: '$1.23' }])
  // Narrower still: the cost goes too, and the meter keeps its place.
  expect(placedText(placeRow(r, 22, 73))).toEqual([{ col: 28, text: '5H █████' }])
})

// The live check of f3c5690, above, for a hint that does not give way: 15 cells after the 22-cell hint, just what the
// effort and the cost need, and a meter that outranks the cost but has no room beside the effort.
test('a piece too wide for the room left drops, and one after it that fits is drawn', () => {
  const pieces = [meter('7D', 2, '→ 3d4h'), { role: 'effort', rank: 0, spans: [span('↯ high')] }, { role: 'cost', rank: 8, spans: [span('$ 1.23')] }]
  expect(placedText(placeRow(record(pieces), 22, 70))).toEqual([{ col: 24, text: '↯ high │ ' }, { col: 33, text: '$ 1.23' }])
})

// The review of Doofess/better-tui#72. The row has 20 cells, 24 to 44: the 5-hour meter with its time needs 21, the 7-day
// one 13.
test('a plan meter has no place where a more important one has none, on the row or in the grey tail', () => {
  const plans = [meter('5H', 1, '→ 12345678h10m'), meter('7D', 2, '→ 5d3h')]
  expect(placeRow(record([plans[1] as (typeof plans)[0]]), 22, 75)).not.toBeNull()
  expect(placeRow(record(plans), 22, 75)).toBeNull()
  // The cache meter waits for both (the owner, 2026-12-28, Doofess/better-tui#82), though it has room.
  expect(placeRow(record([meter('↻', 6)]), 22, 75)).not.toBeNull()
  expect(placeRow(record([meter('↻', 6), ...plans]), 22, 75)).toBeNull()

  const [five, seven] = [{ ...meter('5H', 1), spans: [span('5H 100%')] }, { ...meter('7D', 2), spans: [span('7D 9%')] }]
  expect([fitPieces([five, seven], 0, 6), fitPieces([seven], 0, 6)]).toEqual(['', '7D 9%'])
})

test('two pieces a separator apart have one, whichever of them stands under a meter', () => {
  // The meter ends 36 in, and the row's end is 44, then 45: the cost starts 39 in, then 40.
  const r = record([meter('5H', 1), COST], 31)
  expect(placedText(placeRow(r, 22, 75))).toEqual([{ col: 28, text: '5H █████ │ ' }, { col: 39, text: '$1.23' }])
  expect(placedText(placeRow(r, 22, 76))).toEqual([{ col: 28, text: '5H █████' }, { col: 40, text: '$1.23' }])
  expect(placedText(placeRow(record([meter('↻', 6), meter('7D', 2)], 31, 42), 22, 120))).toEqual([{ col: 29, text: '↻ █████ │ ' }, { col: 39, text: '7D █████' }])
})

test('a piece with a place at the right end stands in line further left, where only that leaves the one before it a place', () => {
  // The row has 14 cells, and a text of the top row stands 8 in. The effort would end at the last cell, 7 in, a separator's
  // cells after the model's 5; with its text under the one above, 6 in, one blank cell is enough.
  const pieces = [{ rank: 0, role: 'model', spans: [span('✻ '), span('Son')] }, { rank: 7, role: 'effort', spans: [span('↯ '), span('xhigh')] }]
  const r = { ...record(pieces), label: 0, texts: [HINT_X + 8] }
  expect(placedText(placeRow(r, 0, 18))).toEqual([{ col: 0, text: '✻ Son' }, { col: 6, text: '↯ xhigh' }])
  expect(placedText(placeRow({ ...r, texts: [] }, 0, 18))).toEqual([{ col: 9, text: '✻ Son' }])
})

test('no other piece stands under blocks, and one before a meter has a separator', () => {
  // The blocks are 80 to 85 in and the row's end 89: neither the session time nor the cost has a place after it.
  expect(placedText(placeRow(record([COST, SESSION], 80), 22, 120))).toEqual([{ col: 66, text: '$1.23 │ ' }, { col: 74, text: '1h 33m' }])
  expect(placedText(placeRow(record([meter('7D', 2), COST], 80), 22, 120))).toEqual([{ col: 69, text: '$1.23 │ ' }, { col: 77, text: '7D █████' }])
})

test('a meter with no place under blocks has its percentage for its own and stands with the other pieces', () => {
  const r = record([meter('7D', 2), SESSION], 20) // its name would start 17 in, inside the 22-cell hint
  expect(placedText(placeRow(r, 22, 120))).toEqual([{ col: 74, text: '7D 41% │ ' }, { col: 83, text: '1h 33m' }])
  // Ranks are kept: on a narrower row the session time drops before the meter.
  expect(placedText(placeRow(r, 22, 67))).toEqual([{ col: 30, text: '7D 41%' }])
})

test('the first meter of the record has the leftmost place, though the second outranks it', () => {
  const [cache, seven] = [meter('↻', 6), meter('7D', 2)]
  expect(placedText(placeRow(record([seven], 31, 60), 22, 120))).toEqual([{ col: 28, text: '7D █████' }])
  expect(placedText(placeRow(record([cache, seven], 31, 60), 22, 120))).toEqual([{ col: 29, text: '↻ █████' }, { col: 57, text: '7D █████' }])
})

test('too narrow places nothing', () => {
  expect(placeRow(record([meter('7D', 2, '→ 3d4h'), SESSION], 31), 22, 48)).toBeNull()
})

// The hint line with a background shell, idle: live on 2.1.310 its hint read `1 shell`, `PR #66 · 1 shell` with a PR.
test('hint pieces: the pill and the PR badge apart, the separators with the text', () => {
  expect(hintPieces('PR #66 · 1 shell')).toEqual([
    { kind: 'badge', word: 'PR', mark: '#', number: '66' },
    { kind: 'text', text: ' · ' },
    { kind: 'pill', text: '1 shell' },
  ])
  expect(hintPieces('? for shortcuts · MR !7')).toEqual([
    { kind: 'text', text: '? for shortcuts · ' },
    { kind: 'badge', word: 'MR', mark: '!', number: '7' },
  ])
  expect(hintPieces('2 shells, 1 monitor').map(p => p.kind)).toEqual(['pill'])
  expect(hintPieces('3 background tasks').map(p => p.kind)).toEqual(['pill'])
  expect(hintPieces('1 shell to go').map(p => p.kind)).toEqual(['text'])
})

// The pill's labels from 2.1.332's label switch (read 2026-11-30): one count for agents, workflows, teams and scheduled tasks.
test('hint pieces: 2.1.332\'s background labels are the pill', () => {
  for (const label of [
    '1 background agent',
    '2 background agents',
    '1 background dynamic workflow',
    '3 background dynamic workflows',
    '1 team',
    '2 teams',
    '1 scheduled task',
    '2 scheduled tasks',
    '1 Artifact comment monitor',
    '2 Artifact comment monitors',
    '1 MCP task',
  ]) {
    expect(hintPieces(`PR #66 · ${label}`).map(p => p.kind)).toEqual(['badge', 'text', 'pill'])
  }
})

// The same switch's cloud labels, behind its ◇ and ◆ marks, and the three it gives a lone task with no count.
test('hint pieces: 2.1.332\'s cloud and countless labels are the pill', () => {
  for (const label of [
    '◇ 1 cloud session',
    '◇ 2 cloud sessions',
    '◇ 1 cloud dynamic workflow',
    '◇ 2 cloud dynamic workflows',
    '◇ ultraplan',
    '◇ ultraplan needs your input',
    '◆ ultraplan ready',
    'dreaming',
    'auto-mode scan',
    'saving memories',
  ]) {
    expect(hintPieces(`PR #66 · ${label}`).map(p => p.kind)).toEqual(['badge', 'text', 'pill'])
  }
  expect(hintPieces('1 cloud session').map(p => p.kind)).toEqual(['text'])
})
