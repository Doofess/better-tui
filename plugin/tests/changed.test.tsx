import type { RenderElement } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { codeInk, diffInk, nameInk, palette } from '../hooks/register'
import { childrenOf, CWD, engine, HOME, laidOut, LONG, nodesOf, propsOf, start, textOf, type On, type Raise } from './engine'

/**
 * The files a shell command changed, under its output (Doofess/better-tui#127): a Bash result in, its rows out. Claude
 * Code's own rows were read cell by cell on 2.1.358, at 45, 80 and 130 columns (agent-wiki shared/notes/claude-code/
 * 2027-01-01-how-claude-code-draws-the-files-a-shell-call-changed-2.1.358.md, "the note" below):
 *
 *     ⎿  done
 *     ⎿  Updated new-probe.md +1
 *         1 +a
 *     ⎿  Updated GLOSSARY.md +1 -1
 *         1 -a
 *         1 +b
 *     ⎿  … +2 files changed
 *        f6.txt
 *        f7.txt (deleted)
 *     ⎿  (files that changed while this command ran, by the command or by another process; a convenience view, not a review or
 *        audit of the command)
 */

type Hunk = { oldStart: number; oldLines: number; newStart: number; newLines: number; lines: string[] }
type Changed = { filePath: string; hunks: Hunk[]; created?: true; deleted?: true }

/** A hunk of `lines`, each with its mark, from line `at` of both files. */
function hunkOf(lines: string[], at = 1): Hunk {
  const [oldLines, newLines] = [/^[ -]/, /^[ +]/].map(side => lines.filter(line => side.test(line)).length) as [number, number]

  return { oldStart: oldLines === 0 ? 0 : at, oldLines, newStart: newLines === 0 ? 0 : at, newLines, lines }
}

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

/** The calls the tests' results belong to. */
const CALLS = ['b1', 'b2', 'b3', 'b4', 'full', 'long']

/**
 * Claude Code's own drawing of a shell's result, beneath the plugin: it says what output it was handed, kept in `handed`.
 * And the transcript, in which each of the `calls` ran `command` (d.ts 2.1.358: `$.session.messages()` at 3891, a
 * SessionMessage at 17794, its `toolUses` a ToolUseSummary each at 21850, whose `input` is "the arguments the model gave
 * it"), as a ToolResult has the call's id alone (15468). Each read of it is kept in `reads`; `transcript` is another answer.
 */
