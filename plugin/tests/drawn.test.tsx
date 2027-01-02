// Claude's replies as the mod draws them (Doofess/better-tui#131, #132, #133): a block that holds a link or a file's name in
// the look of a tool row's, and every other block by Claude Code, or the whole reply as before. Which blocks those are, over many replies and against the cells Claude Code draws, is tests/reply-parts.test.mjs's.
import type { RenderNode } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { nameInk, REFERENCE } from '../hooks/register'
import { childrenOf, CWD, engine, LONG, laidOut, nodesOf, propsOf, type Raise, REPLY, start, textOf } from './engine'

const FILES = { [`${CWD}/src/a.ts`]: 'x', [`${CWD}/setup.exe`]: 'x' }
const A = 'file:///C:/dev/claude-setup/src/a.ts'
const PAGE = 'https://example.com/a'
const [FILE, WEB] = ['\u{F15C}\u00A0', '\u{F08E}\u00A0']
const INK = nameInk(REFERENCE)

/** The look of a Text less its colours: the letters of its marks. */
const marksOf = ({ bold, italic, underline, strikethrough }: Record<string, unknown>) => `${bold ? 'B' : ''}${italic ? 'I' : ''}${underline ? 'U' : ''}${strikethrough ? 'S' : ''}`

/** What a Text of a paragraph draws: words as they are, `<label -> address>` a link, `!name!` a file that runs, and `{marks words}`. */
function said(node: RenderNode): string {
  const { color, backgroundColor, dir, ...props } = propsOf(node)
  const [text, link] = [textOf(node), childrenOf(node)[0]]

  if (typeof node === 'string') {
    return node
  }

  const marks = marksOf(props)

  if (propsOf(link).href !== undefined) {
    // The one look of a file's link, whatever its marks, and the one of a page's, with no fill (links.tsx, `linkTree`).
    const isPage = String(propsOf(link).href).startsWith('https:')
    expect([color, backgroundColor, props.underline, dir]).toEqual([...(isPage ? ['ansi256(12)', undefined] : [INK.link, INK.fill]), true, 'ltr'])
    return `<${marks === 'U' ? '' : `${marks} `}${text} -> ${propsOf(link).href}>`
  }

  if (color === INK.runs) {
    expect([backgroundColor, dir]).toEqual([undefined, 'ltr'])
    return `!${marks === '' ? '' : `${marks} `}${text}!`
  }

  expect([color === 'permission' ? undefined : color, backgroundColor, dir]).toEqual([undefined, undefined, undefined])

  if (props.dimColor !== undefined) {
    // A quote's bar.
    expect([props.dimColor, text]).toEqual([true, '▎ '])
    return marks === '' ? text : `{${marks} ${text}}`
  }

  return `{${marks}${color === 'permission' ? 'C' : ''} ${text}}`
}

/**
 * A line of a block of the mod's in a window of 120 columns: a paragraph's text; one of a list on a line of its own, after
 * its blank rows as so many `_` and behind its lead; code, as `|` and what Claude Code was handed of it; or a row of a quote
 * or a table, which no terminal breaks again.
 */
function lineOf(node: RenderNode): string {
  const { marginTop, ...props } = propsOf(node)
  const [first, second] = childrenOf(node)

  if (props.wrap !== undefined) {
    expect([marginTop, props]).toEqual([undefined, { wrap: 'truncate-end' }])
    return `\n${childrenOf(node).map(said).join('')}`
  }

  if (marginTop === undefined) {
    expect(props).toEqual({})
    return childrenOf(node).map(said).join('')
  }

  const gap = `\n${'_'.repeat(Number(marginTop))}`

  if (second === undefined) {
    expect(props).toEqual({ flexDirection: 'column' })
    return `${gap}|${propsOf(first).text}`
  }

  const lead = textOf(first)
  expect([props, propsOf(first), propsOf(second)]).toEqual([{ flexDirection: 'row' }, { width: lead.length, flexShrink: 0 }, { width: 118 - lead.length, flexShrink: 0 }])
  return `${gap}${lead}${childrenOf(childrenOf(second)[0]).map(said).join('')}`
}

