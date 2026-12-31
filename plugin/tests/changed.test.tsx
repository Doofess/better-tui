import type { RenderElement } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { codeInk, diffInk, nameInk, palette } from '../hooks/register'
import { childrenOf, CWD, engine, laidOut, LONG, nodesOf, propsOf, start, textOf, type On, type Raise } from './engine'

/**
 * The files a shell command changed, under its output (Doofess/better-tui#127): a Bash result in, its rows out. Claude
 * Code's own rows were read cell by cell on 2.1.358, at 130 columns, on the main screen and in fullscreen (agent-wiki
 * shared/notes/claude-code/2026-12-31-every-place-a-file-name-shows-2.1.358.md, folded view row 2):
 *
 *     ⎿  done
 *     ⎿  Updated new-probe.md +1
 *         1 +a
 *     ⎿  Updated GLOSSARY.md +1 -1
 *         1 -a
 *         1 +b
 *     ⎿  (files that changed while this command ran, by the command or by another process; a convenience view, not a review or
 *        audit of the command)
 */

type Hunk = { oldStart: number; oldLines: number; newStart: number; newLines: number; lines: string[] }
type Changed = { filePath: string; hunks: Hunk[]; created?: true; deleted?: true }

/** A hunk of `lines`, each with its mark, from line `at` of both files. */
const hunkOf = (lines: string[], at = 1): Hunk => ({
  oldStart: at,
  oldLines: lines.filter(line => /^[ -]/.test(line)).length,
  newStart: at,
  newLines: lines.filter(line => /^[ +]/.test(line)).length,
  lines,
})

