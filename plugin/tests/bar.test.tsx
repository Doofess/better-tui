import { expect, test } from 'claude-code/testing'

import {
  type BarData,
  barInk,
  fmtReset,
  fmtSession,
  fmtTokens,
  layout,
  palette,
  REFERENCE,
  remoteRepo,
  tracks,
} from '../hooks/register'
import { contrast } from './colours'
import { breakdown, CWD, conversations, copy, engine, HINT_ROW, IN_VSCODE, laidOut, measure, NOW, type On, opened, plain, promptCache, type Raise, LONG, REPLY, resized, STATUS, start, themeHint, themeSetting, USER_SETTINGS, usage, welcome } from './engine'

/** The palette on the dark reference background, which a session that finds no other draws on. */
const INK = palette(REFERENCE)

type Drawn = { findAll: (q: { type: 'Text' }) => Promise<{ text: string; props: Record<string, unknown> }[]> }

/** The bar's text: the one Text that holds the line. */
const bar = async (ui: Drawn) => (await ui.findAll({ type: 'Text' }))[0]?.text

test('the bar draws the demo figures in the status line', async ($, on) => {
  const time = engine(on)
  await opened($, time)

  const ui = await $.ui.mount(STATUS(200))
  expect(plain(await bar(ui))).toBe(DEMO_ROW)
  await ui.unmount()
})

// #466 (the owner's decisions of 2026-12-20): the bar's separator between the repo and the branch, and the branch's
// Nerd Font icon (U+E0A0, which `plain` reads as a space) back before its name. Doofess/better-tui#61 (the owner,
// 2026-12-26): an arrow from the context meter's blocks to its figures, and no percentage. In 200 cells: 110 up to the
// 7-day reset time, and the session time's 7 at the right end (Doofess/better-tui#43), 83 blank between them. The cost is
// in the second row (Doofess/better-tui#73).
const DEMO_ROW = `  Doofess/claude-setup │   main │   Opus   high │   █████ → 112k/267k │   5H █████ → 2h10m │   7D █████ → 3d4h${' '.repeat(83)}  1h33m`

// With no colour the full and the empty blocks look the same, so each meter keeps its percentage: 123 cells, 70 blank.
const COLOURLESS_ROW = `  Doofess/claude-setup │   main │   Opus   high │   █████ 42%  112k/267k │   5H █████ 23%  → 2h10m │   7D █████ 41%  → 3d4h${' '.repeat(70)}  1h33m`

/** A drawn row, its whole text and its spans (each Text but the one that holds them). */
const rowOf = async ($: Raise, target: Parameters<Raise['ui']['mount']>[0]) => {
  const ui = await $.ui.mount(target)
  const texts = await ui.findAll({ type: 'Text' })
  await ui.unmount()
  return { line: texts[0]?.text ?? '', spans: texts.slice(1).map(t => ({ text: t.text, color: t.props.color, bold: t.props.bold })) }
}

/** The bar at `columns`. */
const drawn = ($: Raise, columns: number, text: string | null = null) => rowOf($, STATUS(columns, text))

/** The second row, the hint line, below a bar of 200 columns: the cache meter and the cost are there however wide the window. */
const BELOW = HINT_ROW('? for shortcuts', 204)
const below = ($: Raise) => rowOf($, BELOW)

/** The span whose text is exactly `text`. */
const spanOf = (spans: { text: string; color: unknown; bold: unknown }[], text: string) => spans.find(s => s.text === text)

const ICON = {
  github: '\u{F09B} ',
  gitlab: '\u{F296} ',
  robot: '\u{F06A9} ',
  bolt: '\u{F0E7} ',
  ctx: '\u{F1C0} ',
  clock: '\u{F0150} ',
  fiveHour: '\u{F017} ',
  branch: '\u{E0A0} ',
}

test('with BETTER_TUI_NERD_FONT at 0, Symbol icons replace the Nerd Font icons and the rest of the line is the same', async ($, on) => {
  // #414 (spec #409): repo ⚷, model ✻, effort ↯, context ≡, 5-hour ◷, 7-day ▦, session time ◴, each and a space;
  // branch ☍ (Doofess/better-tui#31, in place of #466's thinner ⑂), after the bar's separator.
  const time = engine(on, { env: { BETTER_TUI_NERD_FONT: '0' } })
  await opened($, time)

  const { line } = await drawn($, 200)
  expect(line).toBe(
    `⚷ Doofess/claude-setup │ ☍ main │ ✻ Opus ↯ high │ ≡ █████ → 112k/267k │ ◷ 5H █████ → 2h10m │ ▦ 7D █████ → 3d4h${' '.repeat(83)}◴ 1h33m`,
  )
  // No private-use (Nerd Font) code point: it reads the same in Consolas or Cascadia Mono.
  expect(line).toBe(plain(line))
})

test('the window meters name their window once, in the meter\'s colour', async ($, on) => {
  engine(on)
  await start($)

  const { line, spans } = await drawn($, 200)
  expect(spanOf(spans, '5H')?.color).toBe(INK.meterLow)
  expect(spanOf(spans, ICON.fiveHour)?.color).toBe(INK.meterLow)
  expect(plain(line).split('5H').length - 1).toBe(1)
})

// The review of Doofess/better-tui#72: the 5-hour meter is the more important one, so the 7-day one does not take the room
// it leaves, however short its time (`→ 5d` at five days to the hour).
test('at no width is the 7-day meter on the bar without the 5-hour one', () => {
  for (const hours of [5 * 24, 3 * 24 + 4]) {
    const data: BarData = { ...DEMO, plans: { ...DEMO.plans, seven_day: { percent: 41, resetsAt: NOW + hours * 3_600_000 } } }
    const lines = Array.from({ length: 171 }, (_, i) => textOf(layout(data, BAR_INK, 'symbols', 200 - i).line))
    expect(lines.filter(line => line.includes('7D') && !line.includes('5H'))).toEqual([])
    // Each meter is met on the bar, the 5-hour one alone too.
    expect([lines.some(line => line.includes('7D')), lines.some(line => line.includes('5H') && !line.includes('7D'))]).toEqual([true, true])
  }
})

test('the model and its effort stay together', async ($, on) => {
  const time = engine(on)
  await opened($, time)

  const { line } = await drawn($, 110)
  expect(line).toContain('Opus')
  expect(line).toContain('high')
})

// With the Nerd Font icons and the Symbol icons alike (BETTER_TUI_NERD_FONT at 1, then 0), each icon one cell. The repo's
// last form is GitHub's icon alone, or the word `Git` (Doofess/better-tui#76): it stays, with a separator and the context
// meter's 7 cells with no figures (Doofess/better-tui#81), down to 11 cells and 13 (Doofess/better-tui#79). `LONG`: the bar
// is drawn at each of 190 widths, in this test and the next.
for (const [font, repoIcon, alone, lastRepo] of [['1', '\u{F09B}', '\u{F09B}', 10], ['0', '⚷', 'Git', 12]] as const) {
  test(`the pieces drop by importance, the repo giving up its cells first, and the repo and the context always stay (BETTER_TUI_NERD_FONT=${font})`, LONG, async ($, on) => {
    const time = engine(on, { env: { BETTER_TUI_NERD_FONT: font } })
    await opened($, time)
    // In the order they first go: the plan meters, each with its reset time (Doofess/better-tui#73), the effort and the model
    // (the owner's Q40, #414: whole, so the engine cuts no figure), the context meter's figures for the branch, the session
    // time (Doofess/better-tui#43), and only then the branch (the owner, 2026-12-28, Doofess/better-tui#81).
    const markers = {
      '7d meter': '7D █████ → 3d4h',
      '5h meter': '5H █████ → 2h10m',
      effort: 'high',
      model: 'Opus',
      limit: '/267k',
      tokens: '→ 112k',
      'session time': '1h33m',
      // The branch's icon, the Nerd Font's (U+E0A0) or ☍, and its space (#466).
      branch: font === '1' ? '\u{E0A0} ' : '☍ ',
    }
    const goneAt: Record<string, number> = {}
    let repoGone: number | undefined
    // The context meter's blocks alone, its icon and the space after it, a cell each.
    const context = [...'  █████'].length
    const statusLine = await resized($)

    for (let columns = 200; columns >= context; columns--) {
      const drawnLine = await statusLine.lineAt(columns)
      const line = plain(drawnLine)

      for (const [name, marker] of Object.entries(markers)) {
        if (!drawnLine.includes(marker) && goneAt[name] === undefined) {
          goneAt[name] = columns
        }
      }

      // The repo gives up its cells first, in whole forms, and the branch, past it, keeps its first letter at least; the
      // repo goes only where the context meter has no room beside it (the owner, 2026-12-28, Doofess/better-tui#79).
      const repo = new RegExp(`^(?:${repoIcon} (?:Doofess/)?claude-setup|${alone}) │ `, 'u').test(drawnLine)
      repoGone ??= repo ? undefined : columns
      expect([columns, repo]).toEqual([columns, repoGone === undefined])

      // The context stays, whole until the model has gone, and the line fits the row, so the engine cuts no figure.
      expect([columns, line.includes(goneAt.model === undefined ? '█████ → 112k/267k' : '█████')]).toEqual([columns, true])
      expect([columns, [...line].length <= columns]).toEqual([columns, true])

      // While the branch is drawn it keeps its first letter at least, after its icon.
      expect([columns, !drawnLine.includes(markers.branch) || new RegExp(`${markers.branch}m(?:ain|a?i?…) │`, 'u').test(drawnLine)]).toEqual([columns, true])
    }

    await statusLine.unmount()
    expect(Object.keys(goneAt)).toEqual(Object.keys(markers))
    // They go one at a time, and the repo after them all.
    expect([...Object.values(goneAt), repoGone].every((at, i, all) => i === 0 || (all[i - 1] ?? 0) > (at ?? 0))).toBe(true)
    expect(repoGone).toBe(lastRepo)
    // The branch stands beside the two while its icon, one letter and the separator, 7 cells, fit; the session time beside
    // the three while its 7 cells and the gap's 2 do.
    expect([goneAt.branch, goneAt['session time']]).toEqual([lastRepo + 7, lastRepo + 16])
  })
}