/**
 * A reply drawn in a window of `columns`, a line for each part: `next` a row of Claude Code's own and what it was handed, `md` its Markdown element,
 * and `own` a block of the mod's with its bullet, the last two after their blank rows. What Claude Code was handed as a
 * whole is its text alone.
 */
function partsOf(tree: RenderNode | undefined, columns = 120): string[] {
  const isRow = (node: RenderNode | undefined) => (node as { type?: string } | undefined)?.type === 'Text'

  if (isRow(tree)) {
    return [textOf(tree)]
  }

  expect(propsOf(tree)).toEqual({ flexDirection: 'column' })

  return childrenOf(tree).map(node => {
    const { marginTop, ...props } = propsOf(node)
    const [first, second] = childrenOf(node)

    if (isRow(node)) {
      return `next ${textOf(node)}`
    }

    if (second === undefined && isRow(first)) {
      // Such a row brings its own blank row, and no indent.
      expect([marginTop, props]).toEqual([undefined, { paddingLeft: 2 }])
      return `later next ${textOf(first)}`
    }

    if (second === undefined) {
      expect(props).toEqual({ paddingLeft: 2, flexDirection: 'column' })
      return `md ${marginTop} ${propsOf(first).text}`
    }

    expect(props).toEqual({ flexDirection: 'row' })
    expect(propsOf(first)).toEqual({ width: 2, flexShrink: 0 })
    expect(propsOf(childrenOf(first)[0])).toEqual({ color: 'text' })
    expect(propsOf(second)).toEqual({ width: columns - 2, flexDirection: 'column' })
    return `own ${marginTop}${textOf(first) === ' ' ? '' : textOf(first)} ${childrenOf(second).map(lineOf).join('')}`
  })
}

/** A reply as it is drawn. */
async function drawn($: Raise, text: string, props: object = {}, extra: { viewport?: { columns: number; rows: number } | undefined; surface?: string } = {}): Promise<string[]> {
  const ui = await $.ui.mount(REPLY(text, props, extra))
  const tree = await ui.drawn()
  await ui.unmount()

  return partsOf(tree, extra.viewport?.columns)
}

const A_LINK = `<\u00A0${FILE}src/a.ts\u00A0 -> ${A}>`
/** A page's has no fill, and so no blank at its ends (Doofess/better-tui#150). */
const PAGE_LINK = `<${WEB}a page -> ${PAGE}>`
/** What Claude Code is handed for the two today. */
const [A_WHOLE, PAGE_WHOLE] = [`[${FILE}src/a.ts](${A})`, `[${WEB}a page](${PAGE})`]

test("a paragraph with a link or a file's name has a tool row's look, and what is beside it stays Claude Code's", async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)

  for (const [wrote, parts] of [
    ['See src/a.ts now.', [`own 1● See ${A_LINK} now.`]],
    [`See [a page](${PAGE}), \`setup.exe\` or [it](setup.exe).`, [`own 1● See ${PAGE_LINK}, !${FILE}setup.exe! or !${FILE}it!.`]],
    ['One.\n\nSee src/a.ts\n\nTwo.\n\n- three\n\n`src/a.ts`', ['next One.', `own 1 See ${A_LINK}`, 'md 1 Two.\n\n- three', `own 1 ${A_LINK}`]],
    ['src/a.ts\n- one', [`own 1● ${A_LINK}`, 'md 0 - one']],
    // A reply with no name is Claude Code's to draw.
    ['One.', ['One.']],
    ['', ['']],
  ] as const) {
    expect(await drawn($, wrote)).toEqual([...parts])
  }
})

test("a list with a link or a file's name has a tool row's look, each text beside its mark, and its code is Claude Code's", async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)

  for (const [wrote, parts] of [
    ['- src/a.ts, done\n- run `setup.exe`', [`own 1● \n- ${A_LINK}, done\n- run !${FILE}setup.exe!`]],
    [`One.\n\n9. **b** \`c\`\n10. [a page](${PAGE})\n    - in\n\n      src/a.ts\n\nTwo.`, ['next One.', `own 1 \n9. {B b} {C c}\n10. ${PAGE_LINK}\n    - in\n_      ${A_LINK}`, 'md 1 Two.']],
    ['- [X] src/a.ts\n-\n- # `setup.exe`\n- end', [`own 1● \n- [x] ${A_LINK}\n- \n- !BI ${FILE}setup.exe!\n_- end`]],
    // Code from its source, less its item's indent, a control character in it as its picture.
    ['- src/a.ts\r\n  ```ts\r\n    a\u0007\r\n  ```\r\n  b', [`own 1● \n- ${A_LINK}\n|\`\`\`ts\n  a\u2407\n\`\`\`\n  b`]],
    // What is not known is the whole list's: today's text.
    ['- src/a.ts\n  > said', [`- ${A_WHOLE}\n  > said`]],
  ] as const) {
    expect(await drawn($, wrote)).toEqual([...parts])
  }
})

