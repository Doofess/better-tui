// Links and files in Claude's replies (Doofess/better-tui#65): the Markdown the mod hands on in place of a reply's own,
// where a link or a file that opens has an icon and the blue of a link, and everything else is as Claude wrote it. It is read
// off replies Claude Code draws the whole of; what the mod draws of any other itself is drawn.test.tsx's.
import { expect, test } from 'claude-code/testing'

import { conversations, copy, CWD, engine, faked, HOME, IN_VSCODE, laidOut, measure, type Raise, REPLY, start, WHOLE_REPLY } from './engine'

/** The web's icon as a link's label holds it: with its one blank, U+00A0, so that no line ends between it and the text. */
const WEB = '\u{F08E}\u00A0'

/** The Markdown Claude Code draws in place of `text`. */
const drawn = async ($: Raise, text: string, requestId = 'r1') => {
  const ui = await $.ui.mount(WHOLE_REPLY(text, { requestId }))
  const said = (await ui.find({ type: 'Text' }))?.text
  await ui.unmount()
  return said
}

const ISSUE = 'https://github.com/Doofess/better-tui/issues/55'
const PAGE = 'https://code.claude.com/docs/en/agent-sdk/hooks.md'
/** `PAGE` as a link under its short address. */
const SHORT_PAGE = `[${WEB}code.claude.com/…/hooks.md](${PAGE})`

test('a web link shows its label alone after the web icon, in the link', async ($, on) => {
  engine(on)
  await start($)
  await laidOut($, 1)

  for (const [wrote, shown] of [
    [`Fixed in [#55](${ISSUE}).`, `Fixed in [${WEB}#55](${ISSUE}).`],
    // What the link holds past its label stays as written: a title, blanks, an address in angle brackets.
    [`[a page]( ${PAGE} "Hooks (all)" )`, `[${WEB}a page]( ${PAGE} "Hooks (all)" )`],
    [`[a page](<${PAGE}> 'x')`, `[${WEB}a page](<${PAGE}> 'x')`],
    ['[Bar](https://en.wikipedia.org/wiki/Bar_(unit)), a unit', `[${WEB}Bar](https://en.wikipedia.org/wiki/Bar_(unit)), a unit`],
    // The label's own marks stay, but its backticks, which would take the link's blue.
    [`[**bold** and [x] y](${PAGE})`, `[${WEB}**bold** and [x] y](${PAGE})`],
    [`[the \`on_tool*\` hook](${PAGE})`, `[${WEB}the on\\_tool\\* hook](${PAGE})`],
    [`[two\nlines](${PAGE})`, `[${WEB}two\nlines](${PAGE})`],
    // Every place text stands in.
    [`# [a](${PAGE})\n- [b](${PAGE})\n  1. **[c](${PAGE})**\n> [d](${PAGE})`, `# [${WEB}a](${PAGE})\n- [${WEB}b](${PAGE})\n  1. **[${WEB}c](${PAGE})**\n> [${WEB}d](${PAGE})`],
    [`| a | b |\n|---|---|\n| [c](${PAGE}) | \`x\` |`, `| a | b |\n|---|---|\n| [${WEB}c](${PAGE}) | \`x\` |`],
  ] as const) {
    expect(await drawn($, wrote)).toBe(shown)
  }
})

test('a bare address is a link under its short address after the web icon, and one alone in backticks under the whole of it', async ($, on) => {
  engine(on)
  await start($)
  await laidOut($, 1)
  const issue = `[${WEB}better-tui#55](${ISSUE})`

  for (const [wrote, shown] of [
    [`See ${ISSUE}`, `See ${issue}`],
    [`See <${ISSUE}>.`, `See ${issue}.`],
    // What ends the sentence, or wraps the address, is no part of it.
    [`See ${ISSUE}, then (${PAGE}).`, `See ${issue}, then (${SHORT_PAGE}).`],
    [`**${ISSUE}**: _${PAGE}_!`, `**${issue}**: _${SHORT_PAGE}_!`],
    [`"${PAGE}"; [${PAGE}]`, `"${SHORT_PAGE}"; [${SHORT_PAGE}]`],
    ['https://en.wikipedia.org/wiki/Bar_(unit) (https://en.wikipedia.org/wiki/Bar)', `[${WEB}en.wikipedia.org/wiki/Bar\\_(unit)](https://en.wikipedia.org/wiki/Bar_(unit)) ([${WEB}en.wikipedia.org/wiki/Bar](https://en.wikipedia.org/wiki/Bar))`],
    ['http://localhost:3000/a_b', `[${WEB}http://localhost:3000/a\\_b](http://localhost:3000/a_b)`],
    // In backticks it may be there to be copied.
    [`Open \`${PAGE}\`.`, `Open [${WEB}${PAGE}](${PAGE}).`],
    ['`https://x.com/a_b?c=d&e=~f`', `[${WEB}https://x.com/a\\_b?c=d\\&e=\\~f](https://x.com/a_b?c=d&e=~f)`],
    // A label that is its own address, with or without what a short address leaves out.
    [`[${PAGE}](${PAGE})`, SHORT_PAGE],
    [`[\`${PAGE}\`](${PAGE} "t")`, `[${WEB}code.claude.com/…/hooks.md](${PAGE} "t")`],
    [`[code.claude.com/docs/en/agent-sdk/hooks.md](${PAGE})`, SHORT_PAGE],
    ['[https://www.x.com](https://x.com/)', `[${WEB}x.com/](https://x.com/)`],
    // A site's name that is the link's own is a label like any other.
    [`[claude.com](https://claude.com/docs)`, `[${WEB}claude.com](https://claude.com/docs)`],
    // A file's name is no site's.
    ['[README.md](https://github.com/a/b/blob/main/README.md)', `[${WEB}README.md](https://github.com/a/b/blob/main/README.md)`],
    [`| ${ISSUE} | b |\n| - | :-: |\n| ${PAGE}| ${PAGE}<br>c |`, `| ${issue} | b |\n| - | :-: |\n| ${SHORT_PAGE}| ${SHORT_PAGE}<br>c |`],
  ] as const) {
    expect(await drawn($, wrote)).toBe(shown)
  }
})

test("a GitLab issue or merge request has GitLab's own short form in a sentence, a list, a table and as its own label", async ($, on) => {
  engine(on)
  await start($)
  await laidOut($, 1)
  const [issue, item, merge] = ['https://gitlab.com/group/tool/-/issues/12', 'https://gitlab.com/group/tool/-/work_items/12', 'https://gitlab.com/group/sub/tool/-/merge_requests/12']

  for (const [address, short] of [
    [issue, 'tool#12'],
    [item, 'tool#12'],
    [merge, 'tool!12'],
    [`${merge}#note_345`, 'tool!12'],
  ] as const) {
    const link = `[${WEB}${short}](${address})`

    for (const [wrote, shown] of [
      [`Fixed in ${address}, see <${address}>!`, `Fixed in ${link}, see ${link}!`],
      [`- ${address}\n- **${address}**`, `- ${link}\n- **${link}**`],
      [`| a | b |\n|---|---|\n| ${address} | c |`, `| a | b |\n|---|---|\n| ${link} | c |`],
      [`[${address}](${address})`, link],
      // As for any other: whole in backticks, and a label of its own stays.
      [`\`${address}\``, `[${WEB}${address.replace(/_/g, '\\_')}](${address})`],
      [`[the fix](${address})`, `[${WEB}the fix](${address})`],
    ] as const) {
      expect(await drawn($, wrote)).toBe(shown)
    }
  }
})

/** An issue on a GitLab server of one's own, and how a reply shows it where the session's remote is on another host. */
const OWN_ISSUE = 'https://gitlab.example.org/a/b/-/issues/1'
const OWN_WHOLE = `[${WEB}gitlab.example.org/a/b/-/issues/1](${OWN_ISSUE})`
const OWN_SHORT = `[${WEB}b#1](${OWN_ISSUE})`

for (const [remote, shown] of [
  ['https://gitlab.example.org/x/y.git', OWN_SHORT],
  ['git@gitlab.example.org:x/y.git', OWN_SHORT],
  // An ssh address's port is not the web's.
  ['ssh://git@gitlab.example.org:2222/x/y.git', OWN_SHORT],
  // Its web pages are on that port, so this address is another server's.
  ['https://gitlab.example.org:8443/x/y.git', OWN_WHOLE],
  // A name of the user's own, from their ssh settings; other servers; none.
  ['git@gitlab-work:x/y.git', OWN_WHOLE],
  ['https://gitlab.com/x/y.git', OWN_WHOLE],
  ['https://gitlab.example.com/x/y.git', OWN_WHOLE],
  ['https://github.com/x/y.git', OWN_WHOLE],
  [null, OWN_WHOLE],
] as const) {
  test(`with the remote ${remote} an address on gitlab.example.org is drawn ${shown === OWN_SHORT ? 'short' : 'with its host'}`, async ($, on) => {
    engine(on, { vcs: () => copy(remote) })
    await start($)
    await laidOut($, 1)
    expect(await drawn($, `See ${OWN_ISSUE}.`)).toBe(`See ${shown}.`)
    expect(await drawn($, `[${OWN_ISSUE}](${OWN_ISSUE})`)).toBe(shown)
  })
}

test("a reply on screen gets its short addresses once the session's own GitLab is known, and keeps them when a shell moves into another repo and as a new conversation begins", async ($, on) => {
  let cwd = CWD
  let asked = ''
  let remote = 'https://github.com/x/y.git'
  // A shell's `cd` moves `$.session.cwd()` and leaves `$.session.root()` (d.ts 2.1.358, 3892-3906).
  on('*', (_, e, next) => {
    if (next.is('vcs.detect', e)) {
      asked = faked(e.path)
    }

    return next.is('session.cwd', e) ? ({ value: cwd } as never) : next(e as never)
  })
  const { next } = conversations(on)
  // A repo in the session's folder, on another host.
  engine(on, { vcs: () => copy(asked === CWD ? remote : 'https://github.com/x/lib.git') })
  await start($)
  await laidOut($, 1)
  const reply = await $.ui.mount(WHOLE_REPLY(OWN_ISSUE))
  const said = async () => (await reply.find({ type: 'Text' }))?.text
  expect(await said()).toBe(OWN_WHOLE)
  remote = 'git@gitlab.example.org:x/y.git'
  await measure($)
  expect(await said()).toBe(OWN_SHORT)

  cwd = `${CWD}/vendor/lib`
  await measure($)
  expect(await said()).toBe(OWN_SHORT)
  await reply.unmount()

  await next($, 'clear')
  expect(await drawn($, OWN_ISSUE)).toBe(OWN_SHORT)
})

test('a link whose label is another address, and an address a short address could hide something of, stay as written', async ($, on) => {
  engine(on)
  await start($)
  await laidOut($, 1)

  for (const wrote of [
    `[https://claude.com](https://evil.example/)`,
    `[claude.com](https://evil.example/)`,
    `[www.claude.com/a](https://evil.example/)`,
    `[github.com/Doofess](https://evil.example/)`,
    // A part of a longer word, a pattern, two addresses in one, and one longer than a link takes.
    'git+https://github.com/a/b.git',
    'BASE=https://x.com/a',
    'https://x.com/{id}/a',
    'https://x.com/<id>/a',
    '`https://x.com/{id}`',
    '`GET https://x.com/a`',
    'https://x.com/a,https://x.com/b',
    `https://x.com/${'a'.repeat(2100)}`,
    `[a](https://x.com/${'a'.repeat(2100)})`,
    'https://x.com/a|b `x`https://x.com/a',
    // An address Claude Code reads on to the next blank.
    `https://x.com/[a](${PAGE}) https://x.com/a!\`${PAGE}\` https://x.com/a<${PAGE}>`,
    // The emphasis would end elsewhere.
    '**https://x.com/a**b',
    // Other schemes.
    'ftp://x.com/a <mailto:a@b.com> [a](mailto:a@b.com) <a@b.com>',
  ]) {
    expect(await drawn($, wrote)).toBe(wrote)
  }
})

/** The files the replies name: `CWD`'s, but for one on another drive and one in the home folder. */
const FILES = Object.fromEntries(
  [
    ...['plugin/hooks/bar.ts', 'bar.ts', 'docs/manual.md', 'docs/LICENSE', 'LICENSE', '__init__.pyi', 'pkg/__init__.pyi', 'pages/[id].tsx', 'a_b/c_d.ts', '.claude/x.json', 'a&b/~c.ts', 'my notes/plan.md', "my notes/Claude's plan.md", 'my notes/__a__ [b] & ~d~.md', '.gitignore', 'Makefile', '(app)/page.tsx', '[id](modal)/page.tsx', 'notes', 'notes(1)', 'C#/a.cs'].map(path => `${CWD}/${path}`),
    'D:/other/b.rs',
    `${HOME}/notes/n.md`,
  ].map(path => [path, 'x']),
)

/** The file's icon in a link's label. */
const FILE = '\u{F15C}\u00A0'
const BAR = 'file:///C:/dev/claude-setup/plugin/hooks/bar.ts'
/** A link to `BAR` under the text `shown`. */
const bar = (shown: string) => `[${FILE}${shown}](${BAR})`

