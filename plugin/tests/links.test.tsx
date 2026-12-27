// Links and files that open (Doofess/better-tui#66): which texts name a file and its address, how an address is
// shortened, how the mod learns that the terminal shows links, and the tool rows that link what they name.
import { expect, test } from 'claude-code/testing'

import { fileAt, looksLikePath, shortAddress } from '../hooks/register'
import { CWD, conversations, engine, HOME, type On, type Raise, start, themeSetting } from './engine'

/** The band above the prompt as the engine asks for the plugin's own row of it (d.ts 2.1.353 AbovePrompt at 15968). */
const BAND = (props: object = {}, extra: object = {}) =>
  ({
    plugin: 'better-tui',
    surface: 'terminal',
    component: 'AbovePrompt',
    requestId: 'site:above-prompt',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 15, bodyColumns: 115, scroll: { offset: 0, bodyRows: 15 }, view: {}, ...props },
    viewport: { columns: 120, rows: 30 },
    ...extra,
  }) as const

/**
 * The terminal shows links, or does not: the test link laid out as Claude Code draws it there, its label alone, one cell,
 * or the label with its address after it, 44 (2.1.358, observed: agent-wiki shared/notes/claude-code/
 * 2026-12-26-mod-detects-hyperlink-support-2.1.358.md, runs a to f; its zero-height host reports `rows: 0`).
 */
const laidOut = async ($: Raise, columns: number) => {
  const band = await $.ui.mount(BAND())
  await band.resize({ columns, rows: 0 })
  await band.unmount()
}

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

const HOOKS_PAGE = 'https://code.claude.com/docs/en/agent-sdk/hooks.md'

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
  expect((await own.find({ type: 'Client' }))?.props.module).toBe('hooks/linkcheck.tsx')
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
 * `<local-command-stdout>Theme set to light</local-command-stdout>`), its words still in the 2.1.358 binary at 116101119.
 */
const themePicked = ($: Raise, theme: string) =>
  $.session.append({
    message: { type: 'user', role: 'user', content: [{ type: 'text', text: `<local-command-stdout>Theme set to ${theme}</local-command-stdout>` }] },
    door: 'command',
    origin: { kind: 'unclassified' },
    uuid: 'theme-1',
  } as never)

test('a theme picked with /theme gives the links on screen its blue, and a new conversation keeps it and the links', async ($, on) => {
  const talk = conversations(on)
  let theme = 'dark'
  themeSetting(on, () => theme)
  engine(on)
  await start($)
  await laidOut($, 1)
  const blue = async (row: { findAll: (q: { type: 'Text' }) => Promise<{ text: string; props: Record<string, unknown> }[]> }) =>
    (await row.findAll({ type: 'Text' })).find(text => text.text === 'code.claude.com/…/hooks.md')?.props.color
  const row = await $.ui.mount(ROW('WebFetch', { url: HOOKS_PAGE, prompt: 'x' }))
  expect(await blue(row)).toBe('ansi256(12)')

  theme = 'light'
  await themePicked($, 'light')
  expect(await blue(row)).toBe('ansi256(4)')
  await row.unmount()

  await talk.next($, 'clear')
  const after = await $.ui.mount(ROW('WebFetch', { url: HOOKS_PAGE, prompt: 'x' }))
  expect(await blue(after)).toBe('ansi256(4)')
  await after.unmount()
})

