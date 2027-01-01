import { expect, test } from 'claude-code/testing'
import { hintPieces } from '../hooks/hint'
import type { IconSet } from '../hooks/icons'
import { type BarData, barInk, layout, nameInk, PILL_COLOUR, palette, REFERENCE, tracks } from '../hooks/register'
import { fitPieces, placeRow } from '../hooks/row'
import { breakdown, conversations, copy, CWD, engine, HINT_ROW, IN_VSCODE, LONG, laidOut as testLinkLaidOut, measure, NOW, type On, opened, promptCache, type Raise, resized, STATUS, start, USER_SETTINGS, usage } from './engine'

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

/** A part of a hint the plugin does not know. */
const UNKNOWN = '◉ cloud'

/**
 * The hint while the pill is selected with ↓, 29 cells (2.1.358, the note cited at `CYCLE_HINTS`): the line stays Claude Code's
 * own, with the pieces in its grey tail.
 */
const SELECTED = '1 shell · enter to view tasks'
const TAILED = (columns: number) => HINT_ROW(SELECTED, columns)

/** The terminal shows links, as the test link above the prompt tells the plugin. */
const showsLinks = ($: Raise) => testLinkLaidOut($, 1)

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
  expect(await drawnLine($, TAILED(74))).toBe(`engine ${SELECTED} · ✻ Opus`)

  expect(await drawnLine($, STATUS(17))).toBe('≡  █████ → 112k')
  await time.advance(100)
  // In the engine's own tail one cell after each symbol; on the row the mod draws, in its colour.
  expect(await drawnLine($, TAILED(74))).toBe(`engine ${SELECTED} · ✻ Opus │ ◴ 1h33m`)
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
  // Doofess/better-tui#92: agent-wiki shared/notes/claude-code/2026-12-29-hint-line-agent-count-2.1.358.md, "Strings".
  [false, `${BYPASS} · ← 2 done`],
  [false, `${BYPASS} · /tasks to see subagents`],
  [true, `${BYPASS} · /tasks to see subagents · esc to interrupt`],
] as const
const DEFAULT_HINTS = [
  [false, ''],
  [false, '← for agents'],
  [false, HINT],
  [false, `${HINT} · ← for agents`],
  [false, '↓ to manage'],
  [true, 'esc to interrupt'],
  [true, 'esc to interrupt · ↓ to manage'],
  [false, '/tasks to see subagents'],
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

const textOf = (spans: readonly { text: string }[]) => spans.map(span => span.text).join('')

/**
 * The two rows of a window of `columns` as the mod works them out, with no session and no drawing: the bar, the hint line
 * behind a mode label of `label` cells with `front` before the pieces (`whole`, Claude Code's own line, where there is
 * none), and the engine's grey tail after `hint`.
 */
const laidOut = (data: BarData, set: IconSet, ink: typeof BAR_INK, columns: number) => {
  const { line, overflow } = layout(data, ink, set, columns - MARGIN)

  return {
    bar: textOf(line),
    rowOf: (label: number, front: string, whole = front) => {
      const pieces = placeRow({ ...overflow, label }, engineCells(front), columns)
      return pieces === null ? whole : pieces.reduce((row, piece) => `${row}${' '.repeat(piece.col - engineCells(row))}${textOf(piece.spans)}`, front)
    },
    // The line starts at HINT_X, a ` · ` stands before the tail, and Claude Code draws one whole up to the window's
    // columns less 3 (the test of the tail that fills its room, below).
    tailOf: (label: number, hint: string) => fitPieces(overflow.pieces, HINT_X + label + engineCells(hint) + 3, columns - 3),
  }
}

const LINUX_MARKS = { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux' }
const LABELS = { default: 19, acceptEdits: 21, auto: 18, bypassPermissions: 27, dontAsk: 18, plan: 17 }
const COMMON = [['bypassPermissions', BYPASS], ['default', HINT]] as const
/** The figures a session draws below: one plan window or two, each with no cache, a warm one and an expired one. */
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
  // One mode in one, as three took over two seconds on GitHub's Windows runner (Doofess/better-tui#116).
  ['the mode acceptEdits', {}, 'symbols', '⛊ ', [['acceptEdits', BYPASS]]],
  ['the mode auto', {}, 'symbols', '⛊ ', [['auto', BYPASS]]],
  ['the mode dontAsk', {}, 'symbols', '⛊ ', [['dontAsk', BYPASS]]],
  ['the mode plan', {}, 'symbols', '⛊ ', [['plan', BYPASS]]],
  ["a pill behind the default mode's label", {}, 'symbols', '⛊ ', [['default', '1 shell · ↓ to manage']]],
] as const
/** The cells of a mode's label, what the row has of `hint` before the pieces, and the line with no piece, behind the shield `mark`. */
const drawnBehind = (mode: keyof typeof LABELS, hint: string, mark: string) => ({
  label: LABELS[mode],
  ...(hint === BYPASS ? { front: mark.trimEnd(), whole: `${mark}${BYPASS}` } : { front: hint === HINT ? '' : '1 shell', whole: hint }),
})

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

  await showsLinks($)
  const { bar, row } = await stacked($, time, 60, `${BYPASS} · MR !1`)
  expect(bar).toBe('\u{F296} │ \u{E0A0} mr-test │ \u{F06A9} Opus 5.6 │ \u{F1C0} █████ → 34k/367k   \u{F0150} 0m')
  expect(row).toBe(`${SHIELD}  \u{F08E}\u00A0!1   7D █████ → 3d3h       $ 0.05`)
})