test("a quote with a link or a file's name has a tool row's look behind its bars, in italics", async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)
  const [A_ITALIC, PAGE_ITALIC] = [A_LINK, PAGE_LINK].map(link => link.replace('<', '<IU '))

  for (const [wrote, parts] of [
    ['> See src/a.ts, **b** and `c`.\n>\n> `setup.exe`', [`own 1● \n▎ {I See }${A_ITALIC}{I , }{BI b}{I  and }{IC c}{I .}\n▎ \n▎ !I ${FILE}setup.exe!`]],
    [`One.\n\n> a\n> > [a page](${PAGE})\n\nTwo.`, ['next One.', `own 1 \n▎ {I a}\n▎ {I ▎ }${PAGE_ITALIC}`, 'md 1 Two.']],
    ['> Do:\n> 1. src/a.ts\n> 2. b', [`own 1● \n▎ {I Do:}\n▎ {I 1. }${A_ITALIC}\n▎ {I 2. b}`]],
    // A heading's marks beside the italics, and no blank line above the quote or below it.
    ['One.\n> # See src/a.ts\n> a\n- b', ['next One.', `own 1 \n▎ {BIU See }${A_LINK.replace('<', '<BIU ')}\n▎ \n▎ {I a}`, 'md 1 - b']],
    ['> ## `setup.exe`', [`own 1● \n▎ !BI ${FILE}setup.exe!`]],
    // What is not known is the whole quote's: today's text, and so is a quote with no name.
    ['> # src/a.ts\n> - b', [`> # ${A_WHOLE}\n> - b`]],
    ['src/a.ts\n\n> said', [`own 1● ${A_LINK}`, 'md 1 > said']],
  ] as const) {
    expect(await drawn($, wrote)).toEqual([...parts])
  }
})

