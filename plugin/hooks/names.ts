/**
 * The names of files in plain text: how a word may be a path with a line after it, by the one rule that replies
 * (replies.ts) and every other text share.
 */

import { cellsOf } from './bar'
import { wrapped } from './breaks'
import { keeping } from './kept'
import { cutName, cutTo, type FileAt, fileAt, looksLikePath, nameIn } from './links'
import { isShownAsIs, shownLine } from './shown'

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
 * emphasis, which the screen does not show. An underscore is a mark or the name's own, so it is read both ways. What ends a
 * word is looked for from its first mark alone, or a row of full stops is read again from each of them.
 */
const WRAPS = [
  [/^(?:[(["'`<{*]|~~)*/, /(?<!['’]s|[.,;:?!'"`\]}>*]|~~)(?:['’]s|[.,;:?!'"`\]}>*]|~~)*$/],
  [/^(?:[(["'`<{*_]|~~)*/, /(?<!['’]s|[.,;:?!'"`\]}>*_]|~~)(?:['’]s|[.,;:?!'"`\]}>*_]|~~)*$/],
] as const

/** An underscore Markdown could read as emphasis: beside no letter or digit. */
export const LOOSE_UNDERSCORE = /(?:^|[^\p{L}\p{N}_])_|_(?![\p{L}\p{N}_])/u

