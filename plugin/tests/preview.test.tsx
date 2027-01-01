import type { RenderElement, RenderNode } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { codeInk, nameInk, palette } from '../hooks/register'
import { CWD, childrenOf, engine, HOME, laidOut, LONG, nodesOf, type On, propsOf, type Raise, start, textOf } from './engine'

/**
 * The preview of a new file in the plugin's colours on a light background (Doofess/better-tui#120): a Write's result in,
 * its rows out. Where the rows break is held against Claude Code's own cells outside it, by the repository's
 * tests/preview.test.mjs; the heading's own words, rows and links are links.test.tsx's.
 */

const LIGHT = '#FAFAFA'
const DARK = '#0C0C0C'

/**
 * The result of a `Write` that made `filePath`, in the shape a probe logged it on 2.1.358 (agent-wiki shared/notes/
 * claude-code/2026-12-30-wrote-row-without-its-link-probes-2.1.358.md; d.ts 2.1.358 Write output at 32517).
 */
const WROTE = (filePath: string, content: string, { columns = 130, isExpanded = false, isFullscreen = true } = {}) =>
  ({
    plugin: 'better-tui',
    surface: 'terminal',
    component: 'ToolResult',
    requestId: 'w1',
    props: {
      tool_use_id: 'w1',
      tool: 'Write',
      output: { type: 'create', filePath, content, structuredPatch: [], originalFile: null, userModified: false },
      isErrored: false,
      isExpanded,
    },
    viewport: { columns, rows: 30, isFullscreen },
  }) as const

/** What the `ui.render` chain answers for it. */
async function drawn($: Raise, target: ReturnType<typeof WROTE>): Promise<RenderElement> {
  const ui = await $.ui.mount(target)
  const tree = await ui.drawn()
  await ui.unmount()

  return tree
}

/** Claude Code's own result beneath the plugin, which the fixture's engine draws as `engine`. */
const begin = async ($: Raise, on: On, background = LIGHT, env: Record<string, string> = {}, links = true) => {
  engine(on, { env: { TERMINAL_BACKGROUND: background, ...env } })
  await start($)
  await laidOut($, links ? 1 : 44)
}

/**
 * The result's heading row by row, and its preview's numbers beside its code and what stands under them, where both are the
 * plugin's; undefined where Claude Code draws the preview.
 */
function partsOf(tree: RenderElement) {
  const [heading, preview] = childrenOf(tree)
  const [shown, more] = childrenOf(preview)
  const [numbers, code] = childrenOf(shown)

  return textOf(tree).includes('engine') ? undefined : { heading: childrenOf(heading), numbers: childrenOf(numbers)[0], code: childrenOf(code), more }
}

/** The preview as the rows of cells it takes. */
function rowsOf(tree: RenderElement) {
  const parts = partsOf(tree)
  const numbers = textOf(parts?.numbers).split('\n')

  // A row of the code beside each number, or the two would not stand together.
  return parts && numbers.length === parts.code.length ? [...parts.code.map((row, i) => `${numbers[i]}${textOf(row)}`.trimEnd()), ...(parts.more === undefined ? [] : [textOf(parts.more)])] : undefined
}
const headingOf = (tree: RenderElement) => partsOf(tree)?.heading.map(row => textOf(row).trimEnd())

/** The first link in a tree. */
const linkOf = (node: RenderNode | undefined): RenderNode | undefined =>
  typeof node === 'object' && 'type' in node && node.type === 'Link' ? node : childrenOf(node).map(linkOf).find(link => link !== undefined)

const CODE = "// Say it\nexport const total = 12\n\n\treturn f(a, 'one')\n"
const PATH = `${CWD}/src/a.ts`
const FILE_ICON = '\u{F15C}'

