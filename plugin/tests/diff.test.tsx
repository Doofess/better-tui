import type { RenderElement, RenderNode } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { codeInk, diffInk } from '../hooks/register'
import { childrenOf, engine, LONG, nodesOf, propsOf, start, textOf, type On, type Raise } from './engine'

/**
 * The code in the plugin's own diff in the colours of its kinds (Doofess/better-tui#118): an Edit's result in, its rows
 * out. The diff's fills, numbers and shape are tools.test.tsx's; the rows of drawn edits to real files are held outside
 * Claude Code, by the repository's tests/patch.test.mjs.
 */

type Hunk = { oldStart: number; oldLines: number; newStart: number; newLines: number; lines: string[] }

/** A hunk of `lines`, each with its mark, from line `at` of both files. */
const hunkOf = (lines: string[], at = 1): Hunk => ({
  oldStart: at,
  oldLines: lines.filter(line => /^[ -]/.test(line)).length,
  newStart: at,
  newLines: lines.filter(line => /^[ +]/.test(line)).length,
  lines,
})

/**
 * The ToolResult render of an Edit, or of a Write that updated a file, with the keys of both results (d.ts 2.1.358
 * ToolResult; BuiltinToolResults.Edit and .Write).
 */
const EDITED = (tool: string, name: string, structuredPatch: Hunk[]) =>
  ({
    plugin: 'better-tui',
    surface: 'terminal',
    component: 'ToolResult',
    requestId: 'r1',
    props: {
      tool_use_id: 'r1',
      tool,
      output: { type: 'update', filePath: `C:/dev/${name}`, content: 'b', oldString: 'a', newString: 'b', originalFile: null, structuredPatch, userModified: false, replaceAll: false },
      isErrored: false,
      isExpanded: false,
    },
    viewport: { columns: 120, rows: 40 },
  }) as const

/** What the `ui.render` chain answers for it. */
async function drawn($: Raise, name: string, patch: Hunk[], tool = 'Edit'): Promise<RenderElement> {
  const ui = await $.ui.mount(EDITED(tool, name, patch))
  const tree = await ui.drawn()
  await ui.unmount()

  return tree
}

type Piece = { text: string; color: unknown; fill: unknown }

const pieceOf = (node: RenderNode): Piece => ({ text: textOf(node), color: propsOf(node).color, fill: propsOf(node).backgroundColor })

/** The pieces of each line of a diff, its mark the first: a row is its number beside a Box that holds them in one Text. */
const linesOf = (tree: RenderElement): Piece[][] =>
  childrenOf(tree)
    .slice(1)
    .map(row => childrenOf(childrenOf(childrenOf(row)[1])[0]).map(pieceOf))

/** The text drawn for each line of a hunk, without its mark. */
const textsOf = (tree: RenderElement) => linesOf(tree).map(pieces => pieces.slice(1).map(({ text }) => text).join(''))

const BACKGROUND = '#0C0C0C'
const onDark = async ($: Raise, on: On) => {
  engine(on, { env: { TERMINAL_BACKGROUND: BACKGROUND } })
  await start($)
}
const [INK, CODE] = [diffInk(BACKGROUND), codeInk(BACKGROUND)]

/** The colours of the lines' text, each once, sorted. */
const coloursOf = (tree: RenderElement) => [...new Set(linesOf(tree).flatMap(pieces => pieces.map(({ color }) => color)))].sort()

// `let a = 1`: a declaration, a number and plain text between, so 13 nodes a row, and 9 in one colour.
for (const [rows, name, colours] of [
  [1530, 'a.ts', [CODE.background.declaration, CODE.background.number, INK.text].sort()],
  [1531, 'a.ts', [INK.text]],
  [2210, 'a.ts', [INK.text]],
  [2210, 'a.txt', [INK.text]],
] as const) {
  test(`a diff of ${rows} rows in ${name} is drawn, ${colours.length > 1 ? 'its code in colours' : 'all of it in one colour'}`, LONG, async ($, on) => {
    await onDark($, on)
    const tree = await drawn($, name, [hunkOf(Array(rows).fill(' let a = 1'))])

    expect(linesOf(tree).length).toBe(rows)
    expect(coloursOf(tree)).toEqual([...colours])
    // Near the most a tree may hold where it is at its longest, with room for what another plugin puts around it.
    expect(nodesOf(tree)).toBeLessThanOrEqual(19_900)
    expect(rows === 1531 || nodesOf(tree) > 19_880).toBe(true)
  })
}

