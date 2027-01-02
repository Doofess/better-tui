import { expect, mock, test, type TestBody } from 'claude-code/testing'

import type { PromptOrigin } from 'claude-code'

import { clock, palette, promptText, REFERENCE } from '../hooks/register'
import { CWD, engine as world, HOME, ICONS, IN_VSCODE, laidOut, LONG, noticeKept, runsOn, start, textOf } from './engine'

/** The cards' colours: the palette on the dark reference background, which a session that finds no other draws on. */
const INK = palette(REFERENCE)

const MESSAGE = (requestId: string, text: string, origin: PromptOrigin = { kind: 'composer' }) =>
  ({
    plugin: 'better-tui',
    surface: 'terminal',
    component: 'UserMessage',
    requestId,
    props: { text, origin, isExpanded: false },
  }) as const

// Nothing sits beneath the plugin: these hooks stand for the engine and the session's slash commands.
const engine = (on: Parameters<TestBody>[1], commands: string[] = [], env: Record<string, string> = ICONS) => {
  mock.env(on, env)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('command.list', () => ({ value: commands.map(name => ({ name, description: '', source: 'builtin' as const })) }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })
}

const HEADER = '\uf007  You prompted'

test('a prompt is an accent card headed You prompted and the time', async ($, on) => {
  const time = mock.clock(on, { now: new Date(2026, 9, 23, 14, 32).getTime() })
  engine(on)

  await $.prompt.submit({ text: 'hello', wait: false, origin: { kind: 'composer' } })

  const ui = await $.ui.mount(MESSAGE('m1', 'hello'))
  const box = await ui.find({ type: 'Box' })
  expect(box?.props.borderColor).toBe(INK.claudeMark)
  expect(box?.props.borderStyle).toBe('round')

  const head = await ui.find({ type: 'Text', text: /You prompted/ })
  expect(head?.text).toBe(`${HEADER} · ${clock(time.now())}`)
  expect(head?.text).toMatch(/ · \d\d:\d\d$/)
  expect(head?.props.bold).toBe(true)
  expect(head?.props.color).toBe(INK.claude)

  expect((await ui.find({ type: 'Text', text: /^hello$/ }))?.props.color).toBeUndefined()
  await ui.unmount()
})

test("under Claude Code's dark theme a prompt card has no grey bar: the card is the whole row, with no fill", async ($, on) => {
  // The mod ships no themes (#339), whose one job was clearing the grey behind a prompt. A UserMessage hook's tree is
  // the row: the theme's userMessageBackground belongs to the engine's own row and goes with it (agent-wiki
  // shared/notes/claude-code/2026-12-15-session-cards-grey-bar-and-name-rules.md, F1, observed on 2.1.347 under
  // `dark`). The config row is d.ts ConfigRow's shape, its value the setting as written (background.test.tsx's themeRow).
  mock.clock(on)
  on('config.list', () => ({
    value: [
      {
        key: 'theme',
        label: 'Theme',
        kind: 'choice' as const,
        value: 'dark',
        options: ['auto', 'dark', 'light', 'light-daltonized', 'dark-daltonized', 'light-ansi', 'dark-ansi'],
        provider: { plugin: 'engine' },
        isLocked: false,
      },
    ] as never,
  }))
  on('command.list', () => ({ value: [] }))
  // The engine's own row, a grey bar behind the prompt (the grey stands for dark's userMessageBackground).
  on('ui.render', ($, e) => {
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box backgroundColor="#373737">
        <Text>engine</Text>
      </Box>
    )
  })

  const ui = await $.ui.mount(MESSAGE('m1', 'hello'))
  expect((await ui.find({ type: 'Box' }))?.props.borderColor).toBe(INK.claudeMark)
  expect(await ui.find({ type: 'Text', text: /engine/ })).toBeUndefined()
  const fills = [...(await ui.findAll({ type: 'Box' })), ...(await ui.findAll({ type: 'Text' }))].map(n => n.props.backgroundColor)
  expect(fills.filter(fill => fill !== undefined)).toEqual([])
  await ui.unmount()
})

test('a prompt that starts with a path is a prompt card', async ($, on) => {
  // The engine draws a typed slash command's row itself, whatever a hook returns: only text it sends on as a prompt reaches here.
  mock.clock(on)
  engine(on)

  const ui = await $.ui.mount(MESSAGE('m1', '/tmp is full, why?'))
  expect((await ui.find({ type: 'Box' }))?.props.borderColor).toBe(INK.claudeMark)
  expect((await ui.find({ type: 'Text', text: /You prompted/ }))?.text).toBe(HEADER)
  await ui.unmount()
})

test('a slash command row is a blue You ran card, a path is not', async ($, on) => {
  // Seen live after /compact: the engine draws the kept `/compact` row through UserMessage, where it read as an orange
  // prompt card with no time. A command is the permission blue of the command output cards.
  mock.clock(on)
  engine(on, ['compact'])

  for (const text of ['/compact', '/compact keep the plan']) {
    const ui = await $.ui.mount(MESSAGE('c1', text))
    expect((await ui.find({ type: 'Box' }))?.props.borderColor).toBe(INK.permissionMark)
    const head = await ui.find({ type: 'Text', text: /You ran/ })
    expect(head?.text).toBe(`\u{F120}  You ran ${text}`)
    expect(head?.props.color).toBe(INK.permission)
    expect(head?.props.bold).toBe(true)
    expect(await ui.find({ type: 'Text', text: /You prompted/ })).toBeUndefined()
    await ui.unmount()
  }

  const path = await $.ui.mount(MESSAGE('p1', '/tmp is full, why?'))
  expect((await path.find({ type: 'Box' }))?.props.borderColor).toBe(INK.claudeMark)
  await path.unmount()
})

test('the command names are asked for at most once a turn, and afresh after each turn ends', async ($, on) => {
  let lists = 0
  const commands = ['compact']
  on('turn.complete', () => ({ text: '' }))
  on('command.list', () => {
    lists++
    return { value: commands.map(name => ({ name, description: '', source: 'builtin' as const })) }
  })
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })
  const card = async (id: string, text: string) => {
    const ui = await $.ui.mount(MESSAGE(id, text))
    const colour = (await ui.find({ type: 'Box' }))?.props.borderColor
    await ui.unmount()

    return colour
  }
  const endTurn = () => $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })

  // Commands, redrawn, and a path (`/tmp`), redrawn: one list for the whole turn.
  for (const id of ['c1', 'c2', 'c1']) {
    expect(await card(id, '/compact')).toBe(INK.permissionMark)
  }
  for (const id of ['p1', 'p1', 'p2']) {
    expect(await card(id, '/tmp is full, why?')).toBe(INK.claudeMark)
  }
  expect(lists).toBe(1)

  // A command added mid-turn (a new skill) is found once the turn ends: then the names are asked for again.
  commands.push('fresh')
  expect(await card('f1', '/fresh')).toBe(INK.claudeMark)
  expect(lists).toBe(1)
  await endTurn()
  expect(await card('f1', '/fresh')).toBe(INK.permissionMark)
  expect(lists).toBe(2)

  // A command that goes (a plugin turned off; /clear, /resume and /branch start no session.start) is a prompt card
  // after the next turn's end.
  commands.splice(0, commands.length)
  await endTurn()
  expect(await card('c3', '/compact')).toBe(INK.claudeMark)
  expect(lists).toBe(3)
})

test('the command names are asked for afresh after a slash command runs, with no turn between', async ($, on) => {
  const commands = ['compact']
  on('command.list', () => ({ value: commands.map(name => ({ name, description: '', source: 'builtin' as const })) }))
  // Every slash command raises command.run, the engine's own too ("Core is the engine's command", d.ts 2.1.346).
  on('command.run', () => ({ text: '' }) as never)
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })
  const card = async (id: string, text: string) => {
    const ui = await $.ui.mount(MESSAGE(id, text))
    const colour = (await ui.find({ type: 'Box' }))?.props.borderColor
    await ui.unmount()

    return colour
  }

  expect(await card('c1', '/compact')).toBe(INK.permissionMark)

  // /plugin, /reload-plugins or /clear change the commands and end no turn: the next row reads the new list.
  commands.splice(0, commands.length, 'fresh')
  await $.command.run({ command: 'reload-plugins' } as never)
  expect(await card('c1', '/compact')).toBe(INK.claudeMark)
  expect(await card('f1', '/fresh')).toBe(INK.permissionMark)
})

test("a prompt never takes the time of another of its length whose 32-bit FNV-1a hash is the same", async ($, on) => {
  const time = mock.clock(on, { now: new Date(2026, 11, 14, 9, 0).getTime() })
  engine(on)

  // Both hash to 0xe20e47d2 under 32-bit FNV-1a, and both are nine letters long.
  await $.prompt.submit({ text: 'declinate', wait: false, origin: { kind: 'composer' } })
  const declinate = time.now()
  await time.advance(5 * 60_000)

  const other = await $.ui.mount(MESSAGE('m1', 'macallums'))
  expect((await other.find({ type: 'Text', text: /You prompted/ }))?.text).toBe(HEADER)
  await other.unmount()

  const own = await $.ui.mount(MESSAGE('m2', 'declinate'))
  expect((await own.find({ type: 'Text', text: /You prompted/ }))?.text).toBe(`${HEADER} · ${clock(declinate)}`)
  await own.unmount()
})

test("a prompt a hook refused takes no number: the next one of its text keeps its own time", async ($, on) => {
  const time = mock.clock(on, { now: new Date(2026, 11, 14, 9, 0).getTime() })
  mock.env(on, ICONS)
  // What `next(e)` resolves to for a refused prompt: `{ drop: reason }` (d.ts 2.1.346, `PromptSubmitResult`).
  let refuse = true
  on('prompt.submit', (_, e) => (refuse ? ({ drop: 'blocked' } as never) : { text: e.text }))
  on('command.list', () => ({ value: [] }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })

  await $.prompt.submit({ text: 'deploy', wait: false, origin: { kind: 'composer' } })
  await time.advance(5 * 60_000)
  refuse = false
  await $.prompt.submit({ text: 'deploy', wait: false, origin: { kind: 'composer' } })
  const sent = time.now()

  const ui = await $.ui.mount(MESSAGE('m1', 'deploy'))
  expect((await ui.find({ type: 'Text', text: /You prompted/ }))?.text).toBe(`${HEADER} · ${clock(sent)}`)
  await ui.unmount()
})

test('a row with no recorded time has no clock', async ($, on) => {
  mock.clock(on)
  engine(on)

  const ui = await $.ui.mount(MESSAGE('m1', 'from before the mod loaded'))
  expect((await ui.find({ type: 'Text', text: /You prompted/ }))?.text).toBe(HEADER)
  await ui.unmount()
})

/**
 * The engine's prompt rows as a mod sees them (engine-scout, 2.1.346, observed: agent-wiki `shared/notes/claude-code/
 * 2026-12-14-prompt-typed-over-running-turn.md`; the event's shape is d.ts 2.1.346 `SessionAppendInput`).
 *
 * `idle`: a prompt typed while no turn runs (`turnId` absent; so too while `Waiting for 1 background agent to finish`
 * shows, as the turn has ended: Run B) is appended by the door `prompt` as a user row; its row draws first as
 * `placeholder`, then under that row's uuid (item 3).
 *
 * `mid`: one typed over a running turn (`turnId` set, plain Enter or the queue key, `wait` either way: Run C, item 4)
 * draws under a new random id on each draw while it waits; `deliver` then appends it by the door `delivery`, as a
 * `queued_command` attachment, whose text holds the prompt's (the transcript keeps it as `"prompt":"MIDTURN-PLAIN say
 * pong"`; the framing here is the test's), and its row draws under that attachment's uuid from then on.
 */