test('a file that is there, bare or alone in backticks, is a link under its path and line after the file icon', async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)

  for (const [wrote, shown] of [
    ['The change is in plugin/hooks/bar.ts:42.', `The change is in ${bar('plugin/hooks/bar.ts:42')}.`],
    ['The change is in `plugin/hooks/bar.ts:42`.', `The change is in ${bar('plugin/hooks/bar.ts:42')}.`],
    // Each way to name a line; a page's own reads as a line's.
    ['plugin/hooks/bar.ts:12:5 plugin/hooks/bar.ts(12,5) `plugin/hooks/bar.ts#L12` plugin/hooks/bar.ts#L12', `${bar('plugin/hooks/bar.ts:12:5')} ${bar('plugin/hooks/bar.ts(12,5)')} ${bar('plugin/hooks/bar.ts:12')} ${bar('plugin/hooks/bar.ts:12')}`],
    // What wraps the path, or ends the sentence, is no part of it.
    ['("plugin/hooks/bar.ts:3"), [plugin/hooks/bar.ts]; **plugin/hooks/bar.ts**: _plugin/hooks/bar.ts_', `("${bar('plugin/hooks/bar.ts:3')}"), [${bar('plugin/hooks/bar.ts')}]; **${bar('plugin/hooks/bar.ts')}**: _${bar('plugin/hooks/bar.ts')}_`],
    ['**`plugin/hooks/bar.ts`**, (`plugin/hooks/bar.ts`:42)', `**${bar('plugin/hooks/bar.ts')}**, (${bar('plugin/hooks/bar.ts')}:42)`],
    // As Windows writes it, and from another folder or the home folder.
    ['`plugin\\hooks\\bar.ts` and plugin\\hooks\\bar.ts', `${bar('plugin\\\\hooks\\\\bar.ts')} and ${bar('plugin\\\\hooks\\\\bar.ts')}`],
    ['C:\\dev\\claude-setup\\.claude\\x.json', `[${FILE}C:\\\\dev\\\\claude-setup\\\\.claude\\\\x.json](file:///C:/dev/claude-setup/.claude/x.json)`],
    ['`D:/other/b.rs` ~/notes/n.md', `[${FILE}D:/other/b.rs](file:///D:/other/b.rs) [${FILE}\\~/notes/n.md](file:///C:/Users/me/notes/n.md)`],
    // A name with characters Markdown reads comes out as written.
    ['`__init__.pyi` pkg/__init__.pyi', `[${FILE}\\_\\_init\\_\\_.pyi](file:///C:/dev/claude-setup/__init__.pyi) [${FILE}pkg/\\_\\_init\\_\\_.pyi](file:///C:/dev/claude-setup/pkg/__init__.pyi)`],
    ['`pages/[id].tsx` a_b/c_d.ts `a&b/~c.ts`', `[${FILE}pages/\\[id\\].tsx](file:///C:/dev/claude-setup/pages/%5Bid%5D.tsx) [${FILE}a\\_b/c\\_d.ts](file:///C:/dev/claude-setup/a_b/c_d.ts) [${FILE}a\\&b/\\~c.ts](file:///C:/dev/claude-setup/a%26b/%7Ec.ts)`],
    // Lists, quotes, headings and tables.
    ['## bar.ts\n- [ ] bar.ts\n- [x] `bar.ts`\n    - bar.ts\n\n> 1. bar.ts', '## B\n- [ ] B\n- [x] B\n    - B\n\n> 1. B'.replaceAll('B', `[${FILE}bar.ts](file:///C:/dev/claude-setup/bar.ts)`)],
    ['| File | Why |\n|:--|--:|\n| `bar.ts` | see docs/manual.md |\n|bar.ts|a \\| b|', `| File | Why |\n|:--|--:|\n| [${FILE}bar.ts](file:///C:/dev/claude-setup/bar.ts) | see [${FILE}docs/manual.md](file:///C:/dev/claude-setup/docs/manual.md) |\n|[${FILE}bar.ts](file:///C:/dev/claude-setup/bar.ts)|a \\| b|`],
  ] as const) {
    expect(await drawn($, wrote)).toBe(shown)
  }
})

/** A link to the file `path` of the session's folder, under `path` or the text `shown`, each written as Markdown reads it. */
const linked = (path: string, shown = path) =>
  `[${FILE}${shown.replace(/[\\_*[\]~&]/g, '\\$&')}](file:///C:/dev/claude-setup/${path.replace(/[ #[\]&~*'()]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)})`

test('a file alone in backticks is a link whatever its name and whatever stands around the backticks', async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)

  for (const [wrote, shown] of [
    // A name with blanks, one with no ending, one that starts with a dot.
    ['See `my notes/plan.md`, `LICENSE`, `.gitignore` and `Makefile`.', `See ${linked('my notes/plan.md')}, ${linked('LICENSE')}, ${linked('.gitignore')} and ${linked('Makefile')}.`],
    ["`my notes/Claude's plan.md` `(app)/page.tsx` `C#/a.cs`", `${linked("my notes/Claude's plan.md")} ${linked('(app)/page.tsx')} ${linked('C#/a.cs')}`],
    // Each way to name a line, and more than one, a page's own as the others are.
    ['`my notes/plan.md:12` `LICENSE:12:5` `Makefile(12,5)` `.gitignore#L12`', `${linked('my notes/plan.md', 'my notes/plan.md:12')} ${linked('LICENSE', 'LICENSE:12:5')} ${linked('Makefile', 'Makefile(12,5)')} ${linked('.gitignore', '.gitignore:12')}`],
    ['`bar.ts:12-20` `bar.ts#L12-L20` `bar.ts#L12-20`', `${linked('bar.ts', 'bar.ts:12-20')} ${linked('bar.ts', 'bar.ts:12-20')} ${linked('bar.ts', 'bar.ts:12-20')}`],
    // A name that ends as a line does, and one that only has a line after it.
    ['`notes(1)` `notes(2)`', `${linked('notes(1)')} ${linked('notes', 'notes(2)')}`],
    // What stands around the backticks stays outside.
    ['`bar.ts`? `bar.ts`! `bar.ts`’s `bar.ts`—a "`bar.ts`", **`bar.ts`**: _`bar.ts`_... `bar.ts`:42 `bar.ts`<br>`bar.ts`', 'B? B! B’s B—a "B", **B**: _B_... B:42 B<br>B'.replaceAll('B', linked('bar.ts'))],
  ] as const) {
    expect(await drawn($, wrote)).toBe(shown)
  }
})

test('a file in backticks that goes on as a longer path or word is another file, or none, and stays as written', async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)

  for (const wrote of [
    // The path starts before the backticks, or before the marks around them.
    'plugin/`bar.ts` C:/other/`bar.ts` C:\\other\\\\`bar.ts` ../`bar.ts` plugin/**`bar.ts`** **plugin/**`bar.ts`',
    'x`bar.ts` old-`bar.ts` old_`bar.ts` @`bar.ts` old.`bar.ts`',
    // It goes on after them.
    '`LICENSE`/a.md `LICENSE`\\\\a.md `LICENSE`.md **`LICENSE`**/a.md `LICENSE`.`md`',
    '`bar.ts`s `bar.ts`x `bar.ts`-old `bar.ts`_old `bar.ts`#L12 `LICENSE`(1) `bar.ts`/`LICENSE`',
  ]) {
    expect(await drawn($, wrote)).toBe(wrote)
  }
})

test('a name with characters Markdown reads, blanks among them, comes out as written in a paragraph, a list item and a table cell', async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)
  const link = `[${FILE}my notes/\\_\\_a\\_\\_ \\[b\\] \\& \\~d\\~.md](file:///C:/dev/claude-setup/my%20notes/__a__%20%5Bb%5D%20%26%20%7Ed%7E.md)`
  const wrote = (name: string) => `See ${name} and\n\n- **${name}**: a\n  1. ${name}\n\n| a | b |\n|---|---|\n| ${name} | c |\n`

  for (const name of ['`my notes/__a__ [b] & ~d~.md`', '[`__a__ [b] & ~d~.md`](my%20notes/__a__%20%5Bb%5D%20&%20~d~.md)']) {
    expect(await drawn($, wrote(name))).toBe(wrote(link))
  }

  // Brackets that would be a link of their own: a label's `\]` is read as `]` first (marked 15, run on 2026-12-27).
  expect(await drawn($, '`[id](modal)/page.tsx`')).toBe(`[${FILE}\\[id\\]\\(modal)/page.tsx](file:///C:/dev/claude-setup/%5Bid%5D%28modal%29/page.tsx)`)
})

test("a link's target names a file as text in backticks does, a blank written as %20", async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)

  for (const [wrote, shown] of [
    // Its name or path as the label, written with a blank or as the target is, in one line or two.
    ['[plan.md](my%20notes/plan.md) [my notes/plan.md](my%20notes/plan.md) [my%20notes/plan.md](my%20notes/plan.md)', 'P P P'.replaceAll('P', linked('my notes/plan.md'))],
    ['[my\nnotes/plan.md:3](<my notes/plan.md>)', linked('my notes/plan.md', 'my notes/plan.md:3')],
    ["[Claude's plan.md](my%20notes/Claude's%20plan.md) [LICENSE](LICENSE) [.gitignore](./.gitignore)", `${linked("my notes/Claude's plan.md")} ${linked('LICENSE')} ${linked('.gitignore')}`],
    // A drive's `:` encoded too.
    ['[bar.ts:3](file:///C%3A/dev/claude-setup/bar.ts#L3)', linked('bar.ts', 'bar.ts:3')],
    // Any other label alone.
    ['[the plan](my%20notes/plan.md#L3), [make](Makefile)?', `${linked('my notes/plan.md', 'the plan')}, ${linked('Makefile', 'make')}?`],
    // A range of lines, in the target or the label.
    ['[bar.ts](bar.ts#L12-L20) [bar.ts:12-20](bar.ts#L12-L20) [bar.ts](bar.ts:12-20) [bar.ts](bar.ts#L12C1-L20C5)', 'B B B B'.replaceAll('B', linked('bar.ts', 'bar.ts:12-20'))],
    // A # that is the name's own, and one before a place in the file.
    ['[a.cs](C#/a.cs) [bar.ts](bar.ts#v1.2)', `${linked('C#/a.cs')} ${linked('bar.ts')}`],
    // A name that ends as a line does, and a link with a letter after it.
    ['[`notes(1)`](notes(1)) [bar.ts](bar.ts)s', `${linked('notes(1)')} ${linked('bar.ts')}s`],
  ] as const) {
    expect(await drawn($, wrote)).toBe(shown)
  }
})

test('a link to a network folder or a device is never looked up and loses its link, its text left as inline code; one of another scheme or to a folder stays', async ($, on) => {
  const calls: string[] = []
  engine(on, { files: FILES, calls })
  await start($)
  await laidOut($, 1)
  calls.length = 0

  for (const target of ['//server/share/a.ts', '\\\\\\\\server\\share\\a.ts', '%5C%5Cserver%5Cshare%5Ca.ts', 'file://server/share/a.ts', 'file:////server/share/a.ts', '//server/share/a.exe', 'nul', 'COM1.log', 'file:///C:/dev/a.exe::$DATA', 'docs/setup.exe?x=1']) {
    expect([target, await drawn($, `See [the *old* one](${target}).`)]).toEqual([target, 'See `the old one`.'])
  }

  // Its own address as the label, which a terminal may make a link of, reads as its path.
  expect(await drawn($, '[file://server/share/a.ts](file://server/share/a.ts) <file://server/share/a.ts>')).toBe('`//server/share/a.ts` `//server/share/a.ts`')
  const kept = '[a](mailto:a.ts) [a](docs/) [a](a%0Ab.ts)'
  expect(await drawn($, kept)).toBe(kept)
  expect(calls).toEqual([])
})

/** The files that run or install, of the session's folder, and a script, which runs unless Windows says that an editor opens it. */
const RUNNING = Object.fromEntries(['setup.exe', 'docs/install.bat', 'my notes/new setup.msi', 'a_b/~x.cmd', 'app.js', 'run.py'].map(path => [`${CWD}/${path}`, 'x']))

test('a file that runs or installs has the file icon and its name as inline code, and no link, wherever it stands', async ($, on) => {
  engine(on, { files: { ...FILES, ...RUNNING } })
  await start($)
  await laidOut($, 1)
  const setup = `${FILE}\`setup.exe\``

  for (const [wrote, shown] of [
    ['Run setup.exe, then `setup.exe`.', `Run ${setup}, then ${setup}.`],
    ['`docs\\install.bat:12` docs/install.bat#L3 `my notes/new setup.msi`', `${FILE}\`docs\\install.bat:12\` ${FILE}\`docs/install.bat:3\` ${FILE}\`my notes/new setup.msi\``],
    // Inline code shows a name's own marks as they are.
    ['a_b/~x.cmd', `${FILE}\`a_b/~x.cmd\``],
    ['# setup.exe\n- **setup.exe**: _`setup.exe`_\n\n> (setup.exe)\n\n| a | b |\n|---|---|\n| `setup.exe` | bar.ts |', `# ${setup}\n- **${setup}**: _${setup}_\n\n> (${setup})\n\n| a | b |\n|---|---|\n| ${setup} | ${linked('bar.ts')} |`],
    // Not there, a command, or in a fence: as written.
    ['gone.exe `gone.exe` `setup.exe /quiet`\n\n```\nsetup.exe\n```', 'gone.exe `gone.exe` `setup.exe /quiet`\n\n```\nsetup.exe\n```'],
  ] as const) {
    expect(await drawn($, wrote)).toBe(shown)
  }
})