for (const background of [LIGHT, '#F6F5F3']) {
  test(`on ${background} a new file's code has the colours of its kinds, and all else of its preview is as Claude Code has it`, async ($, on) => {
    await begin($, on, background)
    const tree = await drawn($, WROTE(PATH, `${CODE}function g(b) {}\n`))
    const parts = partsOf(tree)
    const ink = codeInk(background).background

    expect(rowsOf(tree)).toEqual(['      1 // Say it', '      2 export const total = 12', '      3', "      4   return f(a, 'one')", '      5 function g(b) {}'])
    expect(propsOf(parts?.numbers).color).toBe(palette(background).dim)
    // A row is one row of the screen, whatever Claude Code counts in it.
    expect(parts?.code.every(row => propsOf(row).wrap === 'truncate-end' && propsOf(row).color === undefined)).toBe(true)
    expect(parts?.code.map(row => childrenOf(row).map(run => (typeof run === 'string' ? run : [textOf(run), propsOf(run).color])))).toEqual([
      [['// Say it', ink.comment]],
      [['export', ink.keyword], ' ', ['const', ink.declaration], ' total = ', ['12', ink.number]],
      [' '],
      ['  ', ['return', ink.keyword], ' ', ['f', ink.builtin], '(a, ', ["'one'", ink.string], ')'],
      // A parameter is plain text, which Claude Code draws in no colour: the terminal's own.
      [['function', ink.declaration], ' ', ['g', ink.builtin], '(b) {}'],
    ])
  })
}

test('a fold shows ten rows and says in the dim grey how many lines it leaves out; unfolded, every line stands there', async ($, on) => {
  await begin($, on)
  const content = 'let a = 1\n'.repeat(25)
  const folded = await drawn($, WROTE(PATH, content))

  expect(rowsOf(folded)).toEqual([...Array.from({ length: 10 }, (_, i) => `      ${String(i + 1).padStart(2)} let a = 1`), '     … +15 lines'])
  expect(propsOf(partsOf(folded)?.more).color).toBe(palette(LIGHT).dim)
  expect(rowsOf(await drawn($, WROTE(PATH, content, { isExpanded: true })))).toEqual(Array.from({ length: 25 }, (_, i) => `      ${String(i + 1).padStart(2)} let a = 1`))
  expect(rowsOf(await drawn($, WROTE(PATH, `let a = "${'b'.repeat(30)}"\n`, { columns: 30 })))).toEqual(['      1 let a = "bbbbbb', '        bbbbbbbbbbbbbbb', '        bbbbbbbbb"'])
})

// The rows Claude Code drew under such files (2.1.358, observed: agent-wiki, the note tests/preview-cells.mjs is from), the
// characters of a line, the lines, and the columns.
for (const [length, lines, columns, more] of [
  [231, 200, 130, ['     … +197 lines (~46 KB)']],
  [51, 200, 30, ['     … +198 lines (~10', '     KB)']],
  [1000, 11, 30, ['     … +11 lines (~11 KB)']],
] as const) {
  test(`under a fold of ${lines} lines of ${length} at ${columns} columns stands the size of what it hides, broken where Claude Code breaks it`, async ($, on) => {
    await begin($, on)
    const parts = partsOf(await drawn($, WROTE(PATH, `// ${'y'.repeat(length - 3)}\n`.repeat(lines), { columns })))

    expect(textOf(parts?.more).split('\n')).toEqual([...more])
    expect(propsOf(parts?.more).color).toBe(palette(LIGHT).dim)
  })
}

test('on the main screen it is the same, and a fold says how to see the rest, as Claude Code does there', async ($, on) => {
  await begin($, on)
  const at = async (isFullscreen: boolean, isExpanded = false, columns = 90) => rowsOf(await drawn($, WROTE(PATH, 'let a = 1\n'.repeat(25), { isFullscreen, isExpanded, columns })))
  const fold = (await at(true)) ?? []

  expect(fold.length).toBe(11)
  expect(await at(false)).toEqual([...fold.slice(0, 10), '     … +15 lines (ctrl+o to expand)'])
  expect(await at(false, true)).toEqual(await at(true, true))
  // No word of it is cut at the window's edge.
  expect(((await at(false, false, 30)) ?? []).slice(10).join('\n')).toBe('     … +15 lines (ctrl+o\n     to expand)')
})