/** A file of the project's folder as Windows writes its path, and what a command changed in it: by default one line, for another. */
const changed = (name: string, lines: string[] = ['-a', '+b']): Changed => ({ filePath: `${CWD}/${name}`.replace(/\//g, '\\'), hunks: [hunkOf(lines)] })

/**
 * The ToolResult render of a finished Bash call that changed `files`, in the shape of a stored result (d.ts 2.1.358
 * ToolResult; BuiltinToolResults.Bash, `bashEditDiff` at 31061). `screened` is not in that type, whose comment names it:
 * each of the 100 such results that 2.1.358 stored in the owner's own sessions holds it, true.
 */
const RAN = (files: Changed[], { diff = {}, output = {}, props = {}, columns = 130 }: { diff?: object; output?: object; props?: object; columns?: number } = {}) =>
  ({
    plugin: 'better-tui',
    surface: 'terminal',
    component: 'ToolResult',
    requestId: 'b1',
    props: {
      tool_use_id: 'b1',
      tool: 'Bash',
      output: {
        stdout: 'done',
        stderr: '',
        interrupted: false,
        isImage: false,
        noOutputExpected: false,
        bashEditDiff: { files, moreFiles: 0, changedFiles: files.map(({ filePath }) => filePath), screened: true, ...diff },
        ...output,
      },
      isErrored: false,
      isExpanded: false,
      ...props,
    },
    viewport: { columns, rows: 40 },
  }) as const

/** Claude Code's own drawing of a shell's result, beneath the plugin: it says what output it was handed, kept in `handed`. */
const beneath = (on: On) => {
  const handed: unknown[] = []

  on('ui.render', { component: 'ToolResult' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    handed.push(e.props.output)

    return <Text>{'bashEditDiff' in (e.props.output as object) ? 'Claude Code: the output and the files' : 'Claude Code: the output'}</Text>
  })

  return handed
}

/** The rows drawn for a result, as they are once the files it names have been looked up. */
async function drawn($: Raise, time: ReturnType<typeof engine>, target: ReturnType<typeof RAN>): Promise<RenderElement> {
  const ui = await $.ui.mount(target)
  await time.advance(1)
  const tree = await ui.drawn()
  await ui.unmount()

  return tree
}

const rowsOf = (tree: RenderElement) => childrenOf(tree).map(textOf)
const NOTE = '(files that changed while this command ran, by the command or by another process; a convenience view, not a review or audit of the command)'
/** A name with its icon as a link holds it, a blank at each end of its fill. */
const LINKED = (name: string) => ` \u{F15C} ${name} `
const FILES = (...names: string[]) => Object.fromEntries(names.map(name => [`${CWD}/${name}`, 'x']))

test('the files a command changed stand under its output, each with its name as a tool row has it over its diff, then the note', async ($, on) => {
  const handed = beneath(on)
  const time = engine(on, { files: FILES('new-probe.md', 'docs/GLOSSARY.md') })
  await start($)
  await laidOut($, 1)
  const target = RAN([changed('new-probe.md', ['+a']), changed('docs/GLOSSARY.md')])
  const tree = await drawn($, time, target)

  expect(rowsOf(tree)).toEqual([
    'Claude Code: the output',
    `  ⎿  Updated ${LINKED('new-probe.md')} +1`,
    '1 +a',
    `  ⎿  Updated ${LINKED('docs/GLOSSARY.md')} +1 -1`,
    '1 -a',
    '1 +b',
    `  ⎿  ${NOTE}`,
  ])
  // All of the result but the files, so that whatever else Claude Code draws of it, it draws.
  const { bashEditDiff, ...rest } = target.props.output
  expect(handed.at(-1)).toEqual(rest)
})

/** The pieces of a file's row, each with what it is drawn in: `1` a link's address, `2` its colour, `3` its fill. */
const piecesOf = (row: RenderElement | undefined) =>
  childrenOf(row).map(piece => {
    const [link] = childrenOf(piece).filter(child => propsOf(child).href !== undefined)
    return typeof piece === 'string' ? [piece] : [textOf(piece), propsOf(link).href, propsOf(piece).color, propsOf(piece).backgroundColor]
  })
const headsOf = (tree: RenderElement) => (childrenOf(tree) as RenderElement[]).filter(row => textOf(row).startsWith('  ⎿  Updated ')).map(piecesOf)

for (const background of ['#0C0C0C', '#FAFAFA']) {
  test(`on ${background} a changed file's name links it on the soft fill, one that runs has its colour alone, and one that is gone is plain`, async ($, on) => {
    beneath(on)
    const time = engine(on, { files: FILES('a.md', 'run.bat'), env: { TERMINAL_BACKGROUND: background } })
    await start($)
    await laidOut($, 1)
    const [names, ink] = [nameInk(background), palette(background)]
    const tree = await drawn($, time, RAN([changed('a.md'), changed('run.bat'), changed('gone.md')]))

    const around = (name: unknown[]) => [
      ['  ⎿  ', undefined, ink.dim, undefined],
      ['Updated '],
      name,
      [' '],
      ['+1', undefined, ink.success, undefined],
      [' '],
      ['-1', undefined, ink.error, undefined],
    ]
    expect(headsOf(tree)).toEqual([
      around([LINKED('a.md'), 'file:///C:/dev/claude-setup/a.md', names.link, names.fill]),
      around(['\u{F15C} run.bat', undefined, names.runs, undefined]),
      around(['\u{F15C} gone.md', undefined, undefined, undefined]),
    ])
    expect(childrenOf(childrenOf(tree).at(-1)).flatMap(piece => [piece, ...childrenOf(piece)]).map(piece => propsOf(piece).color)).toEqual([ink.dim, undefined, undefined, ink.dim])
  })
}

test("the diff under a changed file is the plugin's own, as under an Edit of it", async ($, on) => {
  beneath(on)
  const time = engine(on)
  await start($)
  const file = { ...changed('a.ts'), hunks: [hunkOf([' let a = "x"', '-let b = 1', '+let b = 2', '\\ No newline at end of file']), hunkOf(['+\treturn'], 90)] }
  const { props, ...target } = RAN([])
  const edit = { filePath: file.filePath, oldString: 'a', newString: 'b', originalFile: null, structuredPatch: file.hunks, userModified: false, replaceAll: false }

  const [, , ...rows] = childrenOf(await drawn($, time, RAN([file])))
  const [, ...edited] = childrenOf(await drawn($, time, { ...target, props: { ...props, tool: 'Edit', output: edit } } as never))
  expect(edited.length).toBe(6)
  expect(rows.slice(0, -1)).toEqual(edited)
})

test('a file that is made or removed after its row was drawn has the row drawn again, with a link or without', async ($, on) => {
  beneath(on)
  const files: Record<string, string> = {}
  const time = engine(on, { files })
  on('tool.call', () => ({ result: { stdout: '', stderr: '', interrupted: false } }) as never)
  await start($)
  await laidOut($, 1)
  const ui = await $.ui.mount(RAN([changed('a.md')]))
  const links = async () => (await ui.findAll({ type: 'Link' })).map(({ props }) => props.href)
  await time.advance(1)
  expect(await links()).toEqual([])

  for (const [change, wanted] of [
    [() => Object.assign(files, FILES('a.md')), ['file:///C:/dev/claude-setup/a.md']],
    [() => delete files[`${CWD}/a.md`], []],
  ] as const) {
    change()
    await $.tool.call({ tool: 'Bash', tool_use_id: 'b2', command: 'x' } as never)
    await ui.redraw(RAN([changed('a.md')]).props)
    await time.advance(1)
    expect(await links()).toEqual([...wanted])
  }

  await ui.unmount()
})

test('where the terminal shows no links each name stands plain behind its icon, one that runs too', async ($, on) => {
  beneath(on)
  const time = engine(on, { files: FILES('a.md', 'run.bat') })
  await start($)
  await laidOut($, 44)
  const names = headsOf(await drawn($, time, RAN([changed('a.md'), changed('run.bat')]))).map(row => row[2])
  expect(names).toEqual([
    ['\u{F15C} a.md', undefined, undefined, undefined],
    ['\u{F15C} run.bat', undefined, undefined, undefined],
  ])
})

// `  ⎿  Updated ` takes 13 cells and ` +1 -1` 6; the name whole 18, 20 with its icon and 22 with the blanks of its fill.
for (const [columns, name, isLink] of [
  [41, ' \u{F15C} docs/a-long-nam.md ', true],
  [40, '\u{F15C} docs/a-long-nam.md', true],
  [39, '\u{F15C} docs/a-long-nam.md', true],
  [38, 'docs/a-long-nam.md', true],
  [37, 'docs/a-long-nam.md', true],
  [36, '\u{F15C} docs/a-long-na…', false],
] as const) {
  test(`in ${columns} columns a changed file's name is ${JSON.stringify(name)}, ${isLink ? 'a link' : 'cut, and no link'}`, async ($, on) => {
    beneath(on)
    const time = engine(on, { files: FILES('docs/a-long-nam.md') })
    await start($)
    await laidOut($, 1)
    const [row] = headsOf(await drawn($, time, RAN([changed('docs/a-long-nam.md')], { columns })))
    expect(row?.[2]?.slice(0, 2)).toEqual([name, isLink ? 'file:///C:/dev/claude-setup/docs/a-long-nam.md' : undefined])
    expect(row?.map(([text]) => text).slice(3).join('')).toBe(' +1 -1')
  })
}

test('a control character in a name is drawn as its picture, where Claude Code would refuse the whole drawing', async ($, on) => {
  beneath(on)
  const time = engine(on)
  await start($)
  expect(rowsOf(await drawn($, time, RAN([changed('a\u0007b.md')])))[1]).toBe('  ⎿  Updated \u{F15C} a␇b.md +1 -1')
})

const WHOLE = ['Claude Code: the output and the files']

// What the d.ts has beside the files (31061 to 31085), where it says nothing that the list does not.
for (const [what, diff] of [
  ['no word on whether its lines were screened', { screened: undefined }],
  ['empty lists of the files made and removed', { createdFiles: [], deletedFiles: [] }],
  ['the counts of the lines, as its patches have them or not counted', { changedLines: [{ added: 1, removed: 1 }, null] }],
] as const) {
  test(`a result with ${what} is drawn as any other`, async ($, on) => {
    beneath(on)
    const time = engine(on)
    await start($)
    const names = headsOf(await drawn($, time, RAN([changed('a.md'), changed('b.md')], { diff }))).map(row => row[2]?.[0])
    expect(names).toEqual(['\u{F15C} a.md', '\u{F15C} b.md'])
  })
}

// Each is left to Claude Code whole, as its cells for it are not known, or as the plugin does not draw the diff.
for (const [what, files, more] of [
  ['with a file the command made', [changed('a.md'), { ...changed('b.md', ['+b']), created: true }], {}],
  ['with a file it removed', [{ ...changed('a.md', ['-a']), deleted: true }], {}],
  ['with a file that only lost lines', [changed('a.md', [' a', '-b'])], {}],
  ['with more files than it lists', [changed('a.md')], { diff: { moreFiles: 2 } }],
  ['whose list says that a file was made', [changed('a.md')], { diff: { createdFiles: [changed('a.md').filePath] } }],
  ['whose counts are not those of its patches', [changed('a.md')], { diff: { changedLines: [{ added: 9, removed: 1 }] } }],
  ['shared with another command', [changed('a.md')], { diff: { shared: true } }],
  ['with a part of the diff not to be had', [changed('a.md')], { diff: { unavailable: true } }],
  ['with no file', [], { diff: { skipped: true } }],
  ['with a field the plugin does not know', [changed('a.md')], { diff: { renamedFiles: ['a.md'] } }],
  ['with a file that has no hunks', [changed('a.md'), { ...changed('b.md'), hunks: [] }], {}],
  ['with a hunk that is cut short', [{ ...changed('a.md'), hunks: [{ ...hunkOf(['-a', '+b']), newLines: 3 }] }], {}],
  ['with a hunk of another shape', [{ ...changed('a.md'), hunks: [{ lines: ['+a'] }] }], {}],
  ['with a file that has no path', [{ hunks: changed('a.md').hunks }], { diff: { changedFiles: [] } }],
  ['with no list of files', [], { diff: { files: 'a.md' } }],
  ['of a command that printed nothing', [changed('a.md')], { output: { stdout: '\n' } }],
  ['of one that printed an error', [changed('a.md')], { output: { stderr: 'warning' } }],
  ['of one whose exit code means something', [changed('a.md')], { output: { returnCodeInterpretation: 'Files differ' } }],
  ['in the full view', [changed('a.md')], { props: { isExpanded: true } }],
] as const) {
  test(`a result ${what} stays Claude Code's own, whole`, async ($, on) => {
    const handed = beneath(on)
    const time = engine(on, { files: FILES('a.md', 'b.md') })
    await start($)
    await laidOut($, 1)
    const target = RAN(files as unknown as Changed[], more)
    expect(textOf(await drawn($, time, target))).toEqual(WHOLE[0])
    expect(handed.at(-1)).toEqual(target.props.output)
  })
}

test("under NO_COLOR a result that changed files is Claude Code's, whole", async ($, on) => {
  beneath(on)
  const time = engine(on, { env: { NO_COLOR: '1' } })
  await start($)
  expect(textOf(await drawn($, time, RAN([changed('a.md')])))).toBe(WHOLE[0])
})

test("a result whose files cannot be looked into is Claude Code's, whole, and its files stay on the screen", async ($, on) => {
  beneath(on)
  let isRefused = false
  on('*', (_, e, next) => (isRefused && next.is('session.root', e) ? ({ deny: 'refused by the test' } as never) : next(e as never)))
  const time = engine(on)
  await start($)
  isRefused = true
  expect(textOf(await drawn($, time, RAN([changed('a.md')])))).toBe(WHOLE[0])
})

/** `count` rows, each of 13 nodes in its colours and of 9 in one, as diff.test.tsx counts them. */
const long = (name: string, count: number) => changed(name, [...Array(count - 1).fill(' let a = 1'), '+let a = 1'])

// Claude Code takes 20,000 nodes and 100,000 characters in one drawing (limits.ts), so the diffs are counted together.
for (const [what, files, printed, wanted] of [
  ['two diffs in their colours', [long('a.ts', 700), long('b.ts', 700)], 'done', 'colours'],
  ['two that are too long together in colours', [long('a.ts', 800), long('b.ts', 800)], 'done', 'one colour'],
  // 2 x 12 nodes for the files' rows, 8 around and 2,207 x 9: 19,895 of the 19,900 the plugin draws at most.
  ['two that just fit in one colour', [long('a.ts', 1104), long('b.ts', 1103)], 'done', 'one colour'],
  ['two that are a row too long together', [long('a.ts', 1104), long('b.ts', 1104)], 'done', 'none'],
  ['one that is too long with what the command printed', [long('a.ts', 1200)], 'x'.repeat(90_000), 'none'],
] as const) {
  test(`${what}: ${wanted === 'none' ? "Claude Code's own drawing" : `drawn in ${wanted}`}`, LONG, async ($, on) => {
    beneath(on)
    const time = engine(on)
    await start($)
    const tree = await drawn($, time, RAN([...files], { output: { stdout: printed } }))

    if (wanted === 'none') {
      expect(textOf(tree)).toBe(WHOLE[0])
      return
    }

    const [line] = childrenOf(tree).slice(2)
    const colours = childrenOf(childrenOf(childrenOf(line)[1])[0]).map(piece => propsOf(piece).color)
    const [ink, code] = [diffInk('#0C0C0C'), codeInk('#0C0C0C')]
    expect(colours).toEqual(wanted === 'colours' ? [ink.text, code.background.declaration, ink.text, code.background.number] : [ink.text, ink.text])
    expect(nodesOf(tree)).toBeLessThanOrEqual(19_900)
  })
}