test("Claude's own link to a file that runs loses its link: its text stays, after the file icon, with no name added", async ($, on) => {
  engine(on, { files: { ...FILES, ...RUNNING } })
  await start($)
  await laidOut($, 1)
  const mark = (shown: string) => `${FILE}\`${shown}\``

  for (const [wrote, shown] of [
    ['Get [setup.exe](setup.exe), [install.bat](docs/install.bat#L3).', `Get ${mark('setup.exe')}, ${mark('install.bat')}.`],
    [`[the installer](file:///C:/dev/claude-setup/setup.exe "Get it") [new](my%20notes/new%20setup.msi)`, `${mark('the installer')} ${mark('new')}`],
    // Each way to write the address of a file on this PC.
    ...['C:\\dev\\claude-setup\\setup.exe', '<C:\\dev\\claude-setup\\my notes\\new setup.msi>', 'file:/C:/dev/claude-setup/setup.exe', 'file://localhost/C:/dev/claude-setup/setup.exe', 'file:C:/dev/claude-setup/setup.exe', 'setup.exe#x'].map(target => [`[it](${target})`, mark('it')] as const),
    // Its text as the screen showed it: emphasis, code, a mark of its own, two lines.
    ['[**the** `docs/*.exe` _file_](setup.exe) [a\\*b\nc](setup.exe) [`x` 1 * 2](setup.exe)', `${mark('the docs/*.exe file')} ${mark('a*b c')} ${mark('x 1 * 2')}`],
    // A backtick in it, one right after it, and a table's bar.
    ['[a `` b`c `` d](setup.exe) [x](setup.exe)`y`', `${FILE}\`\`a b\`c d\`\` ${FILE}x\`y\``],
    ['| a |\n|-|\n| [a\\|b](setup.exe) |', `| a |\n|-|\n| ${FILE}a\\|b |`],
    // An address as the label, or as the link, reads as the path it is.
    ['[file:///C:/dev/claude-setup/setup.exe](setup.exe) <file:///C:/dev/claude-setup/my%20notes/new%20setup.msi>', `${mark('C:/dev/claude-setup/setup.exe')} ${mark('C:/dev/claude-setup/my notes/new setup.msi')}`],
    // No text at all.
    ['[](setup.exe)', mark('setup.exe')],
    // Where no other link is rewritten: beside a word, a bracket or a strike, with a title in two lines, an address as its text.
    ['foo**[x](setup.exe)**bar a[0][x](setup.exe) ~~a [b~~ c](setup.exe)', `foo**${mark('x')}**bar a[0]${mark('x')} ~~a ${mark('b~~ c')}`],
    ['[x](setup.exe "a\nb") [https://claude.com](setup.exe) [![logo](a.png)](setup.exe)', `${mark('x')} ${mark('https://claude.com')} ${mark('logo')}`],
    // By a definition.
    ['[x][1] [setup][] [setup] [y][2]\n\n[1]: setup.exe\n[Setup]: <docs/install.bat> "t"\n[2]: bar.ts', `${mark('x')} ${mark('setup')} ${mark('setup')} [y][2]\n\n[1]: setup.exe\n[Setup]: <docs/install.bat> "t"\n[2]: bar.ts`],
    // One that is not there may be by the time it is clicked: no icon, as there is no file to name, and no link.
    ['[the build](dist/setup.exe)', '`the build`'],
  ] as const) {
    expect([wrote, await drawn($, wrote)]).toEqual([wrote, shown])
  }
})

test("Claude's own link to a file that runs loses its link where no other text around it is changed", async ($, on) => {
  engine(on, { files: { ...FILES, ...RUNNING } })
  await start($)
  await laidOut($, 1)
  const it = `${FILE}\`it\``

  for (const [wrote, shown] of [
    // After what looks like a link and is none, a blank in its address, or after an address that code goes on.
    ['[plan](my notes/plan.md) and [it](setup.exe), bar.ts', `[plan](my notes/plan.md) and ${it}, bar.ts`],
    ['[a](foo(bar) [it][1]\n\n[1]: setup.exe', `[a](foo(bar) ${it}\n\n[1]: setup.exe`],
    ['https://x.com/`y` then [it](setup.exe)', `https://x.com/\`y\` then ${it}`],
    // In brackets, or in the label of another link.
    ['[see [it](setup.exe)] [b][1]\n\n[1]: bar.ts', `[see ${it}] [b][1]\n\n[1]: bar.ts`],
    ['[see [it](setup.exe)][1] [see [it][2]]\n\n[1]: bar.ts\n[2]: setup.exe', `[see ${it}][1] [see ${it}]\n\n[1]: bar.ts\n[2]: setup.exe`],
    ['[a [it](setup.exe) b](bar.ts) [a](https://x.com)[it](setup.exe)', `[a](bar.ts) ${it} [b](bar.ts) [${WEB}a](https://x.com)${it}`],
    ['a[0][it](setup.exe) [a][it](file:///C:/dev/claude-setup/setup.exe)', `a[0]${it} [a]${it}`],
    // An address takes it in, and an image is no link.
    ['https://x.com/[it](setup.exe) ![it](setup.exe)', 'https://x.com/[it](setup.exe) ![it](setup.exe)'],
  ] as const) {
    expect([wrote, await drawn($, wrote)]).toEqual([wrote, shown])
  }
})

// On a Mac a program may have no ending, as a folder has none: `$.fs.stat` tells them apart (d.ts 2.1.358 FsStat `kind` at 7813).
for (const platform of ['macos', 'windows', 'linux']) {
  const isMac = platform === 'macos'

  test(`on ${platform} Claude's own link to a folder stays as written, and one to what may be a program ${isMac ? 'loses its link, a bundle and a file with no ending among them' : 'loses it as before'}`, async ($, on) => {
    engine(on, { files: { [`${CWD}/src/a.ts`]: 'x', [`${CWD}/three.js/a.ts`]: 'x', [`${CWD}/Tool.app/Contents/Info.plist`]: 'x', [`${CWD}/tool`]: 'x' }, platform: () => platform })
    await start($)
    await laidOut($, 1)
    // Which icons are drawn differs by system: the file's is read off what runs on each.
    const icon = ((await drawn($, '[x](Tool.app)')) ?? '').replace('`x`', '')
    const src = 'file:///C:/dev/claude-setup/src'

    for (const wrote of ['[src](src)', `[the code](${src}) <${src}>, ${src}`, '[src][1] [src]\n\n[1]: src\n[src]: ./src', '[docs](src/) and [src](src), then bar.ts']) {
      expect([wrote, await drawn($, wrote)]).toEqual([wrote, wrote])
    }

    for (const [wrote, onMac, elsewhere] of [
      // A file that may be a program, a folder that opens as one.
      ['[the tool](tool)', `${icon}\`the tool\``, `[${icon}the tool](file:///C:/dev/claude-setup/tool)`],
      ['[the app](Tool.app)', `${icon}\`the app\``, `${icon}\`the app\``],
      // A folder with a script's name; what is not there, or has more after it, may be anything.
      ['[three](three.js)', '[three](three.js)', '[three](three.js)'],
      ['[it](gone)', '`it`', '[it](gone)'],
      ['[it](src?x=1)', '`it`', '[it](src?x=1)'],
      ['[it](src/run.exe?x=1)', '`it`', '`it`'],
    ] as const) {
      expect([wrote, await drawn($, wrote)]).toEqual([wrote, isMac ? onMac : elsewhere])
    }

    // Past the 200 files one reply asks for, nothing is known.
    const names = Array.from({ length: 200 }, (_, i) => `x/f${i}.ts`).join(' ')
    expect(await drawn($, `${names} [src](src)`)).toBe(`${names} ${isMac ? '`src`' : '[src](src)'}`)
  })
}

/** Each reply of `cases` and what is drawn of it, beside the files of `FILES`, `RUNNING` and `more`. */
const expectDrawn = async ($: Raise, on: Parameters<typeof engine>[0], cases: readonly (readonly [string, string])[], more: string[] = [], platform = 'windows') => {
  engine(on, { files: { ...FILES, ...RUNNING, ...Object.fromEntries(more.map(path => [`${CWD}/${path}`, 'x'])) }, platform: () => platform, env: { BETTER_TUI_NERD_FONT: '1' } })
  await start($)
  await laidOut($, 1)

  for (const [wrote, shown] of cases) {
    expect([wrote, await drawn($, wrote)]).toEqual([wrote, shown])
  }
}

test('an escaped ! before a link makes no image of it, and one behind an escaped backslash does', ($, on) =>
  expectDrawn($, on, [
    ['Done\\![x](setup.exe)', `Done\\!${FILE}\`x\``],
    ['Done\\\\![x](setup.exe)', 'Done\\\\![x](setup.exe)'],
    ['Done\\\\\\![x](https://x.com)', `Done\\\\\\![${WEB}x](https://x.com)`],
  ]))

test('a link by a name goes by its definition, never by one in code or in a paragraph', ($, on) => {
  const running = '[docs]: setup.exe'
  const viewed = '[docs]: bar.ts'

  return expectDrawn(
    $,
    on,
    [
      ['```\nA\n```', '\n\n'],
      ['~~~\n\nA\n~~~', '\n'],
      ['text\n\n    A', '\n\n'],
      ['a `b\nA\nc` d', '\n\n'],
      ['<pre>\nA\n</pre>', '\n\n'],
    ]
      .flatMap(([code = '', gap = '']): [string, string][] => [
        [`${code.replace('A', viewed)}${gap}See [docs].\n\n${running}`, `${code.replace('A', viewed)}${gap}See ${FILE}\`docs\`.\n\n${running}`],
        [`${code.replace('A', running)}${gap}See [docs].\n\n${viewed}`, `${code.replace('A', running)}${gap}See [docs].\n\n${viewed}`],
      ])
      .concat([
        // In a paragraph it is text, whose files are drawn as any other's.
        [`a\n${viewed}\n\nSee [docs].\n\n${running}`, `a\n${FILE}\`docs\`: ${linked('bar.ts')}\n\nSee ${FILE}\`docs\`.\n\n${running}`],
        // Where it is not sure what is code, one that may be a definition counts beside the first sure one.
        [`See [docs].\n\n- \`\`\`\nx\n\`\`\`\n\n${running}`, `See ${FILE}\`docs\`.\n\n- \`\`\`\nx\n\`\`\`\n\n${running}`],
        [`See [docs].\n\n- a\n  > ${running}\n\n${viewed}`, `See ${FILE}\`docs\`.\n\n- a\n  > ${running}\n\n${viewed}`],
        // The first of a name counts, and one stands in a quote too, its address in the next line.
        [`${viewed}\n${running}\n\nSee [docs].`, `${viewed}\n${running}\n\nSee [docs].`],
        ['> See [docs].\n>\n> [docs]:\n> setup.exe', `> See ${FILE}\`docs\`.\n>\n> [docs]:\n> setup.exe`],
      ])
      .concat(
        // One that alone would keep its link, a site or a folder, keeps none where another that runs may count.
        ['example.com', 'old.exe'].map((first): [string, string] => {
          const rest = `\n\n- \`\`\`\nx\n\`\`\`\n\n[docs]: ${first}\n\n${running}`
          return [`See [docs].${rest}`, `See ${FILE}\`docs\`.${rest}`]
        }),
      ),
    ['old.exe/a.ts'],
  )
})

test('what goes on after its first word is no definition, but text', ($, on) =>
  expectDrawn(
    $,
    on,
    [
      ['As shown in [1], it scales[^1].\n\n[1]: Smith et al. 2020, page 4\n[^1]: Only on macOS so far.', 'As shown in [1], it scales[^1].\n\n[1]: Smith et al. 2020, page 4\n[^1]: Only on macOS so far.'],
      ['It works[^1].\n\n[^1]: Get [it](setup.exe) first.', `It works[^1].\n\n[^1]: Get ${FILE}\`it\` first.`],
      // With a title, or right before other text, it is one.
      ['[1]: setup.exe "Get it"\nThen [it](docs/install.bat), [1].', `[1]: setup.exe "Get it"\nThen ${FILE}\`it\`, ${FILE}\`1\`.`],
      ["[1]: setup.exe\n  'two\nlines'\n\n[1]", `[1]: setup.exe\n  'two\nlines'\n\n${FILE}\`1\``],
      ['Get it[^1].\n\n[^1]: setup.exe', `Get it${FILE}\`^1\`.\n\n[^1]: setup.exe`],
    ],
    [],
    'macos',
  ))

test('brackets with no target after them are a link by their own name', ($, on) =>
  expectDrawn($, on, [
    ['Use [installer](run as admin).\n\n[installer]: setup.exe', `Use ${FILE}\`installer\`(run as admin).\n\n[installer]: setup.exe`],
    ['Use [0][installer](run as admin).\n\n[installer]: setup.exe', `Use ${FILE}\`0\`(run as admin).\n\n[installer]: setup.exe`],
    // The name counts before a target after it, but only where it is defined.
    ['Use [0][installer](bar.ts).\n\n[installer]: setup.exe', `Use ${FILE}\`0\`(bar.ts).\n\n[installer]: setup.exe`],
    ['Use a[0][x](setup.exe).\n\n[installer]: setup.exe', `Use a[0]${FILE}\`x\`.\n\n[installer]: setup.exe`],
  ]))

test('the address of a file that runs reads as its path beside other words too, in the label of its link and in inline code', ($, on) => {
  const at = 'file:///C:/dev/claude-setup'

  return expectDrawn($, on, [
    [`[Open ${at}/setup.exe now](setup.exe)`, `${FILE}\`Open C:/dev/claude-setup/setup.exe now\``],
    [`Run \`msiexec /i ${at}/my%20notes/new%20setup.msi /q\` or \`\`a\`b ${at}/x%60y%7Cz.exe\`\``, 'Run `msiexec /i C:/dev/claude-setup/my notes/new setup.msi /q` or ``a`b C:/dev/claude-setup/x%60y%7Cz.exe``'],
    [`[${at}/bar.ts and ${at}/setup.exe](setup.exe) \`${at}/setup.exe\`/\`${at}/gone.exe\``, `${FILE}\`C:/dev/claude-setup/bar.ts and C:/dev/claude-setup/setup.exe\` ${FILE}\`C:/dev/claude-setup/setup.exe\`/\`C:/dev/claude-setup/gone.exe\``],
    // Where the text around it stays as written, or in brackets of a reply with definitions.
    [`[plan](my notes/plan.md) and ${at}/setup.exe`, `[plan](my notes/plan.md) and ${FILE}\`C:/dev/claude-setup/setup.exe\``],
    [`[see ${at}/setup.exe] [r]\n\n[r]: bar.ts`, `[see ${FILE}\`C:/dev/claude-setup/setup.exe\`] [r]\n\n[r]: bar.ts`],
    // A file to view, another link's label and address, and fenced code stay as written.
    [`\`type ${at}/bar.ts\``, `\`type ${at}/bar.ts\``],
    [`[see ${at}/setup.exe](https://x.com) https://x.com/?u=${at}/setup.exe`, `[${WEB}see ${at}/setup.exe](https://x.com) [${WEB}x.com](https://x.com/?u=${at}/setup.exe)`],
    [`\`\`\`\nmsiexec /i ${at}/setup.exe\n\`\`\``, `\`\`\`\nmsiexec /i ${at}/setup.exe\n\`\`\``],
  ])
})