const prompts = ($: Parameters<TestBody>[0]) => {
  let ids = 0

  return {
    idle: async (text: string, append = true) => {
      await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })
      const uuid = `user-${ids++}`
      const row = () =>
        $.session.append({
          message: { type: 'user', role: 'user', content: [{ type: 'text', text }] },
          door: 'prompt',
          origin: { kind: 'composer' },
          uuid,
        })

      if (append) {
        await row()
      }

      return { uuid, append: row }
    },
    mid: async (text: string, wait = false) => {
      await $.prompt.submit({ text, wait, turnId: 'turn-1', origin: { kind: 'composer' } })

      return {
        waiting: () => `random-${ids++}`,
        deliver: async (body = `<queued>${text}</queued>`) => {
          const uuid = `delivery-${ids++}`
          await $.session.append({
            message: { type: 'attachment', name: 'queued_command', role: 'user', isMeta: true, content: [{ type: 'text', text: body }] },
            door: 'delivery',
            origin: { kind: 'engine' },
            uuid,
          })

          return uuid
        },
      }
    },
  }
}

const headOf = async ($: Parameters<TestBody>[0], id: string, text: string) => {
  const ui = await $.ui.mount(MESSAGE(id, text))
  const head = (await ui.find({ type: 'Text', text: /You prompted/ }))?.text
  await ui.unmount()

  return head
}

test('test_repeated_prompt_keeps_both_times', async ($, on) => {
  const time = mock.clock(on, { now: new Date(2026, 9, 23, 9, 5).getTime() })
  engine(on)
  const typed = prompts($)

  const first = time.now()
  const one = await typed.idle('x')
  await time.advance(90 * 60 * 1000)
  const second = time.now()
  const two = await typed.idle('x')
  expect(clock(first)).not.toBe(clock(second))

  expect(await headOf($, one.uuid, 'x')).toBe(`${HEADER} · ${clock(first)}`)
  expect(await headOf($, two.uuid, 'x')).toBe(`${HEADER} · ${clock(second)}`)
  // Drawn again, the first row keeps its own time.
  expect(await headOf($, one.uuid, 'x')).toBe(`${HEADER} · ${clock(first)}`)
})

test('rows of one text drawn out of order each take their own time', async ($, on) => {
  const start = new Date(2026, 11, 14, 9, 0).getTime()
  const time = mock.clock(on, { now: start })
  engine(on)
  const typed = prompts($)
  const rows: string[] = []

  for (let i = 0; i < 3; i++) {
    rows.push((await typed.idle('go on')).uuid)
    await time.advance(60_000)
  }

  // Lazy fullscreen drawing, or a hot reload, draws the newest row first.
  const [first, second, third] = rows as [string, string, string]
  expect(await headOf($, third, 'go on')).toBe(`${HEADER} · ${clock(start + 2 * 60_000)}`)
  expect(await headOf($, first, 'go on')).toBe(`${HEADER} · ${clock(start)}`)
  expect(await headOf($, second, 'go on')).toBe(`${HEADER} · ${clock(start + 60_000)}`)
})

test('210 rows of one text, drawn from the first, pair with their own kept times', { timeoutMs: 60_000 }, async ($, on) => {
  const start = new Date(2026, 11, 6, 8, 0).getTime()
  const time = mock.clock(on, { now: start })
  engine(on)
  const typed = prompts($)
  const rows: string[] = []

  // The store keeps the last 200; a hot reload draws the whole transcript again from its first row.
  for (let i = 0; i < 210; i++) {
    rows.push((await typed.idle('go on')).uuid)
    await time.advance(60_000)
  }

  const heads: (string | undefined)[] = []
  for (const row of rows) {
    heads.push(await headOf($, row, 'go on'))
  }

  // The first ten rows' times dropped out: no time, rather than a later row's. The rest are their own.
  expect(heads).toEqual(rows.map((_, i) => (i < 10 ? HEADER : `${HEADER} · ${clock(start + i * 60_000)}`)))
})

test('a row with no submitted prompt behind it (claude --continue, an older store) leaves the next one its time', async ($, on) => {
  const time = mock.clock(on, { now: new Date(2026, 11, 6, 9, 5).getTime() })
  engine(on)
  // What the mod kept before this store, { text: times }, until the mod writes its own: that store starts over.
  let older = true
  on('state.get', (_, e, next) => (older && e.key === 'promptTimes' ? ({ value: { 'go on': [time.now() - 60_000] } } as never) : next(e)))
  on('state.set', (_, e, next) => {
    older &&= e.key !== 'promptTimes'

    return next(e)
  })

  // The earlier session's row is drawn first, with nothing submitted behind it: no time.
  const old = await $.ui.mount(MESSAGE('old', 'go on'))
  expect((await old.find({ type: 'Text', text: /You prompted/ }))?.text).toBe(HEADER)
  await old.unmount()

  // The person types the same text again: its row has its time.
  await time.advance(60_000)
  await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' } })
  const typed = await $.ui.mount(MESSAGE('new', 'go on'))
  expect((await typed.find({ type: 'Text', text: /You prompted/ }))?.text).toBe(`${HEADER} · ${clock(time.now())}`)
  await typed.unmount()
})

test('only a prompt typed in the composer gives a card its time', async ($, on) => {
  const time = mock.clock(on, { now: new Date(2026, 11, 6, 9, 5).getTime() })
  engine(on)

  // The same text sent by another origin first (a queued command, a notification) takes no time from the card.
  await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'task-notification' } } as never)
  await time.advance(60 * 60 * 1000)
  const typed = time.now()
  await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' } })

  const ui = await $.ui.mount(MESSAGE('m1', 'go on'))
  expect((await ui.find({ type: 'Text', text: /You prompted/ }))?.text).toBe(`${HEADER} · ${clock(typed)}`)
  await ui.unmount()
})

// The owner's case: typed while `Waiting for 1 background agent to finish` showed. That turn has ended, so the prompt
// starts its own (`turnId` absent: Run B), its row drawn as `placeholder`, then under its uuid. The screen may draw it
// under its uuid before the session stores it ("may show the row just before its rewrite", d.ts 2.1.346
// `session.append`): paired by the transcript, a row it did not list yet took no time, and kept none on every redraw.
test('a prompt row drawn under its uuid before its row is appended shows its time, and keeps it after', async ($, on) => {
  const start = new Date(2026, 11, 14, 9, 0).getTime()
  const time = mock.clock(on, { now: start })
  engine(on)
  const typed = prompts($)

  const first = await typed.idle('go on')
  await time.advance(60_000)
  const late = await typed.idle('go on', false)

  expect(await headOf($, 'placeholder', 'go on')).toBe(`${HEADER} · ${clock(start + 60_000)}`)
  expect(await headOf($, late.uuid, 'go on')).toBe(`${HEADER} · ${clock(start + 60_000)}`)
  await late.append()
  expect(await headOf($, late.uuid, 'go on')).toBe(`${HEADER} · ${clock(start + 60_000)}`)
  expect(await headOf($, first.uuid, 'go on')).toBe(`${HEADER} · ${clock(start)}`)

  // A later prompt of the text takes nothing from either.
  await time.advance(60_000)
  const third = await typed.idle('go on')
  expect(await headOf($, late.uuid, 'go on')).toBe(`${HEADER} · ${clock(start + 60_000)}`)
  expect(await headOf($, third.uuid, 'go on')).toBe(`${HEADER} · ${clock(start + 2 * 60_000)}`)
})

test('a prompt typed over a running turn shows its time while it waits, and on its delivered row', async ($, on) => {
  const start = new Date(2026, 11, 14, 9, 0).getTime()
  const time = mock.clock(on, { now: start })
  engine(on)
  const typed = prompts($)

  const first = await typed.idle('first')
  await time.advance(60_000)
  const over = await typed.mid('and this')

  // A new id on each draw while it waits.
  expect(await headOf($, over.waiting(), 'and this')).toBe(`${HEADER} · ${clock(start + 60_000)}`)
  expect(await headOf($, over.waiting(), 'and this')).toBe(`${HEADER} · ${clock(start + 60_000)}`)

  const delivered = await over.deliver()
  expect(await headOf($, delivered, 'and this')).toBe(`${HEADER} · ${clock(start + 60_000)}`)
  expect(await headOf($, first.uuid, 'first')).toBe(`${HEADER} · ${clock(start)}`)
})

test('a delivered prompt and a later prompt of the same text each keep their own time', async ($, on) => {
  const start = new Date(2026, 11, 14, 9, 0).getTime()
  const time = mock.clock(on, { now: start })
  engine(on)
  const typed = prompts($)

  const delivered = await (await typed.mid('go on')).deliver()
  await time.advance(60_000)
  const own = await typed.idle('go on')

  // Drawn newest first, as lazy fullscreen drawing may.
  expect(await headOf($, own.uuid, 'go on')).toBe(`${HEADER} · ${clock(start + 60_000)}`)
  expect(await headOf($, delivered, 'go on')).toBe(`${HEADER} · ${clock(start)}`)
})

test('two prompts of one text typed over a running turn, with either key, keep their own times', async ($, on) => {
  const start = new Date(2026, 11, 14, 9, 0).getTime()
  const time = mock.clock(on, { now: start })
  engine(on)
  const typed = prompts($)

  // Plain Enter, then the queue key (`wait`): both absorbed into the running turn, delivered in order (Run C).
  const plain = await typed.mid('go on')
  await time.advance(60_000)
  const queued = await typed.mid('go on', true)

  const [one, two] = [await plain.deliver(), await queued.deliver()]
  expect(await headOf($, two, 'go on')).toBe(`${HEADER} · ${clock(start + 60_000)}`)
  expect(await headOf($, one, 'go on')).toBe(`${HEADER} · ${clock(start)}`)
})

test('a prompt typed as another is delivered keeps its time, and the delivered one its own', async ($, on) => {
  const start = new Date(2026, 11, 14, 9, 0).getTime()
  const time = mock.clock(on, { now: start })
  engine(on)
  // The store answers a read late, so the two read it before either writes.
  let late = false
  on('state.get', async (_, e, next) => {
    const read = await next(e)

    if (late) {
      await time.sleep(10)
    }

    return read
  })
  const typed = prompts($)

  const over = await typed.mid('go on')
  await time.advance(60_000)
  late = true
  const both = Promise.all([time.sleep(1).then(() => over.deliver()), typed.idle('and then')])
  await time.advance(100)
  const [delivered, next] = await both
  late = false

  expect(await headOf($, next.uuid, 'and then')).toBe(`${HEADER} · ${clock(start + 60_000)}`)
  expect(await headOf($, delivered, 'go on')).toBe(`${HEADER} · ${clock(start)}`)

  // Both were kept: the text typed over the next turn waits with its own time, not the delivered one's.
  await time.advance(60_000)
  const again = await typed.mid('go on')
  expect(await headOf($, again.waiting(), 'go on')).toBe(`${HEADER} · ${clock(time.now())}`)
})

test("a notification delivered into the turn takes no waiting prompt's row", async ($, on) => {
  const start = new Date(2026, 11, 14, 9, 0).getTime()
  const time = mock.clock(on, { now: start })
  engine(on)
  const typed = prompts($)

  const over = await typed.mid('go on')
  await time.advance(60_000)
  // A background task's notification, delivered by the same door as a `queued_command` (d.ts 2.1.346 `PromptOrigin`
  // `task-notification`: "delivered into a running turn").
  await over.deliver('<task-notification><task-id>b1</task-id></task-notification>')
  const delivered = await over.deliver()

  expect(await headOf($, delivered, 'go on')).toBe(`${HEADER} · ${clock(start)}`)
})

test('a fresh prompt drawn as the placeholder shows its time, its appended row keeps it', async ($, on) => {
  const start = new Date(2026, 11, 14, 9, 0).getTime()
  const time = mock.clock(on, { now: start })
  engine(on)
  const typed = prompts($)

  const hello = await typed.idle('hello', false)
  expect(await headOf($, 'placeholder', 'hello')).toBe(`${HEADER} · ${clock(start)}`)
  await hello.append()
  await time.advance(60_000)
  const world = await typed.idle('world', false)
  expect(await headOf($, 'placeholder', 'world')).toBe(`${HEADER} · ${clock(start + 60_000)}`)
  await world.append()

  expect(await headOf($, hello.uuid, 'hello')).toBe(`${HEADER} · ${clock(start)}`)
  expect(await headOf($, world.uuid, 'world')).toBe(`${HEADER} · ${clock(start + 60_000)}`)
})