test("a short table with a link or a file's name has a tool row's look, and one that is long with it is Claude Code's", async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)
  const wrote = '| File | n |\n|---|--:|\n| src/a.ts | `5` |\n| `setup.exe` | **b** |'
  const line = (left: string, between: string, right: string) => `\n${left}${'─'.repeat(14)}${between}${'─'.repeat(5)}${right}`
  const rows = `${line('┌', '┬', '┐')}\n│     File     │  n  │${line('├', '┼', '┤')}\n│ ${A_LINK} │   {C 5} │${line('├', '┼', '┤')}\n│ !${FILE}setup.exe!  │   {B b} │${line('└', '┴', '┘')}`

  expect(await drawn($, wrote)).toEqual([`own 1● ${rows}`])
  expect(await drawn($, `One.\n\n${wrote}\n\nTwo.`)).toEqual(['next One.', `own 1 ${rows}`, 'md 1 Two.'])

  // A `|` in code, or behind a \, ends no cell. With more cells in a row than in the head the whole is no table, and where a
  // backtick has no end Claude Code may split the row elsewhere: both are its own.
  expect(await drawn($, wrote.replace('`5`', '`a|b`').replace('**b**', '**a\\|b**'))).toEqual([`own 1● ${rows.replace('  {C 5}', '{C a|b}').replace('  {B b}', '{B a|b}')}`])
  for (const cell of ['5 | 6', '5 ` 6']) {
    const reply = wrote.replace('`5`', cell)
    expect((await drawn($, `src/a.ts\n\n${reply}`))[1]).toBe(`later next ${reply.replace('src/a.ts', A_WHOLE).replace('`setup.exe`', `${FILE}\`setup.exe\``)}`)
  }

  // In a window of 120 columns a table is at most 116 wide and its one cell 112: with its fill's ends a name takes 2 of them
  // more than in Claude Code's own drawing, which the table then is, as it was.
  const table = (label: string, address: string) => `| a |\n|---|\n| [${label}](${address}) |`
  const after = async (cells: number, target: string) => (await drawn($, `src/a.ts\n\n${table('x'.repeat(cells), target)}`))[1]
  const before = (cells: number) => table(`${FILE}${'x'.repeat(cells)}`, A)
  expect(await after(108, 'src/a.ts')).toMatch(/^own 1 \n┌/)
  expect(await after(109, 'src/a.ts')).toBe(`md 1 ${before(109)}`)
  expect(await after(110, 'src/a.ts')).toBe(`md 1 ${before(110)}`)
  expect(await after(111, 'src/a.ts')).toBe(`later next ${before(111)}`)
  // A page's link takes no more than there, so its table is the mod's as long as it is short.
  expect(await after(110, PAGE)).toMatch(/^own 1 \n┌/)
  expect(await after(111, PAGE)).toBe(`later next ${table(`${WEB}${'x'.repeat(111)}`, PAGE)}`)
})

test('a name in a list has the room of its own line, so that one wider than that gives up its icon', async ($, on) => {
  const long = `${'d'.repeat(110)}.ts`
  engine(on, { files: { [`${CWD}/${long}`]: 'x' } })
  await start($)
  await laidOut($, 1)
  const link = (shown: string) => `<${shown} -> file:///C:/dev/claude-setup/${long}>`

  // Of the 118 cells of a reply's text a mark takes 2, and the one in it 4; the name has 113, its icon 2 and its fill's ends 2.
  expect(await drawn($, `\`${long}\`\n\n- \`${long}\`\n  - \`${long}\``)).toEqual([`own 1● ${link(`\u00A0${FILE}${long}\u00A0`)}`, `own 1 \n- ${link(`${FILE}${long}`)}\n  - ${link(long)}`])
})

test('the marks of a text and a heading are what Claude Code gives them, in a name too', async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)

  for (const [wrote, parts] of [
    ['**b** *i* ~~s~~ `c` ***`d`*** src/a.ts', `own 1● {B b} {I i} {S s} {C c} {BIC d} ${A_LINK}`],
    ['**[a page](https://example.com/a)** and *`setup.exe`*', `own 1● <BU ${WEB}a page -> ${PAGE}> and !I ${FILE}setup.exe!`],
    ['# The `c` of src/a.ts and `setup.exe`', `own 1● {BIU The }{BIUC c}{BIU  of }<BIU \u00A0${FILE}src/a.ts\u00A0 -> ${A}>{BIU  and }!BI ${FILE}setup.exe!`],
    ['### `c` src/a.ts', `own 1● {BC c}{B  }<BU \u00A0${FILE}src/a.ts\u00A0 -> ${A}>`],
    // One link over a label of several styles, and over two lines, as a `Link` takes no line break.
    [`[a **b**\nc](${PAGE})`, `own 1● <${WEB}a  -> ${PAGE}><BU b -> ${PAGE}>\n<c -> ${PAGE}>`],
    ['[a **b**\nc](src/a.ts)', `own 1● <\u00A0${FILE}a  -> ${A}><BU b -> ${A}>\n<c\u00A0 -> ${A}>`],
    // In a sentence a page's link stands as any word does, one blank before it and after it (the owner, Doofess/better-tui#150).
    ['See [#817](https://github.com/o/r/issues/817) and (https://example.com/a), now.', `own 1● See <${WEB}#817 -> https://github.com/o/r/issues/817> and (<${WEB}example.com/a -> ${PAGE}>), now.`],
    // A link the mod leaves as Claude wrote it, which leads to no page, has the look of a file's, and no icon.
    ['[x](#top)', 'own 1● <\u00A0x\u00A0 -> #top>'],
    ['a  \nsrc/a.ts', `own 1● a\n${A_LINK}`],
  ] as const) {
    expect(await drawn($, wrote)).toEqual([parts])
  }
})

