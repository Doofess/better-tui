// Links and files that open (Doofess/better-tui#66): which texts name a file and its address, how an address is
// shortened, how the mod learns that the terminal shows links, and the tool rows that link what they name.
import { expect, test } from 'claude-code/testing'

import { fileAt, looksLikePath, shortAddress } from '../hooks/register'
import { BAND, CWD, conversations, copy, engine, HOME, laidOut, type On, type Raise, REPLY, start, themeSetting } from './engine'

/** A finished call's row as the engine asks for it (d.ts 2.1.353 ToolUse at 15400). */
const ROW = (tool: string, input: object, props: object = {}, columns = 120) =>
  ({
    plugin: 'better-tui',
    surface: 'terminal',
    component: 'ToolUse',
    requestId: 't1',
    props: { tool_use_id: 't1', tool, input, isRunning: false, isErrored: false, isInterrupted: false, ...props },
    viewport: { columns, rows: 30 },
  }) as const

/** A call's row as drawn: its whole text, and its link's text and address where it has one. */
const drawn = async ($: Raise, target: ReturnType<typeof ROW>) => {
  const ui = await $.ui.mount(target)
  const row = (await ui.find({ type: 'Box' }))?.text
  const link = await ui.find({ type: 'Link' })
  await ui.unmount()
  return link === undefined ? { row } : { row, link: link.text, href: link.props.href }
}

/** A reply as the plugin hands it to Claude Code. */
const replied = async ($: Raise, text: string) => {
  const ui = await $.ui.mount(REPLY(text))
  const shown = (await ui.find({ type: 'Text' }))?.text
  await ui.unmount()
  return shown
}

const HOOKS_PAGE ='https://code.claude.com/docs/en/agent-sdk/hooks.md'

test('where the terminal shows links, a fetch links its whole address under a short one', async ($, on) => {
  engine(on)
  await start($)
  await laidOut($, 1)

  expect(await drawn($, ROW('WebFetch', { url: HOOKS_PAGE, prompt: 'x' }))).toEqual({
    row: '\u{F0AC} Fetched code.claude.com/…/hooks.md',
    link: 'code.claude.com/…/hooks.md',
    href: HOOKS_PAGE,
  })
})

test("a fetch of a GitLab issue or merge request reads GitLab's own short form, on the session's own server too", async ($, on) => {
  engine(on, { vcs: () => copy('git@gitlab.example.org:x/y.git') })
  await start($)
  await laidOut($, 1)

  for (const [url, short] of [
    ['https://gitlab.com/group/tool/-/issues/12', 'tool#12'],
    ['https://gitlab.com/group/tool/-/work_items/12', 'tool#12'],
    ['https://gitlab.com/group/sub/tool/-/merge_requests/12', 'tool!12'],
    ['https://gitlab.example.org/a/b/-/merge_requests/1#note_345', 'b!1'],
    ['https://gitlab.example.com/a/b/-/merge_requests/1', 'gitlab.example.com/…/1'],
  ] as const) {
    expect(await drawn($, ROW('WebFetch', { url, prompt: 'x' }))).toEqual({ row: `\u{F0AC} Fetched ${short}`, link: short, href: url })
  }
})

test('until the terminal is known to show links, and where it does not, a fetch reads its whole address; the newest answer counts', async ($, on) => {
  engine(on)
  await start($)
  const fetch = ROW('WebFetch', { url: HOOKS_PAGE, prompt: 'x' })
  const plain = { row: `\u{F0AC} Fetched ${HOOKS_PAGE}` }
  expect(await drawn($, fetch)).toEqual(plain)

  // Before its first layout the test link has no width.
  await laidOut($, 0)
  expect(await drawn($, fetch)).toEqual(plain)
  await laidOut($, 44)
  expect(await drawn($, fetch)).toEqual(plain)

  // Claude Code may learn the terminal's name after the first layout: a row on screen is drawn again with the answer.
  const band = await $.ui.mount(BAND())
  const row = await $.ui.mount(fetch)
  await band.resize({ columns: 1, rows: 0 })
  expect((await row.find({ type: 'Link' }))?.props.href).toBe(HOOKS_PAGE)
  await band.resize({ columns: 44, rows: 0 })
  expect((await row.find({ type: 'Box' }))?.text).toBe(plain.row)
  await row.unmount()
  await band.unmount()
})

test("the band above the prompt keeps what was there, over a test link of no height, which only an interactive terminal session draws, and none beside a survey", async ($, on) => {
  engine(on)
  await start($)
  const own = await $.ui.mount(BAND())
  expect((await own.find({ type: 'Client' }))?.props.module).toBe('hooks/testlink.tsx')
  const host = (await own.findAll({ type: 'Box' })).find(box => box.props.height === 0)
  expect(host?.props).toEqual({ height: 0, overflow: 'hidden', flexDirection: 'row' })
  // The link Claude Code draws there: a label of one cell and an address, by which the two cases differ in width.
  expect((await own.find({ type: 'Markdown', in: 'links' }))?.text).toMatch(/^\[x\]\(https:\/\/\S{20,}\)$/)
  expect(await own.find({ type: 'Text', text: /^engine$/ })).toBeDefined()
  await own.unmount()

  for (const target of [BAND({ hasSurvey: true }), BAND({}, { surface: 'desktop' })]) {
    const other = await $.ui.mount(target)
    expect(await other.find({ type: 'Client' })).toBeUndefined()
    await other.unmount()
  }

  // `claude -p` draws nothing (d.ts SessionStartInput `isInteractive`).
  await $.session.start({ cwd: CWD, surface: 'terminal', isInteractive: false } as never)
  const print = await $.ui.mount(BAND())
  expect(await print.find({ type: 'Client' })).toBeUndefined()
  await print.unmount()
})