test("an earlier session's row of the same text (claude --continue) takes no time, drawn before or after", async ($, on) => {
  const start = new Date(2026, 11, 14, 9, 0).getTime()
  const time = mock.clock(on, { now: start })
  engine(on)
  const typed = prompts($)

  // Appended in an earlier session: no hook of this one saw it.
  expect(await headOf($, 'earlier', 'go on')).toBe(HEADER)
  await time.advance(60_000)
  const own = await typed.idle('go on')

  expect(await headOf($, 'earlier', 'go on')).toBe(HEADER)
  expect(await headOf($, own.uuid, 'go on')).toBe(`${HEADER} · ${clock(start + 60_000)}`)
})

test("a row whose stored text differs from the prompt's still takes its time", async ($, on) => {
  const start = new Date(2026, 11, 14, 9, 0).getTime()
  mock.clock(on, { now: start })
  // A later hook rewrote the prompt: the row holds other text than prompt.submit's.
  engine(on)
  await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' } })
  await $.session.append({
    message: { type: 'user', role: 'user', content: [{ type: 'text', text: 'go on, please' }] },
    door: 'prompt',
    origin: { kind: 'composer' },
    uuid: 'rewritten',
  })

  expect(await headOf($, 'rewritten', 'go on, please')).toBe(`${HEADER} · ${clock(start)}`)
})

test('test_paste_wrapper_lines_are_hidden', () => {
  expect(promptText('see:\n<pasted_content id="a1">\nline\n</pasted_content id="a1">\nthanks')).toBe('see:\nline\nthanks')
  expect(promptText('plain')).toBe('plain')
})

test('the body shows the text without the wrapper lines', async ($, on) => {
  mock.clock(on)
  engine(on)

  const ui = await $.ui.mount(MESSAGE('m1', 'see:\n<pasted_content id="a1">\nline\n</pasted_content id="a1">\nthanks'))
  expect((await ui.find({ type: 'Text', text: /thanks/ }))?.text).toBe('see:\nline\nthanks')
  await ui.unmount()
})

// Claude Code refuses a drawing with a control character in it (2.1.358, observed), as the harness does, which then draws
// what stands beneath; a tab and a line break pass, and a carriage return, which breaks the row. A mark of direction is no
// control character, and Claude Code's to draw.
const COPIED = 'log:\r\n\t\u001b[31mred\u001b[0m \u0007a\rb\u009b\u200f\n\nend\u007f'
const AS_DRAWN = 'log:\n\t␛[31mred␛[0m ␇a␍b<U+009B>\u200f\n\nend␡'

test('a prompt with control characters pasted into it is drawn with their pictures, its lines and tabs kept', async ($, on) => {
  const time = mock.clock(on)
  engine(on, ['compact'])
  await $.prompt.submit({ text: COPIED, wait: false, origin: { kind: 'composer' } })

  const prompt = await $.ui.mount(MESSAGE('m1', COPIED))
  expect((await prompt.findAll({ type: 'Text' })).map(({ text }) => text)).toEqual([`${HEADER} · ${clock(time.now())}`, AS_DRAWN])
  await prompt.unmount()

  const command = await $.ui.mount(MESSAGE('m2', `/compact ${COPIED}`))
  expect((await command.findAll({ type: 'Text' })).map(({ text }) => text)).toEqual([`\u{F120}  You ran /compact ${AS_DRAWN}`])
  await command.unmount()
})

/** A prompt card's own Texts below its head: the body first, then each Text in it. */
const bodyOf = async (ui: { findAll: (q: { type: 'Text' }) => Promise<{ text: string; props: Record<string, unknown> }[]> }) => (await ui.findAll({ type: 'Text' })).slice(1)
/** A link in a card as it reads, all of it the link: no line ends at its icon or at the ends of its fill. */
const FILE = (name: string) => `\u00A0\u{F15C}\u00A0${name}\u00A0`
/** A file that runs, which has no fill. */
const RUNS = (name: string) => `\u{F15C}\u00A0${name}`
/** A link whose fill has given up its blanks: it reads as a file that runs does. */
const ICON_ONLY = RUNS

/** The project's files as the cards' tests have them, the terminal showing links. */
const project = async ($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], names: readonly string[], options: Parameters<typeof world>[1] = {}) => {
  const calls: string[] = []
  const time = world(on, { calls, files: Object.fromEntries(names.map(name => [`${CWD}/${name}`, 'x'])), ...options })
  on('command.list', () => ({ value: [] }))
  await start($)
  await laidOut($, 1)
  calls.length = 0

  return { time, stats: () => calls.filter(call => call.startsWith('fs.stat')) }
}

// Doofess/better-tui#128: the look of a name in a tool row (Doofess/better-tui#112), which links.test.tsx holds.
for (const [background, link, runs] of [
  ['#0c0c0c', ['#6cb8d8', '#092936'], '#ffb000'],
  ['#fafafa', ['#2e5ec7', '#dbe5fb'], '#00853b'],
] as const) {
  test(`on ${background} a file named in a prompt is drawn as in a tool row once it is looked up, and the rest as typed`, async ($, on) => {
    const { time, stats } = await project($, on, ['README.md', 'my notes/plan.md', 'setup.exe', 'docs/a.md'], { env: { TERMINAL_BACKGROUND: background } })
    const text = 'Look at @README.md first,\n  then "my notes/plan.md:12".\nNot setup.exe, gone.md or docs.'
    const ui = await $.ui.mount(MESSAGE('m1', text))

    // The card is there with no file asked for, and drawn again with the answers.
    expect((await bodyOf(ui)).map(each => each.text)).toEqual([text])
    expect(stats()).toEqual([])
    await time.advance(1)

    const [body, ...names] = await bodyOf(ui)
    expect(body?.text).toBe(`Look at @${FILE('README.md')} first,\n  then "${FILE('my notes/plan.md:12')}".\nNot ${RUNS('setup.exe')}, gone.md or docs.`)
    expect(body?.props.color).toBeUndefined()
    expect(names.map(each => [each.text, each.props.color, each.props.backgroundColor, each.props.underline === true])).toEqual([
      [FILE('README.md'), ...link, true],
      [FILE('my notes/plan.md:12'), ...link, true],
      [RUNS('setup.exe'), runs, undefined, false],
    ])
    expect((await ui.findAll({ type: 'Link' })).map(each => each.props.href)).toEqual(['file:///C:/dev/claude-setup/README.md', 'file:///C:/dev/claude-setup/my%20notes/plan.md'])

    const [box] = await ui.findAll({ type: 'Box' })
    expect([box?.props.borderColor, box?.props.borderStyle, box?.props.paddingX]).toEqual([palette(background).claudeMark, 'round', 1])
    await ui.unmount()
  })
}

test('a prompt drawn again asks for no file again, until a tool call may have changed one', async ($, on) => {
  // The engine's own call, run to its end (d.ts ToolCallResult).
  on('tool.call', () => ({ ref: 'r', text: '', result: {} }) as never)
  const { time, stats } = await project($, on, ['README.md'])
  const draw = async () => {
    const ui = await $.ui.mount(MESSAGE('m1', 'README.md, gone.md and README.md'))
    await time.advance(1)
    const link = await ui.find({ type: 'Link' })
    await ui.unmount()

    return link?.text
  }

  expect([await draw(), await draw()]).toEqual([FILE('README.md'), FILE('README.md')])
  expect(stats()).toEqual([`fs.stat ${CWD}/README.md`, `fs.stat ${CWD}/gone.md`])
  await $.tool.call({ tool: 'Bash', tool_use_id: 'b1', command: 'ls' } as never)
  await draw()
  expect(stats().length).toBe(4)
})

test('a script in a prompt is a link once Windows says that an editor opens it, and until then a file that runs', async ($, on) => {
  // As Windows answers for one in VS Code (runs.ts's `editorsIn`, which links.test.tsx holds).
  const code = 'C:\\Users\\me\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe'
  const { time } = await project($, on, ['a.js'], { associations: () => `.js|${code}||"${code}" "%1"\r\n` })
  // Known to be there from the first card on.
  await (await $.ui.mount(MESSAGE('m0', 'a.js'))).unmount()
  await time.advance(1)
  const ui = await $.ui.mount(MESSAGE('m1', 'see a.js'))
  expect((await bodyOf(ui))[0]?.text).toBe(`see ${RUNS('a.js')}`)
  await time.advance(1)
  expect((await bodyOf(ui))[0]?.text).toBe(`see ${FILE('a.js')}`)
  await ui.unmount()
})

for (const [what, columns, env] of [
  ['where the terminal shows no links', 44, {}],
  ['under NO_COLOR', 1, { NO_COLOR: '1' }],
] as const) {
  test(`${what} a prompt is as typed, and no file is asked for`, async ($, on) => {
    const { time, stats } = await project($, on, ['README.md', 'setup.exe'], { env })
    await laidOut($, columns)
    const ui = await $.ui.mount(MESSAGE('m1', 'README.md setup.exe'))
    await time.advance(1)

    expect((await bodyOf(ui)).map(({ text }) => text)).toEqual(['README.md setup.exe'])
    expect(await ui.find({ type: 'Link' })).toBeUndefined()
    expect(stats()).toEqual([])
    await ui.unmount()
  })
}

test('a prompt with control characters and a name has the pictures and the link', async ($, on) => {
  const { time } = await project($, on, ['README.md'])
  const ui = await $.ui.mount(MESSAGE('m1', `README.md\u0007 README.md ${COPIED}`))
  await time.advance(1)

  expect((await bodyOf(ui))[0]?.text).toBe(`README.md␇ ${FILE('README.md')} ${AS_DRAWN}`)
  await ui.unmount()
})

test("a name wider than a card's line gives up the ends of its fill, then its icon, and is never cut short", async ($, on) => {
  // In a window of 60 columns a line has 56 cells between the bars and the blanks beside them.
  const [whole, noEnds, noIcon, wider] = [52, 53, 55, 90].map(cells => `docs/${'a'.repeat(cells - 8)}.md`) as [string, string, string, string]
  const runs = `docs/${'b'.repeat(60)}.exe`
  const { time } = await project($, on, [whole, noEnds, noIcon, wider, runs])
  const ui = await $.ui.mount({ ...MESSAGE('m1', [whole, noEnds, noIcon, wider, runs].join('\n')), viewport: { columns: 60, rows: 30 } })
  await time.advance(1)

  expect((await ui.findAll({ type: 'Link' })).map(({ text }) => text)).toEqual([FILE(whole), ICON_ONLY(noEnds), noIcon, wider])
  // A name on two rows has no icon, one that runs its colour alone.
  const [body, ...names] = await bodyOf(ui)
  expect(body?.text).toEndWith(`\n${runs}`)
  expect([names.at(-1)?.text, names.at(-1)?.props.color]).toEqual([runs, '#ffb000'])
  await ui.unmount()
})