test('before a link to an artifact stands the mark Claude Code draws there, outside the link and joined to it', async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)
  const artifact = 'https://claude.ai/artifact/AbCdEfGhJkLmNpQrStUvWx'
  const bare = `<${WEB}claude.ai/\u2026/AbCdEfGhJkLmNpQrStUvWx -> ${artifact}>`
  const label = (marks = '') => `<${marks}${WEB}a label -> ${artifact}>`

  for (const [wrote, parts] of [
    [`See ${artifact} and [a label](${artifact}).`, `own 1● See ⧉\u00A0${bare} and ⧉\u00A0${label()}.`],
    [`- ${artifact}\n- and [a label](${artifact})`, `own 1● \n- ⧉\u00A0${bare}\n- and ⧉\u00A0${label()}`],
    [`## See [a label](${artifact})`, `own 1● {B See }{B ⧉\u00A0}${label('BU ')}`],
    [`> See [a label](${artifact})`, `own 1● \n▎ {I See ⧉\u00A0}${label('IU ')}`],
    [`| a |\n|---|\n| [a label](${artifact}) |`, `own 1● \n┌${'─'.repeat(13)}┐\n│      a      │\n├${'─'.repeat(13)}┤\n│ ⧉\u00A0${label()} │\n└${'─'.repeat(13)}┘`],
    // Claude's other pages have none.
    ['[a label](https://claude.ai/code/artifacts)', `own 1● <${WEB}a label -> https://claude.ai/code/artifacts>`],
  ] as const) {
    expect(await drawn($, wrote)).toEqual([parts])
  }

  // It takes 2 of the line's 118 cells, so a name of 115 has no room for its icon, as it has without it.
  const long = 'd'.repeat(115)
  expect(await drawn($, `[${long}](${artifact}) [${long}](${PAGE})`)).toEqual([`own 1● ⧉\u00A0<${long} -> ${artifact}> <${WEB}${long} -> ${PAGE}>`])
})

/** Where Claude Code draws the whole reply, as it did before the mod drew any of it. */
const WHOLE = [`See ${A_WHOLE} and ${PAGE_WHOLE}.`]
const WROTE = `See src/a.ts and [a page](${PAGE}).`

test('a summary, a reply no width is known of, one that goes on, and another surface are drawn by Claude Code, with the Markdown of before', async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)

  expect(await drawn($, WROTE)).toEqual([`own 1● See ${A_LINK} and ${PAGE_LINK}.`])
  expect(await drawn($, WROTE, { isSummary: true })).toEqual(WHOLE)
  expect(await drawn($, WROTE, { isFirstOfReply: false })).toEqual(WHOLE)
  expect(await drawn($, WROTE, {}, { viewport: undefined })).toEqual(WHOLE)
  expect(await drawn($, WROTE, {}, { viewport: { columns: 3, rows: 30 } })).toEqual(WHOLE)
  expect(await drawn($, WROTE, {}, { surface: 'desktop' })).toEqual([WROTE])
})

test('for a screen reader and where the width of prose is set the whole reply is Claude Code\u2019s, from the moment it is so', async ($, on) => {
  let isScreenReader = false
  let settings = {}
  engine(on, { files: FILES, settings: () => settings, isScreenReader: () => isScreenReader })
  await start($)
  await laidOut($, 1)

  expect((await drawn($, WROTE))[0]).toMatch(/^own/)
  isScreenReader = true
  expect(await drawn($, WROTE)).toEqual(WHOLE)
  isScreenReader = false
  settings = { maxProseWidth: 80 }
  expect(await drawn($, WROTE)).toEqual(WHOLE)
  settings = {}
  expect((await drawn($, WROTE))[0]).toMatch(/^own/)
})

test('under NO_COLOR the whole reply is Claude Code\u2019s, and where the terminal shows no links as Claude wrote it', async ($, on) => {
  engine(on, { files: FILES, env: { NO_COLOR: '1' } })
  await start($)
  await laidOut($, 1)
  expect(await drawn($, WROTE)).toEqual(WHOLE)
  await laidOut($, 44)
  expect(await drawn($, WROTE)).toEqual([WROTE])
})