test("a link to a site with no https:// stays as written though .com runs, unless a file of that name is there", ($, on) => {
  const sites = '[our site](www.example.com) [x](example.com) [x](example.com:8080/a.exe?b=c#d) [x][1]\n\n[1]: www.example.com'
  // Past the 200 files one reply asks for, nothing is known.
  const names = Array.from({ length: 200 }, (_, i) => `x/f${i}.ts`).join(' ')

  return expectDrawn(
    $,
    on,
    [
      [sites, sites],
      ['[x](there.com) [x](www.there.com/setup.exe)', `${FILE}\`x\` ${FILE}\`x\``],
      ['[x](there.com?a=b) [x](there.com:12) [x](example.com/../setup.exe)', `${FILE}\`x\` ${FILE}\`x\` ${FILE}\`x\``],
      [`${names} [x](example.com)`, `${names} \`x\``],
      // What only looks so: another folder, a program, a hidden part of one.
      ['[x](my.folder/gone.exe) [x](www.setup.exe) [x](./example.com) [x](example.com/a.exe::$DATA)', '`x` `x` `x` `x`'],
    ],
    ['there.com', 'www.there.com/setup.exe'],
  )
})

test('a link to a place in a document is a link though the place ends as a script does, unless a file of that whole name is there', async ($, on) => {
  await expectDrawn(
    $,
    on,
    [
      ['[the guide](docs/manual.md#install.sh)', linked('docs/manual.md', 'the guide')],
      ['[w](whole.md#run.sh) [g](gone.md#run.sh)', `${FILE}\`w\` \`g\``],
      ['[a](#install.sh) [the guide][1]\n\n[1]: docs/manual.md#install.sh', '[a](#install.sh) [the guide][1]\n\n[1]: docs/manual.md#install.sh'],
    ],
    ['whole.md', 'whole.md#run.sh'],
  )
})

test('on a Mac a place in a document has no ending and its link stays', ($, on) => expectDrawn($, on, [['[the guide](docs/manual.md#setup/config)', linked('docs/manual.md', 'the guide')]], [], 'macos'))

const AT = 'file:///C:/dev/claude-setup'

test('a link in the label of a link to a site, a folder or a place in a document loses its own link where its file runs', async ($, on) => {
  await expectDrawn($, on, [
    [`[[x](setup.exe)](example.com) [[x](${AT}/setup.exe)](docs/manual.md#install.sh)`, `${FILE}\`x\` ${FILE}\`x\``],
    // What else its label says leads on, and is text where the site is a file that runs or may be one.
    ['[get [it](setup.exe) now](example.com) [[x](gone.exe)](example.com)', `[get](example.com) ${FILE}\`it\` [now](example.com) \`x\``],
    ['[get [it](setup.exe) now](there.com) [get [it](docs/) now](there.com)', `${FILE}\`get\` ${FILE}\`it\` \`now\` ${FILE}\`get\` [it](docs/) \`now\``],
    // With none that may stay it is one text.
    ['[get [it](//server/a.exe) now](//server/b.exe)', '`get it now`'],
    // A name of Claude's own is a link too.
    ['[see [docs]](example.com)\n\n[docs]: setup.exe', `${FILE}\`see [docs]\`\n\n[docs]: setup.exe`],
    ['[<run.py:3>](example.com)', `${FILE}\`run.py:3\``],
    // One to a file that opens, or an image, is no reason to take the site off.
    ['[[x](bar.ts)](example.com) [![x](a.png)](example.com)', '[[x](bar.ts)](example.com) [![x](a.png)](example.com)'],
  ], ['there.com'])
})

// A click on such a label follows the inner link, and the outer one beside it (2.1.358, observed: agent-wiki shared/notes/
// claude-code/2026-12-30-known-link-faults-in-claude-code-2.1.358.md, section 3).
test("of a link in another's label the one to a file that runs goes and the other leads where it led, over its own text alone", async ($, on) => {
  await expectDrawn($, on, [
    // The outer one leads nowhere from the inner one's text.
    ['[[x](setup.exe)](bar.ts) [[x](setup.exe)](docs) [[x](setup.exe)](https://x.com/a "t")', `${FILE}\`x\` ${FILE}\`x\` ${FILE}\`x\``],
    ['[![i](bar.ts) [x](setup.exe)](bar.ts)', `[![i](bar.ts)](bar.ts) ${FILE}\`x\``],
    ['[**a**, [x](setup.exe)b [y](gone.exe)\nc](https://x.com)', `[**a**,](https://x.com) ${FILE}\`x\`[b](https://x.com) \`y\`\n[c](https://x.com)`],
    // In a quote in a list, whose later lines are read twice.
    ['- > b\n  > [a [x](setup.exe)](https://x.com)', `- > b\n  > [a](https://x.com) ${FILE}\`x\``],
    // With nothing between them.
    ['[a[bar.ts](bar.ts)[y](setup.exe)b](https://x.com)', `[a](https://x.com)${linked('bar.ts')}${FILE}\`y\`[b](https://x.com)`],
    // What runs in what is left of its label is no link there either.
    [`[<run.py:3> [x](setup.exe) ${AT}/setup.exe](https://x.com)`, `${FILE}\`run.py:3\` ${FILE}\`x\` [${FILE}\`C:/dev/claude-setup/setup.exe\`](https://x.com)`],
    // The inner one stays, with its icon.
    ['[[x](bar.ts)](setup.exe) [[x](https://x.com/a)](gone.exe) [[x](gone.ts)](setup.exe)', `${linked('bar.ts', 'x')} [${WEB}x](https://x.com/a) [x](gone.ts)`],
    ['[see [x](bar.ts), or [y](setup.exe) now](setup.exe)', `${FILE}\`see\` ${linked('bar.ts', 'x')}\`, or\` ${FILE}\`y\` \`now\``],
    // So does an address in angle brackets, and a site or a folder.
    ['[<https://x.com/a>](setup.exe) [see [x](example.com)](setup.exe) [[x](vendor.js)](setup.exe)', `<https://x.com/a> ${FILE}\`see\` [x](example.com) [x](vendor.js)`],
    // A site or a folder by whose name no file runs stays, and with it all of the link.
    ['[a [x](example.com)](bar.ts) [[x](bar.ts) [y](docs/)](example.com)', '[a [x](example.com)](bar.ts) [[x](bar.ts) [y](docs/)](example.com)'],
    // Emphasis around an inner one alone stays around it.
    ['[**[x](setup.exe)**](bar.ts)', `**${FILE}\`x\`**`],
    ['[**[x](bar.ts)**](setup.exe)', `**${linked('bar.ts', 'x')}**`],
    ['[see _[x](setup.exe)_, or ~~<https://x.com/a>~~ now](gone.exe)', `\`see\` _${FILE}\`x\`_\`, or\` ~~<https://x.com/a>~~ \`now\``],
    ['[***<run.py:3>*** a](https://x.com) [***[x](example.com)***](example.com)', `***${FILE}\`run.py:3\`*** [a](https://x.com) [***[x](example.com)***](example.com)`],
    // But not where its marks would show, or end others: beside a letter, and in emphasis around the whole link.
    ['foo[**[x](setup.exe)**](bar.ts) [**[x](setup.exe)** a](bar.ts)s [a **[x](setup.exe)**](bar.ts)s', `foo${FILE}\`x\` **${FILE}\`x\`** [a](bar.ts)s [a](bar.ts) ${FILE}\`x\`s`],
    ['**[**[x](bar.ts)**](setup.exe)** [a**[x](setup.exe)**](bar.ts)', `**[x](bar.ts)** [a**${FILE}\`x\`**](bar.ts)`],
    // With emphasis from one part of its label into the next it cannot be parted: no link of it leads to what runs.
    ['[**a [x](setup.exe) b**](bar.ts) [**a [x](bar.ts) b**](setup.exe)', `[**a ${FILE}\`x\` b**](bar.ts) ${FILE}\`a x b\``],
  ], ['vendor.js/a.ts'])
})

test('on a Mac a link in the label of a link to a folder loses its own link where its file runs', ($, on) =>
  expectDrawn(
    $,
    on,
    [
      ['[[x](setup.exe)](docs) [x](docs)', `${FILE}\`x\` [x](docs)`],
      // Where both lead to folders, or to a site, both stay.
      ['[[x](docs)](docs) [[x](example.org/x)](example.org/x)', '[[x](docs)](docs) [[x](example.org/x)](example.org/x)'],
    ],
    [],
    'macos',
  ))

test('a file that runs with a line in angle brackets is no link, and an address of another kind stays one', ($, on) =>
  expectDrawn($, on, [
    ['See <run.py:3>, <gone.exe:3> and <setup.exe:3:7>.', `See ${FILE}\`run.py:3\`, \`gone.exe:3\` and ${FILE}\`setup.exe:3:7\`.`],
    ...['<bar.ts:3> <example.com:8080> <me@setup.exe> <mailto:me@example.com> <tel:123> <vscode://file/setup.exe>'].map((kept): [string, string] => [kept, kept]),
  ]))

// Nobody has seen Claude Code draw one: it is read as any other link in a label there.
test("a file with its line in angle brackets in a link's label is said once and is no link, and the link stays over the rest", ($, on) =>
  expectDrawn($, on, [
    ['[see <run.py:3>](bar.ts) [<run.py:3>](https://x.com/a) [see <gone.exe:3>](https://x.com)', `[see](bar.ts) ${FILE}\`run.py:3\` ${FILE}\`run.py:3\` [see](https://x.com) \`gone.exe:3\``],
    ['[see <run.py:3> and `c`](https://x.com/a)', `[see](https://x.com/a) ${FILE}\`run.py:3\` [and \`c\`](https://x.com/a)`],
    ['- > [see <run.py:3>](bar.ts)', `- > [see](bar.ts) ${FILE}\`run.py:3\``],
    // Where emphasis keeps the link one, the file loses its own link in its place.
    ['[**see <run.py:3>** now](bar.ts) [**see <run.py:3>** now](https://x.com)', `[**see ${FILE}\`run.py:3\`** now](bar.ts) [**see ${FILE}\`run.py:3\`** now](https://x.com)`],
    // One that opens is a link too, and stays where the link around it goes.
    ['[see <bar.ts:3>](setup.exe) [<bar.ts:3>](https://x.com) [see <bar.ts:3>](docs/a.ts)', `${FILE}\`see\` <bar.ts:3> [<bar.ts:3>](https://x.com) [see <bar.ts:3>](docs/a.ts)`],
  ]))

// `<name:...>` is a link for any scheme (2.1.358, observed for `<run.py:3>` and `<ftp://x.com>`: agent-wiki shared/notes/claude-code/
// 2026-12-30-marked-version-and-images-in-replies-2.1.358.md, sections 1 and 3); nobody has seen Claude Code draw one of these.
test('a file that runs in angle brackets is no link whatever follows its name, and by its address in any of its spellings', ($, on) =>
  expectDrawn($, on, [
    ['<run.py:3-5> <run.py:3,5> <gone.exe:3-5> <run.py:main> <setup.exe:3#x>', `${FILE}\`run.py:3-5\` ${FILE}\`run.py:3,5\` \`gone.exe:3-5\` ${FILE}\`run.py:main\` ${FILE}\`setup.exe:3#x\``],
    ['[see <run.py:3-5>](bar.ts) [<run.py:main>](example.com)', `[see](bar.ts) ${FILE}\`run.py:3-5\` ${FILE}\`run.py:main\``],
    [`<file:/C:/dev/claude-setup/setup.exe> <file:setup.exe> <${AT}/it's.exe>`, `${FILE}\`C:/dev/claude-setup/setup.exe\` ${FILE}\`setup.exe\` ${FILE}\`C:/dev/claude-setup/it's.exe\``],
    ['[a]: <file:/C:/dev/claude-setup/setup.exe>\n[b]: <run.py:3-5>', `[a]: ${FILE}\`C:/dev/claude-setup/setup.exe\`\n[b]: ${FILE}\`run.py:3-5\``],
    ...['<bar.ts:3-5> <bar.ts:main> <example.com:foo> <com.example.reader:open> <file:bar.ts> <me@setup.exe>'].map((kept): [string, string] => [kept, kept]),
  ], ["it's.exe"]))

const EXE_IN_BRACKETS = `<${AT}/setup.exe>`

test('the address of a file that runs in angle brackets in a label is no link, and the link stays over the rest', ($, on) =>
  expectDrawn($, on, [
    [`[a ${EXE_IN_BRACKETS} b](bar.ts) [${EXE_IN_BRACKETS}](https://x.com)`, `[a](bar.ts) ${FILE}\`C:/dev/claude-setup/setup.exe\` [b](bar.ts) ${FILE}\`C:/dev/claude-setup/setup.exe\``],
    // Around it a site or another file that runs, and emphasis that keeps the link one.
    [`[${EXE_IN_BRACKETS}](example.com) [see ${EXE_IN_BRACKETS}](//server/a.exe)`, `${FILE}\`C:/dev/claude-setup/setup.exe\` \`see\` ${FILE}\`C:/dev/claude-setup/setup.exe\``],
    [`[**a ${EXE_IN_BRACKETS}** b](bar.ts)`, `[**a ${FILE}\`C:/dev/claude-setup/setup.exe\`** b](bar.ts)`],
    // Where the link leads is no text, whatever goes on after it, nor is where an image is from.
    [`[${EXE_IN_BRACKETS} b](${AT}/bar.ts)\\a.exe ![x](<run.py:3-5>)`, `${FILE}\`C:/dev/claude-setup/setup.exe\` [b](${AT}/bar.ts)\\a.exe ![x](<run.py:3-5>)`],
    [`[[x](docs/) b](${AT}/bar.ts)\\a.exe`, `[[x](docs/) b](${AT}/bar.ts)\\a.exe`],
    // In an image it is written out as it stands, and one that opens stays.
    [`![a ${EXE_IN_BRACKETS}](a.png) [see <${AT}/bar.ts>](https://x.com)`, `![a <C:/dev/claude-setup/setup.exe>](a.png) [see <${AT}/bar.ts>](https://x.com)`],
  ]))