test("the names in a prompt give up the blanks, then the icon, where their own row has no room for them, and never the link", async ($, on) => {
  const { time } = await project($, on, ['README.md', 'setup.exe', 'docs/a.md'])

  // The card's sides take 4 columns. Each line has rows of its own, as typed.
  for (const [columns, text, drawn, links] of [
    // Two rows with no look too, the name alone on the second.
    [20, 'Look at README.md', `Look at ${FILE('README.md')}`, 1],
    [21, 'Look at README.md', 'Look at README.md', 1],
    [22, 'Look at README.md', 'Look at README.md', 1],
    [23, 'Look at README.md', `Look at ${ICON_ONLY('README.md')}`, 1],
    [25, 'Look at README.md', `Look at ${FILE('README.md')}`, 1],
    [17, 'run setup.exe', 'run setup.exe', 0],
    [19, 'run setup.exe', `run ${RUNS('setup.exe')}`, 0],
    [23, '  Look at README.md\n\n  and docs/a.md', `  Look at README.md\n\n  and ${FILE('docs/a.md')}`, 2],
    // The tab takes 8 cells or none: 21 with it.
    [25, '\tsee README.md\nREADME.md', `\tsee README.md\n${FILE('README.md')}`, 2],
    [27, '\tsee README.md\nREADME.md', `\tsee ${ICON_ONLY('README.md')}\n${FILE('README.md')}`, 2],
    [29, '\tsee README.md\nREADME.md', `\tsee ${FILE('README.md')}\n${FILE('README.md')}`, 2],
    // Two rows, the name on the last.
    [54, 'col\tvalue and a long text that goes on over the first row, then docs/a.md', `col\tvalue and a long text that goes on over the first row, then ${FILE('docs/a.md')}`, 1],
  ] as const) {
    const ui = await $.ui.mount({ ...MESSAGE('m1', text), viewport: { columns, rows: 30 } })
    await time.advance(1)
    expect([columns, (await bodyOf(ui))[0]?.text]).toEqual([columns, drawn])
    expect((await ui.findAll({ type: 'Link' })).length).toBe(links)
    await ui.unmount()
  }
})

test('a prompt whose names cannot be read is as typed', async ($, on) => {
  // Refused once the session has begun (d.ts OpEventResult `{ deny }`).
  let isGone = false
  on('*', (_, e, next) => (isGone && next.is('session.root', e) ? ({ deny: 'gone' } as never) : next(e as never)))
  const { time } = await project($, on, ['README.md'])
  isGone = true
  const ui = await $.ui.mount(MESSAGE('m1', 'README.md'))
  await time.advance(1)

  expect((await bodyOf(ui)).map(({ text }) => text)).toEqual(['README.md'])
  await ui.unmount()
})

// Claude Code refuses a drawing of more than 20,000 nodes and cuts one of more than 100,000 characters (limits.ts).
const LINES = 'Look at README.md first, then at gone.md, and what else is there\n'
for (const [what, text, asked, links] of [
  ['of 2,000 lines', `${'Look at what is there, and at docs/plan.md\n'.repeat(2000)}README.md`, 2, 1],
  ['of 300 lines', LINES.repeat(300), 2, 300],
  ['of 1,000 lines with tabs', '12:00:01\tread README.md\tand what else is there\n'.repeat(1000), 1, 1000],
  ['of one line with a tab and 2,000 names', `${'README.md '.repeat(2000)}\tx`, 1, 2000],
  ['with 300 paths', Array.from({ length: 300 }, (_, i) => `src/file${i}.ts`).join(' '), 200, 0],
  ['with a word of 100,000 characters', `${'a'.repeat(100_000)} README.md`, 1, 0],
  ['that names one file 6,000 times', 'README.md '.repeat(6000), 1, 0],
] as const) {
  test(`a prompt ${what} is drawn at once and whole, and asks for ${asked} files at most`, LONG, async ($, on) => {
    const { time, stats } = await project($, on, ['README.md'])
    const begin = performance.now()
    const ui = await $.ui.mount(MESSAGE('m1', text))
    const took = performance.now() - begin
    // At most 140 ms on the owner's PC (2026-12-31), most of it the reading of the words.
    expect(took).toBeLessThan(1500)
    await time.advance(1)

    // Again with its links, as at each step of a scroll (d.ts 2.1.358 UserMessage `onScreen` at 15303, OnScreen at 10230):
    // at most 100 ms there, and 12 ms for the 2,000 lines, whose words are not read again.
    const again = performance.now()
    await ui.redraw({ ...MESSAGE('m1', text).props, onScreen: { first: 0, last: 5, of: 400 } })
    expect(performance.now() - again).toBeLessThan(1000)

    const [body] = await bodyOf(ui)
    const shown = body?.text.replace(/[\u00A0\u{F15C}]/gu, '') ?? ''
    // Claude Code cuts what is past 100,000 characters, the head's among them.
    expect(shown.slice(0, 99_900) === text.slice(0, 99_900)).toBe(true)
    expect((await ui.findAll({ type: 'Link' })).length).toBe(links)
    expect(stats().length).toBe(asked)
    await ui.unmount()
  })
}

test('clock is 24-hour local HH:MM', () => {
  expect(clock(new Date(2026, 9, 23, 14, 32).getTime())).toBe('14:32')
  expect(clock(new Date(2026, 9, 23, 0, 7).getTime())).toBe('00:07')
})

test("other origins and other surfaces are the engine's", async ($, on) => {
  mock.clock(on)
  engine(on)

  const note = await $.ui.mount(MESSAGE('n1', 'task done', { kind: 'task-notification' }))
  expect((await note.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  expect(await note.find({ type: 'Text', text: /You prompted/ })).toBeUndefined()
  await note.unmount()

  const desktop = await $.ui.mount({ ...MESSAGE('d1', 'hello'), surface: 'desktop' })
  expect((await desktop.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  expect(await desktop.find({ type: 'Text', text: /You prompted/ })).toBeUndefined()
  await desktop.unmount()
})

const COMMAND = (props: object = {}) =>
  ({
    plugin: 'better-tui',
    surface: 'terminal',
    component: 'CommandOutput',
    requestId: 'c1',
    props: { command: 'review', args: 'ultra', text: 'done', isErrored: false, ...props },
  }) as const

test('a slash command is a violet card headed by the command and its arguments', async ($, on) => {
  engine(on)

  const ui = await $.ui.mount(COMMAND())
  const box = await ui.find({ type: 'Box' })
  expect(box?.props.borderColor).toBe(INK.permissionMark)
  expect(box?.props.borderStyle).toBe('round')

  const head = await ui.find({ type: 'Text', text: /review/ })
  expect(head?.text).toBe('\u{F120}  /review ultra')
  expect(head?.props.bold).toBe(true)
  expect(head?.props.color).toBe(INK.permission)

  // The engine's own output sits inside the card.
  expect((await ui.find({ type: 'Text', text: /^engine$/ }))?.text).toBe('engine')
  await ui.unmount()
})

test('a command with no arguments has no trailing space', async ($, on) => {
  engine(on)

  const ui = await $.ui.mount(COMMAND({ command: 'compact', args: '' }))
  expect((await ui.find({ type: 'Text', text: /compact/ }))?.text).toBe('\u{F120}  /compact')
  await ui.unmount()
})

test("a command's arguments with control characters in them are drawn with their pictures, their lines and tabs kept", async ($, on) => {
  engine(on)

  const ui = await $.ui.mount(COMMAND({ args: COPIED }))
  expect((await ui.findAll({ type: 'Text' })).map(({ text }) => text)).toEqual([`\u{F120}  /review ${AS_DRAWN}`, 'engine'])
  await ui.unmount()
})

test('an errored command is bordered in error', async ($, on) => {
  engine(on)

  const ui = await $.ui.mount(COMMAND({ isErrored: true }))
  expect((await ui.find({ type: 'Box' }))?.props.borderColor).toBe(INK.errorMark)
  expect((await ui.find({ type: 'Text', text: /review/ }))?.props.color).toBe(INK.error)
  await ui.unmount()
})

test('a command the engine drew empty stays empty', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Box } = $.ui.resolve(e)

    return <Box />
  })

  const ui = await $.ui.mount(COMMAND())
  expect((await ui.find({ type: 'Box' }))?.props.borderStyle).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /review/ })).toBeUndefined()
  await ui.unmount()
})

/** A Nerd Font glyph: the private-use planes, where its icons sit. */
const GLYPH = /[\u{E000}-\u{F8FF}\u{F0000}-\u{FFFFD}]/u

/**
 * Each card's text with the env given: a prompt card, a You ran card, a command card, a tool row, an Agent row with
 * its model and effort, and a hint line in a mode with a label. The events and props are in the d.ts's shapes
 * (2.1.346): `AgentSpawnInput` (588), `AgentSpawnResult` (777), `TurnStepInput` (22045), and the render props of
 * `UserMessage` (15170), `ToolUse` (15315), `CommandOutput` (15488) and `PromptHint` (15743); the engine's mode is
 * `EngineState.mode` (7312).
 */