// The palette's slots a reply's link is drawn in (2.1.358, observed: agent-wiki shared/notes/claude-code/
// 2026-12-27-link-colour-redraw-labels-streaming-2.1.358.md, Q1), by the kind of the theme, or of the terminal's
// background where the theme follows it.
for (const [theme, background, blue, more] of [
  ['dark', '#0c0c0c', 'ansi256(12)', {}],
  ['light', '#0c0c0c', 'ansi256(4)', {}],
  ['dark-daltonized', '#f6f5f3', 'ansi256(12)', {}],
  ['custom:dusk', '#0c0c0c', 'ansi256(4)', {}],
  ['auto', '#0c0c0c', 'ansi256(12)', {}],
  ['auto', '#f6f5f3', 'ansi256(4)', {}],
  // The link itself stays.
  ['dark', '#0c0c0c', undefined, { NO_COLOR: '1' }],
] as const) {
  test(`under the theme ${theme} on ${background}${'NO_COLOR' in more ? ' with NO_COLOR' : ''} a link has the colour of a reply's links, ${blue ?? 'none'}`, async ($, on) => {
    themeSetting(on, () => theme)
    engine(on, { files: { [`${HOME}/.claude/themes/dusk.json`]: { name: 'Dusk', base: 'light' } }, env: { TERMINAL_BACKGROUND: background, ...more } })
    await start($)
    await laidOut($, 1)
    const row = await $.ui.mount(ROW('WebFetch', { url: HOOKS_PAGE, prompt: 'x' }))
    const around = (await row.findAll({ type: 'Text' })).find(text => text.text === 'code.claude.com/…/hooks.md')
    expect([around?.props.color, (await row.find({ type: 'Link' }))?.props.href]).toEqual([blue, HOOKS_PAGE])
    await row.unmount()
  })
}

/**
 * `/theme`'s output row as session.append raises it: the shape `/effort`'s and `/model`'s was observed in (bar.test.tsx's
 * `commandRow`), as /theme's is stored as the same user row (this PC's transcripts, 2.1.337 and 2.1.340: `"type":"user"`,
 * `<local-command-stdout>Theme set to light</local-command-stdout>`), its words still in the 2.1.358 binary at 116101119,
 * with a custom theme's right after them: `Using custom theme "` and, for one made or edited there, `Saved custom theme "`.
 */
const themePicked = ($: Raise, said: string) =>
  $.session.append({
    message: { type: 'user', role: 'user', content: [{ type: 'text', text: `<local-command-stdout>${said}</local-command-stdout>` }] },
    door: 'command',
    origin: { kind: 'unclassified' },
    uuid: 'theme-1',
  } as never)

for (const [picked, said] of [
  ['light', 'Theme set to light'],
  ['custom:dusk', 'Using custom theme "Dusk"'],
  ['custom:dusk', 'Saved custom theme "Dusk"'],
] as const) {
  test(`a theme picked with /theme (${said}) gives the links on screen its blue, and a new conversation keeps it and the links`, async ($, on) => {
    const talk = conversations(on)
    let theme = 'dark'
    themeSetting(on, () => theme)
    engine(on, { files: { [`${HOME}/.claude/themes/dusk.json`]: { name: 'Dusk', base: 'light' } } })
    await start($)
    await laidOut($, 1)
    const blue = async (row: { findAll: (q: { type: 'Text' }) => Promise<{ text: string; props: Record<string, unknown> }[]> }) =>
      (await row.findAll({ type: 'Text' })).find(text => text.text === 'code.claude.com/…/hooks.md')?.props.color
    const row = await $.ui.mount(ROW('WebFetch', { url: HOOKS_PAGE, prompt: 'x' }))
    expect(await blue(row)).toBe('ansi256(12)')

    theme = picked
    await themePicked($, said)
    expect(await blue(row)).toBe('ansi256(4)')
    await row.unmount()

    await talk.next($, 'clear')
    const after = await $.ui.mount(ROW('WebFetch', { url: HOOKS_PAGE, prompt: 'x' }))
    expect(await blue(after)).toBe('ansi256(4)')
    await after.unmount()
  })
}