test('a link right after another whose label is an address is a link of its own', ($, on) =>
  expectDrawn($, on, [
    ['[https://x.com/a](https://x.com/a)[x](setup.exe)', `[${WEB}x.com/a](https://x.com/a)${FILE}\`x\``],
    [`[see www.x.com](bar.ts)[x](setup.exe) [see https://x.com/a](bar.ts)${AT}/setup.exe`, `[see www.x.com](bar.ts)${FILE}\`x\` [see https://x.com/a](bar.ts)${FILE}\`C:/dev/claude-setup/setup.exe\``],
    // One in emphasis ends with it.
    ['_https://x.com/a_[x](setup.exe) *see https://x.com/a*[x](setup.exe)', `_https://x.com/a_${FILE}\`x\` *see https://x.com/a*${FILE}\`x\``],
    // A bare address goes on into the next one.
    ['https://x.com/a[b](c)[x](setup.exe)', 'https://x.com/a[b](c)[x](setup.exe)'],
  ]))

const RUNS_AT = `${AT}/setup.exe`
const SETUP = `${FILE}\`C:/dev/claude-setup/setup.exe\``

test('the address of a file that runs reads as its path in emphasis by underscores too', ($, on) =>
  expectDrawn($, on, [
    [`_${RUNS_AT}_ __${RUNS_AT}__ (_${RUNS_AT}_), *__${RUNS_AT}__*`, `_${SETUP}_ __${SETUP}__ (_${SETUP}_), *__${SETUP}__*`],
    // No emphasis, and for a terminal no address.
    [`a_${RUNS_AT}`, `a_${RUNS_AT}`],
  ]))

test('the address of a file that runs ends where a terminal ends it, at a link, a bracket or a backslash', ($, on) => {
  // Files whose names hold the brackets a terminal ends an address at.
  const whole = `${AT}/src(1)/a.ts ${AT}/pages/[id].ts ${AT}/new.exe(1).txt`

  return expectDrawn(
    $,
    on,
    [
      [`${RUNS_AT}[x](bar.ts) ${RUNS_AT}[x](setup.exe)`, `${SETUP}[x](bar.ts) ${SETUP}${FILE}\`x\``],
      // Two in a row with no icon between them, whose backticks would join.
      [`${AT}/gone.exe[x](gone.exe)`, '`C:/dev/claude-setup/gone.exe`x'],
      [`${RUNS_AT}(x) ${RUNS_AT}\\[x](bar.ts) ${RUNS_AT}[0]`, `${SETUP}(x) ${SETUP}\\[x](bar.ts) ${SETUP}[0]`],
      [`${AT}/run.py:3[](${RUNS_AT})`, `${FILE}\`C:/dev/claude-setup/run.py:3\`${SETUP}`],
      [`${AT}/bar.ts(${RUNS_AT})`, `${AT}/bar.ts(${SETUP})`],
      [`\`${RUNS_AT}[x](bar.ts)\` \`run ${RUNS_AT}(x)\``, '`C:/dev/claude-setup/setup.exe[x](bar.ts)` `run C:/dev/claude-setup/setup.exe(x)`'],
      // One whose own name holds them goes whole.
      [`${AT}/new(1).exe ${AT}/[id].exe`, '`C:/dev/claude-setup/new(1).exe` `C:/dev/claude-setup/[id].exe`'],
      [whole, whole],
      // But for one a terminal reads as another file that is there and runs.
      [`${RUNS_AT}(1).txt`, `${SETUP}(1).txt`],
    ],
    ['new.exe(1).txt', 'setup.exe(1).txt'],
  )
})

test('on a Mac the address of a file stays though what stands before a bracket in it has no ending', ($, on) => {
  const whole = `${AT}/src(1)/a.ts \`${AT}/src(1)/a.ts\` ${AT}/src(1)/gone.ts ${AT}/pages/[id]/page.tsx`
  return expectDrawn($, on, [[whole, whole], [`${AT}/LICENSE(x)`, '`C:/dev/claude-setup/LICENSE(x)`']], ['src(1)/a.ts'], 'macos')
})

test('an address that goes on as that of a file that runs where its code or emphasis ends has no scheme', ($, on) =>
  expectDrawn($, on, [
    [`\`${AT}/setup.\`exe \`${AT}/a\`.exe \`\` ${AT}/a \`\`.exe`, '`C:/dev/claude-setup/setup.`exe `C:/dev/claude-setup/a`.exe `` C:/dev/claude-setup/a ``.exe'],
    [`${AT}/\`setup.exe\` ${AT}/setup.[exe](https://x.com)`, 'C:/dev/claude-setup/`setup.exe` C:/dev/claude-setup/setup.[exe](https://x.com)'],
    [`\`${AT}/bar.ts\`, ${AT}/**bar**.ts, \`${AT}/bar.ts\` setup.exe`, `\`${AT}/bar.ts\`, ${AT}/**bar**.ts, \`${AT}/bar.ts\` ${FILE}\`setup.exe\``],
  ]))

test('in an image the address of a file that runs has no scheme, as Claude Code writes it out', ($, on) =>
  expectDrawn($, on, [
    [`![x](${RUNS_AT}) ![${RUNS_AT}](a.png "t") ![x](${AT}/my%20notes/gone.exe 't')`, "![x](C:/dev/claude-setup/setup.exe) ![C:/dev/claude-setup/setup.exe](a.png \"t\") ![x](C:/dev/claude-setup/my%20notes/gone.exe 't')"],
    [`[![i](${RUNS_AT})](bar.ts) [![i](${RUNS_AT})](https://x.com)`, '[![i](C:/dev/claude-setup/setup.exe)](bar.ts) [![i](C:/dev/claude-setup/setup.exe)](https://x.com)'],
    [`[![i](${RUNS_AT})](example.com)`, `${FILE}\`i\``],
    [`![x](${AT}/a.png) ![x](setup.exe)`, `![x](${AT}/a.png) ![x](setup.exe)`],
    ['![x](file://server/share/setup.exe)', '![x](//server/share/setup.exe)'],
  ]))

test("a definition's address of a file that runs has no scheme, as Claude Code writes the line out, and its names are no links", ($, on) => {
  const lines = ['[a]: @', '[a]:@', '[a]:@)', '- [a]: @', '> [a]: @', '[a]: <@>', '[a]:\n@', '[a]: bar.ts "@"', '[a]: @ "t"\n[b]: @']
  const bare = 'C:/dev/claude-setup/setup.exe'

  return expectDrawn($, on, [
    ...lines.map((line): [string, string] => [line.replaceAll('@', RUNS_AT), line.replaceAll('@', bare)]),
    [`[a]: ${RUNS_AT}\n\nSee [a].`, `[a]: ${bare}\n\nSee ${FILE}\`a\`.`],
    // A link or a name with a line in its address's place is a link in that text.
    [`[a]: [x](setup.exe)\n[b]: <run.py:3>\n[c]: [x](${RUNS_AT})`, `[a]: ${FILE}\`x\`\n[b]: ${FILE}\`run.py:3\`\n[c]: ${FILE}\`x\``],
    ['[a]: [x](bar.ts)\n[b]: <bar.ts:3>', '[a]: [x](bar.ts)\n[b]: <bar.ts:3>'],
    [`[a]: ${AT}/bar.ts\n[b]: https://x.com/?u=${RUNS_AT}`, `[a]: ${AT}/bar.ts\n[b]: https://x.com/?u=${RUNS_AT}`],
  ])
})

test('in a quote in a list a file that runs is no link, over two lines too, and all else stays as written', ($, on) =>
  expectDrawn($, on, [
    ['- > <run.py:3>', `- > ${FILE}\`run.py:3\``],
    ['- a\n- > [x](setup.exe) bar.ts\n- b', `- a\n- > ${FILE}\`x\` bar.ts\n- b`],
    ['- > [the\n  > page](setup.exe) b', `- > ${FILE}\`the page\` b`],
    // A line may leave the mark out.
    ['1. > [the\npage](setup.exe)', `1. > ${FILE}\`the page\``],
    [`- > a ${RUNS_AT}\n  > \`a\n  > ${RUNS_AT}\``, `- > a ${SETUP}\n  > \`a\n  > C:/dev/claude-setup/setup.exe\``],
    ['1.  see [x](setup.exe)\n    > [y](setup.exe)', `1.  see ${FILE}\`x\`\n    > ${FILE}\`y\``],
    ['- > - # [x](setup.exe)\n  >\n  > [y](setup.exe)', `- > - # ${FILE}\`x\`\n  >\n  > ${FILE}\`y\``],
    // Each paragraph of one that follows the item's own text, and the item's text after one.
    ['- a\n  - see\n    > one\n    >\n    > [x](setup.exe)\n    > - [y](setup.exe)', `- a\n  - see\n    > one\n    >\n    > ${FILE}\`x\`\n    > - ${FILE}\`y\``],
    ['- > a\n  > b\n\n    [x](setup.exe) and [the\n    page](setup.exe)', `- > a\n  > b\n\n    ${FILE}\`x\` and ${FILE}\`the page\``],
    // But not code after a quote, in the item or past the list.
    ['- > a\n  > b\n\n      [x](setup.exe)', '- > a\n  > b\n\n      [x](setup.exe)'],
    ['- a\n\n> b\n\n    [x](setup.exe)', '- a\n\n> b\n\n    [x](setup.exe)'],
    // What opens there stays, and the lines after its first are read as a quote's of their own, as before.
    ['- > see bar.ts [x](bar.ts) https://x.com\n  > bar.ts', `- > see bar.ts [x](bar.ts) https://x.com\n  > ${linked('bar.ts')}`],
    // Code there stays as written.
    ['- >     [x](setup.exe)', '- >     [x](setup.exe)'],
    ['- > ```\n  > [x](setup.exe)\n  > ```', '- > ```\n  > [x](setup.exe)\n  > ```'],
  ]))

// How Claude Code reads a fence there nobody has seen.
test('a quote in a list that opens with a fence holds text again after it, and so does the reply', ($, on) => {
  const x = `${FILE}\`x\``
  // Where its quote ends first, or the fence stands further in than its text could, some read on in code: all of it stays.
  const unsure = ['- > ```\n  > a\n\n[x](setup.exe)', '- > ```\n  a\n  > ```\n  > [x](setup.exe)', '- > ```\n> a\n> ```\n> [x](setup.exe)', '- > a ``` b\n  > [x](setup.exe)']

  return expectDrawn($, on, [
    ['- > ```\n  > a\n  > ```\n  > [x](setup.exe)', `- > \`\`\`\n  > a\n  > \`\`\`\n  > ${x}`],
    ['- > ```sh\n  > [y](setup.exe)\n  >\n  > ```\n  > a\n\n[x](setup.exe) bar.ts', `- > \`\`\`sh\n  > [y](setup.exe)\n  >\n  > \`\`\`\n  > a\n\n${x} ${linked('bar.ts')}`],
    // After the item's own text, in an item further in, in a quote around the list, and of tildes that hold a shorter one.
    ['- a\n  > ```\n  > b\n  > ```\n  > [x](setup.exe)', `- a\n  > \`\`\`\n  > b\n  > \`\`\`\n  > ${x}`],
    ['- a\n  > b\n  > ```\n  > c\n  > ```\n  > [x](setup.exe)', `- a\n  > b\n  > \`\`\`\n  > c\n  > \`\`\`\n  > ${x}`],
    ['1. a\n   - > ```\n     > b\n     > ```\n     > [x](setup.exe)', `1. a\n   - > \`\`\`\n     > b\n     > \`\`\`\n     > ${x}`],
    ['> - > ~~~~\n>   > ~~~\n>   > ~~~~\n>   > [x](setup.exe)', `> - > ~~~~\n>   > ~~~\n>   > ~~~~\n>   > ${x}`],
    ...unsure.map((kept): [string, string] => [kept, kept]),
  ])
})

test('a backslash before the address of a file that runs stays on screen, and code and links after it stay what they are', ($, on) =>
  expectDrawn($, on, [
    ['\\file://server/share/setup.exe `[x](bar.ts)`', '\\\\`//server/share/setup.exe` `[x](bar.ts)`'],
    ['\\file://server/share/setup.exe[`bar.ts`](docs)', '\\\\`//server/share/setup.exe`[`bar.ts`](docs)'],
    // One that is there has an icon before its code, and two backslashes are one on screen already.
    [`\\${RUNS_AT} \\\\file://server/share/a.exe`, `\\${SETUP} \\\\\`//server/share/a.exe\``],
  ]))

test('a web address right before that of a file that runs in angle brackets ends where it did', ($, on) =>
  expectDrawn($, on, [[`https://x.com/a<${RUNS_AT}> www.x.com/a<${AT}/gone.exe> https://x.com/a <run.py:3>`, `https://x.com/a ${SETUP} www.x.com/a \`C:/dev/claude-setup/gone.exe\` [${WEB}x.com/a](https://x.com/a) ${FILE}\`run.py:3\``]]))

test('a web address as the text of a link to a file that runs keeps every mark of its own once that link is off', ($, on) =>
  expectDrawn($, on, [
    [')[https://x.com/b_c](gone.exe)', ')`https://x.com/b_c`'],
    // Where it can be no code, as it stands beside some: an address alone is a link to itself.
    ['`a`[https://x.com/b_c](gone.exe) [see https://x.com/b_c, a_b](gone.exe)`a`', '`a`<https://x.com/b_c> see <https://x.com/b_c>, a\\_b`a`'],
    [`[https://x.com/b_c](setup.exe)\`a\``, `${FILE}<https://x.com/b_c>\`a\``],
  ]))