test('looksLikePath takes a path Marshell would open, and no text it would read as another path or none', () => {
  // Each from Marshell's own rule and its tests (Doofess/marshell, branch simplify-app, commit 80e47c35,
  // src/features/preview/pathCandidates.ts), or from the ticket.
  for (const path of ['src/main.rs', 'src\\main.rs', './b/c.md', '../d.txt', '/home/u/a.py', '~/x/y.json', 'C:\\dev\\x\\a.ts', 'C:/dev/a.ts', 'main.rs', 'a.test.ts', '.env.local', 'docs/LICENSE', 'app/[id]/page.tsx']) {
    expect([path, looksLikePath(path)]).toEqual([path, true])
  }

  for (const text of [
    // Words, versions, dates and names with no extension that starts with a letter.
    ...['', 'hello', '.gitignore', 'LICENSE', '1.2.3', '1.5s', '/', '..', 'a/', '2026/10/17'],
    // Network and device paths.
    ...['\\\\srv\\share\\a.txt', '//srv/share/a.txt', '\\\\?\\C:\\a.txt', '\\\\.\\pipe\\x', '\\/srv/a.txt'],
    // A space, an address, a drive path with a second colon, more than 1024 characters.
    ...['C:/Users/Home Office/a.ts', 'https://x.com/a.js', 'C:/a.txt:hidden', `${'a/'.repeat(600)}x.rs`],
    // Marshell takes the brackets, the full stop or the line number off first, so it would open another file or none.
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
    files[path] = 'x'
  })
  await start($)
  await laidOut($, 1)

  for (const [tool, field, words] of FILE_TOOLS) {
    for (const [path, shown, href] of [
      [`${CWD}/src/${tool}.ts`, `src/${tool}.ts`, `file:///C:/dev/claude-setup/src/${tool}.ts`],
      // Outside the project, as Marshell opens those too.
      [`D:/other/${tool}.ts`, `D:/other/${tool}.ts`, `file:///D:/other/${tool}.ts`],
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

test("a resumed conversation's rows are drawn plain, their files looked up once after, together, and those there drawn again with their links", async ($, on) => {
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
      // One that is not, a folder, names Marshell does not open, one the row cuts, one on a share.
      [`${CWD}/gone.ts`, { isErrored: true }],
      [`${CWD}/docs/api`, {}],
      [`${CWD}/LICENSE`, {}],
      [`${CWD}/my notes/c.md`, {}],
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
  expect(await links()).toEqual(['file:///C:/dev/claude-setup/a.ts', 'file:///C:/dev/claude-setup/docs/b.md', ...rows.slice(2).map(() => undefined)])
  // The words stay: a file's link shows its path, and nothing else moves.
  expect(await texts()).toEqual(plain)
  expect(plain[1]).toBe('\u{F0F6} Read docs/b.md ✗')
  // The cut one too, as a wider window shows it whole.
  expect(calls.sort()).toEqual([`fs.stat ${CWD}/a.ts`, `fs.stat ${CWD}/${'d'.repeat(120)}.ts`, `fs.stat ${CWD}/docs/api`, `fs.stat ${CWD}/docs/b.md`, `fs.stat ${CWD}/gone.ts`])
  await time.advance(1)
  expect(calls.length).toBe(5)
  await Promise.all(rows.map(row => row.unmount()))
})

test('a file that was missing is not looked up again until a tool call finishes, and is then found', async ($, on) => {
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

  await $.tool.call({ tool: 'Bash', tool_use_id: 'b1', command: 'node build.mjs' } as never)
  expect(await looks()).toEqual([`fs.stat ${CWD}/late.ts`])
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
  await $.tool.call({ tool: 'Bash', tool_use_id: 'b1', command: 'node build.mjs' } as never)
  answer()
  await looked
  await time.advance(1)

  await drawn($, late)
  await time.advance(1)
  expect((await drawn($, late)).href).toBe('file:///C:/dev/claude-setup/late.ts')
})

test('where the terminal shows no links every row is as before and no file is looked up', async ($, on) => {
  const calls: string[] = []
  const time = engine(on, { calls, files: { [`${CWD}/a.ts`]: 'x' } })
  runsTools(on)
  await start($)
  await laidOut($, 44)
  calls.length = 0

  for (const [tool, field, words] of FILE_TOOLS) {
    await $.tool.call({ tool, tool_use_id: 't1', [field]: `${CWD}/a.ts` } as never)
    expect(await drawn($, ROW(tool, { [field]: `${CWD}/a.ts` }))).toEqual({ row: `${words} a.ts` })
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
    // What an address reads as its own marks, and what ends a link in Markdown.
    ['a#b/50%(1)/é.ts', 'C:/dev', 'C:/dev/a#b/50%(1)/é.ts', 'file:///C:/dev/a%23b/50%25%281%29/%C3%A9.ts'],
  ] as const) {
    expect([text, fileAt(text, cwd, 'C:/Users/me')]).toEqual([text, { path, href }])
  }
})

test('fileAt gives no address where the path leads to a network folder, or from a folder nobody names', () => {
  for (const [text, cwd, home] of [
    // The session's folder, or the home folder, on a share.
    ['a.ts', '\\\\server\\share\\p', 'C:/Users/me'],
    ['../../../a.ts', '//server/share/p', 'C:/Users/me'],
    ['~/a.ts', 'C:/dev', '//server/home/me'],
    ['~/a.ts', 'C:/dev', ''],
    ['a.ts', '', 'C:/Users/me'],
    ['//server/share/a.ts', 'C:/dev', 'C:/Users/me'],
    ['LICENSE', 'C:/dev', 'C:/Users/me'],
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