test('a diff too long even in one colour is left to Claude Code, which is handed no tree it refuses', LONG, async ($, on) => {
  await onDark($, on)

  for (const patch of [[hunkOf(Array(2211).fill(' let a = 1'))], [hunkOf(Array(20_000).fill('+a'))]]) {
    for (const name of ['a.ts', 'a.txt']) {
      expect(textOf(await drawn($, name, patch))).toBe('engine')
    }
  }
})

const X = (length: number) => 'x'.repeat(length)

// Claude Code leaves out what stands past the first 100,000 characters of a tree's text, whatever fills or cells it is drawn
// in (2.1.358, observed in this harness: `100001 characters of text are drawn up to the first 100000`). Each diff here draws
// 99,900 with its last line as given: `  ⎿  ` and the summary, then for each line its number, a blank, its mark and its text.
for (const [what, name, isInColours, last, patch] of [
  // 21 + 999 x (6 + 93) + 6 + 972
  ['rows of plain text', 'a.txt', false, X(972), (line: string) => [hunkOf([...Array(999).fill(`+${X(93)}`), `+${line}`])]],
  // The same, though the lines have 100,900 characters with what is not drawn of them.
  ['rows that end in a carriage return', 'a.txt', false, X(972), (line: string) => [hunkOf([...Array(999).fill(`+${X(93)}\r`), `+${line}\r`])]],
  // 39 + 999 x (5 + 94) + 5 + 955
  [
    'rows with changed words',
    'a.ts',
    false,
    X(955),
    (line: string) => [hunkOf([...Array.from({ length: 999 }, (_, i) => `${i % 2 === 0 ? '-' : '+'}let ${X(82)} = '${i % 2 === 0 ? 'one' : 'two'}'`), `+${line}`])],
  ],
  // 20 + 979 x (5 + 96) + 5 + 996: a line of 23 characters is drawn in 96.
  ...(['a.ts', 'a.txt'] as const).map(
    file => [`rows with tabs in ${file}`, file, file === 'a.ts', X(996), (line: string) => [hunkOf([...Array(979).fill(`+let a = 1 //${'\t'.repeat(11)}`), `+${line}`])]] as const,
  ),
  // 21 + 1,039 x (6 + 90) + 6 + 129: a line of 13 characters is drawn in 90.
  ['rows with control characters', 'a.ts', true, X(129), (line: string) => [hunkOf([...Array(1039).fill(`+"${'\u009b'.repeat(11)}"`), `+${line}`])]],
  // 17 + 998 x (8 + 92) + 3 + 8 + 45 + 27: numbers of six digits, a gap and a note.
  [
    'two hunks and a note',
    'a.txt',
    false,
    X(45),
    (line: string) => [hunkOf(Array(500).fill(` ${X(92)}`)), hunkOf([...Array(498).fill(` ${X(92)}`), `+${line}`, '\\ No newline at end of file'], 100_000)],
  ],
] as const) {
  test(`a diff of ${what} is drawn to its last character, and with one more is Claude Code's own`, LONG, async ($, on) => {
    await onDark($, on)
    const tree = await drawn($, name, patch(last))

    expect(textOf(tree).length).toBe(99_900)
    expect(textsOf(tree).filter(text => text === last).length).toBe(1)
    expect(coloursOf(tree).length > 1).toBe(isInColours)
    expect(textOf(await drawn($, name, patch(`${last}x`)))).toBe('engine')
  })
}