test('the heading over it is the one over a preview of Claude Code, its link too, and a file that runs has none', async ($, on) => {
  await begin($, on)

  for (const [path, isLink] of [
    [PATH, true],
    [`${CWD}/tools/a rather long folder name to break in/a rather long name for a script.ts`, true],
    [`${CWD}/tools/setup.ps1`, false],
    ['C:/dev/setup.bat', false],
  ] as const) {
    const code = path.endsWith('.bat') ? 'echo hi\n' : 'return "one"\n'

    for (const columns of [130, 60, 30]) {
      for (const isExpanded of [false, true]) {
        const ours = await drawn($, WROTE(path, code, { columns, isExpanded }))
        const theirs = await drawn($, WROTE(path, 'zz\n', { columns, isExpanded }))
        // `wroteTree` lays the heading over Claude Code's result, so it stands after it.
        const [, heading] = childrenOf(theirs)

        expect(textOf(theirs)).toContain('engine')
        expect(partsOf(ours)?.heading).toEqual(childrenOf(heading))
        expect([path, columns, isExpanded, linkOf(ours) !== undefined, linkOf(theirs) !== undefined]).toEqual([path, columns, isExpanded, isLink, isLink])
      }
    }
  }
})

test("under a row that names the file the heading is how many lines it has, and the preview is the same, the plugin's and Claude Code's", async ($, on) => {
  const time = engine(on, { files: { [PATH]: 'x', [`${CWD}/src/b.ts`]: 'x' }, env: { TERMINAL_BACKGROUND: LIGHT } })
  await start($)
  await laidOut($, 1)
  const named: RenderElement[][] = []
  const bare: RenderElement[][] = []
  const views = [60, 130, 26].flatMap(columns => [{ columns, isExpanded: false }, { columns, isExpanded: true }])
  const both = async (view: { columns: number; isExpanded: boolean }) => [await drawn($, WROTE(PATH, CODE.repeat(5), view)), await drawn($, WROTE(PATH, 'zz\n', view))]

  for (const view of views) {
    named.push(await both(view))
  }

  // The row above it, in the shape of d.ts 2.1.358 ToolUse at 15400, and its file looked up once it is drawn.
  const row = await $.ui.mount({
    plugin: 'better-tui',
    surface: 'terminal',
    component: 'ToolUse',
    requestId: 'w0',
    props: { tool_use_id: 'w1', tool: 'Write', input: { file_path: PATH, content: CODE }, isRunning: false, isErrored: false, isInterrupted: false },
    viewport: { columns: 130, rows: 30 },
  } as never)
  await time.advance(1)
  await row.unmount()

  for (const view of views) {
    bare.push(await both(view))
  }

  for (const [i, { columns, isExpanded }] of views.entries()) {
    const [ours, theirs] = bare[i] as [RenderElement, RenderElement]
    const [before] = named[i] as [RenderElement, RenderElement]
    // The full view names the file, and so does a window too narrow for Claude Code's own heading under the words alone.
    expect([columns, headingOf(ours)]).toEqual([columns, isExpanded ? headingOf(before) : ['  ⎿  Wrote 20 lines']])
    expect([columns, textOf(theirs).includes(' to')]).toEqual([columns, isExpanded || columns === 26])
    expect(childrenOf(ours)[1]).toEqual(childrenOf(before)[1])
    expect(textOf(theirs)).toContain('engine')
  }
})

// Claude Code refuses a whole tree for one of these characters (tests/patch.test.mjs, `REFUSED`). Two reach the heading over
// Claude Code's own preview too: a program's folder is looked at before a name's characters are, and U+10EEEE has a link.
for (const [path, said, before] of [
  [`${CWD}/x\u001b.app/`, 'x␛.app\\', `to ${FILE_ICON} `],
  [`${CWD}/a\u{10EEEE}.ts`, 'a<U+10EEEE>.ts', `to  ${FILE_ICON} `],
  [`${CWD}/a\u001b.ts`, 'a␛.ts', 'to '],
  [`${CWD}/a\nb.ts`, 'a␊b.ts', 'to '],
  ['//srv/share/a\u009b.ts', '//srv/share/a<U+009B>.ts', 'to '],
] as const) {
  test(`a new file named ${JSON.stringify(said)} has each character of its name in the heading as it can be drawn`, async ($, on) => {
    await begin($, on)

    for (const content of before === 'to ' ? [CODE] : [CODE, 'zz\n']) {
      const tree = await drawn($, WROTE(path, content))
      const whole = textOf(await drawn($, WROTE(path, content, { columns: 40, isExpanded: true })))

      expect(textOf(tree)).toContain(`${before}${said}`)
      expect(whole.replace(/\s+/g, '')).toContain(said.replace(/^.*[\\/](?=.)/, '').replace('\\', '/'))
      expect(/[^\P{Cc}\n]|\u{10EEEE}/u.test(textOf(tree) + whole)).toBe(false)
    }
  })
}

