import { expect, test } from 'claude-code/testing'

import { splitCode } from '../hooks/code'

/**
 * Code split into its kinds in the mod's own runtime (Doofess/better-tui#117), which has no Node and no DOM and is several
 * times slower than Node: that the library loads and reads there, and how long a drawing waits for it. What it reads is
 * held by the repository's tests/code.test.mjs and tests/code-bounds.test.mjs.
 */

/** How long `splitCode` takes over `lines`, in ms, and that it does read them. */
const timeOf = (name: string, lines: string[]) => {
  const start = performance.now()
  const all = splitCode(name, lines)
  const took = performance.now() - start
  expect(all?.length).toBe(lines.length)

  return took
}

// A screenful of a component, as Claude writes one: each kind, markup, a comment over several lines and a template string.
const CODE = [
  '/**',
  ' * The rows of a card, from `first` on.',
  ' */',
  "export function rowsOf(card: Card, first = 0): Row[] {",
  '  const rows = card.lines.slice(first).map((line, at) => ({ text: line.trimEnd(), number: first + at + 1 }))',
  '',
  '  if (rows.length === 0 || card.isHidden) {',
  "    return [{ text: 'nothing to show', number: 0 }] // one row at least",
  '  }',
  '',
  '  return rows.filter(({ text }) => !/^\\s*#/.test(text))',
  '}',
  '',
  'const label = `the card has',
  '  many rows`',
  '<Box flexDirection="column" paddingLeft={2} width={columns - 4}>',
  '  <Text color={ink.dim} bold={isOpen}>{label}</Text>',
  '</Box>',
]
const linesOf = (count: number, mark: string) => Array.from({ length: count }, (_, i) => (i % 40 === 0 ? `// ${mark} ${i}` : (CODE[i % CODE.length] as string)))

test('code is split into its kinds in the mod itself', () => {
  expect(splitCode('a.ts', ['const a = "b" // c'])).toEqual([
    [
      { text: 'const', kind: 'declaration' },
      { text: ' a = ', kind: 'plain' },
      { text: '"b"', kind: 'string' },
      { text: ' ', kind: 'plain' },
      { text: '// c', kind: 'comment' },
    ],
  ])
})

// A drawing waits while its code is read. Beside each bound, what the owner's PC takes (2.1.358); GitHub's Windows runner,
// where a test has 5 s, takes up to three times as long. So each input has a test of its own.
test('a screenful is read at once, 1,000 lines in a blink, and the same lines again in no time', () => {
  const lines = linesOf(1000, 'a')
  expect(timeOf('a.tsx', linesOf(40, 'b'))).toBeLessThan(200) // 7 ms
  expect(timeOf('a.tsx', lines)).toBeLessThan(1500) // 120 ms
  expect(timeOf('a.tsx', [...lines])).toBeLessThan(50) // 0.1 ms
})

test('10,000 lines, and a line of 20,000 characters, take no longer than what is read of them', () => {
  expect(timeOf('a.tsx', linesOf(10_000, 'c'))).toBeLessThan(2500) // 235 ms
  expect(timeOf('a.ts', ['const a = b("c", 1);'.repeat(1000)])).toBeLessThan(50) // 0.1 ms, as none of it is read
})

// The two slowest of 70 marks, brackets, quotes and words, each alone on its lines, in all 13 languages and at four lengths of
// line (a sweep of this runtime, 2026-12-31): each about 1,100 ms.
for (const [name, unit] of [
  ['a.md', '['],
  ['a.js', '`${'],
] as const) {
  test(`lines of nothing but ${unit} in ${name} end in bounded time`, { timeoutMs: 20_000 }, () => {
    expect(timeOf(name, Array.from({ length: 2000 }, () => unit.repeat(40).slice(0, 40)))).toBeLessThan(8000)
  })
}
