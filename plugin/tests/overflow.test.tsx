import { expect, test } from 'claude-code/testing'
import type { IconSet } from '../hooks/icons'
import { type BarData, barInk, fitPieces, hintPieces, layout, PILL_COLOUR, palette, placeRow, REFERENCE, tracks } from '../hooks/register'
import { breakdown, conversations, copy, engine, HINT_ROW, IN_VSCODE, measure, NOW, type On, opened, promptCache, type Raise, STATUS, start, USER_SETTINGS, usage } from './engine'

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

// At a 122-column window the footer has 118 cells, 9 of them the session time's and its gap's (Doofess/better-tui#43): in
// the 109 left the bar drops both reset times and the cost (statusbar.py's
// test_layout_lists_the_dropped_pieces_in_display_order). The tests that need both reset times dropped draw at 118 and
// 122 for it; the rest, which need only the cost dropped, at 127 and 131.
test("the pieces a narrow window drops go on the hint line: each reset time after its window's name, the cost at the margin", async ($, on) => {
  const time = engine(on)
  await opened($, time)

  const bar = await drawnLine($, STATUS(118))
  const row = await drawnLine($, HINT_ROW(HINT, 122))
  expect(bar).not.toContain('2h10m')
  expect(bar).toEndWith(`  ${CLOCK} 1h33m`)
  // The names stand 16 cells apart, as the meters' do (the test below): 10 cells of the first text, then 6 blank.
  expect(row).toMatch(/^ {2,}5H → 2h10m {6}7D → 3d4h {2,}\$ 1\.23$/)
  expect(row).not.toContain('1h33m')
  expect(19 + cellsOf(row)).toBe(122 - MARGIN) // the default mode's label is the engine's
})

/** Screen column after a drawn line's last cell, `label` cells of the engine's before it: ☷ is two cells to Claude Code. */
const endColumn = (text: string, label = 0) => HINT_X + label + cellsOf(text) + (text.match(/☷/g)?.length ?? 0)

/** A row that ends in a meter's reset time or the cost, two blank cells at least before the pieces, whatever the hint. */
const PIECES_AT_END = / {2,}\S.*(?:→ \w+|\$ \d+\.\d\d)$/

