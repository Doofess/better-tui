/**
 * The names of files in plain text: how a word may be a path with a line after it, by the one rule that replies
 * (replies.ts) and every other text share.
 */

import { looksLikePath } from './links'

/** The most files one text asks for, always the same ones, so that a second draw asks for no more. */
export const FILES_ASKED = 200
/** The longest word read for a path or an address: neither may be so long (links.tsx). */
export const WORD_MAX = 4096

/** What may stand before a text of its own: after anything else it is the end of a longer one (`a/b`, `x=b`). */
export const BEFORE = /^[\s([{<>"'\u2018\u201C\u2013\u2014\u2192*_~:,;|]?$/

/** A path and the line after it, '' for none. */
export type Named = { path: string; line: string }

/** The line after a path, as compilers and editors write one, or as a web page does (`#L12`). */
const LINE = /(?::\d+(?::\d+)?|\(\d+(?:,\d+)?\)|#L(\d+))$/
/** The same or a range of lines after a path in backticks or in a link, where a blank may be part of the name. */
const LINES = /(?<=\S)(?::\d+(?::\d+|-\d+)?|\(\d+(?:,\d+)?\)|#L(\d+)(?:-L?(\d+))?)$/

/** A page's line or lines written as the others are: `#L12` is `:12`, `#L12-L20` is `:12-20`. */
export const lineOf = (from: string | undefined, to: string | undefined): string => (from === undefined ? '' : `:${from}${to === undefined ? '' : `-${to}`}`)

/** `text` as a path and the line `rule` finds after it. */
function splitLine(text: string, rule = LINE): Named {
  const found = rule.exec(text)

  return found === null ? { path: text, line: '' } : { path: text.slice(0, found.index), line: lineOf(found[1], found[2]) || found[0] }
}

/** What a text that is a path may name: a file with a line after it, but first one whose own name ends so, `LICENSE(1)`. */
export function namesIn(text: string): Named[] {
  const split = splitLine(text, LINES)

  return split.line.startsWith('(') ? [{ path: text, line: '' }, split] : [split]
}

/**
 * What stands around a path in a word of text: brackets, quotes, what ends a sentence, an `'s`, and the marks of
 * emphasis, which the screen does not show. An underscore is a mark or the name's own, so it is read both ways.
 */
const WRAPS = [
  [/^(?:[(["'`<{*]|~~)*/, /(?:['’]s|[.,;:?!'"`\]}>*]|~~)*$/],
  [/^(?:[(["'`<{*_]|~~)*/, /(?:['’]s|[.,;:?!'"`\]}>*_]|~~)*$/],
] as const

/** An underscore Markdown could read as emphasis: beside no letter or digit. */
export const LOOSE_UNDERSCORE = /(?:^|[^\p{L}\p{N}_])_|_(?![\p{L}\p{N}_])/u

/** Where the path and its line may stand in a word of text, the likelier first. */
function pathsIn(word: string): { from: number; to: number }[] {
  const found = WRAPS.map(([lead, trail]) => {
    const from = lead.exec(word)?.[0].length ?? 0
    let to = word.length

    for (;;) {
      to = from + word.slice(from, to).replace(trail, '').length

      if (LINE.test(word.slice(from, to)) || word[to - 1] !== ')') {
        return { from, to }
      }

      to--
    }
  })
  const [own, bare] = found

  return own === undefined || bare === undefined || (own.from === bare.from && own.to === bare.to) || LOOSE_UNDERSCORE.test(word.slice(bare.from, bare.to)) ? found.slice(0, 1) : found
}

/** A path as a text names it, from its `start` to its `end`, its line with it. */
export type Stretch = Named & { start: number; end: number }

/** What a word of text, whole between two blanks, may name, the likelier first: each reads as a path, and is no end of a longer text. */
export function pathsOfWord(word: string): Stretch[] {
  return pathsIn(word)
    .map(({ from, to }) => ({ start: from, end: to, ...splitLine(word.slice(from, to)) }))
    .filter(({ path, start }) => looksLikePath(path) && BEFORE.test(word[start - 1] ?? ''))
}
