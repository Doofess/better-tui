import { expect, test } from 'claude-code/testing'

import { splitWhole } from '../hooks/code'

/**
 * Code split into its kinds in the mod's own runtime (Doofess/better-tui#117), which has no Node and no DOM and is several
 * times slower than Node: that the library loads and reads there, and how long a drawing waits for it. What it reads is
 * held by the repository's tests/code.test.mjs and tests/code-bounds.test.mjs.
 */

const splitCode = (name: string, lines: string[]) => splitWhole(name, [{ lines, isTop: false }])?.[0]

/** How long `splitWhole` takes over `lines`, in ms, and that it does read them, or that they are too much for it. */
const timeOf = (name: string, lines: string[], isRead = true) => {
  const start = performance.now()
  const all = splitCode(name, lines)
  const took = performance.now() - start
  expect(all?.length).toBe(isRead ? lines.length : undefined)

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
// Each line with its number at its end, as the same line again is not read again.
const linesOf = (count: number) => Array.from({ length: count }, (_, i) => `${CODE[i % CODE.length]} // ${i}`)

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
test('a screenful is read at once, and 1,000 lines in a blink', () => {
  expect(timeOf('a.tsx', linesOf(40))).toBeLessThan(200) // 7 ms
  expect(timeOf('a.tsx', linesOf(1000))).toBeLessThan(1500) // 120 ms
})

test('10,000 lines, and a line of 20,000 characters, take no time, as none of them is read', () => {
  expect(timeOf('a.tsx', linesOf(10_000), false)).toBeLessThan(50) // 0.1 ms
  expect(timeOf('a.ts', ['const a = b("c", 1);'.repeat(1000)])).toBeLessThan(50) // 0.1 ms
})

// The two slowest of 70 marks, brackets, quotes and words, each alone on its lines, in all 13 languages and at four lengths of
// line (a sweep of this runtime, 2026-12-31): each about 1,000 ms. The second turns out too much on the way.
for (const [name, unit, isRead] of [
  ['a.md', '[', true],
  ['a.js', '`${', false],
] as const) {
  test(`lines of nothing but ${unit} in ${name} end in bounded time`, { timeoutMs: 20_000 }, () => {
    // As many as one call reads, each with its number at its end, as the same line again is not read again.
    expect(timeOf(name, Array.from({ length: 1600 }, (_, i) => unit.repeat(40).slice(0, 35) + String(i).padStart(5)), isRead)).toBeLessThan(8000)
  })
}