test('a new file with no address for a link has the heading in the words of Claude Code over its preview, the path bold', async ($, on) => {
  await begin($, on)

  // One on another PC has no link in Claude Code's either (2.1.358, observed: links.test.tsx).
  for (const path of ['//srv/share/a.ts', `${CWD}/${'a/'.repeat(1100)}b.ts`]) {
    const [heading] = partsOf(await drawn($, WROTE(path, CODE)))?.heading ?? []

    expect(textOf(heading)).toContain('  ⎿  Wrote 4 lines to ')
    expect(linkOf(heading)).toBeUndefined()
    expect(childrenOf(heading).filter(node => propsOf(node).bold === true).length).toBeGreaterThan(0)
    expect(textOf(heading)).not.toContain(FILE_ICON)
    // With no preview of the plugin's all is Claude Code's.
    expect(textOf(await drawn($, WROTE(path, 'zz\n')))).toBe('engine')
  }
})

test("where the terminal shows no links the heading is Claude Code's words, the path bold and no link", async ($, on) => {
  await begin($, on, LIGHT, {}, false)
  const tree = await drawn($, WROTE(PATH, CODE))
  const [heading] = partsOf(tree)?.heading ?? []

  expect(headingOf(tree)).toEqual(['  ⎿  Wrote 4 lines to src\\a.ts'])
  expect(
    childrenOf(heading)
      .filter(node => propsOf(node).bold === true)
      .map(node => [textOf(node), propsOf(node).color]),
  ).toEqual([
    ['4 ', undefined],
    ['src\\a.ts', undefined],
  ])
  expect(linkOf(tree)).toBeUndefined()
  expect(headingOf(await drawn($, WROTE(PATH, CODE, { isExpanded: true })))).toEqual([`  ⎿  Wrote 4 lines to ${PATH}`])
  expect(headingOf(await drawn($, WROTE(`${CWD}/a\u001b.ts`, CODE)))).toEqual(['  ⎿  Wrote 4 lines to a␛.ts'])
  // With no preview of the plugin's it is all Claude Code's.
  expect(textOf(await drawn($, WROTE(PATH, 'zz\n')))).toBe('engine')
})

for (const [why, path, content, background, env, view] of [
  ['on a dark background', PATH, CODE, DARK, {}, {}],
  ['under NO_COLOR', PATH, CODE, LIGHT, { NO_COLOR: '1' }, {}],
  ['for a file of no language the reader knows', `${CWD}/a.txt`, CODE, LIGHT, {}, {}],
  ['for a file with nothing to colour in its first rows', PATH, `${'a\n'.repeat(10)}let a = 1\n`, LIGHT, {}, {}],
  ['for an empty file', PATH, '', LIGHT, {}, {}],
  ['for a plan', `${HOME.replaceAll('/', '\\')}\\.claude\\plans\\a.md`, '`one`\n<!-- two -->\n', LIGHT, {}, {}],
  ['in a window too narrow, where it breaks its rows elsewhere', PATH, CODE, LIGHT, {}, { columns: 23 }],
] as const) {
  test(`Claude Code's own preview stays ${why}`, async ($, on) => {
    await begin($, on, background, env)

    expect(textOf(await drawn($, WROTE(path, content, view)))).toContain('engine')
  })
}