// Doofess/better-tui#52: the cost on the hint line and the session time on the bar end in one screen column, the last of
// the footer's (2.1.358, measured: agent-wiki shared/notes/claude-code/2026-12-25-hint-line-right-limit-2.1.358.md). Each
// width leaves the session time on the bar, and room for a group at the hint line's right end.
for (const [name, options] of [
  ['the Nerd Font icons', {}],
  ['the Symbol icons', { env: { BETTER_TUI_NERD_FONT: '0' } }],
  ["Linux's Symbol icons", { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux' }],
  ["the Symbol icons of VS Code's terminal on Windows", { env: IN_VSCODE }],
  ['no colour', { env: { NO_COLOR: '1' } }],
] as const) {
  test(`with ${name} the hint line's right end is the session time's column, in a wide, a middling and a narrow window`, async ($, on) => {
    const time = engine(on, { ...options, mode: () => 'bypassPermissions' })
    await opened($, time)

    for (const columns of [131, 95, 70]) {
      const bar = await drawnLine($, STATUS(columns - MARGIN))
      await time.advance(100)
      const row = await drawnLine($, HINT_ROW(BYPASS, columns))
      expect([columns, bar]).toEqual([columns, expect.stringMatching(/1h33m$/)])
      expect([columns, row]).toEqual([columns, expect.stringMatching(PIECES_AT_END)])
      expect([columns, endColumn(row, 27)]).toEqual([columns, endColumn(bar)])
    }
  })
}

// The fifth icon set, the word labels, is drawn after a hot reload until the environment's own set is found after the
// draw, so here `register` runs with no session.start and no time passes between the draws.
test("with word labels, before a hot reload has found the icons, the hint line's right end is the session time's column, in a wide, a middling and a narrow window", async ($, on) => {
  engine(on, { env: { BETTER_TUI_NERD_FONT: '0' }, mode: () => 'bypassPermissions' })
  await measure($)

  // At 70 the labels have given up their room: the names stand alone, with no ⚷ or ☍ of the Symbol icons.
  for (const [columns, names] of [
    [136, 'Repo → Doofess/claude-setup │ Branch → main │ '],
    [100, 'Repo → Doofess/claude-setup │ Branch → main │ '],
    [70, 'claude-setup │ main │ '],
  ] as const) {
    const bar = await drawnLine($, STATUS(columns - MARGIN))
    const row = await drawnLine($, HINT_ROW(BYPASS, columns))
    expect([columns, bar.slice(0, names.length)]).toEqual([columns, names])
    expect([columns, bar]).toEqual([columns, expect.stringMatching(/1h33m$/)])
    expect([columns, row]).toEqual([columns, expect.stringMatching(PIECES_AT_END)])
    expect([columns, endColumn(row, 27)]).toEqual([columns, endColumn(bar)])
  }
})

// Doofess/better-tui#42 (the owner's Q103, 2026-12-24): a reset time whose meter stays on the bar says whose it is, its
// window's name right under the meter's own. Each footer width leaves both plan meters on the bar and neither reset
// time. `wide`: the cells Claude Code counts past the characters before the 7-day name on the bar, ☷'s second.
for (const [name, options, columns, wide] of [
  ['the Nerd Font icons', {}, 118, 0],
  ['the Symbol icons', { env: { BETTER_TUI_NERD_FONT: '0' } }, 118, 0],
  ["Linux's Symbol icons", { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux' }, 138, 0],
  ["the Symbol icons of VS Code's terminal on Windows", { env: IN_VSCODE }, 126, 1],
] as const) {
  test(`with ${name} each moved reset time's name stands under its meter's name on the bar, in its colour`, async ($, on) => {
    const time = engine(on, options)
    await opened($, time)

    const status = await $.ui.mount(STATUS(columns))
    const bar = await line(status as never)
    expect(bar).toMatch(/5H █{8} │ \S+ +7D █{8} {2,}\S+ +1h33m$/)
    const ui = await $.ui.mount(HINT_ROW(HINT, columns + MARGIN))
    const row = await line(ui as never)

    expect(hintColumn(row, '5H → 2h10m  ', 19)).toBe(HINT_X + cellsBefore(bar, '5H'))
    expect(hintColumn(row, '7D → 3d4h  ', 19)).toBe(HINT_X + cellsBefore(bar, '7D') + wide)
    // The meter's icon is not drawn again: blank cells stand before each name.
    expect(row).toMatch(/ {2}5H → 2h10m {2,}7D → 3d4h {2}/)

    for (const [window, reset] of [['5H', '→ 2h10m'], ['7D', '→ 3d4h']] as const) {
      const onBar = await status.find({ type: 'Text', text: new RegExp(`^${window}$`) })
      const moved = await ui.find({ type: 'Text', text: new RegExp(`^${window}$`) })
      expect([window, moved?.props.color]).toEqual([window, INK.meterLow])
      expect([window, onBar?.props.color]).toEqual([window, INK.meterLow])
      expect([reset, (await ui.find({ type: 'Text', text: new RegExp(`^${reset}$`) }))?.props.color]).toEqual([reset, INK.text])
    }

    await status.unmount()
    await ui.unmount()
  })
}

// Doofess/better-tui#71 (the owner, 2026-12-27): under its own meter the cache's moved time has no icon, which would stand
// under the meter's own; its arrow stands under the meter's first block. The widths leave the cache meter on the bar and
// its time not.
for (const [name, options, columns, icon] of [
  ['the Nerd Font icons', {}, 148, '\u{F01E} '],
  ['the Symbol icons', { env: { BETTER_TUI_NERD_FONT: '0' } }, 148, '↻ '],
  ["Linux's Symbol icons", { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux' }, 169, '↻  '],
  ["the Symbol icons of VS Code's terminal on Windows", { env: IN_VSCODE }, 158, '↻  '],
] as const) {
  test(`with ${name} the cache meter's moved time stands under the meter's first block, with no icon`, async ($, on) => {
    const time = engine(on, { ...options, usage: () => usage({ promptCache: promptCache(28 * 60_000) }) })
    await opened($, time)

    const bar = await drawnLine($, STATUS(columns))
    expect(bar).toContain(` │ ${icon}████████ 47% │ `)
    const ui = await $.ui.mount(HINT_ROW(HINT, columns + MARGIN))
    const row = await line(ui as never)
    expect(row).toMatch(/^ {2,}→ 28m {2}/)
    expect(hintColumn(row, '→ 28m', 19)).toBe(blockColumn(bar, icon))
    expect((await ui.find({ type: 'Text', text: /^→ 28m$/ }))?.props.color).toBe(INK.text)
    await ui.unmount()
  })
}

// Doofess/better-tui#43: the session time leaves the bar last, where the context meter does not fit beside it. The Linux
// set's 23-cell meter, two blank cells and the time's 8 are 33, a 37-column window's footer. Outside a repo, with no
// plan window or cost reported, the model alone is on the hint line before it. The hint line lays out at the status
// line's own width; it is drawn 19 cells wider here, the default mode's label's, so there is room to see the time on it.
test('one column too narrow for the context meter and the session time, the time goes to the hint line, behind the pieces that went before', async ($, on) => {
  const time = engine(on, {
    usage: () => usage({ rateLimits: [], cost: undefined }),
    vcs: () => null,
    env: { BETTER_TUI_NERD_FONT: '0' },
    platform: () => 'linux',
    mode: () => 'default',
  })
  await start($)

  expect(await drawnLine($, STATUS(33))).toBe('≡  ████████ → 112k/267k  ◴  1h33m')
  await time.advance(100)
  expect(await drawnLine($, TAILED(37 + 19))).toBe(`engine ${UNKNOWN} · ✻ Opus`)

  expect(await drawnLine($, STATUS(32))).toBe('≡  ████████ → 112k/267k')
  await time.advance(100)
  // In the engine's own tail one cell after each symbol; on the row the mod draws, in its colour.
  expect(await drawnLine($, TAILED(36 + 19))).toBe(`engine ${UNKNOWN} · ✻ Opus │ ◴ 1h33m`)
  const ui = await $.ui.mount(HINT_ROW('1 shell', 36 + 19))
  const texts = (await ui.findAll({ type: 'Text' })).map(t => [t.text, t.props.color])
  expect(texts.slice(-2)).toEqual([['◴  ', INK.permission], ['1h33m', INK.permission]])
  await ui.unmount()
})

/** The bar and the hint line at a window of `columns`, the hint the default mode's. */
const both = async ($: Raise, columns: number) => ({
  bar: await drawnLine($, STATUS(columns - MARGIN)),
  row: await drawnLine($, HINT_ROW(HINT, columns)),
})

/** The widest window, from 204 columns down, whose bar and hint line pass `test`. */
const widest = async ($: Raise, test: (bar: string, row: string) => boolean) => {
  for (let columns = 204; columns > 60; columns--) {
    const { bar, row } = await both($, columns)

    if (test(bar, row)) {
      return { columns, bar, row }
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
  expect(row).toContain('7D ████████ → 3d4h')
  expect(bar).not.toContain('3d4h')
  // Once only: the reset is not also under a bar or at the margin.
  expect(row.split('3d4h').length).toBe(2)
})

// statusbar.py's test_moved_bar_lines_up_under_the_last_top_bar.
// On screen; bar.test.tsx has the record's columns where two move, and where a reset is under the last bar.
test('a moved meter lines up on the hint line under the last meter left on the bar', async ($, on) => {
  engine(on)
  await start($)

  const { bar, row } = await widest($, bar => !bar.includes('7D'))
  expect(hintBlock(row, '7D') + 19).toBe(blockColumn(bar, '5H'))
})

/** The figures of the owner's session of Doofess/better-tui#55: the 7-day window alone, no request made yet. */
const oneWindow = (cost = 0) =>
  usage({
    startedAt: NOW - 8 * 60_000,
    context: { tokens: 0, window: 1_000_000, percent: 0 },
    rateLimits: [{ kind: 'seven_day', percentUsed: 20, resetsAt: new Date(NOW + (5 * 86400 + 3 * 3600 + 30) * 1000).toISOString() }],
    cost: { usd: cost },
  })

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
const SEVEN = '▦ 7D ████████ → 5d3h'

/** A drawn hint line's whole text, the pill's Button among it. */
const rowText = async ($: Raise, target: Parameters<Raise['ui']['mount']>[0]) => {
  const ui = await $.ui.mount(target)
  const text = (await ui.find({ type: 'Box' }))?.text ?? (await line(ui as never))
  await ui.unmount()
  return text
}

// Doofess/better-tui#67 (the owner, 2026-12-27: "Always hide the hints ... If there's nothing else to show, then we can
// show the hints"). Each hint as 2.1.358 hands it, in each mode it was seen in, idle and while a turn runs (observed:
// agent-wiki shared/notes/claude-code/2026-12-27-hint-line-hint-strings-and-pills-2.1.358.md, section 1). At 96 columns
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
  test(`in ${mode} a row with a piece of the bar holds no hint, and a row without one is Claude Code's own`, async ($, on) => {
    const time = owners(on, { mode: () => mode })
    await opened($, time, 'Opus 5.6 with high effort')

    for (const [isWorking, hint] of hints) {
      const asked = (columns: number) => HINT_ROW(hint, columns, { props: { isDraft: false, isWorking, hint } })
      await drawnLine($, STATUS(96 - MARGIN))
      await time.advance(100)
      expect([hint, isWorking, await drawnLine($, asked(96))]).toEqual([hint, isWorking, `${shield.padEnd(49 - label)}${SEVEN}`])

      await drawnLine($, STATUS(200 - MARGIN))
      await time.advance(100)
      expect([hint, isWorking, await drawnLine($, asked(200))]).toEqual([hint, isWorking, `engine ${shield === '' ? '' : `${shield} `}${hint}`])
    }
  })
}

// Doofess/better-tui#55 (the owner's Q124, 2026-12-26): a moved meter stands under the context meter. The hint line
// starts after the bypass label's 27 cells.
for (const columns of [96, 78, 63]) {
  test(`at ${columns} columns the 7-day meter stands under the context meter, the shield alone before it`, async ($, on) => {
    const time = owners(on)
    await opened($, time, 'Opus 5.6 with high effort')

    const { bar, row } = await stacked($, time, columns)
    expect(bar).not.toContain('7D')
    expect(row).toMatch(/▦ 7D █{8} → 5d3h/)
    expect(row.split(/ {2,}/)[0]).toBe('⛊')
    expect(hintBlock(row, '7D') + 27).toBe(blockColumn(bar, '≡'))
  })
}

// Doofess/better-tui#61: with no colour the full and the empty blocks look the same, so the percentage stays.
test('with no colour a moved meter says in percent how full it is', async ($, on) => {
  const time = owners(on, { env: { BETTER_TUI_NERD_FONT: '0', NO_COLOR: '1' } })
  await opened($, time, 'Opus 5.6 with high effort')

  const { bar, row } = await stacked($, time, 96)
  expect(bar).toContain('≡ ████████ 0%  0/267k │ $ 0.00 ')
  expect(row).toBe(`⛊${' '.repeat(21)}▦ 7D ████████ 20%  → 5d3h`)
  expect(hintBlock(row, '7D') + 27).toBe(blockColumn(bar, '≡'))
})

// The rows are worked out from the cells of each piece: after the bypass label's 27 the row has the window's less 31, the
// meter with its reset time takes 20, a cost of $0 and the effort 6 each, one of $10 or more 7, a separator 3, and the
// shield keeps two blank cells after it. Under the context meter the moved one ends 8 cells before the row does where the
// bar has no blank cell to spare: a cost of 6 has room there, one of 7 none.
for (const [columns, cost, why, expected] of [
  [72, 0, 'the cost has room after the meter, stacked', `⛊${' '.repeat(12)}${SEVEN}  $ 0.00`],
  [72, 12.34, 'the cost has room before the meter, still stacked', `⛊${' '.repeat(2)}$ 12.34 │ ${SEVEN}`],
  [70, 12.34, 'the meter and the cost have room side by side, though not stacked', `⛊${' '.repeat(8)}${SEVEN} │ $ 12.34`],
  [62, 0, 'the meter, which the bar keeps longer than the cost, has room', `⛊${' '.repeat(10)}${SEVEN}`],
  [55, 0, 'the effort and the cost have room, the meter none beside the effort', `⛊${' '.repeat(8)}↯ high │ $ 0.00`],
] as const) {
  test(`at ${columns} columns and $${cost}, behind the shield alone: ${why}`, async ($, on) => {
    const time = owners(on, {}, 'main', cost)
    await opened($, time, 'Opus 5.6 with high effort')

    expect((await stacked($, time, columns)).row).toBe(expected)
  })
}

// Outside a repo the bar opens with the model, so the 7-day meter's name, still on the bar, is 44 cells in and 17 after
// the label.
test('a reset time stands under its meter\'s name where the hint would have reached it', async ($, on) => {
  const time = owners(on, { vcs: () => null })
  await opened($, time, 'Opus 5.6 with high effort')

  const { bar, row } = await stacked($, time, 65)
  expect(bar).toMatch(/▦ 7D █{8} {2}◴ 8m$/)
  expect(row).toBe(`⛊${' '.repeat(16)}7D → 5d3h${' '.repeat(2)}$ 0.00`)
  expect(hintColumn(row, '7D', 27)).toBe(HINT_X + cellsBefore(bar, '7D'))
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
    ...(cache === undefined ? {} : { cache: { expiresAt: cache.expiresAt, ttl: 60 * 60_000, isWarm: cache.isWarm } }),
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
    overflow,
    rowOf: (label: number, front: string, whole = front) => {
      const pieces = placeRow({ ...overflow, label }, engineCells(front), columns)
      return pieces === null ? whole : pieces.reduce((row, piece) => `${row}${' '.repeat(piece.col - engineCells(row))}${textOf(piece.spans)}`, front)
    },
    // The line starts at HINT_X, a ` · ` stands before the tail, and Claude Code draws one whole up to the window's
    // columns less 3 (the test of the tail that fills its room, below).
    tailOf: (label: number, hint: string) => fitPieces(overflow.pieces, HINT_X + label + engineCells(hint) + 3, columns - 3),
  }
}

// At 106 columns the bar keeps the 5-hour meter without its reset time. Its name is 52 cells after the label: the reset
// time (10 cells) under it, a separator and the moved 7-day meter (20) need 85 of the row's 75. Side by side the three
// pieces take 42, from 33 cells in, or 41 behind the default mode's shorter label.
for (const [hint, shown, mode] of [
  [BYPASS, '⛊'.padEnd(33), 'bypassPermissions'],
  [`${BYPASS} · PR #55`, '⛊ PR #55'.padEnd(33), 'bypassPermissions'],
  [HINT, ' '.repeat(41), 'default'],
] as const) {
  test(`a reset time a moved meter leaves no place under its own stands ahead of it, where the hint was ${hint}`, async ($, on) => {
    const time = owners(on, { usage: twoWindows, mode: () => mode, vcs: () => copy('https://gitlab.com/Doofess/better-tui.git', 'main') })
    await opened($, time, 'Opus 5.6 with high effort')

    const { bar, row } = await stacked($, time, 106, hint)
    expect(bar).toMatch(/◷ 5H █{8} {2,}◴ 1h33m$/)
    expect(row).toBe(`${shown}5H → 2h10m │ ${SEVEN} │ $ 1.23`)
  })
}

// Every window, one column at a time (Doofess/better-tui#60, #55, #42), in each icon set and mode, with one plan window and
// with two. The rows are `layout`'s and `placeRow`'s own, with no session and no drawing (`laidOut`), as a drawing at every
// width took the suite over a minute; the test after this one holds what a session draws to them. A mode is only its
// label's width and what the row keeps of its hint to them, so dontAsk, whose label is as wide as auto's, is in that test
// alone.
//
// What the row must hold is worked out from the bar's text and the cells of the pieces alone, each read off a bar
// wide enough for all of them: `room` cells after the mode label's `label` (2.1.358, measured: the note cited in the test
// of the right ends, above). The pieces stand each in its place: a reset time under its meter's name, the moved meters
// side by side under the bar's last one or a separator after that reset time, the others two blank cells after them or a
// separator before one of them. Or they stand side by side at the row's end, the reset times first. A piece that has room
// in either, beside the shield or the pill and the pieces that outrank it, is drawn; its place comes before the row's end.
// A moved plan meter and its reset time are one piece. No hint is on a row with a piece (Doofess/better-tui#67).
//
// The same with a prompt cache, warm and expired (Doofess/better-tui#30, the contract and the lead's answers of
// 2026-12-26). A moved cache meter comes after every plan meter and reset time, and its place is under the context meter
// while a plan meter is on the bar, a separator after the moved plan meters where none is. Its time is a piece of its own,
// which stands after its meter, or, where that stays on the bar, alone under its first block, and after the meter's icon at
// the row's end (`atEnd`, Doofess/better-tui#71); it is left out where the moved plan meters would have their place only
// without it.
type Piece = { text: string; atEnd?: string; kind: 'reset' | 'meter' | 'cache' | 'time' | 'other'; col: number }
const LINUX_MARKS = { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux' }
const LABELS = { default: 19, acceptEdits: 21, auto: 18, bypassPermissions: 27, dontAsk: 18, plan: 17 }
const COMMON = [['bypassPermissions', BYPASS], ['default', HINT]] as const
/** The figures the widths are swept with: one plan window or two, each with no cache, a warm one and an expired one. */
const FIGURES = [1, 2].flatMap(windows =>
  ([['no cache', undefined], ['a warm cache', WARM], ['an expired cache', EXPIRED]] as const).map(
    ([cached, cache]) => [windows, cached, cache, { ...(windows === 2 ? twoWindows() : oneWindow()), promptCache: cache }] as const,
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
/** The cells of a mode's label, what the row has of `hint` before the pieces, and the line with no piece, behind the shield `mark`. */
const drawnBehind = (mode: keyof typeof LABELS, hint: string, mark: string) => ({
  label: LABELS[mode],
  ...(hint === BYPASS ? { front: mark.trimEnd(), whole: `${mark}${BYPASS}` } : { front: hint === HINT ? '' : '1 shell', whole: hint }),
})

/**
 * Whether a hint line, `before` cells into the status line's row, draws the cache meter's icon before a time that starts
 * under that same meter, still on the bar (Doofess/better-tui#71).
 */
const iconUnderMeter = (bar: string, row: string, before: number) => {
  const [, ahead = '', meter = ''] = /^(.*)([↻\u{F01E}] +█{8} \d+%)/u.exec(bar) ?? []
  const [, front] = /^(.*[↻\u{F01E}] +)→/u.exec(row) ?? []
  const col = before + engineCells(front ?? '') - engineCells(ahead)
  return meter !== '' && front !== undefined && col >= 0 && col < engineCells(meter)
}

for (const [name, , set, mark, modes] of SETUPS) {
  for (const [windows, cached, cache, figures] of FIGURES) {
    test(`with ${name}, ${windows} plan window${windows === 1 ? '' : 's'} and ${cached}, no piece that has room is missing at any width, and no hint stands beside one`, () => {
      // The word labels are drawn after a hot reload, when no effort is known yet (the test below).
      const isWords = set === 'words'
      const data = gathered(figures, isWords ? null : 'high')
      const ink = name === 'no colour' ? NO_INK : BAR_INK

      const wide = laidOut(data, set, ink, 304).bar
      expect(/^Repo → \S/.test(wide)).toBe(isWords) // Linux's marks have two cells after them
      const wideParts = wide.split(' │ ')
      const [, model = '', effort] = /^(.+?)(?: (\S+ +high))?$/.exec(wideParts[2] ?? '') ?? []
      const [cost = ''] = /\$ [\d.]+/.exec(wide) ?? []
      const meters = ['5H', '7D'].flatMap(window => wideParts.filter(part => part.includes(`${window} █`)).map(text => ({ window, text })))
      expect([model.endsWith('Opus 5.6'), effort === undefined, meters.length]).toEqual([true, isWords, windows])
      // The cache meter, the piece after the context meter: its icon and the cells after it, itself, and its time.
      const [, cacheIcon = '', cacheText = '', cacheTime] = /^(\S +)(█{8} \d+%)(?: {2}(→ 37m))?$/.exec(cache === undefined ? '' : (wideParts[4] ?? '')) ?? []
      const cacheMeter = `${cacheIcon}${cacheText}`
      expect([cacheMeter !== '', cacheTime !== undefined]).toEqual([cache !== undefined, cache?.isWarm === true])
      const kinds = new Set<string>()

      // A cache makes the bar wider: from 175 the pieces start to drop on it too.
      for (let columns = cache === undefined ? 150 : 175; columns > 44; columns--) {
        const { bar, rowOf } = laidOut(data, set, ink, columns)

        for (const [mode, hint] of modes) {
          if (mode === 'dontAsk') {
            continue
          }

          const at = [mode, columns]
          const { label, front, whole } = drawnBehind(mode, hint, mark)
          const row = rowOf(label, front, whole)
          const room = columns - MARGIN - label
          const onRow = (text: string) => engineCells(bar.slice(0, bar.indexOf(text))) - label

          // The moved pieces, the one that drops last first, `col` the place of a reset time and of the first moved meter.
          const isOn = (text: string) => bar.includes(text)
          const lastMeter = engineCells(bar.slice(0, bar.lastIndexOf(' █') + 1)) - label
          const contextMeter = engineCells(bar.slice(0, bar.indexOf(' █') + 1)) - label
          const isPlanOnBar = meters.some(({ window }) => isOn(`${window} █`))
          const isCacheMoved = cache !== undefined && !isOn(cacheMeter)
          const moved: Piece[] = [
            ...(isOn('Opus') ? [] : [model]).map(text => ({ text, kind: 'other' as const, col: 0 })),
            ...(isOn('high') || effort === undefined ? [] : [effort]).map(text => ({ text, kind: 'other' as const, col: 0 })),
            ...meters.filter(({ window }) => !isOn(`${window} █`)).map(({ text }) => ({ text, kind: 'meter' as const, col: lastMeter - engineCells(text.split('█')[0] ?? '') })),
            ...meters.flatMap(({ window, text }) => {
              const reset = /→ \w+$/.exec(text)?.[0] ?? ''
              return isOn(`${window} █`) && !isOn(reset) ? [{ text: `${window} ${reset}`, kind: 'reset' as const, col: onRow(`${window} █`) }] : []
            }),
            ...(isCacheMoved ? [{ text: cacheMeter, kind: 'cache' as const, col: contextMeter - engineCells(cacheIcon) }] : []),
            ...(cacheTime === undefined || isOn(`${cacheMeter}  ${cacheTime}`)
              ? []
              : isCacheMoved
                ? [{ text: `${cacheMeter}  ${cacheTime}`, kind: 'time' as const, col: 0 }]
                : [{ text: cacheTime, atEnd: `${cacheIcon}${cacheTime}`, kind: 'reset' as const, col: onRow(cacheText) }]),
            ...(isOn('$') ? [] : [{ text: cost, kind: 'other' as const, col: 0 }]),
          ]
          /** The pieces side by side, a moved cache meter's time with its meter. */
          const total = (pieces: Piece[], textOf = (piece: Piece) => piece.text) =>
            engineCells(pieces.filter(piece => piece.kind !== 'cache' || !pieces.some(other => other.kind === 'time')).map(textOf).join(' │ '))
          const textAtEnd = (piece: Piece) => piece.atEnd ?? piece.text
          const from = front === '' ? 0 : engineCells(front) + 2
          const isCache = (piece: Piece) => piece.kind === 'cache' || piece.kind === 'time'
          /** Each time and the meters with their places, left to right, the plan meters as one; undefined where a moved plan meter is left out. */
          const placesOf = (pieces: Piece[]) => {
            const resets = pieces.filter(piece => piece.kind === 'reset').map(piece => ({ from: piece.col, to: piece.col + total([piece]) }))
            const moving = pieces.filter(piece => piece.kind === 'meter')
            const start = Math.max(moving[0]?.col ?? 0, ...resets.map(reset => reset.to + 3))
            const plans = moving.length === 0 ? [] : [{ from: start, to: start + total(moving) }]
            const own = pieces.filter(isCache)
            const after = isPlanOnBar || plans[0] === undefined ? (own[0]?.col ?? 0) : plans[0].to + 3
            const isAll = moving.length === moved.filter(piece => piece.kind === 'meter').length
            const places = [...resets, ...plans, ...(own.length === 0 ? [] : [{ from: after, to: after + total(own) }])]
            return isAll ? places.sort((a, b) => a.from - b.from) : undefined
          }
          const inPlace = (pieces: Piece[]) => {
            const places = placesOf(pieces) ?? []
            const others = total(pieces.filter(piece => piece.kind === 'other'))
            const free = [from, ...places.map(place => place.to + 2)] // where the others may start, after each
            return (
              places.length > 0 &&
              places.every((place, i) => place.from >= (i === 0 ? from : (places[i - 1]?.to ?? 0) + 3)) &&
              (places.at(-1)?.to ?? 0) <= room &&
              (others === 0 || free.some((start, i) => start + others <= (places[i] === undefined ? room : places[i].from - 3)))
            )
          }
          const hasPlanInPlace = (pieces: Piece[]) => pieces.some(piece => piece.kind === 'meter') && inPlace(pieces)
          const drawn = moved.reduce<Piece[]>((kept, piece) => {
            const more = [...kept, piece]
            const mayStand = piece.kind !== 'time' || (kept.some(isCache) && (!hasPlanInPlace(kept) || hasPlanInPlace(more)))
            return mayStand && (inPlace(more) || from + total(more, textAtEnd) <= room) ? more : kept
          }, [])

          // On the bar the cache meter goes before every plan meter, and does not come back while one is off it.
          expect([...at, cache !== undefined && !isCacheMoved && meters.some(({ window }) => !isOn(`${window} █`))]).toEqual([...at, false])
          expect([...at, moved.filter(piece => row.includes(piece.text))]).toEqual([...at, drawn])
          expect([...at, engineCells(row) <= room]).toEqual([...at, true])
          expect([...at, iconUnderMeter(bar, row, label)]).toEqual([...at, false])

          const first = Math.min(row.length, ...drawn.map(piece => row.indexOf(piece.text)))
          expect([...at, row.slice(0, first).trimEnd()]).toEqual([...at, drawn.length === 0 ? whole : front])

          const colOf = (piece: Piece | undefined) => engineCells(row.slice(0, row.indexOf(piece?.text ?? '')))
          // In the bar's order, which the cache's time opens.
          const resets = drawn.filter(piece => piece.kind === 'reset').sort((a, b) => a.col - b.col)
          const moving = drawn.filter(piece => piece.kind === 'meter')
          // The cache meter with its time where that is drawn too, before the plan meters while one is on the bar.
          const own = drawn.filter(isCache).slice(-1)

          if (inPlace(drawn)) {
            const cols = [...resets, ...moving.slice(0, 1), ...own].map(colOf).sort((a, b) => a - b)
            expect([...at, cols]).toEqual([...at, placesOf(drawn)?.map(place => place.from)])
            kinds.add('in place')
          } else if (drawn.length > 0) {
            // Ahead of the moved meters, and all under the session time (Doofess/better-tui#52).
            const meterRun = isPlanOnBar ? [...own, ...moving] : [...moving, ...own]
            const run = [...resets, ...meterRun, ...drawn.filter(piece => piece.kind === 'other')].map(textAtEnd).join(' │ ')
            expect([...at, row.slice(-run.length)]).toEqual([...at, run])
            expect([...at, endColumn(row, label)]).toEqual([...at, endColumn(bar)])
            kinds.add(resets.length > 0 ? 'a reset time at the end' : 'at the end')
          }
        }
      }

      // Each kind of row is drawn in some window, so the loop has not passed by meeting none.
      expect([...kinds].filter(kind => windows === 2 || cache === undefined || kind !== 'a reset time at the end').sort()).toEqual([...(windows === 2 ? ['a reset time at the end'] : []), 'at the end', 'in place'])
    })
  }
}

// Doofess/better-tui#71: the figures the sweep above leaves out, as what stands before the cache meter moves every width its
// time goes at: a missing repo and a short one, no branch either, no plan window, a cost of any length, and in front of
// the pieces a pill and a PR badge that reach past the meter's first block. The icon goes too where a time taken from its
// place, or the grey tail, starts under the meter. A piece 1.2.10 drew is still drawn: it had the icon in the time's place.
for (const [name, set, shield] of [
  ['the Symbol icons', 'symbols', '⛊ '],
  ['the Nerd Font icons', 'nerd', `${SHIELD} `],
  ["Linux's Symbol icons", 'linux', '♜  '],
  ["the Symbol icons of VS Code's terminal on Windows", 'vscodeWindows', '⛊  '],
] as const) {
  test(`with ${name} the hint line draws the cache meter's icon at no width before a time under that meter, and no piece goes for it`, () => {
    const placesMet = new Set<string>()
    const wrong: unknown[] = [] // checked once at the end: an expect at each width would take most of the test's time

    for (const [repo, hasBranch] of [[null, false], [null, true], ['a/b', true]] as const) {
      for (const [windows, cost] of [[0, 1.23], [1, 123.45], [2, 1.23]] as const) {
        const figures = twoWindows()
        const { branch, ...rest } = gathered({ ...figures, rateLimits: windows === 0 ? [] : figures.rateLimits.slice(-windows), promptCache: WARM }, 'high', repo)
        const data = { ...rest, ...(hasBranch ? { branch } : {}), cost }

        for (let columns = 175; columns > 44; columns--) {
          const { bar, overflow, rowOf, tailOf } = laidOut(data, set, BAR_INK, columns)

          if (!/[↻\u{F01E}] +█/u.test(bar) || bar.includes('→ 37m')) {
            continue // the time has not moved, or its meter has too
          }

          // The time as 1.2.10 had it: after the icon, the icon under the meter's own.
          const under = overflow.under?.map(({ icon, ...time }) =>
            icon === undefined ? time : { ...time, col: time.col - engineCells(textOf(icon.spans)), spans: [...icon.spans, ...time.spans] },
          )

          for (const front of ['⛊', `${shield}1 shell · PR #55`, `${shield}1 shell, 1 monitor · PR #55`]) {
            const row = rowOf(27, front, '')
            const before = placeRow({ ...overflow, label: 27, under }, engineCells(front), columns)?.map(piece => textOf(piece.spans)).join(' ') ?? ''
            const missing = ['→ 37m', '5H → 2h10m', '7D → 5d3h', `$ ${cost}`].filter(piece => before.includes(piece) && !row.includes(piece))

            if (missing.length > 0 || iconUnderMeter(bar, row, 27)) {
              wrong.push([columns, missing, bar, row])
            }

            placesMet.add(/[↻\u{F01E}] +→/u.test(row) ? 'the row, with its icon' : row.includes('→ 37m') ? 'the row, with none' : 'no room')
          }

          for (const hint of [UNKNOWN, `${BYPASS} · ${UNKNOWN}`]) {
            const tail = tailOf(27, hint)

            if (iconUnderMeter(bar, tail, 27 + engineCells(hint) + 3)) {
              wrong.push([columns, hint, bar, tail])
            }

            placesMet.add(/[↻\u{F01E}] +→/u.test(tail) ? 'the tail, with its icon' : tail.includes('→ 37m') ? 'the tail, with none' : 'no room')
          }
        }
      }
    }

    expect(wrong.slice(0, 5)).toEqual([])
    expect([...placesMet].filter(place => place !== 'no room').sort()).toEqual(['the row, with its icon', 'the row, with none', 'the tail, with its icon', 'the tail, with none'])
  })
}

// What the sweep above works out is what a session draws: at five widths, wide to narrow, the bar, the hint line and the
// grey tail of every icon set and mode, with the figures the sweep has. A drawing puts nothing in a row by its width but
// `layout`, `placeRow` and `fitPieces`; at 150 columns with no cache no piece moves, and the engine's own line stays.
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

// The lead's answers of 2026-12-26 (Doofess/better-tui#30). While a plan meter is on the bar the moved cache meter stands
// under the context meter, so the reset times stay under their names; a moved 7-day meter beside them stands where it does
// with no cache. With no plan meter on the bar the moved ones come first, the 7-day meter under the context meter as in
// 1.2.7 (#55).
for (const [windows, columns, onBar, underContext, row] of [
  [2, 120, ['5H', '7D'], '↻', '⛊                        ↻ ████████ 62%  → 37m      5H → 2h10m      7D → 5d3h      $ 1.23'],
  [2, 116, ['5H'], '↻', '⛊                        ↻ ████████ 62%  → 37m    ▦ 7D ████████ → 5d3h         $ 1.23'],
  [1, 98, [], '7D', '⛊                     ▦ 7D ████████ → 5d3h │ ↻ ████████ 62%  → 37m'],
  // The cache's time costs the 7-day meter no place: with it the two would stand at the row's end.
  [1, 94, [], '7D', '⛊            $ 1.23 │ ▦ 7D ████████ → 5d3h │ ↻ ████████ 62%'],
  // Too long together for any place under the bar's meters: at the row's end, the cache's time first to give way.
  [2, 98, [], null, '⛊     ◷ 5H ████████ → 2h10m │ ▦ 7D ████████ → 5d3h │ ↻ ████████ 62%'],
] as const) {
  test(`with ${windows} plan window${windows === 1 ? '' : 's'} at ${columns} columns, ${onBar.join(' and ') || 'no plan meter'} on the bar, the moved cache meter has its place`, async ($, on) => {
    let cache: object | undefined
    const time = owners(on, { usage: () => ({ ...twoWindows(), rateLimits: twoWindows().rateLimits.slice(-windows), promptCache: cache }) })
    await opened($, time, 'Opus 5.6 with high effort')
    const plain = await stacked($, time, columns)

    cache = promptCache(37.25 * 60_000)
    await measure($)
    const { bar, row: drawn } = await stacked($, time, columns)
    expect(['5H', '7D'].filter(window => bar.includes(window))).toEqual([...onBar])
    expect(bar).not.toContain('↻')
    expect(drawn).toBe(row)
    expect(underContext === null ? null : hintBlock(drawn, underContext) + 27).toBe(underContext === null ? null : blockColumn(bar, '≡'))
    // Where the 5-hour meter is on the bar with and without the cache, the 7-day meter stands in one place.
    expect(columns !== 116 || cellsBefore(plain.row, '7D') === cellsBefore(drawn, '7D')).toBe(true)
  })
}

// The cache's time costs a moved plan meter no place, nor any part of it (the lead, 2026-12-26, Doofess/better-tui#30):
// behind figures as short as `9k/267k` the 5-hour meter stands so near the context meter that the time, under the one,
// would push the 7-day meter off its place under the other.
test('while the 5-hour meter is on the bar the moved 7-day meter stands where it does with no cache, however short the figures before it', () => {
  const figures = { ...twoWindows(), context: { tokens: 9_000, window: 1_000_000, percent: 1 } }
  let met = 0

  for (let columns = 175; columns > 44; columns--) {
    const [before, now] = [undefined, WARM].map(cache => {
      const { bar, rowOf } = laidOut(gathered({ ...figures, promptCache: cache }), 'symbols', BAR_INK, columns)
      return { bar, row: rowOf(27, '⛊') }
    }) as [{ bar: string; row: string }, { bar: string; row: string }]

    if (now.bar.includes('5H █') && !now.bar.includes('7D █')) {
      met++
      expect([columns, now.row.includes('↻ █'), cellsBefore(now.row, '7D')]).toEqual([columns, true, cellsBefore(before.row, '7D')])
    }
  }

  expect(met).toBeGreaterThan(0)
})

// The contract of 2026-12-26 (Doofess/better-tui#30): the cache meter takes the room of no piece that outranks it, so of
// what the two rows draw without a cache only the cost, which drops first, may go; and only where the cache meter is drawn.
// The same in the engine's grey tail while a turn runs (the lead's message of 2026-12-26): one plan window's 7-day reset
// time stays at 62 to 66 columns, where the cache's percentage once took its room. What stands before the context meter
// moves every width a piece goes at, so the repo and the effort vary too: with no repo the cache meter once took the room
// of a reset time under its plan meter, at 80 to 83 columns.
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
    test(`with ${name}, ${windows} plan window${windows === 1 ? '' : 's'}, a prompt cache leaves no piece out of the bar and the hint line, nor of the grey tail, at any width but the cost`, () => {
      const pieces = [
        ...(repo === 'Doofess/better-tui' ? ['better-t'] : []),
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
        const gone = new Set<string>()

        for (const place of ['the hint line', 'the grey tail'] as const) {
          for (const [i, drawn] of withCache.entries()) {
            const [columns, before, now] = [175 - i, without[i]?.[place] ?? '', drawn[place]]
            const missing = pieces.filter(piece => before.includes(piece) && !now.includes(piece))
            expect([place, columns, missing]).toEqual([place, columns, now.includes(icon) ? missing.filter(piece => piece === '$ 1.23') : []])

            for (const piece of missing) {
              gone.add(piece)
            }
          }
        }

        expect([...gone]).toEqual(['$ 1.23'])
      }
    })
  }
}

// The fifth icon set, the word labels: drawn after a hot reload, which runs `register` with no session.start, until the
// environment's own set is found after the draw (bar.test.tsx's hot-reload test), so no time passes here.
for (const columns of [82, 70]) {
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
// letters puts its icon at this width; one of seven, a cell short, so the meter stands at the row's end, 11 cells in.
test('the shield alone is counted as its own cell, with none after it', async ($, on) => {
  let branch = 'spec-155'
  const time = owners(on, { vcs: () => copy('https://github.com/Doofess/better-tui.git', branch) })
  await opened($, time, 'Opus 5.6 with high effort')
  expect((await stacked($, time, 62)).row).toStartWith('⛊  ▦ 7D ')

  branch = 'spec-55'
  await measure($, { context: { tokens: 0, window: 1_000_000, percent: 0 }, rateLimits: [] })
  const { bar, row } = await stacked($, time, 62)
  expect(bar).toStartWith('☍ spec-55 │ ')
  expect(row).toStartWith(`⛊${' '.repeat(10)}▦ 7D `)
  expect(endColumn(row, 27)).toBe(endColumn(bar))
})

// The effort, moved too, outranks a moved meter: plan mode's short label would let the shield alone line the meter up at
// this width, but the effort has no room beside it there, so the meter gives way: the effort and the cost take 15 cells of
// the row's 31, 16 before them. The context meter ends at `1M`, a model's whole window with auto-compact off, as beside a
// longer figure the bar, and so the row, has room for the effort too.
test('a moved meter that would line up gives way to the effort, and the cost has the room it leaves', async ($, on) => {
  const time = owners(on, { mode: () => 'plan', breakdown: () => breakdown(1_000_000) }, 'develop')
  await opened($, time, 'Opus 5.6 with high effort')

  const { bar, row } = await stacked($, time, 52)
  expect(bar).toStartWith('☍ develop │ ✻ Opus 5.6 │ ≡ ████████ → 0/1M ')
  // Two blank cells after the label's 17 and the shield, the meter's icon, `▦ 7D ` before its blocks, has its place.
  expect(17 + HINT_X + 1 + 2).toBeLessThanOrEqual(blockColumn(bar, '≡') - 5)
  expect(row).toBe(`⛊${' '.repeat(15)}↯ high │ $ 0.00`)
})

// The context meter's icon is 50 cells in on the bar, so 23 after the label, and the first meter's name takes 3 more than
// it before the blocks: under it the two meters, 44 cells, start 20 cells in and need a row of 64, a 95-column window's.
test('two moved meters stand side by side under the context meter where the row has room for both', async ($, on) => {
  const time = engine(on, { mode: () => 'bypassPermissions', env: { BETTER_TUI_NERD_FONT: '0' } })
  await opened($, time)

  const { bar, row } = await stacked($, time, 95)
  expect(bar).not.toMatch(/5H|7D/)
  expect(row).toBe(`⛊${' '.repeat(19)}◷ 5H ████████ → 2h10m │ ▦ 7D ████████ → 3d4h`)
  expect(hintBlock(row, '5H') + 27).toBe(blockColumn(bar, '≡'))
})

// At 93 columns the cost leaves the bar too: with it the meters take 53 cells of the row's 62.
test('two moved meters too long to stand side by side under the context meter stand at the row\'s end', async ($, on) => {
  const time = engine(on, { mode: () => 'bypassPermissions', env: { BETTER_TUI_NERD_FONT: '0' } })
  await opened($, time)

  const { bar, row } = await stacked($, time, 93)
  expect(bar).not.toMatch(/5H|7D/)
  expect(row).toBe(`⛊${' '.repeat(8)}◷ 5H ████████ → 2h10m │ ▦ 7D ████████ → 3d4h │ $ 1.23`)
})

// Doofess/better-tui#67: the row keeps the PR badge behind the shield, and no hint. The meter stands where it does beside
// any hint, 22 cells after the bypass label.
for (const hint of [`${BYPASS} · PR #55`, `${BYPASS} · PR #55 · ← for agents`]) {
  test(`beside a piece of the bar the hint ${hint} keeps the PR badge, and with no piece there it is whole`, async ($, on) => {
    // On GitLab, as a Link's text carries its address.
    const time = owners(on, { vcs: () => copy('https://gitlab.com/Doofess/better-tui.git', 'main') })
    await opened($, time, 'Opus 5.6 with high effort')

    expect((await stacked($, time, 96, hint)).row).toBe(`${'⛊ PR #55'.padEnd(22)}${SEVEN}`)
    expect((await stacked($, time, 200, hint)).row).toBe(`engine ⛊ ${hint}`)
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

      // Wide to narrow: one row, and where the meter alone is on it, under the context meter.
      for (const columns of [115, 96, 78, 60]) {
        await drawnLine($, STATUS(columns - MARGIN))
        await time.advance(100)
        const rows = [await rowText($, HINT_ROW(idle, columns)), await rowText($, WORKING(working, columns))]
        expect([columns, rows[1]]).toEqual([columns, rows[0]?.replace(`engine ${idle}`, `engine ${working}`)])
        expect([columns, columns === 96 ? rows[0] : '']).toEqual([columns, columns === 96 ? `${shown.padEnd(49 - label)}${SEVEN}` : ''])
      }

      await drawnLine($, STATUS(96 - MARGIN))
      await time.advance(100)
      const still = await $.ui.mount(HINT_ROW(idle, 96))
      expect(await still.find({ type: 'Button' })).toBeDefined()
      expect((await still.find({ type: 'Text', text: pill }))?.props.color).toBe(INK.pill)
      await still.press({ plugin: 'better-tui', key: 'tasks' })
      expect(commands).toEqual(['tasks'])
      await still.unmount()

      const running = await $.ui.mount(WORKING(working, 96))
      expect(await running.find({ type: 'Button' })).toBeUndefined()
      expect((await running.find({ type: 'Text', text: pill }))?.props.color).toBe(INK.pill)
      await running.unmount()

      await drawnLine($, STATUS(200 - MARGIN))
      await time.advance(100)
      expect(await drawnLine($, HINT_ROW(idle, 200))).toBe(`engine ${idle}`)
      expect(await drawnLine($, WORKING(working, 200))).toBe(`engine ${working}`)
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

// The 7-day meter with its blocks takes 20 cells, and in the engine's tail 8. With it alone moved and less room than the
// 20, a line with a hint is Claude Code's own, as no piece stands beside one, and a line with none has the tail.
for (const [mode, hint, columns, row] of [
  ['bypassPermissions', BYPASS, 50, `engine ⛊ ${BYPASS}`],
  ['bypassPermissions', '1 shell · ↓ to manage', 52, 'engine 1 shell · ↓ to manage'],
  ['bypassPermissions', '1 shell', 52, 'engine 1 shell · ▦ 7D 20%'],
  ['default', '← for agents', 42, 'engine ← for agents'],
  ['default', '', 42, 'engine ▦ 7D 20% │ → 5d3h'],
] as const) {
  test(`in ${mode}, where the moved meter has no room, the hint "${hint}" is drawn as ${row}`, async ($, on) => {
    const time = owners(on, { mode: () => mode, vcs: () => null, files: {}, usage: () => ({ ...oneWindow(), cost: undefined }) })
    await start($)

    expect((await stacked($, time, columns, hint)).row).toBe(row)
  })
}

// As before #67. The line's 28 cells reach the meter's place, 22 in, so it stands at the end of the row's 65.
test('a part the plugin does not know keeps the hint before it, the pieces after them in the bar\'s colours', async ($, on) => {
  const time = owners(on)
  await opened($, time, 'Opus 5.6 with high effort')

  expect((await stacked($, time, 96, `${BYPASS} · new`)).row).toBe(`⛊ ${BYPASS} · new${' '.repeat(65 - 28 - 20)}${SEVEN}`)
})

// In VS Code's terminal on Windows the 7-day meter's ☷ is two cells to Claude Code and one character to `cellsOf`
// (Doofess/better-tui#36), so a column after it on the row is one more than its characters.
test("in VS Code's terminal on Windows a moved 7-day meter lines up, and the piece after it ends at the margin, ☷'s two cells counted", async ($, on) => {
  const time = engine(on, { env: IN_VSCODE })
  await opened($, time)

  const bar = await drawnLine($, STATUS(118))
  const row = await drawnLine($, HINT_ROW(HINT, 122))
  expect(bar).toEndWith(`⧗  5H ████████ → 2h10m${' '.repeat(8)}✇  1h33m`)
  expect(row).toContain('☷ 7D ████████ → 3d4h')
  expect(row).toEndWith('  $ 1.23')
  expect(hintBlock(row, '7D') + 19 + 1).toBe(blockColumn(bar, '5H'))
  expect(19 + cellsOf(row) + 1).toBe(122 - MARGIN)
})

// statusbar.py's test_put_back_never_keeps_a_reset_without_its_meter, at every width.
test('at no width does the bar keep a reset time without its meter', async ($, on) => {
  engine(on)
  await start($)

  for (let columns = 204; columns > 60; columns--) {
    const bar = await drawnLine($, STATUS(columns - MARGIN))
    expect([columns, bar.includes('2h10m') && !bar.includes('5H █'), bar.includes('3d4h') && !bar.includes('7D █')]).toEqual([columns, false, false])
  }
})

// The footer's columns are the status line's props (d.ts StatusLine `columns`: "The columns of the footer's row, the
// setting's padding among them"); the hint line has only the window's. Once the status line has drawn, the hint line
// lays out at the status line's width, so the two lines are one layout whatever the footer keeps.
test('the hint line lays out at the width the status line was drawn at', async ($, on) => {
  const time = engine(on)
  await opened($, time)

  const bar = await drawnLine($, STATUS(108))
  await time.advance(100)
  // A bar of this window's own footer, 118 cells, would keep the 7-day meter.
  const row = await drawnLine($, HINT_ROW(HINT, 122))
  expect(bar).not.toContain('7D')
  expect(row).toContain('7D ████████ → 3d4h')
  expect(hintBlock(row, '7D') + 19).toBe(blockColumn(bar, '5H'))
})

// Live at 60 columns in dontAsk mode (c60.png, the live check of f3c5690): the hint line showed none of the dropped
// pieces. The plan meters, which outrank the cost on the bar, can never fit the 12 cells after the hint, yet the cost
// and the session time dropped first, by rank, and then the meters too. Since the owner's Q40 (#414) the effort moves
// off the bar where it cannot fit, then the model, and they outrank every other dropped piece. With no hint beside them
// (Doofess/better-tui#67) both fit: at 50 columns they take 19 of the row's 28 cells, and the cost with its separator
// needs 9.
test('at a 50-column window the model and the effort have their room', async ($, on) => {
  const time = engine(on, {
    usage: () => usage({ startedAt: NOW - 20_000, context: { tokens: 37_000, window: 1_000_000 }, cost: { usd: 0.05 } }),
    label: () => 'Opus 5.5',
    vcs: () => copy('https://github.com/Doofess/claude-setup.git', 'worktree-agent-ae6698831d44487a6'),
    files: { [USER_SETTINGS]: { effortLevel: 'high' } },
    mode: () => 'dontAsk',
  })
  await opened($, time)

  await drawnLine($, { ...STATUS(46), viewport: { columns: 50, rows: 30 } } as never)
  await time.advance(100)
  const row = await drawnLine($, HINT_ROW(BYPASS, 50))
  // `⏵⏵ don't ask on · ` (18 cells, the engine's) and the shield, then the model and the effort at the margin.
  expect(row).toBe(`${SHIELD}${' '.repeat(8)}\u{F06A9} Opus 5.5 │ \u{F0E7} high`)
  expect(18 + cellsOf(row)).toBe(50 - MARGIN)
})

test('with only the cost dropped, it ends at the margin', async ($, on) => {
  engine(on, { usage: () => usage({ rateLimits: [] }) })
  await start($)

  const row = await drawnLine($, HINT_ROW(HINT, 80))
  expect(row).toEndWith('  $ 1.23')
  expect(19 + cellsOf(row)).toBe(80 - MARGIN)
})

test('the pieces keep the bar\'s colours, and the separator is the text colour', async ($, on) => {
  const time = engine(on)
  await opened($, time)

  // At 90 columns both plan meters and the cost are there, a separator between each.
  const ui = await $.ui.mount(HINT_ROW(HINT, 90))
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
  const bar = await drawnLine($, STATUS(118))

  for (const [now, label] of [['plan', 17], ['acceptEdits', 21], ['bypassPermissions', 27]] as const) {
    mode = now
    const row = await drawnLine($, HINT_ROW(BYPASS, 122))
    expect([now, row.startsWith(`${SHIELD}  `)]).toEqual([now, true])
    expect([now, hintColumn(row, '5H → 2h10m', label)]).toEqual([now, HINT_X + cellsBefore(bar, '5H')])
  }
})

test('where a hint the plugin does not know reaches the name of a moved reset time, all of it moves and none is cut', async ($, on) => {
  const time = engine(on)
  await opened($, time)
  const bar = await drawnLine($, STATUS(118))
  const before = cellsBefore(bar, '5H') - 19 // after the default mode's label

  // Two blank cells after the hint, the 5-hour name still fits; a cell less, its time alone would. The row then has 42
  // cells after the hint, and the three pieces, side by side at its end, take 31.
  const fits = await drawnLine($, HINT_ROW(HINT.padEnd(before - 2, '.'), 122))
  expect(fits).toMatch(/\. {2}5H → 2h10m {6}7D → 3d4h /)
  const reached = await drawnLine($, HINT_ROW(HINT.padEnd(before - 1, '.'), 122))
  expect(reached).toMatch(/s\.+ {11}5H → 2h10m │ 7D → 3d4h │ \$ 1\.23$/)
})

// Doofess/better-tui#42: a separator's three cells at least between the two, at every window the hint line may have, as
// the status line's own width is not the window's less a fixed count (`the hint line lays out at the width ...`, above).
test("a dropped meter starts at least a separator's width after a moved reset time, wherever the hint line has room for both", async ($, on) => {
  const time = engine(on)
  await opened($, time)
  // The bar keeps the 5-hour meter without its reset time, and drops the 7-day one.
  const bar = await drawnLine($, STATUS(100))
  expect(bar).toMatch(/5H █{8} +\S+ 1h33m$/)
  await time.advance(100)
  const gaps = new Set<number>()

  for (let columns = 200; columns > 100; columns--) {
    const between = /5H → 2h10m(.*?)\S 7D █{8} → 3d4h/u.exec(await drawnLine($, HINT_ROW(HINT, columns)))

    if (between !== null) {
      gaps.add(cellsOf(between[1] ?? ''))
    }
  }

  expect([...gaps]).toEqual([3])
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

test('with nothing dropped the engine\'s line stays', async ($, on) => {
  engine(on)
  await start($)

  expect(await drawnLine($, HINT_ROW(HINT, 204))).toBe(`engine ${HINT}`)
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
// The widths give the tail each symbol of the bar's a turn: the plan meters', the effort's and the model's (the session
// time's is in the test of the width it leaves the bar at, above).
for (const [name, options, tails] of [
  ['on Linux', { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux' }, [
    [136, '▦ 7D 41% │ → 3d4h │ $ 1.23'],
    [90, '◷ 5H 23% │ → 2h10m │ ▦ 7D 41% │ → 3d4h │ $ 1.23'],
    [59, '↯ high │ ◷ 5H 23%'],
    [50, '✻ Opus'],
  ]],
  ["in VS Code's terminal on Windows", { env: IN_VSCODE }, [
    // Both meters stay on the bar here, so each reset time says whose it is (Doofess/better-tui#42).
    [130, '5H → 2h10m │ 7D → 3d4h │ $ 1.23'],
    [90, '⧗ 5H 23% │ → 2h10m │ ☷ 7D 41% │ → 3d4h │ $ 1.23'],
    [60, '↯ high │ ⧗ 5H 23%'],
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
// meter. A shorter piece of a lower rank stays where a longer one has no room (#60). The bar is drawn once, at a width
// that moves every meter but the context meter, so its pieces stay the same.
for (const [name, cache, tails] of [
  ['with no cache', undefined, [
    '◷ 5H 23% │ → 2h10m │ ▦ 7D 41% │ → 3d4h │ $ 1.23',
    '◷ 5H 23% │ → 2h10m │ ▦ 7D 41% │ → 3d4h',
    '◷ 5H 23% │ → 2h10m │ ▦ 7D 41%',
    '◷ 5H 23% │ ▦ 7D 41% │ → 3d4h',
    '◷ 5H 23% │ ▦ 7D 41%',
    '◷ 5H 23% │ → 2h10m',
    '◷ 5H 23% │ $ 1.23',
    '◷ 5H 23%',
    '$ 1.23',
    '',
  ]],
  ['with a cache', promptCache(37.25 * 60_000), [
    '↻ 62% │ → 37m │ ◷ 5H 23% │ → 2h10m │ ▦ 7D 41% │ → 3d4h │ $ 1.23',
    '↻ 62% │ → 37m │ ◷ 5H 23% │ → 2h10m │ ▦ 7D 41% │ → 3d4h',
    '↻ 62% │ ◷ 5H 23% │ → 2h10m │ ▦ 7D 41% │ → 3d4h',
    '◷ 5H 23% │ → 2h10m │ ▦ 7D 41% │ → 3d4h',
    '↻ 62% │ ◷ 5H 23% │ → 2h10m │ ▦ 7D 41%',
    '◷ 5H 23% │ → 2h10m │ ▦ 7D 41%',
    '◷ 5H 23% │ ▦ 7D 41% │ → 3d4h',
    '↻ 62% │ ◷ 5H 23% │ ▦ 7D 41%',
    '◷ 5H 23% │ ▦ 7D 41%',
    '◷ 5H 23% │ → 2h10m',
    '↻ 62% │ ◷ 5H 23%',
    '◷ 5H 23%',
    '↻ 62%',
    '',
  ]],
] as const) {
  test(`${name} a narrower tail keeps its pieces by rank`, async ($, on) => {
    const time = engine(on, { env: { BETTER_TUI_NERD_FONT: '0' }, usage: () => usage({ promptCache: cache }) })
    await opened($, time)
    const bar = await drawnLine($, STATUS(82))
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
// and ends a longer one in an ellipsis (2.1.358, measured: the note cited in the test of the right ends, above). `exact`
// is the window that leaves the whole run just its cells: the 2 before the line, the mode label's (27 in bypass, 19 in
// the default mode), the hint's 7 and the ` · `'s 3, the run as the tail shows it, and the 3 after. The bar is drawn
// once, so its pieces stay the same at both windows.
for (const [name, options, footer, exact, rest] of [
  ['of moved reset times', {}, 118, 73, '5H → 2h10m │ 7D → 3d4h'],
  ['behind the default mode\'s label', { mode: () => 'default' }, 118, 65, '5H → 2h10m │ 7D → 3d4h'],
  // Two cells follow each symbol on the bar, and a meter's blocks stand there: the tail shows one cell and no blocks.
  ['of whole meters', { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux' }, 86, 89, '◷ 5H 23% │ → 2h10m │ ▦ 7D 41% │ → 3d4h'],
  // ☷ is two cells to Claude Code.
  ['with a two-cell symbol', { env: IN_VSCODE }, 86, 90, '⧗ 5H 23% │ → 2h10m │ ☷ 7D 41% │ → 3d4h'],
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
// before the line, the hint's 16, the ` · `'s 3, the run's 31 and the 3 after make 55.
for (const mode of ['default', 'bypassPermissions']) {
  test(`in shell mode no label's cells are kept off the tail, in ${mode}`, async ($, on) => {
    const time = engine(on, { mode: () => mode })
    await opened($, time)
    await drawnLine($, STATUS(118))
    await time.advance(100)

    const shell = (columns: number) =>
      HINT_ROW('', columns, { props: { isDraft: false, isShellMode: true, isWorking: false, hint: '! for shell mode' } })
    expect(await drawnLine($, shell(55))).toBe('engine ! for shell mode · 5H → 2h10m │ 7D → 3d4h │ $ 1.23')
    expect(await drawnLine($, shell(54))).toBe('engine ! for shell mode · 5H → 2h10m │ 7D → 3d4h')
  })
}

// The default mode draws `⏸ manual mode on · ` (19 cells, 2.1.358, measured: the same note) before every hint, its own
// `? for shortcuts` too (2.1.358, observed: the note cited at `CYCLE_HINTS`, above). The pill is the row's first Text and
// the pieces its last run.
test("in the default mode the hint line's right end is the session time's column, behind its label, with its own hint and with a pill", async ($, on) => {
  const time = engine(on, { mode: () => 'default' })
  await opened($, time)

  for (const columns of [131, 95, 70]) {
    const end =endColumn(await drawnLine($, STATUS(columns - MARGIN)))
    await time.advance(100)

    const own = await drawnLine($, HINT_ROW(HINT, columns))
    expect([columns, own]).toEqual([columns, expect.stringMatching(PIECES_AT_END)])
    expect([columns, endColumn(own, 19)]).toEqual([columns, end])

    const ui = await $.ui.mount(HINT_ROW('1 shell', columns))
    const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
    await ui.unmount()
    // The run of all the pieces is the longest Text on the row.
    const run = texts.reduce((a, b) => (b.length > a.length ? b : a))
    expect([columns, run]).toEqual([columns, expect.stringMatching(/^ {2,}\S.*\S$/)])
    expect([columns, endColumn(`1 shell${run}`, 19)]).toEqual([columns, end])
  }
})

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
    engine(on, { mode: () => 'bypassPermissions', env, usage: () => usage({ rateLimits: [] }) })
    await start($)

    expect(await drawnLine($, HINT_ROW(BYPASS, 204))).toBe(`engine ${shield} ${BYPASS}`)
    // At 80 cells the mod draws the row itself: its first run is the shield alone, and the dropped cost, after the mode
    // label's 27 cells (the engine's), ends at the margin.
    const ui = await $.ui.mount(HINT_ROW(BYPASS, 80))
    const [row, first] = await ui.findAll({ type: 'Text' })
    expect([first?.text, first?.props.color]).toEqual([shield, dim])
    expect(row?.text).toEndWith('  $ 1.23')
    expect(27 + cellsOf(row?.text ?? '')).toBe(80 - MARGIN)
    await ui.unmount()
  })
}

test('with no Nerd Font on Linux the shield is ♜ and two cells, and the pieces the bar gives up keep their two cells beside it', async ($, on) => {
  // Doofess/better-tui#35: ♜ is U+265C.
  const time = engine(on, { mode: () => 'bypassPermissions', env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux' })
  await opened($, time)

  expect(await drawnLine($, HINT_ROW(BYPASS, 204))).toBe(`engine ♜  ${BYPASS}`)

  // At 136 columns the bar gives up the 7-day meter and the cost, and the mod draws the row itself: it ends at the
  // margin, after the mode label's 27 cells (the engine's), the wider gaps counted.
  await drawnLine($, STATUS(136 - MARGIN))
  const row = await drawnLine($, HINT_ROW(BYPASS, 136))
  expect(row).toStartWith('♜  ')
  expect(row).toContain('  ▦  7D ████████ → 3d4h  ')
  expect(row).toEndWith('  $ 1.23')
  expect(27 + cellsOf(row)).toBe(136 - MARGIN)
})

test("with no Nerd Font the default mode's own hint has no shield", async ($, on) => {
  engine(on, { mode: () => 'default', env: { BETTER_TUI_NERD_FONT: '0' } })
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

// The review of Doofess/better-tui#69: Claude Code's own badge is a link to the PR, and the plugin can make one only for
// a `#` number in a GitHub repo it knows. A badge it cannot link, alone in the hint, keeps Claude Code's line, and its
// click with it; a hint beside it goes, and the click too, as no hint stands beside a piece (Doofess/better-tui#67).
for (const [name, remote, hint, columns, row] of [
  ['a GitLab MR', 'https://gitlab.com/Doofess/better-tui.git', 'MR !12', 96, 'engine MR !12 · ▦ 7D 20% │ → 5d3h'],
  ['a PR in no known repo', null, 'PR #12', 65, 'engine PR #12 · 7D → 5d3h │ $ 0.00'],
] as const) {
  test(`${name}, which the plugin cannot link, keeps Claude Code's line where it is all of the hint`, async ($, on) => {
    const time = owners(on, { mode: () => 'default', vcs: () => (remote === null ? null : copy(remote, 'main')) })
    await opened($, time, 'Opus 5.6 with high effort')

    expect((await stacked($, time, columns, hint)).row).toBe(row)
  })
}

test('beside a hint, a badge the plugin cannot link is drawn without a link, and the hint goes', async ($, on) => {
  const time = owners(on, { mode: () => 'default', vcs: () => copy('https://gitlab.com/Doofess/better-tui.git', 'main') })
  await opened($, time, 'Opus 5.6 with high effort')

  for (const hint of ['MR !12 · ← for agents', `${HINT} · MR !12`]) {
    expect([hint, (await stacked($, time, 96, hint)).row]).toEqual([hint, `${'MR !12'.padEnd(30)}${SEVEN}`])
    const ui = await $.ui.mount(HINT_ROW(hint, 96))
    expect(await ui.find({ type: 'Link' })).toBeUndefined()
    await ui.unmount()
  }
})

test('a badge the plugin can link, alone in the hint, is drawn with its link beside the pieces', async ($, on) => {
  const time = owners(on, { mode: () => 'default' })
  await opened($, time, 'Opus 5.6 with high effort')

  expect((await stacked($, time, 96, 'PR #12')).row).toEndWith(`${' '.repeat(24)}${SEVEN}`)
  const ui = await $.ui.mount(HINT_ROW('PR #12', 96))
  expect((await ui.find({ type: 'Link' }))?.props.href).toBe('https://github.com/Doofess/better-tui/pull/12')
  await ui.unmount()
})

test('the PR badge comes from Claude Code\'s own hint, so a branch with an open PR shows it at 80 columns too', async ($, on) => {
  // The mod writes no PR piece (statusbar.py has had none since #29): Claude Code adds `· PR #328` to the hint of a
  // branch with an open PR (B80.png in #322's live check), and the mod keeps it, with its link from the remote.
  engine(on, { mode: () => 'dontAsk' })
  await start($)

  // At 80 both plan meters fit after it, with no hint beside it (Doofess/better-tui#67); the badge's number is its link (a
  // Link's text carries its href).
  for (const columns of [80, 124]) {
    const ui = await $.ui.mount(HINT_ROW(`${BYPASS} · PR #328`, columns))
    expect([columns, (await ui.find({ type: 'Link' }))?.props.href]).toEqual([columns, 'https://github.com/Doofess/claude-setup/pull/328'])
    expect([columns, (await ui.find({ type: 'Text', text: /^328$/ }))?.props.underline]).toEqual([columns, true])
    await ui.unmount()
  }
  const row = await drawnLine($, HINT_ROW(`${BYPASS} · PR #328`, 80))
  expect(row).toStartWith(`${SHIELD} PR `)
  expect(row).toEndWith('#328     \u{F017} 5H ████████ → 2h10m │ \u{F073} 7D ████████ → 3d4h')

  // No PR on the branch, no badge: the mod adds none of its own.
  expect(await drawnLine($, HINT_ROW(BYPASS, 80))).not.toContain('PR #')
})

// placeRow lays a layout's overflow out on the hint line, after the cells the row opens with (22 in most of these):
// `under` reset times at their meter's name's screen column, moved `bars` lined up under the top row, the `right` group
// ending at the margin.
const span = (text: string, colour: string | null = null, bold = false) => ({ text, colour, bold })
const record = (extra: object) => ({ pieces: [], label: 27, under: [], bars: [], right: [], ...extra })
const placedText = (pieces: ReturnType<typeof placeRow>) => pieces?.map(p => ({ col: p.col, text: p.spans.map(s => s.text).join('') }))

test('under piece lands at its column', () => {
  const r = record({ under: [{ col: 60, rank: 4, spans: [span('7D → 3d4h')] }] })
  expect(placedText(placeRow(r, 22, 120))).toEqual([{ col: 60 - HINT_X - 27, text: '7D → 3d4h' }])
  expect(placedText(placeRow({ ...r, label: 0 }, 0, 120))).toEqual([{ col: 60 - HINT_X, text: '7D → 3d4h' }])
})

test('right pieces end at the margin', () => {
  const r = record({ right: [{ rank: 5, spans: [span('$1.23', 'green')] }, { rank: 6, spans: [span('1h 33m')] }] })
  expect(placedText(placeRow(r, 22, 120))).toEqual([{ col: 120 - MARGIN - 27 - cellsOf('$1.23 │ 1h 33m'), text: '$1.23 │ 1h 33m' }])
})

test('right pieces drop by rank on collision', () => {
  const right = [{ rank: 5, spans: [span('$1.23')] }, { rank: 6, spans: [span('1h 33m')] }]
  // At 81 columns the margin is tree offset 50; an under piece at 29 ends 11 cells before it. `$1.23 │ 1h 33m` (14)
  // fits neither beside it nor in the gap after the 22-cell hint, `$1.23` does beside it.
  const at = (offset: number) => offset + HINT_X + 27
  const one = placedText(placeRow(record({ under: [{ col: at(29), rank: 3, spans: [span('5H → 2h10m')] }], right }), 22, 81))
  expect(one).toEqual([{ col: 29, text: '5H → 2h10m' }, { col: 45, text: '$1.23' }])
  // Narrower still: the cost goes too, and the reset time keeps its place.
  const none = placedText(placeRow(record({ under: [{ col: at(24), rank: 3, spans: [span('5H → 2h10m')] }], right }), 22, 68))
  expect(none).toEqual([{ col: 24, text: '5H → 2h10m' }])
})

// The live check of f3c5690, above, for a hint that does not give way: 15 cells after the 22-cell hint, just what the
// effort and the cost need, and a 25-cell meter that outranks the cost but can never fit there.
test('a piece too wide for all the room after the hint drops before any that could fit', () => {
  const right = [{ rank: 0, spans: [span('↯ high')] }, { rank: 2, spans: [span(SEVEN)] }, { rank: 5, spans: [span('$ 0.00')] }]
  expect(placedText(placeRow(record({ right }), 22, 70))).toEqual([{ col: 24, text: '↯ high │ $ 0.00' }])
})

test('right pieces the margin has no room for go in the gap before the piece there', () => {
  const right = [{ rank: 5, spans: [span('$1.23')] }, { rank: 6, spans: [span('1h 33m')] }]
  const end = 120 - MARGIN - 27
  const at = (offset: number) => offset + HINT_X + 27
  // A reset time 16 cells before the margin: the pair ends a separator before it and is drawn with the separator.
  const placed = placedText(placeRow(record({ under: [{ col: at(end - 16), rank: 3, spans: [span('5H → 2h10m')] }], right }), 22, 120))
  expect(placed).toEqual([{ col: end - 16 - 3 - 14, text: '$1.23 │ 1h 33m │ 5H → 2h10m' }])

  // Live at 117 columns, when the margin was two cells earlier, so 115 now: the 7D bar lined up under the 5H bar holds
  // the margin, so the cost goes in the free cells between the hint and the bar. The session time is on the status bar.
  const bar = { col: 82, rank: 2, spans: [span(' 7D ████████ 33%  → 4d21h')] }
  const live = record({ bars: [bar], right: [{ rank: 5, spans: [span('$29.73')] }] })
  expect(placedText(placeRow(live, 22, 115))).toEqual([{ col: 82 - HINT_X - 27 - 3 - cellsOf('$29.73'), text: '$29.73 │  7D ████████ 33%  → 4d21h' }])
})

test('moved bar lines up', () => {
  const seven = '7D ████████ 41%  → 3d4h'
  const bar = { col: 70, rank: 2, spans: [span(seven)] }
  const placed = placedText(placeRow(record({ bars: [bar], right: [{ rank: 6, spans: [span('1h 33m')] }] }), 22, 120))
  expect(placed?.[0]).toEqual({ col: 70 - HINT_X - 27, text: '7D ████████ 41%  → 3d4h' })
  const last = placed?.[placed.length - 1]
  expect(last && last.col + cellsOf(last.text)).toBe(120 - MARGIN - 27)

  // A second bar a separator after the first is drawn with the separator.
  const second = { col: 70 + cellsOf(seven) + 3, rank: 1, spans: [span('5H ████████ 23%')] }
  expect(placedText(placeRow(record({ bars: [bar, second] }), 22, 140))).toEqual([{ col: 70 - HINT_X - 27, text: '7D ████████ 41%  → 3d4h │ 5H ████████ 23%' }])
})

test('bar that cannot line up goes right', () => {
  const bar = { col: 40, rank: 2, spans: [span('7D ████████ 41%')] } // tree offset 11, inside the 22-cell hint
  const placed = placedText(placeRow(record({ bars: [bar], right: [{ rank: 6, spans: [span('1h 33m')] }] }), 22, 120))
  expect(placed).toEqual([{ col: 120 - MARGIN - 27 - cellsOf('7D ████████ 41% │ 1h 33m'), text: '7D ████████ 41% │ 1h 33m' }])
  // Ranks are kept: on a narrower row the session time (6) drops before the moved bar (2).
  expect(placedText(placeRow(record({ bars: [bar], right: [{ rank: 6, spans: [span('1h 33m')] }] }), 22, 72))?.map(p => p.text)).toEqual(['7D ████████ 41%'])
})

test('a reset time the hint reaches leaves its meter for the gap before the one that stands, a separator before it', () => {
  const r = record({ under: [{ col: 20, rank: 3, spans: [span('5H → 2h10m')] }, { col: 100, rank: 4, spans: [span('7D → 3d4h')] }] })
  expect(placedText(placeRow(r, 50, 120))).toEqual([{ col: 100 - HINT_X - 27 - 3 - 10, text: '5H → 2h10m │ 7D → 3d4h' }])
})

test('too narrow places nothing', () => {
  const r = record({ under: [{ col: 60, rank: 4, spans: [span('7D → 3d4h')] }], right: [{ rank: 6, spans: [span('1h 33m')] }] })
  expect(placeRow(r, 22, 48)).toBeNull()
})

test('a reset time a moved meter collides with goes ahead of it, and rank decides which piece drops', () => {
  // At 102 columns: the 5H reset under its meter's name leaves the 7D meter no room after it. Side by side with the cost
  // they take 47 cells, just the row's after the hint; a column less, the cost (rank 5) drops, and with room for the
  // meter alone the reset (3) too, as the meter (2) outranks it.
  const r = record({
    under: [{ col: 81, rank: 3, spans: [span('5H → 1h59m')] }],
    bars: [{ col: 94, rank: 2, spans: [span('\u{F073} 7D ████████ 32%  → 4d21h')] }],
    right: [{ rank: 5, spans: [span('$0.12')] }],
  })
  const end = 102 - MARGIN - 27
  const bar = '\u{F073} 7D ████████ 32%  → 4d21h'
  expect(placedText(placeRow(r, 22, 102))).toEqual([{ col: 24, text: `5H → 1h59m │ ${bar} │ $0.12` }])
  expect(placedText(placeRow(r, 22, 101))).toEqual([{ col: end - 1 - 39, text: `5H → 1h59m │ ${bar}` }])
  expect(placedText(placeRow(r, 22, 86))).toEqual([{ col: end - 16 - cellsOf(bar), text: bar }])
  // With room for both, the reset keeps its place and the bar lines up after it with a separator.
  expect(placedText(placeRow(r, 22, 145))).toEqual([
    { col: 81 - HINT_X - 27, text: `5H → 1h59m │ ${bar}` },
    { col: 145 - MARGIN - 27 - cellsOf('$0.12'), text: '$0.12' },
  ])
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