test('looksLikePath takes a word of plain text that reads as a path, and no word that is more likely something else', () => {
  for (const path of ['src/main.rs', 'src\\main.rs', './b/c.md', '../d.txt', '/home/u/a.py', '~/x/y.json', 'C:\\dev\\x\\a.ts', 'C:/dev/a.ts', 'main.rs', 'a.test.ts', '.env.local', 'docs/LICENSE', 'app/[id]/page.tsx']) {
    expect([path, looksLikePath(path)]).toEqual([path, true])
  }

  for (const text of [
    // Words, versions, dates and names with no extension that starts with a letter.
    ...['', 'hello', '.gitignore', 'LICENSE', '1.2.3', '1.5s', '/', '..', 'a/', '2026/10/17'],
    // Network and device paths.
    ...['\\\\srv\\share\\a.txt', '//srv/share/a.txt', '\\\\?\\C:\\a.txt', '\\\\.\\pipe\\x', '\\/srv/a.txt'],
    // A space, an address, a drive path with a second colon.
    ...['C:/Users/Home Office/a.ts', 'https://x.com/a.js', 'C:/a.txt:hidden'],
    // Brackets, a full stop or a line at its ends, which are the sentence's.
    ...['(app)/page.tsx', '[id]/page.tsx', 'a/foo(1)', 'a/notes.', 'src/a.rs:3', 'a/b]'],
  ]) {
    expect([text, looksLikePath(text)]).toEqual([text, false])
  }
})

/** The tools that name a file, by the field they name it in, with their row's words. */
const FILE_TOOLS = [
  ['Edit', 'file_path', '\u{F040} Edited'],
  ['Write', 'file_path', '\u{F15C} Wrote'],
  ['NotebookEdit', 'notebook_path', '\u{F040} Edited'],
  ['Read', 'file_path', '\u{F0F6} Read'],
] as const

/** The engine's own calls run beneath the plugin, each writing its file where `writes` says (d.ts ToolCallResult). */
const runsTools = (on: On, writes: (path: string) => void = () => {}) =>
  on('tool.call', (_, e) => {
    const { file_path, notebook_path } = e as { file_path?: string; notebook_path?: string }
    writes(file_path ?? notebook_path ?? '')
    return { ref: 'r', text: '', result: {} } as never
  })

test('the finished row of a call that names a file links it by its path alone, with no file read as it draws', async ($, on) => {
  const files: Record<string, string> = {}
  const calls: string[] = []
  engine(on, { files, calls })
  runsTools(on, path => {
    files[path.replaceAll('\\', '/')] = 'x'
  })
  await start($)
  await laidOut($, 1)

  for (const [tool, field, words] of FILE_TOOLS) {
    for (const [path, shown, href] of [
      [`${CWD}/src/${tool}.ts`, `src/${tool}.ts`, `file:///C:/dev/claude-setup/src/${tool}.ts`],
      // Outside the project.
      [`D:/other/${tool}.ts`, `D:/other/${tool}.ts`, `file:///D:/other/${tool}.ts`],
      // The tool gave the path whole, so whatever its name: with blanks, with no ending, in brackets or quotes.
      [`${CWD}/my notes/${tool} plan.md`, `my notes/${tool} plan.md`, `file:///C:/dev/claude-setup/my%20notes/${tool}%20plan.md`],
      [`${CWD}/${tool}/LICENSE`, `${tool}/LICENSE`, `file:///C:/dev/claude-setup/${tool}/LICENSE`],
      [`${CWD}\\.gitignore`, '.gitignore', 'file:///C:/dev/claude-setup/.gitignore'],
      [`${CWD}/(app)/'${tool}'(1)`, `(app)/'${tool}'(1)`, `file:///C:/dev/claude-setup/%28app%29/%27${tool}%27%281%29`],
    ] as const) {
      const input = { [field]: path }
      // Running, the row is plain, and nothing is looked up for it.
      expect(await drawn($, ROW(tool, input, { isRunning: true }))).toEqual({ row: expect.stringContaining(` ${shown}`) })
      await $.tool.call({ tool, tool_use_id: 't1', ...input } as never)
      calls.length = 0
      expect(await drawn($, ROW(tool, input))).toEqual({ row: `${words} ${shown}`, link: shown, href })
      expect(calls).toEqual([])
    }
  }
})

test("a file's row keeps its path and its link, from the folder the session started in, when a shell moves to another", async ($, on) => {
  let cwd = CWD
  // A shell `cd` moves `$.session.cwd()` and not `$.session.root()` (d.ts 2.1.358 at 3892 to 3906).
  on('*', (_, e, next) => (next.is('session.cwd', e) ? ({ value: cwd } as never) : next(e as never)))
  const file = `${CWD}/plugin/a.ts`
  engine(on, { files: { [file]: 'x' } })
  runsTools(on)
  await start($)
  await laidOut($, 1)
  const row = { row: '\u{F0F6} Read plugin/a.ts', link: 'plugin/a.ts', href: 'file:///C:/dev/claude-setup/plugin/a.ts' }

  for (const moved of [CWD, `${CWD}/plugin`, 'D:/other']) {
    cwd = moved
    // Drawn again, and then a call that ran there.
    expect([moved, (await drawn($, ROW('Read', { file_path: file }))).row]).toEqual([moved, row.row])
    await $.tool.call({ tool: 'Read', tool_use_id: 't1', file_path: file } as never)
    expect([moved, await drawn($, ROW('Read', { file_path: file }))]).toEqual([moved, row])
  }
})

