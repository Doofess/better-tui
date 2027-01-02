// Links and files that open (Doofess/better-tui#66): which texts name a file and its address, how an address is
// shortened, how the mod learns that the terminal shows links, and the tool rows that link what they name.
import { expect, test } from 'claude-code/testing'

import { cellsOf } from '../hooks/bar'
import { clickRuns, editorsIn, fileAt, looksLikePath, nameInk, palette, REFERENCE, shortAddress } from '../hooks/register'
import { BAND, CWD, conversations, copy, engine, HOME, IN_VSCODE, LONG, laidOut, type On, type Raise, start, themeSetting, WHOLE_REPLY } from './engine'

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

/** A link in a tool row as it reads, all of it the link: its icon and its name, a file's with a blank at each end of its fill. */
const FILE = (name: string) => ` \u{F15C} ${name} `
const PAGE = (name: string) => `\u{F08E} ${name}`

/** A reply as the plugin hands it to Claude Code, which draws the whole of it. */
const replied = async ($: Raise, text: string) => {
  const ui = await $.ui.mount(WHOLE_REPLY(text))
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
    row: `\u{F0AC} Fetched ${PAGE('code.claude.com/…/hooks.md')}`,
    link: PAGE('code.claude.com/…/hooks.md'),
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
    expect(await drawn($, ROW('WebFetch', { url, prompt: 'x' }))).toEqual({ row: `\u{F0AC} Fetched ${PAGE(short)}`, link: PAGE(short), href: url })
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

/** The look of the text a link in a row stands in: its colour, its fill and whether it is underlined. */
const lookOf = async (row: { findAll: (q: { type: 'Text' }) => Promise<{ text: string; props: Record<string, unknown> }[]> }, text: string) => {
  const props = (await row.findAll({ type: 'Text' })).find(each => each.text === text)?.props
  return [props?.color, props?.backgroundColor, props?.underline === true]
}

// The terminal's background decides, whatever Claude Code's theme (Doofess/better-tui#112). A page's has no fill and the plain
// blue of Claude Code's own links (Doofess/better-tui#150).
for (const [theme, background, look, page, more] of [
  ['dark', '#0c0c0c', ['#6cb8d8', '#092936', true], 'ansi256(12)', {}],
  ['light', '#0c0c0c', ['#6cb8d8', '#092936', true], 'ansi256(12)', {}],
  ['light', '#fafafa', ['#2e5ec7', '#dbe5fb', true], 'ansi256(4)', {}],
  ['dark', '#fafafa', ['#2e5ec7', '#dbe5fb', true], 'ansi256(4)', {}],
  ['auto', '#f6f5f3', [nameInk('#f6f5f3').link, nameInk('#f6f5f3').fill, true], 'ansi256(4)', {}],
  // The line and the link itself stay.
  ['dark', '#0c0c0c', [undefined, undefined, true], undefined, { NO_COLOR: '1' }],
] as const) {
  test(`under the theme ${theme} on ${background}${'NO_COLOR' in more ? ' with NO_COLOR' : ''} a file's link stands on ${look[1] ?? 'no'} fill, in ${look[0] ?? 'no colour'}, a page's on none, in ${page ?? 'no colour'}, each over a solid line`, async ($, on) => {
    themeSetting(on, () => theme)
    engine(on, { files: { [`${CWD}/a.md`]: 'x' }, env: { TERMINAL_BACKGROUND: background, ...more } })
    runsTools(on)
    await start($)
    await laidOut($, 1)
    await $.tool.call({ tool: 'Read', tool_use_id: 't1', file_path: `${CWD}/a.md` } as never)

    for (const [target, text, href, own] of [
      [ROW('WebFetch', { url: HOOKS_PAGE, prompt: 'x' }), PAGE('code.claude.com/…/hooks.md'), HOOKS_PAGE, [page, undefined, true]],
      [ROW('Read', { file_path: `${CWD}/a.md` }), FILE('a.md'), 'file:///C:/dev/claude-setup/a.md', look],
    ] as const) {
      const row = await $.ui.mount(target)
      expect([await lookOf(row, text), (await row.find({ type: 'Link' }))?.props.href]).toEqual([own, href])
      await row.unmount()
    }
  })
}

test('a new conversation in the same process keeps the links and their look', async ($, on) => {
  const talk = conversations(on)
  engine(on, { env: { TERMINAL_BACKGROUND: '#fafafa' } })
  await start($)
  await laidOut($, 1)
  await talk.next($, 'clear')
  const row = await $.ui.mount(ROW('WebFetch', { url: HOOKS_PAGE, prompt: 'x' }))
  expect(await lookOf(row, PAGE('code.claude.com/…/hooks.md'))).toEqual(['ansi256(4)', undefined, true])
  await row.unmount()
})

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
      const { row: running = '', ...link } = await drawn($, ROW(tool, input, { isRunning: true }))
      expect([running.replace(/^\S \w+ing /u, ''), link]).toEqual([`\u{F15C} ${shown}`, {}])
      await $.tool.call({ tool, tool_use_id: 't1', ...input } as never)
      calls.length = 0
      expect(await drawn($, ROW(tool, input))).toEqual({ row: `${words} ${FILE(shown)}`, link: FILE(shown), href })
      expect(calls).toEqual([])
    }
  }
})