test('in a quote in a list a link or code over two lines stays as written, and what follows it is a link', ($, on) =>
  expectDrawn($, on, [
    ['- > [the\n  > page](https://x.com/a)', '- > [the\n  > page](https://x.com/a)'],
    ['- > see [the\n  > page](\n  > bar.ts), bar.ts\n  > https://x.com/a', `- > see [the\n  > page](\n  > bar.ts), ${linked('bar.ts')}\n  > [${WEB}x.com/a](https://x.com/a)`],
    ['- > `a\n  > https://x.com/a` bar.ts', '- > `a\n  > https://x.com/a` bar.ts'],
    // Brackets with no target are text.
    ['- > [see\n  > https://x.com/a now]', `- > [see\n  > [${WEB}x.com/a](https://x.com/a) now]`],
  ]))

// As Claude Code reads both (2.1.358, observed: agent-wiki shared/notes/claude-code/2026-12-30-known-link-faults-in-claude-code-2.1.358.md, section 3).
test('a link right after brackets is a link of its own, and one an address before it goes on into stays as written', ($, on) => {
  const defined = '[0][x](https://x.com/a), see https://x.com/b\n\n[x]: bar.ts'
  const glued = ['[https://x.com/a][1],[x](bar.ts)', '[https://x.com/a][x](https://x.com/b)', '[https://x.com/a][1],[x](bar.ts) bar.ts\n\n[2]: bar.ts', '[see www.x.com/a],[x](bar.ts)\n\n[1]: bar.ts']

  return expectDrawn($, on, [
    ['[0][x](https://x.com/a)', `[0][${WEB}x](https://x.com/a)`],
    ['a[0][x](https://x.com/a) [][x](https://x.com/a)', `a[0][${WEB}x](https://x.com/a) [][${WEB}x](https://x.com/a)`],
    ['[0][x](https://x.com/a)\n\n[1]: bar.ts', `[0][${WEB}x](https://x.com/a)\n\n[1]: bar.ts`],
    // By a name that is defined some read the brackets as one link: neither they nor what follows them is changed.
    [defined, defined.replace('https://x.com/b', `[${WEB}x.com/b](https://x.com/b)`)],
    ...glued.map((kept): [string, string] => [kept, kept]),
    ['[a][1] [x](https://x.com/a)', `[a][1] [${WEB}x](https://x.com/a)`],
  ])
})

/** The folders a Mac opens as a program, a package or a disk. */
const PACKAGES = ['app', 'pkg', 'mpkg', 'workflow', 'scptd', 'prefPane', 'saver', 'wdgt', 'sparsebundle']

test('a link to a folder that is there stays as written whatever its name, but for a package', ($, on) => {
  const kept = '[Next](vendor/next.js/) [Next](vendor/next.js) [x](old.exe/.) <file:///C:/dev/claude-setup/vendor/next.js/>'

  return expectDrawn(
    $,
    on,
    [
      [kept, kept],
      ['[x](gone.js/) [x](Tool.app/) [x](setup.exe/) [x](setup.exe/..)', `\`x\` ${FILE}\`x\` ${FILE}\`x\` \`x\``],
      ...PACKAGES.flatMap((ending): [string, string][] => [
        [`[x](Look.${ending})`, `${FILE}\`x\``],
        [`[x](Look.${ending}/)`, `${FILE}\`x\``],
      ]),
    ],
    ['vendor/next.js/a.ts', 'old.exe/a.ts', 'Tool.app/Contents/Info.plist', ...PACKAGES.map(ending => `Look.${ending}/a.ts`)],
  )
})

test('the bare address of a file that runs, or of one on another PC, which a terminal makes a link of, reads as its path', async ($, on) => {
  engine(on, { files: { ...FILES, ...RUNNING, [`${CWD}/__x__/a.exe`]: 'x' } })
  await start($)
  await laidOut($, 1)
  const at = 'file:///C:/dev/claude-setup'
  const setup = `${FILE}\`C:/dev/claude-setup/setup.exe\``

  for (const [wrote, shown] of [
    // Windows Terminal links any `https?|ftp|file` address it sees (Terminal.cpp:1432 at v1.25.3551.0), one in backticks too.
    [`Open ${at}/setup.exe, then \`${at}/setup.exe\`.`, `Open ${setup}, then ${setup}.`],
    [`(${at}/setup.exe) **${at}/setup.exe** ${at}/setup.exe's "${at}/setup.exe"!`, `(${setup}) **${setup}** ${setup}'s "${setup}"!`],
    [`${at}/my%20notes/new%20setup.msi#L3 <${at}/__x__/a.exe>`, `${FILE}\`C:/dev/claude-setup/my notes/new setup.msi:3\` ${FILE}\`C:/dev/claude-setup/__x__/a.exe\``],
    [`FILE://localhost/C:/dev/claude-setup/setup.exe ${at}/gone.exe file://server/share/a.ts \`file://a/b\``, `${setup} \`C:/dev/claude-setup/gone.exe\` \`//server/share/a.ts\` \`//a/b\``],
    // One of a file to view stays as written, and so does a word that only ends so.
    [`${at}/bar.ts \`${at}/bar.ts\` profile:///C:/setup.exe`, `${at}/bar.ts \`${at}/bar.ts\` profile:///C:/setup.exe`],
  ] as const) {
    expect([wrote, await drawn($, wrote)]).toEqual([wrote, shown])
  }
})

test("in a reply that names more files than are looked up, Claude's own link to one that runs loses its link all the same", async ($, on) => {
  engine(on, { files: { ...FILES, ...RUNNING } })
  await start($)
  await laidOut($, 1)
  const names = Array.from({ length: 200 }, (_, i) => `src/f${i}.ts`).join(' ')
  expect(await drawn($, `${names} [it](setup.exe)`)).toBe(`${names} \`it\``)
})

test("a reply's scripts are highlighted alone until Windows has answered, then those an editor opens are links", async ($, on) => {
  const asked: (readonly string[])[] = []
  const code = 'C:\\Program Files\\Microsoft VS Code\\Code.exe'
  // The lines the question prints, as links.test.tsx's `ANSWER` has them.
  const time = engine(on, { files: { ...FILES, ...RUNNING }, asked, associations: () => `.js|${code}|Microsoft.VisualStudioCode|"${code}" "%1"\r\n.py|C:\\WINDOWS\\system32\\OpenWith.exe||C:\\WINDOWS\\system32\\OpenWith.exe "%1"\r\n` })
  await start($)
  await laidOut($, 1)
  await drawn($, 'bar.ts setup.exe [x](setup.exe)')
  await time.advance(1)
  expect(asked.length).toBe(0)

  const wrote = 'app.js run.py [the app](app.js#L3)'
  const reply = await $.ui.mount(WHOLE_REPLY(wrote))
  const said = async () => (await reply.find({ type: 'Text' }))?.text
  expect(await said()).toBe(`${FILE}\`app.js\` ${FILE}\`run.py\` ${FILE}\`the app\``)
  await time.advance(1)
  expect(await said()).toBe(`${linked('app.js')} ${FILE}\`run.py\` ${linked('app.js', 'the app')}`)
  expect(asked.length).toBe(1)
  await reply.unmount()
})

test("in plain text what ends a sentence after a file, or an 's, stays outside its link", async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)

  for (const [wrote, shown] of [
    ["Is it bar.ts? It is bar.ts! And bar.ts's lines, bar.ts’s too.", "Is it <>? It is <>! And <>'s lines, <>’s too."],
    ["(bar.ts?!) bar.ts's, **bar.ts**'s “x” _bar.ts's_ **bar.ts?** (bar.ts)'s", "(<>?!) <>'s, **<>**'s “x” _<>'s_ **<>?** (<>)'s"],
    ['bar.ts:12? bar.ts(12)!', '<:12>? <(12)>!'],
  ] as const) {
    expect(await drawn($, wrote)).toBe(shown.replace(/<(.*?)>/g, (_, line) => linked('bar.ts', `bar.ts${line}`)))
  }
})

test('a reply with many code spans and no file passes on as written, and what can be no path is never looked up', async ($, on) => {
  const calls: string[] = []
  engine(on, { files: FILES, calls })
  await start($)
  await laidOut($, 1)
  calls.length = 0
  const never = ['a\nb', '*.ts', 'a > b', 'Map<string>', 'a | b', '"bar.ts"', "'bar.ts'", "git commit -m 'x'", '-p', '--fix bar.ts', 'https://', '//server/share/a.ts', '\\\\server\\share\\a.ts', 'src/', '..', 'nul', 'a.exe::$DATA', 'bar.ts:hidden']
  const none = never.map((text, i) => `${i}. \`${text}\`, then\n`).join('')
  expect(await drawn($, none)).toBe(none)
  expect(calls).toEqual([])

  const some = 'Run `npm test` or `git status`, set `x = 1`, call `f(1)`, see `plugin/hooks`, `bar.ts, LICENSE`, `cat bar.ts`, `true`.\r\n'
  expect(await drawn($, some.repeat(50))).toBe(some.repeat(50))
  expect(new Set(calls).size).toBe(calls.length)
})

test('a link to a file under a description shows its icon and the description alone, wherever text stands', async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)
  const wrote = (link: string) => `Read ${link}, *then* go.\n\n# On ${link}: a\n- [ ] ${link}\n  1. **${link}** b\n\n> ${link}\n\n| a | b |\n|:--|--:|\n| ${link} | \`x\` |\n`

  // The target's line is not shown.
  for (const target of ['plugin/hooks/bar.ts', 'plugin/hooks/bar.ts#L42', './plugin/hooks/bar.ts:42', BAR]) {
    expect(await drawn($, wrote(`[the bar's code](${target})`))).toBe(wrote(bar("the bar's code")))
  }

  // One that names no file that is there stays, with nothing before it.
  expect(await drawn($, wrote("[the bar's code](plugin/hooks/gone.ts)"))).toBe(wrote("[the bar's code](plugin/hooks/gone.ts)"))
})

test('a link to a file is drawn under its path where its label names the file, and else under the label as written', async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)

  for (const [wrote, shown] of [
    // The path as the label, or the file's name alone, with the line either names.
    ['[plugin/hooks/bar.ts:42](plugin/hooks/bar.ts#L42)', bar('plugin/hooks/bar.ts:42')],
    ['See [bar.ts](plugin/hooks/bar.ts), [hooks/bar.ts:7](plugin/hooks/bar.ts#L7-L9).', `See ${bar('plugin/hooks/bar.ts')}, ${bar('plugin/hooks/bar.ts:7')}.`],
    ['[bar.ts](plugin/hooks/bar.ts:42) [bar.ts](<plugin/hooks/bar.ts#L42>)', `${bar('plugin/hooks/bar.ts:42')} ${bar('plugin/hooks/bar.ts:42')}`],
    // In backticks the link's blue, not the colour of code.
    ['[`bar.ts`](plugin/hooks/bar.ts) [`plugin/hooks/bar.ts`](./plugin/hooks/bar.ts "t")', `${bar('plugin/hooks/bar.ts')} [${FILE}plugin/hooks/bar.ts](${BAR} "t")`],
    // A target from the root, as an address or not, in the session's folder and out of it.
    [`[bar.ts](${BAR}#L3) [bar.ts](${CWD}/plugin/hooks/bar.ts)`, `${bar('plugin/hooks/bar.ts:3')} ${bar('plugin/hooks/bar.ts')}`],
    ['[b.rs](D:/other/b.rs) [x](file:///D:/other/b.rs)', `[${FILE}D:/other/b.rs](file:///D:/other/b.rs) [${FILE}x](file:///D:/other/b.rs)`],
    // A name with no ending, and characters of an address's own.
    ['[LICENSE](docs/LICENSE) [id](pages/%5Bid%5D.tsx) [`__init__.pyi`](pkg/__init__.pyi)', `[${FILE}docs/LICENSE](file:///C:/dev/claude-setup/docs/LICENSE) [${FILE}id](file:///C:/dev/claude-setup/pages/%5Bid%5D.tsx) [${FILE}pkg/\\_\\_init\\_\\_.pyi](file:///C:/dev/claude-setup/pkg/__init__.pyi)`],
    // Any other label stays, its own marks too, and the link's title.
    ['[**the bar**](plugin/hooks/bar.ts) [my_bar\nfile](plugin/hooks/bar.ts)', `${bar('**the bar**')} ${bar('my_bar\nfile')}`],
    ['[bar.ts:42-51](plugin/hooks/bar.ts#L42-L51) [install](docs/manual.md#install "How")', `${bar('plugin/hooks/bar.ts:42-51')} [${FILE}install](file:///C:/dev/claude-setup/docs/manual.md "How")`],
    ['> [the\n> bar](plugin/hooks/bar.ts)', `> ${bar('the\n> bar')}`],
    // But for its backticks, which would take the link's blue.
    ['- **[the `bar`](plugin/hooks/bar.ts)**: [**this** ](a) x', `- **${bar('the bar')}**: [**this** ](a) x`],
    ['[`on_tool*`](plugin/hooks/bar.ts) [*a* `b` ``c`d``](plugin/hooks/bar.ts)', `${bar('on\\_tool\\*')} ${bar('*a* b c\\`d')}`],
  ] as const) {
    expect(await drawn($, wrote)).toBe(shown)
  }

  for (const wrote of [
    // No such file, a folder, no address.
    '[bar.ts](plugin/hooks/gone.ts) [the hooks](plugin/hooks) [it](my%20notes/a.ts) [top](#top) [x]()',
    // A label that is an address, or holds one.
    '[https://claude.com](bar.ts) [claude.com/a](bar.ts) [see https://claude.com](bar.ts) [see www.claude.com](bar.ts)',
    // No label, and images.
    '[](bar.ts) [ ](bar.ts) ![the bar](bar.ts) [![the bar](bar.ts)](bar.ts)',
  ]) {
    expect(await drawn($, wrote)).toBe(wrote)
  }
})

