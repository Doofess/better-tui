// Claude's replies as the mod draws them (Doofess/better-tui#131): a paragraph or a heading that holds a link or a file's
// name in the look of a tool row's, and every other block by Claude Code, or the whole reply as before. Which blocks those
// are, over many replies and against the cells Claude Code draws, is tests/reply-parts.test.mjs's.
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
    // The one look of a link, whatever its marks (links.tsx, `linkTree`).
    expect([color, backgroundColor, props.underline, dir]).toEqual([INK.link, INK.fill, true, 'ltr'])
    return `<${marks === 'U' ? '' : `${marks} `}${text} -> ${propsOf(link).href}>`
  }

  if (color === INK.runs) {
    expect([backgroundColor, dir]).toEqual([undefined, 'ltr'])
    return `!${marks === '' ? '' : `${marks} `}${text}!`
  }

  expect([color === 'permission' ? undefined : color, backgroundColor, dir]).toEqual([undefined, undefined, undefined])
  return `{${marks}${color === 'permission' ? 'C' : ''} ${text}}`
}

/**
 * A drawn reply, a line for each part: `next` a row of Claude Code's own and what it was handed, `md` its Markdown element,
 * and `own` a block of the mod's with its bullet, the last two after their blank rows. What Claude Code was handed as a
 * whole is its text alone.
 */
function partsOf(tree: RenderNode | undefined): string[] {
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
    expect(propsOf(second)).toEqual({ width: 118, flexDirection: 'column' })
    return `own ${marginTop}${textOf(first) === ' ' ? '' : textOf(first)} ${childrenOf(childrenOf(second)[0]).map(said).join('')}`
  })
}

/** A reply as it is drawn. */
async function drawn($: Raise, text: string, props: object = {}, extra: object = {}): Promise<string[]> {
  const ui = await $.ui.mount(REPLY(text, props, extra))
  const tree = await ui.drawn()
  await ui.unmount()

  return partsOf(tree)
}

const A_LINK = `<\u00A0${FILE}src/a.ts\u00A0 -> ${A}>`
const PAGE_LINK = `<\u00A0${WEB}a page\u00A0 -> ${PAGE}>`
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
    // A name in a list is Claude Code's to draw yet, with today's look, and so is a reply with none.
    ['src/a.ts\n\n- src/a.ts', [`own 1● ${A_LINK}`, `md 1 - ${A_WHOLE}`]],
    ['- src/a.ts', [`- ${A_WHOLE}`]],
    ['One.', ['One.']],
    ['', ['']],
  ] as const) {
    expect(await drawn($, wrote)).toEqual([...parts])
  }
})

test('the marks of a text and a heading are what Claude Code gives them, in a name too', async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)

  for (const [wrote, parts] of [
    ['**b** *i* ~~s~~ `c` ***`d`*** src/a.ts', `own 1● {B b} {I i} {S s} {C c} {BIC d} ${A_LINK}`],
    ['**[a page](https://example.com/a)** and *`setup.exe`*', `own 1● <BU \u00A0${WEB}a page\u00A0 -> ${PAGE}> and !I ${FILE}setup.exe!`],
    ['# The `c` of src/a.ts and `setup.exe`', `own 1● {BIU The }{BIUC c}{BIU  of }<BIU \u00A0${FILE}src/a.ts\u00A0 -> ${A}>{BIU  and }!BI ${FILE}setup.exe!`],
    ['### `c` src/a.ts', `own 1● {BC c}{B  }<BU \u00A0${FILE}src/a.ts\u00A0 -> ${A}>`],
    // One link over a label of several styles, and over two lines, as a `Link` takes no line break.
    [`[a **b**\nc](${PAGE})`, `own 1● <\u00A0${WEB}a  -> ${PAGE}><BU b -> ${PAGE}>\n<c\u00A0 -> ${PAGE}>`],
    // A link the mod leaves as Claude wrote it has the look, and no icon.
    ['[x](#top)', 'own 1● <\u00A0x\u00A0 -> #top>'],
    ['a  \nsrc/a.ts', `own 1● a\n${A_LINK}`],
  ] as const) {
    expect(await drawn($, wrote)).toEqual([parts])
  }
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
  const whole = `One.\n\n## See src/a.ts\n[a page](${PAGE}) and \`setup.exe\`\n\n| a | b |\n|---|---|\n| src/a.ts | \`x\` |\n\n**src/a.ts** end\n\n\`\`\`ts\nsrc/a.ts\n\`\`\`\n`
  const reply = await $.ui.mount(REPLY(''))

  // The words the screen shows, less the icons, the blanks at a fill's ends and Claude Code's marks: none lost, none twice.
  const words = (text: string) => text.replace(/\[([^\]]*)\]\([^)\s]*\)/g, '$1').replace(/[\s\u00A0\p{Co}`*#|-]+/gu, '')
  for (let length = 0; length <= whole.length; length++) {
    const wrote = whole.slice(0, length)
    await reply.redraw(REPLY(wrote).props)
    const shown = partsOf(await reply.drawn()).map(part => part.replace(/^(?:next|later next|md \d|own \d●?) /, '').replace(/<(?:[BIUS]+ )?([^<>]*?) -> [^<>]*>/g, '$1').replace(/!([^!]*)!/g, '$1').replace(/\{[BIUSC]+ ([^{}]*)\}/g, '$1'))
    expect(words(shown.join(''))).toBe(words(wrote))
  }

  await reply.unmount()
})

test('a reply of 200 lines with 40 links is drawn fast, and again at once', LONG, async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)
  const lines = Array.from({ length: 200 }, (_, i) => (i % 5 === 4 ? '' : i % 5 === 0 ? `Line ${i} has [link ${i}](${PAGE}/${i}) in it, **bold** words and \`code\`` : `line ${i} of the paragraph goes on with *words* in it`))
  const timed = async () => {
    const begin = performance.now()
    const ui = await $.ui.mount(REPLY(lines.join('\n')))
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
})