// The same repo with both plan windows, narrower and narrower: the shorter forms of each meter, which leave the cache meter no
// room with its name. The merge request's number gives up the two blanks of its link at 77 columns, where one cell would be left
// after them, and never its icon (Doofess/better-tui#143).
for (const [columns, row] of [
  // Both stand whole, the 7-day one under the blocks, a blank cell after the 5-hour one: no icon goes for a separator (the
  // review of pull request 78).
  [77, '⛊ ➚\u00A0!1   ◷ 5H 23% → 2h10m ▦ 7D █████ → 3d3h      $ 0.05'],
  // The ten cells before the 5-hour one are too few for `↻ Cache 99%` (Doofess/better-tui#93).
  [76, '⛊  ➚\u00A0!1          ◷ 5H █████ → 2h10m  ▦ 7D 35% │ $ 0.05'],
  // The 5-hour one gives up its time too, where the 7-day one has no place beside it otherwise.
  [73, '⛊  ➚\u00A0!1    ◷ 5H 23%         ▦ 7D 35% → 3d3h  $ 0.05'],
  [67, '⛊  ➚\u00A0!1   ◷ 5H 23%         ▦ 7D 35%    $ 0.05'],
] as const) {
  test(`at ${columns} columns with both plan windows both stand, in a shorter form where they need it, and the cache meter in none`, async ($, on) => {
    const figures = { ...usage({ startedAt: NOW - 20_000, context: { tokens: 34_000, window: 1_000_000, percent: 3.4 }, rateLimits: [limitAt('five_hour', 23, 130), limitAt('seven_day', 35, 75 * 60)], cost: { usd: 0.05 } }), promptCache: promptCache(59.5 * 60_000) }
    const time = owners(on, { usage: () => figures, breakdown: () => breakdown(400_000, 367_000), mode: () => 'dontAsk', vcs: () => copy('https://gitlab.com/Doofess/better-tui.git', 'mr-test') })
    await opened($, time, 'Opus 5.6 with high effort')

    await showsLinks($)
    expect((await stacked($, time, columns, `${BYPASS} · MR !1`)).row).toBe(row)
  })
}

// And where the branch has the top row's room (Doofess/better-tui#81), the model none on either: no meter is in the second
// row (Doofess/better-tui#84), though the 7-day one would fit at 43 columns, at its shortest.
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