test("a resumed conversation's rows are drawn plain,their files looked up once after, together, and those there drawn again with their links", async ($, on) => {
  const calls: string[] = []
  const time = engine(on, { calls, files: { [`${CWD}/a.ts`]: 'x', [`${CWD}/docs/b.md`]: 'x', [`${CWD}/docs/api/d.md`]: 'x', [`${CWD}/LICENSE`]: 'x', [`${CWD}/my notes/c.md`]: 'x', [`${CWD}/${'d'.repeat(120)}.ts`]: 'x' } })
  await start($)
  await laidOut($, 1)
  calls.length = 0

  const rows = await Promise.all(
    [
      [`${CWD}/a.ts`, {}],
      // A failed call's file that is there.
      [`${CWD}\\docs\\b.md`, { isErrored: true }],
      [`${CWD}/LICENSE`, {}],
      [`${CWD}/my notes/c.md`, {}],
      // One that is not, a folder, one the row cuts, one on a share.
      [`${CWD}/gone.ts`, { isErrored: true }],
      [`${CWD}/docs/api`, {}],
      [`${CWD}/${'d'.repeat(120)}.ts`, {}],
      ['\\\\server\\share\\a.ts', {}],
    ].map(([path, props], i) => $.ui.mount({ ...ROW('Read', { file_path: path as string }, props as object), requestId: `t${i}` })),
  )
  const links = () => Promise.all(rows.map(async row => (await row.find({ type: 'Link' }))?.props.href))
  const texts = () => Promise.all(rows.map(async row => (await row.find({ type: 'Box' }))?.text))
  const plain = await texts()
  expect(await links()).toEqual(rows.map(() => undefined))
  expect(calls).toEqual([])

  await time.advance(1)
  expect(await links()).toEqual([...['a.ts', 'docs/b.md', 'LICENSE', 'my%20notes/c.md'].map(path => `file:///C:/dev/claude-setup/${path}`), ...rows.slice(4).map(() => undefined)])
  // The words stay: a file's link shows its path, and nothing else moves.
  expect(await texts()).toEqual(plain)
  expect(plain[1]).toBe('\u{F0F6} Read docs/b.md ✗')
  // The cut one too, as a wider window shows it whole.
  expect(calls.sort()).toEqual(['LICENSE', 'a.ts', `${'d'.repeat(120)}.ts`, 'docs/api', 'docs/b.md', 'gone.ts', 'my notes/c.md'].map(path => `fs.stat ${CWD}/${path}`))
  await time.advance(1)
  expect(calls.length).toBe(7)
  await Promise.all(rows.map(row => row.unmount()))
})

/** A call that may have changed any file, run to its end. */
const shellRan = ($: Raise) => $.tool.call({ tool: 'Bash', tool_use_id: 'b1', command: 'node build.mjs' } as never)

test('a row on screen whose file a tool call deleted keeps its link as it is drawn again, and loses it once the file is looked up', async ($, on) => {
  const files: Record<string, string> = { [`${CWD}/a.ts`]: 'x' }
  const time = engine(on, { files })
  runsTools(on)
  await start($)
  await laidOut($, 1)
  const target = ROW('Read', { file_path: `${CWD}/a.ts` })
  await drawn($, target)
  await time.advance(1)

  delete files[`${CWD}/a.ts`]
  await shellRan($)
  const row = await $.ui.mount(target)
  const href = async () => (await row.find({ type: 'Link' }))?.props.href
  expect(await href()).toBe('file:///C:/dev/claude-setup/a.ts')
  await time.advance(1)
  expect(await href()).toBeUndefined()
  expect((await row.find({ type: 'Box' }))?.text).toBe('\u{F0F6} Read a.ts')
  await row.unmount()

  // Made again by its own name.
  files[`${CWD}/a.ts`] = 'x'
  await shellRan($)
  await drawn($, target)
  await time.advance(1)
  expect((await drawn($, target)).href).toBe('file:///C:/dev/claude-setup/a.ts')
})

test('after a tool call only what is drawn is looked up again, once, and where nothing changed no row is drawn anew', async ($, on) => {
  const names = ['a.ts', 'b.ts', 'c.ts']
  const calls: string[] = []
  let writes = 0
  on('*', (_, e, next) => {
    writes += next.is('state.set', e) && (e as { key?: string }).key === 'filesChanged' ? 1 : 0
    return next(e as never)
  })
  const time = engine(on, { calls, files: Object.fromEntries(names.map(name => [`${CWD}/${name}`, 'x'])) })
  runsTools(on)
  await start($)
  await laidOut($, 1)
  const target = (name: string) => ROW('Read', { file_path: `${CWD}/${name}` })

  for (const name of names) {
    await drawn($, target(name))
  }

  await time.advance(1)
  expect(writes).toBe(1)

  await shellRan($)
  calls.length = 0
  await time.advance(1)
  expect(calls).toEqual([])
  const before = await drawn($, target('b.ts'))
  expect(before.href).toBe('file:///C:/dev/claude-setup/b.ts')
  await time.advance(1)
  expect(await drawn($, target('b.ts'))).toEqual(before)
  await time.advance(1)
  expect([calls, writes]).toEqual([[`fs.stat ${CWD}/b.ts`], 1])
})