/** Where the path and its line may stand in a word of text, the likelier first. */
function pathsIn(word: string): { from: number; to: number }[] {
  const found = WRAPS.map(([lead, trail]) => {
    const from = lead.exec(word)?.[0].length ?? 0
    let to = word.length

    for (;;) {
      // At a bracket there is nothing to take off, and of a row of them each is one turn.
      if (word[to - 1] !== ')') {
        to = from + word.slice(from, to).replace(trail, '').length
      }

      if (word[to - 1] !== ')' || (/\d/.test(word[to - 2] ?? '') && LINE.test(word.slice(from, to)))) {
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

/**
 * The folders a text's paths start from: a relative one's (`from`), null where the caller does not know it, as of an agent
 * that may work in a copy of the project; the session's (`root`), whose drive a path from `/` is on; and the home folder,
 * '' for a text with no `~`.
 */
export type Base = { from: string | null; root: string; home: string }

/** A path that says itself where it starts. */
export const WHOLE = /^(?:[a-z]:|~)?[\\/]/i

/**
 * A place in a text that may be a file's name, from its `start` to its `end`, and the file it is one of where that is there.
 * Where the folder it starts from is not known (`isPlaced` false) that is the session's file of the name: it says that the
 * name is a file's, and not which, so no click may lead to it.
 */
export type Found = { start: number; end: number; file: FileAt; isPlaced: boolean }

/** The file at `path` by a text's folders, and whether it is known to be that one. */
function placed(path: string, { from, root, home }: Base): { file: FileAt | undefined; isPlaced: boolean } {
  const isWhole = WHOLE.test(path)

  return { file: fileAt(path, isWhole ? root : (from ?? root), home), isPlaced: isWhole || from !== null }
}

/** The file a tool was given, whatever its name (`fileAt`); undefined for a relative path from a folder no one knows too. */
export function fileGiven(path: string, base: Base): FileAt | undefined {
  const { file, isPlaced } = placed(path, base)

  return isPlaced ? file : undefined
}

/** What stands between two quotes of one kind on one line, neither of them an apostrophe or a Hebrew `"` in a word. */
const QUOTED = ['"', "'", '`'].map(mark => new RegExp(`(?<=(?<![\\p{L}\\p{N}])${mark})(?=\\S)[^${mark}\\r\\n]+(?<=\\S)(?=${mark}(?![\\p{L}\\p{N}]))`, 'gu'))
/** What is a letter of a name where a text says that it is one: all but the marks of a path, a pattern's and other blanks. */
const LETTER = /[^\w\\/:.~*?<>|\s]| /g

/** What a text that is said to be a path, by its quotes or by an `@`, may name where it stands from `start` on. */
const saidAt = (text: string, start: number): Stretch[] =>
  namesIn(text)
    .filter(({ path }) => looksLikePath(path.replace(LETTER, '_')))
    .map(name => ({ ...name, start, end: start + text.length }))

/** What every path in plain text has (`looksLikePath`): most words have neither, and are not read further. */
const PATH_MARK = /[\\/]|\.[a-z]/i

/** What a word of plain text may name. A backtick is a quote there, and an `@` before a path is how a prompt mentions a file. */
function namedByWord(word: string): Stretch[] {
  if (word.length > WORD_MAX || !PATH_MARK.test(word) || word.includes('://')) {
    return []
  }

  const said = word.replace(/`/g, '"')
  const [path] = pathsIn(said)
  const mentioned = path !== undefined && said[path.from] === '@' ? saidAt(said.slice(path.from + 1, path.to), path.from + 1) : []

  return [...mentioned, ...pathsOfWord(said)]
}

/** The characters of the texts whose names are kept, the last drawn: some ten of the longest Claude Code draws. */
const KEPT_MAX = 1_000_000

const once = keeping<readonly Found[]>(KEPT_MAX)

/**
 * The names of files a plain text may hold, the likelier first of those that stand in one place: what stands in quotes,
 * then each word that reads as a path (`pathsOfWord`). Of more than `FILES_ASKED` files the names of the first alone. A text
 * is read once for as long as it is kept, as Claude Code asks for a card again at each step of a scroll.
 */
export const fileNamesIn = (text: string, base: Base): readonly Found[] => once(JSON.stringify([base.from, base.root, base.home, text]), () => foundIn(text, base))

function foundIn(text: string, base: Base): Found[] {
  const quoted = QUOTED.flatMap(quotes => [...text.matchAll(quotes)].flatMap(({ 0: said, index }) => (said.length > WORD_MAX ? [] : saidAt(said, index))))
  const words = [...text.matchAll(/\S+/g)].flatMap(({ 0: word, index }) => namedByWord(word).map(name => ({ ...name, start: index + name.start, end: index + name.end })))
  const files = new Set<string>()

  return [...quoted, ...words].flatMap(({ path, start, end }) => {
    const { file, isPlaced } = placed(path, base)

    if (file === undefined || (files.size === FILES_ASKED && !files.has(file.path))) {
      return []
    }

    files.add(file.path)
    return [{ start, end, file, isPlaced }]
  })
}

/** What a file that is there is drawn as: a `link`, or as one that `runs` when it is clicked. */
export type NameKind = 'link' | 'runs'

/** A piece of a text, as written: words, or a file's name, a link's with its address; `name` is one with its icon alone. */
export type TextPiece = { kind: 'text' | 'runs' | 'name'; text: string } | { kind: 'link'; text: string; href: string }

/** The name `text` of `file`, which is what `kind` says, undefined for a name alone. */
const nameOf = (text: string, file: FileAt | undefined, kind: NameKind | undefined): TextPiece =>
  file === undefined || kind === undefined ? { kind: 'name', text } : kind === 'link' ? { kind, text, href: file.href } : { kind, text }

/** `text` in pieces, where the file `file` that a tool was given stands from `at` to the end, there or not. */
export const piecesOfFile = (text: string, at: number, file: FileAt | undefined, kindAt: (path: string) => NameKind | undefined): TextPiece[] => [
  { kind: 'text', text: text.slice(0, at) },
  nameOf(text.slice(at), file, file && kindAt(file.path)),
]

/**
 * `text` in pieces, all of it in order: each name of `found` whose file is there, which `kindAt` says of its path, and what
 * stands between them. Of two in one place the first of `found` counts.
 */
export function piecesOf(text: string, found: readonly Found[], kindAt: (path: string) => NameKind | undefined): TextPiece[] {
  const names: (Found & { kind: NameKind })[] = []
  // Each character that is a name's already.
  const taken = new Uint8Array(text.length)

  for (const name of found) {
    const kind = kindAt(name.file.path)

    if (kind !== undefined && !taken.subarray(name.start, name.end).includes(1)) {
      names.push({ ...name, kind })
      taken.fill(1, name.start, name.end)
    }
  }

  const pieces: TextPiece[] = []
  let at = 0

  for (const { start, end, file, isPlaced, kind } of names.sort((a, b) => a.start - b.start)) {
    pieces.push({ kind: 'text', text: text.slice(at, start) }, nameOf(text.slice(start, end), file, isPlaced ? kind : undefined))
    at = end
  }

  return [...pieces, { kind: 'text' as const, text: text.slice(at) }].filter(piece => piece.text !== '')
}

/**
 * A name whole after its `icon` in `room` cells (`nameIn`), undefined where it is wider, the blanks at the ends of a link's fill
 * U+00A0, as in running text (spans.ts, `endsOf`).
 */
const wholeName = ({ kind, text }: TextPiece, icon: string, room: number): string | undefined =>
  nameIn(shownLine(text), icon, room, kind === 'link' || kind === 'runs' ? kind : 'plain')?.replace(/^ | $/g, '\u00A0')

/**
 * `pieces` as a row of one line draws them in `room` cells, and the cells they take. What stands last is cut first, and an
 * ellipsis always says so. The name it is cut at gives up what a tool row's does (`nameIn`, `cutName`): cut short it is no
 * link.
 */
export function inOneLine(pieces: readonly TextPiece[], icon: string, room: number): { pieces: TextPiece[]; cells: number } {
  const drawn: TextPiece[] = []
  let left = room

  for (const [i, piece] of pieces.entries()) {
    const isLast = i === pieces.length - 1
    // One cell for the ellipsis, where the rest does not fit.
    const most = isLast ? left : left - 1
    const whole = piece.kind === 'text' ? (cellsOf(piece.text) <= most ? piece.text : undefined) : wholeName(piece, icon, most)

    if (whole === undefined) {
      const rest = `${piece.kind === 'text' ? piece.text : shownLine(piece.text)}${isLast ? '' : '…'}`
      drawn.push(piece.kind === 'text' ? { kind: 'text', text: cutTo(rest, left) } : { kind: piece.kind === 'runs' ? 'runs' : 'name', text: cutName(rest, icon, left) })
      break
    }

    drawn.push({ ...piece, text: whole })
    left -= cellsOf(whole)
  }

  const shown = drawn.filter(({ text }) => text !== '')

  return { pieces: shown, cells: shown.reduce((sum, { text }) => sum + cellsOf(text), 0) }
}

/**
 * A row of a text, from its `start` to its `end`, and the cells it has to `spare`, where it has a `next` in its line beside the
 * one its last blank takes: that blank begins the next row, and takes a cell there, where this one is full (`wrapped`).
 */
type Row = { start: number; end: number; spare: number; next: Row | undefined }

/**
 * A tab as the most cells it takes: it leads to a multiple of 8 at most (2.1.358, observed on a prompt that Claude Code draws:
 * agent-wiki shared/notes/claude-code/2026-12-31-control-characters-in-prompts-replies-and-rows-2.1.358.md).
 */
const TAB_AT_MOST = ' '.repeat(8)

/**
 * The rows of `text` in `room` cells. One that ends within a word has no cell to spare, as more in it would move the place the
 * word is cut at. Of a line with a character whose cells are not known, a tab among them, no row is known: it stands as one,
 * which has to spare what the most cells it may take leave, and so none where it may be more than one.
 */
function rowsIn(text: string, room: number): Row[] {
  let at = 0

  return text.split('\n').flatMap((line): Row[] => {
    if (!isShownAsIs(line)) {
      const start = at
      at += line.length + 1

      return [{ start, end: at - 1, spare: room - cellsOf(shownLine(line.replaceAll('\t', TAB_AT_MOST))), next: undefined }]
    }

    const words = wrapped(line, room)
    const rows = words.map((row, i): Row => {
      const [start, after] = [at, words[i + 1]]
      at += row.length
      const isInWord = after !== undefined && !row.endsWith(' ') && !after.startsWith(' ')

      return { start, end: at, spare: isInWord ? 0 : room - cellsOf(row), next: undefined }
    })
    at++

    // Where two blanks or more go that have no room at a row's end was not seen.
    return rows.map((row, i) => Object.assign(row, { next: /(?<! ) $/.test(words[i] as string) ? rows[i + 1] : undefined }))
  })
}

/**
 * Whether `row` had `cells` to spare, which are then taken: all it has with its last blank's too, where the next row has one for
 * that blank, which may pass its own on in turn.
 */
function takes(row: Row, cells: number): boolean {
  const full: Row[] = []
  let last = row
  let more = cells

  while (last.spare < more) {
    if (last.spare + 1 < more || last.next === undefined) {
      return false
    }

    full.push(last)
    last = last.next
    more = 1
  }

  last.spare -= more

  for (const each of full) {
    each.spare = 0
    each.next = undefined
  }

  return true
}

/**
 * `pieces` with each name's text as it is to stand where the text keeps the rows it has with no look at all, for Claude Code
 * to break into `room` cells: so stands every plain text that may take more rows than one (Doofess/better-tui#136, #139). What
 * a row has to spare its names share, those that stand first before the others: first their `icon`s, then the blanks at the
 * ends of a link's fill. So a name with no room gives up its blanks, then its icon, one that runs too, and no word and no
 * link. A name that is on two rows has neither.
 */
export function inItsRows(pieces: readonly TextPiece[], icon: string, room: number): TextPiece[] {
  const rows = rowsIn(pieces.map(({ text }) => text).join(''), room)
  let [at, next] = [0, 0]
  const placed = pieces.map(piece => {
    const start = at
    at += piece.text.length

    while ((rows[next]?.end ?? at) < at) {
      next++
    }

    const row = rows[next]
    return { piece, row: piece.kind === 'text' || row === undefined || row.start > start ? undefined : row, hasIcon: false, hasEnds: false }
  })

  for (const name of placed) {
    name.hasIcon = name.row !== undefined && takes(name.row, cellsOf(icon))
  }

  for (const name of placed) {
    name.hasEnds = name.hasIcon && name.row !== undefined && name.piece.kind === 'link' && takes(name.row, 2)
  }

  return placed.map(({ piece, hasIcon, hasEnds }) => {
    const text = piece.kind === 'text' ? piece.text : `${hasIcon ? icon : ''}${shownLine(piece.text)}`
    return { ...piece, text: hasEnds ? `\u00A0${text}\u00A0` : text }
  })
}