test('on Linux with no Nerd Font the bar narrows in its order, the word labels before any name and the names before any meter, and fits its width with the two-cell gaps', LONG, async ($, on) => {
  const time = engine(on, { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux' })
  await opened($, time)
  // In the order they first go, each as it is drawn while whole. The labels and the names come back into the room a meter
  // leaves (Doofess/better-tui#76), and the context meter's figures go once the model has (Doofess/better-tui#81).
  const markers = {
    'repo label': 'Repo →  ',
    'branch label': 'Branch →  ',
    'repo owner': 'Doofess/',
    'repo name': 'claude-setup',
    '7d meter': '▦  7D █████ → 3d4h',
    '5h meter': '◷  5H █████ → 2h10m',
    'branch name': 'main',
    effort: '↯  high',
    model: '✻  Opus',
    limit: '/267k',
    tokens: '→ 112k',
    'session time': '◴  1h33m',
  }
  const goneAt: Record<string, number> = {}
  // The context meter's blocks alone, its symbol and the two cells after it.
  const context = '≡  █████'
  const statusLine = await resized($)

  for (let columns = 200; columns >= [...context].length; columns--) {
    const line = await statusLine.lineAt(columns)

    for (const [name, marker] of Object.entries(markers)) {
      if (!line.includes(marker) && goneAt[name] === undefined) {
        goneAt[name] = columns
      }
    }

    expect([columns, [...line].length <= columns, line.includes(context)]).toEqual([columns, true, true])
  }

  await statusLine.unmount()
  expect(Object.keys(goneAt)).toEqual(Object.keys(markers))
  // The whole line is 139 cells, 8 of them the second cell after its two labels' arrows and six symbols; with no label and
  // `Git` for the repo it is 104, and 83 without the 7-day meter's 18 and a separator. `Git`, the branch at one letter and the
  // context meter's 8 with no figures, a separator between each, the gap's 2 and the session time's 8 are 29.
  expect([goneAt['repo label'], goneAt['7d meter'], goneAt['5h meter'], goneAt['session time']]).toEqual([138, 103, 82, 28])
})

test('a 117-cell footer keeps the repo whole', async ($, on) => {
  // 116 before #414's `Branch →`, 123 with it; #466's separator is a cell wider than the two spaces were.
  engine(on)
  await start($)

  const { line } = await drawn($, 117)
  expect([...line].length).toBeLessThanOrEqual(117)
  expect(line).toContain('Doofess/claude-setup')
})

test('a 60-cell footer keeps the context, the branch, the model and the session time, and the repo is its icon alone', async ($, on) => {
  // statusbar.py at COLUMNS=60, less its margin of 4, the cell Doofess/claude-setup#466's separator adds, the 3 the
  // context meter's arrow takes less than its percentage did (Doofess/better-tui#61) and the 3 blocks it has fewer
  // (Doofess/better-tui#73): 51 cells, and 9 for the session time and its gap.
  const time = engine(on)
  await opened($, time)

  const line = plain((await drawn($, 60)).line)
  expect([...line].length).toBe(60)
  for (const stays of ['Opus', 'main', '→ 112k/267k', 'high', '1h33m']) {
    expect(line).toContain(stays)
  }
  expect(line).toStartWith('  │   main │ ')
})

test('absent figures leave their pieces out', async ($, on) => {
  engine(on, {
    usage: () => usage({ rateLimits: [], cost: undefined, startedAt: NOW + 1, context: { tokens: 0, window: 300_000 } }),
  })
  await start($)

  expect(plain((await drawn($, 200)).line)).toBe('  Doofess/claude-setup │   main │   Opus │   █████ → 0/267k')
})

test('the cost, the model and the effort are coloured', async ($, on) => {
  const time = engine(on)
  await opened($, time)

  // The dollar sign is the cost's icon, green with a space after it; the amount is in the text colour.
  const cost = (await below($)).spans
  expect(spanOf(cost, '$ ')?.color).toBe(INK.success)
  expect(spanOf(cost, '1.23')?.color).toBe(INK.text)
  const { spans } = await drawn($, 200)
  expect(spanOf(spans, 'Opus')).toEqual({ text: 'Opus', color: INK.claude, bold: true })
  expect(spanOf(spans, 'high')?.color).toBe(INK.error)
})

test('the repo and its icon are the permission violet, the session time and its own clock too', async ($, on) => {
  engine(on)
  await start($)

  const { spans } = await drawn($, 200)
  for (const text of [ICON.github, 'Doofess/claude-setup', ICON.clock, '1h33m']) {
    expect([text, spanOf(spans, text)?.color]).toEqual([text, INK.permission])
  }
  expect(ICON.clock).not.toBe(ICON.fiveHour)
})

/** The Symbol icons (#414, spec #409), each with the palette role its Nerd Font icon is drawn in (the repo's: text). */
const SYMBOLS = [
  ['⚷', 'text'], // repo, U+26B7
  ['☍', 'meterMid'], // branch, U+260D (Doofess/better-tui#31)
  ['✻', 'claude'], // model (Opus), U+273B
  ['↯', 'error'], // effort (high), U+21AF
  ['≡', 'meterLow'], // context, U+2261
  ['◷', 'meterLow'], // 5-hour, U+25F7
  ['▦', 'meterLow'], // 7-day, U+25A6
  ['◴', 'permission'], // session time, U+25F4
] as const

for (const background of [REFERENCE, '#f6f5f3']) {
  test(`on ${background} with no Nerd Font each Symbol icon is drawn in its colour, followed by one space`, async ($, on) => {
    const time = engine(on, { env: { BETTER_TUI_NERD_FONT: '0', TERMINAL_BACKGROUND: background } })
    await opened($, time)
    const ink = palette(background)

    const { spans } = await drawn($, 200)
    for (const [icon, role] of SYMBOLS) {
      expect([icon, spanOf(spans, `${icon} `)?.color]).toEqual([icon, ink[role]])
    }
    // The session time keeps its clock's violet, as with a Nerd Font.
    expect(spanOf(spans, '1h33m')?.color).toBe(ink.permission)
  })
}

/**
 * The characters from U+2000 to U+2BFF that Bun's `stringWidth` counts as two cells (Unicode's East Asian Wide ones),
 * asked of each on Bun 1.4.2 on 2026-12-24. Claude Code is a Bun binary and counts with it (agent-wiki
 * shared/notes/claude-code/2026-12-19-colours-without-custom-theme.md); a test here reaches no width count of its own.
 */
const TWO_CELLS =
  /[\u231A\u231B\u2329\u232A\u23E9-\u23EC\u23F0\u23F3\u25FD\u25FE\u2614\u2615\u2630-\u2637\u2648-\u2653\u267F\u268A-\u268F\u2693\u26A1\u26AA\u26AB\u26BD\u26BE\u26C4\u26C5\u26CE\u26D4\u26EA\u26F2\u26F3\u26F5\u26FA\u26FD\u2705\u270A\u270B\u2728\u274C\u274E\u2753-\u2755\u2757\u2795-\u2797\u27B0\u27BF\u2B1B\u2B1C\u2B50\u2B55]/u

/**
 * What the bar, the cards, the agent rows, the hint line and the replies draw past ASCII that is no icon: separators,
 * blocks, arrows, and the blank after a link's icon.
 */
const NO_ICON = new Set([...'│█→·\u00A0'])

/** A tool of each kind a tool row has an icon for (Doofess/better-tui#33), the last any other tool. */
const TOOLS = ['Bash', 'Edit', 'NotebookEdit', 'Write', 'Read', 'Grep', 'Skill', 'AskUserQuestion', 'WebFetch', 'WebSearch', 'mcp__docs__query', 'SendMessage']

/**
 * The characters whose count TWO_CELLS settles: ASCII, one cell each, and U+2000 to U+2BFF; and Φ (U+03A6), which
 * Claude Code 2.1.357 counts as one (agent-wiki shared/notes/claude-code/2026-12-24-symbol-icon-cell-widths.md).
 */
const COUNTED = /^[!-~\u03A6\u2000-\u2BFF]$/u

/** Every icon each set of Symbol icons draws, and those of them that are two cells. */
const BASE_SET = { icons: '⚷☍✻↯≡↻◷▦◴▲⌘⛊❯✎↓⌸⌕★?⊕⏚☼⬢➚▤', twoCells: [] }
const LINUX_SET = { icons: '✻↯≡↻◷▦◴▲⌘♜❯✎↓⌸⌕★?⊕⇄☼◆➚▤', twoCells: [] }
const VSCODE_SET = { icons: '⚷☍✻↯≡↻⧗☷✇▲❖⛊❯✎↓☰⌕★?Φ⏚☼☗➚▤', twoCells: ['☰', '☷'] }

// The rule for every Symbol icon (Doofess/better-tui#28): one code point, one cell, no Emoji property. Its only
// exception is the owner's (Q84, Doofess/better-tui#36): ☰ and ☷ in VS Code's terminal on Windows, two cells each. Read
// from the rows each place draws, so an icon a set gains or changes comes under it with no list to keep but the sets
// above. The rows below are each operating system in and out of VS Code's terminal, so they hold which set each draws
// at every place too: under WSL VS Code's window is Windows' own (Q100).
for (const [name, platform, env, { icons, twoCells }] of [
  ['on windows', 'windows', { BETTER_TUI_NERD_FONT: '0' }, BASE_SET],
  ['on wsl', 'wsl', { BETTER_TUI_NERD_FONT: '0' }, BASE_SET],
  ['on macos', 'macos', { BETTER_TUI_NERD_FONT: '0' }, BASE_SET],
  ['on linux', 'linux', { BETTER_TUI_NERD_FONT: '0' }, LINUX_SET],
  ["in VS Code's terminal on windows", 'windows', IN_VSCODE, VSCODE_SET],
  ["in VS Code's terminal on wsl", 'wsl', IN_VSCODE, VSCODE_SET],
  ["in VS Code's terminal on macos", 'macos', IN_VSCODE, BASE_SET],
  ["in VS Code's terminal on linux", 'linux', IN_VSCODE, LINUX_SET],
] as const) {
  test(`${name} every Symbol icon drawn is one code point of one cell${twoCells.length === 0 ? '' : ` (${twoCells.join(' and ')}: two)`} with no Emoji property`, async ($, on) => {
    const time = engine(on, { env, platform: () => platform, mode: () => 'bypassPermissions', usage: () => usage({ promptCache: promptCache(37 * MINUTE) }) })
    on('command.list', () => ({ value: [{ name: 'compact', description: '', source: 'builtin' as const }] }))
    await opened($, time)

    const terminal = { plugin: 'better-tui', surface: 'terminal' } as const
    const prompt = (requestId: string, text: string) => ({ ...terminal, component: 'UserMessage', requestId, props: { text, origin: { kind: 'composer' }, isExpanded: false } }) as const
    // A subagent's row in the conversation (its call, never seen to spawn) and in the task list, which draws its model
    // and effort from the props (agents.test.tsx's ROW and TASK).
    const agentCall = { tool_use_id: 't1', tool: 'Agent', input: { description: 'Do it', subagent_type: 'worker' }, isRunning: true, isErrored: false, isInterrupted: false }
    const agentInfo = {
      id: 'a1',
      description: 'Do it',
      type: 'worker',
      status: 'running' as const,
      kind: 'local_agent' as const,
      taskStatus: 'running' as const,
      label: 'Do it',
      model: 'claude-opus-5-5',
      effort: 'high' as const,
      startTime: 0,
      cwd: 'C:/dev',
      tokenCount: 0,
      tokenSamples: [0],
      hasRow: true,
      rowIds: ['a1'],
      columns: 200,
      isHidden: false,
    }
    const found = new Set<string>()
    // Where the terminal shows links, a reply's have icons: the web's and a file's.
    await laidOut($, 1)

    // Each place that draws an icon, in the shapes the cards' tests give them (cards.test.tsx).
    for (const target of [
      STATUS(200),
      prompt('m1', 'hello'),
      prompt('m2', '/compact'),
      { ...terminal, component: 'CommandOutput', requestId: 'c1', props: { command: 'review', args: '', text: 'done', isErrored: false } },
      { ...terminal, component: 'ToolUse', requestId: 't1', props: agentCall },
      { ...terminal, component: 'AgentRow', requestId: 'a1', props: agentInfo },
      HINT_ROW('(shift+tab to cycle)', 200),
      REPLY('[a](https://example.com/a) ~/.claude/settings.json'),
    ] as const) {
      const ui = await $.ui.mount(target)
      const text = (await ui.findAll({ type: 'Text' })).map(t => t.text).join('')
      await ui.unmount()

      // An icon and any character of no width joined to it (a variation selector, a mark) are one entry.
      for (const [icon] of text.matchAll(/[^\p{ASCII}](?:\p{M}|\p{Cf})*/gu)) {
        if (!NO_ICON.has(icon)) {
          found.add(icon)
        }
      }
    }

    // A tool row's icon is its row's first Text, with the cells after it: read whole, as the question's is ASCII.
    for (const tool of TOOLS) {
      const props = { tool_use_id: tool, tool, input: {}, isRunning: false, isErrored: false, isInterrupted: false }
      const ui = await $.ui.mount({ ...terminal, component: 'ToolUse', requestId: tool, props })
      found.add((await ui.findAll({ type: 'Text' }))[0]?.text.trimEnd() ?? '')
      await ui.unmount()
    }

    expect([...found].sort()).toEqual([...icons].sort())
    for (const icon of found) {
      expect([icon, [...icon].length, COUNTED.test(icon), /\p{Emoji}/u.test(icon)]).toEqual([icon, 1, true, false])
    }
    expect([...found].filter(icon => TWO_CELLS.test(icon)).sort()).toEqual([...twoCells])
  })
}

test('with no Nerd Font under NO_COLOR the Symbol icons are drawn with no colour', async ($, on) => {
  engine(on, { env: { BETTER_TUI_NERD_FONT: '0', NO_COLOR: '1' } })
  await start($)

  const { line, spans } = await drawn($, 200)
  // No logo has named an effort here, so the pieces before the time are 116 cells, and its own 7.
  expect(line).toEndWith(`→ 3d4h${' '.repeat(77)}◴ 1h33m`)
  expect([...spans, ...(await below($)).spans].filter(s => s.color !== undefined)).toEqual([])
})

test('a GitLab repo takes GitLab\'s icon and orange', async ($, on) => {
  const gitlab = () => ({ vcs: 'git', root: CWD, mainRoot: CWD, revision: 'abc', branch: 'main', defaultBranch: null, remote: 'https://gitlab.com/grp/proj.git' })
  engine(on, { vcs: gitlab })
  await start($)

  const { line, spans } = await drawn($, 200)
  expect(spanOf(spans, ICON.gitlab)?.color).toBe(INK.gitlab)
  expect(spanOf(spans, 'grp/proj')?.color).toBe(INK.gitlab)
  expect(line.startsWith(`${ICON.gitlab}grp/proj │ ${ICON.branch}main`)).toBe(true)
})

test('with no Nerd Font a GitLab repo takes the one repo icon, ⚷ in the text colour, its name in GitLab\'s orange', async ($, on) => {
  // The owner's Q2: the three repo logos become one plain repo symbol.
  engine(on, { vcs: () => copy('https://gitlab.com/grp/proj.git'), env: { BETTER_TUI_NERD_FONT: '0' } })
  await start($)

  const { line, spans } = await drawn($, 200)
  expect(line.startsWith('⚷ grp/proj │ ☍ main │ ')).toBe(true)
  expect(spanOf(spans, '⚷ ')?.color).toBe(INK.text)
  expect(spanOf(spans, 'grp/proj')?.color).toBe(INK.gitlab)
})

// Linux's standard font (DejaVu Sans Mono) has no ⚷ (U+26B7); Windows Terminal draws it from Segoe UI Symbol, under WSL
// too (the Fable agent's DirectWrite probe of 2026-12-19, Cascadia Mono and Consolas alike), and the owner picked ☍
// (U+260D) from pictures taken there (Doofess/better-tui#28). On Linux both read as word labels, the bar's separator
// between them (#466), and two cells follow each arrow and each symbol (Doofess/better-tui#35), so none its terminal
// takes from a wider font touches the word after it.
test('with no Nerd Font on Linux the bar keeps `Repo →` and `Branch →`, two cells after each arrow and each symbol', async ($, on) => {
  const time = engine(on, { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux' })
  await opened($, time)

  expect((await drawn($, 200)).line).toBe(
    `Repo →  Doofess/claude-setup │ Branch →  main │ ✻  Opus ↯  high │ ≡  █████ → 112k/267k │ ◷  5H █████ → 2h10m │ ▦  7D █████ → 3d4h${' '.repeat(63)}◴  1h33m`,
  )
})

// No override (an empty BETTER_TUI_NERD_FONT is none) and no font found. VS Code's terminal on Linux draws Linux's set
// too (Doofess/better-tui#35).
for (const [name, env] of [
  ['a terminal whose font cannot be read', {}],
  ["VS Code's terminal", { TERM_PROGRAM: 'vscode' }],
] as const) {
  test(`with no Nerd Font recognised in ${name} on Linux the bar draws Linux's set`, async ($, on) => {
    const time = engine(on, { env: { BETTER_TUI_NERD_FONT: '', ...env }, platform: () => 'linux' })
    await opened($, time)

    expect((await drawn($, 200)).line).toStartWith('Repo →  Doofess/claude-setup │ Branch →  main │ ✻  Opus ↯  high │ ≡  ')
  })
}

for (const [platform, place] of [
  ['wsl', '⚷ Doofess/claude-setup │ ☍ main'],
  ['windows', '⚷ Doofess/claude-setup │ ☍ main'],
  ['macos', '⚷ Doofess/claude-setup │ ☍ main'],
] as const) {
  test(`with no Nerd Font on ${platform} the repo and branch read \`${place}\``, async ($, on) => {
    engine(on, { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => platform })
    await start($)

    expect((await drawn($, 200)).line).toStartWith(`${place} │ ✻ Opus`)
  })
}

/**
 * The demo figures in VS Code's terminal on Windows with no Nerd Font (Doofess/better-tui#36): ⧗ (U+29D7), ☷ (U+2637)
 * and ✇ (U+2707) for the symbols that terminal squeezes, and two spaces after each symbol but ☷, which Claude Code
 * counts as two cells, so one space after it leaves two blank cells there too. It is 116 characters and 117 cells; the
 * session time's 8 cells come at the right end.
 */
const VSCODE_ROW =
  '⚷  Doofess/claude-setup │ ☍  main │ ✻  Opus ↯  high │ ≡  █████ → 112k/267k │ ⧗  5H █████ → 2h10m │ ☷ 7D █████ → 3d4h'

test("in VS Code's terminal on Windows with no Nerd Font the bar draws that terminal's symbols, two cells after each", async ($, on) => {
  const time = engine(on, { env: IN_VSCODE })
  await opened($, time)

  const { line, spans } = await drawn($, 200)
  expect(line).toBe(`${VSCODE_ROW}${' '.repeat(75)}✇  1h33m`)
  // Each stand-in in the colour of the symbol it stands for.
  expect(['⧗  ', '☷ ', '✇  '].map(icon => spanOf(spans, icon)?.color)).toEqual([INK.meterLow, INK.meterLow, INK.permission])
})

test("in VS Code's terminal on Windows the bar gives up its pieces in the same order, its wider gaps and ☷'s two cells counted", async ($, on) => {
  const time = engine(on, { env: IN_VSCODE })
  await opened($, time)

  // VSCODE_ROW is 117 cells, ☷ being two, and the session time and its gap 10: at each width the line that fits, whole at
  // exactly 127 cells and at one less a form of the repo shorter, by the owner's 8 cells, then by the 12 `Git` is shorter
  // than the symbol and the name; under that the 7-day meter goes with its reset time, and the repo is whole in its room;
  // and so on to the 5-hour one, whose room the 7-day one, a cell narrower, does not take. The blank cells before the time
  // are what each leaves of the width.
  const five = VSCODE_ROW.split(' │ ☷')[0] ?? ''
  const unowned = (row: string) => row.replace('Doofess/', '')
  const word = (row: string) => row.replace('⚷  Doofess/claude-setup', 'Git')
  for (const [columns, row, blank] of [
    [127, VSCODE_ROW, 2],
    [126, unowned(VSCODE_ROW), 9],
    [119, unowned(VSCODE_ROW), 2],
    [118, word(VSCODE_ROW), 13],
    [107, word(VSCODE_ROW), 2],
    [106, five, 2],
    [105, unowned(five), 9],
    [98, unowned(five), 2],
    [97, word(five), 13],
    [86, word(five), 2],
    [85, '⚷  Doofess/claude-setup │ ☍  main │ ✻  Opus ↯  high │ ≡  █████ → 112k/267k', 3],
  ] as const) {
    expect([columns, (await drawn($, columns)).line]).toEqual([columns, `${row}${' '.repeat(blank)}✇  1h33m`])
  }
})

// The variant goes by the operating system and the terminal's own name together. Under WSL, VS Code's window and its
// terminal are Windows' own, as Windows Terminal's are.
for (const [name, platform, env, start5h, endTime] of [
  ["VS Code's terminal under WSL", 'wsl', IN_VSCODE, '│ ⧗  5H ', '  ✇  1h33m'],
  ["VS Code's terminal on a Mac", 'macos', IN_VSCODE, '│ ◷ 5H ', '  ◴ 1h33m'],
  ['Windows Terminal', 'windows', { BETTER_TUI_NERD_FONT: '0' }, '│ ◷ 5H ', '  ◴ 1h33m'],
  ['WezTerm on Windows', 'windows', { BETTER_TUI_NERD_FONT: '0', TERM_PROGRAM: 'WezTerm' }, '│ ◷ 5H ', '  ◴ 1h33m'],
] as const) {
  test(`in ${name} with no Nerd Font the bar's 5-hour meter reads \`${start5h.slice(2, -1)}\` and its time \`${endTime.slice(2)}\``, async ($, on) => {
    engine(on, { env, platform: () => platform })
    await start($)

    const { line } = await drawn($, 200)
    expect(line).toContain(start5h)
    expect(line).toEndWith(endTime)
  })
}

test("in VS Code's terminal on Linux with no Nerd Font the bar draws Linux's Symbol icons, no stand-in", async ($, on) => {
  engine(on, { env: IN_VSCODE, platform: () => 'linux' })
  await start($)

  const { line } = await drawn($, 200)
  expect(line).toStartWith('Repo →  Doofess/claude-setup │ Branch →  main │ ✻  Opus ')
  expect(['◷', '▦', '◴', '⧗', '☷', '✇'].filter(icon => line.includes(icon))).toEqual(['◷', '▦', '◴'])
})

test("with BETTER_TUI_NERD_FONT at 1 VS Code's terminal on Windows draws the Nerd Font icons", async ($, on) => {
  const time = engine(on, { env: { ...IN_VSCODE, BETTER_TUI_NERD_FONT: '1' } })
  await opened($, time)

  const { line } = await drawn($, 200)
  expect(line).toStartWith(ICON.github)
  expect(plain(line)).toBe(DEMO_ROW)
})

test('with no icon at all a detached head in a repo reads as a branch does, its short sha after `Branch →`', async ($, on) => {
  // engine.tsx's `copy`, its branch null where HEAD is detached: d.ts 2.1.353 VcsWorkingCopy.branch (24133), "null
  // where it is on none", with `revision` what is checked out.
  engine(on, { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux', vcs: () => copy(undefined, null) })
  await start($)

  expect((await drawn($, 200)).line).toStartWith('Repo →  Doofess/claude-setup │ Branch →  0123456 │ ✻  Opus')
})

test('`Repo →` is in the text colour and the repo keeps its own', async ($, on) => {
  engine(on, { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux' })
  await start($)

  expect((await drawn($, 200)).spans.slice(0, 3)).toEqual([
    { text: 'Repo', color: INK.text, bold: false },
    { text: ' →  ', color: INK.text, bold: false },
    { text: 'Doofess/claude-setup', color: INK.permission, bold: false },
  ])
})

test('after a hot reload (no session.start) the bar draws `Repo →` until the platform is read after the draw, then ⚷', async ($, on) => {
  const time = engine(on, { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'windows' })
  await measure($)

  const ui = await $.ui.mount(STATUS(200))
  expect(await bar(ui)).toStartWith('Repo → Doofess/claude-setup')
  await time.advance(1)
  expect(await bar(ui)).toStartWith('⚷ Doofess/claude-setup')
  await ui.unmount()
})

test('with a Nerd Font on Linux the repo keeps its Nerd Font icon', async ($, on) => {
  engine(on, { platform: () => 'linux' })
  await start($)

  expect((await drawn($, 200)).line).toStartWith(`${ICON.github}Doofess/claude-setup │ ${ICON.branch}main`)
})

test('a self-hosted GitLab remote, over ssh with a port, takes the GitLab look too', async ($, on) => {
  // statusbar.py's workspace.repo case: the mod has no workspace.repo (the repo comes from the engine's working
  // copy's remote alone), so its GitLab look comes from the remote, whatever its host and form.
  engine(on, { vcs: () => copy('ssh://git@gitlab.example.org:2222/a/b.git') })
  await start($)

  const { line, spans } = await drawn($, 200)
  expect(line.startsWith(`${ICON.gitlab}a/b │ `)).toBe(true)
  expect(spanOf(spans, 'a/b')?.color).toBe(INK.gitlab)
})

test('outside a repo there is no repo or branch; a detached head shows its short sha', async ($, on) => {
  let copy: object | null = null
  engine(on, { vcs: () => copy })
  await start($)
  expect(plain((await drawn($, 200)).line).startsWith('  Opus')).toBe(true)

  copy = { vcs: 'git', root: CWD, mainRoot: CWD, revision: '0123456789abcdef', branch: null, defaultBranch: null, remote: null }
  await measure($)
  expect(plain((await drawn($, 200)).line).startsWith('  0123456 │   Opus')).toBe(true)
})

test('the model icon is the robot, in the model\'s colour, or the text colour for a model with no family', async ($, on) => {
  let model = 'claude-opus-5-5'
  engine(on, { model: () => model, label: () => (model === 'claude-opus-5-5' ? 'Opus' : undefined) })
  await start($)
  expect(spanOf((await drawn($, 200)).spans, ICON.robot)?.color).toBe(INK.claude)

  // A model the engine has no display name for shows its id.
  model = 'x-model'
  await measure($)
  const { spans } = await drawn($, 200)
  expect(spanOf(spans, ICON.robot)?.color).toBe(INK.text)
  expect(spanOf(spans, 'x-model')?.color).toBe(INK.text)
})

test('each model family its own colour, as the agent rows draw it', async ($, on) => {
  let model = ''
  engine(on, { model: () => model, label: () => model })
  await start($)

  for (const [id, role] of [
    ['claude-opus-5-5', 'claude'],
    ['claude-sonnet-5-5', 'ide'],
    ['claude-haiku-5-5', 'planMode'],
    ['claude-mythos-1', 'text'],
  ] as const) {
    model = id
    await measure($)
    expect([id, spanOf((await drawn($, 200)).spans, id)]).toEqual([id, { text: id, color: INK[role], bold: true }])
  }
})

test('the effort has a bolt in its colour, each level its own', async ($, on) => {
  let level = 'low'
  engine(on)
  on('turn.step', async function* () {
    return { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  await start($)

  for (const [effort, role] of [['low', 'success'], ['medium', 'warning'], ['high', 'error']] as const) {
    level = effort
    await steps($, level)
    const { spans } = await drawn($, 200)
    expect([effort, spanOf(spans, ICON.bolt)?.color, spanOf(spans, effort)?.color]).toEqual([effort, INK[role], INK[role]])
  }

})

/** The colours of the `n` spans after the span `after` (an icon), letter by letter, and that icon's. */
const after = (spans: { text: string; color: unknown; bold: unknown }[], icon: string, n: number) => {
  const at = spans.findIndex(s => s.text === icon)
  return { icon: spans[at]?.color, letters: spans.slice(at + 1, at + 1 + n).map(s => [s.text, s.color, s.bold]) }
}

// The three effects stay still (the owner's Q83, #322): each is drawn the same a minute on.
test('xhigh is a still shimmer: the violet word with its middle letter in the lighter violet', async ($, on) => {
  const time = engine(on)
  await opened($, time, 'Opus 5.5 with xhigh effort')
  const still = [...'xhigh'].map((c, i) => [c, i === 2 ? INK.autoAcceptShimmer : INK.autoAccept, false])

  for (const at of ['now', 'a minute on']) {
    const { icon, letters } = after((await drawn($, 200)).spans, ICON.bolt, 5)
    expect([at, icon, letters]).toEqual([at, INK.autoAccept, still])
    await time.advance(60_000)
  }
})

test('max is a still rainbow: a red bolt, then orange, yellow and green', async ($, on) => {
  const time = engine(on)
  await opened($, time, 'Opus 5.5 with max effort')

  for (const at of ['now', 'a minute on']) {
    const { icon, letters } = after((await drawn($, 200)).spans, ICON.bolt, 3)
    expect([at, icon, letters]).toEqual([
      at,
      INK.rainbowRed,
      [
        ['m', INK.rainbowOrange, false],
        ['a', INK.rainbowYellow, false],
        ['x', INK.rainbowGreen, false],
      ],
    ])
    await time.advance(60_000)
  }
})

test('Fable\'s name is a still gold gradient in bold, gold to amber, the robot in the first gold', async ($, on) => {
  const time = engine(on, { model: () => 'claude-fable-5-1', label: () => 'Fable 5.1' })
  await start($)
  const G = [INK.fableGold1, INK.fableGold2, INK.fableGold3, INK.fableGold4, INK.fableGold5]
  // statusbar.py's linear gradient over the name's nine letters, in the palette's five stops.
  const stops = [0, 1, 1, 2, 2, 3, 3, 4, 4]

  for (const at of ['now', 'a minute on']) {
    const { icon, letters } = after((await drawn($, 200)).spans, ICON.robot, 9)
    expect([at, icon, letters]).toEqual([at, INK.fableGold1, [...'Fable 5.1'].map((c, i) => [c, G[stops[i] as number], true])])
    await time.advance(60_000)
  }
})

for (const background of [REFERENCE, '#f6f5f3']) {
  test(`on ${background} a Fable agent row draws the bar's gold gradient: the same robot, the same first gold and last amber`, async ($, on) => {
    // #467, the owner's: the row's name takes the bar's gradient, worked out on the same background. The agent's events
    // in the d.ts's shapes (2.1.353): AgentSpawnInput (589) answered by an AgentSpawnResult (778, `model`, `agentId`),
    // a TurnStepInput (22162) carrying that agentId, and the ToolUse row's props (15400).
    engine(on, { model: () => 'claude-fable-5-1', label: () => 'Fable 5.1', env: { TERMINAL_BACKGROUND: background } })
    on('tool.call', { tool: 'Agent' }, () => ({ ref: 'r', text: '', result: { status: 'completed' } }) as never)
    on('agent.spawn', () => ({ model: 'claude-fable-5-1', agentId: 'a1' }))
    on('turn.step', async function* () {
      return { turnId: 'u1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
    })
    await start($)
    await $.agent.spawn({ prompt: 'Do it', description: 'Do it', subagentType: 'worker', tool_use_id: 'tu1', background: false } as never)
    for await (const _ of $.turn.step({ turnId: 'u1', index: 0, model: 'claude-fable-5-1', effort: 'high', messageCount: 1, agentId: 'a1' })) {
      // the chunks are the engine's
    }

    const onBar = after((await drawn($, 200)).spans, ICON.robot, 9)
    const ui = await $.ui.mount({
      plugin: 'better-tui',
      surface: 'terminal',
      component: 'ToolUse',
      requestId: 'tu1',
      props: { tool_use_id: 'tu1', tool: 'Agent', input: { description: 'Do it', subagent_type: 'worker' }, isRunning: true, isErrored: false, isInterrupted: false },
    })
    const spans = (await ui.findAll({ type: 'Text' })).map(t => ({ text: t.text, color: t.props.color, bold: t.props.bold }))
    await ui.unmount()
    const onRow = after(spans, ICON.robot, 5)

    const ink = palette(background)
    // The bar's nine letters and the row's five each run from the first gold to the last amber, bold.
    expect([onRow.icon, onRow.letters[0], onRow.letters[4]]).toEqual([onBar.icon, ['F', onBar.letters[0]?.[1], true], ['e', onBar.letters[8]?.[1], true]])
    expect([onBar.icon, onBar.letters[0]?.[1], onBar.letters[8]?.[1]]).toEqual([ink.fableGold1, ink.fableGold1, ink.fableGold5])
    expect(onRow.letters.map(l => l[1])).toEqual([ink.fableGold1, ink.fableGold2, ink.fableGold3, ink.fableGold4, ink.fableGold5])
  })
}

/** How many `$.clock.every` periods of each length ran beneath the plugin. */
const periodsOf = (on: Parameters<typeof engine>[0]) => {
  const by: Record<number, number> = {}
  on('*', (_, e, next) => {
    if (next.is('clock.every', e)) {
      by[e.ms] = (by[e.ms] ?? 0) + 1
    }

    return next(e as never)
  })
  return by
}

test('no timer runs for the effects: whatever the model or effort, the bar\'s only timer is its minute', async ($, on) => {
  const periods = periodsOf(on)
  let model = 'claude-opus-5-5'
  const time = engine(on, { model: () => model, label: () => model })
  on('turn.step', async function* () {
    return { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  await start($)
  const ui = await $.ui.mount(STATUS(200))

  for (const [id, effort] of [
    ['claude-opus-5-5', 'high'],
    ['claude-opus-5-5', 'xhigh'],
    ['claude-opus-5-5', 'max'],
    ['claude-fable-5-1', 'high'],
    ['claude-fable-5-1', 'max'],
  ] as const) {
    model = id
    await steps($, effort)
    await measure($)
    await time.advance(60_000)
  }

  await ui.unmount()
  expect(Object.keys(periods)).toEqual(['60000'])
})

/** A main-loop request at `effort` (d.ts TurnStepInput: no agentId on main; `effort` the level it asks for). */
const steps = async ($: Raise, effort?: string) => {
  for await (const _ of $.turn.step({ turnId: 't', index: 0, model: 'claude-opus-5-5', messageCount: 1, ...(effort === undefined ? {} : { effort }) } as never)) {
    // the chunks are the engine's
  }
}

// #466 (the owner's decisions of 2026-12-20, reversing #414's word label with any font): the branch falls back as the
// repo does, its Nerd Font icon (U+E0A0, Powerline's branch, as before 1.2.0), else ☍, each in the meters' yellow,
// else `Branch →`, the word in the meters' yellow; the arrow and the name in the text colour.
for (const [name, env, platform, marker] of [
  ['with a Nerd Font', { BETTER_TUI_NERD_FONT: '1' }, 'windows', [{ text: '\u{E0A0} ', color: INK.meterMid, bold: false }]],
  ['with the Symbol icons', { BETTER_TUI_NERD_FONT: '0' }, 'windows', [{ text: '☍ ', color: INK.meterMid, bold: false }]],
  [
    'with no icon at all',
    { BETTER_TUI_NERD_FONT: '0' },
    'linux',
    [
      { text: 'Branch', color: INK.meterMid, bold: false },
      { text: ' →  ', color: INK.text, bold: false },
    ],
  ],
] as const) {
  test(`${name} the branch's marker is drawn after the separator, the name in the text colour`, async ($, on) => {
    engine(on, { env, platform: () => platform })
    await start($)

    const { spans } = await drawn($, 200)
    const at = spans.findIndex(s => s.text === 'main')
    expect(spans.slice(at - marker.length - 1, at + 1)).toEqual([
      { text: ' │ ', color: INK.text, bold: false },
      ...marker,
      { text: 'main', color: INK.text, bold: false },
    ])
  })
}

test('a meter\'s icon and figures take its level\'s colour, its blocks the level\'s fill and track', async ($, on) => {
  let used = 42
  engine(on, { usage: () => usage({ rateLimits: [{ kind: 'five_hour', percentUsed: used }] }) })
  await start($)
  const tracks = trackColours()

  const { spans } = await drawn($, 200)
  expect(spanOf(spans, ICON.ctx)?.color).toBe(INK.meterLow)
  expect(spanOf(spans, ' → 112k/267k')?.color).toBe(INK.meterLow)

  // Green below 50, yellow from 50, orange from 70, red from 90: 5 cells filled to the percentage, rounded half up
  // (the first and the last in the test below).
  for (const [pct, fill, track, filled] of [
    [49, INK.meterLow, tracks.low, 2],
    [50, INK.meterMid, tracks.mid, 3],
    [70, INK.claude, tracks.high, 4],
    [90, INK.error, tracks.max, 4],
    [100, INK.error, tracks.max, 5],
    [0, INK.meterLow, tracks.low, 0],
  ] as const) {
    used = pct
    await measure($)
    const meter = (await drawn($, 200)).spans
    const blocks = [
      ...(filled > 0 ? [{ text: '█'.repeat(filled), color: fill, bold: false }] : []),
      ...(filled < 5 ? [{ text: '█'.repeat(5 - filled), color: track, bold: false }] : []),
    ]
    // The window's name, a space, then the blocks.
    const at = meter.findIndex(s => s.text === '5H') + 2
    expect([pct, ...meter.slice(at, at + blocks.length)]).toEqual([pct, ...blocks])
  }
})

// With no percentage on the bar (Doofess/better-tui#61) a meter that is full, or not used at all, must look it: rounding
// alone would draw 90% as 100% and 9% as 0%.
test('a meter\'s last block fills only at 100% or more, its first as soon as anything is used, and between them the blocks are rounded', () => {
  /** The blocks filled of the meter whose first block comes after `name`: those not in its track's colour. */
  const filled = (data: BarData, name: string) => {
    const { line } = layout(data, BAR_INK, 'symbols', 200)
    const from = line.findIndex(s => s.text === name)
    const blocks = line.slice(from).filter(s => s.text.startsWith('█'))
    const first = blocks[0]
    return first === undefined || Object.values(trackColours()).includes(first.colour ?? '') ? 0 : first.text.length
  }

  for (const [percent, blocks] of [[0, 0], [0.4, 1], [1, 1], [9, 1], [10, 1], [29, 1], [30, 2], [50, 3], [89, 4], [90, 4], [99, 4], [99.9, 4], [100, 5], [104, 5]] as const) {
    const plans = { five_hour: { percent }, seven_day: { percent } }
    expect([percent, filled({ ...DEMO, plans }, '5H'), filled({ ...DEMO, plans }, '7D')]).toEqual([percent, blocks, blocks])
  }

  // The context meter's limit is 267,000 here; past it, before Claude Code compacts, the meter stays full.
  for (const [tokens, blocks] of [[0, 0], [1, 1], [133_500, 3], [266_999, 4], [267_000, 5], [300_000, 5]] as const) {
    expect([tokens, filled({ ...DEMO, tokens }, '≡ ')]).toEqual([tokens, blocks])
  }
})

/** Today's meter tracks on the dark reference (statusbar.py's LEVELS), each its fill's hue at a third of the brightness. */
const trackColours = () => ({ low: '#194325', mid: '#4e4314', high: '#48281d', max: '#55242b' })

// In Nerd Font icons and in Symbol icons (BETTER_TUI_NERD_FONT at 1, then 0).
for (const font of ['1', '0']) {
  test(`everything visible has a colour, the separators and reset times the text colour, nothing dim (BETTER_TUI_NERD_FONT=${font})`, async ($, on) => {
    engine(on, { env: { BETTER_TUI_NERD_FONT: font } })
    await start($)

    const { spans } = await drawn($, 200)

    for (const span of spans.filter(s => s.text.trim() !== '')) {
      expect([span.text, span.color === undefined]).toEqual([span.text, false])
      expect([span.text, span.color === INK.dim]).toEqual([span.text, false])
    }

    expect(spanOf(spans, ' │ ')?.color).toBe(INK.text)
    expect(spanOf(spans, '→ 2h10m')?.color).toBe(INK.text)
  })
}

test('every colour the bar draws is one of the palette or a meter track', async ($, on) => {
  engine(on, { usage: () => usage({ rateLimits: [{ kind: 'five_hour', percentUsed: 95 }, { kind: 'seven_day', percentUsed: 75 }] }) })
  await start($)
  const allowed = new Set<unknown>([...Object.values(INK), ...Object.values(trackColours())])

  for (const span of (await drawn($, 200)).spans.filter(s => s.color !== undefined)) {
    expect([span.text, allowed.has(span.color)]).toEqual([span.text, true])
  }
})

test('with NO_COLOR set, the bar draws no colour, and each meter says in percent how full it is', async ($, on) => {
  const time = engine(on, { env: { NO_COLOR: '1' } })
  await opened($, time)

  const { line, spans } = await drawn($, 200)
  expect(plain(line)).toBe(COLOURLESS_ROW)
  expect(spans.filter(s => s.color !== undefined)).toEqual([])
})

/** A minute, in ms. */
const MINUTE = 60_000

// Doofess/better-tui#30 (the owner, 2026-12-23 to 2026-12-26): the time left before the prompt cache expires, a meter that
// drains, with its percentage where there is colour too. In the second row, blocks under blocks (Doofess/better-tui#73),
// its name after its icon (the owner, 2026-12-28, Doofess/better-tui#80), and its percentage under what follows the arrow
// above, or with no colour under the percentage above (the owner, 2026-12-29, Doofess/better-tui#85).
for (const [name, options, meter, above] of [
  ['the Nerd Font icons', {}, '\u{F01E} Cache █████   62% → 37m', /█ → (?=\d)/],
  ['the Symbol icons', { env: { BETTER_TUI_NERD_FONT: '0' } }, '↻ Cache █████   62% → 37m', /█ → (?=\d)/],
  ["Linux's Symbol icons", { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux' }, '↻  Cache █████   62% → 37m', /█ → (?=\d)/],
  ["the Symbol icons of VS Code's terminal on Windows", { env: IN_VSCODE }, '↻  Cache █████   62% → 37m', /█ → (?=\d)/],
  ['no colour', { env: { BETTER_TUI_NERD_FONT: '0', NO_COLOR: '1' } }, '↻ Cache █████ 62%  → 37m', /█ (?=\d)/],
] as const) {
  test(`with ${name} the cache meter stands under the context meter, first block under first block and percentage under what follows those above: its name, its percentage, the time until it expires`, async ($, on) => {
    engine(on, { ...options, usage: () => usage({ promptCache: promptCache(37 * MINUTE) }) })
    await start($)

    const onBar = (await drawn($, 200)).line
    const { line } = await below($)
    expect(onBar).not.toContain(meter.slice(0, 1))
    expect(line).toMatch(/^ {2,}\S/)
    expect(line.trimStart()).toStartWith(`${meter}  `)
    // The default mode's label, 19 cells of the engine's, stands before the second row.
    expect(19 + blockAt(line)).toBe(blockAt(onBar))
    const [said, percent] = [above.exec(onBar), /█ +(?=62%)/.exec(line)]
    expect((percent?.[0].length ?? 0) - 1).toBe((said?.[0].length ?? 0) - 1)
  })
}

/** The cache meter's spans in the second row, from its icon to its percentage, as [text, colour]; empty where there is none. */
const cacheMeter = async ($: Raise) => {
  const { spans } = await below($)
  const from = spans.findIndex(s => s.text === '↻ ')
  const to = spans.findIndex((s, i) => i > from && s.text.endsWith('%'))
  return from < 0 ? [] : spans.slice(from, to + 1).map(s => [s.text, s.color])
}

// The colours by the share left as the bar says it: green from 50%, yellow under 50, orange under 30, red under 10. The
// blocks are fifths of it, rounded, and one at least while the cache is warm, as is 1%. Three before the last have a
// share that is no whole percent: 49.6, 89.6 and 0.01.
test('the cache meter drains from green through yellow and orange to red, its blocks the fifths of the percentage beside them', async ($, on) => {
  let left = 0
  engine(on, { env: { BETTER_TUI_NERD_FONT: '0' }, usage: () => usage({ promptCache: promptCache(left) }) })
  await start($)
  const tracks = trackColours()
  const percentOf = (percent: number) => (percent / 100) * 60 * MINUTE

  for (const [at, percent, filled, fill, track] of [
    [percentOf(100), 100, 5, INK.meterLow, tracks.low],
    [percentOf(90), 90, 5, INK.meterLow, tracks.low],
    [percentOf(89), 89, 4, INK.meterLow, tracks.low],
    [percentOf(50), 50, 3, INK.meterLow, tracks.low],
    [percentOf(49), 49, 2, INK.meterMid, tracks.mid],
    [percentOf(30), 30, 2, INK.meterMid, tracks.mid],
    [percentOf(29), 29, 1, INK.claude, tracks.high],
    [percentOf(10), 10, 1, INK.claude, tracks.high],
    [percentOf(9), 9, 1, INK.error, tracks.max],
    [percentOf(1), 1, 1, INK.error, tracks.max],
    [percentOf(49.6), 50, 3, INK.meterLow, tracks.low],
    [percentOf(89.6), 90, 5, INK.meterLow, tracks.low],
    [percentOf(0.01), 1, 1, INK.error, tracks.max],
    // A request just made, its start a moment ahead of the reading: never more than full.
    [percentOf(100) + 5000, 100, 5, INK.meterLow, tracks.low],
  ] as const) {
    left = at
    await measure($)
    expect([percent, await cacheMeter($)]).toEqual([
      percent,
      [['↻ ', fill], ['Cache ', fill], ['█'.repeat(filled), fill], ...(filled < 5 ? [['█'.repeat(5 - filled), track]] : []), [`   ${percent}%`, fill]],
    ])
  }
})

test('a cache that lives five minutes drains over five', async ($, on) => {
  engine(on, { env: { BETTER_TUI_NERD_FONT: '0' }, usage: () => usage({ promptCache: promptCache(4 * MINUTE, '5m') }) })
  await start($)

  expect((await below($)).line).toContain('  ↻ Cache █████   80% → 4m  ')
})

// Expired means empty: the blocks a dim grey's track, as a level's are its colour's, since blocks in the dim grey itself
// would look like a full meter.
test('an expired cache is an empty, dim meter at 0% with no time: past its time, or cold before it', async ($, on) => {
  let cache: object = promptCache(-MINUTE)
  engine(on, { env: { BETTER_TUI_NERD_FONT: '0' }, usage: () => usage({ promptCache: cache }) })
  await start($)

  for (const expired of [promptCache(-MINUTE), promptCache(0), { ...promptCache(-1), isWarm: true }, { ...promptCache(37 * MINUTE), isWarm: false }]) {
    cache = expired
    await measure($)
    expect([expired, await cacheMeter($)]).toEqual([expired, [['↻ ', INK.dim], ['Cache ', INK.dim], ['█████', '#383838'], ['   0%', INK.dim]]])
    // Only the cost comes after it.
    expect((await below($)).line).toMatch(/^ {2,}↻ Cache █{5} {3}0% {2,}\$ 1\.23$/)
  }
})

test('with a prompt cache or none the bar is the same, and with none read, or nothing cached, there is no cache meter', async ($, on) => {
  let cache: object | undefined
  const time = engine(on, { usage: () => usage({ promptCache: cache }) })
  await opened($, time)
  const { line } = await drawn($, 200)
  expect(plain(line)).toBe(DEMO_ROW)
  expect((await below($)).line).toMatch(/^ +\$ 1\.23$/)

  // Nothing cached: no `expiresAt` (d.ts SessionPromptCache).
  cache = { isWarm: false, ttl: '1h' }
  await measure($)
  expect((await below($)).line).toMatch(/^ +\$ 1\.23$/)

  cache = promptCache(37 * MINUTE)
  await measure($)
  expect((await below($)).line).toContain('\u{F01E} Cache █')
  // The reset times, a moment on, are the only difference.
  const times = /→ \w+ */g
  expect((await drawn($, 200)).line.replace(times, '')).toBe(line.replace(times, ''))
})

/**
 * The live check's world at an 80-column window (2026-12-14, `-Columns 80`): Opus 5.5 at high effort in its 400k
 * auto-compact window, 37k of context, no plan reading yet. The engine's `columns` is the window's less 4, the cells
 * statusbar.py fitted to (observed 116 at 120: agent-wiki shared/notes/claude-code/
 * 2026-12-13-mod-statusbar-port-refresh-2.1.346.md, "Width").
 */
const AT_80 = 80 - 4
const narrow = (on: Parameters<typeof engine>[0], branch: string, env: Record<string, string> = {}) =>
  engine(on, {
    usage: () => usage({ context: { tokens: 37_000, window: 1_000_000 }, rateLimits: [], cost: undefined }),
    label: () => 'Opus 5.5',
    vcs: () => copy('https://github.com/Doofess/claude-setup.git', branch),
    breakdown: () => breakdown(400_000, 367_000),
    env,
  })

test('at an 80-column window the bar keeps its pieces, the repo its icon alone, and narrower the branch is cut', async ($, on) => {
  const time = narrow(on, 'mod-statusbar-317')
  await opened($, time)

  // The session time and its gap take 9 of the 76 cells (Doofess/better-tui#43), the icons read as spaces.
  expect(plain((await drawn($, AT_80)).line)).toBe('  │   mod-statusbar-317 │   Opus 5.5   high │   █████ → 37k/367k       1h33m')
  expect(plain((await drawn($, 77 - 4)).line)).toBe('  │   mod-statusbar-317 │   Opus 5.5   high │   █████ → 37k/367k    1h33m')
  expect(plain((await drawn($, 76 - 4)).line)).toBe('  │   mod-statusbar-3… │   Opus 5.5   high │   █████ → 37k/367k    1h33m')
  // At 90 columns the repo's name still has its room, a cell less and it goes whole.
  expect(plain((await drawn($, 90 - 4)).line)).toBe('  claude-setup │   mod-statusbar-317 │   Opus 5.5   high │   █████ → 37k/367k    1h33m')
  expect(plain((await drawn($, 89 - 4)).line)).toStartWith('  │   mod-statusbar-317 │ ')
})

test('a branch too long for the window is cut with an ellipsis once the repo is at its shortest, so no piece is cut by the engine', async ($, on) => {
  // Live at 80 columns on a worktree branch (A80.png): the pieces that always stay came to 89 cells, and the engine
  // cut the line at the row's edge through the context meter.
  const time = narrow(on, 'worktree-agent-ae6698831d44487a6')
  await opened($, time)

  const line = plain((await drawn($, AT_80)).line)
  expect(line).toBe('  │   worktree-agent-ae66… │   Opus 5.5   high │   █████ → 37k/367k    1h33m')
  expect([...line].length).toBe(AT_80)

  // The fit is the footer row's `columns`, not the window's: `viewport.columns` is the whole surface (d.ts
  // RenderViewport, "Cells across"), 4 cells wider than the row the line is cut at.
  const ui = await $.ui.mount({ ...STATUS(AT_80), viewport: { columns: 80, rows: 30 } } as never)
  expect(plain((await ui.findAll({ type: 'Text' }))[0]?.text)).toBe(line)
  await ui.unmount()
})

test('at 61 columns, where the repo and branch at their shortest still leave the line too wide, the effort moves whole to the hint line, the repo stays and the branch takes the room', async ($, on) => {
  // Live at 60 columns on a worktree branch (c60.png, the live check of f3c5690) the pieces that always stay were a cell
  // over the 56-cell footer even with the repo and the branch at one letter each, and the engine cut the context's
  // figure. The repo stays then (the owner, 2026-12-28, Doofess/better-tui#79). With its icon alone, the branch at one
  // letter and the session time and its gap the line takes 58 cells, a 62-column window's footer.
  const time = narrow(on, 'worktree-agent-ae6698831d44487a6')
  await opened($, time)

  expect(plain((await drawn($, 62 - 4)).line)).toBe('  │   w… │   Opus 5.5   high │   █████ → 37k/367k    1h33m')
  const line = plain((await drawn($, 61 - 4)).line)
  expect(line).toBe('  │   worktre… │   Opus 5.5 │   █████ → 37k/367k    1h33m')
  expect([...line].length).toBe(57)
  await time.advance(100)
  const ui = await $.ui.mount(HINT_ROW('? for shortcuts', 61))
  expect(plain((await ui.findAll({ type: 'Text' }))[0]?.text)).toContain(' high')
  await ui.unmount()
})

// The owner's Q40 (2026-12-19): `Branch →` stays, and no figure is ever cut by the engine at the row's edge; a piece
// that does not fit moves whole to the hint line. Names the bar shortens itself with `…` are fine.
for (const font of ['1', '0']) {
  for (const branch of ['mod-statusbar-317', 'worktree-agent-ae6698831d44487a6']) {
    test(`at 60 and 80 columns no figure is cut, the context whole on the bar (BETTER_TUI_NERD_FONT=${font}, branch ${branch})`, async ($, on) => {
      const time = narrow(on, branch, { BETTER_TUI_NERD_FONT: font })
      await opened($, time)

      for (const columns of [60, 80]) {
        const line = plain((await drawn($, columns - 4)).line)
        // The line fills the footer row and no more, so the engine cuts nothing, and it ends with the context's whole
        // figure and the session time.
        expect([columns, [...line].length, /│ [ ≡] █████ → 37k\/367k {2,}[ ◴] 1h33m$/.test(line)]).toEqual([columns, columns - 4, true])
      }
    })
  }
}

// The manual's 40-column picture (statusbar-narrow.png) showed the context meter cut by the engine. The repo's icon, the
// branch at eight cells with its icon and the 18-cell context take 35 cells, and the session time and its gap 9. Each step
// after the model's move is the owner's branch kept on the top row (2026-12-28, Doofess/better-tui#81): the width before it
// and its own.
test('narrower than the model has room for, the branch stays on the bar, and the context meter\'s limit, its tokens, the session time, the branch and the repo go, one after the other', async ($, on) => {
  const time = narrow(on, 'worktree-agent-ae6698831d44487a6')
  await opened($, time)

  for (const [columns, line] of [
    [55, '  │   w… │   Opus 5.5 │   █████ → 37k/367k    1h33m'],
    [54, '  │   worktree-agen… │   █████ → 37k/367k    1h33m'],
    // The branch at eight cells, then the limit gone and the branch in its room, down to a letter.
    [48, '  │   worktre… │   █████ → 37k/367k    1h33m'],
    [47, '  │   worktree-ag… │   █████ → 37k    1h33m'],
    [37, '  │   w… │   █████ → 37k    1h33m'],
    // The tokens gone.
    [36, '  │   worktr… │   █████    1h33m'],
    [31, '  │   w… │   █████    1h33m'],
    // The session time gone, and the tokens back in its room until the branch needs it.
    [30, '  │   wor… │   █████ → 37k'],
    [28, '  │   w… │   █████ → 37k'],
    [27, '  │   worktr… │   █████'],
    [22, '  │   w… │   █████'],
    // The branch gone, then the repo.
    [21, '  │   █████ → 37k'],
    [20, '  │   █████'],
    [15, '  │   █████'],
    [14, '  █████'],
  ] as const) {
    expect([columns, plain((await drawn($, columns - 4)).line)]).toEqual([columns, line])
  }
})

const FIVE = (percentUsed: number, inMs?: number) => ({
  kind: 'five_hour',
  percentUsed,
  ...(inMs === undefined ? {} : { resetsAt: new Date(NOW + inMs).toISOString() }),
})
const SEVEN = (percentUsed: number) => ({ kind: 'seven_day', percentUsed, resetsAt: new Date(NOW + (3 * 86400 + 4 * 3600) * 1000).toISOString() })

test('a plan meter keeps its last value until its window resets, then shows 0% with no reset time', async ($, on) => {
  // A response reports only the windows it has a reading for (observed: only seven_day came, 2026-12-13 note). With no
  // colour, so that each meter's percentage is on the line.
  let limits: object[] = [FIVE(23, (2 * 3600 + 10 * 60) * 1000), SEVEN(41)]
  const time = engine(on, { usage: () => usage({ rateLimits: limits }), env: { NO_COLOR: '1' } })
  await start($)

  limits = [SEVEN(42)]
  await measure($, usage({ rateLimits: limits }))
  expect(plain((await drawn($, 200)).line)).toContain('5H █████ 23%  → 2h10m │   7D █████ 42%')

  // Past the 5-hour reset with no new report: empty again, its reset time unknown.
  await time.advance((2 * 3600 + 11 * 60) * 1000)
  const line = plain((await drawn($, 200)).line)
  expect(line).toContain('5H █████ 0% │')
  expect(line).not.toContain('→ 0m')

  // A new report sets it again.
  limits = [FIVE(5, 5 * 3600 * 1000), SEVEN(42)]
  await measure($, usage({ rateLimits: limits }))
  expect(plain((await drawn($, 200)).line)).toContain('5H █████ 5%  → 2h49m')
})

test('a plan meter whose reset time is not reported, or is past, ends at its blocks', async ($, on) => {
  let limits: object[] = [FIVE(23), SEVEN(41)]
  const time = engine(on, { usage: () => usage({ rateLimits: limits }) })
  await start($)
  expect(plain((await drawn($, 200)).line)).toContain('  5H █████ │   7D █████ → 3d4h  ')

  limits = [FIVE(100, 60 * 60_000), SEVEN(41)]
  await measure($, usage({ rateLimits: limits }))
  expect(plain((await drawn($, 200)).line)).toContain('  5H █████ → 1h0m │   7D █████ → 3d4h  ')

  limits = [SEVEN(41)]
  await measure($, usage({ rateLimits: limits }))
  await time.advance(61 * 60_000)
  expect(plain((await drawn($, 200)).line)).toContain('  5H █████ │   7D █████ → 3d2h  ')
})

test('the plan meters are blank in a new session until a response reports them', async ($, on) => {
  let limits: object[] = []
  engine(on, { usage: () => usage({ rateLimits: limits }) })
  await start($)

  expect(plain((await drawn($, 200)).line)).not.toContain('5H')
  expect(plain((await drawn($, 200)).line)).not.toContain('7D')

  limits = [SEVEN(41)]
  await measure($, usage({ rateLimits: limits }))
  const line = plain((await drawn($, 200)).line)
  expect(line).toContain('7D █████ → 3d4h')
  expect(line).not.toContain('5H')
})

// #472: the user file's top-level effortLevel does not reach Fable, which runs at medium as its logo says (observed on
// 2.1.353: agent-wiki shared/notes/claude-code/2026-12-20-fable-effort-welcome-vs-bar-2.1.353.md, section 1).
const FABLE = (on: Parameters<typeof engine>[0]) =>
  engine(on, { model: () => 'claude-fable-5-2', label: () => 'Fable 5.2', files: { [USER_SETTINGS]: { effortLevel: 'high' } } })

test('before any request the effort is the one the welcome logo names, not the settings\'', async ($, on) => {
  const time = FABLE(on)
  await start($)
  await welcome($, time, 'Fable 5.2 with medium effort')

  expect(plain((await drawn($, 200)).line)).toContain('Fable 5.2   medium │')
})

test('an Opus session whose own modelSettings entry sets its level shows the level its logo names', async ($, on) => {
  // The PC's settings as the note above found them: Opus gets its level from its own entry (section 1).
  const time = engine(on, {
    label: () => 'Opus 5.5',
    files: { [USER_SETTINGS]: { model: 'opus', effortLevel: 'high', modelSettings: { 'claude-opus-5-5': { effortLevel: 'xhigh' } } } },
  })
  await opened($, time, 'Opus 5.5 with xhigh effort')

  expect(plain((await drawn($, 200)).line)).toContain('Opus 5.5   xhigh │')
})

test('until the logo names an effort the bar shows none, whatever CLAUDE_CODE_EFFORT_LEVEL or the settings say', async ($, on) => {
  const time = engine(on, {
    env: { CLAUDE_CODE_EFFORT_LEVEL: 'low' },
    files: { [USER_SETTINGS]: { effortLevel: 'high', modelSettings: { 'claude-opus-5-5': { effortLevel: 'medium' } } } },
  })
  await start($)
  expect(plain((await drawn($, 200)).line)).toContain('  Opus │')

  // At start-up the logo's model line is empty until the model is known (d.ts `Welcome.model`): it says nothing.
  await welcome($, time, '')
  expect(plain((await drawn($, 200)).line)).toContain('  Opus │')

  await welcome($, time, 'Opus 5.5 with high effort')
  expect(plain((await drawn($, 200)).line)).toContain('Opus   high │')
})

test('a logo that names no effort leaves the bar with none', async ($, on) => {
  // "with its effort where the logo names one" (d.ts `Welcome.model`): a model the engine runs at no level.
  const time = engine(on, { model: () => 'claude-haiku-4-5', label: () => 'Haiku 4.5' })
  await opened($, time, 'Haiku 4.5 with high effort')
  expect(plain((await drawn($, 200)).line)).toContain('Haiku 4.5   high │')

  await welcome($, time, 'Haiku 4.5')
  expect(plain((await drawn($, 200)).line)).toContain('  Haiku 4.5 │')
})

test('a copy of the header, the /resume preview or an export, says nothing of this session\'s effort', async ($, on) => {
  // d.ts `Welcome.isLive` (15794): "False in a copy of the header"; its requestId is "site:welcome:copy" (15752).
  const time = FABLE(on)
  await opened($, time, 'Fable 5.2 with medium effort')

  await welcome($, time, 'Opus 5.5 with max effort', { isLive: false })
  expect(plain((await drawn($, 200)).line)).toContain('Fable 5.2   medium │')
})

test('the logo\'s level stays through later gathers, and goes with a model switch until the logo names the new one\'s', async ($, on) => {
  let model = 'claude-fable-5-2'
  const time = engine(on, { model: () => model, label: () => (model === 'claude-fable-5-2' ? 'Fable 5.2' : 'Opus 5.5') })
  on('classic.PostModelSwitch', () => ({}))
  await opened($, time, 'Fable 5.2 with medium effort')

  await measure($)
  await time.advance(60_000)
  expect(plain((await drawn($, 200)).line)).toContain('Fable 5.2   medium │')

  // The model switch as the engine raises it (d.ts 2.1.353 PostModelSwitchHookInput at 12590: the resolved ids before
  // and after, what was asked for and its source; observed for `/model` on 2.1.346, A3 of agent-wiki
  // shared/notes/claude-code/2026-12-14-mod-effort-model-live-signals-2.1.346.md).
  model = 'claude-opus-5-5'
  await $.classic.PostModelSwitch({ hook_event_name: 'PostModelSwitch', from_model: 'claude-fable-5-2', to_model: model, requested_model: 'opus', source: 'command' } as never)
  expect(plain((await drawn($, 200)).line)).toContain('  Opus 5.5 │')

  await welcome($, time, 'Opus 5.5 with high effort')
  expect(plain((await drawn($, 200)).line)).toContain('Opus 5.5   high │')
})

test('a switch away and back before any request, the logo\'s line unchanged meanwhile, shows the level it named again', async ($, on) => {
  let model = 'claude-fable-5-2'
  const time = engine(on, { model: () => model, label: () => (model === 'claude-fable-5-2' ? 'Fable 5.2' : 'Opus 5.5') })
  on('classic.PostModelSwitch', () => ({}))
  await opened($, time, 'Fable 5.2 with medium effort')

  // The switches as the engine raises them (d.ts 2.1.353 PostModelSwitchHookInput at 12590); no logo line between.
  const to = async (next: string) => {
    const from = model
    model = next
    await $.classic.PostModelSwitch({ hook_event_name: 'PostModelSwitch', from_model: from, to_model: next, requested_model: null, source: 'picker' } as never)
  }
  await to('claude-opus-5-5')
  expect(plain((await drawn($, 200)).line)).toContain('  Opus 5.5 │')
  await to('claude-fable-5-2')
  await welcome($, time, 'Fable 5.2 with medium effort')
  expect(plain((await drawn($, 200)).line)).toContain('Fable 5.2   medium │')
})

test('a logo\'s level whose write is refused while a draw still runs is written a moment later', async ($, on) => {
  const time = FABLE(on)
  // The engine refuses a state write made while a draw is being dispatched (2.1.346 observed: agent-wiki
  // shared/notes/claude-code/2026-12-14-mod-statusline-redraw-text-chain-2.1.346.md, section 2); the next two are.
  let refuse = 0
  on('state.set', (_, e, next) => {
    if ((e as { key: string }).key === 'bar' && refuse > 0) {
      refuse--
      return { deny: 'it was made while ui.render is being dispatched, and drawing is pure' } as never
    }

    return next(e)
  })
  await start($)

  refuse = 2
  await welcome($, time, 'Fable 5.2 with medium effort')
  expect(plain((await drawn($, 200)).line)).toContain('  Fable 5.2 │')
  await time.advance(200)
  expect(plain((await drawn($, 200)).line)).toContain('Fable 5.2   medium │')
})

test('once a request or /effort said the effort, a later logo does not change it', async ($, on) => {
  const time = FABLE(on)
  on('turn.step', async function* () {
    return { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  await opened($, time, 'Fable 5.2 with medium effort')

  await commandRow($, 'Set effort level to low (this session only): Quick')
  // d.ts `Welcome.model`: also the model "of the agent whose transcript is on screen".
  await welcome($, time, 'Fable 5.2 with xhigh effort')
  expect(plain((await drawn($, 200)).line)).toContain('Fable 5.2   low │')

  await steps($, 'high')
  await welcome($, time, 'Fable 5.2 with medium effort')
  expect(plain((await drawn($, 200)).line)).toContain('Fable 5.2   high │')
})

test('the main loop\'s request sets the effort, a subagent\'s does not, and a request with none clears it', async ($, on) => {
  const time = engine(on)
  on('turn.step', async function* () {
    return { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  await opened($, time)
  expect(plain((await drawn($, 200)).line)).toContain('Opus   high │')

  await steps($, 'medium')
  expect(plain((await drawn($, 200)).line)).toContain('Opus   medium │')

  // A subagent's step (d.ts TurnStepInput.agentId: its id; absent on main) is the agent row's, not the bar's.
  for await (const _ of $.turn.step({ turnId: 't', index: 0, model: 'claude-opus-5-5', messageCount: 1, effort: 'max', agentId: 'a1' } as never)) {
    // the chunks are the engine's
  }
  expect(plain((await drawn($, 200)).line)).toContain('Opus   medium │')

  // No effort on the request (`unset` or `auto`, or a model without effort): none shown, and the logo's not taken again.
  await steps($)
  expect(plain((await drawn($, 200)).line)).toContain('  Opus │')
  await measure($)
  expect(plain((await drawn($, 200)).line)).toContain('  Opus │')
})

/**
 * A slash command's result row as session.append raises it: a user row of the main conversation (no `agentId`), at
 * the door `command`, whose text is `<local-command-stdout>` around the command's output (d.ts 2.1.346
 * SessionAppendInput, SessionAppendDoor; the texts observed on 2.1.346, agent-wiki shared/notes/claude-code/
 * 2026-12-14-mod-effort-model-live-signals-2.1.346.md, A2, and the probe's logged rows there, run e2 for
 * `/effort medium` and `/model sonnet`: `"door":"command","origin":{"kind":"unclassified"}`, no agentId).
 */
const commandRow = ($: Raise, text: string, over: object = {}) =>
  $.session.append({
    message: { type: 'user', role: 'user', content: [{ type: 'text', text: `<local-command-stdout>${text}</local-command-stdout>` }] },
    door: 'command',
    origin: { kind: 'unclassified' },
    uuid: 'row-1',
    ...over,
  } as never)

test('/effort and /model show at once, with no turn', async ($, on) => {
  let model = 'claude-opus-5-5'
  engine(on, { model: () => model, label: () => (model === 'claude-opus-5-5' ? 'Opus' : 'Sonnet 5.5') })
  await start($)
  const ui = await $.ui.mount(STATUS(200))

  await commandRow($, 'Set effort level to medium (this session only): Balanced')
  expect(plain(await bar(ui))).toContain('Opus   medium │')

  model = 'claude-sonnet-5-5'
  await commandRow($, 'Set model to `Sonnet 5.5` and saved as your default for new sessions')
  expect(plain(await bar(ui))).toContain('Sonnet 5.5   medium │')

  // Another command's output changes nothing.
  await commandRow($, 'Set effort level to')
  expect(plain(await bar(ui))).toContain('Sonnet 5.5   medium │')
  await ui.unmount()
})

test('only a command\'s own output row sets the effort: a quote of one in a response, a tool result or a subagent\'s row does not', async ($, on) => {
  const time = engine(on)
  await opened($, time)
  const ui = await $.ui.mount(STATUS(200))
  const said = '<local-command-stdout>Set effort level to low (this session only): Quick</local-command-stdout>'

  // The model quoting a command's output (d.ts SessionAppendOrigin `model`, door `response`).
  await $.session.append({
    message: { type: 'assistant', role: 'assistant', content: [{ type: 'text', text: `It printed ${said}` }] },
    door: 'response',
    origin: { kind: 'model', model: 'claude-opus-5-5' },
    uuid: 'row-2',
  } as never)
  // A tool's result holding that text (door `tool-result`, origin `tool`).
  await $.session.append({
    message: { type: 'user', role: 'user', content: [{ type: 'text', text: said }] },
    door: 'tool-result',
    origin: { kind: 'tool', tool: 'Read' },
    uuid: 'row-3',
  } as never)
  // A row of a subagent's conversation (d.ts SessionAppendInput.agentId: its id; absent on main).
  await commandRow($, 'Set effort level to low (this session only): Quick', { agentId: 'a1', uuid: 'row-4' })
  // The command's text quoted inside a prompt row at the command door is not its output.
  await $.session.append({
    message: { type: 'user', role: 'user', content: [{ type: 'text', text: `<command-args>${said}</command-args>` }] },
    door: 'command',
    origin: { kind: 'unclassified' },
    uuid: 'row-5',
  } as never)
  expect(plain(await bar(ui))).toContain('Opus   high │')

  await commandRow($, 'Set effort level to low (this session only): Quick', { uuid: 'row-6' })
  expect(plain(await bar(ui))).toContain('Opus   low │')
  await ui.unmount()
})

test('an effort said while the bar\'s figures are being gathered is not undone when that gather ends', async ($, on) => {
  let wrote = () => {}
  const lowWritten = new Promise<void>(resolve => {
    wrote = resolve
  })
  on('*', (_, e, next) => {
    if (next.is('state.set', e) && e.key === 'bar' && (e.value as { effort?: string } | null)?.effort === 'low') {
      wrote()
    }

    return next(e as never)
  })
  // The working copy's answer for one gather is held back until the test lets it go.
  let hold: Promise<object> | undefined
  let reached = () => {}
  const atHold = new Promise<void>(resolve => {
    reached = resolve
  })
  let tokens = 112_000
  const time = engine(on, {
    usage: () => usage({ context: { tokens, window: 1_000_000 } }),
    vcs: () => {
      const held = hold
      hold = undefined

      if (held === undefined) {
        return copy()
      }

      reached()
      return held
    },
  })
  await opened($, time)
  const ui = await $.ui.mount(STATUS(200))
  expect(plain(await bar(ui))).toContain('Opus   high │')

  let release = () => {}
  hold = new Promise(resolve => {
    release = () => resolve(copy())
  })
  // Usage moved: its gather reads the bar, then waits on the working copy.
  tokens = 200_000
  const measured = measure($, usage({ context: { tokens, window: 1_000_000 } }))
  await atHold
  // `/effort low` meanwhile: its own gather runs, unless it waits its turn behind the first (then 200 real ms pass;
  // the test runner has setTimeout, which the mod's types do not declare).
  const said = commandRow($, 'Set effort level to low (this session only): Quick')
  const { setTimeout: later } = globalThis as unknown as { setTimeout: (run: () => void, ms: number) => unknown }
  await Promise.race([lowWritten, new Promise<void>(resolve => later(resolve, 200))])
  release()
  await measured
  await said

  // Both stand: the usage that moved, and the effort said.
  expect(plain(await bar(ui))).toContain('Opus   low │')
  expect(plain(await bar(ui))).toContain('200k/267k')
  await ui.unmount()
})

test('a model switch shows the new model\'s name', async ($, on) => {
  let model = 'claude-opus-5-5'
  engine(on, { model: () => model, label: () => (model === 'claude-opus-5-5' ? 'Opus' : 'Haiku 5.5') })
  on('classic.PostModelSwitch', () => ({}))
  await start($)

  model = 'claude-haiku-5-5'
  // d.ts / 2.1.346 observed (A3): `from_model`, `to_model`, `requested_model`, `source`.
  await $.classic.PostModelSwitch({ from_model: 'claude-opus-5-5', to_model: model, requested_model: 'haiku', source: 'command' } as never)
  const { spans } = await drawn($, 200)
  expect(spanOf(spans, 'Haiku 5.5')?.color).toBe(INK.planMode)
})

test('the bar redraws when usage moves, and each minute for the clock', async ($, on) => {
  let tokens = 112_000
  const time = engine(on, { usage: () => usage({ context: { tokens, window: 1_000_000 } }) })
  await start($)
  const ui = await $.ui.mount(STATUS(200))

  tokens = 200_000
  await measure($, usage({ context: { tokens, window: 1_000_000 } }))
  expect(plain(await bar(ui))).toContain('█████ → 200k/267k')

  await time.advance(60_000)
  expect(plain(await bar(ui))).toContain('1h34m')
  await ui.unmount()
})

// Doofess/better-tui#51: the context meter is full where Claude Code itself says it compacts (its usage's summary
// breakdown), whatever the settings files hold.
test('the context meter runs to the point where Claude Code says it compacts, not to one worked out from the settings', async ($, on) => {
  // The owner's case of 2026-12-25: an `opus` entry sets 400k, the top level 300k, and Claude Code compacts at 367,000.
  engine(on, {
    model: () => 'claude-opus-5-6',
    usage: () => usage({ context: { tokens: 125_000, window: 1_000_000, percent: 13 } }),
    breakdown: () => breakdown(400_000, 367_000),
    files: {
      [USER_SETTINGS]: {
        autoCompactWindow: 300_000,
        modelSettings: { 'claude-opus-5-6': { effortLevel: 'high' }, opus: { effortLevel: 'high', autoCompactWindow: 400_000 } },
      },
    },
  })
  await start($)

  expect(plain((await drawn($, 200)).line)).toContain('█████ → 125k/367k │')
})

test("with auto-compact off the context meter runs to the model's whole window", async ($, on) => {
  // The owner's Q123 (2026-12-25): the total `/context` prints, nothing taken off it.
  engine(on, { breakdown: () => breakdown(1_000_000) })
  await start($)

  expect(plain((await drawn($, 200)).line)).toContain('█████ → 112k/1M │')
})

/**
 * Refuses the usage's calls while `refused` says so, by whether each asks for a breakdown; every other call goes on to
 * the engine beneath (d.ts 2.1.358 OpEventResult at 10850, its `{ deny }` at 10855: the call rejects).
 */
const refusing = (on: On, refused: (summary: boolean) => boolean) =>
  on('*', (_, e, next) => (next.is('session.usage', e) && refused(e.breakdown !== undefined) ? ({ deny: 'refused by the test' } as never) : next(e as never)))

test('where the breakdown is refused the bare usage gives the figures, and the limit is the model\'s window less 33,000', async ($, on) => {
  refusing(on, summary => summary)
  engine(on, { breakdown: () => breakdown(400_000, 367_000) })
  await start($)

  expect(plain((await drawn($, 200)).line)).toContain('█████ → 112k/967k │   5H █████ → 2h10m │   7D █████ → 3d4h  ')
})

for (const [name, summaryOnly, holds] of [
  ['the breakdown is refused', true, true],
  ['every usage call is refused', false, true],
  ['the usage comes with no breakdown', true, false],
] as const) {
  test(`where ${name}, the model keeps the limit and the name last known for it`, async ($, on) => {
    let failing = false
    refusing(on, summary => failing && holds && (summary || !summaryOnly))
    engine(on, { breakdown: () => (failing ? undefined : breakdown(400_000, 367_000)) })
    await start($)

    failing = true
    await measure($)
    expect(plain((await drawn($, 200)).line)).toContain(`  Opus │   █████ → ${summaryOnly ? '112k' : '0'}/367k`)
  })
}

test('with no breakdown another model does not take the limit known for the last, which has it again once it is back', async ($, on) => {
  let model = 'claude-opus-5-5'
  let failing = false
  refusing(on, summary => failing && summary)
  engine(on, { model: () => model, breakdown: () => breakdown(400_000, 367_000) })
  await start($)

  failing = true
  model = 'claude-haiku-5-5'
  await measure($)
  expect(plain((await drawn($, 200)).line)).toContain('  claude-haiku-5-5 │   █████ → 112k/967k │')

  model = 'claude-opus-5-5'
  await measure($)
  expect(plain((await drawn($, 200)).line)).toContain('█████ → 112k/367k │')
})

for (const [name, to] of [
  ['a `/model` there and back', ($: Raise) => measure($)],
  ['a resume there and back', ($: Raise, talk: ReturnType<typeof conversations>) => talk.next($, 'resume')],
] as const) {
  test(`with no breakdown a model has its own last known limit after ${name}, the other model's said in between`, async ($, on) => {
    const talk = conversations(on)
    let model = 'claude-opus-5-5'
    let failing = false
    refusing(on, summary => failing && summary)
    const time = engine(on, { model: () => model, breakdown: () => (model === 'claude-opus-5-5' ? breakdown(400_000, 367_000) : breakdown(200_000, 167_000)) })
    await start($)

    model = 'claude-haiku-5-5'
    await to($, talk)
    // The bar is written and drawn again before the next swap: an emptied value's versions start over, and `derive`
    // caches by them (d.ts 2.1.358 DeriveFunction at 5627), so the same version would draw the last layout.
    await time.advance(60_000)
    expect(plain((await drawn($, 200)).line)).toContain('█████ → 112k/167k │')

    failing = true
    model = 'claude-opus-5-5'
    await to($, talk)
    expect(plain((await drawn($, 200)).line)).toContain('█████ → 112k/367k │')
  })
}

test('a limit worked out while every usage call was refused does not stand as a known one', async ($, on) => {
  let bareToo = true
  refusing(on, summary => summary || bareToo)
  engine(on)
  await start($)
  // No call says the model's window: 200,000, less 33,000.
  expect(plain((await drawn($, 200)).line)).toContain('█████ → 0/167k')

  bareToo = false
  await measure($)
  expect(plain((await drawn($, 200)).line)).toContain('█████ → 112k/967k │')
})

test('after a hot reload over the state of better-tui 1.2.6, whose `compact` is a window and no limit, the bar draws no limit until a gather asks for it, at once and with no event', async ($, on) => {
  // A hot reload keeps `$.state` and raises no session.start (the plugin-authoring skill, 2.1.358), so the bar's state
  // is what 1.2.6 wrote: these figures, the fields its `BarData` had.
  let held: { value: unknown; version: number } = {
    value: {
      model: { id: 'claude-opus-5-5', label: 'Opus 5.5' },
      effort: 'high',
      stepped: true,
      tokens: 112_000,
      window: 1_000_000,
      compact: 300_000,
      plans: { five_hour: { percent: 23 } },
      now: NOW,
    },
    version: 1,
  }
  // Held here, as a test cannot write the session state (d.ts 2.1.358 StateRead at 19220 and StateSetResult at 19288).
  on('*', (_, e, next) => {
    if (next.is('state.get', e) && e.plugin === 'better-tui' && e.key === 'bar') {
      return { value: held } as never
    }

    if (next.is('state.set', e) && e.plugin === 'better-tui' && e.key === 'bar') {
      held = { value: e.value, version: held.version + 1 }
      return { value: { isSet: true, version: held.version } } as never
    }

    return next(e as never)
  })
  const time = engine(on, { label: () => 'Opus 5.5', breakdown: () => breakdown(400_000, 367_000) })

  expect((await drawn($, 200)).line).toBe('engine ')
  await time.advance(1)
  // The effort a request said, which no engine call answers, stays.
  expect(plain((await drawn($, 200)).line)).toContain('  Opus 5.5   high │   █████ → 112k/367k │')
})

test('the limit is asked for again at every gather, each with one usage call', async ($, on) => {
  const calls: unknown[] = []
  on('*', (_, e, next) => {
    if (next.is('session.usage', e)) {
      calls.push(e.breakdown)
    }

    return next(e as never)
  })
  // With no window set Claude Code says the model's own until the first turn, then the one it uses (2.1.358, observed:
  // the 2026-12-25 note's "none" case).
  let parts = breakdown(1_000_000, 967_000)
  const time = engine(on, { breakdown: () => parts })
  // A step's result (d.ts 2.1.358 TurnStepResult at 22229), a response with no tool call and no usage reported.
  on('turn.step', async function* () {
    return { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  await start($)
  expect(plain((await drawn($, 200)).line)).toContain('112k/967k │')

  parts = breakdown(400_000, 367_000)
  await steps($, 'high')
  expect(plain((await drawn($, 200)).line)).toContain('█████ → 112k/367k │')

  // `/autocompact 200k`, which the next call shows (the same note, "Changes mid-session"): here the minute's.
  parts = breakdown(200_000, 167_000)
  await time.advance(60_000)
  expect(plain((await drawn($, 200)).line)).toContain('█████ → 112k/167k │')
  expect(calls).toEqual(['summary', 'summary', 'summary'])
})

// A hot reload runs `register` again with no session.start, so the bar asks the session where it draws: "Empty in a
// plain -p run" (d.ts 2.1.346, `$.session.surfaces`), `terminal` under the REPL.
for (const [where, surfaces, ticks] of [
  ['under the REPL', ['terminal'], true],
  ['in a -p run', [], false],
] as const) {
  test(`after a hot reload (no session.start), an idle session's bar ${ticks ? 'moves' : 'runs no timer'} with the clock ${where}`, async ($, on) => {
    const periods: number[] = []
    on('*', (_, e, next) => {
      if (next.is('clock.every', e)) {
        periods.push(e.ms)
      }

      return next(e as never)
    })
    const time = engine(on)
    on('session.surfaces', () => ({ value: surfaces }) as never)

    // The first gather after the reload: usage moved.
    await measure($)
    const ui = await $.ui.mount(STATUS(200))
    expect(plain(await bar(ui))).toContain('1h33m')
    periods.length = 0

    await time.advance(60_000)
    expect(plain(await bar(ui))).toContain(ticks ? '1h34m' : '1h33m')
    expect(periods).toEqual(ticks ? [60_000] : [])
    await ui.unmount()
  })
}

test('idle, the bar runs one timer period a minute', async ($, on) => {
  const periods: number[] = []
  on('*', (_, e, next) => {
    if (next.is('clock.every', e)) {
      periods.push(e.ms)
    }

    return next(e as never)
  })
  const time = engine(on)
  await start($)
  periods.length = 0

  await time.advance(10 * 60_000)
  expect(periods).toEqual(Array(10).fill(60_000))
})

// A new conversation in the same process empties what the bar is drawn from, and no session.start comes to fill it
// again (Doofess/better-tui#45; `conversations` holds the engine's order and its source).
for (const source of ['clear', 'resume', 'fork'] as const) {
  test(`after the session state is emptied, a SessionStart of source ${source} brings the whole bar back at once`, async ($, on) => {
    const talk = conversations(on)
    const time = engine(on)
    await opened($, time)
    expect(plain((await drawn($, 200)).line)).toBe(DEMO_ROW)

    talk.wipe()
    expect((await drawn($, 200)).line).toBe('engine ')
    await talk.begun($, source)
    // A moment has passed since the start, so each reset is under the hour it began at, the first a cell shorter.
    expect(plain((await drawn($, 200)).line)).toBe(DEMO_ROW.replace('2h10m', '2h9m').replace('3d4h', '3d3h '))
  })
}

test('a new conversation\'s bar whose writes are refused, as the screen is drawn again just then, comes a moment later in full', async ($, on) => {
  // The engine refuses a state write made while a draw is being dispatched (2.1.346 observed: agent-wiki
  // shared/notes/claude-code/2026-12-14-mod-statusline-redraw-text-chain-2.1.346.md, section 2): here the first of
  // each value's is, so the background lands before the bar does.
  let refused: Set<string> | undefined
  on('state.set', (_, e, next) => {
    const { key } = e as { key: string }

    if (refused !== undefined && !refused.has(key)) {
      refused.add(key)
      return { deny: 'it was made while ui.render is being dispatched, and drawing is pure' } as never
    }

    return next(e)
  })
  const talk = conversations(on)
  const time = engine(on)
  await opened($, time)

  refused = new Set()
  await talk.next($, 'clear')
  await time.advance(500)
  expect(plain((await drawn($, 200)).line)).toContain('Doofess/claude-setup │   main │   Opus   high │')
})

test("a SessionStart fills nothing where the session's start has yet to, or where the state still stands (a /compact)", async ($, on) => {
  conversations(on)
  let asked = 0
  engine(on, {
    usage: () => {
      asked++
      return usage()
    },
  })

  // A process's own first SessionStart, `resume` from `claude --resume`: session.start does the filling.
  await $.classic.SessionStart({ source: 'startup' })
  await $.classic.SessionStart({ source: 'resume' })
  expect(asked).toBe(0)
  await start($)
  const once = asked
  expect(once).toBeGreaterThan(0)

  // It may come after the session's start too; and `/compact` raises one, the state standing (observed: agent-wiki
  // shared/notes/claude-code/2026-12-24-prompt-cache-lifetime-for-a-mod.md).
  await $.classic.SessionStart({ source: 'startup' })
  await $.classic.SessionStart({ source: 'compact' })
  expect(asked).toBe(once)
})

for (const source of ['clear', 'resume', 'fork'] as const) {
  test(`after a swap of source ${source} the bar never shows the context, cost or time of the session left, and keeps the plan windows and the effort a request said`, async ($, on) => {
    // Every start time the bar is written with.
    const began: unknown[] = []
    on('*', (_, e, next) => {
      if (next.is('state.set', e) && e.key === 'bar') {
        began.push((e.value as { startedAt?: number }).startedAt)
      }

      return next(e as never)
    })
    const talk = conversations(on)
    let figures = usage()
    const time = engine(on, { usage: () => figures })
    on('turn.step', async function* () {
      return { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
    })
    await opened($, time)
    await steps($, 'medium')
    began.length = 0

    // The new conversation's usage: nothing in its context, no plan window or cost reported yet, begun now.
    await talk.next($, source, () => {
      figures = usage({ startedAt: NOW, context: { tokens: 0, window: 1_000_000, percent: 0 }, rateLimits: [], cost: undefined })
    })
    expect(began).toEqual([NOW])
    const line = plain((await drawn($, 200)).line)
    expect(line).toContain('Opus   medium │')
    expect(line).toContain('█████ → 0/267k │   5H █████ → 2h9m │   7D █████ → 3d3h')
    expect(line).toEndWith('  0m')
    expect((await below($)).line).not.toContain('$')
  })
}

// Nothing announces the expiry (2.1.357, observed: the note `promptCache` in engine.tsx names), so the mod waits for it
// itself. The minute's ticks fall 30 seconds before and after it here.
test('the cache meter empties at the moment the cache expires, not at the next minute', async ($, on) => {
  let now = 0
  const time = engine(on, { usage: () => usage({ promptCache: { ...promptCache(4.5 * MINUTE, '5m'), isWarm: now < 4.5 * MINUTE } }) })
  await start($)
  await drawn($, 200)
  const ui = await $.ui.mount(BELOW)
  const pass = async (ms: number) => {
    now += ms
    await time.advance(ms)
    return plain(await bar(ui))
  }

  expect(await pass(4 * MINUTE + 29_000)).toContain('█████   10% →now  ')
  expect(await pass(1000)).toContain('█████   0%  ')
  await ui.unmount()
})

test('each response moves the expiry, and the meter empties at the last one said, waiting for one at a time', async ($, on) => {
  const waits: number[] = []
  on('*', (_, e, next) => {
    if (next.is('clock.after', e) && e.ms > MINUTE) {
      waits.push(e.ms)
    }

    return next(e as never)
  })
  let expiresAt = NOW + 4.5 * MINUTE
  let asked = 0
  const time = engine(on, {
    usage: () => {
      asked++
      return usage({ promptCache: { isWarm: true, expiresAt, ttl: '5m' } })
    },
  })
  await start($)
  await drawn($, 200)
  const ui = await $.ui.mount(BELOW)
  await time.advance(2 * MINUTE)
  // The same expiry read again at each minute sets no second wait.
  expect(waits).toEqual([4.5 * MINUTE])

  expiresAt = NOW + 6.5 * MINUTE
  await measure($)
  expect(waits).toEqual([4.5 * MINUTE, 4.5 * MINUTE])

  // At the first expiry nothing is asked for: that wait was taken back.
  await time.advance(2 * MINUTE + 1000)
  asked = 0
  await time.advance(MINUTE - 2000)
  expect(asked).toBe(0)
  expect(plain(await bar(ui))).toContain('█████   50% → 2m  ')

  await time.advance(MINUTE + 31_000)
  expect(plain(await bar(ui))).toContain('█████   0%  ')
  await ui.unmount()
})

for (const source of ['clear', 'resume', 'fork'] as const) {
  test(`after a swap of source ${source} the cache of the conversation left does not come back, nor is its expiry waited for`, async ($, on) => {
    const talk = conversations(on)
    let figures = usage({ promptCache: promptCache(4.5 * MINUTE, '5m') })
    let asked = 0
    const time = engine(on, {
      usage: () => {
        asked++
        return figures
      },
    })
    await opened($, time)
    await drawn($, 200)
    expect(plain((await below($)).line)).toContain('█████   90% → 4m  ')

    // Until its first response the new conversation's usage has no cache.
    await talk.next($, source, () => {
      figures = usage({ startedAt: NOW, context: { tokens: 0, window: 1_000_000, percent: 0 }, rateLimits: [], cost: undefined })
    })
    expect((await below($)).line).not.toContain('\u{F01E}')

    await time.advance(4 * MINUTE + 10_000)
    asked = 0
    await time.advance(40_000)
    expect(asked).toBe(0)
    expect((await below($)).line).not.toContain('\u{F01E}')
  })
}

test('in a session nothing draws, no expiry is waited for', async ($, on) => {
  const waits: number[] = []
  on('*', (_, e, next) => {
    if (next.is('clock.after', e)) {
      waits.push(e.ms)
    }

    return next(e as never)
  })
  engine(on, { usage: () => usage({ promptCache: promptCache(4.5 * MINUTE, '5m') }) })
  on('session.surfaces', () => ({ value: [] }) as never)

  // A plain -p run (d.ts `$.session.surfaces`: "Empty in a plain -p run").
  await measure($)
  expect(waits).toEqual([])
})

test("a conversation resumed on another model does not take the last one's effort: it shows the one its logo names", async ($, on) => {
  const talk = conversations(on)
  let model = 'claude-opus-5-5'
  const time = engine(on, { model: () => model, label: () => (model === 'claude-opus-5-5' ? 'Opus 5.5' : 'Fable 5.2') })
  on('turn.step', async function* () {
    return { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  await opened($, time)
  await steps($, 'high')

  model = 'claude-fable-5-2'
  await talk.next($, 'resume')
  expect(plain((await drawn($, 200)).line)).toContain('  Fable 5.2 │')
  await welcome($, time, 'Fable 5.2 with medium effort')
  expect(plain((await drawn($, 200)).line)).toContain('Fable 5.2   medium │')
})

test('an emptied state with no SessionStart to say so is filled again at the next minute, effort and all', async ($, on) => {
  const talk = conversations(on)
  const time = engine(on)
  await opened($, time)

  talk.wipe()
  await time.advance(60_000)
  expect(plain((await drawn($, 200)).line)).toContain('Doofess/claude-setup │   main │   Opus   high │')
})

test('a long session keeps the bar\'s state one bounded value', { timeoutMs: 60_000 }, async ($, on) => {
  const sizes: number[] = []
  on('*', (_, e, next) => {
    if (next.is('state.set', e) && e.key === 'bar') {
      sizes.push(JSON.stringify(e.value).length)
    }

    return next(e as never)
  })
  let i = 0
  const time = engine(on, { usage: () => usage({ cost: { usd: i }, context: { tokens: 1000 * i, window: 1_000_000 } }) })
  on('turn.step', async function* () {
    return { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  await start($)

  for (i = 0; i < 2000; i++) {
    await steps($, i % 2 === 0 ? 'high' : 'low')
    await measure($)
    await commandRow($, 'Set effort level to max (this session only)')
    await time.advance(1000)
  }

  expect(Math.max(...sizes)).toBeLessThan(800)
})

// statusbar.py's FormatTest and its short_repo, fmt_elapsed and origin_remote tests, at the helpers register.tsx exports.
test('tokens: 950, 12k, 1.2M', () => {
  for (const [n, text] of [[950, '950'], [12_345, '12k'], [135_000, '135k'], [267_000, '267k'], [1_000_000, '1M'], [1_234_567, '1.2M']] as const) {
    expect(fmtTokens(n)).toBe(text)
  }
})

test('reset times: minutes, hours and minutes, days and hours, and no 0h; under a minute or past is now', () => {
  const now = NOW
  expect(fmtReset(now + 45 * 60_000, now)).toBe('→ 45m')
  expect(fmtReset(now + (2 * 3600 + 10 * 60) * 1000, now)).toBe('→ 2h10m')
  expect(fmtReset(now + (3 * 86400 + 4 * 3600 + 20 * 60) * 1000, now)).toBe('→ 3d4h')
  expect(fmtReset(now + (5 * 86400 + 20 * 60) * 1000, now)).toBe('→ 5d')
  expect(fmtReset(now - 5000, now)).toBe('→now')
})

test('session time: 0m, 12m, 1h33m, 1d2h, 1d', () => {
  for (const [ms, text] of [[0, '0m'], [59_000, '0m'], [12 * 60_000, '12m'], [5_580_000, '1h33m'], [26 * 3_600_000 + 60_000, '1d2h'], [24 * 3_600_000 + 60_000, '1d']] as const) {
    expect([ms, fmtSession(ms)]).toEqual([ms, text])
  }
})

// Doofess/better-tui#76 (the owner, 2026-12-28). `NARROW` on `main` has 50 cells after the repo with one cell after each
// icon, 54 with two, and 51 in Linux's set once both word labels have gone. Each form stands down to the width its cells
// and those make, and the next one a cell under it.
for (const [name, set, repo, rest, forms] of [
  ['on GitHub with the Nerd Font icons', 'nerd', { kind: 'github', path: 'Doofess/better-tui' }, 50, [[20, '\u{F09B} Doofess/better-tui'], [12, '\u{F09B} better-tui'], [1, '\u{F09B}']]],
  ['on GitLab with the Nerd Font icons', 'nerd', { kind: 'gitlab', path: 'grp/sub/tool' }, 50, [[14, '\u{F296} grp/sub/tool'], [6, '\u{F296} tool'], [1, '\u{F296}']]],
  ['on another host with the Nerd Font icons', 'nerd', { kind: 'other', path: 'a/b' }, 50, [[5, '\u{F1D3} a/b'], [3, '\u{F1D3} b'], [1, '\u{F1D3}']]],
  ['on GitHub with the Symbol icons', 'symbols', { kind: 'github', path: 'Doofess/better-tui' }, 50, [[20, '⚷ Doofess/better-tui'], [12, '⚷ better-tui'], [3, 'Git']]],
  ['on GitLab with the Symbol icons', 'symbols', { kind: 'gitlab', path: 'grp/project' }, 50, [[13, '⚷ grp/project'], [9, '⚷ project'], [3, 'Git']]],
  ['on another host with the Symbol icons', 'symbols', { kind: 'other', path: 'a/bc' }, 50, [[6, '⚷ a/bc'], [4, '⚷ bc'], [3, 'Git']]],
  // The word is drawn only where it is the shorter.
  ['with a name of one letter', 'symbols', { kind: 'github', path: 'a/b' }, 50, [[5, '⚷ a/b'], [3, '⚷ b']]],
  ['with wide characters in its name', 'symbols', { kind: 'github', path: '工房/道具箱の家' }, 50, [[17, '⚷ 工房/道具箱の家'], [12, '⚷ 道具箱の家'], [3, 'Git']]],
  ['on GitHub in Linux\'s set', 'linux', { kind: 'github', path: 'Doofess/better-tui' }, 51, [[18, 'Doofess/better-tui'], [10, 'better-tui'], [3, 'Git']]],
  ['with a name as short as the word in Linux\'s set', 'linux', { kind: 'other', path: 'grp/app' }, 51, [[7, 'grp/app'], [3, 'app']]],
  ["on GitLab in VS Code's terminal on Windows", 'vscodeWindows', { kind: 'gitlab', path: 'grp/project' }, 54, [[14, '⚷  grp/project'], [10, '⚷  project'], [3, 'Git']]],
] as const) {
  test(`a repo ${name} gives way in whole forms, never a cut name`, () => {
    const at = (room: number) => wholeText(layout({ ...NARROW, repo, branch: 'main' }, BAR_INK, set, room).line)

    forms.forEach(([cells, form], i) => {
      expect([cells, at(rest + cells).split(' │ ')[0]]).toEqual([cells, form])
      expect([cells, at(rest + cells - 1).split(' │ ')[0]]).toEqual([cells, forms[i + 1]?.[1] ?? form])
    })
    // A cell under the shortest it is the branch that is cut.
    expect(at(rest + (forms.at(-1)?.[0] ?? 0) - 1)).toContain('ma… │')
  })
}

// The icon and the word alike in the host's colour (the owner, 2026-12-28, Doofess/better-tui#79), a word's on each
// background: `gitlab` and `permission` as the bar's other words have them, at READABLE's 4.5:1 at least.
for (const [kind, icon, role, colour] of [
  ['github', '\u{F09B}', 'permission', 'violet'],
  ['gitlab', '\u{F296}', 'gitlab', "GitLab's orange"],
  ['other', '\u{F1D3}', 'permission', 'violet'],
] as const) {
  for (const background of [REFERENCE, '#f6f5f3']) {
    test(`with no name of the repo, the icon and the word \`Git\` are ${colour} on ${kind === 'other' ? 'another host' : kind}, on ${background}`, () => {
      const inks = palette(background)

      for (const [set, text] of [['nerd', icon], ['symbols', 'Git'], ['words', 'Git'], ['linux', 'Git'], ['vscodeWindows', 'Git']] as const) {
        const { line } = layout({ ...NARROW, repo: { kind, path: 'Doofess/better-tui' }, branch: 'main' }, barInk(inks, tracks(background)), set, 57)
        expect([set, ...line.slice(0, 2)]).toEqual([set, { text, colour: inks[role], bold: false }, { text: ' │ ', colour: inks.text, bold: false }])
      }
      expect(contrast(inks[role], background)).toBeGreaterThanOrEqual(4.5)
    })
  }
}

test('before a name the symbol and the word label keep the text colour, on GitLab too', () => {
  for (const [set, text] of [['symbols', '⚷ '], ['vscodeWindows', '⚷  '], ['words', 'Repo'], ['linux', 'Repo']] as const) {
    const { line } = layout({ ...NARROW, repo: { kind: 'gitlab', path: 'Doofess/better-tui' } }, BAR_INK, set, 200)
    expect([set, line[0]]).toEqual([set, { text, colour: INK.text, bold: false }])
  }
})

// Counts of Bun 1.4.2's `stringWidth`, asked on 2026-12-24 (TWO_CELLS above says why Bun's), read here off the blank
// cells the name leaves before the session time.
test('a branch\'s name takes the cells Claude Code counts for it', () => {
  for (const [branch, cells] of [
    ['café-naïve', 10],
    ['cafe\u0301', 4],
    ['feature/日本語-修正', 19],
    ['한국어', 6],
    ['ｗｉｄｅ-ｶﾅ', 11],
    ['fix-🚀-launch', 13],
    ['👩‍💻-👍🏽-🇫🇷-❤️-1️⃣', 14],
    ['\u{F0150}', 1],
    ['☰☷', 4],
  ] as const) {
    const text = wholeText(layout({ ...DEMO, branch }, BAR_INK, 'symbols', 200).line)
    // DEMO's own branch, `main`, leaves 83 blank cells.
    expect([branch, 87 - (text.match(/ +(?=◴)/)?.[0].length ?? 0)]).toEqual([branch, cells])
  }
})

test('a wide branch\'s name is cut to the cells there are, one cell given back where half a character would fit', () => {
  const at = (room: number, branch = '日本語の修正') => textOf(layout({ ...NARROW, repo: undefined, branch }, BAR_INK, 'symbols', room).line)

  // The mark and the name take 14 cells, the rest 41.
  expect(at(55)).toStartWith('☍ 日本語の修正 │ ')
  expect(at(54)).toStartWith('☍ 日本語の修… │ ')
  expect(at(53)).toStartWith('☍ 日本語の… │ ')
  expect(at(52)).toStartWith('☍ 日本語の… │ ')
  // An emoji is kept or cut whole with what is joined to it: 8 cells and the rest's 41.
  expect(at(48, 'ab👩‍💻cd')).toStartWith('☍ ab👩‍💻… │ ')
  expect(at(47, 'ab👩‍💻cd')).toStartWith('☍ ab… │ ')
})

test('the repo from the remote: its host kind and path', () => {
  expect(remoteRepo('https://gitlab.com/grp/sub/proj.git')).toEqual({ kind: 'gitlab', path: 'grp/sub/proj' })
  expect(remoteRepo('git@github.com:Doofess/claude-setup.git')).toEqual({ kind: 'github', path: 'Doofess/claude-setup' })
  expect(remoteRepo('https://gitlab.example.org/a/b')).toEqual({ kind: 'gitlab', path: 'a/b' })
  expect(remoteRepo('ssh://git@gitlab.example.org:2222/a/b.git')).toEqual({ kind: 'gitlab', path: 'a/b' })
  expect(remoteRepo('https://bitbucket.org/a/b')).toEqual({ kind: 'other', path: 'a/b' })
  expect(remoteRepo('https://github.com/')).toBeUndefined()
})

// The overflow record the bar's layout gives the hint line, from statusbar.py's DEMO figures (the figures the gather
// above makes of `usage()`, `breakdown()` and the working copy): statusbar.py's record tests, at `layout`.
const DEMO: BarData = {
  repo: { kind: 'github', path: 'Doofess/claude-setup' },
  branch: 'main',
  model: { id: 'claude-opus-5-5', label: 'Opus' },
  effort: 'high',
  tokens: 112_000,
  window: 1_000_000,
  limit: 267_000,
  plans: {
    five_hour: { percent: 23, resetsAt: NOW + (2 * 3600 + 10 * 60) * 1000 },
    seven_day: { percent: 41, resetsAt: NOW + (3 * 86400 + 4 * 3600) * 1000 },
  },
  cost: 1.23,
  startedAt: NOW - 5_580_000,
  now: NOW,
}
const BAR_INK = barInk(INK, tracks(REFERENCE))
const wholeText = (spans: { text: string }[]) => spans.map(s => s.text).join('')
const textOf = (spans: { text: string }[]) => plain(wholeText(spans))
/** Where the hint line's columns start: the status line's first cell (statusbar.py's STATUS_X, measured on 2.1.310). */
const STATUS_X = 2

// Doofess/better-tui#43 (the owner's Q105 to Q108, 2026-12-24): the session time ends at the last cell of the bar's room,
// the cells before it blank, two at least, with no separator.
test('the session time ends at the bar\'s last cell, the room before it blank, at a wide, a middling and a narrow room', () => {
  const at = (room: number) => wholeText(layout(DEMO, BAR_INK, 'symbols', room).line)

  // The pieces before it are 110 cells, 90 and 29; the clock, a space and `1h33m` 7.
  expect(at(200)).toBe(
    `⚷ Doofess/claude-setup │ ☍ main │ ✻ Opus ↯ high │ ≡ █████ → 112k/267k │ ◷ 5H █████ → 2h10m │ ▦ 7D █████ → 3d4h${' '.repeat(83)}◴ 1h33m`,
  )
  expect(at(99)).toBe(`⚷ Doofess/claude-setup │ ☍ main │ ✻ Opus ↯ high │ ≡ █████ → 112k/267k │ ◷ 5H █████ → 2h10m${' '.repeat(2)}◴ 1h33m`)
  expect(at(40)).toBe(`Git │ ☍ main │ ≡ █████ → 112k${' '.repeat(4)}◴ 1h33m`)
})

/** The inks of a bar drawn under NO_COLOR: none. */
const NO_INK = { tracks: {} } as unknown as typeof BAR_INK

// `left` is the first width too narrow for the repo's last form, the branch at one letter, the context meter with no figures
// (7 cells, or 8; 11 with its percentage), a separator between each, two blank cells and the session time. In the room that
// leaves stands the first row that fits of those the ticket has (Doofess/better-tui#81), its tokens back among them.
for (const [name, set, ink, repo, mark, context, joint, time, left] of [
  ['with the Nerd Font icons', 'nerd', BAR_INK, '\u{F09B}', '\u{E0A0} ', '\u{F1C0} █████', ' → ', '\u{F0150} 1h33m', 26],
  ['with the Symbol icons', 'symbols', BAR_INK, 'Git', '☍ ', '≡ █████', ' → ', '◴ 1h33m', 28],
  ["in Linux's set", 'linux', BAR_INK, 'Git', '', '≡  █████', ' → ', '◴  1h33m', 28],
  ['with the Symbol icons and word labels', 'words', BAR_INK, 'Git', '', '≡ █████', ' → ', '◴ 1h33m', 26],
  ["in the set of VS Code's terminal on Windows", 'vscodeWindows', BAR_INK, 'Git', '☍  ', '≡  █████', ' → ', '✇  1h33m', 31],
  ['without colour', 'symbols', NO_INK, 'Git', '☍ ', '≡ █████ 42%', '  ', '◴ 1h33m', 32],
] as const) {
  test(`${name}, at every width the session time ends at the last cell and the rest is the bar with no session time in the room before it, until the repo, the branch's first letter and the context meter's blocks are left`, () => {
    const [limit, tokens] = [`${context}${joint}112k/267k`, `${context}${joint}112k`]
    const rows = [
      ...[['main', limit], ['main', tokens], ['ma…', tokens], ['m…', tokens], ['main', context], ['ma…', context], ['m…', context]].map(([branch, meter]) => [repo, `${mark}${branch}`, meter]),
      [repo, limit], [repo, tokens], [repo, context], [limit], [tokens], [context],
    ].map(pieces => pieces.join(' │ '))

    const at = (data: BarData, room: number) => {
      const { line, overflow } = layout(data, ink, set, room)
      return { text: wholeText(line), overflow }
    }

    for (let room = 200; room >= [...context].length; room--) {
      const { text, overflow } = at(DEMO, room)

      if (room <= left) {
        // The session time on the hint line, last at its right, once; and no form of the repo there, nor the branch.
        const line = rows.find(row => [...row].length <= room)
        const pieces = overflow.pieces.map(piece => wholeText(piece.spans))
        expect([room, text, pieces.at(-1), pieces.filter(t => t === time).length]).toEqual([room, line, time, 1])
        expect([room, pieces.filter(t => /claude-setup|\u{F09B}|Git|main/u.test(t))]).toEqual([room, []])
        continue
      }

      // ☷ (U+2637) is one character and two cells to Claude Code.
      expect([room, [...text].length + (text.match(/☷/g) ?? []).length, text.endsWith(`  ${time}`)]).toEqual([room, room, true])
      // The same pieces on the bar and on the hint line as with no session time to show, but that the cost stands under it.
      const without = at({ ...DEMO, startedAt: undefined }, room - [...time].length - 2)
      const under = { ...without.overflow, pieces: without.overflow.pieces.map((piece, i, all) => (i === all.length - 1 ? { ...piece, col: STATUS_X + room - [...time].length } : piece)) }
      expect([room, text.slice(0, -time.length).trimEnd(), overflow]).toEqual([room, without.text, under])
    }
  })
}

// Doofess/better-tui#61: the widest room each piece is missing from the bar at, in the order they go; `was` is 1.2.7's,
// read off its layout, where the plan meters' are their reset times', as a meter and its time go together now
// (Doofess/better-tui#73). A meter is shorter by 3 blocks, and in colour by its percentage's cells and the two blank cells
// after it, less the context meter's arrow; and the cost, in the second row at every width, takes no room. The repo gives
// way before the plan meters, down to its icon or the word `Git` (Doofess/better-tui#76), and that stays, so it is the last
// to go (Doofess/better-tui#79). In colour the cells the meters gave up hold it; without, where the context meter still says
// its percentage, the word costs the effort and the model the 3 cells of `more`. The branch and the session time stay in the
// room the context meter's figures leave once the model has gone, the branch the longer (Doofess/better-tui#81).
const PIECES = [
  ['7-day meter', /7D █+ (?:41% {2})?→ 3d4h/],
  ['5-hour meter', /5H █+ (?:23% {2})?→ 2h10m/],
  ['effort', /high/],
  ['model', /Opus/],
  ['session time', /1h33m/],
  ['branch', /m(?:ain|a?i?…) │/],
  ['repo', /claude-setup │|^(?:\u{F09B}|Git) │/u],
] as const
for (const [name, set, ink, was, gone, more] of [
  ['with the Nerd Font icons', 'nerd', BAR_INK, [140, 132, 56, 49, 33, 40, 63], [97, 77, 54, 47, 26, 17, 10], 0],
  ['with the Symbol icons', 'symbols', BAR_INK, [140, 132, 56, 49, 33, 40, 63], [99, 79, 56, 49, 28, 19, 12], 0],
  ['with the Symbol icons and word labels', 'words', BAR_INK, [152, 144, 54, 47, 33, 38, 59], [97, 77, 54, 47, 26, 17, 12], 0],
  ["in Linux's set", 'linux', BAR_INK, [160, 152, 58, 50, 35, 40, 63], [103, 82, 58, 50, 28, 18, 13], 0],
  ["in the set of VS Code's terminal on Windows", 'vscodeWindows', BAR_INK, [148, 140, 61, 53, 35, 43, 69], [106, 85, 61, 53, 31, 21, 13], 0],
  ['without colour', 'symbols', NO_INK, [140, 132, 56, 49, 33, 40, 63], [112, 87, 59, 52, 32, 23, 16], 3],
] as const) {
  test(`${name} no piece leaves the bar in a wider room than it did in 1.2.7${more === 0 ? '' : `, but for ${more} cells`}`, () => {
    PIECES.forEach(([piece, drawnAs], i) => {
      let room = 200

      while (room > 0 && drawnAs.test(wholeText(layout(DEMO, ink, set, room).line))) {
        room--
      }

      expect([piece, room, room <= (was[i] as number) + more]).toEqual([piece, gone[i] as number, true])
    })
  })
}

// The engine cuts the end off a line wider than its row, so a wide character counted as one cell costs the session time.
for (const [name, repo, branch] of [
  ['Japanese', '工房/道具箱', 'feature/日本語-修正'],
  ['an emoji', '工房/道具箱', 'fix-🚀-launch-🚀'],
] as const) {
  test(`with ${name} in the branch's name, at every width the line with the session time takes the bar's room to the cell`, () => {
    const data: BarData = { ...DEMO, repo: { kind: 'gitlab', path: repo }, branch }
    let beside = 0

    for (let room = 200; room > 20; room--) {
      const text = wholeText(layout(data, BAR_INK, 'symbols', room).line)

      if (!text.includes('◴')) {
        continue
      }

      beside++
      // Each of the names' own wide characters is two cells to Claude Code (Bun's `stringWidth`), every other here one.
      const wide = text.match(/[工房道具箱日本語修正🚀]/gu)?.length ?? 0
      expect([room, [...text].length + wide, text.endsWith('  ◴ 1h33m')]).toEqual([room, room, true])
    }

    // Down to `Git`, the branch at one letter, the context meter's blocks, a separator between each, two blank cells and the
    // session time: 29 cells.
    expect(beside).toBe(200 - 28)
  })
}

/** The widest room, from 200 cells down, whose fitted line passes `test`, with its line and record. */
const recordWhere = (test: (line: string) => boolean) => {
  for (let room = 200; room > 24; room--) {
    const { line, overflow } = layout(DEMO, BAR_INK, 'nerd', room)

    if (test(textOf(line))) {
      return { room, line: textOf(line), overflow }
    }
  }

  throw new Error('no such room')
}

/** Cells to the first meter block in `text` after `from`. */
const blockAt = (text: string, from = 0) => [...text.slice(0, text.indexOf('█', from))].length

// #466 (the owner's decisions of 2026-12-20, reversing #437's joining arrow): in Linux's set (no Nerd Font, and no ⚷ or
// ☍ its fonts draw safely) the repo and the branch each read after their word label, the bar's separator between them in
// the text colour, two cells after each arrow (Doofess/better-tui#35).
test('in Linux\'s set the repo and the branch each have their word label, the separator between them', () => {
  const { line } = layout(DEMO, BAR_INK, 'linux', 200)

  expect(textOf(line)).toStartWith('Repo →  Doofess/claude-setup │ Branch →  main │ ✻  Opus ↯  high │ ')
  expect(line.slice(0, 7)).toEqual([
    { text: 'Repo', colour: INK.text, bold: false },
    { text: ' →  ', colour: INK.text, bold: false },
    { text: 'Doofess/claude-setup', colour: INK.permission, bold: false },
    { text: ' │ ', colour: INK.text, bold: false },
    { text: 'Branch', colour: INK.meterMid, bold: false },
    { text: ' →  ', colour: INK.text, bold: false },
    { text: 'main', colour: INK.text, bold: false },
  ])
})

// The separator only where both pieces are on the bar (a detached commit, through the harness above).
for (const [name, data, set, place, model] of [
  // `textOf` reads the Nerd Font's icons as spaces.
  ['with the Nerd Font icons', DEMO, 'nerd', '  Doofess/claude-setup │   main', '  Opus'],
  ['with the Symbol icons', DEMO, 'symbols', '⚷ Doofess/claude-setup │ ☍ main', '✻ Opus'],
  ['with no repo (no origin remote) in Linux\'s set', { ...DEMO, repo: undefined }, 'linux', 'Branch →  main', '✻  Opus'],
  ['with no repo (no origin remote) and the Symbol icons', { ...DEMO, repo: undefined }, 'symbols', '☍ main', '✻ Opus'],
  ['with no branch and the Nerd Font icons', { ...DEMO, branch: undefined }, 'nerd', '  Doofess/claude-setup', '  Opus'],
] as const) {
  test(`${name} the place reads \`${place}\`, then the model`, () => {
    expect(textOf(layout(data, BAR_INK, set, 200).line)).toStartWith(`${place} │ ${model}`)
  })
}

// The 80-column live check's world (`narrow` above) at the layout: 37k of a 400k auto-compact window, no plan readings.
const NARROW: BarData = {
  repo: { kind: 'github', path: 'Doofess/claude-setup' },
  branch: 'worktree-agent-ae6698831d44487a6',
  model: { id: 'claude-opus-5-5', label: 'Opus 5.5' },
  effort: 'high',
  tokens: 37_000,
  window: 1_000_000,
  limit: 367_000,
  plans: {},
  now: NOW,
}

// #466, the owner's decision 3 ("shorten Branch instead of main"): a word label's word is cut with an ellipsis before
// the label goes, and the labels go before any name is cut; the repo's own order (owner, then name) stays, the repo
// still giving up its cells before the branch, its label too.
test('in Linux\'s set, narrower, the labels shorten and go first, then the repo, then the branch\'s end', () => {
  // The model, the effort and the context take 44 cells with their separators; `Repo →  ` 8, the repo 20, the separator
  // 3, `Branch →  ` 10 and the branch 32: 117 in all.
  const rest = ' │ ✻  Opus 5.5 ↯  high │ ≡  █████ → 37k/367k'
  const branch = 'worktree-agent-ae6698831d44487a6'
  const at = (room: number) => textOf(layout(NARROW, BAR_INK, 'linux', room).line)

  expect(at(117)).toBe(`Repo →  Doofess/claude-setup │ Branch →  ${branch}${rest}`)
  // The repo's word is cut, then its label goes, the cells it frees left over.
  expect(at(116)).toBe(`Re… →  Doofess/claude-setup │ Branch →  ${branch}${rest}`)
  expect(at(115)).toBe(`R… →  Doofess/claude-setup │ Branch →  ${branch}${rest}`)
  expect(at(114)).toBe(`Doofess/claude-setup │ Branch →  ${branch}${rest}`)
  // Then the branch's word, then its label.
  expect(at(108)).toBe(`Doofess/claude-setup │ Bran… →  ${branch}${rest}`)
  expect(at(105)).toBe(`Doofess/claude-setup │ B… →  ${branch}${rest}`)
  expect(at(104)).toBe(`Doofess/claude-setup │ ${branch}${rest}`)
  expect(at(99)).toBe(`Doofess/claude-setup │ ${branch}${rest}`)
  // Only then the names: the repo's owner, then its name, then the branch's end.
  expect(at(98)).toBe(`claude-setup │ ${branch}${rest}`)
  expect(at(91)).toBe(`claude-setup │ ${branch}${rest}`)
  expect(at(90)).toBe(`Git │ ${branch}${rest}`)
  expect(at(82)).toBe(`Git │ ${branch}${rest}`)
  expect(at(81)).toBe(`Git │ worktree-agent-ae6698831d44487…${rest}`)
  expect(at(52)).toBe(`Git │ w…${rest}`)

  for (let room = 117; room >= 52; room--) {
    const line = at(room)
    expect([room, [...line].length <= room, /^(?:R[^ ]* → {2})?[^ ]+ │ (?:B[^ ]* → {2})?[^ ]+ │ ✻ {2}O/.test(line)]).toEqual([room, true, true])
  }
})

test('in Linux\'s set a branch with no room left goes and moves nowhere, and its label takes no cells off the repo\'s form', () => {
  const at = (room: number, data: BarData = NARROW) => {
    const { line, overflow } = layout(data, BAR_INK, 'linux', room)
    return [textOf(line), overflow.pieces.map(piece => textOf(piece.spans))]
  }
  const moved = ['✻  Opus 5.5', '↯  high']

  // At 51 cells `Git`, the branch at one letter, the model and the effort are a cell too wide: the effort goes.
  expect(at(51)).toEqual(['Git │ worktree… │ ✻  Opus 5.5 │ ≡  █████ → 37k/367k', ['↯  high']])
  // `Git`, the branch at one letter and the 8-cell context with no figures are 19; without the branch a name has 7 cells, which
  // the repo takes only with no model known (the review of pull request 78).
  const project = { ...NARROW, repo: { kind: 'github', path: 'Doofess/project' } } as const
  expect(at(19)).toEqual(['Git │ w… │ ≡  █████', moved])
  expect(at(18)).toEqual(['Git │ ≡  █████', moved])
  expect(at(18, project)).toEqual(['Git │ ≡  █████', moved])
  expect(at(18, { ...project, model: undefined, effort: undefined })).toEqual(['project │ ≡  █████', []])
  // Where the context meter has the bar to itself too.
  expect(at(13)).toEqual(['≡  █████', moved])
})

test('with no repo in Linux\'s set, narrower, `Branch` is cut first, then the label goes, and only then the name', () => {
  // `Branch →  main` and the 44 cells of the rest: 58.
  const rest = ' │ ✻  Opus 5.5 ↯  high │ ≡  █████ → 37k/367k'
  const at = (room: number) => textOf(layout({ ...NARROW, repo: undefined, branch: 'main' }, BAR_INK, 'linux', room).line)

  expect(at(58)).toBe(`Branch →  main${rest}`)
  expect(at(57)).toBe(`Bran… →  main${rest}`)
  expect(at(55)).toBe(`Br… →  main${rest}`)
  expect(at(54)).toBe(`B… →  main${rest}`)
  expect(at(53)).toBe(`main${rest}`)
  expect(at(48)).toBe(`main${rest}`)
  expect(at(47)).toBe(`ma…${rest}`)
})

test('with icons the repo gives up its owner, then its name, before the branch gives up its end', () => {
  // The Symbol icons: ⚷ and ☍ and a space each, the separator, the repo 20 and the branch 32, and the rest's 41: 100.
  const rest = ' │ ✻ Opus 5.5 ↯ high │ ≡ █████ → 37k/367k'
  const at = (room: number) => textOf(layout(NARROW, BAR_INK, 'symbols', room).line)

  expect(at(100)).toBe(`⚷ Doofess/claude-setup │ ☍ worktree-agent-ae6698831d44487a6${rest}`)
  expect(at(99)).toBe(`⚷ claude-setup │ ☍ worktree-agent-ae6698831d44487a6${rest}`)
  expect(at(91)).toBe(`Git │ ☍ worktree-agent-ae6698831d44487a6${rest}`)
  expect(at(80)).toBe(`Git │ ☍ worktree-agent-ae6698831d44487…${rest}`)
  expect(at(51)).toBe(`Git │ ☍ w…${rest}`)
  // A cell less, the effort goes, the repo stays and the branch takes the room (Doofess/better-tui#79).
  expect(at(50)).toBe('Git │ ☍ worktre… │ ✻ Opus 5.5 │ ≡ █████ → 37k/367k')
})

// Doofess/better-tui#81 (the owner, 2026-12-28, on a 40-column window: "you put the branch in the second line. It's the
// only thing that's wrong"): his session, whose row has 36 cells there.
const OWNERS: BarData = {
  ...NARROW,
  repo: { kind: 'github', path: 'Doofess/better-tui' },
  branch: 'main',
  model: { id: 'claude-opus-5-6', label: 'Opus 5.6' },
  tokens: 39_000,
  cost: 0.42,
  startedAt: NOW - 10 * 60_000,
}

test('at 40 columns the branch is whole on the top row, and the context meter gives up its limit for it', () => {
  const at = (set: 'nerd' | 'symbols') => wholeText(layout(OWNERS, BAR_INK, set, 40 - 4).line)

  // The time stands over the cost, whose six cells are the row's last.
  expect(at('symbols')).toBe('Git │ ☍ main │ ≡ █████ → 39k  ◴ 10m')
  expect(at('nerd')).toBe('\u{F09B} │ \u{E0A0} main │ \u{F1C0} █████ → 39k    \u{F0150} 10m')
})

// The ticket's steps, each row spelled out from its texts and the first that fits taken: beside the session time, then in
// the room it leaves, the branch cut to eight cells at least beside the limit, then to one letter beside the tokens and
// beside the blocks; then no branch, and no repo. Wherever the model has room with the branch at one letter, the row is the
// one before the ticket: the context meter whole.
for (const [name, set, ink, repo, mark, meter, joint, icon] of [
  ['the Nerd Font icons', 'nerd', BAR_INK, '\u{F09B}', '\u{E0A0} ', '\u{F1C0} █████', ' → ', 2],
  ['the Symbol icons', 'symbols', BAR_INK, 'Git', '☍ ', '≡ █████', ' → ', 2],
  ["Linux's Symbol icons", 'linux', BAR_INK, 'Git', '', '≡  █████', ' → ', 3],
  ['the word labels', 'words', BAR_INK, 'Git', '', '≡ █████', ' → ', 2],
  ["the Symbol icons of VS Code's terminal on Windows", 'vscodeWindows', BAR_INK, 'Git', '☍  ', '≡  █████', ' → ', 3],
  ['no colour', 'symbols', NO_INK, 'Git', '☍ ', '≡ █████ PCT', '  ', 2],
] as const) {
  // `LONG`: the bar is laid out at every width for each repo, branch and set of plan windows.
  test(`with ${name}, at every width the branch stays on the top row until its first letter has no room, and is never on the second`, LONG, () => {
    const wrong: unknown[] = []
    const met = new Set<string>()
    const cells = (pieces: (string | undefined)[]) => [...pieces.filter(piece => piece !== undefined).join(' │ ')].length

    for (const path of ['Doofess/better-tui', undefined]) {
      for (const branch of ['main', 'worktree-spec-73', 'worktree-agent-ae6698831d44487a6']) {
        for (const [tokens, limit, used, percent, startedAt, end] of [
          [39_000, 367_000, '39k', '11%', NOW - 10 * 60_000, icon + '0.42'.length],
          [125_000, 267_000, '125k', '47%', NOW - 93 * 60_000, icon + '1h33m'.length],
        ] as const) {
          for (const windows of [0, 1, 2]) {
            const { five_hour, seven_day } = DEMO.plans
            const plans = { ...(windows > 1 ? { five_hour } : {}), ...(windows > 0 ? { seven_day } : {}) }
            const data: BarData = { ...OWNERS, repo: path === undefined ? undefined : { kind: 'github', path }, branch, tokens, limit, startedAt, plans }
            const host = path === undefined ? undefined : repo
            const blocks = meter.replace('PCT', percent)
            const meters = [`${blocks}${joint}${used}/${limit / 1000}k`, `${blocks}${joint}${used}`, blocks]
            const cut = (length: number) => `${branch.slice(0, length - 1)}…`
            const names = (least: number) => [branch, ...Array.from({ length: Math.max(0, branch.length - least) }, (_, i) => cut(branch.length - 1 - i))]
            const kept = meters.flatMap((text, i) => names(i === 0 ? 8 : 2).map(shown => [host, `${mark}${shown}`, text]))
            const rows = [
              ...kept.map(row => ({ row, time: 2 + end })),
              ...[...kept, ...meters.map(text => [host, undefined, text]), ...meters.map(text => [undefined, undefined, text])].map(row => ({ row, time: 0 })),
            ].map(({ row, time }) => ({ row, time, needs: cells(row) + time })) // counted once for all the widths

            for (let columns = 130; columns > 11; columns--) {
              const room = columns - 4
              const { line, overflow } = layout(data, ink, set, room)
              const text = wholeText(line)
              const hasTime = /(?:10m|1h33m)$/.test(text)
              const [first = '', ...rest] = text.replace(/ {2,}\S {1,2}(?:10m|1h33m)$/u, '').replace(/B(?:ranch|ran…|ra…|r…|…) → {1,2}/, '').split(' │ ')
              const drawn = rest.length === 0 || path === undefined ? [undefined, first, ...rest] : [/^(?:\u{F09B}|Git|(?:[⚷\u{F09B}] {1,2})?(?:Doofess\/)?better-tui)$/u.test(first) ? host : first, ...rest]
              const model = drawn.findIndex(piece => piece?.includes('Opus'))

              if (cells([host, `${mark}${cut(2)}`, `${' '.repeat(icon)}Opus 5.6`, meters[0]]) + 2 + end <= room) {
                if (model !== 2 || !drawn[1]?.startsWith(`${mark}${branch.slice(0, 1)}`) || drawn[3] !== meters[0] || !hasTime) wrong.push([columns, 'beside the model', text])
              } else {
                const { row, time } = rows.find(({ needs }) => needs <= room) ?? { row: [undefined, undefined, blocks], time: 0 }
                const expected = row.filter(piece => piece !== undefined).join(' │ ')
                if (drawn.filter(piece => piece !== undefined).join(' │ ') !== expected || hasTime !== time > 0) wrong.push([columns, expected, text])
                met.add(`${hasTime ? 'the time, ' : ''}${row[1] === undefined ? '' : 'the branch, '}${['limit', 'tokens', 'blocks'][meters.indexOf(row[2] ?? '')]}`)
              }

              if (overflow.pieces.some(piece => /main|worktree|[☍\u{E0A0}]/u.test(wholeText(piece.spans)))) wrong.push([columns, 'the branch in the second row', text])
            }
          }
        }
      }
    }

    expect([wrong.length, wrong.slice(0, 4)]).toEqual([0, []])
    // Each step is met at some width, so the sweep has not passed by meeting none. A branch with no mark before it leaves
    // fewer cells than the tokens take.
    expect([...met].sort()).toEqual([
      'blocks', 'the branch, blocks', 'the branch, tokens', 'the time, the branch, blocks', 'the time, the branch, limit', 'the time, the branch, tokens',
      ...(mark === '' ? [] : ['tokens']),
    ])
  })
}

test('a dropped meter moves with its reset time, as one piece of its rank', () => {
  const { overflow } = recordWhere(line => !line.includes('7D'))

  // With its blocks for a place under a meter's, else with its percentage; the cost beside it, always in the second row.
  expect(overflow.pieces.map(piece => [textOf(piece.stacked ?? []).trim(), textOf(piece.spans).trim(), textOf(piece.time?.spans ?? [])])).toEqual([
    ['7D █████', '7D 41%', '→ 3d4h'],
    ['', '$ 1.23', ''],
  ])
  // statusbar.py's P_7D, the 7-day meter's place in the drop order: after the 5-hour meter's 1.
  expect(overflow.pieces[0]?.rank).toBe(2)
})

test('the record holds the column of each meter\'s first block left on the bar, and of what it says after its arrow', () => {
  // Five blocks and ` → ` stand before that.
  const columnsAt = (first: number) => ({ first: STATUS_X + first, said: STATUS_X + first + 8 })
  const one = recordWhere(line => !line.includes('7D'))
  expect(one.overflow.blocks).toEqual([columnsAt(blockAt(one.line)), columnsAt(blockAt(one.line, one.line.indexOf('5H')))])

  const two = recordWhere(line => !line.includes('5H') && !line.includes('7D'))
  expect(two.overflow.blocks).toEqual([columnsAt(blockAt(two.line))])
})

test('the pieces of the second row carry their rank: there the session time drops before the cost', () => {
  const { overflow } = recordWhere(line => !line.includes('1h33m'))
  const ranks = Object.fromEntries(overflow.pieces.map(piece => [textOf(piece.spans).trim(), piece.rank]))

  expect(ranks['1h33m']).toBeGreaterThan(ranks['$ 1.23'] as number)
})

test('an effort level the bar does not know is drawn in the text colour, its bolt too', async ($, on) => {
  engine(on)
  on('turn.step', async function* () {
    return { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  await start($)

  await steps($, 'odd')
  const { spans } = await drawn($, 200)
  expect([spanOf(spans, ICON.bolt)?.color, spanOf(spans, 'odd')?.color]).toEqual([INK.text, INK.text])
})

// The theme mismatch hint (#415) is a row of the status line's own, in the palette's text colour: an engine toast is
// drawn in the theme's grey, which the mismatched theme leaves unreadable (#415's live checks on 2.1.353: the toast's
// title and the bar line's text #a8a8a8 on #f6f5f3 at 2.18:1, #5f5f5f on #0c0c0c at 3.06:1).
for (const [theme, background, terminal] of [
  ['dark', '#f6f5f3', 'light'],
  ['light', '#0c0c0c', 'dark'],
] as const) {
  test(`a ${theme} theme on ${background}: the hint is the status line's first row for 15 s, in the text colour, the bar under it`, async ($, on) => {
    const toasts: unknown[] = []
    // d.ts 2.1.352 'ui.toast' at 10432, its result void at 10873.
    on('ui.toast', (_, e) => {
      toasts.push(e)
      return { value: undefined }
    })
    themeSetting(on, () => theme)
    const time = engine(on, { env: { TERMINAL_BACKGROUND: background } })
    await opened($, time)

    const text = `better-tui: This terminal is ${terminal} but your theme is ${theme}: pick Auto in /theme`
    expect(await themeHint($)).toEqual({ text, color: palette(background).text })
    const ui = await $.ui.mount(STATUS(200))
    const rows = (await ui.findAll({ type: 'Text' })).filter(t => t.text === text || plain(t.text) === DEMO_ROW)
    expect(rows.map(t => t.text === text)).toEqual([true, false])
    await ui.unmount()
    expect(toasts).toEqual([])

    await time.advance(14_000)
    expect((await themeHint($))?.text).toBe(text)
    await time.advance(1_000)
    expect(await themeHint($)).toBeUndefined()
    const after = await $.ui.mount(STATUS(200))
    expect(plain(await bar(after))).toBe(DEMO_ROW)
    await after.unmount()
  })
}

test("after a hot reload, which drops the hint's timer, the hint ends by the bar's first gather past its time", async ($, on) => {
  // A reload keeps `$.state` and raises no session.start (the plugin-authoring skill, 2.1.352): the hint the session's
  // start stored stays, with nothing to end it. Its stored value, as `state.get` answers it (d.ts StateGetResult).
  const text = 'better-tui: This terminal is light but your theme is dark: pick Auto in /theme'
  on('*', (_, e, next) => {
    const stored = next.is('state.get', e) && e.plugin === 'better-tui' && e.key === 'themeHint'
    return stored ? ({ value: { value: { text, until: NOW + 15_000 }, version: 1 } } as never) : next(e as never)
  })
  const time = engine(on)
  await measure($)
  expect((await themeHint($))?.text).toBe(text)

  await time.advance(15_000)
  await measure($)
  expect(await themeHint($)).toBeUndefined()
})

test('a status line with one row to spare draws the bar alone, and no hint', async ($, on) => {
  themeSetting(on, () => 'dark')
  engine(on, { env: { TERMINAL_BACKGROUND: '#f6f5f3' } })
  await start($)

  // d.ts 2.1.352 StatusLine.maxRows (15834): five at most, fewer where more would push the hint line off the screen.
  expect(await themeHint($, 1)).toBeUndefined()
  expect(await themeHint($, 2)).toBeDefined()
})

test('a session start that is not a time draws no session time, and the rest of the bar stays', async ($, on) => {
  // d.ts SessionUsage.startedAt is a number (claude-code.d.ts 18488), so a boolean cannot come; a number can still be
  // NaN or infinite, or after now.
  let startedAt = Number.NaN
  engine(on, { usage: () => usage({ startedAt }) })
  await start($)

  for (const at of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, NOW + 60_000]) {
    startedAt = at
    await measure($)
    const line = plain((await drawn($, 200)).line)
    expect([at, line.endsWith('7D █████ → 3d4h'), /NaN|Infinity/.test(line)]).toEqual([at, true, false])
    expect([at, (await below($)).line.trimStart()]).toEqual([at, '$ 1.23'])
  }
})