test("the file's name in the heading keeps the colours of a tool row's on light", async ($, on) => {
  await begin($, on)
  const { link, fill, runs } = nameInk(LIGHT)
  const inks = (node: RenderNode | undefined): unknown[] => [propsOf(node).color, propsOf(node).backgroundColor, ...childrenOf(node).flatMap(inks)]

  expect(inks(partsOf(await drawn($, WROTE(PATH, CODE)))?.heading[0])).toEqual(expect.arrayContaining([link, fill]))
  const script = partsOf(await drawn($, WROTE(`${CWD}/a.ps1`, 'return "one"\n')))?.heading[0]
  expect(textOf(script)).toContain(`${FILE_ICON} a.ps1`)
  expect(inks(script)).toContain(runs)
})

// `let a = 1` takes 6 nodes, its row and its two colours and what stands between them, so it comes to the most a tree may
// hold; the other comes first to the most that is read in colour.
for (const [content, lines] of [
  ['let a = 1\n', 3260],
  ['{\n\tlet a = 1 // one\n}\n', 1200],
] as const) {
  test(`a file of ${lines} times ${JSON.stringify(content)} is drawn whole, and one too long is left to Claude Code, which is handed no tree it refuses`, LONG, async ($, on) => {
    await begin($, on)
    const count = content.split('\n').length - 1
    const tree = await drawn($, WROTE(PATH, content.repeat(lines), { isExpanded: true }))

    expect(rowsOf(tree)?.length).toBe(lines * count)
    expect(nodesOf(tree)).toBeLessThanOrEqual(19_900)
    expect(textOf(tree).length).toBeLessThanOrEqual(100_000)
    expect(textOf(await drawn($, WROTE(PATH, content.repeat(5000), { isExpanded: true })))).toContain('engine')
    expect(rowsOf(await drawn($, WROTE(PATH, content.repeat(5000))))?.length).toBe(11)
  })
}

// At 24 columns a row holds 6 characters of the code, beside a number that takes 12 with the blanks and the line's end: so
// 3,498 blank rows of 13, 28 lines of 100 rows, each written in 82 characters and drawn in 600, and a line of 57 rows. With
// the 3,000 kept for the heading that is 99,900 of the 100,000 characters Claude Code draws of a tree, all but the last end.
test('a file with as many characters as Claude Code draws is drawn to its end, and with one more is left to it', LONG, async ($, on) => {
  await begin($, on)
  const last = `// ${'x'.repeat(336)}end`
  const at = (end: string) => drawn($, WROTE(PATH, `${'\n'.repeat(3498)}${`// ${'\u009b'.repeat(74)}xxxxx\n`.repeat(28)}${end}\n`, { columns: 24, isExpanded: true }))
  const tree = await at(last)

  expect(textOf(childrenOf(tree)[1]).length).toBe(96_899)
  expect(textOf(tree).length).toBeLessThanOrEqual(99_900)
  expect(rowsOf(tree)?.slice(-57).map(row => row.slice(11)).join('')).toBe(last)
  expect(textOf(await at(`${last}.`))).toContain('engine')
})

const LINE = (i: number) => `  const value${i} = call(first, "text ${i}", ${i})${i % 3 === 0 ? ` // note ${i}` : ''}\n`

// Beside each bound, what the owner's PC takes, the test's own drawing in it (2.1.358); GitHub's Windows runner takes up
// to three times as long.
for (const [what, isExpanded, most] of [
  ['folded', false, 1000], // 25 ms, then 5
  ['of 1,200 lines unfolded', true, 3000], // 335 ms, then 87
] as const) {
  test(`a preview ${what} is drawn in bounded time, and so it is again`, LONG, async ($, on) => {
    await begin($, on)
    const target = WROTE(PATH, Array.from({ length: 1200 }, (_, i) => LINE(i)).join(''), { isExpanded })
    const timed = async () => {
      const at = performance.now()
      const tree = await drawn($, target)

      return { tree, took: performance.now() - at }
    }
    const first = await timed()
    const second = await timed()

    expect(rowsOf(first.tree)?.length).toBe(isExpanded ? 1200 : 11)
    expect(second.tree).toEqual(first.tree)
    expect(first.took).toBeLessThan(most)
    expect(second.took).toBeLessThan(1000)
  })
}
