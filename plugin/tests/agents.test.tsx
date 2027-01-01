import { expect, mock, test, type TestBody } from 'claude-code/testing'

import { agentRow, effortColour, effortLetters, fmtElapsed, fmtTokens, modelColour, palette, REFERENCE } from '../hooks/register'
import { CWD, faked, ICONS, IN_VSCODE, laidOut, LONG, noticeKept, runsOn, start, engine as world } from './engine'

type On = Parameters<TestBody>[1]

/** The cards' colours: the palette on the dark reference background, which a session that finds no other draws on. */
const INK = palette(REFERENCE)

test('modelColour names the family colour', () => {
  expect(modelColour('claude-opus-5-5')).toBe('claude')
  expect(modelColour('Sonnet')).toBe('ide')
  expect(modelColour('haiku')).toBe('planMode')
  // Fable's is its gradient's first gold, its robot's (#467): the letters after it run on to amber.
  expect(modelColour('claude-fable-5-1')).toBe('fableGold1')
  expect(modelColour('Mythos')).toBe('text')
  expect(modelColour('other')).toBeUndefined()
})

// The owner, 2026-12-29 (Doofess/better-tui#84): no model's name is drawn with a `(…)` at its end, one of no known family too.
test('an agent row names a model of no known family as given, without a "(…)" at its end', () => {
  const named = (model: string) => agentRow({ type: 'Explore', description: '', model, background: false, startedAt: 0, tokens: 0 }, 0).model

  expect(['claude-fable-5-2', 'Nova 2 (1M context)', 'Nova (beta) 2', '(1M context)'].map(named)).toEqual(['Fable', 'Nova 2', 'Nova (beta) 2', '(1M context)'])
})

test('effortColour names the level colour', () => {
  expect(effortColour('low')).toBe('success')
  expect(effortColour('medium')).toBe('warning')
  expect(effortColour('high')).toBe('error')
  expect(effortColour('xhigh')).toBe('autoAccept')
  expect(effortColour('max')).toBe('error')
  expect(effortColour('7')).toBeUndefined()
})

test('xhigh and max are the effort picker\'s still frames, letter by letter', () => {
  // The row's own frames: xhigh's middle letter bold, max's rainbow going on from the bolt's red (yellow and green in
  // turn: the row keeps each effort colour apart from each model's, and orange is Opus's).
  expect(effortLetters('xhigh')).toEqual([
    { text: 'x', color: 'autoAccept' },
    { text: 'h', color: 'autoAccept' },
    { text: 'i', color: 'autoAccept', bold: true },
    { text: 'g', color: 'autoAccept' },
    { text: 'h', color: 'autoAccept' },
  ])
  expect(effortLetters('max')).toEqual([
    { text: 'm', color: 'warning' },
    { text: 'a', color: 'success' },
    { text: 'x', color: 'warning' },
  ])
  expect(effortLetters('high')).toEqual([{ text: 'high', color: 'error' }])
  expect(effortLetters('7')).toEqual([{ text: '7', color: 'text' }])
})

test('fmtElapsed', () => {
  expect(fmtElapsed(0)).toBe('0s')
  expect(fmtElapsed(48_000)).toBe('48s')
  expect(fmtElapsed(60_000)).toBe('1m 0s')
  expect(fmtElapsed(12 * 60_000 + 5_000)).toBe('12m 5s')
  expect(fmtElapsed(62 * 60_000)).toBe('1h 2m')
})

test('fmtTokens', () => {
  expect(fmtTokens(950)).toBe('950')
  expect(fmtTokens(72_000)).toBe('72k')
  expect(fmtTokens(1_234_567)).toBe('1.2M')
})

const ROW = (toolUseId: string, props: object = {}, extra: object = {}) =>
  ({
    plugin: 'better-tui',
    surface: 'terminal',
    component: 'ToolUse',
    requestId: toolUseId,
    props: {
      tool_use_id: toolUseId,
      tool: 'Agent',
      input: { description: 'Implement Task 1', subagent_type: 'worker' },
      isRunning: true,
      isErrored: false,
      isInterrupted: false,
      ...props,
    },
    ...extra,
  }) as const

// The Agent call's tool_use_id: the kit does not fill one, so the test gives it.
const TU = 'tu1'

// Nothing sits beneath the plugin: these hooks stand for the engine.
const engine = (
  on: On,
  stepResult: { toolUses?: { name: string; input: unknown }[]; usage?: object | null } = {},
  agentResult: object = { status: 'completed' },
  model = 'claude-sonnet-5-5',
  env: Record<string, string> = {},
) => {
  // One env for every hook beneath: the home the agent definitions are found under, and icons drawn.
  mock.env(on, { USERPROFILE: HOME, ...ICONS, ...env })
  on('session.cwd', () => ({ value: 'C:/dev' }))
  on('tool.call', { tool: 'Agent' }, () => ({ ref: 'r', text: '', result: agentResult }) as never)
  on('agent.spawn', () => ({ model, agentId: 'a1' }))
  on('turn.step', async function* () {
    return {
      turnId: 'u1',
      index: 0,
      answer: '',
      toolUses: stepResult.toolUses ?? [],
      stopReason: 'end_turn',
      usage:
        stepResult.usage === null
          ? null
          : {
              input_tokens: 40_000,
              output_tokens: 32_000,
              cache_read_input_tokens: 0,
              cache_creation_input_tokens: 0,
              model: 'claude-sonnet-5-5',
              ...stepResult.usage,
            },
    } as never
  })
  on('turn.complete', () => ({ text: '' }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })

}

type Raise = Parameters<TestBody>[0]

const spawn = ($: Raise, background = false) =>
  $.agent.spawn({
    prompt: 'Do Task 1',
    description: 'Implement Task 1',
    subagentType: 'worker',
    tool_use_id: TU,
    background,
  } as never)

const call = ($: Raise) =>
  $.tool.call({ tool: 'Agent', tool_use_id: TU, description: 'Implement Task 1', prompt: 'Do Task 1' } as never)

const step = async ($: Raise, agentId: string) => {
  for await (const _ of $.turn.step({ turnId: 'u1', index: 0, model: 'claude-sonnet-5-5', effort: 'high', messageCount: 1, agentId })) {
    // the chunks are the engine's; the hook reads the result
  }
}

const finish = ($: Raise, agentId: string) =>
  $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 'u1', reason: 'answer', agentId })

/** A run's end by interruption (d.ts 2.1.353 at 22000, TurnCompleteFields.isAborted: "True when the turn ended by interruption (`reason === 'aborted'`)"). */
const abort = ($: Raise, agentId: string) =>
  $.turn.complete({ answer: '', durationMs: 1, isAborted: true, turnId: 'u1', reason: 'aborted', agentId })

const line = async (ui: { findAll: (q: { type: 'Text' }) => Promise<{ text: string }[]> }) =>
  (await ui.findAll({ type: 'Text' })).map(t => t.text).join('')

test('test_agent_row_shows_type_model_effort_and_action', async ($, on) => {
  const time = mock.clock(on)
  engine(on, { toolUses: [{ name: 'Grep', input: { pattern: 'cwd', path: 'reference.md' } }] })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const { agentId } = await spawn($)
  await step($, agentId as string)
  await time.advance(48_000)

  const ui = await $.ui.mount(ROW(TU))
  // #408 (the owner's): the state word names a subagent, and an arrow (U+2192, one cell) leads to its name.
  expect(await line(ui)).toBe('\uf0c0 Running Subagent → worker · \u{F06A9} Sonnet \u{F0E7} high  Searching cwd in reference.md   48s · 72k')
  expect((await ui.find({ type: 'Box' }))?.props.flexDirection).toBe('row')

  // An Agent row never folds into the engine's count line, so its icon and verb take the text colour, as the
  // other tool rows' do (Doofess/better-tui#108, the owner's Q202). The model's and the effort's icons are marks (#321):
  // one with their word on dark.
  expect((await ui.find({ type: 'Text', text: /^\u{F0C0} $/u }))?.props.color).toBe(INK.text)
  const verb = await ui.find({ type: 'Text', text: /^Running Subagent$/ })
  expect(verb?.props.bold).toBe(true)
  expect(verb?.props.color).toBe(INK.text)
  expect((await ui.find({ type: 'Text', text: /Sonnet/ }))?.props.color).toBe(INK.ide)
  // The status bar's robot (md-robot) goes before the model, in the model's colour.
  expect((await ui.find({ type: 'Text', text: /^\u{F06A9} $/u }))?.props.color).toBe(INK.ideMark)
  expect((await ui.find({ type: 'Text', text: /^ \u{F0E7} $/u }))?.props.color).toBe(INK.errorMark)
  expect((await ui.find({ type: 'Text', text: /^high$/ }))?.props.color).toBe(INK.error)

  for (const t of await ui.findAll({ type: 'Text' })) {
    if (!/^(\u{F0C0} |Running Subagent|\u{F06A9} |Sonnet| \u{F0E7} |high)$/u.test(t.text)) {
      expect(t.props.color).toBe(INK.text)
    }
  }

  // The row redraws as time passes.
  await time.advance(12_000)
  expect(await line(ui)).toMatch(/ {3}1m 0s · 72k$/)
  await ui.unmount()
})

test("a narrow transcript row cuts the activity first, never the head's longer state word or the time and tokens", async ($, on) => {
  // #408: `Running Subagent` is three cells longer than `Running Agent`. At 60 columns, the width the live check drew
  // its rows at (narrower bodies are below), the icon's 2, the head's 43 (the arrow and a space each side among them),
  // the gap's 2 and the tail's 12 leave the activity 1. The row starts at the transcript's left edge, where Claude Code's bullet would stand: the
  // engine puts nothing before a ToolUse tree (2.1.353, the live check of 2026-12-19: 1.1.6's row of exactly 60 cells
  // held one line at 60 columns).
  const time = mock.clock(on)
  engine(on, { toolUses: [{ name: 'Grep', input: { pattern: 'cwd', path: 'reference.md' } }] })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const { agentId } = await spawn($)
  await step($, agentId as string)
  await time.advance(48_000)

  const ui = await $.ui.mount(ROW(TU, {}, { viewport: { columns: 60, rows: 30 } }))
  expect(await line(ui)).toBe('\uf0c0 Running Subagent → worker · \u{F06A9} Sonnet \u{F0E7} high  …   48s · 72k')
  expect([...(await line(ui))].length).toBe(60)
  await ui.unmount()
})

// Claude Code refuses a drawing with a control character in it (2.1.358, observed), as the harness does, which then draws
// what stands beneath. A tab leads to the next eighth cell and a line break has a picture, as in a tool row (`shownPieces`).
test('a control character in what an agent does now is drawn as its picture, in the conversation and the task list, and counts in the cut', async ($, on) => {
  mock.clock(on)
  const toolUses: { name: string; input: unknown }[] = []
  engine(on, { toolUses })
  const { agentId } = await spawn($, true)
  const drawn = async (target: ReturnType<typeof ROW> | ReturnType<typeof TASK>) => {
    const ui = await $.ui.mount(target as ReturnType<typeof ROW>)
    const text = await line(ui)
    await ui.unmount()
    return text
  }

  for (const [name, input, does] of [
    ['Bash', { command: "printf '\u001b[0m'" }, "Running printf '␛[0m'"],
    ['Bash', { command: "printf 'a\tb'\necho two" }, "Running printf 'a       b'"],
    ['Grep', { pattern: 'a\nb\u0000' }, 'Searching a␊b␀'],
  ] as const) {
    toolUses.splice(0, 1, { name, input })
    await step($, agentId as string)
    expect(await drawn(ROW(TU))).toBe(`\uf0c0 Running Subagent → worker · \u{F06A9} Sonnet \u{F0E7} high  ${does}   0s · 72k`)
    const task = await drawn(TASK(agentId as string))
    expect(task).toMatch(/^Subagent → worker · \u{F06A9} Sonnet \u{F0E7} high {2}[^ ].*[^ ] +0s · 72k$/u)
    expect([task.includes(`high  ${does}   `), cells(task)]).toEqual([true, 100])
  }

  // The row's other words take 58 of the 70 cells: what is drawn is cut, not what the command holds.
  toolUses.splice(0, 1, { name: 'Bash', input: { command: '\u009bxyz' } })
  await step($, agentId as string)
  const cut = await drawn(ROW(TU, {}, { viewport: { columns: 70, rows: 30 } }))
  expect([cut.includes('high  Running <U+…   0s'), cells(cut)]).toEqual([true, 70])
})

test('a control character in what an agent is asked to do, in its type or in its model is drawn as its picture', async ($, on) => {
  mock.clock(on)
  engine(on, {}, { status: 'completed' }, 'nova\u001b2')
  const drawn = async (target: ReturnType<typeof ROW> | ReturnType<typeof TASK>) => {
    const ui = await $.ui.mount(target as ReturnType<typeof ROW>)
    const text = await line(ui)
    await ui.unmount()
    return text
  }
  const input = { description: 'Fix\u001b it\tnow', subagent_type: 'wor\u0007ker' }

  // One the mod never saw spawn, in the conversation and in the task list, then one it did.
  expect(await drawn(ROW('never-seen', { input }))).toBe('\uf0c0 Running Subagent → wor␇ker  Fix␛ it now')
  expect(await drawn(ROW('never-seen', { input }, { viewport: { columns: 33, rows: 30 } }))).toBe('\uf0c0 Running Subagent → wor␇ker  Fi…')
  expect(await drawn(TASK('a9', { label: input.description, type: input.subagent_type, model: 'nova\u001b2' }, 60))).toMatch(/^Subagent → wor␇ker · \u{F06A9} nova␛2 {2}Fix␛ it now +0s · 0$/u)

  await $.agent.spawn({ prompt: 'x', description: input.description, subagentType: input.subagent_type, tool_use_id: TU, background: false } as never)
  expect(await drawn(ROW(TU))).toBe('\uf0c0 Running Subagent → wor␇ker · \u{F06A9} nova␛2  Fix␛ it now   0s · 0')
})

test('before any step or call the row shows the description and no effort', async ($, on) => {
  mock.clock(on)
  engine(on)

  await spawn($)

  const ui = await $.ui.mount(ROW(TU))
  expect(await line(ui)).toBe('\uf0c0 Running Subagent → worker · \u{F06A9} Sonnet  Implement Task 1   0s · 0')
  await ui.unmount()
})

test('test_finished_agent_row', async ($, on) => {
  const time = mock.clock(on)
  engine(on)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const { agentId } = await spawn($)
  await step($, agentId as string)
  await time.advance(48_000)
  await finish($, agentId as string)
  await time.advance(30_000)

  const done = await $.ui.mount(ROW(TU, { isRunning: false }))
  expect(await line(done)).toBe('\uf0c0 Ran Subagent → worker · \u{F06A9} Sonnet \u{F0E7} high  done   48s · 72k')
  expect((await done.find({ type: 'Text', text: /^Ran Subagent$/ }))?.props.bold).toBe(true)
  await done.unmount()

  const failed = await $.ui.mount(ROW(TU, { isRunning: false, isErrored: true }))
  expect(await line(failed)).toBe('\uf0c0 Ran Subagent → worker · \u{F06A9} Sonnet \u{F0E7} high  done ✗   48s · 72k')
  expect((await failed.find({ type: 'Text', text: /✗/ }))?.props.color).toBe(INK.errorMark)
  await failed.unmount()

  const stopped = await $.ui.mount(ROW(TU, { isRunning: false, isInterrupted: true }))
  expect(await line(stopped)).toBe('\uf0c0 Ran Subagent → worker · \u{F06A9} Sonnet \u{F0E7} high  done (stopped)   48s · 72k')
  expect((await stopped.find({ type: 'Text', text: /stopped/ }))?.props.color).toBe(INK.text)
  await stopped.unmount()
})

test('events of an agent the mod never saw spawn change nothing', async ($, on) => {
  mock.clock(on)
  engine(on)

  await spawn($)
  await step($, 'unknown')
  await finish($, 'unknown')

  const ui = await $.ui.mount(ROW(TU))
  expect(await line(ui)).toBe('\uf0c0 Running Subagent → worker · \u{F06A9} Sonnet  Implement Task 1   0s · 0')
  await ui.unmount()
})