for (const [platform, first] of [
  ['macos', 'next'],
  ['unknown', 'next'],
  ['linux', 'own'],
  ['wsl', 'own'],
] as const) {
  test(`on ${platform} the first block is ${first === 'own' ? 'the mod\u2019s, whose bullet is known' : 'Claude Code\u2019s, whose bullet there is not known'}, and one after it the mod\u2019s`, async ($, on) => {
    engine(on, { files: FILES, platform: () => platform })
    await start($)
    await laidOut($, 1)

    expect(await drawn($, 'src/a.ts\n\nsrc/a.ts')).toEqual([first === 'own' ? `own 1● ${A_LINK}` : `next ${A_WHOLE}`, `own 1 ${A_LINK}`])
    expect(await drawn($, 'src/a.ts')).toEqual([first === 'own' ? `own 1● ${A_LINK}` : A_WHOLE])
  })
}

test('a long table and a line of code that is cut are a row of Claude Code\u2019s own, wherever they stand', async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)
  const table = `| a | b |\n|---|---|\n| ${'word '.repeat(150)}| src/a.ts |`
  const code = `\`\`\`ts\n${'x'.repeat(130)}\n\`\`\``

  expect(await drawn($, `${table}\n\nsrc/a.ts\n\n${table}\n\nsrc/a.ts\n\n${code}`)).toEqual([
    `next ${table.replace('src/a.ts', A_WHOLE)}`,
    `own 1 ${A_LINK}`,
    `later next ${table.replace('src/a.ts', A_WHOLE)}`,
    `own 1 ${A_LINK}`,
    `later next ${code}`,
  ])

  // So is a list with such a line, one that is Claude Code's for the quote in it too.
  const list = `- a\n  \`\`\`\n  ${'x'.repeat(130)}\n  \`\`\`\n- b\n  > c`
  expect(await drawn($, `src/a.ts\n\n${list}\n\nsrc/a.ts`)).toEqual([`own 1● ${A_LINK}`, `later next ${list}`, `own 1 ${A_LINK}`])
})

test('a table that its icons would have Claude Code cut has none, by the window each draw is for, whoever draws the rest of the reply', async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)
  // 28 cells wide with the icon and 26 without it. Claude Code cuts one wider than the window less two columns (2.1.358,
  // observed: agent-wiki shared/notes/claude-code/2027-01-01-when-a-reply-table-is-cut-2.1.358.md, section 1).
  const table = (name: string) => `| a | b |\n|---|---|\n| ${name} | 12345678901 |`
  const reply = `src/a.ts\n\n${table('src/a.ts')}`
  const at = (columns: number) => ({ viewport: { columns, rows: 30 } })
  const bare = table(`[src/a.ts](${A})`)

  // As a resize asks for the same reply again, to and fro.
  for (const [columns, shown] of [
    [29, `later next ${bare}`],
    [30, `later next ${table(A_WHOLE)}`],
    [32, `md 1 ${table(A_WHOLE)}`],
    [29, `later next ${bare}`],
  ] as const) {
    expect(await drawn($, reply, {}, at(columns))).toEqual([`own 1● ${A_LINK}`, shown])
  }

  expect((await drawn($, reply, {}, at(120)))[1]).toMatch(/^own 1 \n┌/)
  // A summary is Claude Code's whole.
  expect(await drawn($, reply, { isSummary: true }, at(29))).toEqual([`${A_WHOLE}\n\n${bare}`])
  expect(await drawn($, reply, { isSummary: true }, at(30))).toEqual([`${A_WHOLE}\n\n${table(A_WHOLE)}`])
})

test('such a row is asked for with all that the reply was asked for with, but its text and that it opens the reply', async ($, on) => {
  const seen: object[] = []
  // Between the plugin and the engine.
  on('ui.render', { component: 'AssistantMessage' }, (_, e, next) => {
    seen.push(e.props)
    return next(e)
  })
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)
  const code = `\`\`\`ts\n${'x'.repeat(130)}\n\`\`\``
  const onScreen = { first: 1, last: 3, of: 4 }

  await drawn($, `One.\n\nsrc/a.ts\n\n${code}`, { onScreen })
  expect(seen).toEqual([
    { text: 'One.', isFirstOfReply: true, onScreen },
    { text: code, isFirstOfReply: false, onScreen },
  ])
})