// The two rows of every window are held to the owner's rules in Node (tests/row-sweeps.test.mjs, at the repository's root),
// as the layout is pure, and sweeping it here took nearly all of this suite's three and a half minutes
// (Doofess/better-tui#90). What `layout`, `placeRow` and `fitPieces` work out is what a session draws, in this runtime: at
// five widths, wide to narrow, the bar, the hint line and the grey tail of every icon set and mode. A drawing puts nothing in
// a row by its width but those three; at 150 columns with no cache no piece moves, and the cost is alone in the row.
for (const [name, options, set, mark, modes] of SETUPS) {
  test(`with ${name} a session draws the rows the layout works out`, async ($, on) => {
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

        const tail = tailOf(LABELS[mode], SELECTED)
        expect([...at, await drawnLine($, TAILED(columns))]).toEqual([...at, `engine ${SELECTED}${tail === '' ? '' : ` · ${tail}`}`])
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
  // Doofess/better-tui#93: the cache meter always says its name, so under the context meter the shield is in its way here, and
  // below it has room for its percentage alone, the 7-day meter under the blocks.
  [
    'at 87 columns the repo is the word `Git` alone, and the 7-day meter stays on the bar', 87, null, 1, WARM,
    'Git │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 125k/267k │ ▦ 7D █████ → 5d3h  ◴ 1h33m',
    '⛊                          ↻ Cache █████   62% │ $ 1.23',
  ],
  [
    'at 86 columns the 7-day meter goes, and the repo is whole again in its room', 86, null, 1, WARM,
    '⚷ Doofess/better-tui │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 125k/267k    ◴ 1h33m',
    '⛊    ↻ Cache 62%      ▦ 7D █████ → 5d3h         $ 1.23',
  ],
  [
    'at 98 columns with a repo and two windows the 5-hour meter stays on the bar, the 7-day one right under it', 98, null, 2, WARM,
    '⚷ better-tui │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 125k/267k │ ◷ 5H █████ → 2h10m   ◴ 1h33m',
    '⛊          ↻ Cache █████   62% → 37m │ ▦ 7D █████ → 5d3h    $ 1.23',
  ],
  [
    'at 98 columns with a long branch the 7-day meter has no blocks free above it, and stands without blocks where the cost keeps its place', 98, LONG_BRANCH, 1, WARM,
    '☍ feat-cache-meter-second-row │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 125k/267k                ◴ 1h33m',
    '⛊                  ↻ Cache █████   62%    ▦ 7D 20% → 5d3h │ $ 1.23',
  ],
  [
    // Doofess/better-tui#85: the place under the context meter is a plan meter's before the cache meter's.
    'at 98 columns with a long branch and two windows the 5-hour meter has the place under the context meter, and the cache meter none', 98, LONG_BRANCH, 2, WARM,
    '☍ feat-cache-meter-second-row │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 125k/267k                ◴ 1h33m',
    '⛊    ↻ Cache 62%      ◷ 5H █████ → 2h10m  ▦ 7D 20% → 5d3h │ $ 1.23',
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
    // The ticket's own drawing had the two the other way round; the cache meter's name has no room there (Doofess/better-tui#93).
    "the cache meter without blocks stands icon under the model's icon and name under its name", '0', 80, 1,
    '⚷ better-tui │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 35k/367k        ◴ 10m',
    '⛊     ↻ Cache 100%     ▦ 7D █████ → 2d7h            $ 0.42',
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

// The owner, 2026-12-29 (Doofess/better-tui#84: "when they have these brackets with 1 million context, just don't draw the
// brackets"): a name with a `(…)` at its end draws the rows of the name without it, at every width. The engine names a model
// so (`Opus 4.6 (1M context)`, 2.1.358's binary at byte 109201205; d.ts SessionContextBreakdown.modelLabel at 17291).
// A draw is handed one name, whatever its width, so every fifth width shows each form of the rows that holds it
// (Doofess/better-tui#116).
test('a model\'s name with a "(…)" at its end draws the rows of the name without it, in wide windows and narrow ones', LONG, async ($, on) => {
  let label: string | undefined = 'Fable 5.2'
  const isRefused = () => label === undefined
  const time = owners(on, { usage: () => ({ ...twoWindows(), promptCache: WARM }), model: () => 'claude-fable-5-2', label: () => label, breakdown: () => (isRefused() ? undefined : breakdown(400_000, 367_000)) })
  await opened($, time, 'Fable 5.2 with high effort')
  const rowsAt = async () => {
    await measure($)
    const rows: Record<number, { bar: string; row: string }> = {}
    for (let columns = 150; columns >= 40; columns -= 5) rows[columns] = await stacked($, time, columns)
    return rows
  }
  const plain = await rowsAt()
  expect(JSON.stringify(plain[120])).toContain('Fable 5.2 ↯')
  // On the bar with its effort, on the bar without it, on the row under it, and on neither.
  const forms = Object.values(plain).map(({ bar, row }) => (bar.includes('Fable 5.2 ↯') ? 'effort' : bar.includes('Fable 5.2') ? 'name' : row.includes('Fable 5.2') ? 'row' : 'none'))
  expect([...new Set(forms)].sort()).toEqual(['effort', 'name', 'none', 'row'])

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
    // On GitLab, where `PR #55` is no link, so it stays in Claude Code's words.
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

// The waiting count (Doofess/better-tui#92, the owner's Q181, 2026-12-29), beside the shield and beside a pill, in
// the hints 2.1.358 hands (the note of 2026-12-29 cited at `CYCLE_HINTS`): in the cells the row leaves blank, so the meter
// stands where it does without it, 49 cells after the line's start, and dim as Claude Code's hint. The bypass label leaves the
// row 22 cells before the meter, just those of `1 shell · ← 2 agents` and the two blank ones after it.
for (const [mode, label, idle, working, shown] of [
  ['bypassPermissions', 27, `${BYPASS} · ← 2 agents`, `${BYPASS} · esc to interrupt · ← 2 agents`, '⛊ ← 2 agents'],
  ['default', 19, '← 1 agent', 'esc to interrupt · ← 1 agent', '← 1 agent'],
  ['bypassPermissions', 27, '1 shell · ← 2 agents · ↓ to manage', '1 shell · esc to interrupt · ← 2 agents · ↓ to manage', '1 shell · ← 2 agents'],
  // With no room for it, it goes, whole.
  ['bypassPermissions', 27, '2 background tasks · ← 1 agent · ↓ to manage', '2 background tasks · esc to interrupt · ← 1 agent · ↓ to manage', '2 background tasks'],
] as const) {
  test(`in ${mode} beside a piece of the bar the hint ${idle} keeps "${shown}", dim, and the piece its place`, async ($, on) => {
    const time = owners(on, { mode: () => mode })
    const commands = ran(on)
    await opened($, time, 'Opus 5.6 with high effort')
    await drawnLine($, STATUS(82 - MARGIN))
    await time.advance(100)
    const row = withZero(`${shown.padEnd(49 - label)}${SEVEN}`, label, 82)
    expect([await rowText($, HINT_ROW(idle, 82)), await rowText($, WORKING(working, 82))]).toEqual([row, row])

    const ui = await $.ui.mount(HINT_ROW(idle, 82))
    const waiting = (await ui.findAll({ type: 'Text' })).filter(({ text }) => /^(?: · )?← \d agents?$/.test(text))
    expect(waiting.at(-1)?.props.color).toBe(shown.includes('←') ? INK.dim : undefined)

    // The pill stays a button beside it while idle.
    if (shown.includes('shell') || shown.includes('tasks')) {
      await ui.press({ plugin: 'better-tui', key: 'tasks' })
      expect(commands).toEqual(['tasks'])
    }

    await ui.unmount()
  })
}

// Lines that stay Claude Code's own with the pieces in their tail, their hints with them (the contract of 2026-12-27,
// Doofess/better-tui#67): the pill selected with ↓, as 2.1.358 hands it (the note cited at `CYCLE_HINTS`).
for (const isWorking of [false, true]) {
  test(`${isWorking ? 'while a turn runs' : 'idle'} the hint of a selected pill stays whole, the pieces in its tail`, async ($, on) => {
    const time = owners(on)
    await opened($, time, 'Opus 5.6 with high effort')
    await drawnLine($, STATUS(96 - MARGIN))
    await time.advance(100)

    expect(await drawnLine($, HINT_ROW(SELECTED, 96, { props: { isDraft: false, isWorking, hint: SELECTED } }))).toStartWith(`engine ${SELECTED} · `)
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

// Doofess/better-tui#92: it may be news, so it stays, dim, but no hint does beside it, and the pieces are the bar's own. The meter
// stands under the context meter, 22 cells after the bypass label.
for (const [hint, shown] of [
  [`${BYPASS} · ${UNKNOWN} · ← for agents`, `⛊ ${UNKNOWN}`],
  [`esc to interrupt · ${UNKNOWN}`, UNKNOWN],
  [`1 shell · ${UNKNOWN} · ↓ to manage`, `1 shell · ${UNKNOWN}`],
] as const) {
  test(`a part the plugin does not know stays of the hint ${hint}, and no hint, the pieces after it in the bar's colours`, async ($, on) => {
    const time = owners(on)
    await opened($, time, 'Opus 5.6 with high effort')
    await drawnLine($, STATUS(82 - MARGIN))
    await time.advance(100)

    expect(await rowText($, HINT_ROW(hint, 82))).toBe(withZero(`${shown.padEnd(22)}${SEVEN}`, 27, 82))
    const ui = await $.ui.mount(HINT_ROW(hint, 82))
    expect((await ui.findAll({ type: 'Text' })).filter(({ text }) => /^(?: · )?◉ cloud$/.test(text)).at(-1)?.props.color).toBe(INK.dim)
    expect((await ui.find({ type: 'Text', text: /^→ 5d3h$/ }))?.props.color).toBe(INK.text)
    await ui.unmount()
  })
}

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
  // The session's start writes the generated themes (#358, theme.test.tsx), and nothing else.
  const theme = /^fs\.write .*[\\/]themes[\\/]better-tui-(dark|light)\.json$/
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

  await showsLinks($)
  const asked = HINT_ROW('1 shell · PR #12 · ↓ to manage', 200)
  expect(await rowText($, asked)).toMatch(/^1 shell · {2}➚\u00A0#12 {2}· ↓ to manage {2,}\$ 0\.00$/)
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

test('while a pill is selected the engine\'s line stays and the pieces go in its tail, a meter without its blocks', async ($, on) => {
  const time = engine(on)
  await opened($, time)
  await drawnLine($, STATUS(90 - MARGIN))
  await time.advance(100)

  // The tail is one dim grey, so a meter's full and empty blocks would look alike: its percentage stays.
  const tail = await drawnLine($, TAILED(90))
  expect(tail).toStartWith(`engine ${SELECTED} · `)
  expect(tail).toContain('7D 41%')
  expect(tail).not.toContain('█')
})

// Claude Code refuses a drawing, or a hint and a tail handed on, with a control character in it (2.1.358, observed), as the
// harness does, which then draws what stands beneath. A branch's name is any text to `vcs.detect` (d.ts 2.1.358
// VcsWorkingCopy, "one line each but `branch`"): git takes U+0080 to U+009F in one, and another system may take any. A
// model's name is what the person's settings say. The engine takes none in a remote, but does take a character no one sees.
test('a control character in the branch, the model or the hint is drawn as its picture on both rows, and counts in the cut, as does one no one sees in the repo', async ($, on) => {
  const time = engine(on, {
    usage: () => usage({ rateLimits: [], cost: undefined }),
    vcs: () => copy('https://github.com/Doofess/claude\u200b-setup.git', 'fix/\u009b\u001b1'),
    label: () => 'Op\u001bus',
    mode: () => 'default',
  })
  await start($)
  expect(await drawnLine($, STATUS(200))).toStartWith('\u{F09B} Doofess/claude<U+200B>-setup │ \u{E0A0} fix/<U+009B>␛1 │ \u{F06A9} Op␛us │ ')

  // Whole the row takes 90 cells. Each width's bar ends at its last cell with the session time.
  for (const [columns, before] of [
    [90, '\u{F09B} Doofess/claude<U+200B>-setup │ '],
    [89, '\u{F09B} claude<U+200B>-setup │ \u{E0A0} fix/<U+009B>␛1 │ \u{F06A9} Op␛us │ '],
    [48, '\u{F09B} │ \u{E0A0} fix/<U+009… │ '],
  ] as const) {
    const bar = await drawnLine($, STATUS(columns))
    expect(bar).toStartWith(before)
    expect([columns, cellsOf(bar), bar.endsWith('1h33m')]).toEqual([columns, columns, true])
  }

  // Off the bar the model is on the second row, or in the grey tail behind a line that stays Claude Code's.
  await time.advance(100)
  expect(await rowText($, HINT_ROW('1 shell · ◉ clo\u001bud', 90))).toMatch(/^1 shell · ◉ clo␛ud +\u{F06A9} Op␛us$/u)
  expect(await drawnLine($, TAILED(90))).toBe(`engine ${SELECTED} · \u{F06A9} Op␛us`)
  expect(await drawnLine($, HINT_ROW(`${SELECTED} · clo\u001bud`, 90))).toBe(`engine ${SELECTED} · clo␛ud · \u{F06A9} Op␛us`)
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

    // The bar of a window of `columns`, and a tail as wide as beside a hint of 7 cells there, 22 less than the selected pill's.
    for (const [columns, tail] of tails) {
      await drawnLine($, STATUS(columns - MARGIN))
      await time.advance(100)
      expect([columns, await drawnLine($, TAILED(columns + 22))]).toEqual([columns, `engine ${SELECTED} · ${tail}`])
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
    // The cache meter says its name in every tail it is in (Doofess/better-tui#93), and where it has no room the cost has.
    '↻ Cache 62% → 37m │ ◷ 5H 23% → 2h10m │ ▦ 7D 41% → 3d4h │ $ 1.23',
    '↻ Cache 62% → 37m │ ◷ 5H 23% → 2h10m │ ▦ 7D 41% → 3d4h',
    '↻ Cache 62% │ ◷ 5H 23% → 2h10m │ ▦ 7D 41% → 3d4h',
    '◷ 5H 23% → 2h10m │ ▦ 7D 41% → 3d4h │ $ 1.23',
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

    for (let columns = 152; columns > 52; columns--) {
      const tail = (await drawnLine($, TAILED(columns))).replace(/^engine 1 shell · enter to view tasks(?: · )?/, '')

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
// just its cells: the 2 before the line, the mode label's (27 in bypass, 19 in the default mode), the hint's 29 and the
// ` · `'s 3, the run as the tail shows it, and the 3 after. The bar is drawn once, so its pieces stay the same at both
// windows.
for (const [name, options, footer, exact, rest] of [
  ['of one moved meter', {}, 97, 88, '\u{F073} 7D 41% → 3d4h'],
  ['behind the default mode\'s label', { mode: () => 'default' }, 97, 80, '\u{F073} 7D 41% → 3d4h'],
  // Two cells follow each symbol on the bar, and a meter's blocks stand there: the tail shows one cell and no blocks.
  ['of whole meters', { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux' }, 82, 107,'◷ 5H 23% → 2h10m │ ▦ 7D 41% → 3d4h'],
  // ☷ is two cells to Claude Code.
  ['with a two-cell symbol', { env: IN_VSCODE }, 85, 108,'⧗ 5H 23% → 2h10m │ ☷ 7D 41% → 3d4h'],
] as const) {
  test(`a tail ${name} that fills the room exactly is whole, and a cell less drops its last piece`, async ($, on) => {
    const time = engine(on, { mode: () => 'bypassPermissions', ...options })
    await opened($, time)
    await drawnLine($, STATUS(footer))
    await time.advance(100)

    expect(await drawnLine($, TAILED(exact))).toBe(`engine ${SELECTED} · ${rest} │ $ 1.23`)
    expect(await drawnLine($, TAILED(exact - 1))).toBe(`engine ${SELECTED} · ${rest}`)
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

// Doofess/better-tui#143 (the owner, 2027-01-01: "Can the PR link in the status bar have the same visual design as a PR link in
// the session transcript?", and "A link icon should be there too"): the web icon and the number, all of it the link, in the
// link's blue on its fill over the line, or over the line alone under NO_COLOR. Beside the pill too, a button while idle.
const [ON_GITHUB, ON_GITLAB] = ['https://github.com/Doofess/claude-setup.git', 'https://gitlab.com/grp/proj.git']
for (const [name, env, icon, look] of [
  ['the Nerd Font icons on dark', {}, '\u{F08E}\u00A0', nameInk(REFERENCE)],
  ['the Symbol icons on light', { BETTER_TUI_NERD_FONT: '0', TERMINAL_BACKGROUND: '#F6F5F3' }, '➚\u00A0', nameInk('#f6f5f3')],
  ['the Symbol icons under NO_COLOR', { BETTER_TUI_NERD_FONT: '0', NO_COLOR: '1' }, '➚\u00A0', undefined],
] as const) {
  for (const [remote, words, number, href] of [
    [ON_GITHUB, 'PR #66', '#66', 'https://github.com/Doofess/claude-setup/pull/66'],
    [ON_GITLAB, 'MR !66', '!66', 'https://gitlab.com/grp/proj/-/merge_requests/66'],
  ] as const) {
    test(`with ${name} ${words} is drawn as a web link of the transcript`, async ($, on) => {
      engine(on, { env, vcs: () => copy(remote) })
      await start($)
      await showsLinks($)

      for (const hint of [`${HINT} · ${words}`, `${words} · 1 shell · ↓ to manage`]) {
        const ui = await $.ui.mount(HINT_ROW(hint, 200))
        // The innermost, as idle each part before a pill stands in a Text of its own.
        const link = (await ui.findAll({ type: 'Text' })).findLast(({ text }) => text === ` ${icon}${number} `)
        expect([hint, link?.props.color, link?.props.backgroundColor, link?.props.underline, link?.props.dir]).toEqual([hint, look?.link, look?.fill, true, 'ltr'])
        expect((await ui.findAll({ type: 'Link' })).map(({ props }) => [props.href, props.label])).toEqual([[href, ` ${icon}${number} `]])
        // The icon stands in the word's place.
        expect(await ui.find({ type: 'Text', text: /^[PM]R / })).toBeUndefined()
        await ui.unmount()
      }
    })
  }
}

// As a page on a tool row: Claude Code writes a link's address after it in a terminal that shows none (d.ts 2.1.358 LinkProps,
// 8644), which the row has no cells for.
test('until the terminal is known to show links, and where it does not, the number is no link; the newest answer counts', async ($, on) => {
  engine(on, { vcs: () => copy(ON_GITHUB) })
  await start($)
  const drawn = async () => {
    const ui = await $.ui.mount(HINT_ROW(`${HINT} · PR #66`, 200))
    const [text, links] = [await line(ui as never), await ui.findAll({ type: 'Link' })]
    await ui.unmount()
    return [/^( ?\S.*?) {2,}/.exec(text)?.[1], links.length]
  }

  expect(await drawn()).toEqual(['PR #66', 0])
  await showsLinks($)
  expect(await drawn()).toEqual([' \u{F08E}\u00A0#66', 1])
  await testLinkLaidOut($, 44)
  expect(await drawn()).toEqual(['PR #66', 0])
})

test('a number that is no link stays dim words, a mark in the warning colour and the number in text, with no line and no fill', async ($, on) => {
  engine(on, { vcs: () => copy(ON_GITLAB) })
  await start($)
  await showsLinks($)

  for (const hint of [`${HINT} · PR #66`, 'PR #66 · 1 shell']) {
    const ui = await $.ui.mount(HINT_ROW(hint, 110))
    for (const [text, colour] of [['PR ', INK.dim], ['#', INK.warningMark], ['66', INK.text]] as const) {
      const { props } = (await ui.findAll({ type: 'Text' })).find(each => each.text === text) ?? {}
      expect([hint, text, props?.color, props?.underline === true, props?.backgroundColor]).toEqual([hint, text, colour, false, undefined])
    }
    expect(await ui.find({ type: 'Link' })).toBeUndefined()
    await ui.unmount()
  }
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

    await showsLinks($)
    const ui = await $.ui.mount(HINT_ROW(badge, 200))
    expect((await ui.find({ type: 'Link' }))?.props.href).toBe(href)
    // One with no link does not look like one, and the row is the plugin's all the same, the cost at its end.
    expect(await line(ui as never)).toMatch(href === undefined ? /^[PM]R [#!]12 {2,}\$ 0\.00$/ : /^ ➚\u00A0[#!]12 {3,}\$ 0\.00$/)
    await ui.unmount()
  })
}

test("in a linked worktree the PR badge's repo comes from the main working tree's config", async ($, on) => {
  const main = 'C:/dev/better-tui'
  const files = { [`${main}/.git/config`]: REMOTES(['origin', FORK], ['upstream', PARENT, 'base']) }
  const time = owners(on, { mode: () => 'default', vcs: () => ({ ...copy(FORK, 'main'), mainRoot: main }), files })
  await opened($, time, 'Opus 5.6 with high effort')

  await showsLinks($)
  const ui = await $.ui.mount(HINT_ROW('PR #12', 200))
  expect((await ui.find({ type: 'Link' }))?.props.href).toBe('https://github.com/Doofess/better-tui/pull/12')
  await ui.unmount()
})

test('beside a hint, a badge the plugin cannot link is drawn without a link, and the hint goes', async ($, on) => {
  const time = owners(on, { mode: () => 'default', vcs: () => copy('https://git.example.com/a/bb.git', 'main') })
  await opened($, time, 'Opus 5.6 with high effort')
  await showsLinks($)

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

  await showsLinks($)
  expect((await stacked($, time, 82, 'PR #12')).row).toEndWith(`${' '.repeat(24)}${withZero(SEVEN, 49, 82)}`)
  const ui = await $.ui.mount(HINT_ROW('PR #12', 82))
  expect((await ui.find({ type: 'Link' }))?.props.href).toBe('https://github.com/Doofess/better-tui/pull/12')
  await ui.unmount()
})

// Doofess/better-tui#76: the link comes from the repo itself, not from the form the bar has room for.
test('a pull request\'s number keeps its link in every form of the repo', async ($, on) => {
  const time = owners(on, { mode: () => 'default' })
  await opened($, time, 'Opus 5.6 with high effort')

  await showsLinks($)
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
  await showsLinks($)

  // At 80 the 7-day meter fits between it and the cost, right under the 5-hour one, with no hint beside it
  // (Doofess/better-tui#67); the badge's number is its link.
  for (const columns of [80, 124]) {
    const ui = await $.ui.mount(HINT_ROW(`${BYPASS} · PR #328`, columns))
    expect([columns, (await ui.find({ type: 'Link' }))?.props.href]).toEqual([columns, 'https://github.com/Doofess/claude-setup/pull/328'])
    expect([columns, (await ui.find({ type: 'Text', text: /^ ?\u{F08E}\u00A0#328 ?$/u }))?.props.underline]).toEqual([columns, true])
    await ui.unmount()
  }
  const row = await drawnLine($, HINT_ROW(`${BYPASS} · PR #328`, 80))
  expect(row).toMatch(/^\u{F0BC5} {1,2}\u{F08E}\u00A0#328 {2,}\u{F073} 7D █{5} → 3d4h {2,}\$ 1\.23$/u)

  // No PR on the branch, no badge: the mod adds none of its own.
  expect(await drawnLine($, HINT_ROW(BYPASS, 80))).not.toMatch(/#|\u{F08E}/u)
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