test('test_unknown_agent_row_shows_the_description', async ($, on) => {
  engine(on)

  const running = await $.ui.mount(ROW('never-seen'))
  expect(await line(running)).toBe('\uf0c0 Running Subagent → worker  Implement Task 1')
  expect((await running.find({ type: 'Text', text: /^Running Subagent$/ }))?.props.bold).toBe(true)
  expect((await running.find({ type: 'Text', text: /^Running Subagent$/ }))?.props.color).toBe(INK.text)
  expect((await running.find({ type: 'Text', text: /^\uf0c0 $/ }))?.props.color).toBe(INK.text)
  expect((await running.find({ type: 'Text', text: /Implement Task 1/ }))?.props.color).toBe(INK.text)
  await running.unmount()

  const done = await $.ui.mount(ROW('never-seen', { isRunning: false, isErrored: true }))
  expect(await line(done)).toBe('\uf0c0 Ran Subagent → worker  Implement Task 1')
  expect((await done.find({ type: 'Text', text: /^Ran Subagent$/ }))?.props.color).toBe(INK.text)
  await done.unmount()

  // #408: with no cell left for the description, it drops whole with its two-space gap: 27 cells in 28, not 29.
  const narrow = await $.ui.mount(ROW('never-seen', {}, { viewport: { columns: 28, rows: 30 } }))
  expect(await line(narrow)).toBe('\uf0c0 Running Subagent → worker')
  await narrow.unmount()
})

/**
 * A finished Agent call's output, the d.ts's BuiltinToolResults Agent shape (2.1.353, line 27106, its completed
 * variant), less its optional keys. The d.ts's ToolUse `output` (2.1.353, line 15441) is "undefined while it runs";
 * with any plugin's `session.append` hook, a finished call keeps `isRunning` true beside it (observed on 2.1.353,
 * agent-wiki shared/notes/claude-code/2026-12-20-q419-group-lines-verbose-webfetch-2.1.353.md, follow-up item 3, #443).
 */
const AGENT_OUTPUT = {
  agentId: 'a1',
  content: [{ type: 'text', text: 'done' }],
  totalToolUseCount: 1,
  totalDurationMs: 48_000,
  totalTokens: 72_000,
  usage: { input_tokens: 40_000, output_tokens: 32_000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, server_tool_use: null, service_tier: null, cache_creation: null },
  status: 'completed',
  prompt: 'Do Task 1',
}

test('an Agent row whose output is present reads Ran, though isRunning says it runs (#443)', async ($, on) => {
  const time = mock.clock(on)
  engine(on)
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  // One the mod never saw spawn.
  const unseen = await $.ui.mount(ROW('never-seen', { isRunning: true, output: AGENT_OUTPUT }))
  expect(await line(unseen)).toBe('\uf0c0 Ran Subagent → worker  Implement Task 1')
  await unseen.unmount()

  // One the mod saw spawn, whose call's result never reached it: over, its time kept from the draw that found it so.
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await spawn($)
  await time.advance(48_000)

  const seen = await $.ui.mount(ROW(TU, { isRunning: true, output: AGENT_OUTPUT }))
  expect(await seen.find({ type: 'Text', text: /^Ran Subagent$/ })).toBeDefined()
  expect(await line(seen)).toMatch(/ 48s · 0$/)
  await time.advance(12_000)
  expect(await line(seen)).toMatch(/ 48s · 0$/)
  await seen.unmount()
})

test('test_other_surfaces_and_expanded_rows_pass', async ($, on) => {
  engine(on)

  const same = async (mount: Parameters<typeof $.ui.mount>[0]) => {
    const ui = await $.ui.mount(mount)
    const own = await ui.find({ type: 'Text', text: /^engine$/ })
    const row = await ui.find({ type: 'Text', text: /Ran|Running/ })
    await ui.unmount()

    return own?.text === 'engine' && row === undefined
  }

  expect(await same(ROW('never-seen', { isExpanded: true }))).toBe(true)
  expect(await same({ ...ROW('never-seen'), surface: 'desktop' })).toBe(true)
  expect(await same(ROW('never-seen', { tool: 'Task' }))).toBe(true)
  expect(await same(ROW('never-seen', { isExpanded: false }))).toBe(false)
})