test('a label that reads as another path than its link opens keeps the path of the file beside it', async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)

  for (const [wrote, shown] of [
    ['See [old.ts](plugin/hooks/bar.ts).', `See old.ts (${bar('plugin/hooks/bar.ts')}).`],
    ['[old.ts:12](plugin/hooks/bar.ts#L42) [`src/old.ts`](plugin/hooks/bar.ts)', `old.ts:12 (${bar('plugin/hooks/bar.ts:42')}) \`src/old.ts\` (${bar('plugin/hooks/bar.ts')})`],
    // A folder, a name that starts with a dot, one with a blank, one in bold.
    ['[plugin/hooks](plugin/hooks/bar.ts) [plugin/hooks/](plugin/hooks/bar.ts)', `plugin/hooks (${bar('plugin/hooks/bar.ts')}) plugin/hooks/ (${bar('plugin/hooks/bar.ts')})`],
    ['[.env](.gitignore) [my notes/old.md](docs/manual.md)', `.env (${linked('.gitignore')}) my notes/old.md (${linked('docs/manual.md')})`],
    ['- [**old.ts**](bar.ts) [**claude.com**](bar.ts)', `- **old.ts** (${linked('bar.ts')}) **claude.com** (${linked('bar.ts')})`],
    ['| a |\n|-|\n| [old.ts](bar.ts) |', `| a |\n|-|\n| old.ts (${linked('bar.ts')}) |`],
    // Where the label can't stand out of its link.
    ['foo[old.ts](bar.ts) [old.ts](bar.ts)s', 'foo[old.ts](bar.ts) [old.ts](bar.ts)s'],
    // What only holds a name, or names the file itself, is a description.
    ['[the old.ts tests](bar.ts) [the read/write path](bar.ts) [`f`](bar.ts)', `${linked('bar.ts', 'the old.ts tests')} ${linked('bar.ts', 'the read/write path')} ${linked('bar.ts', 'f')}`],
    ['[see docs/manual.md](docs/manual.md)', linked('docs/manual.md', 'see docs/manual.md')],
    // The file's own name in bold is its path in bold.
    ['[**bar.ts**](plugin/hooks/bar.ts#L42) [_`bar.ts:7`_](plugin/hooks/bar.ts)', `${bar('**plugin/hooks/bar.ts:42**')} ${bar('_plugin/hooks/bar.ts:7_')}`],
  ] as const) {
    expect(await drawn($, wrote)).toBe(shown)
  }
})

test("a label that names a folder, a path with its line in words, or another file that is there keeps the file's path beside it", async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)
  const beside = (label: string, path = 'bar.ts') => `${label} (${linked(path)})`

  for (const [wrote, shown] of [
    ['[docs/](docs/manual.md) [a/docs/](docs/manual.md)', `${beside('docs/', 'docs/manual.md')} ${beside('a/docs/', 'docs/manual.md')}`],
    // Each way to say a line.
    ['[old.ts (line 3)](bar.ts) [old.ts, lines 3-5](bar.ts) [src/old.ts at line 3](bar.ts)', `${beside('old.ts (line 3)')} ${beside('old.ts, lines 3-5')} ${beside('src/old.ts at line 3')}`],
    ['[old.ts lines 3 to 5](bar.ts) [`old.ts` (L3-L5)](bar.ts)', `${beside('old.ts lines 3 to 5')} ${beside('`old.ts` (L3-L5)')}`],
    // A name of any shape, where such a file is there: alone, in code, in bold, with a line.
    ['[LICENSE](bar.ts) [`Makefile`](bar.ts) [**LICENSE**](bar.ts)', `${beside('LICENSE')} ${beside('`Makefile`')} ${beside('**LICENSE**')}`],
    ['[LICENSE:3](bar.ts) [LICENSE (line 3)](bar.ts)', `${beside('LICENSE:3')} ${beside('LICENSE (line 3)')}`],
    // Where it can't stand out of its link.
    ...['foo[LICENSE](bar.ts) [docs/](docs/manual.md)s [docs\\\\](docs/manual.md)'].map(wrote => [wrote, wrote] as const),
    // No such file, or the link's own under its name: descriptions.
    ['[COPYING](bar.ts) [the baseline 3](bar.ts) [the LICENSE](bar.ts)', `${linked('bar.ts', 'COPYING')} ${linked('bar.ts', 'the baseline 3')} ${linked('bar.ts', 'the LICENSE')}`],
    ['[bar.ts (line 3)](plugin/hooks/bar.ts)', bar('bar.ts (line 3)')],
  ] as const) {
    expect(await drawn($, wrote)).toBe(shown)
  }
})

test('a description that would read otherwise out of its link stands in it as written, with any text around the link', async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)
  const link = (shown: string) => linked('bar.ts').replace('bar.ts]', () => `${shown}]`)

  for (const [wrote, shown] of [
    // What starts a list or a heading, HTML, a mail address, brackets.
    ['[1. one](bar.ts)', link('1. one')],
    ['[# one](bar.ts)', link('# one')],
    ['[- one](bar.ts)', link('- one')],
    ['[a <b>](bar.ts)', link('a <b>')],
    ['[see x@y.com](bar.ts)', link('see x@y.com')],
    ['[the [x] bar \\[y\\]](bar.ts)', link('the [x] bar \\[y\\]')],
    // A mark with no other in the label, and one after it.
    ['[a *b](bar.ts) c*', `${link('a *b')} c*`],
    // Text right beside the link.
    ['foo[the bar](bar.ts)', `foo${link('the bar')}`],
    ['`a`[`b` c](bar.ts)', `\`a\`${link('b c')}`],
    ['[the bar](bar.ts)s', `${link('the bar')}s`],
    ['[ a](bar.ts)', link(' a')],
    // Code that would not be text without its backticks keeps them.
    ['[`a\nb` `c`](bar.ts) [a ` `](bar.ts)', `${link('`a\nb` c')} ${link('a ` `')}`],
    ['| a |\n|-|\n| [`a\\|b` c](bar.ts) |', `| a |\n|-|\n| ${link('`a\\|b` c')} |`],
    // At the start of a line it could start a list or a heading.
    ['[the\n`# a` b](bar.ts) [the\n  `- a`](bar.ts) [the\n`a` b](bar.ts)', `${link('the\n`# a` b')} ${link('the\n  `- a`')} ${link('the\na b')}`],
    // A strike that starts before the link and could end in it: no link for some (marked 15, run on 2026-12-27).
    ['~~a [b~~ c](bar.ts)', '~~a [b~~ c](bar.ts)'],
    ['~5 min, [~~old~~](bar.ts)', `~5 min, ~~old~~ (${linked('bar.ts')})`],
    ['~~a~~ [~~b~~ c](bar.ts)', `~~a~~ ${link('~~b~~ c')}`],
  ] as const) {
    expect(await drawn($, wrote)).toBe(shown)
  }
})

/** What of a reply is never touched, each with a link and a file that would be links in a paragraph. */
const HELD = `${PAGE} [a](${PAGE}) bar.ts \`bar.ts\``
const UNTOUCHED = {
  'a fence': `\`\`\`md\n${HELD}\n\n${HELD}\n\`\`\``,
  'a fence of tildes, with backticks in it': `~~~ts bar.ts\n\`\`\`\n${HELD}\n\`\`\`\n~~~`,
  'a longer fence, with a shorter one in it': `\`\`\`\`\n\`\`\`\n${HELD}\n\`\`\`\n${HELD}\n\`\`\`\``,
  'a fence with no end': `\`\`\`ts\n${HELD}\n\n${HELD}\n`,
  'fences in lists': `1. a\n   \`\`\`sh\n   ${HELD}\n\n   ${HELD}\n   \`\`\`\n2. b\n   - c\n\n     ~~~\n     ${HELD}\n     ~~~`,
  'a fence in a quote': `> a\n>\n> \`\`\`\n> ${HELD}\n> \`\`\``,
  'indented code': `a\n\n    ${HELD}\n\n\t${HELD}\n\n- b\n\n      ${HELD}`,
  HTML: `<details>\n<summary>${HELD}</summary>\n${HELD}\n</details>\n\n<!-- ${HELD}\n\n${HELD} -->\n\n<pre>\n${HELD}\n\n${HELD}\n</pre>`,
  'HTML in a line': `a <a href="bar.ts">bar.ts</a> <kbd title="${PAGE}">bar.ts</kbd> <!-- bar.ts --> <img src="bar.ts"/>`,
  images: `![bar.ts](bar.ts) ![a][b] [![a](${PAGE})](${PAGE})`,
  'reference links and their addresses': `[bar.ts][1] and [bar.ts][] and [bar.ts]\n\n[1]: ${PAGE} "bar.ts"\n[bar.ts]: bar.ts\n`,
  'other code': `\`npm test bar.ts\` \`\`a \` bar.ts\`\` \`see ${PAGE}\``,
  'plain text': 'Nothing here: *a* **b** ~~c~~ | \\* & &amp; 2 < 3 > 1\\\n# d\n===\n---\n* * *\n\n\n  - e\n\n\n1) f  \n',
}

for (const [name, wrote] of Object.entries(UNTOUCHED)) {
  test(`a reply that holds only ${name} passes on as written, alone, beside text that is linked, and with Windows' line ends`, async ($, on) => {
    engine(on, { files: FILES })
    await start($)
    await laidOut($, 1)
    const link = `[${FILE}bar.ts](file:///C:/dev/claude-setup/bar.ts)`

    for (const text of [wrote, wrote.replaceAll('\n', '\r\n')]) {
      const end = text === wrote ? '\n' : '\r\n'
      expect(await drawn($, text)).toBe(text)
      expect(await drawn($, `See bar.ts:${end}${end}${text}`)).toBe(`See ${link}:${end}${end}${text}`)
    }
  })
}

test('text after code, HTML and tables is linked again, and none is where a fence may still be open', async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)
  const link = `[${FILE}bar.ts](file:///C:/dev/claude-setup/bar.ts)`

  for (const [wrote, shown] of [
    ['```\na\n```\nbar.ts', `\`\`\`\na\n\`\`\`\n${link}`],
    ['- a\n  ```\n  b\n  ```\n  bar.ts\n- bar.ts', `- a\n  \`\`\`\n  b\n  \`\`\`\n  ${link}\n- ${link}`],
    ['<br>\n\nbar.ts\n\n    code\n\nbar.ts', `<br>\n\n${link}\n\n    code\n\n${link}`],
    ['a <br> bar.ts <T> bar.ts', `a <br> ${link} <T> ${link}`],
    ['1. a\n\n   bar.ts\n   - b\n     bar.ts', `1. a\n\n   ${link}\n   - b\n     ${link}`],
    ['`a\nb` bar.ts\n> bar.ts\nbar.ts', `\`a\nb\` ${link}\n> ${link}\n${link}`],
    // Code left of its list item: the fence ends there for some, and goes on for others.
    ['bar.ts\n- a\n  ```\nb\n  ```\n\nbar.ts', `${link}\n- a\n  \`\`\`\nb\n  \`\`\`\n\nbar.ts`],
    ['> ```\n> a\nb\n```\nbar.ts', '> ```\n> a\nb\n```\nbar.ts'],
    ['<b>a</b>\n```\nbar.ts\n\nbar.ts\n```', '<b>a</b>\n```\nbar.ts\n\nbar.ts\n```'],
    // Past a list's mark, one tab or blanks before text, but any blank beside a tab before indented code for some
    // (marked 15, run on 2026-12-27: `<li><pre><code>`).
    ['-\tbar.ts\n- bar.ts', `-\t${link}\n- ${link}`],
    ['- \tbar.ts\n\nbar.ts', `- \tbar.ts\n\n${link}`],
    ['1. \tbar.ts\n\nbar.ts', `1. \tbar.ts\n\n${link}`],
    ['-  \tbar.ts\n\nbar.ts', `-  \tbar.ts\n\n${link}`],
    ['-\t bar.ts\n\nbar.ts', `-\t bar.ts\n\n${link}`],
    ['- a\n  - \tbar.ts\n\nbar.ts', `- a\n  - \tbar.ts\n\n${link}`],
    // Such code, or a fence that starts there.
    ['- \t```\n\n  bar.ts\n', '- \t```\n\n  bar.ts\n'],
    // A ~ alone before a backtick hides it from some, and what is code then swaps with what is not (marked 15).
    ['~`5 min` bar.ts `b`\n\nbar.ts', `~\`5 min\` bar.ts \`b\`\n\n${link}`],
    ['~~`5 min`~~ bar.ts', `~~\`5 min\`~~ ${link}`],
    // An address in angle brackets that ends a list or stands over a rule for some (marked 15): a link of another shape
    // would join the item, or be a heading.
    [`- bar.ts\n<${ISSUE}>\n\nbar.ts`, `- ${link}\n<${ISSUE}>\n\n${link}`],
    [`<${ISSUE}>\n---\nbar.ts`, `<${ISSUE}>\n---\n${link}`],
    [`- a\n  <${ISSUE}>\n\nb\n<${ISSUE}>`, `- a\n  [${WEB}better-tui#55](${ISSUE})\n\nb\n[${WEB}better-tui#55](${ISSUE})`],
    ['~~`5 min` bar.ts `b`\n\nbar.ts', `~~\`5 min\` bar.ts \`b\`\n\n${link}`],
    [`See\n<${ISSUE}>\n---\nbar.ts`, `See\n<${ISSUE}>\n---\n${link}`],
    // Left of its item's text and four columns in: code for some.
    ['*    a\n    bar.ts\n\nbar.ts', `*    a\n    bar.ts\n\n${link}`],
    // Taking the backticks off would start a fence.
    ['``` ``` `bar.ts`', '``` ``` `bar.ts`'],
    // What its emphasis marks pair with would change.
    ['foo**bar.ts**', 'foo**bar.ts**'],
    ['_a https://x.com/_b_', '_a https://x.com/_b_'],
    ['~/a https://x.com/~b', '~/a https://x.com/~b'],
    // A table's own bars, and code with one.
    ['a | b\n--|--\nbar.ts | `a \\| b`\n[`a\\|b`](https://x.com/a) | bar.ts', `a | b\n--|--\n${link} | \`a \\| b\`\n[\`a\\|b\`](https://x.com/a) | ${link}`],
  ] as const) {
    expect(await drawn($, wrote)).toBe(shown)
  }
})