test('a changed word cuts the pieces it starts and ends in: the fill changes there, and the colour with it', async ($, on) => {
  await onDark($, on)
  const [short, long] = ['f("ab three)', 'f("ab one", 2 * three)']
  const [, added] = linesOf(await drawn($, 'a.ts', [hunkOf([`-${short}`, `+${long}`])]))
  const [removed] = linesOf(await drawn($, 'a.ts', [hunkOf([`-${long}`, `+${short}`])]))

  for (const [mark, pieces, line, word] of [
    ['+', added, 'added', 'addedWord'],
    ['-', removed, 'removed', 'removedWord'],
  ] as const) {
    expect(pieces).toEqual([
      { text: mark, color: INK.text, fill: INK[line] },
      { text: 'f', color: CODE[line].builtin, fill: INK[line] },
      { text: '(', color: INK.text, fill: INK[line] },
      { text: '"ab ', color: CODE[line].string, fill: INK[line] },
      { text: 'one"', color: CODE[word].string, fill: INK[word] },
      { text: ', ', color: INK.text, fill: INK[word] },
      { text: '2', color: CODE[word].number, fill: INK[word] },
      { text: ' * ', color: INK.text, fill: INK[word] },
      { text: 'three)', color: INK.text, fill: INK[line] },
    ])
  }
})

// Claude Code refuses a tree with a control character in it and shows the user an error line (2.1.358, observed), as the
// harness does. What it draws for each itself is its preview of a new file's (agent-wiki shared/notes/claude-code/
// 2026-12-31-unnamed-code-blocks-and-the-write-preview-2.1.358.md, section 2).
test('a script with escape codes in it is drawn, each as its picture, its code in its colours', async ($, on) => {
  await onDark($, on)
  const tree = await drawn($, 'say.sh', [
    hunkOf([' #!/bin/bash', "-printf '\u001b[31m%s\u001b[0m' \"one\"", "+printf '\u001b[32m%s\u001b[0m' \"one\"", ' echo -e "\u0007"\r', '\\ No newline\u0000 at end of file']),
  ])

  expect(textsOf(tree).slice(0, 4)).toEqual(['#!/bin/bash', 'printf \'␛[31m%s␛[0m\' "one"', 'printf \'␛[32m%s␛[0m\' "one"', 'echo -e "␇"'])
  expect(linesOf(tree)[2]).toEqual([
    { text: '+', color: INK.text, fill: INK.added },
    { text: 'printf', color: CODE.added.builtin, fill: INK.added },
    { text: ' ', color: INK.text, fill: INK.added },
    { text: "'␛[", color: CODE.added.string, fill: INK.added },
    { text: '32m', color: CODE.addedWord.string, fill: INK.addedWord },
    { text: '%s␛[0m\' "one"', color: CODE.added.string, fill: INK.added },
  ])
  expect(textOf(childrenOf(tree).at(-1))).toBe('\\ No newline␀ at end of file')
})

test('files indented with tabs are drawn with the blanks Claude Code gives a tab, counted from the first column of the text', async ($, on) => {
  await onDark($, on)
  const makefile = await drawn($, 'Makefile', [
    hunkOf([' dist/plist.js: node_modules lib/*.js dist', ' \t@$(BROWSERIFY) \\', ' \t\t--standalone plist \\', '-\t\tlib/parse.js > $@', '+\t\tlib/plist.js > $@', '-CC\t= gcc', '+CC\t= clang']),
  ])
  expect(textsOf(makefile)).toEqual([
    'dist/plist.js: node_modules lib/*.js dist',
    '  @$(BROWSERIFY) \\',
    '    --standalone plist \\',
    '    lib/parse.js > $@',
    '    lib/plist.js > $@',
    'CC      = gcc',
    'CC      = clang',
  ])

  const go = await drawn($, 'job.go', [hunkOf([' type Job struct {', ' \tID   int\t// its number', '-\tName string', '+\tTitle string', ' }'])])
  expect(textsOf(go)).toEqual(['type Job struct {', '  ID   int      // its number', '  Name string', '  Title string', '}'])

  // A tab that is a piece of its own, after a changed word and in no colour, leads on from where the word ends.
  const code = await drawn($, 'a.ts', [hunkOf(['-\tlet a =\t1 // one two three four', '+\tlet abc =\t1 // one two three four'])])
  expect(linesOf(code)[1]).toEqual([
    { text: '+', color: INK.text, fill: INK.added },
    { text: '  ', color: INK.text, fill: INK.added },
    { text: 'let', color: CODE.added.declaration, fill: INK.added },
    { text: ' ', color: INK.text, fill: INK.added },
    { text: 'abc', color: INK.text, fill: INK.addedWord },
    { text: ' =     ', color: INK.text, fill: INK.added },
    { text: '1', color: CODE.added.number, fill: INK.added },
    { text: ' ', color: INK.text, fill: INK.added },
    { text: '// one two three four', color: CODE.added.comment, fill: INK.added },
  ])
})