test('the action comes from the last tool use of the step', async ($, on) => {
  mock.clock(on)
  engine(on, {
    toolUses: [
      { name: 'Read', input: { file_path: 'C:/dev/a.md' } },
      { name: 'Grep', input: { pattern: 'cwd', path: 'reference.md' } },
    ],
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const { agentId } = await spawn($)
  await step($, agentId as string)

  const ui = await $.ui.mount(ROW(TU))
  expect(await line(ui)).toMatch(/ {2}Searching cwd in reference\.md {3}/)
  await ui.unmount()
})

test('the token figure counts cache reads and writes', async ($, on) => {
  mock.clock(on)
  engine(on, {
    usage: { input_tokens: 1000, cache_read_input_tokens: 60_000, cache_creation_input_tokens: 5000, output_tokens: 6000 },
  })

  const { agentId } = await spawn($)
  await step($, agentId as string)

  const ui = await $.ui.mount(ROW(TU))
  expect(await line(ui)).toMatch(/ · 72k$/)
  await ui.unmount()
})

test('a background agent stays running while its row is not', async ($, on) => {
  mock.clock(on)
  engine(on)

  await spawn($, true)

  const ui = await $.ui.mount(ROW(TU, { isRunning: false }))
  const text = await line(ui)
  expect(text).toMatch(/^\u{F0C0} Running Subagent → worker/u)
  expect(text).not.toContain('done')
  await ui.unmount()
})

test('a foreground agent whose row stopped running is finished, and its time stays fixed', async ($, on) => {
  const time = mock.clock(on)
  engine(on)

  await spawn($)
  await time.advance(5000)

  const first = await $.ui.mount(ROW(TU, { isRunning: false }))
  expect(await line(first)).toMatch(/^\u{F0C0} Ran Subagent → worker .* done {3}5s · /u)
  await first.unmount()

  await time.advance(10_000)

  const second = await $.ui.mount(ROW(TU, { isRunning: false }))
  expect(await line(second)).toMatch(/ done {3}5s · /)
  await second.unmount()
})

test('a foreground agent sent to the background keeps running', async ($, on) => {
  mock.clock(on)
  const res = { usage: {} as object }
  engine(on, res, { status: 'async_launched', agentId: 'a1', description: 'd', prompt: 'p', outputFile: 'o' })

  const { agentId } = await spawn($)
  await call($)
  await step($, agentId as string)

  const ui = await $.ui.mount(ROW(TU, { isRunning: false }))
  const text = await line(ui)
  expect(text).toMatch(/^\u{F0C0} Running Subagent → worker/u)
  expect(text).toMatch(/ · 72k$/)
  expect(text).not.toContain('done')
  await ui.unmount()

  res.usage = { input_tokens: 100_000 }

  await step($, agentId as string)

  const again = await $.ui.mount(ROW(TU, { isRunning: false }))
  expect(await line(again)).toMatch(/ · 132k$/)
  await again.unmount()
})

test('a background agent is done when its turn completes', async ($, on) => {
  const time = mock.clock(on)
  engine(on)

  const { agentId } = await spawn($, true)
  await time.advance(5000)
  await finish($, agentId as string)
  await time.advance(10_000)

  const ui = await $.ui.mount(ROW(TU, { isRunning: false }))
  expect(await line(ui)).toMatch(/^\u{F0C0} Ran Subagent → worker .* done {3}5s · /u)
  await ui.unmount()
})

/** One of `$.agent.list()`'s entries, in AgentInfo's shape (d.ts 2.1.346, `export type AgentInfo`; `'agent.list': AgentInfo[]`). */
const listed = (id: string, taskStatus: 'running' | 'completed' | 'failed' | 'killed') => ({
  id,
  description: 'Implement Task 1',
  type: 'worker',
  status: taskStatus === 'running' ? 'running' : taskStatus,
  kind: 'local_agent',
  taskStatus,
  label: 'Implement Task 1',
  startTime: 0,
  cwd: 'C:/dev',
  tokenCount: 0,
})

test("a background agent the session no longer runs is done at the turn's end, though no turn.complete came", async ($, on) => {
  const time = mock.clock(on)
  engine(on)
  const agents: object[] = []
  on('agent.list', () => ({ value: agents }) as never)
  on('classic.Stop', () => ({}))
  const stop = () => $.classic.Stop({ stop_hook_active: false } as never)

  const { agentId } = await spawn($, true)
  await time.advance(5000)

  // Still listed as running: the row runs on.
  agents.push(listed(agentId as string, 'running'))
  await stop()
  await time.advance(1000)
  const running = await $.ui.mount(ROW(TU, { isRunning: false }))
  expect(await line(running)).toMatch(/^\u{F0C0} Running Subagent → worker .* 6s · /u)
  await running.unmount()

  // Stopped (TaskStop, a kill) with no turn.complete: listed as killed (d.ts 2.1.352 at 264, AgentInfo.taskStatus
  // `'killed'`), it is over and reads `(stopped)`, as an interrupted foreground row does (#424, the owner's Q38).
  agents.splice(0, agents.length, listed(agentId as string, 'killed'))
  await stop()
  await time.advance(10_000)
  const done = await $.ui.mount(ROW(TU, { isRunning: false }))
  expect(await line(done)).toMatch(/^\u{F0C0} Ran Subagent → worker .* done \(stopped\) {3}6s · /u)
  expect((await done.find({ type: 'Text', text: /stopped/ }))?.props.color).toBe(INK.text)
  await done.unmount()
})

for (const taskStatus of ['completed', 'failed'] as const) {
  test(`a background agent the list holds as ${taskStatus} at the turn's end is done, not stopped`, async ($, on) => {
    const time = mock.clock(on)
    engine(on)
    on('agent.list', () => ({ value: [listed('a1', taskStatus)] }) as never)
    on('classic.Stop', () => ({}))

    await spawn($, true)
    await time.advance(2000)
    await $.classic.Stop({ stop_hook_active: false } as never)

    const ui = await $.ui.mount(ROW(TU, { isRunning: false }))
    expect(await line(ui)).toMatch(/^\u{F0C0} Ran Subagent → worker .* done {3}2s · /u)
    await ui.unmount()
  })
}

/**
 * TaskStop as the engine answers it (d.ts 2.1.352 at 32205, the TaskStop output: `message`, `task_id` "The ID of the
 * task that was stopped", `task_type`). An agent's task is its one id (AgentInfo.id, d.ts at 193) and its kind
 * `local_agent` (AgentInfo.kind, "which kind of task the engine keeps it as"); the input takes the agent's id too (d.ts
 * at 26889, TaskStop input `task_id`).
 */
const taskStop = (on: On) =>
  on('tool.call', { tool: 'TaskStop' }, (_, e) => {
    const id = (e as { task_id?: string }).task_id ?? ''

    return { ref: 'r', text: '', result: { message: `Successfully stopped task: ${id}`, task_id: id, task_type: 'local_agent' } } as never
  })

const stopTask = ($: Raise, taskId: string) => $.tool.call({ tool: 'TaskStop', tool_use_id: 'stop1', task_id: taskId } as never)

test('a background agent a TaskStop result names is stopped there, its time fixed at the stop', async ($, on) => {
  const time = mock.clock(on)
  engine(on)
  taskStop(on)

  const { agentId } = await spawn($, true)
  await time.advance(5000)
  await stopTask($, agentId as string)
  await time.advance(10_000)

  const ui = await $.ui.mount(ROW(TU, { isRunning: false }))
  expect(await line(ui)).toMatch(/^\u{F0C0} Ran Subagent → worker .* done \(stopped\) {3}5s · /u)
  await ui.unmount()
})

test("a stopped agent's aborted run that ends after the TaskStop result keeps the stop's time", async ($, on) => {
  // The aborted run hears its end after the stop (d.ts 2.1.353 at 22010, TurnCompleteFields.turnId: "an aborted run's
  // too"), here 10 s on, as a run held in a long tool call may: the row's time stays at the stop.
  const time = mock.clock(on)
  engine(on)
  taskStop(on)

  const { agentId } = await spawn($, true)
  await time.advance(5000)
  await stopTask($, agentId as string)
  await time.advance(10_000)
  await abort($, agentId as string)
  await time.advance(1000)

  const ui = await $.ui.mount(ROW(TU, { isRunning: false }))
  expect(await line(ui)).toMatch(/^\u{F0C0} Ran Subagent → worker .* done \(stopped\) {3}5s · /u)
  await ui.unmount()
})

test('a background agent whose run ended before the TaskStop result came is stopped all the same', async ($, on) => {
  // An aborted run hears its end too (d.ts 2.1.352, TurnCompleteFields.turnId: "an aborted run's too"), which may
  // come before the stop's result: the agent is over from then, and the result says it was stopped.
  const time = mock.clock(on)
  engine(on)
  taskStop(on)

  const { agentId } = await spawn($, true)
  await time.advance(5000)
  await abort($, agentId as string)
  const ui = await $.ui.mount(ROW(TU, { isRunning: false }))
  await time.advance(1000)
  await stopTask($, agentId as string)

  expect(await line(ui)).toMatch(/^\u{F0C0} Ran Subagent → worker .* done \(stopped\) {3}5s · /u)
  await ui.unmount()
})

test('a background agent whose run ends by interruption, with no TaskStop call (the task list stops it), is stopped', async ($, on) => {
  const time = mock.clock(on)
  engine(on)

  const { agentId } = await spawn($, true)
  await time.advance(5000)
  await abort($, agentId as string)
  await time.advance(10_000)

  const ui = await $.ui.mount(ROW(TU, { isRunning: false }))
  expect(await line(ui)).toMatch(/^\u{F0C0} Ran Subagent → worker .* done \(stopped\) {3}5s · /u)
  await ui.unmount()
})

test('a TaskStop result naming another task leaves the agent running', async ($, on) => {
  mock.clock(on)
  engine(on)
  taskStop(on)

  await spawn($, true)
  await stopTask($, 'bhc4y132j')

  const ui = await $.ui.mount(ROW(TU, { isRunning: false }))
  expect(await line(ui)).toMatch(/^\u{F0C0} Running Subagent → worker/u)
  expect(await line(ui)).not.toContain('stopped')
  await ui.unmount()
})

test('a background agent missing from the list is done', async ($, on) => {
  const time = mock.clock(on)
  engine(on)
  on('agent.list', () => ({ value: [] }) as never)
  on('classic.Stop', () => ({}))

  await spawn($, true)
  await time.advance(2000)
  await $.classic.Stop({ stop_hook_active: false } as never)
  await time.advance(10_000)

  const ui = await $.ui.mount(ROW(TU, { isRunning: false }))
  expect(await line(ui)).toMatch(/^\u{F0C0} Ran Subagent → worker .* done {3}2s · /u)
  await ui.unmount()
})

test('a remote agent is done at launch, with nothing more to hear', async ($, on) => {
  const time = mock.clock(on)
  engine(on, {}, { status: 'remote_launched', taskId: 't', sessionUrl: 'u', description: 'd', prompt: 'p', outputFile: 'o' })

  await spawn($)
  await time.advance(3000)
  await call($)
  await time.advance(10_000)

  const ui = await $.ui.mount(ROW(TU, { isRunning: false }))
  expect(await line(ui)).toMatch(/^\u{F0C0} Ran Subagent → worker .* remote {3}3s · /u)
  await ui.unmount()
})

test('a completed Agent call finishes the row and fixes its time', async ($, on) => {
  const time = mock.clock(on)
  engine(on)

  await spawn($)
  await time.advance(4000)
  await call($)
  await time.advance(10_000)

  const ui = await $.ui.mount(ROW(TU))
  expect(await line(ui)).toMatch(/^\u{F0C0} Ran Subagent → worker .* done {3}4s · /u)
  await ui.unmount()
})

test('the token figure is the latest step, not a sum of the cached context', async ($, on) => {
  mock.clock(on)
  engine(on, {
    usage: { input_tokens: 1000, cache_read_input_tokens: 60_000, cache_creation_input_tokens: 5000, output_tokens: 6000 },
  })

  const { agentId } = await spawn($)
  await step($, agentId as string)
  await step($, agentId as string)

  const ui = await $.ui.mount(ROW(TU))
  expect(await line(ui)).toMatch(/ · 72k$/)
  await ui.unmount()
})

test('a step without usage or tool uses leaves the row as it was', async ($, on) => {
  mock.clock(on)
  engine(on, { usage: null })

  const { agentId } = await spawn($)
  await step($, agentId as string)

  const ui = await $.ui.mount(ROW(TU))
  expect(await line(ui)).toBe('\u{F0C0} Running Subagent → worker · \u{F06A9} Sonnet \u{F0E7} high  Implement Task 1   0s · 0')
  await ui.unmount()
})

test('only a running row reads the tick, so a finished one is not redrawn each second', async ($, on) => {
  const reads: string[] = []
  on('*', (_, e, next) => {
    if (next.is('state.get', e)) {
      reads.push(e.key)
    }

    return next(e as never)
  })
  const time = mock.clock(on)
  engine(on)

  const { agentId } = await spawn($)
  const running = await $.ui.mount(ROW(TU))
  expect(reads).toContain('agentTick')
  await running.unmount()

  await time.advance(5000)
  await finish($, agentId as string)
  reads.length = 0
  const done = await $.ui.mount(ROW(TU, { isRunning: false }))
  expect(await line(done)).toMatch(/ Ran Subagent → worker .* done {3}5s · /)
  expect(reads).not.toContain('agentTick')
  await done.unmount()

  // A row the mod never saw spawn reads it while it runs, as its record may come; once stopped, never.
  reads.length = 0
  const stopped = await $.ui.mount(ROW('never-seen', { isRunning: false }))
  expect(reads).not.toContain('agentTick')
  await stopped.unmount()
})

test('a finished row redraws when its agent is resumed (SendMessage), and not each second', async ($, on) => {
  const reads: string[] = []
  on('*', (_, e, next) => {
    if (next.is('state.get', e)) {
      reads.push(e.key)
    }

    return next(e as never)
  })
  const time = mock.clock(on)
  mock.env(on, ICONS)
  let tokens = 1000
  on('session.cwd', () => ({ value: 'C:/dev' }))
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('turn.step', async function* () {
    return { turnId: 'u1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: { input_tokens: tokens, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'claude-sonnet-5-5' } } as never
  })
  on('turn.complete', () => ({ text: '' }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })

  const { agentId } = await spawn($)
  await step($, agentId as string)
  await time.advance(5000)
  await finish($, agentId as string)

  reads.length = 0
  const ui = await $.ui.mount(ROW(TU, { isRunning: false }))
  expect(await line(ui)).toMatch(/done {3}5s · 1k$/)
  expect(reads).not.toContain('agentTick')

  // A second of nothing: the finished row is not drawn again.
  reads.length = 0
  await time.advance(1000)
  expect(reads).toEqual([])

  // Resumed, as the engine does it (2.1.337): SendMessage raises agent.spawn again with `resume` naming the agent
  // (d.ts), under the SendMessage call's tool_use_id (the one the resumed run's notification names, seen in a live
  // transcript); then the same agent id takes new steps and ends again.
  // The row on screen runs again and then shows the resumed run.
  await $.agent.spawn({
    prompt: 'Reply with the word two, then stop.',
    description: 'Reply one and stop',
    subagentType: 'worker',
    tool_use_id: 'send1',
    background: true,
    resume: { agentId },
  } as never)
  expect(await line(ui)).toMatch(/^\S+ Running Subagent → worker /)

  tokens = 72_000
  await step($, agentId as string)
  await time.advance(3000)
  await finish($, agentId as string)
  expect(await line(ui)).toMatch(/Ran Subagent → worker .*done {3}3s · 72k$/)
  await ui.unmount()
})

/** A SendMessage resume as the engine raises it (2.1.337, as in the test above): agent.spawn again, `resume` naming the agent. */
const resume = ($: Raise, agentId: string) =>
  $.agent.spawn({
    prompt: 'Reply with the word two, then stop.',
    description: 'Reply one and stop',
    subagentType: 'worker',
    tool_use_id: 'send1',
    background: true,
    resume: { agentId },
  } as never)

test('a stopped agent resumed (SendMessage) runs again, and its next end reads done, not stopped', async ($, on) => {
  const time = mock.clock(on)
  engine(on)
  taskStop(on)

  const { agentId } = await spawn($, true)
  await time.advance(5000)
  await stopTask($, agentId as string)

  await resume($, agentId as string)
  const ui = await $.ui.mount(ROW(TU, { isRunning: false }))
  expect(await line(ui)).toMatch(/^\u{F0C0} Running Subagent → worker /u)
  expect(await line(ui)).not.toContain('stopped')

  await time.advance(3000)
  await finish($, agentId as string)
  expect(await line(ui)).toMatch(/^\u{F0C0} Ran Subagent → worker .* done {3}3s · /u)
  await ui.unmount()
})

test("a resumed row runs from the resume without the last run's action", async ($, on) => {
  const time = mock.clock(on)
  engine(on, { toolUses: [{ name: 'Grep', input: { pattern: 'cwd', path: 'reference.md' } }] })

  const { agentId } = await spawn($)
  await step($, agentId as string)
  await time.advance(5000)
  await finish($, agentId as string)
  await time.advance(60_000)

  await resume($, agentId as string)
  await time.advance(2000)

  // Until its first step ends the resumed run has done nothing yet: the row says what the agent was asked to do.
  const ui = await $.ui.mount(ROW(TU, { isRunning: false }))
  expect(await line(ui)).toMatch(/^\u{F0C0} Running Subagent → worker .* {2}Implement Task 1 {3}2s · /u)
  await ui.unmount()
})

test('a message to an agent that still runs keeps its start', async ($, on) => {
  const time = mock.clock(on)
  engine(on)

  const { agentId } = await spawn($, true)
  await time.advance(5000)
  await resume($, agentId as string)
  await time.advance(2000)

  const ui = await $.ui.mount(ROW(TU, { isRunning: false }))
  expect(await line(ui)).toMatch(/^\u{F0C0} Running Subagent → worker .* {3}7s · /u)
  await ui.unmount()
})

test("a subagent's effort shows while its first step still streams", async ($, on) => {
  mock.clock(on)
  on('session.cwd', () => ({ value: 'C:/dev' }))
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('turn.step', async function* () {
    yield { kind: 'text', index: 0, text: 'thinking it over' }

    return { turnId: 'u1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })

  const { agentId } = await spawn($)
  const stream = $.turn.step({ turnId: 'u1', index: 0, model: 'claude-sonnet-5-5', effort: 'high', messageCount: 1, agentId: agentId as string })
  const first = await stream[Symbol.asyncIterator]().next()
  expect(first.done).toBe(false)

  // The step has not ended: the row already carries the effort the step was asked for.
  const ui = await $.ui.mount(ROW(TU))
  expect(await line(ui)).toMatch(/Sonnet .*high {2}Implement Task 1 {3}0s · 0$/)
  await ui.unmount()
})

test('a step bumps the tick once at its end, and once more at its start when it brings a new effort', async ($, on) => {
  let writes = 0
  on('*', (_, e, next) => {
    if (next.is('state.set', e) && e.key === 'agentTick') {
      writes++
    }

    return next(e as never)
  })
  mock.clock(on)
  engine(on, { toolUses: [{ name: 'Grep', input: { pattern: 'cwd', path: 'reference.md' } }] })

  const { agentId } = await spawn($)
  writes = 0
  // The first step sets the effort as it starts, then the tokens and the action as it ends.
  await step($, agentId as string)
  expect(writes).toBe(2)

  // The same effort again, and the same tokens and action: nothing the row shows changed.
  writes = 0
  await step($, agentId as string)
  expect(writes).toBe(0)

  // A step with no agentId (the main loop's) writes nothing. Whether the hook's `{ agentId: /./ }` matcher keeps it
  // from the hook at all is not visible from here: the hook would find no record for it either way.
  await step($, undefined as never)
  expect(writes).toBe(0)

  const ui = await $.ui.mount(ROW(TU))
  expect(await line(ui)).toMatch(/Sonnet .*high {2}Searching cwd in reference\.md {3}0s · 72k$/)
  await ui.unmount()
})

const MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5', 'claude-fable-5-1', 'claude-mythos-1'] as const
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const

for (const model of MODELS) {
  test(`every colour on a ${model} row is one of the palette, at each effort, running and done`, async ($, on) => {
    mock.clock(on)
    engine(on, {}, { status: 'completed' }, model)

    const { agentId } = await spawn($)
    const colours = new Set<unknown>()

    for (const effort of EFFORTS) {
      for await (const _ of $.turn.step({ turnId: 'u1', index: 0, model, effort, messageCount: 1, agentId: agentId as string })) {
        // the chunks are the engine's
      }

      for (const isRunning of [true, false]) {
        const ui = await $.ui.mount(ROW(TU, { isRunning, isErrored: !isRunning }))
        for (const t of await ui.findAll({ type: 'Text' })) {
          colours.add(t.props.color)
        }
        await ui.unmount()
      }
    }

    const ink = new Set<unknown>(Object.values(INK))
    expect([...colours].filter(c => !ink.has(c))).toEqual([])
  })
}

test('each model and effort level has a colour of its own beside its neighbours', () => {
  const models = MODELS.map(modelColour)
  expect(new Set(models).size).toBe(models.length)

  // Each level's runs as one picture: the colour, or the run of colours and bold letters.
  const looks = EFFORTS.map(level => JSON.stringify(effortLetters(level).map(run => [run.color, run.bold === true])))
  for (let i = 1; i < looks.length; i++) {
    expect(looks[i]).not.toBe(looks[i - 1])
  }

})

// How far apart each model's colour is from every effort level's, in each palette: palette.test.tsx.

const modelText = async (ui: { find: (q: { type: 'Text'; text: RegExp }) => Promise<{ props: Record<string, unknown> } | undefined> }, name: RegExp) => (await ui.find({ type: 'Text', text: name }))?.props

for (const background of [REFERENCE, '#f6f5f3']) {
  test(`on ${background} a Fable row draws its name in the bar's gold gradient, bold, the robot in the first gold, running and finished alike`, async ($, on) => {
    // #467, the owner's of 2026-12-20, reversing #407's red: the bar's gold to amber along the name, held still (no
    // frame, no timer), the robot in the first letter's colour as on the bar, the word's, not a mark's.
    const time = mock.clock(on)
    engine(on, {}, { status: 'completed' }, 'claude-fable-5-1', { TERMINAL_BACKGROUND: background })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
    const ink = palette(background)
    const G = [ink.fableGold1, ink.fableGold2, ink.fableGold3, ink.fableGold4, ink.fableGold5]

    const { agentId } = await spawn($)
    await step($, agentId as string)

    // The robot and the five letters after it, each Text's words, colour, boldness and dimness.
    const drawn = async (isRunning: boolean) => {
      const ui = await $.ui.mount(ROW(TU, { isRunning }))
      const texts = await ui.findAll({ type: 'Text' })
      await ui.unmount()
      const at = texts.findIndex(t => t.text === '\u{F06A9} ')
      return texts.slice(at, at + 6).map(t => [t.text, t.props.color, t.props.bold === true, t.props.dimColor === true])
    }

    // `Fable`'s five letters take the five stops in turn, gold first.
    const gold = [['\u{F06A9} ', G[0], false, false], ...[...'Fable'].map((c, i) => [c, G[i], true, false])]

    for (const isRunning of [true, false]) {
      if (!isRunning) {
        await finish($, agentId as string)
      }

      // A 500 ms step between draws was 1.1.5's neon frame: each draw, running or finished, is the same.
      for (const frame of [0, 1]) {
        expect([isRunning, frame, ...(await drawn(isRunning))]).toEqual([isRunning, frame, ...gold])
        await time.advance(500)
      }
    }
  })
}

test("on the reference background Fable's gold runs #FFD700 to #FF8C00, and on a light one its robot is the first gold's word, not its mark", () => {
  // statusbar.py's gradient, linear in RGB (#322); on a light background a word and a mark differ (#321's Q74).
  const dark = palette(REFERENCE)
  expect([dark.fableGold1, dark.fableGold2, dark.fableGold3, dark.fableGold4, dark.fableGold5]).toEqual(['#ffd700', '#ffc400', '#ffb200', '#ff9f00', '#ff8c00'])
  expect(palette('#f6f5f3').fableGold1).not.toBe(palette('#f6f5f3').fableGold1Mark)
})

test('an Opus row is not bold', async ($, on) => {
  const time = mock.clock(on)
  engine(on, {}, { status: 'completed' }, 'claude-opus-5-5')
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const { agentId } = await spawn($)
  await step($, agentId as string)
  for (const n of [0, 1]) {
    if (n) await time.advance(500)
    const ui = await $.ui.mount(ROW(TU))
    const props = await modelText(ui, /Opus/)
    expect(props?.color).toBe(INK.claude)
    expect(props?.dimColor).toBeFalsy()
    expect(props?.bold).toBeFalsy()
    await ui.unmount()
  }
})

const HOME = 'C:/Users/me'
const ROOT = 'C:/dev/project'
const PROJECT_AGENTS = `${ROOT}/.claude/agents`
const USER_AGENTS = `${HOME}/.claude/agents`

/**
 * An agent's definition as Claude Code's docs on subagents write one: YAML frontmatter between `---` lines, with
 * `name`, `description` and an optional `color`, then the prompt.
 */
const definition = (name: string, colour?: string) =>
  `---\nname: ${name}\ndescription: Does the work, as asked\n${colour === undefined ? '' : `color: ${colour}\n`}---\n\nYou are ${name}.\n`

/**
 * The files beneath the plugin, by path with forward slashes, read again at each call: `fs.read` answers a file's
 * text (d.ts FsReadCall; rejects when missing), `fs.list` a folder's entries (d.ts 4783, FsEntry at 7627; rejects when
 * there is no such folder). A file given as an Error is listed but its read rejects with it. Every read and listing
 * goes to `reads`, so a test can count them.
 */
const files = (on: On, tree: Record<string, string | Error>) => {
  const reads: string[] = []
  const at = faked
  on('session.root', () => ({ value: ROOT }))
  on('fs.read', (_, e) => {
    reads.push(at(e.path))
    const file = tree[at(e.path)]

    // Refused, not thrown: a hook that throws is skipped and the host's own files answer (engine.tsx's fs.read).
    if (file === undefined || file instanceof Error) {
      return { deny: file?.message ?? 'ENOENT' }
    }

    return { value: file }
  })
  on('fs.list', (_, e) => {
    reads.push(`${at(e.path)}/`)
    const dir = `${at(e.path).replace(/\/$/, '')}/`
    const names = Object.keys(tree).filter(path => path.startsWith(dir)).map(path => path.slice(dir.length))

    if (names.length === 0) {
      return { deny: 'ENOENT' }
    }

    const entry = (name: string) => ({ name, kind: 'file' as const, size: 100, mtimeMs: 0, isLink: false })
    return { value: [...new Set(names.map(name => name.split('/')[0] as string))].map(name => (names.includes(name) ? entry(name) : { ...entry(name), kind: 'dir' as const, size: 0 })) }
  })

  return reads
}

const spawnAs = ($: Raise, type: string, toolUseId: string) =>
  $.agent.spawn({ prompt: 'Do Task 1', description: 'Implement Task 1', subagentType: type, tool_use_id: toolUseId, background: false } as never)

/** The Agent call's row for an agent of `type`. */
const ROW_AS = (toolUseId: string, type: string, props: object = {}) =>
  ROW(toolUseId, { input: { description: 'Implement Task 1', subagent_type: type }, ...props })

/**
 * How the agent's name looks on its row: the colour and fill of the Text that holds the name, a plain name's after
 * its arrow (` → name`), a chip's alone with a space each side (` name `).
 */
const nameLook = async ($: Raise, type: string, toolUseId: string) => {
  const ui = await $.ui.mount(ROW_AS(toolUseId, type))
  const name = await ui.find({ type: 'Text', text: new RegExp(`^(?: →)? ${type} ?$`) })
  await ui.unmount()

  return [name?.props.color, name?.props.backgroundColor]
}

/** A chip's look: black on its agent colour's fill (#348, #395). */
const chip = (fill: keyof typeof INK) => [INK.chipText, INK[fill]]

/** A name with no chip: the text colour, no fill. */
const PLAIN = [INK.text, undefined]

const COLOURS = [
  ['red', 'chipRed'],
  ['blue', 'chipBlue'],
  ['green', 'chipGreen'],
  ['yellow', 'chipYellow'],
  ['purple', 'chipPurple'],
  ['orange', 'chipOrange'],
  ['pink', 'chipPink'],
  ['cyan', 'chipCyan'],
] as const

test("an agent's name is a chip of the colour its definition sets, each of the eight", async ($, on) => {
  mock.clock(on)
  engine(on)
  files(on, Object.fromEntries(COLOURS.map(([colour]) => [`${PROJECT_AGENTS}/${colour}-agent.md`, definition(`${colour}-agent`, colour)])))

  for (const [colour, key] of COLOURS) {
    const type = `${colour}-agent`
    await spawnAs($, type, `tu-${colour}`)
    expect([colour, await nameLook($, type, `tu-${colour}`)]).toEqual([colour, chip(key)])

    const ui = await $.ui.mount(ROW_AS(`tu-${colour}`, type))
    // The rest of the row keeps its colours: the verb's, the text's.
    expect((await ui.find({ type: 'Text', text: /^Running Subagent$/ }))?.props.color).toBe(INK.text)
    expect((await ui.find({ type: 'Text', text: /Implement Task 1/ }))?.props.color).toBe(INK.text)
    await ui.unmount()
  }
})

test("an agent with no colour of its own keeps today's look: no color line, an unknown one, no file, an unreadable one, a built-in type", async ($, on) => {
  mock.clock(on)
  engine(on)
  files(on, {
    [`${PROJECT_AGENTS}/plain.md`]: definition('plain'),
    [`${PROJECT_AGENTS}/odd.md`]: definition('odd', 'magenta'),
    [`${PROJECT_AGENTS}/locked.md`]: new Error('EACCES'),
    [`${PROJECT_AGENTS}/loose.md`]: 'name: loose\ncolor: red\n', // no frontmatter: the lines are the prompt's
  })

  for (const type of ['plain', 'odd', 'locked', 'loose', 'missing', 'general-purpose', 'Explore']) {
    await spawnAs($, type, `tu-${type}`)
    expect([type, await nameLook($, type, `tu-${type}`)]).toEqual([type, PLAIN])
  }
})

test("an agent's definition is found by the name it gives, in the project's folder before the user's", async ($, on) => {
  mock.clock(on)
  engine(on)
  files(on, {
    // Claude Code names an agent by its frontmatter's `name`, whatever the file is called.
    [`${PROJECT_AGENTS}/reviewer.md`]: definition('code-reviewer', 'green'),
    [`${PROJECT_AGENTS}/shared.md`]: definition('shared', 'blue'),
    [`${USER_AGENTS}/shared.md`]: definition('shared', 'red'),
    [`${USER_AGENTS}/mine.md`]: definition('mine', '"orange"'),
  })

  const cases = [['code-reviewer', chip('chipGreen')], ['shared', chip('chipBlue')], ['mine', chip('chipOrange')]] as const

  for (const [type, look] of cases) {
    await spawnAs($, type, `tu-${type}`)
    expect([type, await nameLook($, type, `tu-${type}`)]).toEqual([type, look])
  }
})

test("a row the mod never saw spawn (as after a hot reload) reads no file while it draws, and takes its chip once the definition is read after", async ($, on) => {
  // #353: no file is read in a draw. The type's colour is looked up after the draw, and the row drawn again with it.
  const time = mock.clock(on)
  engine(on)
  const reads = files(on, { [`${PROJECT_AGENTS}/worker.md`]: definition('worker', 'cyan') })

  const running = await $.ui.mount(ROW('never-seen'))
  const stopped = await $.ui.mount(ROW('never-stopped', { isRunning: false }))
  expect(reads).toEqual([])
  expect(await line(running)).toBe('\uf0c0 Running Subagent → worker  Implement Task 1')
  expect(await line(stopped)).toBe('\uf0c0 Ran Subagent → worker  Implement Task 1')

  await time.advance(1)
  expect(reads).toEqual([`${PROJECT_AGENTS}/`, `${PROJECT_AGENTS}/worker.md`])

  for (const [ui, verb] of [[running, 'Running'], [stopped, 'Ran']] as const) {
    expect(await line(ui)).toBe(`\uf0c0 ${verb} Subagent →  worker   Implement Task 1`)
    expect((await ui.find({ type: 'Text', text: /^ worker $/ }))?.props).toMatchObject({ color: INK.chipText, backgroundColor: INK.chipCyan })
    expect((await ui.find({ type: 'Text', text: /Implement Task 1/ }))?.props.color).toBe(INK.text)
    await ui.unmount()
  }

  // Looked up once: a later draw of the type reads nothing more.
  const again = await $.ui.mount(ROW('never-again'))
  await time.advance(1)
  expect(reads).toHaveLength(2)
  await again.unmount()
})

/** The Texts of a row from its verb to its separator: each one's words, colour, fill and boldness. */
const looks = async (ui: { findAll: (q: { type: 'Text' }) => Promise<{ text: string; props: Record<string, unknown> }[]> }) =>
  (await ui.findAll({ type: 'Text' })).map(t => [t.text, t.props.color, t.props.backgroundColor, t.props.bold === true])

for (const background of [REFERENCE, '#f6f5f3']) {
  test(`on ${background} an agent's name is a chip, black on its colour's fill with a space each side, for a dark colour and a light one`, async ($, on) => {
    // #348 (the owner's Q152 to Q154): the same chip on a dark and a light terminal; the separator after it as before.
    // #395 (the owner's, revising Q158): the name black, as on the conversation's chips, the fill the conversation's.
    mock.clock(on)
    engine(on, {}, { status: 'completed' }, 'claude-sonnet-5-5', { TERMINAL_BACKGROUND: background })
    files(on, { [`${PROJECT_AGENTS}/blue.md`]: definition('blue-agent', 'blue'), [`${PROJECT_AGENTS}/yellow.md`]: definition('yellow-agent', 'yellow') })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
    const ink = palette(background)

    for (const [type, fill] of [['blue-agent', ink.chipBlue], ['yellow-agent', ink.chipYellow]] as const) {
      await spawnAs($, type, `tu-${type}`)

      const running = await $.ui.mount(ROW_AS(`tu-${type}`, type))
      // #363 (the owner's): a separator after the state word, a space each side, in the text colour, before the chip;
      // since #408 (the owner's) an arrow, U+2192, one cell where the colon was.
      expect(await line(running)).toBe(`\u{F0C0} Running Subagent →  ${type}  · \u{F06A9} Sonnet  Implement Task 1   0s · 0`)
      expect((await looks(running)).slice(1, 5)).toEqual([
        ['Running Subagent', ink.text, undefined, true],
        [' → ', ink.text, undefined, false],
        [` ${type} `, '#000000', fill, false],
        [' · ', ink.text, undefined, false],
      ])
      await running.unmount()

      // A row the mod never saw spawn (after a hot reload) draws the same chip, before its two-space separator.
      const unseen = await $.ui.mount(ROW_AS(`never-${type}`, type, { isRunning: false }))
      expect(await line(unseen)).toBe(`\u{F0C0} Ran Subagent →  ${type}   Implement Task 1`)
      expect((await looks(unseen)).slice(1)).toEqual([
        ['Ran Subagent', ink.text, undefined, true],
        [' → ', ink.text, undefined, false],
        [` ${type} `, '#000000', fill, false],
        ['  Implement Task 1', ink.text, undefined, false],
      ])
      await unseen.unmount()
    }
  })
}

test('an agent with no colour of its own, or any agent under NO_COLOR, has no chip: its name after the arrow, no padding', async ($, on) => {
  mock.clock(on)
  engine(on, {}, { status: 'completed' }, 'claude-sonnet-5-5', { NO_COLOR: '1' })
  files(on, { [`${PROJECT_AGENTS}/blue.md`]: definition('blue-agent', 'blue') })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  await spawnAs($, 'blue-agent', 'tu-blue')
  const ui = await $.ui.mount(ROW_AS('tu-blue', 'blue-agent'))
  expect(await line(ui)).toBe('\u{F0C0} Running Subagent → blue-agent · \u{F06A9} Sonnet  Implement Task 1   0s · 0')
  expect((await looks(ui)).filter(([, color, fill]) => color !== undefined || fill !== undefined)).toEqual([])
  await ui.unmount()

  // Finished (its row stopped running), the same arrow before the same plain name (#363, #408).
  const done = await $.ui.mount(ROW_AS('tu-blue', 'blue-agent', { isRunning: false }))
  expect(await line(done)).toBe('\u{F0C0} Ran Subagent → blue-agent · \u{F06A9} Sonnet  done   0s · 0')
  expect((await looks(done)).filter(([, color, fill]) => color !== undefined || fill !== undefined)).toEqual([])
  await done.unmount()
})

test('a row whose agent sets no colour draws its name in the text colour, after the arrow, with no padding', async ($, on) => {
  mock.clock(on)
  engine(on)
  files(on, { [`${PROJECT_AGENTS}/plain.md`]: definition('plain') })

  await spawnAs($, 'plain', 'tu-plain')
  const ui = await $.ui.mount(ROW_AS('tu-plain', 'plain'))
  expect(await line(ui)).toBe('\u{F0C0} Running Subagent → plain · \u{F06A9} Sonnet  Implement Task 1   0s · 0')
  expect((await looks(ui)).slice(1, 4)).toEqual([
    ['Running Subagent', INK.text, undefined, true],
    [' → plain', INK.text, undefined, false],
    [' · ', INK.text, undefined, false],
  ])
  await ui.unmount()
})

test('at 60 columns a chipped transcript row with no room for its activity drops it and its gap, and stays one line', async ($, on) => {
  // #408, the live check of 2026-12-19 (2.1.353): a chipper agent on Haiku at medium effort, 3s and 13k in. The icon's
  // 2, the head's 47 and the tail's 11 leave no room for the activity: drawn with its two-space gap the row was 62
  // cells, and the engine wrapped it over two lines. The activity drops whole, gap and all: the row is 60.
  const time = mock.clock(on)
  engine(on, { usage: { input_tokens: 10_000, output_tokens: 3_000 } }, { status: 'completed' }, 'claude-haiku-4-5')
  files(on, { [`${PROJECT_AGENTS}/chipper.md`]: definition('chipper', 'purple') })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const { agentId } = await spawnAs($, 'chipper', 'tu-chipper')
  for await (const _ of $.turn.step({ turnId: 'u1', index: 0, model: 'claude-haiku-4-5', effort: 'medium', messageCount: 1, agentId: agentId as string })) {
    // the chunks are the engine's; the hook reads the result
  }
  await time.advance(3000)

  const ui = await $.ui.mount({ ...ROW_AS('tu-chipper', 'chipper'), viewport: { columns: 60, rows: 30 } })
  expect(await line(ui)).toBe('\u{F0C0} Running Subagent →  chipper  · \u{F06A9} Haiku \u{F0E7} medium   3s · 13k')
  expect(cells(await line(ui))).toBe(60)
  await ui.unmount()
})

// `LONG`: the two rows are drawn again each second of the first minute, as a session draws them. They are off screen until
// the tenth, as drawing each second of those took 3 s on GitHub's Windows runner (Doofess/better-tui#116).
test('at 60 columns the live check\'s row stays one line as its time grows: the gap before the time narrows, then the name shortens', LONG, async ($, on) => {
  // #408, Q30 (the owner's, 2026-12-19): once the activity is gone, the three spaces before the time narrow to one,
  // then the agent's name shortens with `…`; the words, the chip's colour, the model, the effort, the time and the
  // tokens stay whole. The task list's row of the same agent, five cells shorter in its head, keeps a cut activity.
  const time = mock.clock(on)
  engine(on, { usage: { input_tokens: 10_000, output_tokens: 3_000 } }, { status: 'completed' }, 'claude-haiku-4-5')
  files(on, { [`${PROJECT_AGENTS}/chipper.md`]: definition('chipper', 'purple') })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const { agentId } = await spawnAs($, 'chipper', 'tu-chipper')
  for await (const _ of $.turn.step({ turnId: 'u1', index: 0, model: 'claude-haiku-4-5', effort: 'medium', messageCount: 1, agentId: agentId as string })) {
    // the chunks are the engine's; the hook reads the result
  }

  const mounted = async () =>
    [await $.ui.mount({ ...ROW_AS('tu-chipper', 'chipper'), viewport: { columns: 60, rows: 30 } }), await $.ui.mount(TASK(agentId as string, { type: 'chipper' }, 60))] as const
  let [row, task] = await mounted()
  const cases = [
    [9000, '\u{F0C0} Running Subagent →  chipper  · \u{F06A9} Haiku \u{F0E7} medium   9s · 13k', 'Subagent →  chipper  · \u{F06A9} Haiku \u{F0E7} medium  Impleme…   9s · 13k'],
    [3000, '\u{F0C0} Running Subagent →  chipper  · \u{F06A9} Haiku \u{F0E7} medium  12s · 13k', 'Subagent →  chipper  · \u{F06A9} Haiku \u{F0E7} medium  Implem…   12s · 13k'],
    [48_000, '\u{F0C0} Running Subagent →  chipp…  · \u{F06A9} Haiku \u{F0E7} medium 1m 0s · 13k', 'Subagent →  chipper  · \u{F06A9} Haiku \u{F0E7} medium  Impl…   1m 0s · 13k'],
    [540_000, '\u{F0C0} Running Subagent →  chip…  · \u{F06A9} Haiku \u{F0E7} medium 10m 0s · 13k', 'Subagent →  chipper  · \u{F06A9} Haiku \u{F0E7} medium  Imp…   10m 0s · 13k'],
  ] as const

  for (const [step, transcript, taskList] of cases) {
    if (step > 60_000) {
      await row.unmount()
      await task.unmount()
      await time.advance(step)
      ;[row, task] = await mounted()
    } else {
      await time.advance(step)
    }

    expect([await line(row), cells(await line(row))]).toEqual([transcript, 60])
    expect([await line(task), cells(await line(task))]).toEqual([taskList, 60])
  }

  // The shortened name keeps its chip, black on the agent's colour.
  expect((await row.find({ type: 'Text', text: /^ chip… $/ }))?.props).toMatchObject({ color: INK.chipText, backgroundColor: INK.chipPurple })
  await row.unmount()
  await task.unmount()
})

// A stopped `chipper` at 60 columns: how long it ran, its transcript row, and its task-list row. The task list's head
// (`Subagent →  chipper  · `, the robot, `Haiku`, the bolt, `medium`) is 39 cells, ` (stopped)` 10 and its tail 11
// (`1m 0s · 13k`) or 12, so at 60 the gap is one and the name gives up one cell, then two: its tokens stay.
const STOPPED = [
  [
    60_000,
    '\u{F0C0} Ran Subagent →  chipp…  · \u{F06A9} Haiku \u{F0E7} medium (stopped) 1m 0s',
    'Subagent →  chipp…  · \u{F06A9} Haiku \u{F0E7} medium (stopped) 1m 0s · 13k',
  ],
  [
    600_000,
    '\u{F0C0} Ran Subagent →  chip…  · \u{F06A9} Haiku \u{F0E7} medium (stopped) 10m 0s',
    'Subagent →  chip…  · \u{F06A9} Haiku \u{F0E7} medium (stopped) 10m 0s · 13k',
  ],
] as const

for (const [after, drawn] of STOPPED) {
  test(`at 60 columns a stopped row ${after / 1000}s in drops its tokens last, and its name takes the freed cells back`, async ($, on) => {
    // #408, Q31 (the owner's, 2026-12-19): ` (stopped)` takes ten cells, so with the activity gone, the gap at one
    // space and the name down to `…` the row is still 61 cells and more. Only then the token count drops with its
    // separator, and the name takes back the cells that frees, in the order it gave them up. The words, the chip, the
    // model, the effort and the time stay.
    const time = mock.clock(on)
    engine(on, { usage: { input_tokens: 10_000, output_tokens: 3_000 } }, { status: 'completed' }, 'claude-haiku-4-5')
    files(on, { [`${PROJECT_AGENTS}/chipper.md`]: definition('chipper', 'purple') })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

    const { agentId } = await spawnAs($, 'chipper', 'tu-chipper')
    for await (const _ of $.turn.step({ turnId: 'u1', index: 0, model: 'claude-haiku-4-5', effort: 'medium', messageCount: 1, agentId: agentId as string })) {
      // the chunks are the engine's; the hook reads the result
    }
    await time.advance(after)

    // A foreground row that stopped running is over, its time fixed where it stopped.
    const ui = await $.ui.mount({ ...ROW_AS('tu-chipper', 'chipper', { isRunning: false, isInterrupted: true }), viewport: { columns: 60, rows: 30 } })
    expect([await line(ui), cells(await line(ui))]).toEqual([drawn, 60])
    expect((await ui.find({ type: 'Text', text: /^ chipp?… $/ }))?.props).toMatchObject({ color: INK.chipText, backgroundColor: INK.chipPurple })
    await ui.unmount()
  })
}

for (const [after, drawn, taskRow] of STOPPED) {
  test(`at 60 columns a background agent stopped by TaskStop ${after / 1000}s in fits one line on its transcript row and in the task list`, async ($, on) => {
    // #424, by #408's order: the activity goes, the gap narrows to one, the name shortens, and on the transcript's row,
    // its head four cells longer, the tokens drop last.
    const time = mock.clock(on)
    engine(on, { usage: { input_tokens: 10_000, output_tokens: 3_000 } }, { status: 'completed' }, 'claude-haiku-4-5')
    files(on, { [`${PROJECT_AGENTS}/chipper.md`]: definition('chipper', 'purple') })
    taskStop(on)
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

    const { agentId } = await $.agent.spawn({ prompt: 'Do Task 1', description: 'Implement Task 1', subagentType: 'chipper', tool_use_id: 'tu-chipper', background: true } as never)
    for await (const _ of $.turn.step({ turnId: 'u1', index: 0, model: 'claude-haiku-4-5', effort: 'medium', messageCount: 1, agentId: agentId as string })) {
      // the chunks are the engine's; the hook reads the result
    }
    await time.advance(after)
    await stopTask($, agentId as string)
    await time.advance(5000)

    // A background agent's row stopped running at its launch, not by interruption.
    const row = await $.ui.mount({ ...ROW_AS('tu-chipper', 'chipper', { isRunning: false }), viewport: { columns: 60, rows: 30 } })
    expect([await line(row), cells(await line(row))]).toEqual([drawn, 60])
    await row.unmount()

    const task = await $.ui.mount(TASK(agentId as string, { type: 'chipper', status: 'killed', taskStatus: 'killed' }, 60))
    expect([await line(task), cells(await line(task))]).toEqual([taskRow, 60])
    expect((await task.find({ type: 'Text', text: /^ chipp?… $/ }))?.props).toMatchObject({ color: INK.chipText, backgroundColor: INK.chipPurple })
    await task.unmount()
  })
}

// A plugin loaded beside the mod: the kit raises `plugin.register` for it as the engine does for every plugin but one
// with a hooks module ordered before the mod (d.ts PluginRegisterInput, 2.1.346 at 11670: `name`, and its `root`
// folder, absolute, which the kit makes; agent-wiki shared/notes/claude-code/2026-12-14-plugin-register-roots.md).
test("a plugin's agent is found under the plugin's root, which plugin.register names", { plugins: [{ name: 'designer', register: () => {} }] }, async ($, on) => {
  mock.clock(on)
  engine(on)
  const tree: Record<string, string> = {}
  files(on, tree)
  on('plugin.register', (_, e) => {
    if (e.name === 'designer') {
      // An agent type is `<plugin>:<agent>`, each folder on the way between joined by `:` (PluginProvides.agents).
      const root = faked(e.root)
      tree[`${root}/agents/design-critic.md`] = definition('design-critic', 'pink')
      tree[`${root}/agents/review/deep.md`] = definition('deep', 'purple')
    }

    return { allow: true }
  })

  const cases = [['designer:design-critic', chip('chipPink')], ['designer:review:deep', chip('chipPurple')], ['other:design-critic', PLAIN]] as const

  for (const [type, look] of cases) {
    await spawnAs($, type, `tu-${type}`)
    expect([type, await nameLook($, type, `tu-${type}`)]).toEqual([type, look])
  }
})

// `LONG`: 40 agents spawn, and each has its own row drawn.
test('each definition is read once a session, however many agents of its type spawn and draw', LONG, async ($, on) => {
  const time = mock.clock(on)
  engine(on)
  const reads = files(on, {
    [`${PROJECT_AGENTS}/worker.md`]: definition('worker', 'red'),
    [`${PROJECT_AGENTS}/helper.md`]: definition('helper'),
    [`${USER_AGENTS}/mine.md`]: definition('mine', 'blue'),
  })

  for (let i = 0; i < 10; i++) {
    for (const type of ['worker', 'helper', 'mine', 'general-purpose']) {
      await spawnAs($, type, `tu-${type}-${i}`)
      await nameLook($, type, `tu-${type}-${i}`)
      await time.advance(1000)
    }
  }

  // Each folder listed once, each file in it read once: the user's folder is reached for `mine` and the built-in type.
  const counts: Record<string, number> = {}
  for (const path of reads) {
    counts[path] = (counts[path] ?? 0) + 1
  }

  expect(counts).toEqual({
    [`${PROJECT_AGENTS}/`]: 1,
    [`${PROJECT_AGENTS}/worker.md`]: 1,
    [`${PROJECT_AGENTS}/helper.md`]: 1,
    [`${USER_AGENTS}/`]: 1,
    [`${USER_AGENTS}/mine.md`]: 1,
  })
})

/**
 * An agent's row in the task list as the engine asks for it (d.ts 2.1.348, `AgentRow: AgentInfo & { rowIds, columns?,
 * body?, isHidden }` at 16150; AgentInfo at 193; `requestId` the agent's `id`, d.ts 16117): the body `columns` wide.
 */
const TASK = (id: string, info: object = {}, columns = 100) => ({
  plugin: 'better-tui',
  surface: 'terminal' as const,
  component: 'AgentRow' as const,
  requestId: id,
  props: {
    id,
    description: 'Implement Task 1',
    type: 'worker',
    status: 'running' as const,
    kind: 'local_agent' as const,
    taskStatus: 'running' as const,
    label: 'Implement Task 1',
    startTime: 0,
    cwd: 'C:/dev',
    tokenCount: 0,
    tokenSamples: [0],
    hasRow: true,
    rowIds: [id],
    columns,
    isHidden: false,
    ...info,
  },
})

/** The cells a row's words take, by code point: a Nerd Font icon is one cell. */
const cells = (text: string) => [...text].length

test("a running agent's task-list row: Subagent, name, model, effort, activity, and time and tokens at the right edge", async ($, on) => {
  const time = mock.clock(on)
  engine(on, { toolUses: [{ name: 'Grep', input: { pattern: 'cwd', path: 'reference.md' } }] })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const { agentId } = await spawn($, true)
  await step($, agentId as string)
  await time.advance(48_000)

  const ui = await $.ui.mount(TASK(agentId as string))
  const text = await line(ui)
  // The engine's bullet stands before the body, so the row has no icon of its own; the right column ends at the edge.
  // The head is `Subagent →` alone, running or finished (#369, #408, the owner's), where the transcript's says
  // `Running Subagent →`.
  expect(text).toMatch(/^Subagent → worker · \u{F06A9} Sonnet \u{F0E7} high {2}Searching cwd in reference\.md +48s · 72k$/u)
  expect(cells(text)).toBe(100)

  // `Subagent` in the text colour, as the arrow after it (#369) and the transcript's `Running Subagent`.
  const head = await ui.find({ type: 'Text', text: /^Subagent$/ })
  expect(head?.props).toMatchObject({ color: INK.text, bold: true })
  // An agent whose definition sets no colour has no chip: its name in the text colour after the arrow.
  expect((await looks(ui)).slice(1, 2)).toEqual([[' → worker', INK.text, undefined, false]])
  expect((await ui.find({ type: 'Text', text: /Sonnet/ }))?.props.color).toBe(INK.ide)
  expect((await ui.find({ type: 'Text', text: /^high$/ }))?.props.color).toBe(INK.error)
  expect((await ui.find({ type: 'Text', text: /48s · 72k$/ }))?.props.color).toBe(INK.text)

  // It runs: the time moves on, the column stays at the edge.
  await time.advance(12_000)
  expect(await line(ui)).toMatch(/ 1m 0s · 72k$/)
  expect(cells(await line(ui))).toBe(100)
  await ui.unmount()

  // A narrow body cuts the activity, never the right column: 60 less the head's 35 cells (the arrow's two spaces among them),
  // the gaps' 2 and 3 and the column's 11 leaves the activity 9.
  const narrow = await $.ui.mount(TASK(agentId as string, {}, 60))
  expect(await line(narrow)).toMatch(/^Subagent → worker · \u{F06A9} Sonnet \u{F0E7} high {2}Searchin… {3}1m 0s · 72k$/u)
  expect(cells(await line(narrow))).toBe(60)
  await narrow.unmount()
})

for (const background of [REFERENCE, '#f6f5f3']) {
  test(`on ${background} a coloured agent's task-list row: Subagent in the text colour, its chip, then done, its time fixed`, async ($, on) => {
    const time = mock.clock(on)
    engine(on, {}, { status: 'completed' }, 'claude-sonnet-5-5', { TERMINAL_BACKGROUND: background })
    const reads = files(on, { [`${PROJECT_AGENTS}/blue.md`]: definition('blue-agent', 'blue') })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
    const ink = palette(background)

    const { agentId } = await $.agent.spawn({ prompt: 'Do Task 1', description: 'Implement Task 1', subagentType: 'blue-agent', tool_use_id: TU, background: true } as never)
    await step($, agentId as string)
    await time.advance(48_000)

    // Running, it wears its chip too.
    const running = await $.ui.mount(TASK(agentId as string, { type: 'blue-agent' }))
    // `Subagent →` in the text colour, white on dark and dark on light (#369), running and finished alike.
    expect(await line(running)).toMatch(/^Subagent → {2}blue-agent {2}· \u{F06A9} Sonnet \u{F0E7} high {2}Implement Task 1 +48s · 72k$/u)
    expect((await looks(running)).slice(0, 3)).toEqual([
      ['Subagent', ink.text, undefined, true],
      [' → ', ink.text, undefined, false],
      [' blue-agent ', ink.chipText, ink.chipBlue, false],
    ])
    await running.unmount()

    await finish($, agentId as string)
    await time.advance(30_000)

    // The spawn read the definition; the draw reads nothing.
    expect(reads).toContain(`${PROJECT_AGENTS}/blue.md`)
    reads.length = 0
    const ui = await $.ui.mount(TASK(agentId as string, { type: 'blue-agent', status: 'completed', taskStatus: 'completed' }))
    expect(reads).toEqual([])
    const text = await line(ui)
    expect(text).toMatch(/^Subagent → {2}blue-agent {2}· \u{F06A9} Sonnet \u{F0E7} high {2}done +48s · 72k$/u)
    expect(cells(text)).toBe(100)
    expect((await looks(ui)).slice(0, 4)).toEqual([
      ['Subagent', ink.text, undefined, true],
      [' → ', ink.text, undefined, false],
      [' blue-agent ', ink.chipText, ink.chipBlue, false],
      [' · ', ink.text, undefined, false],
    ])

    // Every colour is one of the palette's.
    const own = new Set<unknown>(Object.values(ink))
    expect((await looks(ui)).flatMap(([, color, fill]) => [color, fill]).filter(c => c !== undefined && !own.has(c))).toEqual([])
    await ui.unmount()
  })
}

// The rows' icons with a Nerd Font and with none (Doofess/better-tui#34): each Symbol icon at its Nerd Font icon's place
// and in its colour, none under NO_COLOR. The model's and the effort's are the status bar's.
for (const [name, env, { icon, robot, bolt }, ink] of [
  ['with a Nerd Font', { BETTER_TUI_NERD_FONT: '1' }, { icon: '\u{F0C0}', robot: '\u{F06A9}', bolt: '\u{F0E7}' }, INK],
  ['with no Nerd Font', { BETTER_TUI_NERD_FONT: '0' }, { icon: '⬢', robot: '✻', bolt: '↯' }, INK],
  ['with no Nerd Font on a light background', { BETTER_TUI_NERD_FONT: '0', TERMINAL_BACKGROUND: '#f6f5f3' }, { icon: '⬢', robot: '✻', bolt: '↯' }, palette('#f6f5f3')],
  ['with no Nerd Font under NO_COLOR', { BETTER_TUI_NERD_FONT: '0', NO_COLOR: '1' }, { icon: '⬢', robot: '✻', bolt: '↯' }, undefined],
] as const) {
  // Fable's icon takes its name's first gold, the word's colour; any other model's its family's mark (#467).
  for (const [model, letter, colour] of [
    ['claude-sonnet-5-5', 'Sonnet', ink?.ideMark],
    ['claude-fable-5-1', 'F', ink?.fableGold1],
  ] as const) {
    test(`${name} an agent row draws the model's icon and one space before ${model}, in its colour, in the conversation and the task list`, async ($, on) => {
      mock.clock(on)
      engine(on, {}, { status: 'completed' }, model, env)
      on('session.start', (_, e) => ({ cwd: e.cwd }))
      await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
      const { agentId } = await spawn($, true)

      for (const target of [ROW(TU), TASK(agentId as string)]) {
        const ui = await $.ui.mount(target)
        const runs = await looks(ui)
        const at = runs.findIndex(([text]) => text === letter)
        expect([target.component, runs.slice(at - 2, at)]).toEqual([
          target.component,
          [
            [' · ', ink?.text, undefined, false],
            [`${robot} `, colour, undefined, false],
          ],
        ])
        await ui.unmount()
      }
    })
  }

  test(`${name} an agent row with no model known draws no model's icon, in the conversation and the task list`, async ($, on) => {
    mock.clock(on)
    engine(on, {}, { status: 'completed' }, 'claude-sonnet-5-5', env)
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

    // Neither row's agent was seen to spawn, and the task list's props name no model (d.ts AgentInfo.model is optional).
    for (const [target, head] of [
      [ROW('unseen'), `${icon} Running Subagent → worker  Implement Task 1`],
      [TASK('unseen'), 'Subagent → worker  Implement Task 1'],
    ] as const) {
      const ui = await $.ui.mount(target)
      expect(await line(ui)).toStartWith(head)
      await ui.unmount()
    }
  })

  test(`${name} an agent row draws the effort's icon before its effort, in the level's colour, and none without one, in the conversation and the task list`, async ($, on) => {
    const time = mock.clock(on)
    engine(on, {}, { status: 'completed' }, 'claude-sonnet-5-5', env)
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

    // The task list's row has no subagent icon in either set: Claude Code's bullet stands before it.
    const { agentId } = await spawn($, true)
    // A background call's row stops running at launch, its agent later ('a background agent stays running while its row is not').
    const rows = (verb: 'Running' | 'Ran', status: 'running' | 'completed') =>
      [
        [ROW(TU, { isRunning: false }), `${icon} ${verb} Subagent → worker · ${robot} Sonnet`],
        [TASK(agentId as string, { status, taskStatus: status }), `Subagent → worker · ${robot} Sonnet`],
      ] as const

    // No request has gone out yet, so the mod knows no effort.
    for (const [target, head] of rows('Running', 'running')) {
      const ui = await $.ui.mount(target)
      expect(await line(ui)).toStartWith(`${head}  Implement Task 1`)
      await ui.unmount()
    }

    await step($, agentId as string)
    await time.advance(48_000)

    const withEffort = async (drawn: ReturnType<typeof rows>) => {
      for (const [target, head] of drawn) {
        const ui = await $.ui.mount(target)
        expect(await line(ui)).toStartWith(`${head} ${bolt} high  `)
        const runs = await looks(ui)
        const at = runs.findIndex(([text]) => text === 'high')
        expect([head, runs.slice(at - 1, at + 1)]).toEqual([
          head,
          [
            [` ${bolt} `, ink?.errorMark, undefined, false],
            ['high', ink?.error, undefined, false],
          ],
        ])
        // Under NO_COLOR nothing on the row has a colour.
        expect([head, runs.some(([, color, fill]) => color !== undefined || fill !== undefined)]).toEqual([head, ink !== undefined])
        await ui.unmount()
      }
    }

    await withEffort(rows('Running', 'running'))
    await finish($, agentId as string)
    await withEffort(rows('Ran', 'completed'))
  })

  test(`${name} the conversation's agent row starts with the subagent's icon and one space, running, finished, failed, stopped or never seen`, async ($, on) => {
    const time = mock.clock(on)
    engine(on, {}, { status: 'completed' }, 'claude-sonnet-5-5', env)
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

    const starts = async (target: ReturnType<typeof ROW>, head: string) => {
      const ui = await $.ui.mount(target)
      expect(await line(ui)).toStartWith(`${icon} ${head} → worker`)
      expect((await looks(ui))[0]).toEqual([`${icon} `, ink?.text, undefined, false])
      await ui.unmount()
    }

    const { agentId } = await spawn($)
    await starts(ROW(TU), 'Running Subagent')
    await starts(ROW('unseen'), 'Running Subagent')
    await time.advance(48_000)
    await finish($, agentId as string)
    await starts(ROW(TU, { isRunning: false }), 'Ran Subagent')
    await starts(ROW(TU, { isRunning: false, isErrored: true }), 'Ran Subagent')
    await starts(ROW(TU, { isRunning: false, isInterrupted: true }), 'Ran Subagent')
    await starts(ROW('unseen', { isRunning: false }), 'Ran Subagent')
  })
}

// Linux's own set (Doofess/better-tui#35): ◆ (U+25C6) for the subagent, and two cells after every icon.
test('with no Nerd Font on Linux an agent row draws ◆ and two cells after each icon, which its cuts count, in the conversation and the task list', async ($, on) => {
  const time = mock.clock(on)
  engine(on, {}, { status: 'completed' }, 'claude-sonnet-5-5', { BETTER_TUI_NERD_FONT: '0' })
  runsOn(on, () => 'linux')
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const { agentId } = await spawn($, true)
  await step($, agentId as string)
  await time.advance(48_000)

  // The conversation's head takes 48 cells, its three icons' six among them, the gaps 5 and the figures 9: at 70 the
  // activity keeps 8. The task list's takes 37 (no `◆  ` and no `Running `): at 60 the activity keeps 9.
  for (const [target, row] of [
    [ROW(TU, { isRunning: false }), '◆  Running Subagent → worker · ✻  Sonnet ↯  high  Implement Task 1   48s · 72k'],
    [ROW(TU, { isRunning: false }, { viewport: { columns: 70, rows: 30 } }), '◆  Running Subagent → worker · ✻  Sonnet ↯  high  Impleme…   48s · 72k'],
    [TASK(agentId as string, {}, 60), 'Subagent → worker · ✻  Sonnet ↯  high  Implemen…   48s · 72k'],
  ] as const) {
    const ui = await $.ui.mount(target)
    expect(await line(ui)).toBe(row)
    await ui.unmount()
  }

  // The colours are the Nerd Font icons' own, as in the base set.
  const ui = await $.ui.mount(ROW(TU, { isRunning: false }))
  const colourOf = Object.fromEntries((await looks(ui)).map(([text, colour]) => [text, colour]))
  expect([colourOf['◆  '], colourOf['✻  '], colourOf[' ↯  ']]).toEqual([INK.text, INK.ideMark, INK.errorMark])
  await ui.unmount()
})

test("in VS Code's terminal on Windows with no Nerd Font an agent's rows have two cells after each icon and still end at their columns", async ($, on) => {
  const time = mock.clock(on)
  engine(on, {}, { status: 'completed' }, 'claude-sonnet-5-5', IN_VSCODE)
  runsOn(on)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const { agentId } = await spawn($, true)
  await step($, agentId as string)
  await time.advance(48_000)

  // Doofess/better-tui#36: ☗ (U+2617) for ⬢, in the conversation's row alone. Both rows are 64 cells, the activity cut.
  for (const [target, row] of [
    [ROW(TU, {}, { viewport: { columns: 64, rows: 20 } }), '☗  Running Subagent → worker · ✻  Sonnet ↯  high  I…   48s · 72k'],
    [TASK(agentId as string, {}, 64), 'Subagent → worker · ✻  Sonnet ↯  high  Implement Ta…   48s · 72k'],
  ] as const) {
    const ui = await $.ui.mount(target)
    expect(await line(ui)).toBe(row)
    await ui.unmount()
  }
})

test('an agent the mod never saw spawn (as after a hot reload) is drawn from its props, and the draw reads no file', async ($, on) => {
  const time = mock.clock(on)
  engine(on)
  const reads = files(on, { [`${PROJECT_AGENTS}/blue.md`]: definition('blue-agent', 'blue') })
  await time.advance(65_000)

  // The props as AgentInfo gives them: the model, the effort set for it, a label of a model's text over lines, tokens.
  const running = await $.ui.mount(
    TASK('never-seen', { type: 'blue-agent', model: 'claude-opus-5-5', effort: 'xhigh', label: 'Reading the spec\nthen the tests', tokenCount: 13_800, startTime: 5_000 }),
  )
  // BETTER_TUI_NERD_FONT says the font has the icons (an env read, no file): the robot and the bolt.
  expect(await line(running)).toMatch(/^Subagent → blue-agent · \u{F06A9} Opus \u{F0E7} xhigh {2}Reading the spec +1m 0s · 14k$/u)
  expect(cells(await line(running))).toBe(100)
  await running.unmount()

  // Finished, its end is not in the props: the right column holds the tokens alone. An effort may be a number.
  const done = await $.ui.mount(TASK('never-seen', { taskStatus: 'completed', status: 'completed', model: 'claude-opus-5-5', effort: 7, tokenCount: 950 }))
  expect(await line(done)).toMatch(/^Subagent → worker · \u{F06A9} Opus \u{F0E7} 7 {2}done +950$/u)
  expect(cells(await line(done))).toBe(100)
  await done.unmount()

  // No colour was looked up for the type, and the draw looks none up: no chip, no file read, no folder listed.
  expect(reads).toEqual([])
})

test("a stopped agent's task-list row reads (stopped) after its activity, in the text colour, its right column at the edge", async ($, on) => {
  // #424 (the owner's Q38): as its transcript row. The engine asks again with the new taskStatus (d.ts 2.1.352,
  // AgentRow: "with a new `status` or `taskStatus`"), `killed` for a stopped one (AgentInfo.taskStatus at 264).
  const time = mock.clock(on)
  engine(on)
  taskStop(on)

  const { agentId } = await spawn($, true)
  await step($, agentId as string)
  await time.advance(48_000)
  await stopTask($, agentId as string)
  await time.advance(10_000)

  const ui = await $.ui.mount(TASK(agentId as string, { status: 'killed', taskStatus: 'killed' }))
  const text = await line(ui)
  expect(text).toMatch(/^Subagent → worker · \u{F06A9} Sonnet \u{F0E7} high {2}done \(stopped\) +48s · 72k$/u)
  expect(cells(text)).toBe(100)
  expect((await ui.find({ type: 'Text', text: /stopped/ }))?.props.color).toBe(INK.text)
  await ui.unmount()

  // One that completed reads done alone.
  const done = await $.ui.mount(TASK('never-seen', { status: 'completed', taskStatus: 'completed', tokenCount: 950 }))
  expect(await line(done)).toMatch(/^Subagent → worker {2}done +950$/)
  await done.unmount()
})

test('a stopped agent the mod never saw spawn (as after a hot reload) reads (stopped) from its taskStatus', async ($, on) => {
  const time = mock.clock(on)
  engine(on)
  await time.advance(65_000)

  const ui = await $.ui.mount(TASK('never-seen', { status: 'killed', taskStatus: 'killed', model: 'claude-opus-5-5', effort: 'xhigh', tokenCount: 950 }))
  expect(await line(ui)).toMatch(/^Subagent → worker · \u{F06A9} Opus \u{F0E7} xhigh {2}done \(stopped\) +950$/u)
  expect(cells(await line(ui))).toBe(100)
  await ui.unmount()
})

test('a known agent whose stop the mod missed reads (stopped) from its taskStatus', async ($, on) => {
  // The turn's end found it gone from the list (d.ts 2.1.353, `'agent.list': AgentInfo[]`), so the mod ended it as
  // done; the engine then asks for its task-list row with taskStatus `killed` (d.ts 2.1.353 at 264, AgentInfo.taskStatus;
  // at 16197, AgentRow: "with a new `status` or `taskStatus`"): the task's own word says it was stopped.
  const time = mock.clock(on)
  engine(on)
  on('agent.list', () => ({ value: [] }) as never)
  on('classic.Stop', () => ({}))

  const { agentId } = await spawn($, true)
  await time.advance(2000)
  await $.classic.Stop({ stop_hook_active: false } as never)
  await time.advance(10_000)

  const ui = await $.ui.mount(TASK(agentId as string, { status: 'killed', taskStatus: 'killed' }))
  expect(await line(ui)).toMatch(/^Subagent → worker · \u{F06A9} Sonnet {2}done \(stopped\) +2s · 0$/u)
  expect(cells(await line(ui))).toBe(100)
  await ui.unmount()
})

test('a running agent the task list asks for as killed is over there, its time fixed at that ask', async ($, on) => {
  // Stopped before any word of it reached the mod (no TaskStop result, its aborted run's end still to come): the engine
  // asks for its row with taskStatus `killed` (d.ts 2.1.353 at 264, AgentInfo.taskStatus; at 16197, AgentRow: "with a
  // new `status` or `taskStatus`"). It reads done and (stopped), its time no longer running, on both its rows.
  const time = mock.clock(on)
  engine(on)

  const { agentId } = await spawn($, true)
  await step($, agentId as string)
  await time.advance(5000)

  const ui = await $.ui.mount(TASK(agentId as string, { status: 'killed', taskStatus: 'killed' }))
  await time.advance(10_000)
  expect(await line(ui)).toMatch(/^Subagent → worker · \u{F06A9} Sonnet \u{F0E7} high {2}done \(stopped\) +5s · 72k$/u)
  await ui.unmount()

  const row = await $.ui.mount(ROW(TU, { isRunning: false }))
  expect(await line(row)).toMatch(/^\u{F0C0} Ran Subagent → worker .* done \(stopped\) {3}5s · /u)
  await row.unmount()
})

test('a task-list row with no room for its activity drops it and its gap, its right column still at the edge', async ($, on) => {
  // #408: as the transcript's row. A 55-cell body less the head's 41, the right column's 11 and its gap's 3 leaves
  // nothing for the activity: drawn with its two-space gap the row was 57 cells, wider than its body.
  const time = mock.clock(on)
  engine(on)
  await time.advance(65_000)

  const ui = await $.ui.mount(TASK('never-seen', { type: 'code-reviewer', model: 'claude-opus-5-5', effort: 'xhigh', label: 'Reading the spec', tokenCount: 13_800, startTime: 5_000 }, 55))
  expect(await line(ui)).toBe('Subagent → code-reviewer · \u{F06A9} Opus \u{F0E7} xhigh   1m 0s · 14k')
  expect(cells(await line(ui))).toBe(55)
  await ui.unmount()
})

test('at 60 columns a task-list row with no room for its activity narrows the gap before its time, then shortens the name', async ($, on) => {
  // #408, Q30 (the owner's, 2026-12-19), as on the transcript's row: a head of 51 cells leaves a 60-cell body 1 for
  // the gap before the time at 5s, and less than none from 1m 0s, where the name gives up what the gap of one lacks.
  const time = mock.clock(on)
  engine(on)
  await time.advance(65_000)
  const info = { type: 'implementation-reviewer', model: 'claude-opus-5-5', effort: 'xhigh', label: 'Reading the spec', tokenCount: 13_800 }
  const drawn = async (startTime: number) => {
    const ui = await $.ui.mount(TASK('never-seen', { ...info, startTime }, 60))
    const text = await line(ui)
    await ui.unmount()

    return [text, cells(text)]
  }

  expect(await drawn(60_000)).toEqual(['Subagent → implementation-reviewer · \u{F06A9} Opus \u{F0E7} xhigh 5s · 14k', 60])
  expect(await drawn(5_000)).toEqual(['Subagent → implementation-revi… · \u{F06A9} Opus \u{F0E7} xhigh 1m 0s · 14k', 60])
  await time.advance(540_000)
  expect(await drawn(5_000)).toEqual(['Subagent → implementation-rev… · \u{F06A9} Opus \u{F0E7} xhigh 10m 0s · 14k', 60])
})

test("under NO_COLOR a coloured agent's task-list row reads `Subagent → <name>`, no colour and no chip, as its transcript row", async ($, on) => {
  mock.clock(on)
  engine(on, {}, { status: 'completed' }, 'claude-sonnet-5-5', { NO_COLOR: '1' })
  files(on, { [`${PROJECT_AGENTS}/blue.md`]: definition('blue-agent', 'blue') })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const { agentId } = await $.agent.spawn({ prompt: 'Do Task 1', description: 'Implement Task 1', subagentType: 'blue-agent', tool_use_id: TU, background: true } as never)
  const ui = await $.ui.mount(TASK(agentId as string, { type: 'blue-agent' }))
  expect(await line(ui)).toMatch(/^Subagent → blue-agent · \u{F06A9} Sonnet {2}Implement Task 1 +0s · 0$/u)
  expect((await looks(ui)).filter(([, color, fill]) => color !== undefined || fill !== undefined)).toEqual([])
  await ui.unmount()
})

test("a nested agent's row ends two cells short of the top-level body for each level, its connector taking them", async ($, on) => {
  mock.clock(on)
  mock.env(on, ICONS)
  on('session.cwd', () => ({ value: 'C:/dev' }))
  // Each spawn its own id, so an agent's parent can be one the mod knows.
  on('agent.spawn', (_, e) => ({ model: 'claude-sonnet-5-5', agentId: `id-${e.tool_use_id}` }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  // A spawn inside an agent's loop names it as `parentAgentId` (d.ts 2.1.348 at 196 and 667); its AgentRow as
  // `parentId` (at 236). `columns` is a top-level row's body: "a nested row's connector takes two a level of them" (16157-16159).
  const outer = await $.agent.spawn({ prompt: 'p', description: 'Outer', subagentType: 'worker', tool_use_id: 'o', background: true } as never)
  const inner = await $.agent.spawn({ prompt: 'p', description: 'Inner', subagentType: 'worker', tool_use_id: 'i', background: true, parentAgentId: outer.agentId } as never)

  const width = async (id: string, parentId?: string) => {
    const ui = await $.ui.mount(TASK(id, parentId === undefined ? {} : { parentId }))
    const text = await line(ui)
    await ui.unmount()

    return [text.endsWith(' 0s · 0'), cells(text)]
  }

  expect(await width(outer.agentId as string)).toEqual([true, 100])
  expect(await width(inner.agentId as string, outer.agentId)).toEqual([true, 98])
  // Its parent's own parent, as the mod saw it spawn: two levels in.
  const deepest = await $.agent.spawn({ prompt: 'p', description: 'Deepest', subagentType: 'worker', tool_use_id: 'd', background: true, parentAgentId: inner.agentId } as never)
  expect(await width(deepest.agentId as string, inner.agentId)).toEqual([true, 96])
  // A parent the mod never saw: one level, as far as it knows.
  expect(await width('never-seen', 'unknown-parent')).toEqual([true, 98])
})

test('a task-list row nested ten levels in at 60 columns drops its tokens last, and its name takes the freed cells back', async ($, on) => {
  // #408, Q31 (the owner's, 2026-12-19), as on the transcript's row: ten levels of connector leave a 60-column body 40
  // cells, too few for a 51-cell head and its time and tokens once the activity is gone, the gap at one space and the
  // name down to `…`. The token count drops with its separator; the name takes back what that frees.
  const time = mock.clock(on)
  mock.env(on, ICONS)
  on('session.cwd', () => ({ value: 'C:/dev' }))
  // Each spawn its own id, so each agent's parent is one the mod knows (d.ts 2.1.348, `parentAgentId` at 196 and 667).
  on('agent.spawn', (_, e) => ({ model: 'claude-sonnet-5-5', agentId: `id-${e.tool_use_id}` }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  let parent: string | undefined

  for (let level = 0; level < 10; level++) {
    const spawned = await $.agent.spawn({ prompt: 'p', description: 'd', subagentType: 'worker', tool_use_id: `o${level}`, background: true, ...(parent === undefined ? {} : { parentAgentId: parent }) } as never)
    parent = spawned.agentId as string
  }

  await time.advance(65_000)
  const info = { parentId: parent, type: 'implementation-reviewer', model: 'claude-opus-5-5', effort: 'xhigh', label: 'Reading the spec', tokenCount: 13_800, startTime: 5_000 }
  const drawn = async () => {
    const ui = await $.ui.mount(TASK('never-seen', info, 60))
    const text = await line(ui)
    await ui.unmount()

    return [text, cells(text)]
  }

  expect(await drawn()).toEqual(['Subagent → imple… · \u{F06A9} Opus \u{F0E7} xhigh 1m 0s', 40])
  await time.advance(540_000)
  expect(await drawn()).toEqual(['Subagent → impl… · \u{F06A9} Opus \u{F0E7} xhigh 10m 0s', 40])
})

test("the engine keeps a hidden row, one its person's settings draw, a teammate's, and every other surface's", async ($, on) => {
  mock.clock(on)
  engine(on)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const { agentId } = await spawn($, true)

  const drawn = async (mount: Parameters<typeof $.ui.mount>[0]) => {
    const ui = await $.ui.mount(mount)
    const text = await line(ui)
    await ui.unmount()

    return text
  }

  expect(await drawn(TASK(agentId as string))).toMatch(/^Subagent → worker /)
  // d.ts AgentRow: `isHidden` leaves the row out; `body` "arrives set where the person's settings already draw the
  // row"; a teammate (`kind`) is `running` between its turns; the desktop draws one line of its own.
  expect(await drawn(TASK(agentId as string, { isHidden: true }))).toBe('engine')
  expect(await drawn(TASK(agentId as string, { body: 'their own words' }))).toBe('engine')
  expect(await drawn(TASK('t1', { kind: 'in_process_teammate', type: 'teammate', teammateId: 'ann@team' }))).toBe('engine')
  expect(await drawn({ ...TASK(agentId as string), surface: 'desktop' })).toBe('engine')
})

test("the row is the body alone: no bullet, connector or pointer of the engine's, and no `main` row", async ($, on) => {
  mock.clock(on)
  engine(on)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const { agentId } = await spawn($, true)

  // The engine draws `○`/`●`, the connector and the pointer before the body, and raises no AgentRow for `main` (d.ts
  // 2.1.348 at 16121-16126): the mod's tree starts at its head, `Subagent`.
  const ui = await $.ui.mount(TASK(agentId as string, { rowIds: ['main', agentId] }))
  const text = await line(ui)
  expect(text).toMatch(/^Subagent /)
  expect(text).not.toMatch(/[○●◯⎿├└│❯›]|\bmain\b/u)
  await ui.unmount()
})

test('past a thousand agent types, the lookups after the draws end: a refill of a dropped type redraws no row', { plugins: [{ name: 'many', register: () => {} }], timeoutMs: 60_000 }, async ($, on) => {
  // The rows' redraws, counted as the bumps that set them off (agentTick and agentChange, d.ts `state.set`).
  const bumps: string[] = []
  on('*', (_, e, next) => {
    if (next.is('state.set', e) && (e.key === 'agentTick' || e.key === 'agentChange')) {
      bumps.push(e.key)
    }

    return next(e as never)
  })
  const time = mock.clock(on)
  engine(on)
  const tree: Record<string, string> = {}
  const reads = files(on, tree)
  let root = ''
  on('plugin.register', (_, e) => {
    if (e.name === 'many') {
      root = faked(e.root)
    }

    return { allow: true }
  })

  await spawnAs($, 'general-purpose', 'tu-first')
  const type = (i: number) => `many:a${i}`
  const TYPES = 1003

  for (let i = 0; i < TYPES; i++) {
    tree[`${root}/agents/a${i}.md`] = definition(`a${i}`, 'green')
    await spawnAs($, type(i), `tu-${i}`)
  }

  // The rows of the oldest types on screen. The three oldest dropped out of the thousand kept, so their rows' draws look
  // them up after; each refill drops the next oldest kept, a3 to a5, whose rows are on screen too. A refill that redrew
  // every row would drop one more on screen each time, for ever with every type's row there; a dozen show the first of it.
  const rows = []

  for (let i = 0; i < 12; i++) {
    rows.push(await $.ui.mount(ROW_AS(`tu-${i}`, type(i))))
  }

  const settled = async () => {
    const before = [reads.length, bumps.length]
    await time.advance(1)
    return [reads.length - (before[0] as number), bumps.length - (before[1] as number)]
  }

  // The lookups refill the three dropped types, dropping a3 to a5, and redraw no row, so no row asks again: three reads,
  // no redraw, then nothing more.
  expect(await settled()).toEqual([3, 0])
  expect(await settled()).toEqual([0, 0])
  expect(await settled()).toEqual([0, 0])

  for (const ui of rows) {
    await ui.unmount()
  }
})

test('past a thousand agent types only the newest thousand keep their colour: an older one is read again', { plugins: [{ name: 'many', register: () => {} }], timeoutMs: 60_000 }, async ($, on) => {
  const time = mock.clock(on)
  engine(on)
  const tree: Record<string, string> = {}
  const reads = files(on, tree)
  let root = ''
  on('plugin.register', (_, e) => {
    if (e.name === 'many') {
      root = faked(e.root)
    }

    return { allow: true }
  })

  // The kit loads the plugins at the test's first call on `$`, raising their plugin.register.
  await spawnAs($, 'general-purpose', 'tu-first')
  expect(root).not.toBe('')

  // A plugin's agent is read alone, by its path under the root: one read for each type looked up.
  const type = (i: number) => `many:a${i}`
  const read = (i: number) => reads.filter(path => path === `${root}/agents/a${i}.md`).length

  for (let i = 0; i <= 1000; i++) {
    tree[`${root}/agents/a${i}.md`] = definition(`a${i}`, 'green')
    await spawnAs($, type(i), `tu-${i}`)
  }

  expect([read(0), read(1000)]).toEqual([1, 1])

  // a1000 is among the newest thousand: kept. a0 dropped out as a1000 came: its row's draw reads no file (#353), so it
  // draws the name plain; a0 is read again after the draw, and drawn in its colour from then on.
  await spawnAs($, type(1000), 'tu-again-1000')
  expect(await nameLook($, type(0), 'tu-0')).toEqual(PLAIN)
  expect([read(0), read(1000)]).toEqual([1, 1])
  await time.advance(1)
  expect(await nameLook($, type(0), 'tu-0')).toEqual(chip('chipGreen'))
  expect([read(0), read(1000)]).toEqual([2, 1])
})

/** The folder of an agent that works in a git worktree of its own, where it holds another copy of the project's files. */
const COPY = `${CWD}/.claude/worktrees/agent-a1`

/**
 * An agent at work in a project with `files`, the terminal showing links: `does` is what its next step ends with, and
 * `folder` where `$.agent.list()` says it works (d.ts 2.1.358 AgentInfo.cwd at 277: "The directory it works in: its own (a
 * worktree), else the session's"), undefined for an agent the list does not hold.
 */
const atWork = async ($: Raise, on: On, files: readonly string[], options: Parameters<typeof world>[1] = {}) => {
  const time = world(on, { files: Object.fromEntries(files.map(path => [path, 'x'])), ...options })
  const agent: { does?: { name: string; input: unknown }; folder?: string } = { folder: CWD }
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('agent.list', () => ({ value: agent.folder === undefined ? [] : [{ ...listed('a1', 'running'), cwd: agent.folder }] }) as never)
  on('turn.step', async function* () {
    return { turnId: 'u1', index: 0, answer: '', toolUses: agent.does === undefined ? [] : [agent.does], stopReason: 'tool_use', usage: null } as never
  })
  on('turn.complete', () => ({ text: '' }))
  await start($)
  await laidOut($, 1)

  return {
    time,
    /** The agent spawned to do `description`, and a step of it that ends with each of `calls` in turn. */
    spawned: (description: string) => $.agent.spawn({ prompt: 'x', description, subagentType: 'worker', tool_use_id: TU, background: true } as never),
    steps: async (name: string, input: unknown) => {
      agent.does = { name, input }
      await step($, 'a1')
    },
    worksIn: (folder: string | undefined) => {
      agent.folder = folder
    },
  }
}

/** An agent's row as drawn once its files are looked up: what stands after its head, less the time and tokens, and each link's address. */
const doing = async ($: Raise, time: ReturnType<typeof world>, target: ReturnType<typeof ROW> | ReturnType<typeof TASK>) => {
  const ui = await $.ui.mount(target as ReturnType<typeof ROW>)
  await time.advance(1)
  const row = (await ui.find({ type: 'Box' }))?.text ?? ''
  const links = (await ui.findAll({ type: 'Link' })).map(each => [each.text, each.props.href])
  const looks = (await ui.findAll({ type: 'Text' })).filter(each => /^\u00A0?\u{F15C}/u.test(each.text)).map(each => [each.props.color, each.props.backgroundColor])
  await ui.unmount()

  return { row, does: /worker(?: · \u{F06A9} Sonnet)?(?: \u{F0E7} high)? {2}(.*?) *(?:\d+s · \d+)?$/u.exec(row)?.[1], links, looks }
}

/** A link in a row, and a name with its icon alone or of a file that runs. */
const LINKED = (name: string) => `\u00A0\u{F15C}\u00A0${name}\u00A0`
const NAMED = (name: string) => `\u{F15C}\u00A0${name}`

for (const [background, link, runs] of [
  ['#0c0c0c', ['#6cb8d8', '#092936'], '#ffb000'],
  ['#fafafa', ['#2e5ec7', '#dbe5fb'], '#00853b'],
] as const) {
  test(`on ${background} the file an agent works on is drawn as in a tool row, in the conversation and in the task list`, async ($, on) => {
    const { time, spawned, steps } = await atWork($, on, [`${CWD}/plugin/links.tsx`, `${CWD}/LICENSE`, `${CWD}/setup.exe`, `${CWD}/my notes/n.ipynb`], { env: { TERMINAL_BACKGROUND: background } })
    await spawned('Implement Task 1')

    for (const [name, input, does, address, look] of [
      ['Read', { file_path: 'C:\\dev\\claude-setup\\plugin\\links.tsx' }, `Reading ${LINKED('plugin/links.tsx')}`, 'plugin/links.tsx', link],
      ['Edit', { file_path: `${CWD}/LICENSE` }, `Editing ${LINKED('LICENSE')}`, 'LICENSE', link],
      ['NotebookEdit', { notebook_path: `${CWD}/my notes/n.ipynb` }, `Editing ${LINKED('my notes/n.ipynb')}`, 'my%20notes/n.ipynb', link],
      ['Read', { file_path: `${CWD}/setup.exe` }, `Reading ${NAMED('setup.exe')}`, undefined, [runs, undefined]],
      // Not there yet: its icon, as a tool row has it.
      ['Write', { file_path: `${CWD}/new.md` }, `Writing ${NAMED('new.md')}`, undefined, [undefined, undefined]],
    ] as const) {
      await steps(name, input)

      for (const target of [ROW(TU), TASK('a1', { cwd: CWD })]) {
        const drawn = await doing($, time, target)
        expect([drawn.does, drawn.links.map(([, href]) => href), drawn.looks]).toEqual([does, address === undefined ? [] : [`file:///${CWD}/${address}`], [look]])
      }
    }
  })
}

test('a file in the home folder that an agent works on stands after a ~, and its link leads to it, as the folder it searches does', async ($, on) => {
  const { time, spawned, steps } = await atWork($, on, [`${HOME}/a b/x.md`])
  await spawned('x')

  for (const [name, input, does, ...links] of [
    ['Read', { file_path: 'C:\\Users\\me\\a b\\x.md' }, `Reading ${LINKED('~\\a b\\x.md')}`, 'file:///C:/Users/me/a%20b/x.md'],
    ['Grep', { pattern: 'foo', path: 'C:\\Users\\me\\a b' }, 'Searching foo in ~\\a b'],
  ] as const) {
    await steps(name, input)

    for (const target of [ROW(TU), TASK('a1', { cwd: CWD })]) {
      const drawn = await doing($, time, target)
      expect([drawn.does, drawn.links.map(([, href]) => href)]).toEqual([does, [...links]])
    }
  }
})

test("a name in what an agent is asked to do, or in what it runs, is drawn from the agent's own folder", async ($, on) => {
  const { time, spawned, steps, worksIn } = await atWork($, on, [`${CWD}/README.md`, `${COPY}/README.md`, `${COPY}/src/new.md`])
  // As Windows writes a folder.
  const cwd = COPY.replaceAll('/', '\\')
  worksIn(cwd)
  await spawned('Check README.md, src/new.md and gone.md')

  // The task list's row knows the folder from the start (d.ts 2.1.358 AgentRow: AgentInfo's own `cwd`).
  const listedRow = await doing($, time, TASK('a1', { cwd }, 160))
  expect(listedRow.does).toBe(`Check ${LINKED('README.md')}, ${LINKED('src/new.md')} and gone.md`)
  expect(listedRow.links.map(([, href]) => href)).toEqual([`file:///${COPY}/README.md`, `file:///${COPY}/src/new.md`])

  await steps('Bash', { command: 'x', description: 'Check README.md' })
  const ran = await doing($, time, ROW(TU))
  expect([ran.does, ran.links]).toEqual([`Running Check ${LINKED('README.md')}`, [[LINKED('README.md'), `file:///${COPY}/README.md`]]])
  // A file of its copy reads from there, as the session's files read from the session's folder.
  await steps('Read', { file_path: `${cwd}\\src\\new.md` })
  const read = await doing($, time, ROW(TU))
  expect([read.does, read.links]).toEqual([`Reading ${LINKED('src/new.md')}`, [[LINKED('src/new.md'), `file:///${COPY}/src/new.md`]]])
})

test('no command, pattern or query of an agent is read for the names of files, be there one, and a description and a question are', async ($, on) => {
  const { time, spawned, steps } = await atWork($, on, [`${CWD}/README.md`])
  await spawned('x')

  for (const [name, input, does, links] of [
    ['Bash', { command: 'cat README.md' }, 'Running cat README.md', 0],
    ['PowerShell', { command: 'gc README.md', description: '' }, 'Running gc README.md', 0],
    ['Bash', { command: 'cat README.md', description: 'Read it' }, 'Running Read it', 0],
    ['Bash', { command: 'x', description: 'Check README.md' }, `Running Check ${LINKED('README.md')}`, 1],
    ['Grep', { pattern: 'README.md' }, 'Searching README.md', 0],
    ['Glob', { pattern: 'docs/README.md' }, 'Searching docs/README.md', 0],
    ['WebSearch', { query: 'README.md' }, 'Searching README.md', 0],
    ['mcp__docs__read', { file: 'README.md' }, 'Calling docs read', 0],
    ['Lint', { file: 'README.md' }, 'Using Lint README.md', 0],
    ['Read', { file_path: `${CWD}/README.md` }, `Reading ${LINKED('README.md')}`, 1],
    ['AskUserQuestion', { questions: [{ question: 'Keep README.md?', options: [] }] }, `Asking you Keep ${LINKED('README.md')}?`, 1],
  ] as const) {
    await steps(name, input)

    for (const target of [ROW(TU), TASK('a1', { cwd: CWD })]) {
      const drawn = await doing($, time, target)
      expect([name, drawn.does, drawn.links.length]).toEqual([name, does, links])
    }
  }
})

test("a notice links a name of the folder its agent works in, or the one its command ran in, and none where no one says which that is", async ($, on) => {
  const { time, spawned, steps, worksIn } = await atWork($, on, [`${CWD}/README.md`, `${COPY}/README.md`])
  const whole = `${COPY}/README.md`
  worksIn(COPY)
  await spawned('Check README.md')
  await steps('Bash', { command: 'x', description: 'x' })

  // Of an agent at work, of one not known, and of the session's own conversation.
  await noticeKept($, 'c1', 'a1')
  await noticeKept($, 'c2', 'a2')
  await noticeKept($, 'c3')

  // An agent's task has the agent's id (d.ts 2.1.358 UserMessageTask at 23695).
  for (const [row, id, words, file, name, ...links] of [
    ['r1', 'a1', 'Agent "Check %" finished', 'README.md', LINKED('README.md'), `file:///${COPY}/README.md`],
    ['r2', 'a2', 'Agent "Check %" finished', 'README.md', NAMED('README.md')],
    ['c1', 'b1', 'Background command "Check %" completed', 'README.md', LINKED('README.md'), `file:///${COPY}/README.md`],
    ['c2', 'b1', 'Background command "Check %" completed', 'README.md', NAMED('README.md')],
    ['c3', 'b1', 'Background command "Check %" completed', 'README.md', LINKED('README.md'), `file:///${CWD}/README.md`],
    // In a conversation that was resumed no row is kept anew, and this may be one of an agent's (`noticeKept`'s note, section C).
    ['c4', 'b1', 'Background command "Check %" completed', 'README.md', NAMED('README.md')],
    ['c4', 'b1', 'Background command "Check %" completed', whole, LINKED(whole), `file:///${whole}`],
  ] as const) {
    const ui = await $.ui.mount({
      plugin: 'better-tui',
      surface: 'terminal',
      component: 'UserMessage',
      requestId: row,
      props: { text: words.replace('%', file), origin: { kind: 'task-notification' }, isExpanded: false, task: { id, status: 'completed', toolUseId: TU } },
      viewport: { columns: 130, rows: 30 },
    } as never)
    await time.advance(1)
    expect([row, (await ui.find({ type: 'Box' }))?.text]).toEqual([row, `● ${words.replace('%', name)}`])
    expect((await ui.findAll({ type: 'Link' })).map(each => each.props.href)).toEqual([...links])
    await ui.unmount()
  }
})

/**
 * What the transcript of the main conversation holds, each of `ran` a command of a shell by its call's id, a tool by its name or
 * words of the person's (d.ts 2.1.358: `$.session.messages()` at 3891, a SessionMessage at 17798, its `toolUses` a
 * ToolUseSummary each at 21850). Each read of it is kept in the answer.
 */
const transcript = (on: On, ran: () => readonly { id?: string; command?: string; tool?: string; text?: string }[]) => {
  const reads: unknown[] = []
  on('session.messages', (_, e) => {
    reads.push(e)
    const value = ran().map(({ id, command, tool = 'Bash', text = '' }) =>
      id === undefined ? { role: 'user', text, toolUses: [] } : { role: 'assistant', text, toolUses: [{ tool_use_id: id, tool, input: { command, description: 'Check README.md' } }] },
    )
    return { value } as never
  })

  return reads
}

/** The row of the finished shell call `id`, whose description names a file. */
const RAN = (id: string, props: object = {}) => ROW(id, { tool: 'Bash', input: { command: 'x', description: 'Check README.md' }, isRunning: false, ...props })

test("in an agent's own conversation a shell command's row links a file of that agent's folder, in the session's one of the session's, and where no one says whose it is none", async ($, on) => {
  const reads = transcript(on, () => [{ id: 's3', command: 'x' }, { id: 's5', command: 'x', tool: 'PowerShell' }])
  const { time, spawned, steps, worksIn } = await atWork($, on, [`${CWD}/README.md`, `${COPY}/README.md`])
  worksIn(COPY)
  await spawned('x')
  await steps('Read', { file_path: 'x' })
  const input = { command: 'x', description: 'Check README.md' }

  // A block of a response as the conversation keeps it, before its row is drawn (d.ts 2.1.358 SessionAppendInput at 16873, its
  // `agentId` "absent on main"; ApiContentBlock at 1014, a `tool_use` as the Messages API has it).
  for (const [id, agentId] of [['s1', 'a1'], ['s2', 'a2'], ['s3', undefined]] as const) {
    await $.session.append({
      message: { type: 'assistant', role: 'assistant', content: [{ type: 'tool_use', id, name: 'Bash', input }] },
      door: 'response',
      origin: { kind: 'model', model: 'claude-sonnet-5-5' },
      uuid: `row-${id}`,
      ...(agentId === undefined ? {} : { agentId }),
    } as never)
  }

  for (const [id, name, ...links] of [
    ['s1', LINKED('README.md'), `file:///${COPY}/README.md`],
    // An agent whose folder no one knows.
    ['s2', NAMED('README.md')],
    ['s3', LINKED('README.md'), `file:///${CWD}/README.md`],
    // In a conversation that was resumed, and after a hot reload, no row is kept anew: the transcript holds the session's own
    // calls, so one it does not hold may be any agent's.
    ['s5', LINKED('README.md'), `file:///${CWD}/README.md`],
    ['s4', NAMED('README.md')],
    ['s4', NAMED('README.md')],
  ] as const) {
    const drawn = await doing($, time, RAN(id))
    expect([id, drawn.row, drawn.links.map(([, href]) => href)]).toEqual([id, `\u{F120} Ran Check ${name}`, [...links]])
  }

  // Once for the two it holds, and once for the one it does not.
  expect(reads.length).toBe(2)
})

test('a shell command names the files of the folder it ran in, wherever the shell stands before its row is drawn', async ($, on) => {
  let cwd = CWD
  // A shell `cd` moves `$.session.cwd()` and not `$.session.root()` (d.ts 2.1.358 at 3892 to 3906).
  on('*', (_, e, next) => (next.is('session.cwd', e) ? ({ value: cwd } as never) : next(e as never)))
  let whileRunning = async () => {}
  on('tool.call', { tool: 'Bash' }, async () => {
    await whileRunning()
    cwd = CWD
    return { ref: 'r', text: '', result: { stdout: '', stderr: '', interrupted: false } } as never
  })
  const { time } = await atWork($, on, [`${CWD}/README.md`, `${CWD}/plugin/README.md`])

  // Drawn before the call starts: no one says yet where it will run.
  const early = await $.ui.mount(RAN('b1', { isRunning: true }))
  await time.advance(1)
  expect((await early.find({ type: 'Box' }))?.text).toContain(`Check ${NAMED('README.md')}`)

  // The same row, drawn again while the command runs, which then moves the shell.
  const running: unknown[] = []
  whileRunning = async () => {
    await time.advance(1)
    running.push(...(await early.findAll({ type: 'Link' })).map(each => each.props.href))
  }
  cwd = `${CWD}/plugin`
  await $.tool.call({ tool: 'Bash', tool_use_id: 'b1', command: 'cd ..', description: 'Check README.md' } as never)
  expect([cwd, running]).toEqual([CWD, [`file:///${CWD}/plugin/README.md`]])
  await early.unmount()
  expect((await doing($, time, RAN('b1'))).links.map(([, href]) => href)).toEqual([`file:///${CWD}/plugin/README.md`])
})

test("of a resumed conversation's shell commands those before the shell may have moved are the session's folder's, and any after is of no folder known", async ($, on) => {
  let ran: Parameters<typeof transcript>[1] = () => []
  transcript(on, () => ran())
  const { time } = await atWork($, on, [`${CWD}/README.md`])
  let calls = 0

  for (const [before, isLinked] of [
    [{ command: 'npm test -- cd.txt; git --cd x' }, true],
    [{ command: 'cd plugin && npm test' }, false],
    [{ command: 'ls\n(cd "my notes"; ls)' }, false],
    [{ command: 'Set-Location plugin', tool: 'PowerShell' }, false],
    [{ command: 'pushd docs' }, false],
    // Back where the session started, as Claude often begins a command.
    [{ command: 'cd plugin; cd "C:/dev/claude-setup" && ls' }, false],
    [{ command: 'cd "C:/dev/claude-setup" && ls' }, true],
    [{ command: 'cd /c/dev/claude-setup/; ls' }, true],
    [{ command: "Set-Location 'C:\\dev\\Claude-Setup'", tool: 'PowerShell' }, true],
    [{ command: 'cd "C:/dev/claude-setup/plugin" && ls' }, false],
    [{ command: 'cd C:\\dev\\claude-setup && ls' }, false],
    // The person's own command, and a move of the whole session to another copy of the project.
    [{ text: '<bash-input>cd plugin</bash-input>' }, false],
    [{ text: 'then cd plugin' }, true],
    [{ tool: 'EnterWorktree' }, false],
  ] as const) {
    const id = `r${++calls}`
    ran = () => [{ id: 'first', command: 'ls' }, { ...before, ...('text' in before ? {} : { id: `${id}-before` }) }, { id, command: 'ls' }]
    const drawn = await doing($, time, RAN(id))
    expect([before, drawn.links.length]).toEqual([before, isLinked ? 1 : 0])
    expect(drawn.row).toContain('README.md')
  }

  // Once back in the session's folder the next are known again.
  ran = () => [{ id: 'a1', command: 'cd plugin' }, { id: 'a2', command: 'cd "C:/dev/claude-setup" && ls' }, { id: 'a3', command: 'ls' }]
  expect([(await doing($, time, RAN('a2'))).links.length, (await doing($, time, RAN('a3'))).links.length]).toEqual([0, 1])
  // So is one of before the shell moved, and none where the oldest of the 4096 rows a read gives may not be the first.
  ran = () => [{ id: 'c1', command: 'ls' }, { id: 'c2', command: 'cd plugin' }]
  expect((await doing($, time, RAN('c1'))).links.length).toBe(1)
  ran = () => [...Array.from({ length: 4095 }, () => ({ text: 'x' })), { id: 'd1', command: 'ls' }]
  expect((await doing($, time, RAN('d1'))).links.length).toBe(0)
  ran = () => {
    throw new Error('no transcript')
  }
  expect((await doing($, time, RAN('e1'))).links.length).toBe(0)
})

test("where an agent's folder is not known a relative name has its icon alone and no link, and a whole path its link", async ($, on) => {
  const { time, spawned, steps, worksIn } = await atWork($, on, [`${CWD}/README.md`, `${CWD}/setup.exe`, `${COPY}/README.md`])
  await spawned('Check README.md, setup.exe and/or gone.md')

  // Before its first step no one has said where it works.
  const before = await doing($, time, ROW(TU))
  expect([before.does, before.links, before.looks]).toEqual([`Check ${NAMED('README.md')}, ${NAMED('setup.exe')} and/or gone.md`, [], [[undefined, undefined], [undefined, undefined]]])

  // The list does not hold it.
  worksIn(undefined)
  await steps('Read', { file_path: 'README.md' })
  const relative = await doing($, time, ROW(TU))
  expect([relative.does, relative.links]).toEqual([`Reading ${NAMED('README.md')}`, []])
  await steps('Read', { file_path: `${COPY}/README.md` })
  expect((await doing($, time, ROW(TU))).links.map(([, href]) => href)).toEqual([`file:///${COPY}/README.md`])

  // One the mod never saw spawn: its call says no folder, but for a copy that was kept (d.ts 2.1.358 Agent `worktreePath` at 27200).
  const input = { description: 'Check README.md', subagent_type: 'worker' }
  const unseen = await doing($, time, ROW('never-seen', { input }))
  expect([unseen.does, unseen.links]).toEqual([`Check ${NAMED('README.md')}`, []])
  const kept = await doing($, time, ROW('never-seen', { input, isRunning: false, output: { ...AGENT_OUTPUT, worktreePath: COPY } }))
  expect(kept.links.map(([, href]) => href)).toEqual([`file:///${COPY}/README.md`])
})

test('a file an agent wrote is a link at its next step, though the plugin heard of no tool call', async ($, on) => {
  const files: Record<string, string> = {}
  const { time, spawned, steps } = await atWork($, on, [], { files })
  await spawned('x')
  await steps('Write', { file_path: `${CWD}/new.md` })
  expect((await doing($, time, ROW(TU))).does).toBe(`Writing ${NAMED('new.md')}`)
  files[`${CWD}/new.md`] = 'x'
  await steps('Edit', { file_path: `${CWD}/new.md` })
  expect((await doing($, time, ROW(TU))).does).toBe(`Editing ${LINKED('new.md')}`)
})

test("at every width an agent's row stays one line, its name cut as in a tool row and its time and tokens in their place", LONG, async ($, on) => {
  const { time, spawned, steps } = await atWork($, on, [`${CWD}/plugin/links.tsx`])
  await spawned('Read plugin/links.tsx and more')
  await doing($, time, ROW(TU))
  await steps('Read', { file_path: `${CWD}/plugin/links.tsx` })
  await doing($, time, ROW(TU))

  const seen = new Set<string>()

  // The head and the time take 43 cells with the agent's name at its shortest.
  for (let columns = 44; columns <= 90; columns++) {
    const row = await doing($, time, ROW(TU, {}, { viewport: { columns, rows: 30 } }))
    const task = await doing($, time, TASK('a1', { cwd: CWD }, columns))
    expect(cells(row.row) <= columns).toBe(true)
    // The time and tokens end at the task list's right edge; the last to go in a narrow one are the tokens.
    expect(cells(task.row)).toBe(columns)
    expect(row.row).toMatch(columns < 54 ? / \d+s(?: · 0)?$/ : / {3}\d+s · 0$/)
    seen.add(`${row.does ?? ''}${row.links.length}`)
  }

  expect([...seen].slice(-5)).toEqual([`Reading ${NAMED('plugin/link…')}0`, `Reading ${NAMED('plugin/links…')}0`, 'Reading plugin/links.tsx1', `Reading ${NAMED('plugin/links.tsx')}1`, `Reading ${LINKED('plugin/links.tsx')}1`])
})

for (const [what, columns, env] of [
  ['where the terminal shows no links', 44, {}],
  ['under NO_COLOR', 1, { NO_COLOR: '1' }],
] as const) {
  test(`${what} an agent's row reads as before, and no file is asked for`, async ($, on) => {
    const calls: string[] = []
    const { time, spawned, steps } = await atWork($, on, [`${CWD}/README.md`], { env, calls })
    await laidOut($, columns)
    await spawned('Check README.md')
    expect((await doing($, time, ROW(TU))).does).toBe('Check README.md')
    await steps('Read', { file_path: `${CWD}/README.md` })

    for (const target of [ROW(TU), TASK('a1', { cwd: CWD })]) {
      const drawn = await doing($, time, target)
      expect([drawn.does, drawn.links]).toEqual(['Reading README.md', []])
    }

    expect(calls.filter(call => call.startsWith('fs.stat'))).toEqual([])
  })
}