test('a reply cut off anywhere keeps every character that is not in a link', async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)
  const whole = `See [the bar](plugin/hooks/bar.ts), \`bar.ts:4\` and ${ISSUE}.\n\n1. **bar.ts**\n   \`\`\`ts\n   bar.ts ${PAGE}\n   \`\`\`\n2. [a](${PAGE} "t") <b>x</b>\n\n| a | b |\n|---|---|\n| bar.ts | \`x\` |\n`
  const shows = await $.ui.mount(WHOLE_REPLY(''))

  for (let length = 0; length <= whole.length; length++) {
    const wrote = whole.slice(0, length)
    await shows.redraw(WHOLE_REPLY(wrote).props)
    const said = (await shows.find({ type: 'Text' }))?.text ?? ''
    // Each link back to what it stands for: a short address to the whole one, a path to itself.
    const back = said
      .replace(bar('the bar'), '[the bar](plugin/hooks/bar.ts)')
      .replace(/\[\u{F15C}\u00A0([^\]]*)\]\([^)]*\)/gu, '$1')
      .replace(/\[\u{F08E}\u00A0([^\]]*)\]\((\S*?)( "t")?\)/gu, (_, label, address, title) => (label === 'a' ? `[a](${address}${title ?? ''})` : address))
    expect(back).toBe(wrote.replace(/`(bar\.ts:4)`/, '$1'))
  }

  await shows.unmount()
})

test('a reply on screen is drawn again with its links once the terminal is known to show them, and as written where it does not', async ($, on) => {
  const calls: string[] = []
  engine(on, { files: FILES, calls })
  await start($)
  calls.length = 0
  // Each place a file is named in, and an address.
  const wrote = `See bar.ts, \`LICENSE\`, [the plan](my%20notes/plan.md), [#55](${ISSUE}) and ${PAGE}.`
  const reply = await $.ui.mount(WHOLE_REPLY(wrote))
  const said = async () => (await reply.find({ type: 'Text' }))?.text
  expect(await said()).toBe(wrote)
  await laidOut($, 44)
  expect(await said()).toBe(wrote)
  expect(calls).toEqual([])

  await laidOut($, 1)
  expect(await said()).toBe(`See ${linked('bar.ts')}, ${linked('LICENSE')}, ${linked('my notes/plan.md', 'the plan')}, [${WEB}#55](${ISSUE}) and ${SHORT_PAGE}.`)
  await laidOut($, 44)
  expect(await said()).toBe(wrote)
  await reply.unmount()

  // Another surface draws links by its own rules.
  await laidOut($, 1)
  const desktop = await $.ui.mount(REPLY(wrote, {}, { surface: 'desktop' }) as never)
  expect((await desktop.find({ type: 'Text' }))?.text).toBe(wrote)
  await desktop.unmount()
})

test('the hook hands on what it was given but the text, and a reply with nothing to link as it came', async ($, on) => {
  const seen: object[] = []
  // Between the plugin and the engine.
  on('ui.render', { component: 'AssistantMessage' }, (_, e, next) => {
    seen.push(e.props)
    return next(e)
  })
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)
  // A summary's block, at the viewport's edge (d.ts 2.1.358 AssistantMessage at 15315, OnScreen at 10230).
  const props = { isFirstOfReply: false, isSummary: true, onScreen: { first: 1, last: 3, of: 4 } }

  for (const [wrote, shown] of [
    ['See bar.ts', `See [${FILE}bar.ts](file:///C:/dev/claude-setup/bar.ts)`],
    ['See nothing', 'See nothing'],
  ] as const) {
    await (await $.ui.mount(REPLY(wrote, props))).unmount()
    expect(seen.at(-1)).toEqual({ ...props, text: shown })
  }
})

test('a reply asks for its files together, once however often it is drawn, and again once a tool call has finished', async ($, on) => {
  const files: Record<string, string> = { ...FILES }
  const calls: string[] = []
  engine(on, { files, calls })
  on('tool.call', () => ({ ref: 'r', text: '', result: {} }) as never)
  await start($)
  await laidOut($, 1)
  calls.length = 0
  const wrote = 'bar.ts, `bar.ts:3`, docs/manual.md and late.ts'
  const linked = `[${FILE}bar.ts](file:///C:/dev/claude-setup/bar.ts), [${FILE}bar.ts:3](file:///C:/dev/claude-setup/bar.ts), [${FILE}docs/manual.md](file:///C:/dev/claude-setup/docs/manual.md) and`

  // The partial text Claude Code may ask for just before the whole one (2.1.358, observed: agent-wiki shared/notes/
  // claude-code/2026-12-27-link-colour-redraw-labels-streaming-2.1.358.md, Q4) shares its lookups.
  expect(await Promise.all([drawn($, wrote), drawn($, 'bar.ts, `bar.ts:3`', 'r2')])).toEqual([`${linked} late.ts`, linked.slice(0, linked.indexOf(', [\u{F15C}\u00A0docs'))])
  expect(calls.sort()).toEqual([`fs.stat ${CWD}/bar.ts`, `fs.stat ${CWD}/docs/manual.md`, `fs.stat ${CWD}/late.ts`])
  expect(await drawn($, wrote)).toBe(`${linked} late.ts`)
  expect(calls.length).toBe(3)

  calls.length = 0
  files[`${CWD}/late.ts`] = 'x'
  await $.tool.call({ tool: 'Bash', tool_use_id: 'b1', command: 'node build.mjs' } as never)
  expect(await drawn($, wrote)).toBe(`${linked} [${FILE}late.ts](file:///C:/dev/claude-setup/late.ts)`)
  expect(calls.sort()).toEqual([`fs.stat ${CWD}/bar.ts`, `fs.stat ${CWD}/docs/manual.md`, `fs.stat ${CWD}/late.ts`])
})

test("a reply's paths start from the folder the session started in, wherever a shell has gone since", async ($, on) => {
  let cwd = CWD
  // A shell's `cd` moves `$.session.cwd()` and leaves `$.session.root()` (d.ts 2.1.358, 3892-3906).
  on('*', (_, e, next) => (next.is('session.cwd', e) ? ({ value: cwd } as never) : next(e as never)))
  engine(on, { files: { ...FILES, [`${CWD}/docs/bar.ts`]: 'x' } })
  await start($)
  await laidOut($, 1)
  const wrote = `bar.ts [manual.md](docs/manual.md) [bar.ts](${CWD}/plugin/hooks/bar.ts)`
  const shown = `[${FILE}bar.ts](file:///C:/dev/claude-setup/bar.ts) [${FILE}docs/manual.md](file:///C:/dev/claude-setup/docs/manual.md) ${bar('plugin/hooks/bar.ts')}`
  expect(await drawn($, wrote)).toBe(shown)
  cwd = `${CWD}/docs`
  expect(await drawn($, wrote)).toBe(shown)
})

test('a reply asks for at most 200 files, the same ones at each draw', async ($, on) => {
  const names = Array.from({ length: 260 }, (_, i) => `src/f${i}.ts`)
  const calls: string[] = []
  engine(on, { files: Object.fromEntries(names.map(name => [`${CWD}/${name}`, 'x'])), calls })
  await start($)
  await laidOut($, 1)
  calls.length = 0
  const first = await drawn($, names.join('\n'))
  expect(calls.length).toBe(200)
  expect(first?.split('\n').filter(line => line.startsWith('[')).length).toBe(200)
  expect(first?.endsWith('src/f258.ts\nsrc/f259.ts')).toBe(true)
  expect(await drawn($, names.join('\n'))).toBe(first)
  expect(calls.length).toBe(200)
})

test('in a long reply the targets of links and what reads as a path are looked up before other words in backticks', async ($, on) => {
  const words = Array.from({ length: 260 }, (_, i) => `word${i}`)
  const calls: string[] = []
  engine(on, { files: { ...FILES, [`${CWD}/word0`]: 'x', [`${CWD}/word259`]: 'x' }, calls })
  await start($)
  await laidOut($, 1)
  calls.length = 0
  const wrote = `${words.map(word => `\`${word}\``).join(' ')} \`bar.ts\` docs/manual.md [the plan](my%20notes/plan.md) [LICENSE](bar.ts)`
  const shown = wrote
    .replace('`word0`', linked('word0'))
    .replace('`bar.ts` docs/manual.md', `${linked('bar.ts')} ${linked('docs/manual.md')}`)
    .replace('[the plan](my%20notes/plan.md)', linked('my notes/plan.md', 'the plan'))
    .replace('[LICENSE](bar.ts)', `LICENSE (${linked('bar.ts')})`)
  expect(await drawn($, wrote)).toBe(shown)
  // Each once: three files, and what the two labels may name; then the words, in the reply's order.
  expect(calls.length).toBe(200)
  expect(calls.slice(5)).toEqual(words.slice(0, 195).map(word => `fs.stat ${CWD}/${word}`))
  expect(await drawn($, wrote)).toBe(shown)
  expect(calls.length).toBe(200)
})

for (const [where, platform, env, gap] of [
  ['with no Nerd Font', 'windows', { BETTER_TUI_NERD_FONT: '0' }, '\u00A0'],
  ['on Linux', 'linux', { BETTER_TUI_NERD_FONT: '0' }, '\u00A0\u00A0'],
  ["in VS Code's terminal on Windows", 'windows', IN_VSCODE, '\u00A0\u00A0'],
] as const) {
  test(`${where} a link's icon is a Symbol icon, with that set's blanks after it`, async ($, on) => {
    engine(on, { files: { ...FILES, ...RUNNING }, env, platform: () => platform })
    await start($)
    await laidOut($, 1)
    expect(await drawn($, `[a](${PAGE}) bar.ts`)).toBe(`[➚${gap}a](${PAGE}) [▤${gap}bar.ts](file:///C:/dev/claude-setup/bar.ts)`)
    // A file that runs has the same icon and no link.
    expect(await drawn($, 'setup.exe [x](setup.exe)')).toBe(`▤${gap}\`setup.exe\` ▤${gap}\`x\``)
  })
}

// Claude Code refuses a text handed on with a control character in it (2.1.358, observed), as the harness does, and the reply
// would be drawn as written, a link to a file that runs among it.
test('a reply with control characters in it keeps its links, each character as its picture, its lines and tabs as written', async ($, on) => {
  engine(on, { files: { ...FILES, ...RUNNING } })
  await start($)
  await laidOut($, 1)

  expect(await drawn($, 'bar.ts prints \u001b[31mred\u001b[0m\r\n\tand \u0007\u200f, not [x](setup.exe)')).toBe(
    `[${FILE}bar.ts](file:///C:/dev/claude-setup/bar.ts) prints ␛[31mred␛[0m\r\n\tand ␇\u200f, not ${FILE}\`x\``,
  )
})

// A control character ends an address in Markdown, and its picture does not: what is no link as written is one as drawn.
for (const [there, files] of [['there', { ...FILES, ...RUNNING }], ['not there', FILES]] as const) {
  test(`a control character in the address of a file that runs, ${there}, makes no link of it as its picture`, async ($, on) => {
    engine(on, { files })
    await start($)
    await laidOut($, 1)

    const links: string[] = []
    for (const written of [
      '[x](setup.exe#\u001b)', '[x](<setup.exe#\u001b>)', '<file:///C:/dev/claude-setup/setup.exe#\u001b>', '[x][y]\n\n[y]: setup.exe#\u001b',
      '[x](my\u000csetup.exe)', '[x](my\u000bsetup.exe)', '[x](my\u001fsetup.exe)', '<file:///C:/my\u000csetup.exe>', '[x][y]\n\n[y]: my\u000csetup.exe',
      '\u001b[x](setup.exe)', '`\u001b`[x](setup.exe)', '[\u001b](setup.exe)',
    ]) {
      const text = await drawn($, `bar.ts and ${written}`)
      expect(text).toContain(`[${FILE}bar.ts](file:///C:/dev/claude-setup/bar.ts) and `)
      // A definition that nothing in the reply names any more draws nothing.
      if (/\]\(<?[^)]*setup\.exe|<file:|\]\[y\]/.test(text ?? '')) {
        links.push(`${JSON.stringify(written)} -> ${text}`)
      }
    }
    expect(links).toEqual([])

    // A form feed at an address's end is not part of it as written; as drawn it is, and names another file, which does not run.
    expect(await drawn($, 'bar.ts and [x](setup.exe\u000c)')).toBe(`[${FILE}bar.ts](file:///C:/dev/claude-setup/bar.ts) and [x](setup.exe␌)`)
  })
}

test('where the rewrite fails the reply is drawn as written', async ($, on) => {
  let isBroken = false
  on('*', (_, e, next) => (isBroken && next.is('session.root', e) ? ({ deny: 'gone' } as never) : next(e as never)))
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)
  isBroken = true
  expect(await drawn($, `bar.ts [a](${PAGE})`)).toBe(`bar.ts [a](${PAGE})`)
})

test('a path that names no file, a folder, a command, a plain word, and a file that is part of a longer word stay as written', async ($, on) => {
  engine(on, { files: FILES })
  await start($)
  await laidOut($, 1)

  for (const wrote of [
    'plugin/hooks/gone.ts:42 `plugin/hooks/gone.ts` plugin/hooks `plugin/hooks` docs/ `docs/` LICENSE .gitignore my notes/plan.md and/or Node.js e.g. 1.2.3',
    '`cat bar.ts` `bar.ts --fix` `bar.ts, docs/manual.md` `license.md` `LICENSE/`',
    'bar.ts—a bar.ts?a a!bar.ts a`x`bar.ts bar.ts`x` bar.ts#L12-L20 bar.ts:12-20',
    // What stands before a link's [ would be read with it.
    '!`bar.ts`',
    '\\\\`bar.ts`',
    'a[0]`bar.ts`',
    // A backtick with no other: what is code, its end would say.
    'bar.ts `bar.ts bar.ts',
    // Never a network path, asked for or not.
    '\\\\server\\share\\a.ts `//server/share/a.ts`',
  ]) {
    expect(await drawn($, wrote)).toBe(wrote)
  }
})