test('a reply with control characters and Windows\u2019 line ends is drawn with their pictures and none that Claude Code refuses', async ($, on) => {
  engine(on, { files: { ...FILES, [`${CWD}/my\u240csetup.exe`]: 'x' } })
  await start($)
  await laidOut($, 1)

  expect(await drawn($, 'a \u001b[31m src/a.ts\r\nb\r\n\r\n- one\u0007\r\n- two')).toEqual([`own 1● a \u241b[31m ${A_LINK}\nb`, 'md 1 - one\u2407\n- two'])
  // No link as written, and to a file that runs as drawn: today's text goes on as it came, and the mod's own has no link.
  expect(await drawn($, 'src/a.ts [x](my\fsetup.exe)')).toEqual([`own 1● ${A_LINK} !${FILE}x!`])
})

test('a reply that is more than Claude Code takes is drawn by it whole, and one right under that by the mod', LONG, async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)

  // Each such paragraph some 15 nodes, in the mod's count, of 20,000.
  const many = (n: number) => Array.from({ length: n }, () => `*a* src/a.ts`).join('\n\n')
  const under = await $.ui.mount(REPLY(many(1000)))
  const tree = await under.drawn()
  expect(partsOf(tree).length).toBe(1000)
  expect(nodesOf(tree)).toBeLessThanOrEqual(20_000)
  await under.unmount()
  expect((await drawn($, many(2000))).length).toBe(1)

  // A list is one part, and each of its items 13.
  const items = (n: number) => Array.from({ length: n }, () => '- *a* src/a.ts').join('\n')
  const list = await $.ui.mount(REPLY(items(1400)))
  const [own] = partsOf(await list.drawn())
  expect(own?.split('\n').length).toBe(1401)
  expect(nodesOf(await list.drawn())).toBeLessThanOrEqual(20_000)
  await list.unmount()
  expect((await drawn($, items(1700)))[0]?.startsWith('own')).toBe(false)

  // So is a table, whose every row has its borders' Texts.
  const table = (n: number) => `| a | b | c |\n|---|---|---|${'\n| src/a.ts | *b* | `setup.exe` |'.repeat(n)}`
  const grid = await $.ui.mount(REPLY(table(900)))
  const ownGrid = await grid.drawn()
  expect(partsOf(ownGrid)[0]?.split('\n').length).toBe(1 + 2 * 901 + 1)
  expect(nodesOf(ownGrid)).toBeLessThanOrEqual(20_000)
  await grid.unmount()
  expect((await drawn($, table(3000)))[0]?.startsWith('own')).toBe(false)
  expect((await drawn($, `src/a.ts\n\n${'word '.repeat(20_500)}`)).length).toBe(1)
})

test('where the drawing fails the whole reply is Claude Code\u2019s, with its links as before', async ($, on) => {
  let isBroken = false
  on('*', (_, e, next) => (isBroken && next.is('settings.read', e) ? ({ deny: 'gone' } as never) : next(e as never)))
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)
  isBroken = true
  expect(await drawn($, WROTE)).toEqual(WHOLE)
})

test('a reply drawn again, as at each step of a scroll, looks nothing up, and once anew after a tool call', async ($, on) => {
  const files: Record<string, string> = { ...FILES }
  const calls: string[] = []
  engine(on, { files, calls })
  on('tool.call', () => ({ ref: 'r', text: '', result: {} }) as never)
  await start($)
  await laidOut($, 1)
  calls.length = 0
  const asked = [`fs.stat ${CWD}/src/a.ts`, `fs.stat ${CWD}/src/b.ts`]

  const reply = await $.ui.mount(REPLY('src/a.ts and src/b.ts'))
  const said = async () => partsOf(await reply.drawn())
  expect(await said()).toEqual([`own 1● ${A_LINK} and src/b.ts`])
  expect(calls.sort()).toEqual(asked)
  for (const first of [1, 2, 3]) {
    await reply.redraw(REPLY('src/a.ts and src/b.ts', { onScreen: { first, last: 3, of: 3 } }).props)
    expect(await said()).toEqual([`own 1● ${A_LINK} and src/b.ts`])
  }
  expect(calls.length).toBe(2)

  calls.length = 0
  files[`${CWD}/src/b.ts`] = 'x'
  delete files[`${CWD}/src/a.ts`]
  await $.tool.call({ tool: 'Bash', tool_use_id: 'b1', command: 'node build.mjs' } as never)
  await reply.redraw()
  expect(await said()).toEqual([`own 1● src/a.ts and ${A_LINK.replaceAll('a.ts', 'b.ts')}`])
  expect(calls.sort()).toEqual(asked)
  await reply.unmount()
})