test('a reply drawn after a tool call links no file the call deleted, and looks each up once', async ($, on) => {
  const files: Record<string, string> = { [`${CWD}/a.ts`]: 'x', [`${CWD}/b.ts`]: 'x' }
  const calls: string[] = []
  engine(on, { files, calls })
  runsTools(on)
  await start($)
  await laidOut($, 1)
  const both = await replied($, 'In a.ts and b.ts')
  expect(both).toContain('claude-setup/a.ts')

  await shellRan($)
  calls.length = 0
  expect(await replied($, 'In a.ts and b.ts')).toBe(both)
  delete files[`${CWD}/a.ts`]
  // Kept until the next call ends.
  expect(await replied($, 'In a.ts and b.ts')).toBe(both)
  expect(calls).toEqual([`fs.stat ${CWD}/a.ts`, `fs.stat ${CWD}/b.ts`])

  await shellRan($)
  const after = await replied($, 'In a.ts and b.ts')
  expect(after).toMatch(/^In a\.ts and \[/)
  expect(after).toContain('claude-setup/b.ts')
})

test('a row drawn with its link is drawn anew where a reply learnt first that the file is gone', async ($, on) => {
  const files: Record<string, string> = { [`${CWD}/a.ts`]: 'x' }
  const time = engine(on, { files })
  runsTools(on)
  await start($)
  await laidOut($, 1)
  await replied($, 'In a.ts')

  delete files[`${CWD}/a.ts`]
  await shellRan($)
  const row = await $.ui.mount(ROW('Read', { file_path: `${CWD}/a.ts` }))
  expect((await row.find({ type: 'Link' }))?.props.href).toBe('file:///C:/dev/claude-setup/a.ts')
  expect(await replied($, 'In a.ts')).toBe('In a.ts')
  await time.advance(1)
  expect(await row.find({ type: 'Link' })).toBeUndefined()
  await row.unmount()
})

test('a file is not looked up again until a tool call finishes, and one that was missing is then found', async ($, on) => {
  const files: Record<string, string> = { [`${CWD}/there.ts`]: 'x' }
  const calls: string[] = []
  const time = engine(on, { files, calls })
  runsTools(on)
  await start($)
  await laidOut($, 1)
  const late = ROW('Read', { file_path: `${CWD}/late.ts` })
  const there = ROW('Read', { file_path: `${CWD}/there.ts` })
  const looks = async () => {
    calls.length = 0
    await drawn($, late)
    await drawn($, there)
    await time.advance(1)
    return calls
  }
  expect(await looks()).toEqual([`fs.stat ${CWD}/late.ts`, `fs.stat ${CWD}/there.ts`])
  files[`${CWD}/late.ts`] = 'x'
  expect(await looks()).toEqual([])

  await shellRan($)
  expect(await looks()).toEqual([`fs.stat ${CWD}/late.ts`, `fs.stat ${CWD}/there.ts`])
  expect((await drawn($, late)).href).toBe('file:///C:/dev/claude-setup/late.ts')
})

test('a lookup under way as a tool call finishes keeps no miss from before it', async ($, on) => {
  const files: Record<string, string> = {}
  let answer = () => {}
  const held = new Promise<void>(resolve => {
    answer = resolve
  })
  // The disk is slow: what it found, nothing, is said only once the call has written the file.
  let asked = () => {}
  const isAsked = new Promise<void>(resolve => {
    asked = resolve
  })
  let isHeld = true
  on('*', async (_, e, next) => {
    if (!isHeld || !next.is('fs.stat', e)) {
      return next(e as never)
    }

    isHeld = false
    asked()
    await held
    return { deny: 'ENOENT' } as never
  })
  const time = engine(on, { files })
  runsTools(on)
  await start($)
  await laidOut($, 1)
  const late = ROW('Read', { file_path: `${CWD}/late.ts` })
  await drawn($, late)
  const looked = time.advance(1)
  await isAsked
  files[`${CWD}/late.ts`] = 'x'
  await shellRan($)
  answer()
  await looked
  await time.advance(1)

  await drawn($, late)
  await time.advance(1)
  expect((await drawn($, late)).href).toBe('file:///C:/dev/claude-setup/late.ts')
})

test('a lookup slower than the next one does not take its answer back', async ($, on) => {
  const files: Record<string, string> = {}
  let answer = () => {}
  const held = new Promise<void>(resolve => {
    answer = resolve
  })
  let asked = () => {}
  const isAsked = new Promise<void>(resolve => {
    asked = resolve
  })
  let isHeld = true
  on('*', async (_, e, next) => {
    if (!isHeld || !next.is('fs.stat', e)) {
      return next(e as never)
    }

    isHeld = false
    asked()
    await held
    return { deny: 'ENOENT' } as never
  })
  engine(on, { files })
  runsTools(on)
  await start($)
  await laidOut($, 1)
  const slow = $.tool.call({ tool: 'Read', tool_use_id: 'r1', file_path: `${CWD}/late.ts` } as never)
  await isAsked
  files[`${CWD}/late.ts`] = 'x'
  await $.tool.call({ tool: 'Write', tool_use_id: 'w1', file_path: `${CWD}/late.ts` } as never)
  answer()
  await slow
  expect((await drawn($, ROW('Write', { file_path: `${CWD}/late.ts` }))).href).toBe('file:///C:/dev/claude-setup/late.ts')
})

test('where the terminal shows no links every row is as before and no file is looked up', async ($, on) => {
  const calls: string[] = []
  const names = ['a.ts', 'LICENSE', 'my notes/plan.md']
  const time = engine(on, { calls, files: Object.fromEntries(names.map(name => [`${CWD}/${name}`, 'x'])) })
  runsTools(on)
  await start($)
  await laidOut($, 44)
  calls.length = 0

  for (const [tool, field, words] of FILE_TOOLS) {
    for (const name of names) {
      await $.tool.call({ tool, tool_use_id: 't1', [field]: `${CWD}/${name}` } as never)
      expect(await drawn($, ROW(tool, { [field]: `${CWD}/${name}` }))).toEqual({ row: `${words} ${name}` })
    }
  }

  await time.advance(1)
  expect(calls).toEqual([])
})

test('a page whose short address does not fit the row, or whose address is longer than a link takes, reads as before', async ($, on) => {
  engine(on)
  await start($)
  await laidOut($, 1)

  // The row's 10 cells before the address, then its 26.
  expect((await drawn($, ROW('WebFetch', { url: HOOKS_PAGE }, {}, 36))).link).toBe('code.claude.com/…/hooks.md')
  expect(await drawn($, ROW('WebFetch', { url: HOOKS_PAGE }, {}, 35))).toEqual({ row: '\u{F0AC} Fetched https://code.claude.com/…' })

  // At most 2048 characters (d.ts 2.1.353 LinkProps.href): past that the terminal draws the text alone, the page hidden.
  const long = (length: number) => HOOKS_PAGE.padEnd(length, 'x')
  expect((await drawn($, ROW('WebFetch', { url: long(2048) }, {}, 2400))).href).toBe(long(2048))
  expect(await drawn($, ROW('WebFetch', { url: long(2049) }, {}, 2400))).toEqual({ row: `\u{F0AC} Fetched ${long(2049)}` })
})

test('a running or searching call, and a page that is no web address, get no link; a failed fetch keeps its own', async ($, on) => {
  engine(on)
  await start($)
  await laidOut($, 1)

  expect(await drawn($, ROW('WebFetch', { url: HOOKS_PAGE }, { isRunning: true }))).toEqual({ row: `\u{F0AC} Fetching ${HOOKS_PAGE}` })
  expect(await drawn($, ROW('WebFetch', { url: 'about:blank' }))).toEqual({ row: '\u{F0AC} Fetched about:blank' })
  expect(await drawn($, ROW('WebSearch', { query: HOOKS_PAGE }))).toEqual({ row: `\u{F0AC} Searched ${HOOKS_PAGE}` })
  expect(await drawn($, ROW('WebFetch', { url: HOOKS_PAGE }, { isErrored: true }))).toEqual({
    row: '\u{F0AC} Fetched code.claude.com/…/hooks.md ✗',
    link: 'code.claude.com/…/hooks.md',
    href: HOOKS_PAGE,
  })
})

test('fileAt gives a path in the text its absolute path and its percent-encoded address', () => {
  const office = 'C:\\Users\\Home Office\\p'

  for (const [text, cwd, path, href] of [
    ['src/a.ts', office, 'C:/Users/Home Office/p/src/a.ts', 'file:///C:/Users/Home%20Office/p/src/a.ts'],
    ['.\\src\\a.ts', office, 'C:/Users/Home Office/p/src/a.ts', 'file:///C:/Users/Home%20Office/p/src/a.ts'],
    ['../b.ts', 'C:/dev/p/', 'C:/dev/b.ts', 'file:///C:/dev/b.ts'],
    ['D:\\other\\b.py', 'C:/dev', 'D:/other/b.py', 'file:///D:/other/b.py'],
    ['~/x/y.json', 'C:/dev', 'C:/Users/me/x/y.json', 'file:///C:/Users/me/x/y.json'],
    // A path from the root is on the session's drive, as Windows reads one.
    ['/home/u/a.py', 'C:/dev', 'C:/home/u/a.py', 'file:///C:/home/u/a.py'],
    ['/home/u/a.py', '/home/u/p', '/home/u/a.py', 'file:///home/u/a.py'],
    ['a.py', '/home/u/p', '/home/u/p/a.py', 'file:///home/u/p/a.py'],
    // A name of any kind.
    ['LICENSE', 'C:/dev', 'C:/dev/LICENSE', 'file:///C:/dev/LICENSE'],
    ['my notes/.plan (1)', 'C:/dev', 'C:/dev/my notes/.plan (1)', 'file:///C:/dev/my%20notes/.plan%20%281%29'],
    // What an address reads as its own marks, and what ends a link in Markdown.
    ['a#b/50%(1)/é.ts', 'C:/dev', 'C:/dev/a#b/50%(1)/é.ts', 'file:///C:/dev/a%23b/50%25%281%29/%C3%A9.ts'],
  ] as const) {
    expect([text, fileAt(text, cwd, 'C:/Users/me')]).toEqual([text, { path, href }])
  }
})

test('fileAt gives no address to a file a click would run, and one to a script', () => {
  const at = (text: string) => fileAt(text, 'C:/dev', 'C:/Users/me')?.path

  for (const ending of ['lnk', 'hta', 'msi', 'msp', 'scr', 'pif', 'cpl', 'jar', 'reg', 'url', 'scf', 'appref-ms', 'application', 'command', 'exe', 'com']) {
    // However it is written, by the file it leads to; and an ending is only a name's last.
    for (const text of [`a/x.${ending}`, `C:\\dev\\x.${ending.toUpperCase()}`, `C:/dev/x.${ending}/`, `a/x.${ending}/.`, `a/x.ts.${ending}`]) {
      expect([text, at(text)]).toEqual([text, undefined])
    }

    expect(at(`a.${ending}/x.${ending}.md`)).toBe(`C:/dev/a.${ending}/x.${ending}.md`)
  }

  for (const ending of ['bat', 'cmd', 'js', 'ps1', 'py', 'sh', 'vbs']) {
    expect(at(`a/x.${ending}`)).toBe(`C:/dev/a/x.${ending}`)
  }

  // Names that only sound alike.
  expect(['a/exe', 'src/command', 'x.commands', 'x.jars'].map(at)).toEqual(['C:/dev/a/exe', 'C:/dev/src/command', 'C:/dev/x.commands', 'C:/dev/x.jars'])
})

test('a file a click would run is no link, on a tool row or in a reply', async ($, on) => {
  engine(on, { files: { [`${CWD}/setup.lnk`]: 'x', [`${CWD}/setup.ps1`]: 'x' } })
  runsTools(on)
  await start($)
  await laidOut($, 1)

  for (const [name, isLink] of [
    ['setup.lnk', false],
    ['setup.ps1', true],
  ] as const) {
    await $.tool.call({ tool: 'Write', tool_use_id: 't1', file_path: `${CWD}/${name}` } as never)
    expect([name, (await drawn($, ROW('Write', { file_path: `${CWD}/${name}` }))).link]).toEqual([name, isLink ? name : undefined])
    expect([name, (await replied($, `See ${name} now`)) === `See ${name} now`]).toEqual([name, !isLink])
  }
})

test('fileAt gives no address to a folder, a device, or what names a hidden part of a file', () => {
  for (const text of ['', '.', '..', '~', '/', 'a/', 'LICENSE/', 'src\\', 'a.ts/.', 'a/..', 'NUL', 'docs/con', 'com1.', 'COM1.log', 'docs/nul.txt', 'aux .tar.gz', 'a.ts\nb.ts', 'a\u0000.ts', 'a.txt:hidden', 'C:/dev/a.exe::$DATA', 'what?.ts']) {
    expect([text, fileAt(text, 'C:/dev', 'C:/Users/me')]).toEqual([text, undefined])
  }

  // A name that only starts or ends as a device's.
  expect(['console.ts', 'com10.log', 'my.nul'].map(text => fileAt(text, 'C:/dev', '')?.path)).toEqual(['C:/dev/console.ts', 'C:/dev/com10.log', 'C:/dev/my.nul'])

  // Only Windows has such devices and hidden parts: elsewhere they are names like any other.
  expect(['NUL', 'nul.txt', 'a:b.txt', 'what?.ts'].map(text => fileAt(text, '/home/u/p', '')?.path)).toEqual(['/home/u/p/NUL', '/home/u/p/nul.txt', '/home/u/p/a:b.txt', '/home/u/p/what?.ts'])
})

test('fileAt gives no address where the path leads to a network folder, or from a folder nobody names', () => {
  for (const [text, cwd, home] of [
    ['\\\\?\\C:\\a.txt', 'C:/dev', 'C:/Users/me'],
    ['\\\\.\\pipe\\x', 'C:/dev', 'C:/Users/me'],
    ['\\/server/a.txt', 'C:/dev', 'C:/Users/me'],
    // The session's folder, or the home folder, on a share.
    ['a.ts', '\\\\server\\share\\p', 'C:/Users/me'],
    ['../../../a.ts', '//server/share/p', 'C:/Users/me'],
    ['~/a.ts', 'C:/dev', '//server/home/me'],
    ['~/a.ts', 'C:/dev', ''],
    ['a.ts', '', 'C:/Users/me'],
    ['//server/share/a.ts', 'C:/dev', 'C:/Users/me'],
    // An address longer than a link may hold (d.ts 2.1.358 LinkProps.href: 2048 characters once encoded).
    [`${'é'.repeat(400)}/a.ts`, 'C:/dev', 'C:/Users/me'],
  ] as const) {
    expect([text, fileAt(text, cwd, home)]).toEqual([text, undefined])
  }
})

test('shortAddress reads a GitHub issue as repo#n, drops https:// and www., and past 40 cells keeps the host and the last part', () => {
  for (const [address, short] of [
    ['https://github.com/Doofess/better-tui/issues/55', 'better-tui#55'],
    ['https://github.com/Doofess/better-tui/pull/64#issuecomment-1', 'better-tui#64'],
    // Not an issue or a pull request itself.
    ['https://github.com/Doofess/better-tui/pull/64/files', 'github.com/…/files'],
    ['https://github.com/Doofess/better-tui', 'github.com/Doofess/better-tui'],
    ['https://www.example.com/a?b=c#d', 'example.com/a?b=c#d'],
    // The scheme says the page is not encrypted.
    ['http://example.com/a', 'http://example.com/a'],
    // 40 cells after https:// stay, 41 do not.
    [`https://example.com/a/${'b'.repeat(26)}`, `example.com/a/${'b'.repeat(26)}`],
    [`https://example.com/a/${'b'.repeat(27)}`, `example.com/…/${'b'.repeat(27)}`],
    ['https://code.claude.com/docs/en/agent-sdk/hooks.md', 'code.claude.com/…/hooks.md'],
    ['https://code.claude.com/docs/en/agent-sdk/hooks/?a=1#top', 'code.claude.com/…/hooks'],
    // Nothing between the host and the last part: no … for it.
    [`https://example.com/search?q=${'x'.repeat(40)}`, 'example.com/search'],
    [`https://example.com/?q=${'x'.repeat(40)}`, 'example.com'],
    // The host is never cut, however long.
    [`https://${'sub.'.repeat(12)}example.com/a/b`, `${'sub.'.repeat(12)}example.com/…/b`],
    ['https://www.com/a', 'www.com/a'],
    // An @ after the host is no user name.
    ['https://medium.com/@someone/a-long-story-about-links-1234', 'medium.com/…/a-long-story-about-links-1234'],
  ] as const) {
    expect([address, shortAddress(address)]).toEqual([address, short])
  }

  // A user name before the host, which could pass for one, or an address of another kind: whole.
  for (const address of ['https://github.com@evil.example/a/b/c/d/e/f/g/h/i/j/k/l', 'https://evil.example\\@github.com/a/b/c/d/e/f/g/h/i', 'file:///C:/a/b/c/d/e/f/g/h/i/j/k/l/m/n/o/p/q/r/s']) {
    expect(shortAddress(address)).toBe(address)
  }
})

test('shortAddress reads a GitLab issue as tool#n and a merge request as tool!n, on gitlab.com and the host of the session alone', () => {
  for (const [address, short, own = null] of [
    ['https://gitlab.com/group/tool/-/issues/12', 'tool#12'],
    ['https://gitlab.com/group/tool/-/work_items/12', 'tool#12'],
    ['https://gitlab.com/group/sub/tool/-/merge_requests/12', 'tool!12'],
    ['https://GitLab.com/group/my.tool_2/-/merge_requests/12#note_345', 'my.tool_2!12'],
    // Not one itself, but a page under it or a list of them.
    ['https://gitlab.com/group/tool/-/merge_requests/12/diffs', 'gitlab.com/…/diffs'],
    ['https://gitlab.com/group/tool/-/issues/?a=12', 'gitlab.com/group/tool/-/issues/?a=12'],
    ['https://gitlab.com/a/b/-/issues/1?x=2', 'gitlab.com/a/b/-/issues/1?x=2'],
    // A folder of that name in a project, and an item of a group, which is no project.
    ['https://gitlab.com/a/b/-/blob/main/x/-/issues/12', 'gitlab.com/a/b/-/blob/main/x/-/issues/12'],
    ['https://gitlab.com/groups/team/-/work_items/12', 'gitlab.com/groups/team/-/work_items/12'],
    ['https://gitlab.com/a/../-/issues/12', 'gitlab.com/a/../-/issues/12'],
    // Another server, one whose name only starts or ends as a known one's, and gitlab.com's own at another port or
    // written another way.
    ['https://gitlab.example.org/a/b/-/issues/1', 'gitlab.example.org/a/b/-/issues/1'],
    ['https://gitlab.com.evil.example/a/b/-/issues/1', 'gitlab.com.evil.example/a/b/-/issues/1'],
    ['https://notgitlab.com/a/b/-/issues/1', 'notgitlab.com/a/b/-/issues/1'],
    ['https://gitlab.com:8443/a/b/-/issues/1', 'gitlab.com:8443/a/b/-/issues/1'],
    ['https://gitlab.com./a/b/-/issues/1', 'gitlab.com./a/b/-/issues/1'],
    ['http://gitlab.com/a/b/-/issues/1', 'http://gitlab.com/a/b/-/issues/1'],
    // A user name before the host, which could pass for one.
    ['https://gitlab.com@evil.example/a/b/-/issues/1', 'https://gitlab.com@evil.example/a/b/-/issues/1'],
    ['https://evil.example\\@gitlab.com/a/b/-/issues/1', 'https://evil.example\\@gitlab.com/a/b/-/issues/1'],
    // The session's own server, by its whole host, and gitlab.com beside it.
    ['https://GitLab.example.org/a/b/-/issues/1', 'b#1', 'gitlab.example.org'],
    ['https://gitlab.example.org:8443/a/b/-/merge_requests/1', 'b!1', 'gitlab.example.org:8443'],
    ['https://gitlab.example.org:8443/a/b/-/issues/1', 'gitlab.example.org:8443/a/b/-/issues/1', 'gitlab.example.org'],
    ['https://gitlab.example.org@evil.example/a/b/-/issues/1', 'https://gitlab.example.org@evil.example/a/b/-/issues/1', 'gitlab.example.org'],
    ['https://gitlab.com/group/tool/-/issues/12', 'tool#12', 'gitlab.example.org'],
  ] as [address: string, short: string, own?: string][]) {
    expect([address, shortAddress(address, own)]).toEqual([address, short])
  }
})