test('a file in the home folder stands after a ~ in its row, running or done, and its link leads to it all the same', async ($, on) => {
  engine(on, { files: { [`${HOME}/my notes/a.txt`]: 'x', [`${HOME}/other.txt`]: 'x', [`${HOME}/setup.exe`]: 'x' } })
  runsTools(on)
  await start($)
  await laidOut($, 1)

  for (const [tool, field, words] of FILE_TOOLS) {
    // Claude writes a path with either slash.
    for (const path of [`${HOME}/my notes/a.txt`, `${HOME}/my notes/a.txt`.replaceAll('/', '\\')]) {
      const input = { [field]: path }
      expect((await drawn($, ROW(tool, input, { isRunning: true }))).row).toMatch(/^\S \w+ing \u{F15C} ~\\my notes\\a\.txt$/u)
      await $.tool.call({ tool, tool_use_id: 't1', ...input } as never)
      expect(await drawn($, ROW(tool, input))).toEqual({ row: `${words} ${FILE('~\\my notes\\a.txt')}`, link: FILE('~\\my notes\\a.txt'), href: 'file:///C:/Users/me/my%20notes/a.txt' })
    }
  }

  // A drive in another case is looked up as the row reads it, so that its first drawing has the link.
  const other = { file_path: 'c:\\Users\\me\\other.txt' }
  await $.tool.call({ tool: 'Write', tool_use_id: 't1', ...other } as never)
  expect((await drawn($, ROW('Write', other))).link).toBe(FILE('~\\other.txt'))

  await $.tool.call({ tool: 'Write', tool_use_id: 't1', file_path: `${HOME}/setup.exe` } as never)
  expect(await drawn($, ROW('Write', { file_path: `${HOME}/setup.exe` }))).toEqual({ row: '\u{F15C} Wrote \u{F15C} ~\\setup.exe' })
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
  const row = { row: `\u{F0F6} Read ${FILE('plugin/a.ts')}`, link: FILE('plugin/a.ts'), href: 'file:///C:/dev/claude-setup/plugin/a.ts' }

  for (const moved of [CWD, `${CWD}/plugin`, 'D:/other']) {
    cwd = moved
    // Drawn again, before the file is looked up and after, and then a call that ran there.
    expect([moved, (await drawn($, ROW('Read', { file_path: file }))).row]).toEqual([moved, expect.stringMatching(/^\u{F0F6} Read +\u{F15C} plugin\/a\.ts ?$/u)])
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
  // The words and the icon stay: a file's link shows its path, with the blank at each end of its fill, and nothing else
  // changes.
  expect(await texts()).toEqual(plain.map((text, i) => (i < 4 ? text?.replace(/\u{F15C} .*?(?= ✗|$)/u, ' $& ') : text)))
  expect(plain[1]).toBe('\u{F0F6} Read \u{F15C} docs/b.md ✗')
  expect((await texts())[1]).toBe(`\u{F0F6} Read ${FILE('docs/b.md')} ✗`)
  expect([4, 5, 7].map(i => plain[i])).toEqual(['\u{F0F6} Read \u{F15C} gone.ts ✗', '\u{F0F6} Read \u{F15C} docs/api', '\u{F0F6} Read \u{F15C} \\\\server\\share\\a.ts'])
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
  expect((await row.find({ type: 'Box' }))?.text).toBe('\u{F0F6} Read \u{F15C} a.ts')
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

test("where the terminal shows no links every row is plain, a file's with its icon, and no file is looked up", async ($, on) => {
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
      expect(await drawn($, ROW(tool, { [field]: `${CWD}/${name}` }))).toEqual({ row: `${words} \u{F15C} ${name}` })
      const { texts } = await partsOf($, ROW(tool, { [field]: `${CWD}/${name}` }))
      expect(texts.at(-1)).toEqual({ text: `\u{F15C} ${name}`, color: palette(REFERENCE).text, bold: false })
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
  // The icon and its blank take two more, and nothing stands at the link's ends, however much room there is.
  expect((await drawn($, ROW('WebFetch', { url: HOOKS_PAGE }, {}, 37))).link).toBe('code.claude.com/…/hooks.md')
  expect((await drawn($, ROW('WebFetch', { url: HOOKS_PAGE }, {}, 38))).link).toBe(PAGE('code.claude.com/…/hooks.md'))
  expect((await drawn($, ROW('WebFetch', { url: HOOKS_PAGE }, {}, 40))).link).toBe(PAGE('code.claude.com/…/hooks.md'))
  expect(await drawn($, ROW('WebFetch', { url: HOOKS_PAGE }, {}, 35))).toEqual({ row: '\u{F0AC} Fetched https://code.claude.com/…' })

  // At most 2048 characters (d.ts 2.1.353 LinkProps.href): past that the terminal draws the text alone, the page hidden.
  const long = (length: number) => HOOKS_PAGE.padEnd(length, 'x')
  expect((await drawn($, ROW('WebFetch', { url: long(2048) }, {}, 2400))).href).toBe(long(2048))
  expect(await drawn($, ROW('WebFetch', { url: long(2049) }, {}, 2400))).toEqual({ row: `\u{F0AC} Fetched ${long(2049)}` })
})

// Each row's cells before its name, and what it holds of the name from the widest form that fits down.
for (const [name, options, file, page] of [
  ['Nerd Font icons', {}, '\u{F15C} ', '\u{F08E} '],
  ['Symbol icons', { env: { BETTER_TUI_NERD_FONT: '0' } }, '▤ ', '➚ '],
  ["Linux's Symbol icons", { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux' }, '▤  ', '➚  '],
  ["the icons of VS Code's terminal", { env: IN_VSCODE }, '▤  ', '➚  '],
] as const) {
  test(`as a row narrows a file's link loses the two blanks, then the icon, then the link, a page's the last two, a cut file name has its icon, and it stays one line, with ${name}`, LONG, async ($, on) => {
    const there = ['docs/plan.md', 'docs/文档 資料.md', 'setup.exe', '安装程序安装程序.exe']
    engine(on, { files: Object.fromEntries(there.map(path => [`${CWD}/${path}`, 'x'])), ...options })
    runsTools(on)
    await start($)
    await laidOut($, 1)

    for (const path of [...there, 'gone.md']) {
      await $.tool.call({ tool: 'Edit', tool_use_id: 't1', file_path: `${CWD}/${path}` } as never)
    }

    for (const [tool, input, shown, icon, kind] of [
      ['Edit', { file_path: `${CWD}/docs/plan.md` }, 'docs/plan.md', file, 'link'],
      ['Edit', { file_path: `${CWD}/docs/文档 資料.md` }, 'docs/文档 資料.md', file, 'link'],
      ['WebFetch', { url: 'https://example.com/a' }, 'example.com/a', page, 'link'],
      ['Edit', { file_path: `${CWD}/gone.md` }, 'gone.md', file, 'plain'],
      ['Edit', { file_path: `${CWD}/setup.exe` }, 'setup.exe', file, 'runs'],
      ['Edit', { file_path: `${CWD}/安装程序安装程序.exe` }, '安装程序安装程序.exe', file, 'runs'],
    ] as const) {
      for (const [props, mark] of [[{}, ''], [{ isErrored: true }, ' ✗'], [{ isInterrupted: true }, ' (stopped)']] as const) {
        const wide = (await drawn($, ROW(tool, input, props))).row ?? ''
        // A file's link alone has a fill, and blanks at its ends.
        const whole = kind === 'link' && tool === 'Edit' ? ` ${icon}${shown} ` : `${icon}${shown}`
        expect(wide.endsWith(`${whole}${mark}`)).toBe(true)
        const lead = wide.slice(0, wide.length - whole.length - mark.length)
        // A whole name comes before its icon, but for a file that runs, which no click opens.
        const forms = kind === 'runs' ? [whole] : [whole, `${icon}${shown}`, shown]

        for (let columns = cellsOf(`${lead}${mark}`) + 6; columns <= cellsOf(wide) + 1; columns++) {
          const { row = '', link } = await drawn($, ROW(tool, input, props, columns))
          const form = forms.find(text => cellsOf(`${lead}${text}${mark}`) <= columns)
          const held = row.slice(lead.length, row.length - mark.length)
          expect([columns, row.startsWith(lead), row.endsWith(mark), cellsOf(row) <= columns ? 'one line' : row]).toEqual([columns, true, true, 'one line'])

          if (form !== undefined) {
            expect([columns, held, link]).toEqual([columns, form, kind === 'link' ? form : undefined])
          } else {
            // A page's whole address, cut as before the ticket; any file's name keeps its icon (#112, the owner's comment).
            const start = tool === 'WebFetch' ? 'https' : `${icon}${[...shown][0]}`
            expect([columns, link, held.startsWith(start), held.endsWith('…')]).toEqual([columns, undefined, true, true])
          }
        }
      }
    }
  })
}

/** The Text that holds a row's Hebrew name, and the direction it is drawn in. */
const HEBREW = /[\u05d0-\u05ea]/

/** Files with Hebrew names: what each is, its name, and whether it is there. */
const HEBREW_FILES = [
  ['a linked file', 'רשימת קניות לשבת.txt', true],
  ['a linked file with a number and an English word in it', 'דוח 2026 report סופי.txt', true],
  ['a file that runs', 'התקנה של התוכנה.bat', true],
  ['a file that is gone', 'אין קובץ כזה.txt', false],
] as const

// A test for each file, as all four in one took five seconds on GitHub's Windows runner (Doofess/better-tui#116).
for (const [name, env] of [['Nerd Font icons', {}], ['Symbol icons', { BETTER_TUI_NERD_FONT: '0' }]] as const) {
  for (const [kind, file, isThere] of HEBREW_FILES) {
    test(`a tool row's Hebrew name is drawn from the left, so its ending stays at the right end, whole or cut, of ${kind}, with ${name}`, async ($, on) => {
      // Observed on 2.1.358 without `dir`: `▤ ` counts for no direction, so the row of `רשימה.txt` had `.txt` at the left
      // end of the name and the icon at the right, as had one without its icon in a narrow window, whatever the icon.
      engine(on, { files: isThere ? { [`${CWD}/${file}`]: 'x' } : {}, env })
      runsTools(on)
      await start($)
      await laidOut($, 1)
      const input = { file_path: `${CWD}/${file}` }
      await $.tool.call({ tool: 'Write', tool_use_id: 't1', ...input } as never)

      for (const props of [{}, { isErrored: true }, { isInterrupted: true }, { isRunning: true }]) {
        // From the narrowest row that shows a letter of the name before ` (stopped)`.
        for (let columns = 21; columns <= 60; columns++) {
          const ui = await $.ui.mount(ROW('Write', input, props, columns))
          const texts = (await ui.findAll({ type: 'Text' })).filter(({ text }) => HEBREW.test(text))
          await ui.unmount()
          expect([file, columns, texts.length > 0, texts.map(text => text.props.dir)]).toEqual([file, columns, true, texts.map(() => 'ltr')])
        }
      }
    })
  }
}

test("a cut file name goes without its icon only where a row has no room for the icon and a letter, and a name that fits whole is never cut for its icon", async ($, on) => {
  engine(on, { files: { [`${CWD}/plan.md`]: 'x', [`${CWD}/a.c`]: 'x', [`${CWD}/setup.exe`]: 'x' } })
  runsTools(on)
  await start($)
  await laidOut($, 1)
  const lead = '\u{F040} Edited '

  for (const [file, ...rows] of [
    // The room for the name: 5 cells, then 4, 3, 2.
    ['plan.md', '\u{F15C} pl…', '\u{F15C} p…', 'pl…', 'p…'],
    ['gone.md', '\u{F15C} go…', '\u{F15C} g…', 'go…', 'g…'],
    ['setup.exe', '\u{F15C} se…', '\u{F15C} s…', 'se…', 's…'],
    ['a.c', '\u{F15C} a.c', 'a.c', 'a.c', 'a…'],
  ] as const) {
    await $.tool.call({ tool: 'Edit', tool_use_id: 't1', file_path: `${CWD}/${file}` } as never)

    for (const [i, name] of rows.entries()) {
      const { row, href } = await drawn($, ROW('Edit', { file_path: `${CWD}/${file}` }, {}, lead.length + 5 - i))
      expect([row, href]).toEqual([`${lead}${name}`, name.endsWith('a.c') ? 'file:///C:/dev/claude-setup/a.c' : undefined])
    }
  }
})

// A file's name may hold any on a Mac and on Linux, and a command may anywhere; Claude Code refuses a row with one in it.
test('a control character in the name of a file or in a command is drawn as its picture, running or done, and counts in the cut', async ($, on) => {
  engine(on)
  await start($)
  await laidOut($, 1)

  expect(await drawn($, ROW('Edit', { file_path: `${CWD}/a\u001bb.ts` }))).toEqual({ row: '\u{F040} Edited \u{F15C} a␛b.ts' })
  expect(await drawn($, ROW('Edit', { file_path: `${CWD}/a\u001bb.ts` }, { isRunning: true }))).toEqual({ row: '\u{F040} Editing \u{F15C} a␛b.ts' })
  expect(await drawn($, ROW('Bash', { command: "printf '\u001b[0m\u009b'" }))).toEqual({ row: "\u{F120} Ran printf '␛[0m<U+009B>'" })
  expect(await drawn($, ROW('Bash', { command: "printf '\u001b[0m\u009b'" }, {}, 20))).toEqual({ row: "\u{F120} Ran printf '␛[0m<…" })
})

test('a page whose address holds a control character has no link, and the character its picture; one no one sees is spelled out in the link', async ($, on) => {
  engine(on, { files: { [`${CWD}/a\u200bb.ts`]: 'x' } })
  on('tool.call', () => ({ ref: 'r', text: '', result: {} }) as never)
  await start($)
  await laidOut($, 1)

  expect(await drawn($, ROW('WebFetch', { url: 'https://a.com/x\u001b[0m\u009b', prompt: 'x' }))).toEqual({ row: '\u{F0AC} Fetched https://a.com/x␛[0m<U+009B>' })

  const link = FILE('a<U+200B>b.ts')
  await $.tool.call({ tool: 'Edit', tool_use_id: 't1', file_path: `${CWD}/a\u200bb.ts` } as never)
  expect(await drawn($, ROW('Edit', { file_path: `${CWD}/a\u200bb.ts` }))).toEqual({ row: `\u{F040} Edited ${link}`, link, href: 'file:///C:/dev/claude-setup/a%E2%80%8Bb.ts' })
  // Cut by the cells it is drawn in: the row leaves 12 for the icon and the name.
  expect((await drawn($, ROW('Edit', { file_path: `${CWD}/a\u200bb.ts` }, {}, 9 + 12))).row).toBe('\u{F040} Edited \u{F15C} a<U+200B>…')
})

test('a running or searching call, and a page that is no web address, get no link; a failed fetch keeps its own', async ($, on) => {
  engine(on)
  await start($)
  await laidOut($, 1)

  expect(await drawn($, ROW('WebFetch', { url: HOOKS_PAGE }, { isRunning: true }))).toEqual({ row: `\u{F0AC} Fetching ${HOOKS_PAGE}` })
  expect(await drawn($, ROW('WebFetch', { url: 'about:blank' }))).toEqual({ row: '\u{F0AC} Fetched about:blank' })
  expect(await drawn($, ROW('WebSearch', { query: HOOKS_PAGE }))).toEqual({ row: `\u{F0AC} Searched ${HOOKS_PAGE}` })
  expect(await drawn($, ROW('WebFetch', { url: HOOKS_PAGE }, { isErrored: true }))).toEqual({
    row: `\u{F0AC} Fetched ${PAGE('code.claude.com/…/hooks.md')} ✗`,
    link: PAGE('code.claude.com/…/hooks.md'),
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

/** What runs, installs or mounts whatever the PC: the issue's list (Doofess/better-tui#86) and those before it. */
const RUNS = [
  ...['lnk', 'hta', 'msi', 'msp', 'scr', 'pif', 'cpl', 'jar', 'reg', 'url', 'scf', 'appref-ms', 'application', 'command', 'exe', 'com'],
  ...['bat', 'cmd', 'vbs', 'vbe', 'jse', 'wsf', 'wsh', 'msc', 'msix', 'appx', 'msixbundle', 'appxbundle', 'appinstaller', 'xll', 'vsix', 'diagcab', 'settingcontent-ms', 'chm', 'iso'],
  // Other systems' (agent-wiki shared/notes/claude-code/2026-12-29-which-endings-run-and-unlinked-highlight-2.1.358.md).
  ...['tool', 'terminal', 'desktop', 'app', 'pkg', 'mpkg', 'dmg', 'scpt', 'applescript', 'workflow', 'deb', 'rpm', 'AppImage', 'run', 'bin'],
  // The review round of pull request #97: what else Windows runs, installs or mounts, then a Mac, then Linux.
  ...['img', 'vhd', 'vhdx', 'msu', 'wsl', 'wsb', 'emsix', 'emsixbundle', 'eappx', 'eappxbundle', 'jnlp', 'xbap', 'vsto', 'gadget', 'hlp', 'ws', 'psc1', 'shb', 'shs', 'pyc', 'pyo', 'a3x', 'luac'],
  ...['website', 'rdp', 'theme', 'themepack', 'deskthemepack', 'printerexport', 'webpnp', 'pfx', 'p12', 'xpi', 'oxt', 'air', 'appcontent-ms', 'inf', 'ins', 'isp', 'wsc', 'sct', 'psc2'],
  ...['prefPane', 'saver', 'sparseimage', 'sparsebundle', 'toast', 'wdgt', 'scptd', 'ipa', 'shortcut', 'mobileconfig', 'webloc', 'inetloc', 'fileloc'],
  ...['flatpak', 'flatpakref', 'flatpakrepo', 'apk'],
]
/** What runs on one PC and opens in an editor on another (the same note, "Recommended", step 2). */
const SCRIPTS = [
  ...['js', 'mjs', 'cjs', 'py', 'pyw', 'pyz', 'pyzw', 'sh', 'bash', 'zsh', 'fish', 'rb', 'rbw', 'pl', 'php', 'lua', 'tcl', 'ahk', 'au3', 'r', 'jl', 'groovy', 'ps1', 'psm1'],
  ...['ksh', 'csh', 'tcsh', 'phar', 'tk', 'wlua', 'snap'],
]

test('a file runs by the last ending of its name, however written, and a script unless the PC is known to open it in an editor', () => {
  const opens = (text: string, opening: Parameters<typeof clickRuns>[1]) => clickRuns(fileAt(text, 'C:/dev', 'C:/Users/me')?.path ?? '', opening)
  const unknown = { isMac: false, editors: null }

  for (const ending of [...RUNS, ...SCRIPTS]) {
    for (const text of [`a/x.${ending}`, `C:\\dev\\x.${ending.toUpperCase()}`, `a/x.ts.${ending}`, `x.${ending}. .`, `.${ending}`]) {
      expect([text, opens(text, unknown)]).toEqual([text, true])
    }

    expect([ending, opens(`a.${ending}/x.${ending}.md`, unknown)]).toEqual([ending, false])
    // Only a script is ever an editor's.
    const known = { isMac: false, editors: [`.${ending.toLowerCase()}`] }
    expect([ending, opens(`x.${ending.toUpperCase()}`, known)]).toEqual([ending, RUNS.includes(ending)])
    expect([ending, opens(ending === 'js' ? 'x.py' : 'x.js', known)]).toEqual([ending, true])
  }

  for (const text of ['a/exe', 'src/command', 'x.commands', 'x.jars', 'a.ts', 'a.tsx', 'a.md', 'a.json', 'LICENSE', '.gitignore', 'a.']) {
    expect([text, opens(text, unknown)]).toEqual([text, false])
  }

  // On a Mac a name with no ending may be a program: what says so, its mode, no plugin can read.
  expect(['bin/tool', 'LICENSE', '.gitignore', 'a.md', '.env.local'].map(text => opens(text, { isMac: true, editors: null }))).toEqual([true, true, true, false, false])
  // Digits alone are a version, no ending: `python3.12` is a program's name.
  for (const [text, runs] of [['python3.12', true], ['bin/tool-1.2', true], ['a.mp4', false], ['a.7z', false]] as const) {
    expect([text, opens(text, { isMac: true, editors: null }), opens(text, unknown)]).toEqual([text, runs, false])
  }

  // A document is no such file, though it may hold macros, nor is what opens in an editor or as a folder.
  for (const ending of ['docm', 'xlsm', 'pptm', 'xlam', 'mdb', 'accdb', 'ini', 'plist', 'zip', 'cab', 'dll', 'ttf']) {
    expect([ending, opens(`x.${ending}`, unknown), opens(`x.${ending}`, { isMac: true, editors: null })]).toEqual([ending, false, false])
  }
})

/**
 * Windows' answers as the query's script prints them, `ending|program|app id|command`, each observed on 2026-12-29 (the
 * note above, section 1, and its script run again with the check of the two registry choices): VS Code, the packaged
 * Notepad, whose command has no `"%1"`, the picker and the Python app. The rest are its command shapes, some read alone.
 */
const CODE = 'C:\\Users\\me\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe'
const NOTEPAD = 'C:\\Program Files\\WindowsApps\\Microsoft.WindowsNotepad_11.2609.11.0_x64__8wekyb3d8bbwe\\Notepad\\Notepad.exe'
const PYTHON = 'C:\\Program Files\\WindowsApps\\PythonSoftwareFoundation.PythonManager_26.5.240.0_x64__3847v3x7pw1km\\python.exe'
const PICKER = 'C:\\WINDOWS\\system32\\OpenWith.exe'
const ANSWER = [
  `.js|${CODE}|Microsoft.VisualStudioCode|"${CODE}" "%1"`,
  `.py|${PICKER}||${PICKER} "%1"`,
  `.pyz|${PYTHON}|PythonSoftwareFoundation.PythonManager_3847v3x7pw1km!Python.Exe|"${PYTHON}"`,
  `.ps1|${NOTEPAD}|Microsoft.WindowsNotepad_8wekyb3d8bbwe!App|"${NOTEPAD}"`,
  '',
].join('\r\n')

test('a script opens in an editor only where Windows names a known one and gives it the file alone', () => {
  expect(editorsIn(ANSWER)).toEqual(['.js', '.ps1'])

  const sublime = 'C:\\Program Files\\Sublime Text\\sublime_text.exe'

  for (const [line, isEditor] of [
    // The program's path as it is written, quoted or not, in any case.
    [`.js|${sublime}||${sublime} "%1"`, true],
    [`.js|${CODE.toUpperCase()}||"${CODE}" "%1"`, true],
    ['.js|C:\\Windows\\System32\\notepad.exe||"C:\\Windows\\System32\\notepad.exe" "%1"', true],
    // More than the file, another program's command, an interpreter, the file itself run, none.
    [`.js|${CODE}||"${CODE}" --wait "%1"`, false],
    [`.js|${CODE}||"${CODE}" "%1" %*`, false],
    [`.js|${CODE}||"C:\\x\\node.exe" "%1"`, false],
    [`.js|${CODE}||"${CODE}"`, false],
    ['.js|C:\\Windows\\System32\\WScript.exe||"C:\\Windows\\System32\\WScript.exe" "%1" %*', false],
    ['.sh|C:\\Program Files\\Git\\git-bash.exe||"C:\\Program Files\\Git\\git-bash.exe" --no-cd "%L" %*', false],
    ['.py|C:\\Windows\\py.exe||"C:\\Windows\\py.exe" "%1"', false],
    ['.js|%1||"%1" %*', false],
    ['.js|||', false],
    ['.js', false],
    ['not known', false],
  ] as const) {
    expect([line, editorsIn(line)]).toEqual([line, isEditor ? ['.js'] : []])
  }
})

/** A finished row's parts as drawn, each text with its colour and weight, and its link's address where it has one. */
const partsOf = async ($: Raise, target: ReturnType<typeof ROW>) => {
  const row = await $.ui.mount(target)
  const texts = (await row.findAll({ type: 'Text' })).map(({ text, props }) => ({ text, color: props.color, bold: props.bold === true }))
  const href = (await row.find({ type: 'Link' }))?.props.href
  await row.unmount()
  return { texts, href }
}

for (const [name, env, icon, ink] of [
  ['Nerd Font icons on dark', { TERMINAL_BACKGROUND: '#0c0c0c' }, '\u{F15C} ', { text: palette('#0c0c0c').text, runs: '#ffb000' }],
  ['Nerd Font icons on light', { TERMINAL_BACKGROUND: '#f6f5f3' }, '\u{F15C} ', { text: palette('#f6f5f3').text, runs: nameInk('#f6f5f3').runs }],
  ['Symbol icons', { BETTER_TUI_NERD_FONT: '0' }, '\u25A4 ', { text: palette(REFERENCE).text, runs: '#ffb000' }],
  ['no colour', { NO_COLOR: '1' }, '\u{F15C} ', undefined],
] as const) {
  test(`the row of a file that runs or installs shows it with the file icon in a colour of its own, amber on dark and green on light, and no link, its verb in the text colour, with ${name}`, async ($, on) => {
    engine(on, { files: { [`${CWD}/setup.bat`]: 'x', [`${CWD}/notes.md`]: 'x' }, env })
    runsTools(on)
    await start($)
    await laidOut($, 1)
    const edited = async (file: string) => {
      await $.tool.call({ tool: 'Edit', tool_use_id: 't1', file_path: `${CWD}/${file}` } as never)
      return partsOf($, ROW('Edit', { file_path: `${CWD}/${file}` }))
    }
    const setup = await edited('setup.bat')
    const verb = { text: 'Edited', color: ink?.text, bold: true }
    expect(setup.texts.find(({ text }) => text === 'Edited')).toEqual(verb)
    expect(setup.texts.find(({ text }) => text.endsWith('setup.bat'))).toEqual({ text: `${icon}setup.bat`, color: ink?.runs, bold: false })
    expect(setup.href).toBeUndefined()
    // No fill and no line.
    const row = await $.ui.mount(ROW('Edit', { file_path: `${CWD}/setup.bat` }))
    expect(await lookOf(row, `${icon}setup.bat`)).toEqual([ink?.runs, undefined, false])
    await row.unmount()
    const notes = await edited('notes.md')
    expect(notes.texts.find(({ text }) => text === 'Edited')).toEqual(verb)
    expect(notes.href).toBe('file:///C:/dev/claude-setup/notes.md')
  })
}

test('a row too narrow for the name of a file that runs cuts it and stays one line, and one whose file is gone, or that runs still, is plain', async ($, on) => {
  engine(on, { files: { [`${CWD}/${'d'.repeat(60)}.exe`]: 'x' } })
  runsTools(on)
  await start($)
  await laidOut($, 1)
  const long = { file_path: `${CWD}/${'d'.repeat(60)}.exe` }

  for (const file of [long.file_path, `${CWD}/gone.exe`]) {
    await $.tool.call({ tool: 'Edit', tool_use_id: 't1', file_path: file } as never)
  }

  const row = (await drawn($, ROW('Edit', long, {}, 40))).row ?? ''
  expect(row).toMatch(/^\u{F040} Edited \u{F15C} d+…$/u)
  expect([...row].length).toBe(40)

  // A call that failed, or that an abort cut, says so after the name (d.ts 2.1.358 ToolUse at 15422, 15429 and 15447).
  for (const [ended, mark] of [
    [{ isErrored: true, output: 'File has not been read yet' }, ' ✗'],
    [{ isErrored: true, isInterrupted: true, output: 'aborted' }, ' (stopped)'],
  ] as const) {
    const { row = '', ...link } = await drawn($, ROW('Edit', long, ended, 40))
    expect([row.endsWith(`d…${mark}`), row.startsWith('\u{F040} Edited \u{F15C} dd'), [...row].length, link]).toEqual([true, true, 40, {}])
  }

  expect(await drawn($, ROW('Edit', { file_path: `${CWD}/gone.exe` }))).toEqual({ row: '\u{F040} Edited \u{F15C} gone.exe' })
  expect(await drawn($, ROW('Edit', { file_path: `${CWD}/${'d'.repeat(60)}.exe` }, { isRunning: true }))).toEqual({ row: `\u{F040} Editing \u{F15C} ${'d'.repeat(60)}.exe` })
})

/** The rows of `files`, mounted, and each one's address. */
const mounted = async ($: Raise, files: string[]) => {
  const rows = await Promise.all(files.map((file, i) => $.ui.mount({ ...ROW('Edit', { file_path: `${CWD}/${file}` }), requestId: `t${i}` })))
  return {
    hrefs: () => Promise.all(rows.map(async row => (await row.find({ type: 'Link' }))?.props.href)),
    unmount: () => Promise.all(rows.map(row => row.unmount())),
  }
}
const SCRIPT_FILES = { [`${CWD}/a.js`]: 'x', [`${CWD}/b.py`]: 'x', [`${CWD}/c.ps1`]: 'x', [`${CWD}/d.md`]: 'x' }
const addressOf = (name: string) => `file:///C:/dev/claude-setup/${name}`

test('scripts are no links until Windows has answered, once for all of them and off the draw, then those an editor opens are; a new conversation keeps the answer', async ($, on) => {
  const asked: (readonly string[])[] = []
  const talk = conversations(on)
  const time = engine(on, { files: SCRIPT_FILES, associations: () => ANSWER, asked })
  runsTools(on)
  await start($)
  await laidOut($, 1)

  for (const file of Object.keys(SCRIPT_FILES)) {
    await $.tool.call({ tool: 'Edit', tool_use_id: 't1', file_path: file } as never)
  }

  // Nothing is asked for a file that is no script.
  const other = await mounted($, ['d.md'])
  await time.advance(1)
  await other.unmount()
  expect(asked).toEqual([])

  const rows = await mounted($, ['a.js', 'b.py', 'c.ps1', 'd.md', 'a.js'])
  expect(await rows.hrefs()).toEqual([undefined, undefined, undefined, addressOf('d.md'), undefined])
  expect(asked).toEqual([])
  await time.advance(1)
  expect(await rows.hrefs()).toEqual([addressOf('a.js'), undefined, addressOf('c.ps1'), addressOf('d.md'), addressOf('a.js')])
  await rows.unmount()

  // Windows PowerShell by its whole path, with no profile of the person's, asked for every script at once.
  expect(asked.length).toBe(1)
  expect(asked[0]?.slice(0, 4)).toEqual(['C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', '-NoProfile', '-NonInteractive', '-Command'])
  expect(asked[0]?.[4]).toContain(`'${SCRIPTS.map(ending => `.${ending}`).join(' ')}'`)
  expect(asked[0]?.[4]).not.toContain('"')

  await talk.next($, 'clear')
  const after = await mounted($, ['a.js', 'b.py'])
  expect(await after.hrefs()).toEqual([addressOf('a.js'), undefined])
  await time.advance(1)
  expect([await after.hrefs(), asked.length]).toEqual([[addressOf('a.js'), undefined], 1])
  await after.unmount()
})

for (const [name, options, runsOne] of [
  ['the question ends badly', { associations: () => undefined }, 1],
  ['the session runs over ssh', { associations: () => ANSWER, env: { SSH_CONNECTION: '10.0.0.2 50000 10.0.0.1 22' } }, 0],
  ['the PC runs Linux', { associations: () => ANSWER, platform: () => 'linux' }, 0],
  ['the PC is a Mac', { associations: () => ANSWER, platform: () => 'macos' }, 0],
] as const) {
  test(`no script is a link where ${name}, and it is not asked again`, async ($, on) => {
    const asked: (readonly string[])[] = []
    const time = engine(on, { files: SCRIPT_FILES, asked, ...options })
    runsTools(on)
    await start($)
    await laidOut($, 1)

    for (const file of Object.keys(SCRIPT_FILES)) {
      await $.tool.call({ tool: 'Edit', tool_use_id: 't1', file_path: file } as never)
    }

    for (let i = 0; i < 3; i++) {
      const rows = await mounted($, ['a.js', 'b.py', 'c.ps1', 'd.md'])
      await time.advance(1)
      expect(await rows.hrefs()).toEqual([undefined, undefined, undefined, addressOf('d.md')])
      await rows.unmount()
    }

    expect(asked.length).toBe(runsOne)
  })
}

test('where the terminal shows no links, a file that runs is plain and Windows is asked nothing', async ($, on) => {
  const asked: (readonly string[])[] = []
  const time = engine(on, { files: { ...SCRIPT_FILES, [`${CWD}/setup.exe`]: 'x' }, associations: () => ANSWER, asked })
  runsTools(on)
  await start($)
  await laidOut($, 44)

  for (const name of ['a.js', 'setup.exe']) {
    await $.tool.call({ tool: 'Edit', tool_use_id: 't1', file_path: `${CWD}/${name}` } as never)
    expect(await drawn($, ROW('Edit', { file_path: `${CWD}/${name}` }))).toEqual({ row: `\u{F040} Edited \u{F15C} ${name}` })
    expect((await partsOf($, ROW('Edit', { file_path: `${CWD}/${name}` }))).texts.at(-1)?.color).toBe(palette(REFERENCE).text)
  }

  await time.advance(1)
  expect(asked).toEqual([])
})

/** A call's row in the full view (ctrl+o) of the fullscreen layout (d.ts 2.1.358 ToolUse `isExpanded` at 15434). */
const FULL = (tool: string, input: object, props: object = {}, isFullscreen = true) =>
  ({ ...ROW(tool, input, { isExpanded: true, ...props }), viewport: { columns: 120, rows: 30, isFullscreen } }) as const

/** A group of one call, `t1`, as the folded view, or an expanded group, draws it (d.ts 2.1.358 ToolGroup at 15523). */
const grouped = async ($: Raise, tool: string, input: object, isExpanded: boolean) => {
  const calls = [{ tool_use_id: 't1', tool, input, isRunning: false, isErrored: false, isInterrupted: false, output: {} }]
  const props = { calls, isActive: false, isExpanded, isCallsOnly: true }
  const ui = await $.ui.mount({ plugin: 'better-tui', surface: 'terminal', component: 'ToolGroup', requestId: 'g1', props, viewport: { columns: 120, rows: 30, isFullscreen: true } } as const)
  await ui.unmount()
}

for (const env of [{ NO_COLOR: '' }, { NO_COLOR: '1' }]) {
  test(`in the full view${env.NO_COLOR === '1' ? ' with NO_COLOR' : ''} the row of a file that runs keeps Claude Code's words and loses its link, and any other file's is Claude Code's`, async ($, on) => {
    engine(on, { env })
    await start($)
    await laidOut($, 1)
    const fullRow = async (target: ReturnType<typeof FULL>) => {
      const ui = await $.ui.mount(target)
      const text = (await ui.find({ type: 'Text' }))?.text
      const link = await ui.find({ type: 'Link' })
      await ui.unmount()
      return link === undefined ? text : 'a link'
    }
    const setup = 'C:\\dev\\setup.exe'
    const edit = { file_path: setup, old_string: 'a', new_string: 'b' }

    // Claude Code's words (`● Read(…)`, 2.1.353, observed: agent-wiki shared/notes/claude-code/
    // 2026-12-20-tool-result-pictures-2.1.353.md; `● Write(…)` and `● Update(…)`, 2.1.358, observed: 2026-12-29-plain-
    // click-on-a-file-link-mod-handler-2.1.358.md, section 3): the path as the tool gave it, a link there (OSC 8).
    await grouped($, 'Read', { file_path: setup }, false)
    expect(await fullRow(FULL('Read', { file_path: setup }))).toBe(`● Read(${setup})`)
    expect(await fullRow(FULL('Write', { file_path: setup, content: 'x' }))).toBe(`● Write(${setup})`)
    expect(await fullRow(FULL('Edit', { ...edit, replace_all: false }))).toBe(`● Update(${setup})`)
    expect(await fullRow(FULL('Edit', edit, { isErrored: true }))).toBe(`● Update(${setup})`)
    // A script no editor is known to open, a file on another PC, one wider than the view, which wraps.
    for (const path of ['C:/dev/a.py', '\\\\server\\share\\a.txt', `C:/dev/${'d'.repeat(130)}.bat`]) {
      expect(await fullRow(FULL('Write', { file_path: path, content: 'x' }))).toBe(`● Write(${path})`)
    }
    // The one character past the control characters that Claude Code refuses a row for (tests/patch.test.mjs, `REFUSED`).
    expect(await fullRow(FULL('Write', { file_path: 'C:/dev/a\u{10eeee}.bat', content: 'x' }))).toBe('● Write(C:/dev/a<U+10EEEE>.bat)')

    // A file to view; a call still running, or one an abort cut (`output` its text, d.ts 2.1.358 ToolUse at 15429 and
    // 15447), whose bullet no picture shows; an input its row may say more of, a Read's of some lines (d.ts 26683) or an
    // Edit's that fills an empty file; the main screen's full view; a row that may hold its result.
    expect(await fullRow(FULL('Write', { file_path: 'C:/dev/a.md', content: 'x' }))).toBe('engine')
    expect(await fullRow(FULL('Edit', edit, { isRunning: true }))).toBe('engine')
    expect(await fullRow(FULL('Edit', edit, { isErrored: true, isInterrupted: true, output: 'aborted' }))).toBe('engine')
    expect(await fullRow(FULL('Edit', { ...edit, old_string: '' }))).toBe('engine')
    for (const part of [{ offset: 3 }, { limit: 5 }, { offset: 3, limit: 5 }, { pages: '1-2' }]) {
      expect(await fullRow(FULL('Read', { file_path: setup, ...part }))).toBe('engine')
    }

    for (const [tool, input] of [['Read', { file_path: setup }], ['Write', { file_path: setup, content: 'x' }], ['Edit', edit]] as const) {
      expect(await fullRow(FULL(tool, input, {}, false))).toBe('engine')
    }
    await grouped($, 'Read', { file_path: setup }, true)
    expect(await fullRow(FULL('Read', { file_path: setup }))).toBe('engine')
  })
}

test("where the terminal shows no links, a full view row of a file that runs is Claude Code's", async ($, on) => {
  engine(on)
  await start($)
  await laidOut($, 44)
  const ui = await $.ui.mount(FULL('Write', { file_path: 'C:/dev/setup.exe', content: 'x' }))
  expect((await ui.find({ type: 'Text' }))?.text).toBe('engine')
  await ui.unmount()
})

/**
 * Claude Code's result of a `Write` that made a file, beneath the plugin: its heading, whose path is a link where it is
 * whole and none where it is relative, then its preview, here the content it was given (2.1.358, observed on a screen read
 * cell by cell: `_.bat` had no link, `C:/dev/better-tui/plugin/x.ps1` and `C:/dev/a.bat` one).
 */
const wroteBeneath = (on: On) =>
  on('ui.render', { component: 'ToolResult' }, ($, e) => {
    const { Box, Link, Text } = $.ui.resolve(e)
    const { filePath, content } = e.props.output as { filePath: string; content: string }
    // Nor is one no `Link` takes here (d.ts 2.1.358 LinkProps: 2048 characters, none a control one).
    const isWhole = /^(?:[A-Za-z]:)?[\\/][^\n]{0,2000}$/.test(filePath)

    return (
      <Box flexDirection="column">
        <Text>Claude Code wrote {isWhole ? <Link href={`file:///${filePath}`} label={filePath} /> : filePath}</Text>
        <Text>{`preview: ${content}`}</Text>
      </Box>
    )
  })

/**
 * The result of a `Write` that made `filePath`, in the shape a probe logged it on 2.1.358 (agent-wiki shared/notes/
 * claude-code/2026-12-30-wrote-row-without-its-link-probes-2.1.358.md; d.ts 2.1.358 Write output at 32517).
 */
const WROTE = (filePath: string, content: string, columns = 130, { output = {}, props = {}, viewport = {} }: { output?: object; props?: object; viewport?: object } = {}) =>
  ({
    plugin: 'better-tui',
    surface: 'terminal',
    component: 'ToolResult',
    requestId: 'w1',
    props: {
      tool_use_id: 'w1',
      tool: 'Write',
      output: { type: 'create', filePath, content, structuredPatch: [], originalFile: null, userModified: false, ...output },
      isErrored: false,
      isExpanded: false,
      ...props,
    },
    viewport: { columns, rows: 30, isFullscreen: true, ...viewport },
  }) as const

/** The result as drawn: the plugin's heading row by row, what lies beneath it, how far that is pulled up, and its link. */
const wrote = async ($: Raise, target: ReturnType<typeof WROTE>) => {
  const ui = await $.ui.mount(target)
  const drawing = await wroteIn(ui)
  await ui.unmount()
  return drawing
}

/** `wrote` of a result that is mounted. */
const wroteIn = async (ui: Pick<Awaited<ReturnType<Raise['ui']['mount']>>, 'find' | 'findAll'>) => {
  const texts = await ui.findAll({ type: 'Text' })
  const rows = texts.filter(({ props }) => props.wrap === 'truncate-end').map(({ text }) => text)
  const beneath = texts.filter(({ text }) => /^(?:Claude Code wrote|preview:) /.test(text)).map(({ text }) => text)
  const pulled = (await ui.findAll({ type: 'Box' })).map(({ props }) => props.marginTop).find(margin => margin !== undefined)
  const link = await ui.find({ type: 'Link' })
  return { rows, beneath, pulled, href: link?.props.href }
}

/** `lines` as a row `columns` wide holds each, blank to its end. */
const across = (columns: number, lines: string[]) => lines.map(line => `${line}${' '.repeat(columns - [...line].length)}`)
/** The folder of the scout's recorded Writes, and a file's content of 40 lines. */
const PROBED = 'C:/Users/Home Office/AppData/Local/Temp/claude/s/198288045300/scratchpad/wrote-probe/w'
const FORTY = 'x\n'.repeat(40)

test("the result of a Write that made a file that runs has Claude Code's words over its preview, with the file icon and no link", async ($, on) => {
  wroteBeneath(on)
  engine(on)
  await start($)
  await laidOut($, 1)

  expect(await wrote($, WROTE(`${PROBED}/new.bat`, FORTY))).toEqual({
    rows: across(130, [`  ⎿  Wrote 40 lines to \u{F15C} ${PROBED}/new.bat`]),
    beneath: ['Claude Code wrote _.bat', `preview: ${FORTY}`],
    pulled: -1,
    href: undefined,
  })
})

/** Two lines of a file, and the longest path of the recorded Writes. */
const TWO = 'x\nx\n'
const LONG_PATH = `${PROBED}/a-rather-long-folder-name-for-wrapping/another-long-folder-name-to-push-it-further/the-very-long-file-name-of-an-installer.bat`

// Claude Code's own headings on 2.1.358, each row as its screen held it (the note above, its baseline runs, and this
// ticket's own at 50, 34 and 20 columns, with wide characters among them), less the icon.
for (const [columns, path, content, rows] of [
  [50, `${PROBED}/new.bat`, FORTY, ['Wrote 40 lines to >C:/Users/Home ', 'Office/AppData/Local/Temp/claude/s/19828', '8045300/scratchpad/wrote-probe/w/new.bat']],
  [50, `${PROBED}/short.ps1`, TWO, ['Wrote 2 lines to >C:/Users/Home Office/Ap', 'pData/Local/Temp/claude/s/198288045300/s', 'cratchpad/wrote-probe/w/short.ps1']],
  [36, `${PROBED}/new.bat`, FORTY, ['Wrote 40 lines to ', '>C:/Users/Home Office/AppDa', 'ta/Local/Temp/claude/s/198', '288045300/scratchpad/wrote', '-probe/w/new.bat']],
  [130, LONG_PATH, TWO, [`Wrote 2 lines to >${PROBED}/a-rather-long-fo`, 'lder-name-for-wrapping/another-long-folder-name-to-push-it-further/the-very-long-file-name-of-an-installer.bat']],
  [50, LONG_PATH, TWO, ['Wrote 2 lines to >C:/Users/Home ', 'Office/AppData/Local/Temp/claude/s/19828', '8045300/scratchpad/wrote-probe/w/a-rathe', 'r-long-folder-name-for-wrapping/another-', 'long-folder-name-to-push-it-further/the-', 'very-long-file-name-of-an-installer.bat']],
  [50, 'C:/dev/x/文档 資料/很长的文件夹名字很长的文件夹名字很长的文件夹名字/a.bat', 'x\n'.repeat(1500), ['Wrote 1500 lines to >C:/dev/x/文档 ', '資料/很长的文件夹名字很长的文件夹名字很', '长的文件夹名字/a.bat']],
  // Vowel signs that take no cell (Bun 1.4.2's `wrapAnsi`, asked on 2026-12-30: one row from 50 columns on).
  [50, 'C:/dev/தமிழ் கோப்பு/நிறுவு.bat', 'x\n'.repeat(12), ['Wrote 12 lines to >C:/dev/தமிழ் கோப்பு/நிறுவு.bat']],
  // After a row filled to its last cell one blank is gone, but took its cell where the next row was filled: words of 23
  // and 60, a second blank, and two words as long as a row, each after an empty one.
  [50, `C:/${'a'.repeat(20)}  bbb/c.ps1`, TWO, [`Wrote 2 lines to >C:/${'a'.repeat(20)}`, ' bbb/c.ps1']],
  [50, `C:/${'a'.repeat(20)} ${'a'.repeat(60)}/c d.bat`, TWO, [`Wrote 2 lines to >C:/${'a'.repeat(20)}`, 'a'.repeat(39), `${'a'.repeat(21)}/c d.bat`]],
  [50, `C:/${'a'.repeat(20)} ${'a'.repeat(40)} ${'a'.repeat(40)} d.bat`, TWO, [`Wrote 2 lines to >C:/${'a'.repeat(20)}`, '', 'a'.repeat(40), '', 'a'.repeat(40), 'd.bat']],
] as const) {
  test(`at ${columns} columns the heading of ${path.slice(-30)} breaks where Claude Code's does, so the preview stays in its row`, async ($, on) => {
    wroteBeneath(on)
    engine(on)
    await start($)
    await laidOut($, 1)
    const drawn = await wrote($, WROTE(path, content, columns))
    expect(drawn.rows.map(row => row.trimEnd())).toEqual(rows.map((row, i) => `${i === 0 ? '  ⎿  ' : '     '}${row.replace('>', '\u{F15C} ')}`.trimEnd()))
    expect([drawn.pulled, drawn.href]).toEqual([-1, undefined])
  })
}

test("the heading has Claude Code's count, and the path from the project's folder as it shows it, from the home folder as a tool row has it, else as given", async ($, on) => {
  wroteBeneath(on)
  engine(on)
  await start($)
  await laidOut($, 1)
  const words = async (path: string, content: string) => (await wrote($, WROTE(path, content))).rows.map(row => row.trimEnd())

  // Each path's form and each count observed on 2.1.358, there with this repository's folder and home folder (the note
  // above, "Things the builder must keep", and this ticket's own runs), but the last: Claude Code has that one as given.
  for (const [path, shown] of [
    ['C:\\dev\\claude-setup\\plugin\\hooks\\x.bat', 'plugin\\hooks\\x.bat'],
    ['C:/dev/claude-setup/plugin/x.bat', 'plugin\\x.bat'],
    ['c:\\DEV\\Claude-setup\\a.bat', 'a.bat'],
    ['C:\\dev\\claude-setup-other\\a.bat', 'C:\\dev\\claude-setup-other\\a.bat'],
    ['C:/dev/a.bat', 'C:/dev/a.bat'],
    ['C:\\Users\\me\\x.bat', '~\\x.bat'],
    ['C:/Users/me/x.bat', '~\\x.bat'],
  ] as const) {
    expect(await words(path, TWO)).toEqual([`  ⎿  Wrote 2 lines to \u{F15C} ${shown}`])
  }

  for (const [content, count] of [['', '0 lines'], ['a', '1 line'], ['a\n', '1 line'], ['\n', '1 line'], ['a\n\n', '2 lines'], ['a\r\nb\r\n', '2 lines'], ['a\rb', '1 line']] as const) {
    expect([content, await words('C:/dev/a.bat', content)]).toEqual([content, [`  ⎿  Wrote ${count} to \u{F15C} C:/dev/a.bat`]])
  }
})

test("in the full view the heading has the path as Claude Code's own has it there, whole and as given, so that it breaks into the same rows", async ($, on) => {
  wroteBeneath(on)
  engine(on)
  await start($)
  await laidOut($, 1)
  const heading = async (path: string, columns = 130) =>
    (await wrote($, WROTE(path, TWO, columns, { props: { isExpanded: true } }))).rows.map(row => row.trimEnd())

  // Claude Code's own on 2.1.358 with ctrl+o and `--verbose`, observed for each kind of path (agent-wiki shared/notes/
  // claude-code/2026-12-30-new-heading-of-every-write-2.1.358.md, 1A).
  for (const path of ['C:\\dev\\claude-setup\\docs\\todo.txt', 'C:/dev/claude-setup/todo.txt', 'C:\\Users\\me\\todo.txt', 'D:\\other\\todo.txt']) {
    expect(await heading(path)).toEqual([`  ⎿  Wrote 2 lines to ${FILE(path)}`.trimEnd()])
    expect(await heading(path.replace('.txt', '.bat'))).toEqual([`  ⎿  Wrote 2 lines to \u{F15C} ${path.replace('.txt', '.bat')}`])
  }

  // The short path would take one row here (`docs\agent-…\notes.txt`), and the whole one takes two.
  expect(await heading('C:\\dev\\claude-setup\\docs\\agent-abaf87e1e4aadd7fd\\notes.txt', 60)).toEqual([
    '  ⎿  Wrote 2 lines to  \u{F15C} C:\\dev\\claude-setup\\docs\\agent-ab',
    '     af87e1e4aadd7fd\\notes.txt',
  ])
})

test('each row of the heading reads from the left, or one that starts with a Hebrew letter has the blanks that fill it moved before its text', async ($, on) => {
  wroteBeneath(on)
  engine(on)
  await start($)
  await laidOut($, 1)

  // Claude Code orders right-to-left letters itself on Windows Terminal, and each row of a Text by the row's first strong
  // letter unless the Text has a `dir` (d.ts 2.1.358 TextProps at 19945). Observed there on 2.1.358 at 60 and 130 columns:
  // without it `החג.txt` stood at the right edge, with it at column 5, its end blank after it.
  for (const name of ['רשימת קניות לשבת ולשבוע הבא אחרי החג', 'דוח 2026 report סופי גרסה final אחרון מאוד לשנה הבאה']) {
    for (const [ending, isExpanded] of [['txt', false], ['txt', true], ['bat', false]] as const) {
      const ui = await $.ui.mount(WROTE(`${CWD}/a folder of notes/${name}.${ending}`, TWO, 50, { props: { isExpanded } }))
      const rows = (await ui.findAll({ type: 'Text' })).filter(({ props }) => props.wrap === 'truncate-end')
      await ui.unmount()
      expect(rows.some(({ text }) => /^ +[\u05d0-\u05ea]/.test(text))).toBe(true)
      expect(rows.map(({ props }) => props.dir)).toEqual(rows.map(() => 'ltr'))
    }
  }
})

// The rows of both headings, Claude Code's own for `my notes\setup file.bat` and the one it draws for `_.bat`, as its
// screen held them on 2.1.358 (this ticket's own runs).
for (const [columns, rows, covered] of [
  [34, ['Wrote 40 lines to >my', 'notes\\setup file.bat'], 1],
  [30, ['Wrote 40 lines to >my', 'notes\\setup', 'file.bat'], 2],
  [24, ['Wrote 40 lines', 'to >my', 'notes\\setup', 'file.bat'], 2],
  [20, ['Wrote 40', 'lines to', '>my notes\\s', 'etup', 'file.bat'], 3],
] as const) {
  test(`in a window of ${columns} columns the heading covers all ${covered} of the rows Claude Code's own then takes`, async ($, on) => {
    wroteBeneath(on)
    engine(on)
    await start($)
    await laidOut($, 1)
    const drawn = await wrote($, WROTE(`${CWD}/my notes/setup file.bat`, FORTY, columns))
    expect(drawn.rows.map(row => row.trimEnd())).toEqual(rows.map((row, i) => `${i === 0 ? '  ⎿  ' : '     '}${row.replace('>', '\u{F15C} ')}`))
    expect(drawn.pulled).toBe(-covered)
    // Each of its rows is blank to the end, so nothing shows through.
    expect(drawn.rows.map(row => [...row].length)).toEqual(drawn.rows.map(() => columns))
  })
}

/**
 * The widths at which a heading that is one row from `oneRow` columns on can differ: each up to there, and a wide one, as
 * between them a wider window only adds blanks. One past 140 is several rows at every width here, its breaks at other
 * characters at each: from 60 on, where its rows are few and long, every fifth width stands for those between. Drawing
 * each width of all the paths in one took the two sweeps below 21 s on GitHub's Windows runner (Doofess/better-tui#116).
 * Each checks `oneRow` itself, so that no width a row more or less begins at is passed over.
 */
const widthsTo = (oneRow: number) =>
  Array.from({ length: 130 }, (_, i) => 11 + i).filter(columns => columns === 140 || (oneRow <= 140 ? columns <= oneRow : columns <= 60 || columns % 5 === 0))

for (const [path, content, oneRow] of [
  [`${CWD}/a.bat`, 'x\n'.repeat(12_345), 36],
  [`${CWD}/x.settingcontent-ms`, FORTY, 47],
  ['C:/.bat', TWO, 34],
  ['C:/a b/c d.command', '', 45],
  [LONG_PATH, FORTY, 1000],
  ['C:/dev/文档 資料/很长的文件夹名字 很长的文件夹名字/安装.bat', TWO, 86],
] as const) {
  test(`as a window widens the heading of ${path.slice(-30)} is at least as tall as Claude Code's own beneath it, and each of its rows is blank to the end`, LONG, async ($, on) => {
    wroteBeneath(on)
    engine(on)
    await start($)
    await laidOut($, 1)

    for (const columns of widthsTo(oneRow)) {
      const { rows, pulled } = await wrote($, WROTE(path, content, columns))
      expect([columns, rows.length === 1, rows.length + (pulled as number) >= 0, rows.filter(row => cellsOf(row) !== columns)]).toEqual([columns, columns >= oneRow, true, []])
    }
  })
}

// Names that Claude Code's own heading could break where the longer path does not: with blanks in them, with wide
// characters, with a mark that takes no cell. On a Mac, where a name with no ending may be a program's. At 45 columns the
// first, in `tools/`, took 3 rows beneath the 2 of the heading over them, which then stood on the row above the result.
for (const name of [
  'convert-all-the-customer-invoices to-pdf',
  'run-database-migration (copy)',
  'cgbfcdcehgdeaggeaaagdh f',
  'b.exe  ',
  '安装程序安装程序安装程序安装程序安装程序安装程序安',
  '\u0301.command',
]) {
  test(`at no width does Claude Code's own heading take more rows than the one over it for ${JSON.stringify(name)}`, LONG, async ($, on) => {
    wroteBeneath(on)
    on('*', (_, e, next) => (next.is('session.root', e) ? ({ value: '/home/u/p' } as never) : next(e as never)))
    engine(on, { platform: () => 'macos', env: { USERPROFILE: '', HOME: '/home/u' }, vcs: () => null })
    await start($)
    await laidOut($, 1)
    const taller: unknown[] = []

    for (const folder of ['/home/u/p/', '/home/u/p/tools/', '/home/u/']) {
      for (let columns = 11; columns <= 50; columns++) {
        const { rows, pulled } = await wrote($, WROTE(`${folder}${name}`, FORTY, columns))

        if (rows.length === 0 || rows.length < -(pulled as number)) {
          taller.push([folder, columns, rows.length, pulled])
        }
      }
    }

    expect(taller).toEqual([])
  })
}

/** The row of the `Write` whose result `WROTE` is, above it. */
const ABOVE = (path: string, columns = 130, props: object = {}) => ({ ...ROW('Write', { file_path: path, content: TWO }, { tool_use_id: 'w1', ...props }, columns), requestId: 'w0' })

/** A file Claude made in this session, each of its folders' slashes as given: the call run to its end. */
const made = ($: Raise, path: string) => $.tool.call({ tool: 'Write', tool_use_id: 'w1', file_path: path } as never)

/** The row of a Write as a person reads it: whether it names the file whole, as a link or in a running file's colour. */
const namesIt = async (row: Pick<Awaited<ReturnType<Raise['ui']['mount']>>, 'findAll'>, name: string) => {
  const texts = await row.findAll({ type: 'Text' })
  return texts.some(({ text, props }) => text.trim().replace('\u{F15C} ', '') === name && (props.underline === true || props.color === nameInk('#0c0c0c').runs))
}

for (const [path, shown, standIn] of [
  [`${CWD}/docs/notes.txt`, 'docs/notes.txt', 'notes.txt'],
  ['C:\\Users\\me\\AppData\\Local\\Temp\\notes.txt', '~\\AppData\\Local\\Temp\\notes.txt', 'notes.txt'],
  [`${CWD}/install.bat`, 'install.bat', '_.bat'],
] as const) {
  test(`the result of a new file says how many lines were written and no name where the row above it shows ${shown} whole`, async ($, on) => {
    wroteBeneath(on)
    engine(on, { files: { [path.replaceAll('\\', '/')]: 'x' }, env: { TERMINAL_BACKGROUND: '#0c0c0c' } })
    runsTools(on)
    await start($)
    await laidOut($, 1)
    await made($, path)

    for (const columns of [130, 60]) {
      const row = await $.ui.mount(ABOVE(path, columns))
      expect([columns, await namesIt(row, shown)]).toEqual([columns, true])
      // Claude Code's own heading beneath, of one row, is covered by this one.
      expect(await wrote($, WROTE(path, FORTY, columns))).toEqual({
        rows: across(columns, ['  ⎿  Wrote 40 lines']),
        beneath: [`Claude Code wrote ${standIn}`, `preview: ${FORTY}`],
        pulled: -1,
        href: undefined,
      })
      await row.unmount()
    }
  })
}

/** What the heading of a mounted result says, its rows together. */
const saidIn = async (ui: Parameters<typeof wroteIn>[0]) => (await wroteIn(ui)).rows.join('').replace(/\s+/g, ' ').trim()

test('a result names its file until the row above it is known to, whichever of the two is drawn first', async ($, on) => {
  const path = `${CWD}/notes.txt`
  wroteBeneath(on)
  const time = engine(on, { files: { [path]: 'x' } })
  runsTools(on)
  await start($)
  await laidOut($, 1)
  const NAMED = '⎿ Wrote 2 lines to \u{F15C} notes.txt'

  // As in a conversation that was resumed: nothing was looked up yet, and the row is plain.
  const row = await $.ui.mount(ABOVE(path))
  const result = await $.ui.mount(WROTE(path, TWO))
  expect(await saidIn(result)).toBe(NAMED)
  await time.advance(1)
  expect([(await row.findAll({ type: 'Link' })).length, await saidIn(result)]).toEqual([1, '⎿ Wrote 2 lines'])
  await row.unmount()
  await result.unmount()

  // The result of another call, before its row and after: the file is known already, so no lookup draws the result again.
  const id = { tool_use_id: 'w2' }
  const early = await $.ui.mount({ ...WROTE(path, TWO, 130, { props: id }), requestId: 'w2' })
  await time.advance(1)
  expect(await saidIn(early)).toBe(NAMED)
  const late = await $.ui.mount({ ...ABOVE(path, 130, id), requestId: 'w3' })
  await time.advance(1)
  expect(await saidIn(early)).toBe('⎿ Wrote 2 lines')
  await late.unmount()
  await early.unmount()
})

test('a result keeps the name where the row above it is no link and runs nothing: gone, elsewhere than the file, or in the full view', async ($, on) => {
  const path = `${CWD}/notes.txt`
  const files: Record<string, string> = { [path]: 'x' }
  wroteBeneath(on)
  const time = engine(on, { files })
  runsTools(on)
  await start($)
  await laidOut($, 1)
  await made($, path)
  const said = async (given: string, { row = {}, result = {} }: { row?: object; result?: object } = {}) => {
    const above = await $.ui.mount(ABOVE(given, 130, row))
    const ui = await $.ui.mount(WROTE(path, TWO, 130, { props: result }))
    await time.advance(1)
    const words = await saidIn(ui)
    await above.unmount()
    await ui.unmount()
    return words
  }

  expect(await said(path)).toBe('⎿ Wrote 2 lines')
  // The full view keeps it under every row, Claude Code's own here.
  expect(await said(path, { row: { isExpanded: true }, result: { isExpanded: true } })).toBe(`⎿ Wrote 2 lines to \u{F15C} ${path}`)
  // A path from the folder a shell had moved to is no file where the row looks for it.
  expect(await said('sub/notes.txt')).toBe('⎿ Wrote 2 lines to \u{F15C} notes.txt')
  // And where there is one, the row names another file than was written.
  files[`${CWD}/sub/notes.txt`] = 'x'
  await shellRan($)
  expect(await said('sub/notes.txt')).toBe('⎿ Wrote 2 lines to \u{F15C} notes.txt')
  delete files[path]
  await shellRan($)
  expect(await said(path)).toBe('⎿ Wrote 2 lines to \u{F15C} notes.txt')
})

// Widths at which each name is whole in its row and the heading beneath would take more rows than the words alone, among them.
for (const [path, name] of [
  [`${CWD}/a.ts`, 'a.ts'],
  ['C:\\Users\\me\\AppData\\Local\\Temp\\notes.txt', '~\\AppData\\Local\\Temp\\notes.txt'],
  [`${CWD}/install.bat`, 'install.bat'],
  [`${CWD}/a-name-of-a-file-that-is-rather-long-for-its-row.test.tsx`, 'a-name-of-a-file-that-is-rather-long-for-its-row.test.tsx'],
  [`${CWD}/a-name-with-no-ending-that-is-rather-long`, 'a-name-with-no-ending-that-is-rather-long'],
  [`${CWD}/generate-dockerfile-from-template.ts`, 'generate-dockerfile-from-template.ts'],
  [`${CWD}/CMakeLists.txt`, 'CMakeLists.txt'],
] as const) {
  test(`at each width the result under the row of ${name} names it where the row does not, and covers Claude Code's heading`, LONG, async ($, on) => {
    wroteBeneath(on)
    engine(on, { files: { [path.replaceAll('\\', '/')]: 'x' }, env: { TERMINAL_BACKGROUND: '#0c0c0c' } })
    runsTools(on)
    await start($)
    await laidOut($, 1)
    await made($, path)
    const bare: number[] = []

    for (let columns = 20; columns <= 80; columns++) {
      const row = await $.ui.mount(ABOVE(path, columns))
      const isWhole = await namesIt(row, name)
      await row.unmount()
      const { rows, pulled, beneath } = await wrote($, WROTE(path, TWO, columns))
      const isBare = !rows.join('').includes(' to')
      // Never twice where the words alone can stand over Claude Code's heading, which takes 32 columns with `_.tsx` in it.
      expect([columns, isBare && !isWhole, rows.length >= -(pulled as number), rows.filter(each => cellsOf(each) !== columns)]).toEqual([columns, false, true, []])

      if (isBare) {
        bare.push(columns)
        expect(rows.length).toBe(1)
      } else if (isWhole) {
        expect([columns, columns < 32 || name === 'CMakeLists.txt']).toEqual([columns, true])
      }

      // The ending Claude Code colours the preview by is always there, and a name that may count whole is whole. For one with
      // no ending that is too long to count, a word with none may stand.
      const by = name === 'CMakeLists.txt' ? ` ${name}` : /\.\w+$/.exec(name)?.[0]
      const standIns = by !== undefined ? [by] : isBare ? [name, ' _'] : [name]
      expect([columns, beneath[0], standIns.some(each => beneath[0]?.endsWith(each))]).toEqual([columns, beneath[0], true])
    }

    expect(bare.length).toBeGreaterThan(0)
    expect(bare).toEqual(bare.map((_, i) => (bare[0] as number) + i))
  })
}

// What Claude Code is handed for a name whole in its row, at a width where its own heading for that name takes two rows: a part
// of the name that fits one, and the result is bare, or the name where less of it may cost the preview its colours.
for (const [name, columns, standIn, platform] of [
  ['v1.2-with-all-that-changed-since-the-last', 60, '_'],
  ['generate-dockerfile-from-template.ts', 60, '_.ts'],
  ['the-makefile-of-the-whole-project.test.tsx', 60, '_.test.tsx'],
  ['the-image-of-the-build-server.Dockerfile', 60, '_.Dockerfile'],
  ['the-rules-of-the-whole-project.Makefile', 60, '_.Makefile'],
  ['Dockerfile.of-the-build-server-at-home', 60, 'Dockerfile.of-the-build-server-at-home'],
  ['Dockerfile.dev', 34, 'Dockerfile.dev'],
  ['GNUmakefile', 34, 'GNUmakefile'],
  // On a Mac, where a name with no ending may be a program's.
  ['run-the-database-migration-once-more', 60, '_', 'macos'],
  // No one has seen whether Claude Code colours by these.
  ['Jenkinsfile', 34, 'Jenkinsfile'],
  ['a-name-with-no-ending-of-33-cells', 50, 'a-name-with-no-ending-of-33-cells'],
] as const) {
  test(`under a row that shows ${name} whole Claude Code is handed ${standIn}`, async ($, on) => {
    const path = `${CWD}/${name}`
    wroteBeneath(on)
    engine(on, { files: { [path]: 'x' }, env: { TERMINAL_BACKGROUND: '#0c0c0c' }, ...(platform === undefined ? {} : { platform: () => platform, vcs: () => null }) })
    runsTools(on)
    await start($)
    await laidOut($, 1)
    await made($, path)
    const row = await $.ui.mount(ABOVE(path, columns))
    expect(await namesIt(row, name)).toBe(true)
    await row.unmount()
    const { rows, beneath } = await wrote($, WROTE(path, TWO, columns))
    expect([beneath[0], rows.join('').includes(' to')]).toEqual([`Claude Code wrote ${standIn}`, standIn === name])
  })
}

for (const [name, env, icon] of [
  ['Nerd Font icons on dark', { TERMINAL_BACKGROUND: '#0c0c0c' }, '\u{F15C} '],
  ['Nerd Font icons on light', { TERMINAL_BACKGROUND: '#f6f5f3' }, '\u{F15C} '],
  ['Symbol icons', { BETTER_TUI_NERD_FONT: '0' }, '\u25A4 '],
] as const) {
  test(`the heading's icon and path have the colour of a tool row's file that runs, the count alone is bold, with ${name}`, async ($, on) => {
    wroteBeneath(on)
    engine(on, { files: { 'C:/dev/a.bat': 'x' }, env })
    runsTools(on)
    await start($)
    await laidOut($, 1)
    await $.tool.call({ tool: 'Write', tool_use_id: 't1', file_path: 'C:/dev/a.bat' } as never)
    const highlight = (await partsOf($, ROW('Write', { file_path: 'C:/dev/a.bat' }))).texts.find(({ text }) => text === `${icon}C:/dev/a.bat`)
    expect(highlight?.color).toBeDefined()

    const ui = await $.ui.mount(WROTE('C:/dev/a.bat', TWO))
    const texts = (await ui.findAll({ type: 'Text' })).filter(({ props }) => props.wrap === undefined).map(({ text, props }) => ({ text, color: props.color, bold: props.bold === true }))
    await ui.unmount()
    expect(texts.find(({ text }) => text.endsWith('a.bat') && text.startsWith(icon))).toEqual(highlight)
    expect(texts.filter(({ bold }) => bold)).toEqual([{ text: '2 ', color: undefined, bold: true }])
  })
}

test("Claude Code's own heading beneath names the file by its ending alone, or by a name with none, in every view", async ($, on) => {
  wroteBeneath(on)
  engine(on, { platform: () => 'macos', vcs: () => null })
  await start($)
  await laidOut($, 1)

  for (const [path, name] of [
    ['C:/dev/setup.tar.gz.exe', '_.exe'],
    ['C:/dev/.bat', '.bat'],
    ['C:/dev/a.b/Makefile', 'Makefile'],
  ] as const) {
    for (const [isExpanded, isFullscreen] of [[false, true], [true, true], [false, false], [true, false]]) {
      const { beneath, rows, href } = await wrote($, WROTE(path, TWO, 130, { props: { isExpanded }, viewport: { isFullscreen } }))
      expect([beneath, rows.map(row => row.trimEnd()), href]).toEqual([[`Claude Code wrote ${name}`, `preview: ${TWO}`], [`  ⎿  Wrote 2 lines to \u{F15C} ${path}`], undefined])
    }
  }
})

test("the result of any other Write, and of one that failed or has a shape not known, is Claude Code's", async ($, on) => {
  wroteBeneath(on)
  engine(on)
  await start($)
  await laidOut($, 1)
  const bat = 'C:/dev/a.bat'

  for (const [why, target] of [
    // What the plugin can give no address.
    ['a path with a line end in it', WROTE('C:/dev/a\nb.md', TWO)],
    ['a path too long for a link', WROTE(`C:/dev/${'a/'.repeat(1100)}b.md`, TWO)],
    ['a hidden part of a file', WROTE('C:/dev/a.md:b', TWO)],
    // Claude Code draws no link for one (2.1.358, observed in this ticket's own runs).
    ['a network path', WROTE('\\\\srv\\share\\a.bat', TWO)],
    ['a file overwritten, with nothing changed', WROTE(bat, TWO, 130, { output: { type: 'update' } })],
    ['a write held for review', WROTE(bat, TWO, 130, { output: { staged: true } })],
    ['a write that failed', WROTE(bat, TWO, 130, { props: { isErrored: true } })],
    ['no content', WROTE(bat, TWO, 130, { output: { content: undefined } })],
    ["another tool's", WROTE(bat, TWO, 130, { props: { tool: 'mcp__files__Write' } })],
    ['the desktop app', { ...WROTE(bat, TWO), surface: 'desktop' as const }],
  ] as const) {
    const { rows, pulled, beneath } = await wrote($, target as ReturnType<typeof WROTE>)
    const { filePath } = target.props.output
    expect([why, rows, pulled, beneath[0]]).toEqual([why, [], undefined, `Claude Code wrote ${filePath}`])
  }
})

// Which new files Claude Code shows as a plan, `/plan to preview` alone, on 2.1.358 (observed in this ticket's own runs,
// each file of `ANY` under each value of the setting, given by `--settings`): those whose path begins with the plans
// folder's, letter for letter, whatever their ending.
const PLANS = 'C:\\Users\\me\\.claude\\plans\\'
const DOCS = 'C:\\dev\\claude-setup\\docs\\'
const ANY = [
  `${PLANS}a.md`,
  `${PLANS}a.txt`,
  `${PLANS}a.md`.replaceAll('\\', '/'),
  `${PLANS}a.md`.replace('C:', 'c:'),
  `${DOCS}a.md`,
  `${DOCS}sub\\a.md`,
  `${DOCS}a.txt`,
  `${DOCS}a.md`.replaceAll('\\', '/'),
  `${DOCS}a.md`.replace('C:', 'c:'),
  'C:\\dev\\claude-setup\\DOCS\\a.md',
  'C:\\dev\\claude-setup\\docs-other\\a.md',
  'C:\\dev\\claude-setup\\~\\plans\\a.md',
  'C:\\dev\\claude-setup\\a.md',
  'C:\\dev\\probe-plans\\a.md',
]
const IN_DOCS = [`${DOCS}a.md`, `${DOCS}sub\\a.md`, `${DOCS}a.txt`]
const DEFAULT = [`${PLANS}a.md`, `${PLANS}a.txt`]

for (const [setting, plans] of [
  [undefined, DEFAULT],
  ['', DEFAULT],
  ['docs', IN_DOCS],
  ['./docs/', IN_DOCS],
  ['C:/dev/claude-setup/docs', IN_DOCS],
  ['~/plans', ['C:\\dev\\claude-setup\\~\\plans\\a.md']],
  ['.', [...IN_DOCS, 'C:\\dev\\claude-setup\\DOCS\\a.md', 'C:\\dev\\claude-setup\\docs-other\\a.md', 'C:\\dev\\claude-setup\\~\\plans\\a.md', 'C:\\dev\\claude-setup\\a.md']],
  // A folder outside the project's counts for nothing, nor does one whose drive has another case.
  ['../probe-plans', DEFAULT],
  ['C:\\dev\\probe-plans', DEFAULT],
  ['c:\\dev\\claude-setup\\docs', DEFAULT],
] as const) {
  test(`a new plan keeps Claude Code's own result, and no other file does, with plansDirectory ${JSON.stringify(setting)}`, async ($, on) => {
    wroteBeneath(on)
    engine(on, { settings: () => ({ plansDirectory: setting }) })
    await start($)
    await laidOut($, 1)
    const kept: string[] = []

    for (const path of ANY) {
      const { rows, beneath } = await wrote($, WROTE(path, TWO))

      if (rows.length === 0) {
        expect(beneath[0]).toBe(`Claude Code wrote ${path}`)
        kept.push(path)
      }
    }

    expect(kept).toEqual([...plans])
  })
}

test("where the settings cannot be read a new file's result is Claude Code's, but one that runs has no link all the same", async ($, on) => {
  wroteBeneath(on)
  let isRefused = false
  on('*', (_, e, next) => (isRefused && next.is('settings.read', e) ? ({ deny: 'refused by the test' } as never) : next(e as never)))
  engine(on)
  await start($)
  await laidOut($, 1)
  isRefused = true
  expect((await wrote($, WROTE('C:/dev/a.md', TWO))).beneath[0]).toBe('Claude Code wrote C:/dev/a.md')
  expect((await wrote($, WROTE('C:/dev/a.bat', TWO))).beneath[0]).toBe('Claude Code wrote _.bat')
})

for (const [why, env, columns] of [
  ['under NO_COLOR', { NO_COLOR: '1' }, 1],
  ['where the terminal shows no links', {}, 44],
] as const) {
  test(`the result of a Write of a file that runs is Claude Code's ${why}`, async ($, on) => {
    wroteBeneath(on)
    engine(on, { env })
    await start($)
    await laidOut($, columns)
    const { rows, beneath } = await wrote($, WROTE('C:/dev/a.bat', TWO))
    expect([rows, beneath[0]]).toEqual([[], 'Claude Code wrote C:/dev/a.bat'])
  })
}

test("a script's heading links it, as any other file's, once Windows says that an editor opens it", async ($, on) => {
  wroteBeneath(on)
  const time = engine(on, { associations: () => ANSWER })
  await start($)
  await laidOut($, 1)
  const ui = await $.ui.mount(WROTE('C:/dev/a.ps1', TWO))
  expect(await ui.find({ type: 'Link' })).toBeUndefined()
  await time.advance(1)
  const links = await ui.findAll({ type: 'Link' })
  expect(links.map(({ text, props }) => [text, props.href])).toEqual([[FILE('C:/dev/a.ps1'), 'file:///C:/dev/a.ps1']])
  await ui.unmount()
})

/** A path as the heading shows it on Windows: from the project's folder with its slashes, else as given. */
const pathOf = (path: string) => (path.startsWith(`${CWD}/`) ? path.slice(CWD.length + 1).replaceAll('/', '\\') : path)

/** Every link of the result as drawn, row by row: its text and its address. */
const linksIn = async ($: Raise, target: ReturnType<typeof WROTE>) => {
  const ui = await $.ui.mount(target)
  const links = (await ui.findAll({ type: 'Link' })).map(({ text, props }) => ({ text, href: props.href }))
  await ui.unmount()
  return links
}

for (const [name, env, look] of [
  ['dark', { TERMINAL_BACKGROUND: '#0c0c0c' }, ['#6cb8d8', '#092936', true]],
  ['light', { TERMINAL_BACKGROUND: '#fafafa' }, ['#2e5ec7', '#dbe5fb', true]],
] as const) {
  test(`the heading of any other new file links it with the look of a tool row's link, over its preview, on ${name}`, async ($, on) => {
    wroteBeneath(on)
    engine(on, { env })
    await start($)
    await laidOut($, 1)

    // In the project's folder and outside it, there or not when it is drawn again, and with marks an address may not hold.
    for (const [path, shown, href, beneath] of [
      [`${CWD}/todo.txt`, 'todo.txt', 'file:///C:/dev/claude-setup/todo.txt', 'todo.txt'],
      ['D:/other/my notes (1).md', 'D:/other/my notes (1).md', 'file:///D:/other/my%20notes%20%281%29.md', 'my_notes_(1).md'],
    ] as const) {
      const target = WROTE(path, TWO)
      expect(await wrote($, target)).toEqual({
        rows: across(130, [`  ⎿  Wrote 2 lines to ${FILE(shown)}`]),
        beneath: [`Claude Code wrote ${beneath}`, `preview: ${TWO}`],
        pulled: -1,
        href,
      })
      const ui = await $.ui.mount(target)
      expect(await lookOf(ui, FILE(shown))).toEqual(look)
      await ui.unmount()
      // One link alone, Claude Code's own heading having none.
      expect(await linksIn($, target)).toEqual([{ text: FILE(shown), href }])
    }
  })
}

test("Claude Code's own heading beneath a link has the file's whole name, as it colours a preview by some names, not by their ending", async ($, on) => {
  wroteBeneath(on)
  engine(on)
  await start($)
  await laidOut($, 1)

  // Which names its highlighter knows was not seen: the globs in the 2.1.358 binary, `CMakeLists.txt` at 71338993 and
  // `*Dockerfile*` at 71340529, stand among a file search's.
  for (const [path, name] of [['C:/dev/x/CMakeLists.txt', 'CMakeLists.txt'], ['C:/dev/Dockerfile.dev', 'Dockerfile.dev'], ['C:/dev/Makefile', 'Makefile'], ['C:/dev/a b.md', 'a_b.md']] as const) {
    expect((await wrote($, WROTE(path, TWO))).beneath[0]).toBe(`Claude Code wrote ${name}`)
  }
})

for (const [path, runs, oneRow] of [
  [`${CWD}/a.txt`, `${CWD}/a.bat`, 33],
  [`${CWD}/my notes/setup file.txt`, `${CWD}/my notes/setup file.bat`, 51],
  [LONG_PATH.replace('.bat', '.txt'), LONG_PATH, 1000],
  ['C:/dev/文档 資料/很长的文件夹名字 很长的文件夹名字/安装.txt', 'C:/dev/文档 資料/很长的文件夹名字 很长的文件夹名字/安装.bat', 87],
] as const) {
  test(`as a window widens the linked heading of ${path.slice(-30)} breaks where a running file's does, each row's part of the name a link to the whole file, blank at the name's two ends alone`, LONG, async ($, on) => {
    wroteBeneath(on)
    engine(on, { env: { BETTER_TUI_NERD_FONT: '0' }, platform: () => 'linux' })
    await start($)
    await laidOut($, 1)

    for (const columns of widthsTo(oneRow)) {
      const ui = await $.ui.mount(WROTE(path, FORTY, columns))
      const { rows, pulled } = await wroteIn(ui)
      const links = (await ui.findAll({ type: 'Link' })).map(({ text, props }) => ({ text, href: props.href }))
      await ui.unmount()
      const other = await wrote($, WROTE(runs, FORTY, columns))
      // Less the icon and the blanks, and with the letters of the two endings, which a row may part, as one.
      const bare = (lines: string[]) => lines.map(line => line.replace('▤  ', '').replace(/\s+/g, ' ').trim().replace(/[abtx]/g, '-'))
      const label = links.map(({ text }) => text).join('')
      expect([
        columns,
        rows.length === 1,
        rows.filter(row => cellsOf(row) !== columns),
        rows.length + (pulled as number) >= 0,
        new Set(links.map(({ href }) => href)).size,
        links.some(({ text }) => text === ''),
      ]).toEqual([columns, columns >= oneRow, [], true, 1, false])
      expect([columns, bare(rows)]).toEqual([columns, bare(other.rows)])
      expect([columns, label.startsWith(' ▤  '), label.endsWith('.txt '), label.slice(4, -1).replaceAll(' ', '')]).toEqual([columns, true, true, pathOf(path).replaceAll(' ', '')])
    }
  })
}

test("where the session's folder cannot be read the result is Claude Code's", async ($, on) => {
  wroteBeneath(on)
  let isRefused = false
  on('*', (_, e, next) => (isRefused && next.is('session.root', e) ? ({ deny: 'refused by the test' } as never) : next(e as never)))
  engine(on)
  await start($)
  await laidOut($, 1)
  isRefused = true
  const { rows, beneath } = await wrote($, WROTE('C:/dev/a.bat', TWO))
  expect([rows, beneath[0]]).toEqual([[], 'Claude Code wrote C:/dev/a.bat'])
})

test('on Linux the heading shows a path from the project or the home folder with its own slashes', async ($, on) => {
  wroteBeneath(on)
  on('*', (_, e, next) => (next.is('session.root', e) ? ({ value: '/home/u/p' } as never) : next(e as never)))
  engine(on, { platform: () => 'linux', env: { USERPROFILE: '', HOME: '/home/u' }, vcs: () => null })
  await start($)
  await laidOut($, 1)

  for (const [path, shown] of [['/home/u/p/bin/x.sh', 'bin/x.sh'], ['/home/u/x.sh', '~/x.sh'], ['/opt/x.sh', '/opt/x.sh']] as const) {
    expect((await wrote($, WROTE(path, TWO))).rows.map(row => row.trimEnd())).toEqual([`  ⎿  Wrote 2 lines to \u{F15C} ${shown}`])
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