test('a reply asked for while it is still being written is drawn whole at every length', LONG, async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)
  const whole = `One.\n\n## See src/a.ts\n[a page](${PAGE}) and \`setup.exe\`\n\n| a | b |\n|---|---|\n| src/a.ts | \`x\` |\n\n**src/a.ts** end\n- one \`setup.exe\`\n\n  src/a.ts\n  - [a page](${PAGE})\n    \`c\`\n- two\n  \`\`\`ts\n  src/a.ts\n  \`\`\`\n\n9. src/a.ts\n10. \`x\`\n\n> src/a.ts **b**\n> > \`setup.exe\`\n>\n> end\n\n\`\`\`ts\nsrc/a.ts\n\`\`\`\n`
  const reply = await $.ui.mount(REPLY(''))

  // The words the screen shows, less the icons, the blanks at a fill's ends, Claude Code's marks and the bars and borders
  // for them: none lost, none twice.
  const words = (text: string) => text.replace(/\[([^\]]*)\]\([^)\s]*\)/g, '$1').replace(/[\s\u00A0\p{Co}\u2500-\u257F▎`*#|>_-]+/gu, '')
  for (let length = 0; length <= whole.length; length++) {
    const wrote = whole.slice(0, length)
    await reply.redraw(REPLY(wrote).props)
    const shown = partsOf(await reply.drawn()).map(part => part.replace(/^(?:next|later next|md \d|own \d●?) /, '').replace(/<(?:[BIUS]+ )?([^<>]*?) -> [^<>]*>/g, '$1').replace(/!(?:[BIUS]+ )?([^!]*)!/g, '$1').replace(/\{[BIUSC]+ ([^{}]*)\}/g, '$1'))
    expect(words(shown.join(''))).toBe(words(wrote))
  }

  await reply.unmount()
})

test('a reply of 200 lines with 40 links is drawn fast, and again at once', LONG, async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)
  const lines = Array.from({ length: 200 }, (_, i) => (i % 5 === 4 ? '' : i % 5 === 0 ? `Line ${i} has [link ${i}](${PAGE}/${i}) in it, **bold** words and \`code\`` : `line ${i} of the paragraph goes on with *words* in it`))
  const items = lines.map((line, i) => (i % 5 === 4 ? '' : `${' '.repeat(2 * (i % 5))}- ${line}`))
  const timed = async (wrote = lines) => {
    const begin = performance.now()
    const ui = await $.ui.mount(REPLY(wrote.join('\n')))
    const tree = await ui.drawn()
    const took = performance.now() - begin
    await ui.unmount()

    return { tree, took }
  }

  const first = await timed()
  const second = await timed()
  expect(partsOf(first.tree).length).toBe(40)
  expect(second.tree).toEqual(first.tree)
  // A guard against work that grows with the square of a reply: 35 ms and again 7 on the owner's PC, the harness's own time in
  // both, and a busy runner takes several times that.
  expect(first.took).toBeLessThan(700)
  expect(second.took).toBeLessThan(700)

  // The same as one list, four deep.
  const list = await timed(items)
  expect(partsOf(list.tree).map(part => part.split('\n').length)).toEqual([161])
  expect(list.took).toBeLessThan(700)

  // As one quote, and as a table, whose rows the mod breaks itself.
  const said = lines.filter(line => line !== '')
  for (const wrote of [said.map(line => `> ${line}`), ['| a | b |', '|---|---|', ...said.map(line => `| ${line} | ${line} |`)]]) {
    const own = await timed(wrote)
    expect(partsOf(own.tree).map(part => part.startsWith('own'))).toEqual([true])
    expect(own.took).toBeLessThan(700)
  }

  // And as a table that Claude Code would cut, which is measured and handed to it without an icon.
  const cut = await timed(['| a | b |', '|---|---|', ...said.map(line => `| ${line} | ${'x'.repeat(120)} |`)])
  expect(partsOf(cut.tree).map(part => [part.includes(`[link 0](${PAGE}/0)`), part.includes(WEB)])).toEqual([[true, false]])
  expect(cut.took).toBeLessThan(700)
})