const beneath = (on: On, { command = 'node x.mjs', calls = CALLS, reads = [], transcript }: { command?: string; calls?: string[]; reads?: unknown[]; transcript?: object } = {}) => {
  const handed: unknown[] = []
  const toolUses = calls.map(id => ({ tool_use_id: id, tool: 'Bash', input: { command, description: 'Run x' } }))

  on('session.messages', (_, e) => {
    reads.push(e)
    return (transcript ?? { value: [{ role: 'user', text: 'go', toolUses: [] }, { role: 'assistant', text: '', toolUses }] }) as never
  })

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

const created = (name: string, lines?: string[]): Changed => ({ ...changed(name, lines), created: true })
const deleted = (name: string, lines?: string[]): Changed => ({ ...changed(name, lines), deleted: true })
const noHunks = (file: Changed): Changed => ({ ...file, hunks: [] })
/** A name that is no link behind its icon. */
const NAMED = (name: string) => `\u{F15C} ${name}`

// Claude Code's own words, but for the icon (section 1 of the note).
for (const [what, file, rows] of [
  ['that was made', created('made.txt', ['+a', '+b']), [`Created ${NAMED('made.txt')} +2`, '1 +a', '2 +b']],
  ['that was made empty', noHunks(created('empty.txt')), [`Created ${NAMED('empty.txt')}`]],
  ['that was removed', deleted('gone.txt', ['-a', '-b', '-c']), [`Deleted ${NAMED('gone.txt')} -3`, '1 -a', '2 -b', '3 -c']],
  ['that was removed with nothing to show', noHunks(deleted('gone.bin')), [`Deleted ${NAMED('gone.bin')}`]],
  ['that only had lines added', changed('a.txt', ['+a', '+b']), [`Updated ${NAMED('a.txt')} +2`, '1 +a', '2 +b']],
  ['that only lost lines', changed('a.txt', [' k', '-gone', ' m']), [`Updated ${NAMED('a.txt')} -1`, '1  k', '2 -gone', '2  m']],
  ['that changed with nothing to show', noHunks(changed('pic.bin')), [`Updated ${NAMED('pic.bin')}`]],
] as const) {
  test(`a file ${what} is told as Claude Code tells it`, async ($, on) => {
    beneath(on)
    const time = engine(on)
    await start($)
    const [head, ...lines] = rows
    expect(rowsOf(await drawn($, time, RAN([file])))).toEqual(['Claude Code: the output', `  ⎿  ${head}`, ...lines, `  ⎿  ${NOTE}`])
  })
}

/** `count` lines, each with `mark` and its number. */
const lines = (mark: string, count: number) => Array.from({ length: count }, (_, i) => `${mark}line ${i + 1}`)
/** Eight lines of a hunk that changes one, from line `at`. */
const eight = (at: number) => hunkOf([' a', ' b', ' c', '-d', '+e', ' f', ' g', ' h'], at)

// As Claude Code folds each of these (section 5 of the note).
for (const [what, files, heads, last] of [
  ['of 40 lines is whole', [changed('a.txt', lines('+', 40))], ['Updated a.txt +40'], [' 1 +line 1', '40 +line 40', 40]],
  ['of 41 is folded', [changed('a.txt', lines('+', 41))], ['Updated a.txt +41'], [' 1 +line 1', '… +1 line', 41]],
  ['of a file that was made is folded too', [created('a.txt', lines('+', 60))], ['Created a.txt +60'], [' 1 +line 1', '… +20 lines', 41]],
  ['shows 40 of its removed and added lines together', [changed('a.txt', [...lines('-', 30), ...lines('+', 30)])], ['Updated a.txt +30 -30'], [' 1 -line 1', '… +20 lines', 41]],
  ['that ends with a hunk has no gap before what it says is left', [{ ...changed('a.txt'), hunks: [1, 30, 60, 90, 120, 150].map(eight) }], ['Updated a.txt +6 -6'], ['  1  a', '… +8 lines', 45]],
  ['has its line numbers as wide as those left out', [changed('a.txt', lines('+', 399))], ['Updated a.txt +399'], ['  1 +line 1', '… +359 lines', 41]],
  ['is folded for each file by itself', [changed('a.txt', lines('+', 30)), changed('b.txt', lines('+', 30))], ['Updated a.txt +30', 'Updated b.txt +30'], [' 1 +line 1', '30 +line 30', 61]],
] as const) {
  test(`a diff ${what}`, async ($, on) => {
    beneath(on)
    const time = engine(on)
    await start($)
    const rows = rowsOf(await drawn($, time, RAN(files as unknown as Changed[]))).slice(1, -1)
    expect(rows.filter(row => row.startsWith('  ⎿  ')).map(row => row.slice(5).replace('\u{F15C} ', ''))).toEqual([...heads])
    expect([rows[1], rows.at(-1), rows.length - 1]).toEqual([...last])
  })
}

test('a folded diff keeps the changed words of a line whose other half is left out', async ($, on) => {
  beneath(on)
  const time = engine(on)
  await start($)
  const words = (mark: string, word: string) => Array.from({ length: 41 }, () => `${mark}the quick brown ${word} jumps`)
  const [, , row] = childrenOf(await drawn($, time, RAN([changed('a.txt', [...words('-', 'fox'), ...words('+', 'cat')])])))
  const [, ...pieces] = childrenOf(childrenOf(childrenOf(row)[1])[0])
  const ink = diffInk('#0C0C0C')
  expect(pieces.map(piece => [textOf(piece), propsOf(piece).backgroundColor])).toEqual([['the quick brown ', ink.removed], ['fox', ink.removedWord], [' jumps', ink.removed]])
})

// Line 38 of 60 opens it and line 45 ends it; an Edit's diff is not folded.
for (const [what, name, open, more, close] of [
  ['a string', 'a.ts', 'const text = `one', 'more', 'last` + 1'],
  ['a comment', 'a.ts', 'let a = 1 /* one', 'let more = 1', 'last */ let b = 2'],
  ['a string', 'a.py', 'text = """one', 'more = 1', 'last""" + 1'],
] as const) {
  test(`${what} that ends past the fold has the colours it has unfolded, in ${name}`, async ($, on) => {
    beneath(on)
    const time = engine(on)
    await start($)
    const text = Array.from({ length: 60 }, (_, i) => `+${i === 37 ? open : i === 44 ? close : i > 37 && i < 44 ? more : `x${i} = ${i}`}`)
    const file = changed(name, text)
    const { props, ...target } = RAN([])
    const edit = { filePath: file.filePath, oldString: 'a', newString: 'b', originalFile: null, structuredPatch: file.hunks, userModified: false, replaceAll: false }
    const [, , ...folded] = childrenOf(await drawn($, time, RAN([file])))
    const [, ...whole] = childrenOf(await drawn($, time, { ...target, props: { ...props, tool: 'Edit', output: edit } } as never))
    expect(folded.slice(0, 40)).toEqual(whole.slice(0, 40))
  })
}

test('what is too long to read past the fold costs the lines above it no colours', async ($, on) => {
  beneath(on)
  const time = engine(on)
  await start($)
  const above = Array.from({ length: 40 }, () => "+const x = 'one'")
  const [, , ...short] = childrenOf(await drawn($, time, RAN([changed('a.ts', [...above, '+let y = 1'])])))
  const [, , ...long] = childrenOf(await drawn($, time, RAN([changed('a.ts', [...above, ...Array.from({ length: 50 }, () => `+${'y'.repeat(2000)}`)])])))
  expect(long.slice(0, 40)).toEqual(short.slice(0, 40))
})

/** The rows of `count` files that changed past those with a diff, as a result has them: how many, and all by name. */
const past = (files: Changed[], count: number) => {
  const names = Array.from({ length: count }, (_, i) => changed(`g${i + 1}.txt`).filePath)
  return { moreFiles: count, changedFiles: [...files.map(({ filePath }) => filePath), ...names] }
}
const ONE = [changed('a.txt', ['+a'])]
const [ONE_ROWS, OTHERS] = [[`  ⎿  Updated ${NAMED('a.txt')} +1`, '1 +a'], '(binary, mode only, too large, or hidden by a rule or hook)']
const SHARED = '  ⎿  (another command ran in this repository at the same time; a change made by either may show under either result)'
const LISTED = (...numbers: number[]) => numbers.map(number => `     ${NAMED(`g${number}.txt`)}`)

// Claude Code's own words, but for the icons (sections 2 and 4 of the note; the name that is not counted was seen in the same
// probe).
for (const [what, files, diff, rows] of [
  ['one more file than has a diff', ONE, past(ONE, 1), [...ONE_ROWS, '  ⎿  … +1 file changed', ...LISTED(1)]],
  ['three more', ONE, past(ONE, 3), [...ONE_ROWS, '  ⎿  … +3 files changed', ...LISTED(1, 2, 3)]],
  ['four more', ONE, past(ONE, 4), [...ONE_ROWS, '  ⎿  … +4 files changed', ...LISTED(1, 2, 3), '     +1 more']],
  ['more that it does not name', ONE, { moreFiles: 3, changedFiles: undefined }, [...ONE_ROWS, '  ⎿  … +3 files changed']],
  ['one file, with no diff', [], past([], 1), [`  ⎿  1 file changed ${OTHERS}`, ...LISTED(1)]],
  ['seven, none with a diff', [], past([], 7), [`  ⎿  7 files changed ${OTHERS}`, ...LISTED(1, 2, 3), '     +4 more']],
  ['a file, shared with another command', ONE, { shared: true }, [...ONE_ROWS, SHARED]],
  ['more than have a diff, shared', ONE, { ...past(ONE, 2), shared: true }, [...ONE_ROWS, '  ⎿  … +2 files changed', ...LISTED(1, 2), SHARED]],
  ['two with no diff, shared', [], { ...past([], 2), shared: true }, [`  ⎿  2 files changed ${OTHERS}`, ...LISTED(1, 2), SHARED]],
  ['a file, and names one more that it does not count', ONE, { ...past(ONE, 1), moreFiles: 0 }, ONE_ROWS],
  ['more files, a part of the diff not to be had', ONE, { ...past(ONE, 2), unavailable: true }, [...ONE_ROWS, '  ⎿  … +2 files changed (part of the diff is unavailable)', ...LISTED(1, 2)]],
  ['a file, a part of the diff not to be had', ONE, { unavailable: true }, ONE_ROWS],
] as const) {
  test(`a result with ${what} says so as Claude Code does`, async ($, on) => {
    beneath(on)
    const time = engine(on)
    await start($)
    expect(rowsOf(await drawn($, time, RAN([...files], { diff })))).toEqual(['Claude Code: the output', ...rows, `  ⎿  ${NOTE}`])
  })
}

test('a file named with no diff has the look of a tool row, and one that was removed its icon alone, though it is there again', async ($, on) => {
  beneath(on)
  const time = engine(on, { files: FILES('a.png', 'run.bat', 'back.txt') })
  await start($)
  await laidOut($, 1)
  const paths = ['a.png', 'run.bat', 'back.txt'].map(name => changed(name).filePath)
  const tree = await drawn($, time, RAN([], { diff: { moreFiles: 3, changedFiles: paths, deletedFiles: paths.slice(2) } }))
  const [names, { dim }] = [nameInk('#0C0C0C'), palette('#0C0C0C')]
  expect((childrenOf(tree) as RenderElement[]).slice(2, 5).map(piecesOf)).toEqual([
    ['     ', [LINKED('a.png'), 'file:///C:/dev/claude-setup/a.png', names.link, names.fill]],
    ['     ', [NAMED('run.bat'), undefined, names.runs, undefined]],
    ['     ', [NAMED('back.txt'), undefined, undefined, undefined], [' (deleted)', undefined, dim, undefined]],
  ].map(row => row.map(piece => (typeof piece === 'string' ? [piece] : piece))))
})

test('a changed file in the home folder stands after a ~, with a diff and without, and its link leads to it', async ($, on) => {
  beneath(on)
  const time = engine(on, { files: { [`${HOME}/a b/x.txt`]: 'x', [`${HOME}/y.png`]: 'x' } })
  await start($)
  await laidOut($, 1)
  const inHome = (name: string) => `${HOME}/${name}`.replace(/\//g, '\\')
  const file = { ...changed('x.txt'), filePath: inHome('a b/x.txt') }
  const tree = await drawn($, time, RAN([file], { diff: { moreFiles: 1, changedFiles: [file.filePath, inHome('y.png')] } }))
  const names = (childrenOf(tree) as RenderElement[]).flatMap(piecesOf).filter(([, href]) => href !== undefined)
  expect(names.map(([text, href]) => [text, href])).toEqual([
    [LINKED('~\\a b\\x.txt'), 'file:///C:/Users/me/a%20b/x.txt'],
    [LINKED('~\\y.png'), 'file:///C:/Users/me/y.png'],
  ])
})

test('a deleted file has its icon alone over its diff too, though it is there again', async ($, on) => {
  beneath(on)
  const time = engine(on, { files: FILES('back.txt') })
  await start($)
  await laidOut($, 1)
  expect(headsOf(await drawn($, time, RAN([deleted('back.txt', ['-a'])])))[0]?.[2]).toEqual([NAMED('back.txt'), undefined, undefined, undefined])
})

// Claude Code's folded view has the note under one result alone (section 6 of the note).
test('the note stands under the first result drawn of a session alone, also when that and others are drawn again', async ($, on) => {
  beneath(on)
  let session = 's1'
  const time = engine(on, { session: () => session })
  await start($)
  const hasNote = async (id: string, files: Changed[] = ONE, props: object = {}) => {
    const target = RAN(files, { props: { tool_use_id: id, ...props } })
    return rowsOf(await drawn($, time, { ...target, requestId: id } as never)).includes(`  ⎿  ${NOTE}`)
  }

  // Neither one that is Claude Code's in the full view nor one it draws as it is too long takes the note.
  expect(await hasNote('full', ONE, { isExpanded: true })).toBe(false)
  expect(await hasNote('long', [changed('a.txt', [`+${'x'.repeat(100_000)}`])])).toBe(false)
  expect([await hasNote('b1'), await hasNote('b2'), await hasNote('b1'), await hasNote('b2')]).toEqual([true, false, true, false])
  session = 's2'
  expect([await hasNote('b3'), await hasNote('b4'), await hasNote('b3')]).toEqual([true, false, true])
})

test('of results drawn at the same time one alone has the note', async ($, on) => {
  beneath(on)
  const time = engine(on)
  await start($)
  const uis = await Promise.all(['b1', 'b2', 'b3'].map(id => $.ui.mount({ ...RAN(ONE, { props: { tool_use_id: id } }), requestId: id } as never)))
  await time.advance(1)
  const trees = await Promise.all(uis.map(ui => ui.drawn()))
  expect(trees.filter(tree => rowsOf(tree).includes(`  ⎿  ${NOTE}`)).length).toBe(1)
  await Promise.all(uis.map(ui => ui.unmount()))
})

const GIT = '  ⎿  (a git step in this command can move the working tree, so these may be its changes, not edits)'

// Each as it was seen to draw the sentence (sections 7 and 9 of the note), which reads the command alone.
for (const command of [
  'git checkout main -- a.txt',
  'git checkout other',
  'git switch other',
  'git reset --hard HEAD~1',
  'git reset --hard',
  'git pull',
  'git merge other',
  'git rebase main',
  'git stash',
  'git stash pop',
  'git restore a.txt',
  'git cherry-pick abc',
  'git revert abc',
  'git clean -fd',
  'node gen.mjs && git pull',
  'git pull -q --ff-only',
  'git switch -q main',
  'git switch -c other',
  'git merge --no-ff -m "x" other',
  'git -C ../other pull',
  'git -C x checkout a',
  'git -C x merge b',
  'git -C x reset --hard',
  'git -C x stash',
  'git -C x switch main',
  'git reset',
  'git reset a.txt',
  'git stash list',
]) {
  test(`under the files of \`${command}\` stands that they may be git's changes`, async ($, on) => {
    beneath(on, { command })
    const time = engine(on)
    await start($)
    expect(rowsOf(await drawn($, time, RAN(ONE)))).toEqual(['Claude Code: the output', ONE_ROWS[0], GIT, `  ⎿  ${NOTE}`])
  })
}

for (const [command, isSaid] of [
  // The forms seen, put together and among other steps.
  ['cd /c/dev/a && git switch -q --detach origin/main; git log --oneline -3 | head', true],
  ['git fetch -q origin 2>&1 && git merge --no-ff -m "Merge the other; it is done" origin/other', true],
  ["cat > a.txt <<'EOF' && git checkout -q main\nit's a line\nEOF", true],
  ['git -C "$dir" switch -q -c other && git commit -m "after a git pull"', true],
  ['git diff --stat > a.txt', false],
  ['git -C ../other log -1', false],
  ['git commit -q -m "after a git pull" && git push # then git pull there', false],
  ["node x.mjs && git add -A && git commit -q -m 'pull it; merge it' && git push", false],
  ["git commit -F - <<'EOF'\nIt's a merge\n\nand a pull\nEOF\ngit log -1", false],
  // A heredoc's word in each way it is written, its lines no step and what stands after its end one.
  ["cat > a.md <<\\EOF\nit's a line\nEOF\ngit log -1", false],
  ["cat > a.md <<'END.MD' && git checkout -q main\nit's a line\nEND.MD", true],
  ['cat > a.md <<"END OF"\nit\'s a line\nEND\nEND OF\ngit pull', true],
  ["cat > a.md <<END.MD; git log -1\nit's a line\nEND.MD", false],
  ["cat > a.md <<-EOF\n\tit's a line\n\tEOF\ngit log -1", false],
  ["cat > a.md <<'EOF'\r\nit's a line\r\nEOF\r\ngit checkout -q main\r\n", true],
  // No heredoc: a line of its own, and two marks in quotes.
  ['cat <<< "a" && git pull', true],
  ['node -e "a << b" && git log -1', false],
  // Seen (sections 7 and 9 of the note).
  ['echo "git pull"', false],
  ["echo 'git pull'", false],
  ['echo x # git pull', false],
  ['git log', false],
  ['git diff', false],
  ['git add .', false],
  ['git fetch', false],
  ['git push', false],
  ['git apply p.patch', false],
  ['git am p.mbox', false],
  ['git status', false],
  ['git commit -am x', false],
  ['git mv a b', false],
  ['git read-tree HEAD', false],
  ['git checkout-index -a', false],
  ['git worktree add ../w', false],
  ['git bisect start', false],
  ['git submodule update', false],
  ['git archive HEAD', false],
  ['git blame a', false],
  ['git branch x', false],
  ['git branch -D x', false],
  ['git cat-file -p HEAD', false],
  ['git check-ignore a', false],
  ['git config a b', false],
  ['git grep x', false],
  ['git ls-files', false],
  ['git ls-remote', false],
  ['git ls-tree HEAD', false],
  ['git merge-base a b', false],
  ['git remote add o u', false],
  ['git remote update', false],
  ['git rev-list HEAD', false],
  ['git rev-parse HEAD', false],
  ['git show HEAD:a', false],
  ['git show HEAD:a > b', false],
  ['git tag v1', false],
  ['git tag -d v1', false],
  ['git worktree list', false],
  ['git -C x commit -m y', false],
  ['git -C x status', false],
  ['git -C x log', false],
  ['git -C x branch x', false],
  // The word of a step that has the sentence, as the name or the pattern of one that has none.
  ['git branch pull', false],
  ['git log merge', false],
  ['git grep checkout', false],
  // No step of git's.
  ['rm -rf .git/x .gitignore && node git-files.mjs', false],
] as const) {
  test(`under the files of ${JSON.stringify(command)} it ${isSaid ? 'stands too' : 'does not'}`, async ($, on) => {
    beneath(on, { command })
    const time = engine(on)
    await start($)
    expect(rowsOf(await drawn($, time, RAN(ONE)))).toEqual(['Claude Code: the output', ...(isSaid ? [ONE_ROWS[0], GIT] : ONE_ROWS), `  ⎿  ${NOTE}`])
  })
}

// Whether Claude Code draws the sentence for each is not known.
for (const command of [
  'git reset --soft HEAD~1',
  'git pull && git rm a.txt',
  'git stash push -m x',
  'git stash show',
  'git checkout -- a.txt',
  'git checkout -b other',
  'git checkout --theirs a.txt',
  'git checkout $(cat ref)',
  'git merge --abort',
  'git clean -n',
  'git rm a.txt',
  'git worktree remove ../w',
  'git -c core.pager=cat log',
  'git --no-pager log',
  'git.exe pull',
  '/usr/bin/git pull',
  '"C:/Program Files/Git/cmd/git.exe" pull',
  'git',
  'gh pr checkout 12',
  // Quoted or in a comment, and yet run, or not surely read as what it is.
  "bash -c 'git pull'",
  'eval "git pull"',
  '"git" pull',
  'echo "$(git pull)"',
  'echo "`git pull`"',
  'echo "say \\"git pull\\""',
  "# it's git pull\nnode x.mjs",
  'x=$(git rev-parse HEAD) && node x.mjs',
  'if git pull; then node x.mjs; fi',
  '(cd a && git pull)',
  'A=1 git pull',
  "python - <<'EOF'\ngit pull\nEOF",
  'python - <<EOF # x\ngit pull\nEOF',
  'git commit -m "$(cat <<\'EOF\'\nafter a git pull\nEOF\n)"',
  'python - <<EOF\nrun(["git", "pull"])\nEOF',
  'cat > a.md <<\\EOF\nRun this:\ngit pull\nEOF',
  "cat > a.md <<'END.MD'\nRun this:\ngit pull\nEND.MD",
  "cat > a.md <<'END OF'\nRun this:\ngit pull\nEND OF",
  'cat > a.md <<EOF\r\nRun this:\r\ngit pull\r\nEOF',
  // A heredoc whose end is not found: one of two, one that never ends, and ends the shell does not take.
  'cat <<A <<B\na\nA\ngit pull\nB',
  'cat <<EOF\ngit pull',
  'cat <<EOF\n\tEOF\ngit pull\nEOF',
  'cat <<E"O"F\ngit pull\nEOF',
  'git commit -m "$(cat <<\'EOF\'\nsay "a\ngit pull\nEOF)"',
]) {
  test(`the files of ${JSON.stringify(command)} are Claude Code's to draw, whole`, async ($, on) => {
    const handed = beneath(on, { command })
    const time = engine(on)
    await start($)
    const target = RAN(ONE)
    expect(textOf(await drawn($, time, target))).toBe(WHOLE[0])
    expect(handed.at(-1)).toEqual(target.props.output)
  })
}

test("the sentence on git's step stands under each result it is true of, after the names and before what else is said", async ($, on) => {
  beneath(on, { command: 'git pull' })
  const time = engine(on)
  await start($)
  const target = (id: string) => ({ ...RAN(ONE, { diff: { ...past(ONE, 4), shared: true }, props: { tool_use_id: id } }), requestId: id }) as never
  const rows = [ONE_ROWS[0], '  ⎿  … +4 files changed', ...LISTED(1, 2, 3), '     +1 more', GIT, SHARED]
  expect(rowsOf(await drawn($, time, target('b1')))).toEqual(['Claude Code: the output', ...rows, `  ⎿  ${NOTE}`])
  expect(rowsOf(await drawn($, time, target('b2')))).toEqual(['Claude Code: the output', ...rows])
})

// As Claude Code has each of these, folded: its heads count every line, with none of the lines and no `… +1 line` (the same
// section). The last are too long to draw with their lines.
for (const [what, files, heads] of [
  ['files made and removed', [changed('a.txt'), created('b.txt', ['+a', '+b']), deleted('c.txt', ['-a'])], ['Updated a.txt +1 -1', 'Created b.txt +2', 'Deleted c.txt -1']],
  ['a diff of 41 lines', [changed('a.txt', lines('+', 41))], ['Updated a.txt +41']],
  ['diffs that are too long together', ['a.txt', 'b.txt'].map(name => changed(name, [`+${'x'.repeat(60_000)}`])), ['Updated a.txt +1', 'Updated b.txt +1']],
] as const) {
  test(`under the sentence on git's step ${what} are told by their heads alone`, async ($, on) => {
    beneath(on, { command: 'git pull' })
    const time = engine(on)
    await start($)
    const rows = rowsOf(await drawn($, time, RAN(files as unknown as Changed[]))).map(row => row.replace('\u{F15C} ', ''))
    expect(rows).toEqual(['Claude Code: the output', ...heads.map(head => `  ⎿  ${head}`), GIT, `  ⎿  ${NOTE}`])
  })
}

test('the sentence stands under files that have no diff too', async ($, on) => {
  beneath(on, { command: 'git pull' })
  const time = engine(on)
  await start($)
  expect(rowsOf(await drawn($, time, RAN([], { diff: past([], 1) })))).toEqual(['Claude Code: the output', `  ⎿  1 file changed ${OTHERS}`, ...LISTED(1), GIT, `  ⎿  ${NOTE}`])
})

/** A shell call's row (d.ts 2.1.358 ToolUse at 15400), which holds what the model asked for. */
const ROW = (id: string, command: string) =>
  ({
    plugin: 'better-tui',
    surface: 'terminal',
    component: 'ToolUse',
    requestId: id,
    props: { tool_use_id: id, tool: 'Bash', input: { command, description: 'Run x' }, isRunning: true, isErrored: false, isInterrupted: false, isExpanded: false },
    viewport: { columns: 130, rows: 40 },
  }) as never

test("a command is known by its call's row, and the transcript read only for one whose row was not drawn, once for all drawn together", async ($, on) => {
  const reads: unknown[] = []
  beneath(on, { command: 'git pull', reads })
  const time = engine(on)
  await start($)
  const result = (id: string) => ({ ...RAN(ONE, { props: { tool_use_id: id } }), requestId: id }) as never
  const isSaid = (tree: RenderElement) => rowsOf(tree).includes(GIT)

  // The row's word stands, whatever the transcript has.
  await (await $.ui.mount(ROW('b1', 'node x.mjs'))).unmount()
  expect([isSaid(await drawn($, time, result('b1'))), reads.length]).toEqual([false, 0])

  const uis = await Promise.all(['b2', 'b3', 'b4'].map(id => $.ui.mount(result(id))))
  await time.advance(1)
  expect((await Promise.all(uis.map(ui => ui.drawn()))).map(isSaid)).toEqual([true, true, true])
  await Promise.all(uis.map(ui => ui.unmount()))
  expect(reads.length).toBe(1)
})

test("a result whose command is nowhere to be read is Claude Code's, whole, takes no note, and has the transcript read once", async ($, on) => {
  const reads: unknown[] = []
  beneath(on, { calls: ['b2'], reads })
  const time = engine(on)
  await start($)
  const result = (id: string) => ({ ...RAN(ONE, { props: { tool_use_id: id } }), requestId: id }) as never
  expect([textOf(await drawn($, time, result('b1'))), textOf(await drawn($, time, result('b1')))]).toEqual([WHOLE[0], WHOLE[0]])
  expect(reads.length).toBe(1)
  expect(rowsOf(await drawn($, time, result('b2'))).at(-1)).toBe(`  ⎿  ${NOTE}`)
})

for (const [what, transcript] of [
  ['the transcript cannot be read', { deny: 'refused by the test' }],
  ['the call has no command', { value: [{ role: 'assistant', text: '', toolUses: [{ tool_use_id: 'b1', tool: 'Bash', input: {} }] }] }],
] as const) {
  test(`where ${what} a result is Claude Code's, whole`, async ($, on) => {
    beneath(on, { transcript })
    const time = engine(on)
    await start($)
    expect(textOf(await drawn($, time, RAN(ONE)))).toBe(WHOLE[0])
  })
}

/** The pieces of a file's row, each with what it is drawn in: `1` a link's address, `2` its colour, `3` its fill. */
const piecesOf = (row: RenderElement | undefined) =>
  childrenOf(row).map(piece => {
    const [link] = childrenOf(piece).filter(child => propsOf(child).href !== undefined)
    return typeof piece === 'string' ? [piece] : [textOf(piece), propsOf(link).href, propsOf(piece).color, propsOf(piece).backgroundColor]
  })
const headsOf = (tree: RenderElement) => (childrenOf(tree) as RenderElement[]).filter(row => /^ {2}⎿ {2}(?:Created|Updated|Deleted) /.test(textOf(row))).map(piecesOf)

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

// Five cells stand before a name with no diff, and ` (deleted)` takes 10; the name whole 18, 20 with its icon.
for (const [columns, name, gone] of [
  [35, '\u{F15C} docs/a-long-nam.md', '\u{F15C} docs/a-long-nam.md'],
  [34, '\u{F15C} docs/a-long-nam.md', 'docs/a-long-nam.md'],
  [32, '\u{F15C} docs/a-long-nam.md', '\u{F15C} docs/a-long-na…'],
  [22, '\u{F15C} docs/a-long-na…', '\u{F15C} docs…'],
] as const) {
  test(`in ${columns} columns a file with no diff is named ${JSON.stringify(name)}, and a deleted one ${JSON.stringify(gone)}`, async ($, on) => {
    beneath(on)
    const time = engine(on)
    await start($)
    const { filePath } = changed('docs/a-long-nam.md')
    const rowFor = async (deletedFiles: string[]) => rowsOf(await drawn($, time, RAN([], { diff: { moreFiles: 1, changedFiles: [filePath], deletedFiles }, columns })))[2]
    expect([await rowFor([]), await rowFor([filePath])]).toEqual([`     ${name}`, `     ${gone} (deleted)`])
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
  ['lines that were not screened', { screened: false }],
  ['empty lists of the files made and removed', { createdFiles: [], deletedFiles: [] }],
  // Claude Code counts the hunks' lines ("Frame" in the note).
  ['counts of the lines that are not those of its patches, or not counted', { changedLines: [{ added: 50, removed: 40 }, null] }],
] as const) {
  test(`a result with ${what} is drawn as any other`, async ($, on) => {
    beneath(on)
    const time = engine(on)
    await start($)
    const heads = headsOf(await drawn($, time, RAN([changed('a.md'), changed('b.md')], { diff }))).map(row => row.map(([text]) => text).join(''))
    expect(heads).toEqual(['a.md', 'b.md'].map(name => `  ⎿  Updated ${NAMED(name)} +1 -1`))
  })
}

// What Claude Code draws of each stands above its files (section 3 of the note; a git operation was seen in the same probe).
// Each field as the d.ts has it (BuiltinToolResults.Bash, 30967 to 31060).
for (const [what, output] of [
  ['printed to standard error too', { stderr: 'warn: to stderr' }],
  ['printed to standard error alone', { stdout: '', stderr: 'warn: to stderr' }],
  ['printed so much that it was saved to a file', { stdout: 'x\n'.repeat(40), persistedOutputPath: 'C:\\t\\abc.txt', persistedOutputSize: 90_000 }],
  ['did a git operation', { gitOperation: { branch: { ref: 'main', action: 'merged' } } }],
  ['had an exit code that means something', { returnCodeInterpretation: 'Files differ' }],
] as const) {
  test(`what a command that ${what} says above its files stays Claude Code's`, async ($, on) => {
    const handed = beneath(on)
    const time = engine(on)
    await start($)
    const target = RAN(ONE, { output })
    expect(rowsOf(await drawn($, time, target))).toEqual(['Claude Code: the output', ...ONE_ROWS, `  ⎿  ${NOTE}`])
    const { bashEditDiff, ...rest } = target.props.output
    expect(handed.at(-1)).toEqual(rest)
  })
}

// As in Claude Code (section 3 of the note), which without the files would say `(No output)` or the like there.
for (const [what, output] of [
  ['printed nothing', { stdout: '' }],
  ['was to print nothing', { stdout: '', noOutputExpected: true }],
  ['printed nothing and had an exit code that means something', { stdout: '', returnCodeInterpretation: 'Files differ' }],
] as const) {
  test(`above the files of a command that ${what} stands nothing`, async ($, on) => {
    const handed = beneath(on)
    const time = engine(on)
    await start($)
    expect(rowsOf(await drawn($, time, RAN(ONE, { output })))).toEqual([...ONE_ROWS, `  ⎿  ${NOTE}`])
    expect(handed).toEqual([])
  })
}

// Each is left to Claude Code whole, as its cells for it are not known, as it names no file, or as the plugin does not draw
// the diff.
for (const [what, files, more] of [
  ['whose list says that a file was made', ONE, { diff: { createdFiles: [changed('a.txt').filePath] } }],
  ['whose list says that a deleted file was not', [deleted('a.txt', ['-a'])], { diff: { deletedFiles: [] } }],
  ['with a file both made and removed', [{ ...created('a.txt', ['+a']), deleted: true }], {}],
  ['whose list of names is cut short', [], { diff: { ...past([], 200), moreFiles: 250 } }],
  ['with a list of names that are none', ONE, { diff: { moreFiles: 1, changedFiles: [1] } }],
  ['with no word on how many files there are more', ONE, { diff: { moreFiles: undefined } }],
  ['with more files and no name', [], { diff: { moreFiles: 3, changedFiles: undefined } }],
  ['with no file', [], {}],
  ['with no file, shared with another command', [], { diff: { shared: true } }],
  ['of a git command Claude Code takes no diff of', ONE, { diff: { skipped: true } }],
  ['with no diff to be had', [], { diff: { ...past([], 3), unavailable: true } }],
  ['with a part of the diff not to be had, shared', ONE, { diff: { unavailable: true, shared: true } }],
  ['with a field the plugin does not know', ONE, { diff: { renamedFiles: ['a.txt'] } }],
  ['with a hunk that is cut short', [{ ...changed('a.txt'), hunks: [{ ...hunkOf(['-a', '+b']), newLines: 3 }] }], {}],
  ['with a hunk of another shape', [{ ...changed('a.txt'), hunks: [{ lines: ['+a'] }] }], {}],
  ['with a file that has no path', [{ hunks: changed('a.txt').hunks }], { diff: { changedFiles: [] } }],
  ['with a file that has more to it', [{ ...changed('a.txt'), mode: '755' }], {}],
  ['with no list of files', [], { diff: { files: 'a.txt' } }],
  ['of a test run that failed', ONE, { output: { hiddenRunFailure: 'tests' } }],
  ['of one that was interrupted', ONE, { output: { interrupted: true } }],
  ['of PowerShell', ONE, { props: { tool: 'PowerShell' } }],
  ['in the full view', ONE, { props: { isExpanded: true } }],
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

/** A file with 40 lines, each of `count` declarations: 11 characters each, and 8 nodes in their colours. */
const long = (name: string, count: number) => changed(name, [...Array(39).fill(` ${'let a = 1; '.repeat(count)}`), `+${'let a = 1; '.repeat(count)}`])
const five = (count: number) => ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts'].map(name => long(name, count))

// Claude Code takes 20,000 nodes and 100,000 characters in one drawing (limits.ts), so the diffs are counted together: five
// files, as many as it lists, folded, may still be more.
for (const [what, files, output, wanted] of [
  ['five diffs in their colours', five(10), {}, 'colours'],
  ['five that are too much together in colours', five(12), {}, 'one colour'],
  ['five of nearly as many characters as fit', five(43), {}, 'one colour'],
  ['five of more', five(46), {}, 'none'],
  ['one that is too much with what the command printed', [long('a.ts', 43)], { stdout: 'x'.repeat(85_000) }, 'none'],
  ['one that is too much with what it printed to standard error', [long('a.ts', 43)], { stderr: 'x'.repeat(85_000) }, 'none'],
] as const) {
  test(`${what}: ${wanted === 'none' ? "Claude Code's own drawing" : `drawn in ${wanted}`}`, LONG, async ($, on) => {
    beneath(on)
    const time = engine(on)
    await start($)
    const tree = await drawn($, time, RAN([...files], { output }))

    if (wanted === 'none') {
      expect(textOf(tree)).toBe(WHOLE[0])
      return
    }

    const [line] = childrenOf(tree).slice(2)
    const colours = childrenOf(childrenOf(childrenOf(line)[1])[0]).slice(0, 4).map(piece => propsOf(piece).color)
    const [ink, code] = [diffInk('#0C0C0C'), codeInk('#0C0C0C')]
    expect(colours).toEqual(wanted === 'colours' ? [ink.text, code.background.declaration, ink.text, code.background.number] : [ink.text, ink.text])
    expect(nodesOf(tree)).toBeLessThanOrEqual(19_900)
  })
}