for (const background of ['#0C0C0C', '#FAFAFA']) {
  test(`on ${background} every kind of code takes the colour codeInk gives it on what its line stands on`, async ($, on) => {
    engine(on, { env: { TERMINAL_BACKGROUND: background } })
    await start($)
    const [ink, code] = [diffInk(background), codeInk(background)]
    const line = "return function f(a) { 'b', 1 } // c"
    const drawnOn = (ground: 'background' | 'added' | 'removed', mark: string) => {
      const [kinds, fill] = [code[ground], ground === 'background' ? undefined : ink[ground]]

      return [
        [mark, ink.text],
        ['return', kinds.keyword],
        [' ', ink.text],
        ['function', kinds.declaration],
        [' ', ink.text],
        ['f', kinds.builtin],
        ['(', ink.text],
        ['a', kinds.parameter],
        [') { ', ink.text],
        ["'b'", kinds.string],
        [', ', ink.text],
        ['1', kinds.number],
        [' } ', ink.text],
        ['// c', kinds.comment],
      ].map(([text, color]) => ({ text, color, fill }))
    }
    // A Write that updated the file is drawn as an Edit is.
    for (const tool of ['Edit', 'Write']) {
      const lines = linesOf(await drawn($, 'a.js', [hunkOf([` ${line}`, `-${line}`, ` ${line}`, `+${line}`])], tool))
      expect(lines).toEqual([drawnOn('background', ' '), drawnOn('removed', '-'), drawnOn('background', ' '), drawnOn('added', '+')])
    }
  })
}

// A drawing waits while its code is read, once: Claude Code asks for it again at each step of a scroll. Beside each bound,
// what the owner's PC takes with the test's own drawing in it (2.1.358), of which each drawing of a diff in one colour
// took about as long as the second here; GitHub's Windows runner takes up to three times as long.
const EDIT = (i: number) => [`-  const value${i} = call(first, "text ${i}", ${i}) // note ${i}`, `+  const value${i} = call(second, "text ${i}", ${i + 1}) // note ${i}`]
// With its number in it, as the same line again is not read again.
const SHORT = (i: number) => [' {', ` let a = ${i}`, ' ', ' }'][i % 4] as string

for (const [what, patch, most] of [
  ['2,000 rows', [hunkOf(Array.from({ length: 2000 }, (_, i) => SHORT(i)))], 3000], // 265 ms, then 130
  ['600 rows, each with changed words', [hunkOf(Array.from({ length: 300 }, (_, i) => EDIT(i)).flat())], 2500], // 265 ms, then 115
  ['300 hunks', Array.from({ length: 300 }, (_, h) => hunkOf([' {', `-  one(${h}, "a")`, `+  two(${h}, "a")`, ' }'], 1 + h * 20)), 2500], // 240 ms, then 125
  ['a line of 20,000 characters', [hunkOf([` ${'const a = "b"; '.repeat(1334)}`, '-let a', '+let b'])], 500], // 5 ms, then 3
  // The slowest of the marks code.test.tsx times, in 50 hunks: together they are read no longer than one text is.
  ['50 hunks of nothing but `${', Array.from({ length: 50 }, (_, h) => hunkOf(Array.from({ length: 30 }, (__, i) => `+${'`${'.repeat(13)}${i}`), 1 + h * 50)), 9000], // 1,100 ms, then 100
] as const) {
  test(`a diff of ${what} is in its colours in bounded time, and drawn again reads nothing`, LONG, async ($, on) => {
    await onDark($, on)
    const timed = async () => {
      const begin = performance.now()
      const tree = await drawn($, 'a.ts', [...patch])

      return { tree, took: performance.now() - begin }
    }
    const first = await timed()
    const second = await timed()

    // All but the marks are read to their end, so in colour.
    expect(coloursOf(first.tree).length > 1).toBe(!what.includes('nothing but'))
    expect(second.tree).toEqual(first.tree)
    expect(first.took).toBeLessThan(most)
    expect(second.took).toBeLessThan(1000)
  })
}