async function cardTexts($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], env: Record<string, string>): Promise<string[]> {
  mock.clock(on)
  mock.env(on, env)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('command.list', () => ({ value: [{ name: 'compact', description: '', source: 'builtin' as const }] }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>{e.component === 'PromptHint' ? (e.props as { hint: string }).hint : 'engine'}</Text>
  })
  on('session.root', () => ({ value: 'C:/dev' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.spawn', (_, e) => ({ model: 'claude-opus-5-5', agentId: `a-${e.tool_use_id}` }))
  on('turn.step', async function* () {
    return { turnId: 'u1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  on('state.get', (_, e, next) => {
    const at = e as { plugin: string; key: string }
    return at.plugin === 'engine' && at.key === 'mode' ? { value: { value: 'bypassPermissions', version: 1 } as never } : next(e)
  })
  await $.session.start({ cwd: 'C:/dev', surface: 'terminal', isInteractive: true })
  await $.agent.spawn({ prompt: 'Do it', description: 'Do it', subagentType: 'worker', tool_use_id: 'tu1', background: false } as never)

  for await (const _ of $.turn.step({ turnId: 'u1', index: 0, model: 'claude-opus-5-5', effort: 'high', messageCount: 1, agentId: 'a-tu1' })) {
    // the chunks are the engine's
  }

  await $.prompt.submit({ text: 'hello', wait: false, origin: { kind: 'composer' } })
  const terminal = { plugin: 'better-tui', surface: 'terminal' } as const
  const texts: string[] = []

  for (const target of [
    MESSAGE('m1', 'hello'),
    MESSAGE('m2', '/compact'),
    COMMAND(),
    { ...terminal, component: 'ToolUse', requestId: 't1', props: { tool_use_id: 't1', tool: 'Bash', input: { command: 'ls' }, isRunning: true, isErrored: false, isInterrupted: false } },
    { ...terminal, component: 'ToolUse', requestId: 'tu1', props: { tool_use_id: 'tu1', tool: 'Agent', input: { description: 'Do it', subagent_type: 'worker' }, isRunning: true, isErrored: false, isInterrupted: false } },
    { ...terminal, component: 'ToolUse', requestId: 'tu2', props: { tool_use_id: 'tu2', tool: 'Agent', input: { description: 'Do it', subagent_type: 'worker' }, isRunning: true, isErrored: false, isInterrupted: false } },
    { ...terminal, component: 'PromptHint', requestId: 'h1', props: { isDraft: false, isWorking: false, hint: '(shift+tab to cycle)' }, viewport: { columns: 200, rows: 30 } },
  ] as const) {
    const ui = await $.ui.mount(target as never)
    texts.push((await ui.findAll({ type: 'Text' })).map(t => t.text).join(''))
    await ui.unmount()
  }

  return texts
}

test("with BETTER_TUI_NERD_FONT at 0 the cards' heads, the tool rows, the agent rows and the hint line draw their Symbol icons", async ($, on) => {
  const texts = await cardTexts($, on, { BETTER_TUI_NERD_FONT: '0' })

  expect(texts.filter(t => GLYPH.test(t))).toEqual([])
  const [prompt, ran, command, tool, agent, unknown, hint] = texts
  // Doofess/better-tui#31: ▲ (U+25B2) and ⌘ (U+2318), two cells after each, as after the Nerd Font icons.
  expect(prompt).toStartWith('▲  You prompted · ')
  expect(ran).toBe('⌘  You ran /compact')
  expect(command).toStartWith('⌘  /review ultra')
  // Doofess/better-tui#33: ❯ (U+276F), one cell after it. Every kind of tool: tools.test.tsx.
  expect(tool).toBe('❯ Running ls')
  // Doofess/better-tui#34: ⬢ (U+2B22), ✻ (U+273B) and ↯ (U+21AF), one cell after each, as after the Nerd Font icons.
  expect(agent).toStartWith('⬢ Running Subagent → worker · ✻ Opus ↯ high  ')
  expect(unknown).toStartWith('⬢ Running Subagent → worker  Do it')
  // ⛊ (U+26CA), one cell after it, as after the Nerd Font shield.
  expect(hint).toBe('⛊ (shift+tab to cycle)')
})

// Linux's own set (Doofess/better-tui#35): ◆ (U+25C6) for a subagent and ♜ (U+265C) for the shield, two cells after
// every icon. An MCP tool's ⇄: tools.test.tsx.
test('with BETTER_TUI_NERD_FONT at 0 on Linux every card, row and the hint line draws its Symbol icon and two cells', async ($, on) => {
  runsOn(on, () => 'linux')
  const [prompt, ran, command, tool, agent, unknown, hint] = await cardTexts($, on, { BETTER_TUI_NERD_FONT: '0' })

  expect(prompt).toStartWith('▲  You prompted · ')
  expect(ran).toBe('⌘  You ran /compact')
  expect(command).toStartWith('⌘  /review ultra')
  expect(tool).toBe('❯  Running ls')
  expect(agent).toStartWith('◆  Running Subagent → worker · ✻  Opus ↯  high  ')
  expect(unknown).toStartWith('◆  Running Subagent → worker  Do it')
  expect(hint).toBe('♜  (shift+tab to cycle)')
})

test('with the Nerd Font on Linux every card, row and the hint line draws what it draws elsewhere', async ($, on) => {
  runsOn(on, () => 'linux')
  const [prompt, ran, command, tool, agent, unknown, hint] = await cardTexts($, on, ICONS)

  expect(prompt).toStartWith(`${HEADER} · `)
  expect(ran).toBe('\u{F120}  You ran /compact')
  expect(command).toStartWith('\u{F120}  /review ultra')
  expect(tool).toBe('\u{F120} Running ls')
  expect(agent).toStartWith('\u{F0C0} Running Subagent → worker · \u{F06A9} Opus \u{F0E7} high  ')
  expect(unknown).toStartWith('\u{F0C0} Running Subagent → worker  Do it')
  expect(hint).toBe('\u{F0BC5} (shift+tab to cycle)')
})

test("in VS Code's terminal on Windows with no Nerd Font the cards, the rows and the hint line draw its stand-ins, two cells after each icon", async ($, on) => {
  runsOn(on)
  const [prompt, ran, command, tool, agent, unknown, hint] = await cardTexts($, on, IN_VSCODE)

  // Doofess/better-tui#36: ❖ (U+2756) for ⌘ and ☗ (U+2617) for ⬢; every other icon here is the base set's.
  expect(prompt).toStartWith('▲  You prompted · ')
  expect(ran).toBe('❖  You ran /compact')
  expect(command).toStartWith('❖  /review ultra')
  expect(tool).toBe('❯  Running ls')
  expect(agent).toStartWith('☗  Running Subagent → worker · ✻  Opus ↯  high  ')
  expect(unknown).toStartWith('☗  Running Subagent → worker  Do it')
  expect(hint).toBe('⛊  (shift+tab to cycle)')
})

test('with the Nerd Font, every card keeps its glyph', async ($, on) => {
  const texts = await cardTexts($, on, ICONS)

  expect(texts.map(t => GLYPH.test(t))).toEqual([true, true, true, true, true, true, true])
  const [prompt, ran, command] = texts
  expect(prompt).toStartWith(`${HEADER} · `)
  expect(ran).toBe('\u{F120}  You ran /compact')
  expect(command).toStartWith('\u{F120}  /review ultra')
})

/**
 * A finished background task's row: its summary, and the task it names (d.ts 2.1.358 UserMessageTask at 23695), which for a
 * shell has no type and no duration. Whose command it was is known once its conversation has kept it (`noticeKept`).
 */
const NOTICE = (text: string, { task = {}, props = {}, columns = 130 }: { task?: object; props?: object; columns?: number } = {}) => ({
  ...MESSAGE('n1', text, { kind: 'task-notification' }),
  props: { text, origin: { kind: 'task-notification' }, isExpanded: false, task: { id: 'b1', status: 'completed', toolUseId: 't1', ...task }, ...props },
  viewport: { columns, rows: 30 },
}) as ReturnType<typeof MESSAGE>

/** A row of two lines or one, as drawn once its files are looked up: `engine` for Claude Code's own. */
const drawnRow = async ($: Parameters<TestBody>[0], time: ReturnType<typeof world>, target: Parameters<typeof $.ui.mount>[0]) => {
  const ui = await $.ui.mount(target)
  await time.advance(1)
  const boxes = await ui.findAll({ type: 'Box' })
  const texts = await ui.findAll({ type: 'Text' })
  const links = (await ui.findAll({ type: 'Link' })).map(each => each.props.href)
  const row = textOf(await ui.drawn())
  await ui.unmount()

  return { row, margin: boxes[0]?.props.marginTop, boxes, texts, links }
}

for (const [background, link, runs] of [
  ['#0c0c0c', '#6cb8d8', '#ffb000'],
  ['#fafafa', '#2e5ec7', '#00853b'],
] as const) {
  test(`on ${background} the notice of a background command names its files as a tool row does, its dot by how it ended and its words Claude Code's`, async ($, on) => {
    const { time } = await project($, on, ['README.md', 'setup.exe'], { env: { TERMINAL_BACKGROUND: background } })
    await noticeKept($, 'n1')

    // Read off 2.1.358's screen cell by cell (the note at `RESULT`, section 2): the dot in the theme's own colour, as on the
    // notices beside it that Claude Code draws, the words in none, broken by words from column 2 to the last.
    for (const [status, dot, ends, columns] of [
      ['completed', 'success', 'completed', 130],
      ['completed', 'success', 'completed (exit code 1: No matches found)', 45],
      ['failed', 'error', 'failed with exit code 101', 130],
      ['killed', 'warning', 'was stopped because the system is running low on memory', 45],
    ] as const) {
      const said = (name: string, program: string) => `Background command "Read ${name} and ${program}" ${ends}`
      const { row, margin, boxes, texts, links } = await drawnRow($, time, NOTICE(said('README.md', 'setup.exe'), { task: { status }, columns }))
      expect(row).toBe(`● ${said(FILE('README.md'), RUNS('setup.exe'))}`)
      expect([margin, links]).toEqual([1, [`file:///${CWD}/README.md`]])
      expect(texts.map(each => each.props.color)).toEqual([dot, undefined, link, runs])
      const [mark, body] = boxes.slice(-2)
      expect([mark?.text, mark?.props.flexShrink, body?.props.width]).toEqual(['● ', 0, columns - 2])
    }

    // One of several lines has a blank for each line's end.
    expect((await drawnRow($, time, NOTICE('Background command "cd docs\ncat README.md" completed (exit code 0)'))).row).toBe(`● Background command "cd docs cat ${FILE('README.md')}" completed (exit code 0)`)
  })
}

test('the notice of an agent says how long it ran, in the dim grey after its words, and each way it ended', async ($, on) => {
  const { time } = await project($, on, ['README.md'])
  const { dim } = INK

  for (const [status, dot, ends] of [
    ['completed', 'success', 'finished'],
    ['completed', 'success', 'is waiting on its own background work'],
    ['completed', 'success', 'stopped at its 40-turn limit (partial result; SendMessage to task-id to continue)'],
    ['failed', 'error', 'failed: Agent terminated early due to an API error: API Error: Unable to connect to API'],
    ['killed', 'warning', 'was stopped by Claude'],
    ['killed', 'warning', 'was stopped by user'],
  ] as const) {
    const { row, texts } = await drawnRow($, time, NOTICE(`Agent "Fix README.md links" ${ends}`, { task: { status, durationMs: 29_360 } }))
    // No one says where this agent worked: the name with its icon alone (agents.test.tsx has one whose folder is known).
    expect(row).toBe(`● Agent "Fix \u{F15C}\u00A0README.md links" ${ends} · 29s`)
    expect(texts.map(each => [each.text, each.props.color]).filter((_, i) => i !== 1)).toEqual([['● ', dot], ['\u{F15C}\u00A0README.md', undefined], ['· 29s', dim]])
  }

  // As Claude Code says them (the same note, section 2): whole seconds under a minute, the nearest one from there on.
  for (const [durationMs, said] of [
    [999, '0s'], [59_600, '59s'], [59_999, '59s'], [60_000, '1m 0s'], [60_499, '1m 0s'], [60_500, '1m 1s'], [119_500, '2m 0s'], [3_362_763, '56m 3s'],
    [3_599_500, '1h 0m 0s'], [4_977_278, '1h 22m 57s'], [86_399_500, '1d 0h 0m'], [90_059_600, '1d 1h 1m'],
  ] as const) {
    expect((await drawnRow($, time, NOTICE('Agent "Fix README.md" finished', { task: { durationMs } }))).row).toEndWith(`finished · ${said}`)
  }
})

test('the names in a notice give up the blanks, then the icon, where its row has no room for them, how long it ran counted', async ($, on) => {
  const { time } = await project($, on, ['README.md', 'setup.exe'])
  await noticeKept($, 'n1')

  // The text has the columns but 2 (the note at `RESULT`, section 2). That of README.md is 45 cells, and 51 with ` · 29s`.
  for (const [columns, task, name] of [
    [47, {}, 'README.md'],
    [48, {}, 'README.md'],
    [49, {}, ICON_ONLY('README.md')],
    [51, {}, FILE('README.md')],
    [47, {}, 'setup.exe'],
    [49, {}, RUNS('setup.exe')],
    [53, { durationMs: 29_360 }, 'README.md'],
    [55, { durationMs: 29_360 }, ICON_ONLY('README.md')],
    [56, { durationMs: 29_360 }, ICON_ONLY('README.md')],
    [57, { durationMs: 29_360 }, FILE('README.md')],
    // Two rows as it is: broken before `29s`, the first has 2 cells free.
    [52, { durationMs: 29_360 }, ICON_ONLY('README.md')],
  ] as const) {
    const plain = name.endsWith('.exe') ? 'setup.exe' : 'README.md'
    const { row, links } = await drawnRow($, time, NOTICE(`Background command "Read ${plain}" completed`, { task, columns }))
    expect([columns, row]).toEqual([columns, `● Background command "Read ${name}" completed${'durationMs' in task ? ' · 29s' : ''}`])
    expect(links.length).toBe(plain === 'README.md' ? 1 : 0)
  }
})

test("any other notice, and one that names no file, is Claude Code's own", async ($, on) => {
  const { time } = await project($, on, ['README.md'])
  const named = 'Background command "Read README.md" completed'
  await noticeKept($, 'n1')

  for (const target of [
    NOTICE('Background command "Run the tests" completed'),
    NOTICE('Background command "Read gone.md" completed'),
    // Two in a row, which Claude Code merges, a monitor's, and a task's of another kind.
    NOTICE('2 background commands completed', { task: { id: undefined } }),
    NOTICE('Monitor event: "errors in README.md"', { task: { status: undefined } }),
    NOTICE('Monitor "errors in README.md" stream ended'),
    NOTICE('Dynamic workflow "review README.md" completed'),
    NOTICE(named, { task: { type: 'remote_agent' } }),
    // An end no one has seen its dot for.
    NOTICE(named, { task: { status: 'stopped' } }),
    NOTICE('Agent "Read README.md" was resumed by the user', { task: { status: undefined } }),
    NOTICE(named, { props: { task: undefined } }),
    NOTICE(named.replace('Read', 'Re\u001bad')),
    NOTICE(named.replace('Read', 'cd docs\n  cat')),
    NOTICE(named, { props: { isExpanded: true } }),
    // The same words from another session.
    NOTICE(named, { props: { origin: { kind: 'peer' } } }),
  ]) {
    expect((await drawnRow($, time, target)).row).toBe('engine')
  }

  expect((await drawnRow($, time, NOTICE(named))).row).toContain(FILE('README.md'))
})

/**
 * The result of a call that asked Claude's questions, and a question of it, in the shapes the owner's transcripts hold
 * (agent-wiki shared/notes/claude-code/2027-01-01-how-claude-code-draws-question-answers-and-task-notices-2.1.358.md,
 * "Fixtures"; d.ts 2.1.358 AskUserQuestion at 30921).
 */
const RESULT = (output: unknown, { props = {}, columns = 130 }: { props?: object; columns?: number } = {}) =>
  ({
    plugin: 'better-tui',
    surface: 'terminal',
    component: 'ToolResult',
    requestId: 'q1',
    props: { tool_use_id: 'q1', tool: 'AskUserQuestion', output, isErrored: false, isExpanded: false, ...props },
    viewport: { columns, rows: 30 },
  }) as const
const QUESTION = (question: string, ...labels: string[]) => ({ question, header: 'Pick', options: (labels.length === 0 ? ['Yes', 'No'] : labels).map(label => ({ label, description: 'd' })), multiSelect: false })
const ANSWERS = (answers: Record<string, unknown>, more: object = {}) => ({ questions: Object.keys(answers).map(question => QUESTION(question)), answers, annotations: {}, ...more })

/** The rows such a result is drawn as, its body's lines from the heading on. */
const SAID = (heading: string, ...lines: string[]) => `● ${heading}  \u23BF  ${lines.join('\n')}`

for (const [background, link, runs] of [
  ['#0c0c0c', '#6cb8d8', '#ffb000'],
  ['#fafafa', '#2e5ec7', '#00853b'],
] as const) {
  test(`on ${background} the answers to Claude's questions name their files as a tool row does, the rest as Claude Code draws it, broken where it breaks`, async ($, on) => {
    const { time } = await project($, on, ['README.md', 'setup.exe'], { env: { TERMINAL_BACKGROUND: background } })
    const { dim } = palette(background)

    // Read off 2.1.358's screen cell by cell (that note, section 1): the dot and the lines dim, the dot in the theme's own
    // grey, the heading in no colour, and the lines broken by words from column 5 to the last.
    for (const columns of [130, 45]) {
      const { row, margin, boxes, texts, links } = await drawnRow($, time, RESULT(ANSWERS({ 'Keep README.md?': 'Yes', 'What then?': 'Only setup.exe' }), { columns }))
      expect(row).toBe(SAID("Answered Claude's questions:", `· Keep ${FILE('README.md')}? → Yes`, `· What then? → Only ${RUNS('setup.exe')}`))
      expect([margin, links]).toEqual([1, [`file:///${CWD}/README.md`]])
      expect(texts.map(each => each.props.color)).toEqual(['inactive', undefined, dim, dim, link, runs])
      const [mark, body] = boxes.slice(-2)
      expect([mark?.text, mark?.props.flexShrink, body?.props.width]).toEqual(['  \u23BF  ', 0, columns - 5])
    }
  })
}

test('an answer typed, one of several options and one of a question beside another left open read as they are stored', async ($, on) => {
  const { time } = await project($, on, ['README.md', 'docs/manual.md', 'GLOSSARY.md'])
  const open = QUESTION('And README.md?')

  for (const [output, ...lines] of [
    [ANSWERS({ 'Which release part?': 'neither, hold it until docs/manual.md is approved' }), `· Which release part? → neither, hold it until ${FILE('docs/manual.md')} is approved`],
    [{ ...ANSWERS({ 'Which files?': 'README.md, GLOSSARY.md' }), questions: [{ ...QUESTION('Which files?', 'README.md', 'GLOSSARY.md'), multiSelect: true }] }, `· Which files? → ${FILE('README.md')}, ${FILE('GLOSSARY.md')}`],
    [{ questions: [QUESTION('Keep README.md?'), open], answers: { 'Keep README.md?': 'No' } }, `· Keep ${FILE('README.md')}? → No`],
    // Claude Code draws no preview of an option, and a field set to nothing is none.
    [ANSWERS({ 'Keep README.md?': 'Yes' }, { annotations: { 'Keep README.md?': { preview: 'row one GLOSSARY.md\nrow two' } }, response: undefined }), `· Keep ${FILE('README.md')}? → Yes`],
    // A line's end is a blank in a question, and one in an answer.
    [ANSWERS({ 'Two files:\n- README.md\n- b.txt': 'First README.md\nthen\n\nthe rest' }), `· Two files: - ${FILE('README.md')} - b.txt → First ${FILE('README.md')}`, 'then', '', 'the rest'],
  ] as [unknown, ...string[]][]) {
    expect((await drawnRow($, time, RESULT(output))).row).toBe(SAID("Answered Claude's questions:", ...lines))
  }
})

test('the names in answers give up the blanks, then the icon, where their own row has no room for them, and never the link', async ($, on) => {
  const { time } = await project($, on, ['README.md', 'docs/a.md', 'setup.exe'])
  const answers = { 'Keep README.md?': 'Yes', 'What then?': 'setup.exe', 'And docs/a.md?': 'No' }

  // The lines have the columns but 5 (the note at `RESULT`, section 1), and are 23, 24 and 21 cells. In 23 the second is two
  // rows with no look too, its name alone on the last.
  for (const [columns, first, second, third] of [
    [28, 'README.md', RUNS('setup.exe'), ICON_ONLY('docs/a.md')],
    [29, 'README.md', 'setup.exe', ICON_ONLY('docs/a.md')],
    [30, ICON_ONLY('README.md'), 'setup.exe', FILE('docs/a.md')],
    [31, ICON_ONLY('README.md'), RUNS('setup.exe'), FILE('docs/a.md')],
    [32, FILE('README.md'), RUNS('setup.exe'), FILE('docs/a.md')],
  ] as const) {
    const { row, links } = await drawnRow($, time, RESULT(ANSWERS(answers), { columns }))
    expect([columns, row]).toEqual([columns, SAID("Answered Claude's questions:", `· Keep ${first}? → Yes`, `· What then? → ${second}`, `· And ${third}? → No`)])
    expect(links).toEqual([`file:///${CWD}/README.md`, `file:///${CWD}/docs/a.md`])
  }
})

/** The call that asked them, as its row is drawn before its result (d.ts 2.1.358 ToolUse at 15400; the order observed: that note's probe). */
const ASKED = (questions: readonly object[], { id = 'q1', ...props }: { id?: string; [prop: string]: unknown } = {}, viewport = { columns: 130, rows: 30 }) =>
  ({
    plugin: 'better-tui',
    surface: 'terminal',
    component: 'ToolUse',
    requestId: id,
    props: { tool_use_id: id, tool: 'AskUserQuestion', input: { questions }, isRunning: false, isErrored: false, isInterrupted: false, isExpanded: false, ...props },
    viewport,
  }) as const

test("the row of Claude's question names its file as a tool row does, in one line, what does not fit cut from its end", async ($, on) => {
  const { time } = await project($, on, ['README.md', 'setup.exe'])
  const row = async (question: string, columns: number, props: Record<string, unknown> = {}) => {
    const { row: said, links } = await drawnRow($, time, ASKED([QUESTION(question)], props, { columns, rows: 30 }))
    return [said?.replace('\u{F059} ', ''), links.length]
  }

  expect(await row('Keep README.md, not setup.exe?', 130)).toEqual([`Asked you Keep ${FILE('README.md')}, not ${RUNS('setup.exe')}?`, 1])
  expect(await row('Keep README.md?', 130, { isRunning: true })).toEqual([`Asking you Keep ${FILE('README.md')}?`, 1])
  expect(await row('Keep README.md?', 130, { isErrored: true })).toEqual([`Asked you Keep ${FILE('README.md')}? ✗`, 1])
  expect(await row('Keep it?', 130)).toEqual(['Asked you Keep it?', 0])

  // The icon and the words before the question take 12 cells, the question 15, and the name's icon and blanks 4 more.
  for (const [columns, said, links] of [
    [31, `Keep ${FILE('README.md')}?`, 1],
    [30, 'Keep \u{F15C}\u00A0README.md?', 1],
    [27, 'Keep README.md?', 1],
    [26, 'Keep \u{F15C}\u00A0README…', 0],
    [16, 'Kee…', 0],
  ] as const) {
    expect([columns, ...(await row('Keep README.md?', columns))]).toEqual([columns, `Asked you ${said}`, links])
  }
})

/** A call of `tool` as its row is drawn (d.ts 2.1.358 ToolUse at 15400), done unless `props` say otherwise. */
const CALL = (tool: string, input: unknown, props: object = {}, columns = 130) =>
  ({
    plugin: 'better-tui',
    surface: 'terminal',
    component: 'ToolUse',
    requestId: 's1',
    props: { tool_use_id: 's1', tool, input, isRunning: false, isErrored: false, isInterrupted: false, isExpanded: false, ...props },
    viewport: { columns, rows: 30 },
  }) as const

for (const [background, link, runs] of [
  ['#0c0c0c', ['#6cb8d8', '#092936'], '#ffb000'],
  ['#fafafa', ['#2e5ec7', '#dbe5fb'], '#00853b'],
] as const) {
  test(`on ${background} the head of a command's card names the files of its arguments as a tool row does`, async ($, on) => {
    const { time } = await project($, on, ['README.md', 'setup.exe', 'export'], { env: { TERMINAL_BACKGROUND: background } })
    const { permission, error } = palette(background)

    for (const isErrored of [false, true]) {
      const { row, texts, links } = await drawnRow($, time, COMMAND({ command: 'export', args: 'README.md setup.exe gone.md', isErrored }))
      const [head, name, program] = texts
      expect([row, links]).toEqual([`\u{F120}  /export ${FILE('README.md')} ${RUNS('setup.exe')} gone.mdengine`, [`file:///${CWD}/README.md`]])
      expect([head?.props.color, head?.props.bold]).toEqual([isErrored ? error : permission, true])
      expect([name?.text, name?.props.color, name?.props.backgroundColor, name?.props.underline]).toEqual([FILE('README.md'), ...link, true])
      expect([program?.text, program?.props.color]).toEqual([RUNS('setup.exe'), runs])
    }

    // The command's own name is none, though it reads as a path from the drive.
    expect((await drawnRow($, time, COMMAND({ command: 'dev/claude-setup/README.md', args: '' }))).links).toEqual([])
  })

  test(`on ${background} a command's output of plain text names its files as a tool row does, the rest as Claude Code draws it`, async ($, on) => {
    const files = Object.fromEntries([`${CWD}/out.txt`, `${CWD}/setup.exe`, `${CWD}/my_notes.md`, `${HOME}/.claude/CLAUDE.md`].map(path => [path, 'x']))
    const { time } = await project($, on, [], { env: { TERMINAL_BACKGROUND: background }, files })
    const { dim } = palette(background)

    // Read off 2.1.358's screen cell by cell (agent-wiki shared/notes/claude-code/
    // 2026-12-31-every-place-a-file-name-shows-2.1.358.md, folded row 12): the mark in the dim grey, the words in no colour
    // of their own, no blank row above, and the `\` before a full stop kept, which Markdown would take out.
    for (const [text, drawn, hrefs] of [
      ['Conversation exported to: C:\\dev\\claude-setup\\out.txt', `Conversation exported to: ${FILE('C:\\dev\\claude-setup\\out.txt')}`, [`file:///${CWD}/out.txt`]],
      ['Opened memory file at ~\\.claude\\CLAUDE.md', `Opened memory file at ${FILE('~\\.claude\\CLAUDE.md')}`, [`file:///${HOME}/.claude/CLAUDE.md`]],
      ['Wrote my_notes.md, not setup.exe', `Wrote ${FILE('my_notes.md')}, not ${RUNS('setup.exe')}`, [`file:///${CWD}/my_notes.md`]],
    ] as const) {
      const { row, boxes, texts, links } = await drawnRow($, time, { ...COMMAND({ args: '', text }), viewport: { columns: 130, rows: 30 } })
      expect([row, links]).toEqual([`\u{F120}  /review  \u23BF  ${drawn}`, [...hrefs]])
      const [, mark, body, name] = texts
      expect([mark?.text, mark?.props.color]).toEqual(['  \u23BF  ', dim])
      expect([body?.props.color, body?.props.dimColor]).toEqual([undefined, undefined])
      expect([name?.props.color, name?.props.backgroundColor, name?.props.underline]).toEqual([...link, true])
      expect(boxes.map(each => each.props.marginTop)).toEqual(boxes.map(() => undefined))
      // The card's bars and the blank beside each take 4 cells, the mark 5.
      expect(boxes.at(-1)?.props.width).toBe(121)
    }
  })

  test(`on ${background} an output of several lines, one too wide for its row and an error's name their files as a tool row does, in the cells Claude Code draws them in`, async ($, on) => {
    const { time } = await project($, on, ['README.md', 'docs/a.md', 'setup.exe', `docs/${'y'.repeat(60)}.md`], { env: { TERMINAL_BACKGROUND: background } })
    const { dim } = palette(background)
    const root = 'C:\\dev\\claude-setup\\'
    const long = `${root}docs\\${'y'.repeat(60)}.md`

    // Claude Code's own cells of each (agent-wiki shared/notes/claude-code/
    // 2027-01-01-names-in-shell-descriptions-and-command-cards-2.1.358.md, "Claude Code's own cells in the card"): every row
    // from the same column, an error in the theme's own red and any other in no colour of its own.
    for (const [text, columns, isErrored, drawn, hrefs] of [
      ['Kept:\nREADME.md\ngone.md', 130, false, `Kept:\n${FILE('README.md')}\ngone.md`, ['README.md']],
      // 52 cells where a row has 51: the path is on the second, which has room for its icon and blanks.
      [`Conversation exported to: ${root}docs\\a.md`, 60, false, `Conversation exported to: ${FILE(`${root}docs\\a.md`)}`, ['docs/a.md']],
      // Longer than a row, and so on two: still the link, with no cell for more.
      [`Conversation exported to: ${long}`, 60, false, `Conversation exported to: ${long}`, [`docs/${'y'.repeat(60)}.md`]],
      ['Error: could not write README.md', 130, true, `Error: could not write ${FILE('README.md')}`, ['README.md']],
      [`Failed to export conversation: EPERM: operation not permitted, open ${root}README.md`, 60, true, `Failed to export conversation: EPERM: operation not permitted, open ${FILE(`${root}README.md`)}`, ['README.md']],
      ['Error: setup.exe is running', 130, true, `Error: ${RUNS('setup.exe')} is running`, []],
    ] as const) {
      const { row, boxes, texts, links } = await drawnRow($, time, { ...COMMAND({ args: '', text, isErrored }), viewport: { columns, rows: 30 } })
      expect([row, links]).toEqual([`\u{F120}  /review  \u23BF  ${drawn}`, hrefs.map(path => `file:///${CWD}/${path}`)])
      const [, mark, body, name] = texts
      expect([mark?.text, mark?.props.color]).toEqual(['  \u23BF  ', dim])
      expect([body?.props.color, body?.props.bold, body?.props.backgroundColor]).toEqual([isErrored ? 'error' : undefined, undefined, undefined])
      expect(name?.props.color).toBe(hrefs.length === 0 ? runs : link[0])
      expect(boxes.at(-1)?.props.width).toBe(columns - 9)
    }
  })

  test(`on ${background} the row of a shell command names the files of its description as a tool row does, in one line`, async ($, on) => {
    // The session's own call (d.ts 2.1.358 SessionMessage at 17798, ToolUseSummary at 21850).
    on('session.messages', () => ({ value: [{ role: 'assistant', text: '', toolUses: [{ tool_use_id: 's1', tool: 'Bash', input: { command: 'ls' } }] }] }) as never)
    const { time } = await project($, on, ['README.md', 'setup.exe'], { env: { TERMINAL_BACKGROUND: background } })
    const description = 'Check README.md, not setup.exe'
    const names = `${FILE('README.md')}, not ${RUNS('setup.exe')}`

    for (const tool of ['Bash', 'PowerShell']) {
      for (const [props, said] of [
        [{}, `Ran Check ${names}`],
        [{ isErrored: true }, `Ran Check ${names} ✗`],
        [{ isInterrupted: true }, `Ran Check ${names} (stopped)`],
        [{ isRunning: true }, `Running Check ${names}`],
      ] as const) {
        const { row, texts, links } = await drawnRow($, time, CALL(tool, { command: 'cat README.md', description }, props))
        expect([tool, row, links]).toEqual([tool, `\u{F120} ${said}`, [`file:///${CWD}/README.md`]])
        expect(texts.filter(({ text }) => text === FILE('README.md')).map(each => [each.props.color, each.props.backgroundColor, each.props.underline])).toEqual([[...link, true]])
        expect(texts.find(({ text }) => text === RUNS('setup.exe'))?.props.color).toBe(runs)
      }
    }

    // The icon and the verb take 6 cells, the description 15, and the name's icon and blanks 4 more.
    for (const [columns, said, links] of [
      [25, `Check ${FILE('README.md')}`, 1],
      [24, 'Check \u{F15C}\u00A0README.md', 1],
      [21, 'Check README.md', 1],
      [20, 'Check \u{F15C}\u00A0READM…', 0],
      [10, 'Che…', 0],
    ] as const) {
      const drawn = await drawnRow($, time, CALL('Bash', { command: 'ls', description: 'Check README.md' }, {}, columns))
      expect([columns, drawn.row, drawn.links.length]).toEqual([columns, `\u{F120} Ran ${said}`, links])
    }
  })
}

test("a command's output that Claude Code may read as Markdown, one of a shape not seen, and one that names no file, is its own", async ($, on) => {
  const { time } = await project($, on, ['README.md', '_a_.md'])
  const draw = async (text: string, { columns = 130, ...props }: { columns?: number; isErrored?: boolean } = {}) =>
    (await drawnRow($, time, { ...COMMAND({ args: '', text, ...props }), viewport: { columns, rows: 30 } })).row?.replace('\u{F120}  /review', '')

  for (const text of [
    'See it',
    'See gone.md',
    // Markdown's: seen on 2.1.358 drawn in its own colours, a link among them.
    'See README.md (`README.md`, [GLOSSARY.md](GLOSSARY.md))',
    '**README.md** kept',
    '# README.md',
    '- README.md',
    '1. README.md',
    '> README.md',
    '| README.md |',
    '<b>README.md',
    'README.md &amp; more',
    '~~gone~~ README.md',
    'README.md is at https://a.b/c',
    'README.md closes a/b#12',
    'README.md for me@a.bc',
    'README.md and _a_.md',
    'README.md in C:\\dev\\_x',
    // So in a later line, or over two: a list, a heading by the line under it, a table of one column, a line's forced end.
    'Kept:\n- README.md',
    'README.md\n===',
    'README.md\n--',
    'README.md\n:-:',
    'README.md in C:\\dev\\\nor there',
    '~gone\nREADME.md~',
    // A blank line, an indented one, a blank at an end, a tab and a colour.
    'Kept:\n\nREADME.md',
    'Kept:\n  README.md',
    'Kept: \nREADME.md',
    'Kept README.md\n',
    ' README.md',
    'Kept\tREADME.md',
    '\u001b[1mREADME.md\u001b[22m',
  ]) {
    expect([text, await draw(text)]).toEqual([text, 'engine'])
  }

  // An error of several lines was not seen.
  expect(await draw('Error:\nREADME.md is locked', { isErrored: true })).toBe('engine')
})

test("what another plugin draws for a command's output stays in the card, whatever the output says", async ($, on) => {
  let theirs = true
  // A plugin beneath, as its own hook on its command answers (d.ts 2.1.358 CommandOutput at 15569: "a hook's own tree draws in
  // the row's place").
  on('ui.render', { component: 'CommandOutput' }, ($, e, next) => {
    const { Box, Text } = $.ui.resolve(e)
    return theirs ? <Box><Text color="success">Saved, see README.md</Text></Box> : next(e)
  })
  const { time } = await project($, on, ['README.md'])
  const card = COMMAND({ args: '', text: 'Kept README.md' })

  expect((await drawnRow($, time, card)).row).toBe('\u{F120}  /reviewSaved, see README.md')
  theirs = false
  expect((await drawnRow($, time, card)).row).toBe(`\u{F120}  /review  \u23BF  Kept ${FILE('README.md')}`)
})

test("the names in a command's output give up the blanks, then the icon, where its row has no room for them, and never the link", async ($, on) => {
  const { time } = await project($, on, ['README.md', 'docs/a.md', 'setup.exe'])
  const [path, name] = ['C:\\dev\\claude-setup\\README.md', 'README.md']

  // The columns less those of the card's sides and the mark, 9, are the output's (2.1.358, observed: agent-wiki shared/notes/
  // claude-code/2027-01-01-names-in-shell-descriptions-and-command-cards-2.1.358.md, "Claude Code's own cells in the card").
  for (const [text, drawings, links] of [
    // 55 cells, the icon 2 more, the blanks 2.
    [`Conversation exported to: ${path}`, { 64: path, 65: path, 66: ICON_ONLY(path), 67: ICON_ONLY(path), 68: FILE(path) }, 1],
    // 34 cells: every name's blanks go before any icon, and what stands last gives up first.
    [
      `Kept ${name} docs/a.md setup.exe`,
      {
        43: `${name} docs/a.md setup.exe`,
        45: `${ICON_ONLY(name)} docs/a.md setup.exe`,
        47: `${ICON_ONLY(name)} ${ICON_ONLY('docs/a.md')} setup.exe`,
        49: `${ICON_ONLY(name)} ${ICON_ONLY('docs/a.md')} ${RUNS('setup.exe')}`,
        51: `${FILE(name)} ${ICON_ONLY('docs/a.md')} ${RUNS('setup.exe')}`,
        53: `${FILE(name)} ${FILE('docs/a.md')} ${RUNS('setup.exe')}`,
      },
      2,
    ],
  ] as const) {
    for (const [columns, names] of Object.entries(drawings)) {
      const drawn = await drawnRow($, time, { ...COMMAND({ args: '', text }), viewport: { columns: Number(columns), rows: 30 } })
      expect([columns, drawn.row, drawn.links.length]).toEqual([columns, `\u{F120}  /review  \u23BF  ${text.slice(0, text.indexOf(text.includes(path) ? path : name))}${names}`, links])
    }
  }
})

test("the names in the head of a command's card take the cells their own row has to spare, and its rows stay as they are with none", async ($, on) => {
  const { time } = await project($, on, ['README.md', 'docs/a.md', 'setup.exe', 'my notes/plan.md'])

  // The card's sides take 4 columns, and the head's `\uF120  /export ` 11 cells.
  for (const [columns, args, drawn] of [
    [24, 'README.md', 'README.md'],
    [25, 'README.md', 'README.md'],
    [26, 'README.md', ICON_ONLY('README.md')],
    [27, 'README.md', ICON_ONLY('README.md')],
    [28, 'README.md', FILE('README.md')],
    [24, 'setup.exe', 'setup.exe'],
    [26, 'setup.exe', RUNS('setup.exe')],
    // Two rows, broken after `README.md, `: in 27 columns the first has 2 cells free and in 29 4, as its last blank takes one of
    // the next row once it is full.
    [26, 'README.md, docs/a.md', `README.md, ${FILE('docs/a.md')}`],
    [27, 'README.md, docs/a.md', `${ICON_ONLY('README.md')}, ${FILE('docs/a.md')}`],
    [28, 'README.md, docs/a.md', `${ICON_ONLY('README.md')}, ${FILE('docs/a.md')}`],
    [29, 'README.md, docs/a.md', `${FILE('README.md')}, ${FILE('docs/a.md')}`],
    // The first row is full, and the blank after it takes a cell of the second, which has one left.
    [24, 'README.md the_docs docs/a.md', 'README.md the_docs docs/a.md'],
    // Each line of the arguments has rows of its own.
    [24, 'README.md\ndocs/a.md', `README.md\n${FILE('docs/a.md')}`],
    // A name on two rows, one on a third, and a word wider than a row, which is cut anywhere.
    [24, '"my notes/plan.md" docs/a.md', `"my notes/plan.md" ${FILE('docs/a.md')}`],
    [24, `${'x'.repeat(30)} README.md\nREADME.md`, `${'x'.repeat(30)} README.md\n${FILE('README.md')}`],
    // The tab leads to cell 24, which leaves the icon its 2; the 24 cells with the blanks to 32, and the head is 33.
    [25, 'README.md\tx', 'README.md\tx'],
    [29, 'README.md\tx', `${ICON_ONLY('README.md')}\tx`],
    [36, 'README.md\tx', `${ICON_ONLY('README.md')}\tx`],
    [37, 'README.md\tx', `${FILE('README.md')}\tx`],
  ] as const) {
    const { row } = await drawnRow($, time, { ...COMMAND({ command: 'export', args }), viewport: { columns, rows: 30 } })
    expect([columns, args, row]).toEqual([columns, args, `\u{F120}  /export ${drawn}engine`])
  }

  // Whole or broken, a name is the link it was.
  const narrow = await drawnRow($, time, { ...COMMAND({ command: 'export', args: '"my notes/plan.md" docs/a.md setup.exe' }), viewport: { columns: 24, rows: 30 } })
  expect(narrow.links).toEqual([`file:///${CWD}/my%20notes/plan.md`, `file:///${CWD}/docs/a.md`])
  expect(narrow.texts.find(({ text }) => text.endsWith('setup.exe') && !text.includes('/'))?.props.color).toBe('#ffb000')
})

test('a file a command made is a link in its card, though it was looked up before and not there', async ($, on) => {
  const files: Record<string, string> = {}
  const exported = 'Conversation exported to: C:\\dev\\claude-setup\\out.txt'
  // Every slash command raises command.run, the engine's own too ("Core is the engine's command", d.ts 2.1.358 at 6400), and
  // answers with the text it printed (CommandRunResult at 2567).
  on('command.run', () => {
    files[`${CWD}/out.txt`] = 'x'
    return { text: exported }
  })
  const { time } = await project($, on, [], { files })
  expect((await drawnRow($, time, MESSAGE('m1', 'I want it in out.txt'))).links).toEqual([])

  // The person's Enter (CommandRunInput at 2521, CommandPresentation at 2485).
  await $.command.run({ command: 'export', args: 'out.txt', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 130 } })
  const card = COMMAND({ command: 'export', args: 'out.txt', text: exported })
  expect((await drawnRow($, time, card)).links).toEqual([`file:///${CWD}/out.txt`, `file:///${CWD}/out.txt`])
})

for (const [what, columns, env] of [
  ['where the terminal shows no links', 44, {}],
  ['under NO_COLOR', 1, { NO_COLOR: '1' }],
] as const) {
  test(`${what} a command's card and the row of a shell command are plain, and no file is asked for`, async ($, on) => {
    const { time, stats } = await project($, on, ['README.md'], { env })
    await laidOut($, columns)
    expect((await drawnRow($, time, COMMAND({ command: 'export', args: 'README.md', text: 'Kept README.md' }))).row).toBe('\u{F120}  /export README.mdengine')
    expect((await drawnRow($, time, CALL('Bash', { command: 'ls', description: 'Check README.md' }))).row).toBe('\u{F120} Ran Check README.md')
    expect(stats()).toEqual([])
  })
}

test('no command, pattern or query is read for the names of files, be there one', async ($, on) => {
  const { time, stats } = await project($, on, ['README.md'])

  for (const [tool, input, said] of [
    ['Bash', { command: 'cat README.md' }, 'Ran cat README.md'],
    ['PowerShell', { command: 'gc README.md', description: '' }, 'Ran gc README.md'],
    ['Bash', { command: 'cat README.md', description: 'Read it' }, 'Ran Read it'],
    ['Grep', { pattern: 'README.md' }, 'Searched README.md'],
    ['WebSearch', { query: 'README.md' }, 'Searched README.md'],
  ] as const) {
    for (const props of [{}, { isErrored: true, output: 'cat: README.md: Permission denied' }]) {
      const { row, links } = await drawnRow($, time, CALL(tool, input, props))
      expect([row?.replace(/^\S+ | ✗$/g, ''), links]).toEqual([said, []])
    }
  }

  expect(stats()).toEqual([])
})

/** What the result of a refused call holds, in the two forms stored (that note, "Refused"). */
const REFUSED = 'User rejected tool use'
const REFUSED_SAYING = `Error: The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). To tell you how to proceed, the user said:\nThe user wants to clarify these questions.\n    Questions asked:\n- "Keep README.md?"\n  (No answer provided)`

test('questions the person did not answer name their files, and those of their options, once their call was drawn', async ($, on) => {
  const { time } = await project($, on, ['README.md', 'docs/manual.md'])
  const refused = (output: unknown, props: object = {}) => RESULT(output, { props: { isErrored: true, ...props } })
  const draw = async (output: unknown, questions: readonly object[]) => {
    await drawnRow($, time, ASKED(questions, { isErrored: true, output }))
    return drawnRow($, time, refused(output))
  }

  // Its questions are in the call alone, which no draw has shown yet.
  expect((await drawnRow($, time, refused(REFUSED))).row).toBe('engine')

  for (const output of [REFUSED, REFUSED_SAYING]) {
    const { row, texts } = await draw(output, [QUESTION('Keep README.md?', 'Yes', 'No, docs/manual.md too'), QUESTION('Two files:\nwhich?')])
    expect(row).toBe(SAID("Declined to answer Claude's questions:", `· Keep ${FILE('README.md')}? (Yes / No, ${FILE('docs/manual.md')} too)`, '· Two files: which? (Yes / No)'))
    expect(texts[0]?.props.color).toBe('inactive')
  }

  // A result of other words, as an error's, is drawn as those; a call of another shape, and the full view.
  expect((await draw('Error: README.md is locked', [QUESTION('Keep README.md?')])).row).toBe('engine')
  expect((await draw(REFUSED, [QUESTION('Keep it?')])).row).toBe('engine')
  expect((await draw(REFUSED, [{ question: 'Keep README.md?', header: 'Pick', kind: 'text' }])).row).toBe('engine')
  await draw(REFUSED, [QUESTION('Keep README.md?')])
  expect((await drawnRow($, time, refused(REFUSED, { isExpanded: true }))).row).toBe('engine')
})

test("answers of a shape not known, and those that name no file, are Claude Code's own", async ($, on) => {
  const { time } = await project($, on, ['README.md'])
  const asked = 'Keep README.md?'
  const answers = { [asked]: 'Yes' }

  for (const target of [
    RESULT(ANSWERS({ 'Keep it?': 'Yes' })),
    RESULT(ANSWERS({ 'Keep gone.md?': 'Yes' })),
    // None, one that is no text, or of no question asked, and questions in another order.
    RESULT(ANSWERS(answers, { answers: {} })),
    RESULT(ANSWERS({ [asked]: ['Yes', 'No'] })),
    RESULT(ANSWERS({ [asked]: '' })),
    RESULT(ANSWERS(answers, { answers: { ...answers, 'Another?': 'Yes' } })),
    RESULT({ questions: [QUESTION('And?'), QUESTION(asked)], answers: { ...answers, 'And?': 'Yes' } }),
    // A question of another kind: words or a number, with no options.
    RESULT(ANSWERS(answers, { questions: [{ question: asked, header: 'Pick', kind: 'number', unit: 'px', multiSelect: false }] })),
    // Notes, words instead of an answer, a time-out, another round.
    RESULT(ANSWERS(answers, { annotations: { [asked]: { notes: 'n' } } })),
    RESULT(ANSWERS(answers, { response: 'x' })),
    RESULT(ANSWERS(answers, { afkTimeoutMs: 60_000 })),
    RESULT(ANSWERS(answers, { followUp: true })),
    // Two blanks for one, or a control character.
    RESULT(ANSWERS({ 'Keep\n  README.md?': 'Yes' })),
    RESULT(ANSWERS({ [asked]: 'Y\u001bes' })),
    // More than Claude Code draws of a plugin's.
    RESULT(ANSWERS({ [asked]: 'x'.repeat(100_000) })),
    // The full view.
    RESULT(ANSWERS(answers), { props: { isExpanded: true } }),
  ]) {
    expect((await drawnRow($, time, target)).row).toBe('engine')
  }

  expect((await drawnRow($, time, RESULT(ANSWERS(answers)))).row).toContain(FILE('README.md'))
})

// The rule a reply's first block has (drawn.test.tsx).
for (const [platform, isOwn] of [
  ['macos', false],
  ['unknown', false],
  ['linux', true],
  ['wsl', true],
] as const) {
  test(`on ${platform} a notice and the result of a question are ${isOwn ? 'the mod\u2019s, as their dot is known' : 'Claude Code\u2019s own, as their dot there is not known, and no file is asked for'}`, async ($, on) => {
    const { time, stats } = await project($, on, ['README.md'], { platform: () => platform })
    const startOf = async (target: Parameters<typeof drawnRow>[2]) => (await drawnRow($, time, target)).row?.slice(0, 6)

    expect([
      await startOf(NOTICE('Agent "Read README.md" finished', { task: { durationMs: 1000 } })),
      await startOf(NOTICE('Background command "Read README.md" completed')),
      await startOf(RESULT(ANSWERS({ 'Keep README.md?': 'Yes' }))),
    ]).toEqual(isOwn ? ['● Agen', '● Back', '● Answ'] : ['engine', 'engine', 'engine'])
    expect(stats().length > 0).toBe(isOwn)

    // The question's own row has an icon of the mod's in place of a dot, on any system.
    expect((await drawnRow($, time, ASKED([QUESTION('Keep README.md?')], { isErrored: true, output: REFUSED }))).row).toContain(FILE('README.md'))
    expect(await startOf(RESULT(REFUSED, { props: { isErrored: true } }))).toBe(isOwn ? '● Decl' : 'engine')
  })
}

for (const [what, columns, env] of [
  ['where the terminal shows no links', 44, {}],
  ['under NO_COLOR', 1, { NO_COLOR: '1' }],
] as const) {
  test(`${what} a notice and the result of a question are Claude Code's own, the question's row is plain, and no file is asked for`, async ($, on) => {
    const { time, stats } = await project($, on, ['README.md'], { env })
    await laidOut($, columns)
    expect((await drawnRow($, time, ASKED([QUESTION('Keep README.md?')]))).row).toBe('\u{F059} Asked you Keep README.md?')

    for (const target of [
      NOTICE('Background command "Read README.md" completed'),
      NOTICE('Agent "Read README.md" finished', { task: { durationMs: 1000 } }),
      RESULT(ANSWERS({ 'Keep README.md?': 'Yes' })),
      RESULT(REFUSED, { props: { isErrored: true } }),
    ]) {
      expect((await drawnRow($, time, target)).row).toBe('engine')
    }

    expect(stats()).toEqual([])
  })
}

// A Symbol icon is in its card's head, so it takes the head's colour, the Nerd Font icon's own; NO_COLOR takes it away.
for (const [name, env, ink] of [
  ['on a dark background', {}, INK],
  ['on a light background', { TERMINAL_BACKGROUND: '#f6f5f3' }, palette('#f6f5f3')],
  ['under NO_COLOR', { NO_COLOR: '1' }, undefined],
] as const) {
  test(`${name} with no Nerd Font the cards' Symbol icons take their head's colour`, async ($, on) => {
    mock.clock(on)
    engine(on, ['compact'], { BETTER_TUI_NERD_FONT: '0', ...env })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: 'C:/dev', surface: 'terminal', isInteractive: true })

    for (const [target, icon, colour] of [
      [MESSAGE('m1', 'hello'), '▲', ink?.claude],
      [MESSAGE('m2', '/compact'), '⌘', ink?.permission],
      [COMMAND(), '⌘', ink?.permission],
      [COMMAND({ isErrored: true }), '⌘', ink?.error],
    ] as const) {
      const ui = await $.ui.mount(target)
      const head = (await ui.findAll({ type: 'Text' })).find(t => t.text.includes(icon))
      expect([icon, head?.text.startsWith(`${icon}  `), head?.props.color]).toEqual([icon, true, colour])
      await ui.unmount()
    }
  })
}
