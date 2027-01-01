/**
 * Links and files in Claude's replies (Doofess/better-tui#65): the Markdown Claude Code draws in place of a reply's own,
 * where each web link and each file that opens is a link with an icon. It changes single places of the reply's text
 * (markdown.ts finds it) and leaves the rest byte for byte; what it cannot write back exactly stays as written.
 */

import { type FileAt, fileAt, looksLikePath, placeAt, relative, webLink, type What } from './links'
import { blocksOf, cellEndsIn, definitionName, definitionsIn, FENCE_START, hasEnds, matchAt, type Part, partsOf, type Run, targetAt, unescaped } from './markdown'
import { BEFORE, FILES_ASKED, lineOf, LOOSE_UNDERSCORE, type Named, namesIn, pathsOfWord, type Stretch, WORD_MAX } from './names'
import { INDENT } from './parts'
import { blocksWith, type Icon, iconTables, type ReplyBlock, withSwaps, type Written } from './pieces'
import { shownMarkdown } from './shown'
import { cutIcons } from './tables'

/**
 * What a reply is linked with: each icon with the blanks after it, the host of the session's own GitLab, null for none
 * (`shortAddress`), the folders its paths start from (the one the session started in, and the home folder), whether a click
 * on the file at a path would run it, whether this is a Mac, and the lookup.
 */
export type Linking = {
  runs: (path: string) => boolean
  isMac: boolean
  web: string
  file: string
  ownGitlab: string | null
  root: string
  home: string
  whatIsAt: (path: string) => What | Promise<What>
}

/**
 * What stands from `start` to `end` becomes `text`, or `besideCode` where what is drawn before it ends in a backtick, which
 * would join its own. `icon` is the one the text holds, and `runs` the name of a file that runs, which is all that stands
 * after the first `lead` characters. `bare` is what it becomes with no icon, where that is other than the text less its icon.
 */
type Change = { start: number; end: number; text: string; besideCode?: string; icon?: Icon; runs?: { name: string; lead: number }; bare?: Pick<Change, 'text' | 'besideCode'> }

/**
 * The changes that make one link, or none, where each of `files` is there as a file, each of `folders` as a folder, each
 * path of `without` was looked up and is no file, and of each list of `every` one holds (never written out in each
 * combination, which takes all memory at 20 links in one label). `isWord`: code that is a file only if one happens to have
 * its name.
 */
type Reading = { files: string[]; folders?: string[]; without?: string[]; every?: Reading[][]; changes: Change[]; isWord?: boolean }

/** A place that may be a link: its readings, the first that holds counts. */
type Place = Reading[]

/** The changes of all the readings of a place. */
const changesOf = (place: Place): Change[] => place.flatMap(({ changes }) => changes)

/** What a reading asks for, the likelier first. */
const askedBy = ({ files, folders = [], without = [], every = [] }: Reading): string[] => [...files, ...folders, ...without, ...every.flat().flatMap(askedBy)]

/**
 * `text` in a label, each character Markdown would read there as its own written so that it comes out as itself. A `(`
 * after a `]` too: some read a label's `\]` as `]` first (marked 15), and `[id](modal)` would be a link in the link.
 */
const asText = (text: string): string => text.replace(/[\\`*_[\]~<&|]|(?<=\])\(/g, '\\$&')

/** `text` out of its link, its marks written by `as`, each web address in it in angle brackets: in one alone a \ before a mark is its own. */
function asLabelText(text: string, as = asText): string {
  let at = 0
  let written = ''

  for (const { 0: found, index } of text.matchAll(/https?:\/\/[^\s<>|`\\]+/gi)) {
    const end = index + addressEnd(found)
    written += `${as(text.slice(at, index))}<${text.slice(index, end)}>`
    at = end
  }

  return `${written}${as(text.slice(at))}`
}

/** A label's text, less its backticks and the backslashes before its marks. */
const plainLabel = (label: string): string => unescaped(label.replace(/`+/g, '')).trim()

/** The code and the escaped marks of a label, which emphasis passes over. */
const LITERAL = /(?<!`)(`+)(?!`)([\s\S]*?[^`])\1(?!`)|\\([!-/:-@[-`{-~])/g
/** Emphasis or a strike in a label, whole. */
const EMPHASIS = /(\*{1,3}|~~)(?=[^\s*~])([\s\S]*?[^\s*~])\1|(?<![\p{L}\p{N}_])(_{1,3})(?=[^\s_])([\s\S]*?[^\s_])\3(?![\p{L}\p{N}_])/gu

/** A label as the screen shows it, in one line: without the marks of its code, its emphasis, its images and its own links. */
function shownLabel(label: string): string {
  const kept: string[] = []
  const hold = (text: string) => `\0${kept.push(text) - 1}\0`
  let text = label
    .replace(LITERAL, (_, _ticks, code?: string, mark?: string) => hold(mark ?? code?.trim() ?? ''))
    .replace(/!?\[([^[\]]*)\]\([^()]*\)/g, '$1')
    .replace(/<([a-z][a-z\d+.-]*:[^\s<>]*)>/gi, '$1')

  // Each turn takes off the outermost marks; a label too long to be one keeps them.
  for (let before = ''; before !== text && text.length <= WORD_MAX; ) {
    before = text
    text = text.replace(EMPHASIS, (_, _star, inStar?: string, _line?: string, inLine?: string) => inStar ?? inLine ?? '')
  }

  return text
    .replace(/\0(\d+)\0/g, (_, i) => kept[Number(i)] ?? '')
    .replace(/\s*[\r\n]\s*/g, ' ')
    .trim()
}

/** Whether a piece of a label reads the same by itself: no emphasis or brackets in it start or end in another piece. */
function isWhole(piece: string): boolean {
  let text = piece.replace(LITERAL, 'x').replace(/!?\[[^[\]]*\](?:\([^()]*\))?|<[^<>]*>/g, 'x')

  for (let before = ''; before !== text && text.length <= WORD_MAX; ) {
    before = text
    text = text.replace(EMPHASIS, 'x')
  }

  return !/[*~`[\]<]|(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/u.test(text)
}

/** `text` as inline code, between more backticks than it holds in a row. */
function asCode(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map(({ length }) => length))
  const fence = '`'.repeat(longest + 1)
  const gap = /^`|`$/.test(text) ? ' ' : ''

  return `${fence}${gap}${text}${gap}${fence}`
}

/** What of Markdown as written could make a link or emphasis of it, past what a `\` writes and code: an underscore in a word is its own. */
const LIVE_MARKS = /\\[\s\S]|(?<!`)(`+)(?!`)(?:[\s\S]*?[^`])\1(?!`)|[*~[\]]|(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])|<(?=[a-z/!?])/giu

/**
 * `raw`, Markdown of a link that is taken off, as text in which each `|`, backtick and line break stands as it did, so that the
 * lines around it are split and end where they did: no link, in it neither, and no address of a file, but its path. Only marks
 * that would be read as more than text get a `\`, those of emphasis where it is no `isEmphasis`.
 */
function asStood(raw: string, isEmphasis = isWhole(raw)): string {
  const asOwn = (text: string) => text.replace(LIVE_MARKS, mark => (/^(?:\\.|`)/s.test(mark) || (isEmphasis && /[*_~]/.test(mark)) ? mark : `\\${mark}`))
  const own = (text: string) => asLabelText(text.replace(FILE_ADDRESSES, withoutScheme), asOwn)
  let said = ''
  let past = 0

  // Each link in the label of one is read by itself, which in one too long to be a label could take all day: there its marks are text.
  for (const { kind, start, end, text } of (raw.length <= WORD_MAX ? partsOf(raw) : undefined) ?? []) {
    const target = kind === 'brackets' && raw[end] === '(' ? targetAt(raw, end) : undefined
    const isLink = target !== undefined || (kind === 'tag' && text !== '')

    if (start < past || !(isLink || kind === 'code')) {
      continue
    }

    // Of an image Claude Code draws the address too, and not its `!`.
    const isImage = target !== undefined && raw[start - 1] === '!' && raw[start - 2] !== '\\'
    said += own(raw.slice(past, isImage ? start - 1 : start))
    past = target?.end ?? end
    said += target !== undefined ? linkAsStood(text, raw.slice(end, past), isImage) : kind === 'code' ? raw.slice(start, end).replace(FILE_ADDRESSES, withoutScheme) : own(text)
  }

  return `${said}${own(raw.slice(past))}`
}

/**
 * A link as `asStood` has it: its `label`, and what stands after it, `rest`, where that holds a `|`, a backtick or a line break,
 * where the label holds a `|` and the link has a title, and where there is no label, as Claude Code draws these:
 * `x (setup.exe) ("a|b")`. Of a link with no title it draws the label alone; an address there that holds a `|` is drawn all the
 * same, as nothing else would keep that.
 */
function linkAsStood(label: string, rest: string, isImage = false): string {
  const said = asStood(label)
  const isNamed = said.trim() !== ''
  const isHeld = !isImage && isNamed && !/[|`\r\n]/.test(rest) && !(label.includes('|') && (targetAt(rest, 0)?.title ?? '') !== '')

  return isHeld ? said : `${said}${targetAsStood(rest, isNamed)}`
}

/** What stands after a link's label, `rest`, as `asStood` has it: ` (setup.exe) ("a|b")`, the address in no brackets where no label `isNamed` before it. */
function targetAsStood(rest: string, isNamed = true): string {
  const title = targetAt(rest, 0)?.title ?? ''
  const [, before = '', held = '', after = ''] = /^\((\s*)([\s\S]*?)(\s*)\)$/.exec(rest) ?? []

  // Brackets after it, a name, are no target: `[x][a|b]`.
  if (held === '') {
    return asStood(rest)
  }

  const gap = (blanks: string, usual: string) => (/[\r\n]/.test(blanks) ? blanks : usual)
  const written = held.slice(0, held.length - title.length).replace(/^<([\s\S]*)>$/, '$1')
  const address = asStood(written, false)
  const named = title === '' ? '' : `${gap(/^\s*/.exec(title)?.[0] ?? '', ' ')}("${asStood(title.trim().slice(1, -1), false)}")`

  return `${isNamed ? `${gap(before, ' ')}(${address})` : `${gap(before, '')}${address}`}${named}${gap(after, '')}`
}

/** Whether code in a label can stand there as text: not blanks alone, a line break, or a table's `\|`. */
const isPlainCode = ({ text }: Part): boolean => text.trim() !== '' && !/[\r\n]|\\\|/.test(text)

/**
 * A web address that reads the same alone and in a link: no character that ends one of the two for Claude Code, or that
 * stands for a part to fill in (`{id}`), and no brackets but pairs.
 */
const PLAIN_ADDRESS =
  /^https?:\/\/[a-z\d](?:[^\s()<>"`{}|\\^*[\]\u2010-\u2027\u3000-\u303F\uFF00-\uFF65]|\((?:[^\s()<>"`{}|\\^*[\]]|\([^\s()<>"`{}|\\^*[\]]*\))*\))*$/i
/** A second address in one, after a mark that may part them or right at its start. */
const TWO_ADDRESSES = /(?:[,;]|^https?:\/\/)https?:/i

/** What a site's name ends in where it stands alone, so that a file's name (`README.md`) is none. */
const SITE = /^(?:[a-z\d-]+\.)+(?:com|org|net|io|dev|ai|app|co|me|info|edu|gov)$/i
/** An address with its scheme or from its `www.`; a site and a path. */
const ADDRESS = /^(?:https?:\/\/|www\.)\S+$/i
const SITE_PATH = /^(?:[a-z\d-]+\.)+[a-z]{2,}(?::\d+)?\/\S*$/i

/** Whether a label reads as a web address, so that it must be its link's own. */
const isAddress = (name: string): boolean => ADDRESS.test(name) || SITE_PATH.test(name) || SITE.test(name)

/** An address less what does not change where it leads: its scheme, `www.`, the case of its site, a last `/`. */
const bareAddress = (address: string): string =>
  address
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/^[^/?#]*/, site => site.toLowerCase())
    .replace(/\/$/, '')

/** What a character beside emphasis marks must be for them to read the same beside a link: a blank, a mark, or none. */
const NO_LETTER = /^[\s\p{P}\p{S}]?$/u

/**
 * Whether a link may stand from `start` to `end` of `text`: what is before it leaves its `[` alone, and emphasis around
 * it holds. Emphasis marks read by the characters beside them, and a link puts a mark, `[` and `)`, where the text may
 * have a letter; so marks right before and after it must be a pair, or on one side alone and of one kind, and what is
 * past them no letter, nor a mark where one before could end there.
 */
function canLink(text: string, start: number, end: number): boolean {
  let before = start
  let after = end

  while (/[*_~]/.test(text[before - 1] ?? '')) {
    before--
  }

  while (/[*_~]/.test(text[after] ?? '')) {
    after++
  }

  if (/[!\\\]]/.test(text[start - 1] ?? '') || !NO_LETTER.test(text[before - 1] ?? '') || !NO_LETTER.test(text[after] ?? '')) {
    // With no emphasis marks a letter may stand beside a link.
    return before === start && after === end && !/[!\\\]]/.test(text[start - 1] ?? '')
  }

  const marks = text.slice(before, start)
  const closing = [...text.slice(end, after)].reverse().join('')
  const isPair = marks === closing || ((marks === '' || closing === '') && /^(.?)\1*$/.test(marks + closing))

  // Marks after it alone end what some before it start.
  if (marks === '' && closing !== '' && !text.slice(0, before).includes(closing.charAt(0))) {
    return false
  }

  return isPair && (marks === '' || /^\s?$/.test(text[before - 1] ?? '') || !text.slice(0, before).includes(marks.charAt(0)))
}

/**
 * The addresses of files, each up to a quote, a backtick or a bracket with no other of its pair. A terminal makes a link of
 * one it sees, in code too (Windows Terminal 1.25.3551.0, read in its source: any `file://` address). An underscore before it
 * may be emphasis, which does not show, but after a letter it is a word's.
 */
const FILE_ADDRESSES = /(?<![\p{L}\p{N}]_*)file:\/\/(?:[^\s<>"'`[\]\u2018-\u201F]|\[[^\s<>"'`[\]\u2018-\u201F]*\])*/giu
/** The start of each, and one from its start. */
const FILE_SCHEME = /(?<![\p{L}\p{N}]_*)file:\/\//giu
const FILE_ADDRESS = new RegExp(FILE_ADDRESSES.source, 'iuy')
/** As far as a terminal reads such an address (Windows Terminal's own pattern, as above): sooner than a name may end, at a `(`, a `[` or a `\`. */
const SEEN_ADDRESS = /^file:\/\/[-\w+&@#/%?=~|$!:,.;]*[\w+&@#/%=~|$]/i
/** What ends in a web address a terminal reads on, by the same pattern. */
const IN_SEEN_ADDRESS = /\b(?:https?|ftp):\/\/[-\w+&@#/%?=~|$!:,.;]*$/i

/** The end of the address at the start of `text`: what ends a sentence, wraps the address or writes the mark after it is no part of it. */
function addressEnd(text: string): number {
  let end = text.search(/[\s<]|$/)
  const count = (mark: string) => text.slice(0, end).split(mark).length

  for (;;) {
    const last = text[end - 1] ?? ''

    if (/[?!.,:;*_'"~\\]/.test(last) || (last === ')' && count(')') > count('(')) || (last === ']' && count(']') > count('['))) {
      end--
    } else {
      return end
    }
  }
}

/** What goes on with a path or a word right after code in backticks, past the marks of emphasis: `src/` or `LICENSE` is then a part. */
const GOES_ON = /^[*_~]*(?:[\p{L}\p{N}\\/@#=+([{-]|\.[\p{L}\p{N}_`\\/]|:[\\/])/u

/**
 * Whether a link's label, whole, reads as a path: a word that is one or ends in a slash, a name that starts with a dot,
 * or, as a name may hold blanks, what holds a slash and has an ending after it (`my notes/plan.md`).
 */
const readsAsPath = (label: string): boolean => looksLikePath(label) || /^(?:\S+[\\/]|\.[a-z][\w-]*|[^\\/]*[\\/].*\.[a-z][a-z\d]*)$/i.test(label)

/** A line said in words after a path in a label: `(line 3)`, `, lines 3-5`, `at line 3`, `(L3-L5)`. */
const SAID_LINE = /(?<=[^\s,:])(?:[\s,:]+[([]?|[([])(?:(?:at|on|from) )?(?:lines? |L)\d+(?: ?(?:[-\u2013,]|to|and) ?L?\d+)*[)\]]?$/i

/**
 * What code in backticks holds that no file's name does, as most of it is a command or an expression: a line break, a
 * pattern's or a tag's mark, a quote (but an apostrophe, `Claude's plan.md`), an address, an option's `-`. It is never
 * looked up.
 */
const NO_NAME = /[\r\n*<>|"`]|(?<![\p{L}\p{N}])'|'(?![\p{L}\p{N}])|:\/\/|^-/u

/** What ends in a web address that goes on: `[x](a.exe)` right after one is a part of it. A link's own target is none. */
const IN_ADDRESS = /(?<!\]\()(?:https?:\/\/|www\.)[^\s<]*$/i

/**
 * Whether a part is an address of another scheme than the web's in angle brackets, a link: a file's, and also a file's name
 * with a `:` and anything after it, as that name is taken for the scheme (`<run.py:3-5>`). One letter alone is a drive.
 */
const isTagLink = ({ kind, text }: Part): boolean => kind === 'tag' && /^[a-z][a-z\d+.-]+:/i.test(text)

/** `text` with what an address writes as `%20` read as what it stands for; as it is where it is no such text. */
function decoded(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/**
 * A link's target without its `file:`: `file:///C:/a.ts`, its `:` as `%3A` too and with any number of slashes, or
 * `file:///home/u/a.ts`. One on another PC (`file://server/a.ts`) becomes that PC's path, `//server/a.ts`.
 */
const withoutScheme = (address: string): string =>
  address
    .replace(/^file:[\\/]{2}localhost(?=[\\/])/i, 'file://')
    .replace(/^file:[\\/]*(?=[a-z](?::|%3a))/i, '')
    .replace(/^file:(?:[\\/]{2}(?=[\\/]))?/i, '')

/** What a link's target may name; `isWhole` where a `#` and what follows it are read as the name's own. */
type Target = Named & { isWhole: boolean }

/**
 * The files a link's target may name, the likelier first, each with its line. An address's part after its `#` is a line or
 * a place in the file; where it goes on as a path does, the `#` may be the name's own (`C#/a.cs`).
 */
function targetFiles(address: string): Target[] {
  const path = withoutScheme(address)

  // Another scheme's address, `mailto:`, and no line, `bar.ts:12`.
  if (/^[a-z][a-z\d+.-]+:(?!\d)/i.test(path)) {
    return []
  }

  const [before = ''] = path.split('#', 1)
  const place = path.slice(before.length)
  const [, from, to] = /^#L(\d+)(?:C\d+)?(?:-L?(\d+))?/.exec(place) ?? []
  const names = namesIn(decoded(before)).map(name => ({ ...name, line: name.line || lineOf(from, to), isWhole: false }))

  return /[./]/.test(place) ? [...names, ...namesIn(decoded(path)).map(name => ({ ...name, isWhole: true }))] : names
}

/** The path and line a file's address says; as the address writes it where a mark in it would end code or a table's cell. */
function pathOf(address: string): string {
  const [named] = targetFiles(address)
  const path = named === undefined ? '' : `${named.path}${named.line}`

  return path === '' || /[`|\p{Cc}]/u.test(path) ? withoutScheme(address) : path
}

/**
 * Whether a label can stand as text of its own after `before`, out of its link (`besideLabel`): it starts no list, heading
 * or table, holds no address and no HTML, its emphasis is all of it or none, and emphasis right before it starts with a
 * word.
 */
function isLoneText(label: string, before: string): boolean {
  const words = label
    .replace(/(`+)[^`]*\1/g, 'x')
    .replace(/\\[!-/:-@[-`{-~]/g, 'x')
    .replace(/(?<=[\p{L}\p{N}])_+(?=[\p{L}\p{N}])/gu, '')
  const isEmphasis = /^(\*{1,3}|_{1,3}|~~)(?![\s])[^*_~]*[^\s*_~]\1$/.test(words)

  return (
    !/^(?:[\s#>+=|:[\]-]|\d+[.)]|~~~|```)|:\/\/|www\.|[<>|]|\S@\S|\\$|\s$/i.test(label) &&
    (isEmphasis ? /(?:^|\s)$/.test(before) : !/[*_~]/.test(words) && BEFORE.test(before.slice(-1)) && !/[^\s*_~][*_~]+$/.test(before.slice(-WORD_MAX)))
  )
}

/** Where the path a link's target names is on this PC, `never` where no link may lead there. */
function placeOf(path: string, { root, home }: Linking): FileAt | 'never' | undefined {
  const place = placeAt(path, root, home)
  // `next.js/` is a folder's path, barred by its name: what is there says whether it is one.
  const bare = path.replace(/(?:[\\/]\.?)+$/, '')

  return place === 'never' && bare !== '' && bare !== path ? (placeAt(bare, root, home) ?? place) : place
}

/** Whether an address with no scheme reads as a site's, though `.com` runs: `www.example.com`, `example.com/a?b`. */
function isSite(address: string, { runs }: Linking): boolean {
  const [host = ''] = address.split(/[/:?#]/, 1)
  const isNamed = SITE.test(host) || /^www\.[a-z\d.-]+$/i.test(host)

  return isNamed && (/\.com$/i.test(host) || !runs(host)) && !/(?:^|[\\/])\.\.(?:[\\/]|$)/.test(decoded(address))
}

/**
 * What bars a link to `address`, undefined for nothing: a click on it could run something, or reach another PC or a
 * device. `running` are the files it could run, `isDocument` where only a name with the address's `#` in it is one, and
 * `asWritten` the readings in which the link stays, all of it looked up: a folder, which runs nothing, a site no file has
 * the name of, or a document that is there, with no file of the whole name.
 */
function barTo(address: string, linking: Linking): { running: string[]; isDocument: boolean; asWritten: Reading[] } | undefined {
  const isOfSite = isSite(address, linking)
  // A site's port and its query are no part of a file's name, nor for a terminal is what comes after any `?`.
  const read = isOfSite ? address.replace(/^([^/:?#]+):\d+/, '$1').replace(/\?.*$/s, '') : address
  const targets = targetFiles(read).map(target => ({ ...target, file: placeOf(target.path, linking) }))
  const pathsOf = (isWhole: boolean) => targets.flatMap(({ file, isWhole: is }) => (is === isWhole && file !== undefined && file !== 'never' ? [file.path] : []))
  const own = pathsOf(false).filter(linking.runs)
  const wholes = pathsOf(true).filter(linking.runs)
  const isNever = targets.some(({ file }) => file === 'never')
  const cut = targets.flatMap(({ path }) => (path.includes('?') ? (fileAt(path.slice(0, path.indexOf('?')), linking.root, linking.home) ?? []) : []))
  const isCut = cut.some(({ path }) => linking.runs(path))
  const running = [...own, ...wholes]

  if (!isNever && !isCut && running.length === 0) {
    return undefined
  }

  const isDocument = !isNever && !isCut && own.length === 0 && !isOfSite
  const asWritten = (): Reading[] => {
    if (isNever || isCut) {
      return []
    }

    if (isOfSite) {
      return [{ files: [], without: running, changes: [] }]
    }

    // With no path before the `#`, a place in Claude's own text (`#install.sh`), there is nothing more to be there.
    const isFolder: Reading = { files: [], folders: isDocument ? pathsOf(false) : own, without: wholes, changes: [] }
    return isDocument ? [...pathsOf(false).map(path => ({ files: [path], without: wholes, changes: [] })), isFolder] : [isFolder]
  }

  return { running, isDocument, asWritten: asWritten() }
}

/**
 * What a run is: a reply's `text`, a `guarded` stretch that is not sure to be read as one, of which only what may not stay
 * as written is changed (`unlinked` below), or a link's `definition`, which Claude Code writes out (2.1.358, observed:
 * agent-wiki shared/notes/claude-code/2026-12-30-marked-version-and-images-in-replies-2.1.358.md, section 1) and others
 * hide: its addresses are text, and it stays a definition.
 */
type Kind = 'text' | 'guarded' | 'definition'

/** The places of one run that may be links, in order. `definitions`: the reply's (`definitionsIn`), null where it holds none. */
function placesIn({ at, text, table }: Run, kind: Kind, linking: Linking, definitions: ReadonlyMap<string, string[]> | null): Place[] {
  const isDefinition = kind === 'definition'
  // As the text it is written out as, a definition may hold a link where its address stands: `[1]: [x](setup.exe)`. That of a
  // file loses its scheme alone (`isWrittenOut`).
  const isLinkThere = (part: Part) => part.start > 0 && (part.kind === 'brackets' ? text[part.end] === '(' : isTagLink(part) && !/^file:\/\//i.test(part.text))
  const parts = isDefinition ? (partsOf(text) ?? []).filter(isLinkThere) : partsOf(text)
  const places: Place[] = []

  if (parts === undefined || FENCE_START.test(text)) {
    return places
  }

  /** Whether backticks may come or go up to `end`, in pairs, with the row of a table there split as it was. */
  const mayTick = (end: number): boolean => table === undefined || at + end <= table.ticksTo
  /** Whether the row of a table is split as it was with `to` in place of what stands from `start` to `end`, by the backticks of both. */
  const keepsTicks = (start: number, end: number, to: string): boolean => (mayTick(end) ? hasEnds(to) : !`${text.slice(start, end)}${to}`.includes('`'))
  /** Whether the row of a table in which a change is made is split as it was: by its backticks, by each `|` and, in text, by where its lines end. */
  const keepsCells = ({ start, end, text: to, besideCode = to, bare }: Change): boolean => {
    const own = text.slice(start - at, end - at)
    const endsOf = (written: string) => `${cellEndsIn(written)} ${table?.isText ? written.split(/\r\n|\r|\n/).length : ''}`
    return [to, besideCode, bare?.text ?? to, bare?.besideCode ?? to].every(written => keepsTicks(start - at, end - at, written) && endsOf(written) === endsOf(own))
  }

  /**
   * `shown` as a label's text (`asLabelText`) in place of what stands from `start` to `end`, and the `name` it then shows. In a
   * table's cell one whose backticks would move its end, as a single one has none, is the `label` as Claude wrote it, where
   * that holds no link and no other backtick stands beside it, and else has none.
   */
  const labelText = (shown: string, start: number, end: number, label: string): { written: string; name: string } => {
    const written = asLabelText(shown)

    if (table === undefined || keepsTicks(start, end, written)) {
      return { written, name: shown }
    }

    if (text[start - 1] !== '`' && text[end] !== '`' && label !== '' && !/[[<]|:\/\/|www\./i.test(label)) {
      return { written: label, name: shown }
    }

    const name = shown.replace(/`/g, '')
    return { written: asLabelText(name), name }
  }

  const change = (start: number, end: number, to: string, icon?: Icon): Change => ({ start: at + start, end: at + end, text: to, ...(icon === undefined ? {} : { icon }) })
  /** Whether a \ that is no text itself stands right before `start`. */
  const isEscapedAt = (start: number): boolean => (/\\*$/.exec(text.slice(Math.max(0, start - WORD_MAX), start))?.[0].length ?? 0) % 2 === 1
  const fileLink = (shown: string, { href }: FileAt, title = '', marks = '', icon = linking.file) => `[${icon}${marks}${asText(shown)}${marks}](${href}${title})`

  /**
   * What stands from `start` to `end` as `shown` alone, after the file icon where the file is there: inline code, which
   * Claude Code draws in a colour and never as a link (2.1.358, observed: agent-wiki shared/notes/claude-code/
   * 2026-12-29-which-endings-run-and-unlinked-highlight-2.1.358.md, section 2). The icon's blank is one no line ends at.
   * Beside a backtick, which would join its own, with a bar, which ends a table's cell, or in a table's row after a backtick
   * that has no end, and would have one then (`mayTick`), it is text. A \ before it that writes no mark, as before the `f` of
   * an address, would write the backtick, so it is written as the \ it shows; and a web address ends at a `<`, and else at a
   * blank. `label` is the one it has in a link, as written. In lines that look like a table and are text, where it is no code, or
   * a `|` or a line break would go with the link, it is what the link was with each of these in its place (`stood`), as with
   * one less the lines might be a table, or one line.
   */
  const highlight = (start: number, end: number, shown: string, isThere = false, label = '', stood = () => asStood(text.slice(start, end))): Change => {
    const icon = isThere ? linking.file : ''
    const isCode = !shown.includes('|') && text[end] !== '`' && mayTick(end)
    const isAfterAddress = text[start] === '<' && /(?:https?:\/\/|www\.)[^\s<]*$/i.test(text.slice(Math.max(0, start - WORD_MAX), start))

    if (table?.isText && !(isCode && !/[|\r\n]/.test(text.slice(start, end)))) {
      // Two runs of backticks side by side would be one. So code there that holds no `|` is text, as a row is split the same
      // without the two runs of it where as many backticks stand `beside`, or none is open before it; any other stands apart.
      const row = () => text.slice(Math.max(text.lastIndexOf('\n', start - 1), text.lastIndexOf('\r', start - 1)) + 1, start)
      const unticked = (own: string, code: RegExp, beside = '') => {
        const ticks = code.exec(own)?.[1]
        return ticks !== undefined && (ticks === beside || hasEnds(row())) ? own.replace(code, (_, _ticks, held: string) => asStood(held.trim(), false)) : undefined
      }
      const all = stood()
      const own = all.endsWith('`') && text[end] === '`' ? (unticked(all, /(?<!`)(`+)([^`|]+)\1$/, matchAt(/`+/y, text, end)?.[0]) ?? `${all} `) : all
      const before = icon !== '' ? `${isAfterAddress ? ' ' : ''}${icon}` : isEscapedAt(start) && /^[!-/:-@[-`{-~]/.test(own) ? '\\' : isAfterAddress ? ' ' : ''
      const written = `${before}${own}`
      return {
        ...change(start, end, written, isThere ? 'file' : undefined),
        besideCode: written.startsWith('`') ? (unticked(written, /^(`+)([^`|]+)\1(?!`)/, /`*$/.exec(text.slice(Math.max(0, start - WORD_MAX), start))?.[0]) ?? ` ${written}`) : written,
        ...(isThere ? { bare: highlight(start, end, shown, false, label, stood) } : {}),
      }
    }

    const before = icon === '' && isEscapedAt(start) ? '\\' : `${isAfterAddress ? ' ' : ''}${icon}`
    const { written, name } = labelText(shown, start, end, label)
    return {
      ...change(start, end, `${before}${isCode ? asCode(shown) : written}`, isThere ? 'file' : undefined),
      besideCode: `${before}${isCode && isThere ? asCode(shown) : written}`,
      runs: { name: isCode ? shown : name, lead: before.length - icon.length },
      ...(isThere ? { bare: highlight(start, end, shown, false, label) } : {}),
    }
  }

  const barOf = (address: string) => barTo(address, linking)

  /** `said` with the address of each file no link may lead to, which a terminal would make a link of, as its path. */
  const withPaths = (said: string): string =>
    said.replace(FILE_ADDRESSES, found => {
      const address = found.slice(0, addressEnd(found))
      return barOf(address) === undefined ? found : `${pathOf(address)}${found.slice(address.length)}`
    })

  /**
   * Claude's own link from `start` to `end` to a file that runs, which `bar` says (`barOf`), as its label alone,
   * highlighted, with the file icon where the file is there. A guard: it loses its link where the file is not there or was
   * not looked up too, as a click comes later than the draw. `asDocument` is how it is drawn where it leads to a document.
   */
  const withoutLink = (start: number, end: number, label: string, address: string, bar: NonNullable<ReturnType<typeof barOf>>, asDocument: Reading[] = []): Reading[] => {
    const said = withPaths(shownLabel(label))
    // An address reads as the path it is, and so does a link with no text.
    const [named] = said === '' ? targetFiles(address) : /^file:/i.test(said) ? targetFiles(said) : []
    const shown = named === undefined ? said : `${named.path}${named.line}`
    const stood = text[start] === '[' ? () => linkAsStood(label, text.slice(start + label.length + 2, end)) : undefined

    return [
      ...bar.running.map(path => ({ files: [path], changes: [highlight(start, end, shown, true, label, stood)] })),
      ...(bar.isDocument ? asDocument.filter(({ changes }) => table === undefined || changes.every(keepsCells)).map(reading => ({ ...reading, without: bar.running })) : []),
      ...bar.asWritten,
      { files: [], changes: [highlight(start, end, shown, false, label, stood)] },
    ]
  }

  // Whether the text read so far holds a ~, or an underscore that may start emphasis.
  let hasTilde = false
  let hasUnderscore = false

  const noteMarks = (read: string) => {
    hasTilde ||= read.includes('~')
    hasUnderscore ||= LOOSE_UNDERSCORE.test(read)
  }

  /** An address from `start` to `end`, as a link under `label`, or under its short address. */
  const addAddress = (start: number, end: number, address: string, label?: string) => {
    const link = PLAIN_ADDRESS.test(address) && !TWO_ADDRESSES.test(address) ? webLink(address, linking.ownGitlab) : undefined

    const isSplit = (hasTilde && address.includes('~')) || (hasUnderscore && LOOSE_UNDERSCORE.test(address))

    // A mark in the address could end the emphasis one before it starts.
    if (link !== undefined && canLink(text, start, end) && !isSplit) {
      places.push([{ files: [], changes: [change(start, end, `[${linking.web}${asText(label ?? link.text)}](${address})`, 'web')] }])
    }
  }

  /** What may be a path and its line, each from its `start` to its `end`. */
  const addPath = (names: Stretch[]) => {
    const readings = names.flatMap(({ start, end, path, line }): Reading[] => {
      const file = fileAt(path, linking.root, linking.home)

      if (file === undefined || !canLink(text, start, end)) {
        return []
      }

      const shown = `${path}${line}`
      const drawn = linking.runs(file.path) ? highlight(start, end, shown, true) : change(start, end, fileLink(shown, file), 'file')

      return [{ files: [file.path], changes: [drawn], isWord: !looksLikePath(path) }]
    })

    if (readings.length > 0) {
      places.push(readings)
    }
  }

  // Whether the part after the last words read is glued to an address, which Claude Code reads on to the next blank.
  let isGlued = false

  /** Notes whether one goes on past what stands from `from` to `to`. */
  const glue = (from: number, to: number, address = /:\/\/|www\./i) => {
    const last = text.slice(Math.max(from, to - WORD_MAX), to).split(/[\s<]/).at(-1) ?? ''
    isGlued = address.test(last) || (isGlued && last.length === to - from)
  }

  /** The words from `from` to `to`, between two parts. */
  const addWords = (from: number, to: number) => {
    const wasGlued = isGlued
    glue(from, to)

    for (const { 0: word, index } of text.slice(from, to).matchAll(/\S+/g)) {
      const start = from + index
      const end = start + word.length
      const address = word.search(/https?:\/\//i)

      if (word.length > WORD_MAX || (wasGlued && start === from)) {
        continue
      }

      noteMarks(address < 0 ? word : word.slice(0, address))

      if (address >= 0) {
        const length = addressEnd(word.slice(address))
        const isCut = end === to && !/^(?:\s|<br|$)/i.test(text.slice(to, to + 3))

        // One that begins in a longer word, or goes on in the next part, may be a piece of something else.
        if (!isCut && BEFORE.test(text[start + address - 1] ?? '')) {
          addAddress(start + address, start + address + length, word.slice(address, address + length))
        }

        noteMarks(word)
      } else if (!word.includes('://') && /^\s?$/.test((start === from ? text[from - 1] : '') ?? '') && (end < to || /^\s?$/.test(text[to] ?? ''))) {
        addPath(pathsOfWord(word).map(name => ({ ...name, start: start + name.start, end: start + name.end })))
      }
    }
  }

  /** The code in a label. */
  const codeIn = (label: Part) => (partsOf(label.text) ?? []).filter(part => part.kind === 'code')

  /** An icon at the start of a label, and `code` in it without its backticks, as it has a colour of its own. */
  const underIcon = (label: Part, icon: Icon, code: Part[]): Change[] => {
    const from = label.start + 1
    return [change(from, from, linking[icon], icon), ...code.map(part => change(from + part.start, from + part.end, asText(part.text.trim())))]
  }

  /** A web link: the icon in its label, which else stays, but for its backticks. */
  const addWeb = (label: Part, address: string) => {
    const link = webLink(address, linking.ownGitlab)
    const name = plainLabel(label.text)
    const code = codeIn(label)

    if (link === undefined || name === '' || !code.every(isPlainCode)) {
      return
    }

    if (isAddress(name)) {
      if (bareAddress(name) === bareAddress(address)) {
        places.push([{ files: [], changes: [change(label.start + 1, label.end - 1, `${linking.web}${asText(link.text)}`, 'web')] }])
        return
      }

      // Another address, as written, so that the link hides nothing. A site's name over its own page is a label.
      if (bareAddress(name) !== bareAddress(address).replace(/[/?#].*$/, '')) {
        return
      }
    }

    places.push([{ files: [], changes: underIcon(label, 'web', code) }])
  }

  /**
   * A link whose label reads as another path than its file's, or is another file's name: `old.ts (▤ src/bar.ts)`, so that
   * the link hides nothing. One a strike before the link could end in is drawn so too.
   */
  const besideLabel = (label: Part, end: number, link: string): Change[] => [change(label.start, label.start + 1, ''), change(label.end - 1, end, ` (${link})`, 'file')]

  /** The readings of a link to a file: under its path where the label names it, else under the label, which describes it. */
  const fileReadings = (label: Part, { address, title, end }: { address: string; title: string; end: number }): Reading[] => {
    const shown = plainLabel(label.text).replace(/\s*[\r\n]\s*/g, ' ')

    if (shown === '' || /[\r\n]/.test(title) || !canLink(text, label.start, end)) {
      return []
    }

    // A strike left open before the link could end in it, and leave no link.
    const isStruck = label.text.includes('~') && (text.slice(0, label.start).match(/~+/g)?.length ?? 0) % 2 === 1
    // At the start of a line, code could start a list or a heading.
    const isText = (code: Part) => isPlainCode(code) && (/^\s*\p{L}/u.test(code.text) || !/[\r\n][ \t]*$/.test(label.text.slice(0, code.start)))

    // The label as written, or as its target is, `%20` for a blank; and what emphasis around all of it holds.
    const [, marks = '', marked = ''] = (isStruck ? null : /^(\*{1,3}|_{1,3}|~~)(.+)\1$/.exec(label.text)) ?? []
    const namesOf = (written: string) => [...new Set([written, decoded(written)])].flatMap(namesIn)
    const own = namesOf(shown).map(name => ({ ...name, marks: '' }))
    const names = [...own, ...namesOf(plainLabel(marked)).map(name => ({ ...name, marks }))]
    // A label with a web address in it stays as written.
    const hasAddress = own.some(name => isAddress(name.path)) || /:\/\/|www\./i.test(shown)
    const isLone = isLoneText(label.text, text.slice(0, label.start)) && !/^[\p{L}\p{N}_]/u.test(text.slice(end, end + 2))

    return targetFiles(address).flatMap((target): Reading[] => {
      const file = fileAt(target.path, linking.root, linking.home)

      if (file === undefined) {
        return []
      }

      const onDrive = (path: string) => (/^[a-z]:/i.test(file.path) ? path.toLowerCase() : path)
      const isFileAt = (path: string) => onDrive(fileAt(path, linking.root, linking.home)?.path ?? '') === onDrive(file.path)
      // From the session's folder where the target is written from the root and lies in it, as a tool row says it.
      const inside = /^(?:[a-z]:)?[\\/]/i.test(target.path) ? relative(file.path, linking.root) : target.path
      const path = isFileAt(inside) ? inside : target.path
      const isItsEnd = (ending: string) => onDrive(file.path).endsWith(`/${onDrive(ending).replace(/\\/g, '/').replace(/^(?:\.\/)+/, '')}`)
      const same = names.find(name => isFileAt(name.path))
      const name = same ?? names.find(name => isItsEnd(name.path))

      if (name !== undefined) {
        const drawn = change(label.start, end, fileLink(`${same?.path ?? path}${name.line || target.line}`, file, title, name.marks), 'file')
        return [{ files: [file.path], changes: [{ ...drawn, bare: { text: fileLink(`${name.path}${name.line}`, file, title, name.marks, '') } }] }]
      }

      if (hasAddress) {
        return []
      }

      const besides = isLone ? besideLabel(label, end, fileLink(`${path}${target.line}`, file, title)) : []
      // What the label may name but the file: `see docs/manual.md` ends in the file's own name.
      const others = names.map(named => named.path.replace(SAID_LINE, '')).filter(named => !isItsEnd(named.split(/\s/).at(-1) ?? ''))

      if (isStruck || others.some(named => isAddress(named) || readsAsPath(named))) {
        return isLone ? [{ files: [file.path], changes: besides }] : []
      }

      // Any other text is a name where a file of that name is there, and else describes the file.
      const known = others.flatMap(named => (NO_NAME.test(named) ? [] : (fileAt(named, linking.root, linking.home)?.path ?? [])))

      return [
        ...known.map(other => ({ files: [other, file.path], changes: besides })),
        { files: [file.path], changes: [...underIcon(label, 'file', codeIn(label).filter(isText)), change(label.end, end, `(${file.href}${title})`)] },
      ]
    })
  }

  // Where each pair of brackets ends, by its start: a reference link is two.
  const brackets = new Map(parts.filter(part => part.kind === 'brackets').map(part => [part.start, part.end]))

  /** Whether the brackets at `start` are an image's: after a `!` no `\` writes as text. */
  const isImageAt = (start: number): boolean => text[start - 1] === '!' && !isEscapedAt(start - 1)

  /**
   * Where the link that `label` starts may lead, and its end: by the target after it, else by the name after it or its own,
   * also where what follows only looks like a target (`[docs](see below)`). Undefined for no link.
   */
  const linkOf = (label: Part): { addresses: string[]; end: number; target?: ReturnType<typeof targetAt> } | undefined => {
    const target = text[label.end] === '(' ? targetAt(text, label.end) : undefined

    if (target !== undefined) {
      return { addresses: [target.address], end: target.end, target }
    }

    const end = brackets.get(label.end) ?? label.end
    const addresses = definitions?.get(definitionName(text.slice(label.end + 1, end - 1) || label.text))

    return addresses === undefined ? undefined : { addresses, end }
  }

  /**
   * What may not stay as written: Claude's own links to what no link may lead to (`barOf`), and the addresses of such files
   * in text and in code. A guard, so it looks at every part of the run, also where the rest stays as written as what is
   * before them is not sure.
   */
  const unlinked: { start: number; end: number; place: Place }[] = []
  // The links, in whose labels a terminal looks for no other.
  const links: { start: number; end: number }[] = []
  // The images, which Claude Code writes out as `label (address)`, with no link (2.1.358, observed: agent-wiki
  // shared/notes/claude-code/2026-12-30-marked-version-and-images-in-replies-2.1.358.md, section 2).
  const images: { start: number; target: number; end: number }[] = []
  // Where links, code and addresses in angle brackets end: a web address in one goes no further.
  const ends = [0]
  let read = 0

  /**
   * Whether what starts at `start` is part of a web address that began `from` there or later. One ends at a `(` with no `)`
   * after it, and with the emphasis it stands in (2.1.358, observed: agent-wiki shared/notes/claude-code/
   * 2026-12-30-known-link-faults-in-claude-code-2.1.358.md, section 4, and the note of `images`, section 1).
   */
  const isInAddress = (start: number, from: number) => {
    const before = text.slice(Math.max(from, start - WORD_MAX), start)
    const [address] = IN_ADDRESS.exec(before) ?? []

    if (address === undefined) {
      return false
    }

    const opened: string[] = text.slice(0, start - address.length).match(/(?<![\p{L}\p{N}])[*_~]/gu) ?? []
    const isEmphasis = (address.match(/[*_~](?![\p{L}\p{N}])/gu) ?? []).some(mark => opened.includes(mark))
    const isOpen = /(?<!\])\([^)]*$/.test(address) && !(matchAt(/[^\s<]*/y, text, start)?.[0] ?? '').includes(')')

    return !isEmphasis && !isOpen
  }
  const lastEnd = (start: number) => ends.findLast(end => end <= start) ?? 0

  /** What bars each address a link by `label` may lead to, none for an image's. */
  const barsOf = (label: Part, addresses: string[]) =>
    isImageAt(label.start)
      ? []
      : addresses.flatMap(address => {
          const bar = barOf(address)
          return bar === undefined ? [] : [{ address, ...bar }]
        })

  /** What bars a link in angle brackets (`isTagLink`): its address, or the file whose name stands before its `:`. */
  const barOfTag = (part: Part) => {
    if (!isTagLink(part)) {
      return undefined
    }

    const bar = barOf(part.text)
    const [name = ''] = part.text.split(':', 1)
    // One whose file is known has it to look up; a real scheme has no ending (`mailto:`).
    return bar?.running.length || !name.includes('.') ? bar : (barOf(name) ?? bar)
  }

  /** What bars the address of a file that an image writes out. */
  const barOfImage = (label: Part) => (isImageAt(label.start) && /^file:/i.test(linkOf(label)?.target?.address ?? '') ? barOf(linkOf(label)?.target?.address ?? '') : undefined)

  const partsIn = (label: Part) => parts.filter(({ start, end }) => start > label.start && end < label.end)

  /** What bars the links and the images in the label of a link. */
  const barsIn = (label: Part) =>
    partsIn(label)
      .flatMap(part => (part.kind === 'brackets' ? [...barsOf(part, linkOf(part)?.addresses ?? []), barOfImage(part) ?? []].flat() : (barOfTag(part) ?? [])))

  /** The reading in which each of several links stays as written by what is there (`barOf`), none where one of them never does. */
  const allStay = (bars: { asWritten: Reading[] }[]): Reading[] => {
    const every = bars.map(({ asWritten }) => asWritten)
    return every.some(readings => readings.length === 0) ? [] : [{ files: [], every, changes: [] }]
  }

  /** The readings of a tag that `barOfTag` bars, as `withoutLink` has a link's. */
  const withoutTag = ({ start, end, text: name }: Part, bar: NonNullable<ReturnType<typeof barOf>>): Reading[] => {
    const isAddress = /^file:/i.test(name)
    const readings = withoutLink(start, end, isAddress ? '' : name, name, bar)
    // `localhost:3000` is an address too, though on a Mac a name with no ending may run: only a file that is there is one.
    return isAddress || name.includes('.') ? readings : readings.slice(0, -1)
  }

  // The links parted from those in their labels (`parted`), by where each starts.
  const inLabels = new Map<number, { kept: Part[]; stays: Reading[] }>()

  /** Whether a label holds more than text: a link, or an image. */
  const holdsMore = (label: Part) => /\][([]/.test(label.text) || partsIn(label).some(isTagLink)

  /** Whether a part is a link in another's label for Claude Code, which reads no definitions (`images`). */
  const isLinkIn = (part: Part) => part.kind === 'address' || isTagLink(part) || (part.kind === 'brackets' && linkOf(part)?.target !== undefined && !isImageAt(part.start))

  /**
   * Parts the link of `label` from the links in its label, where one of them all leads to what no link may lead to. Claude
   * Code draws each over its own text, and the outer one over the rest alone (2.1.358, observed: agent-wiki shared/notes/
   * claude-code/2026-12-30-known-link-faults-in-claude-code-2.1.358.md, section 3), so what is left keeps leading where it
   * led: `[a [x](setup.exe) b](c.ts)` is `[a](c.ts) x [b](c.ts)`. It answers whether it did, not where the outer one stays one
   * link: with none in its label, with its target over two lines, or with a mark in a piece of its label that ends in another.
   */
  const parted = (label: Part, target: NonNullable<ReturnType<typeof targetAt>>): boolean => {
    const inner: { label: Part; address: string; end: number }[] = []
    let past = label.start + 1

    for (const part of partsIn(label)) {
      const own = part.kind === 'brackets' ? linkOf(part)?.target : { address: part.text, end: part.end }

      if (part.start >= past && isLinkIn(part) && own !== undefined) {
        inner.push({ label: part, address: own.address, end: own.end })
      }

      past = part.start >= past && own !== undefined ? own.end : past
    }

    const outer = barOf(target.address)
    const bars = inner.map(({ label: own, address }) => (own.kind === 'tag' ? barOfTag(own) : barOf(address)))

    // With none that leads to such a place, or none that may stay a link, there is nothing to part.
    if (inner.length === 0 || [outer, ...bars].every(bar => bar === undefined) || [outer, ...bars].every(bar => bar !== undefined && bar.asWritten.length === 0)) {
      return false
    }

    const [first, last] = [label.start + 1, label.end - 1]
    /**
     * How long the marks of emphasis are that one of those links has around it alone, 0 for none, and whether they stay
     * around it: they go where, once the outer one's own brackets are gone, a letter or another mark stands beside them, as
     * they would then show, or end others.
     */
    const emphasisAround = ({ label: { start }, end }: (typeof inner)[number]) => {
      let length = 0

      while (/[*_~]/.test(text[start - length - 1] ?? '') && text[start - length - 1] === text[end + length]) {
        length++
      }

      const [from, to] = [start - length, end + length]
      const isApart = (char = '') => NO_LETTER.test(char) && !/[*_~\\]/.test(char)
      const isAlone = (from === first || isApart(text[from - 1])) && (to === last || isApart(text[to]))
      const canStay = isApart(text[from === first ? label.start - 1 : from - 1]) && isApart(text[to === last ? target.end : to])
      return isAlone ? { length, canStay } : { length: 0, canStay: true }
    }
    const emphasis = inner.map(emphasisAround)

    // The pieces of its label between those links.
    const pieces = [first, ...inner.map(({ end }, i) => end + (emphasis[i]?.length ?? 0))].map((from, i) => {
      const to = (inner[i]?.label.start ?? last) - (emphasis[i]?.length ?? 0)
      const piece = text.slice(from, to)
      const start = from + piece.length - piece.trimStart().length
      return { start, end: Math.max(start, from + piece.trimEnd().length), said: piece.trim() }
    })

    const rest = text.slice(label.end, target.end)
    // In lines that look like a table a `|` of its target stands where it did alone: the last piece has the title, as Claude
    // Code draws it there, and the others none; with no last piece the target is text. One in the address would be in each link.
    const isOnce = table?.isText === true && /[|`]/.test(rest)
    const untitled = isOnce && target.title !== '' ? rest.replace(target.title, () => '') : rest
    const mayRepeat = !/[\r\n]/.test(rest) && (!isOnce || !/[|`]/.test(untitled) || outer?.asWritten.length === 0)
    const atEnd = isOnce ? targetAsStood(rest) : ''
    const isOdd = ({ label: own, end }: (typeof inner)[number]) => end >= label.end || partsIn(own).some(part => part.kind === 'tag' || isLinkIn(part)) || (own.kind === 'brackets' && isInAddress(own.start, label.start + 1))

    if (!mayRepeat || !pieces.every(({ said }) => isWhole(said)) || inner.some(isOdd)) {
      return false
    }

    /** What a piece becomes where it leads on: a link of its own, less the marks of the outer one it has already. */
    const asLink = ({ start, end, said }: (typeof pieces)[number], isFirst: boolean, isLast: boolean): Change[] =>
      said === ''
        ? [...(isFirst ? [change(label.start, label.start + 1, '')] : []), ...(isLast ? [change(label.end - 1, target.end, atEnd)] : [])]
        : [...(isFirst ? [] : [change(start, start, '[')]), ...(isLast ? [] : [change(end, end, `]${untitled}`)])]

    // Where each that a click could run stays by what is there, they all do.
    const stays = allStay([outer, ...bars].flatMap(bar => bar ?? []))
    // The first piece that shows anything has the one icon of the outer link, where that is taken off.
    const named = pieces.find(({ said }) => said !== '')

    for (const [i, piece] of pieces.entries()) {
      const [isFirst, isLast] = [i === 0, i === pieces.length - 1]
      const marks = asLink(piece, isFirst, isLast)

      if (outer === undefined || piece.said === '') {
        // Its marks one by one, as what stands between them may change too.
        unlinked.push(...marks.map(mark => ({ start: mark.start - at, end: mark.end - at, place: [...stays, { files: [], changes: [mark] }] })))
        continue
      }

      const [start, end] = [isFirst ? label.start : piece.start, isLast ? target.end : piece.end]
      const shown = withPaths(shownLabel(piece.said))
      const stood = () => `${asStood(text.slice(isFirst ? first : start, isLast ? last : end))}${isLast ? atEnd : ''}`
      const there = piece === named ? outer.running.map(path => ({ files: [path], changes: [highlight(start, end, shown, true, '', stood)] })) : []
      unlinked.push({ start, end, place: [...there, ...stays, ...outer.asWritten.map(reading => ({ ...reading, changes: marks })), { files: [], changes: [highlight(start, end, shown, false, '', stood)] }] })
    }

    for (const [i, { label: own, end }] of inner.entries()) {
      const { length, canStay } = emphasis[i] ?? { length: 0, canStay: true }

      for (const start of canStay || length === 0 ? [] : [own.start - length, end]) {
        unlinked.push({ start, end: start + length, place: [...stays, { files: [], changes: [change(start, start + length, '')] }] })
      }
    }

    if (outer !== undefined) {
      for (const [i, { label: own, address, end }] of inner.entries()) {
        const bar = bars[i]

        if (bar !== undefined) {
          unlinked.push({ start: own.start, end, place: own.kind === 'tag' ? withoutTag(own, bar) : withoutLink(own.start, end, own.text, address, bar) })
        }

        links.push({ start: own.start, end })
        ends.push(end)
      }

      ends.push(target.end)
    }

    // Where it leads is no text.
    links.push({ start: label.end, end: target.end })
    inLabels.set(label.start, { kept: inner.filter((_, i) => bars[i] === undefined).map(({ label: own }) => own), stays })
    return true
  }

  // Where the label ends of a link that stays, or is parted.
  let labelEnd = 0

  for (const part of parts) {
    if (part.start < read) {
      continue
    }

    if (part.kind !== 'brackets') {
      const bar = barOfTag(part)
      // In an image that of a file loses its scheme alone (`isWrittenOut`), and where the image is from is no link.
      const isInImage = images.some(({ start, target, end }) => (/^file:\/\//i.test(part.text) ? start : target) <= part.start && part.end < end)

      if (bar !== undefined && !isInImage) {
        unlinked.push({ start: part.start, end: part.end, place: withoutTag(part, bar) })
      }

      if (part.kind === 'address' || !isInAddress(part.start, lastEnd(part.start))) {
        ends.push(part.end)
      }

      read = part.end
      continue
    }

    const link = linkOf(part)

    if (link === undefined || isInAddress(part.start, Math.max(read, lastEnd(part.start)))) {
      continue
    }

    const holdsLink = /\][([]/.test(part.text)
    // In an image none is a link, and an address its label holds is written out.
    const isHeld = images.some(({ start, end }) => start < part.start && part.end < end)
    const bars = barsOf(part, link.addresses)
    const [barred] = bars

    // What the label of a link that stays holds is looked at by itself.
    labelEnd = barred === undefined && link.target !== undefined ? Math.max(labelEnd, part.end) : labelEnd

    if (/[[<]/.test(part.text) && link.target !== undefined && !isHeld && !isImageAt(part.start) && parted(part, link.target)) {
      read = barred === undefined ? read : link.end
      continue
    }

    if (barred !== undefined) {
      const inner = barsIn(part)
      // Where it is not sure which of several addresses it leads to, no reading of one keeps the link. One with a link in
      // its label stays only where that one does too: a click there follows the inner one (2.1.358, observed: agent-wiki
      // shared/notes/claude-code/2026-12-30-known-link-faults-in-claude-code-2.1.358.md, section 1), and with that one
      // gone the label would lead where it never did.
      const isSure = link.addresses.length === 1 && !isHeld
      const bar = inner.length === 0 && isSure ? barred : { running: (inner.length === 0 ? bars : inner).flatMap(({ running }) => running), isDocument: false, asWritten: isSure ? allStay([barred, ...inner]) : [] }
      // In another's label it stays as written, as a path beside its own would be the outer one's text, and in a definition.
      const asDocument = link.target === undefined || holdsMore(part) || part.start < labelEnd || isDefinition ? [] : fileReadings(part, link.target)
      unlinked.push({ start: part.start, end: link.end, place: withoutLink(part.start, link.end, part.text, barred.address, bar, asDocument) })
      read = link.end
    }

    if (isImageAt(part.start)) {
      images.push({ start: part.start, target: part.end, end: link.end })
      ends.push(link.end)
    } else if (barred !== undefined || !holdsLink) {
      links.push({ start: part.start, end: link.end })
      ends.push(link.end)
    } else {
      links.push({ start: part.end, end: link.end })
    }
  }

  // Where links start, which end an address before them, but an image's address is text itself.
  const starts = parts.filter(part => part.kind === 'brackets' && linkOf(part) !== undefined).map(({ start }) => start)
  let past = 0

  for (const { index } of text.matchAll(FILE_SCHEME)) {
    const holder = parts.find(({ kind, start, end }) => kind !== 'brackets' && start <= index && index < end)
    // Another address ends it too.
    const after = text.slice(index + 1, index + WORD_MAX).search(/(?:https?|file):\/\//i)
    const next = Math.min(after < 0 ? text.length : index + 1 + after, (holder === undefined ? starts.find(start => start > index) : undefined) ?? text.length)
    const found = matchAt(FILE_ADDRESS, text.slice(0, next), index)?.[0] ?? ''
    const isAlone = holder !== undefined && holder.text.trim() === found
    const image = images.findLast(({ start, end }) => start <= index && index < end)
    const isWrittenOut = isDefinition || image !== undefined
    // In code only a terminal reads an address, by its own pattern, and an image's stands apart from its label.
    const isPart = holder?.kind === 'code' ? IN_SEEN_ADDRESS.test(text.slice(holder.start, index)) : isInAddress(index, Math.max(lastEnd(index), image !== undefined && image.target <= index ? image.target : 0))

    if (
      index < past ||
      (holder !== undefined && holder.kind !== 'code' && !isAlone) ||
      (!isWrittenOut && links.some(({ start, end }) => start <= index && index < end)) ||
      unlinked.some(({ start, end }) => start <= index && index < end) ||
      isPart
    ) {
      continue
    }

    const address = isAlone ? found : found.slice(0, addressEnd(found))
    const bar = barOf(address)
    // Where a terminal ends the address, and what it reads where the marks of code, emphasis or a link do not show.
    const short = SEEN_ADDRESS.exec(found)?.[0] ?? ''
    const cut = bar === undefined ? short.slice(0, addressEnd(short)) : address
    // `src(1)/a.ts` is one path, though on a Mac `src` alone may run.
    const isWhole = !/\.[^/.]*$/.test(cut) && /\.[a-z][a-z\d]*$/i.test(address)
    const cutBar = bar ?? (isWhole ? undefined : barOf(cut))
    // The blank between code and its backticks does not show either.
    const inCode = holder?.kind === 'code' ? text.slice(index, holder.end).replace(/\s?`+$/, '') : ''
    const goesOn = inCode === '' ? index : (holder?.end ?? index)
    const seen = `${inCode}${text.slice(goesOn, goesOn + WORD_MAX)}`
      .split(/[\s<]/, 1)[0]
      ?.replace(/\[([^[\]]*)\](?:\([^()]*\)|\[[^[\]]*\])/g, '$1')
      .replace(/[`*\\]|~~/g, '')
    const onScreen = SEEN_ADDRESS.exec(seen ?? '')?.[0] ?? ''
    const seenBar = cutBar ?? (onScreen === short ? undefined : barOf(onScreen))

    if (seenBar === undefined) {
      continue
    }

    // An address that no file that runs has by itself stays where the file it names is there, and none that runs.
    const named = bar === undefined ? targetFiles(address).flatMap(({ path }) => fileAt(path, linking.root, linking.home)?.path ?? []) : []
    const asWritten = [...seenBar.asWritten, ...(cutBar === undefined ? [] : named.map(path => ({ files: [path], without: seenBar.running, changes: [] })))]

    // What Claude Code writes out as it stands, and what goes on after its code or its emphasis, loses its scheme alone.
    if (isWrittenOut || cutBar === undefined) {
      const end = index + found.length - withoutScheme(found).length
      unlinked.push({ start: index, end, place: [...asWritten, { files: [], changes: [change(index, end, '')] }] })
      continue
    }

    const start = isAlone && bar !== undefined ? holder.start : index
    const end = isAlone && bar !== undefined ? holder.end : index + cut.length
    // Beside other words in code its path stands in the same code.
    const isInCode = holder !== undefined && start === index
    unlinked.push({ start, end, place: isInCode ? [...asWritten, { files: [], changes: [change(start, end, pathOf(cut))] }] : withoutLink(start, end, '', cut, { ...cutBar, asWritten }) })
    past = end
  }

  /**
   * The places found, those of `unlinked` first (`inTurn`), and none that overlaps one of these, nor in a table one that would
   * move its text to another cell.
   */
  const withUnlinked = (): Place[] => {
    const isFree = (place: Place) => !changesOf(place).some(({ start, end }) => unlinked.some(link => start < at + link.end && end > at + link.start))
    const isKept = (place: Place) => table === undefined || changesOf(place).every(keepsCells)
    return [...unlinked.map(({ place }) => place), ...places.filter(place => isFree(place) && isKept(place))]
  }

  if (kind !== 'text') {
    return withUnlinked()
  }

  /** A link of Claude's own, which stays as written where one of `stays` holds. */
  const addLink = (label: Part, target: NonNullable<ReturnType<typeof targetAt>>, stays: Reading[] = []) => {
    const before = places.length

    if (/^https?:/i.test(target.address)) {
      addWeb(label, target.address)
    } else {
      const readings = fileReadings(label, target)
      places.push(...(readings.length > 0 ? [readings] : []))
    }

    places.push(...places.splice(before).map(place => [...stays, ...place]))
  }

  past = 0

  for (const part of parts) {
    if (part.start < past) {
      continue
    }

    if (part.kind !== 'brackets') {
      addWords(past, part.start)
      past = part.end

      if (part.kind !== 'code') {
        if (part.kind === 'address' && !isGlued) {
          addAddress(part.start, part.end, part.text)
        }

        // An address ends at a `<`.
        isGlued = false
      } else if (isGlued) {
        return withUnlinked()
      } else {
        const code = part.text.trim()
        addAddress(part.start, part.end, code, code)

        // Beside more of a path or a word it is no name of its own: another folder's file, or none.
        const before = text.slice(Math.max(0, part.start - 8), part.start).replace(/[*_~]+$/, '').slice(-1)
        const isPart = !BEFORE.test(before) || GOES_ON.test(text.slice(part.end))
        addPath(NO_NAME.test(code) || isPart ? [] : namesIn(code).map(name => ({ start: part.start, end: part.end, ...name })))
      }

      continue
    }

    const isImage = isImageAt(part.start)
    const after = text[part.end]

    if (after === '(') {
      addWords(past, part.start)
      const target = targetAt(text, part.end)

      // A link of a shape this does not know, or one an address may take in: the rest of the run stays.
      if (target === undefined || isGlued) {
        return withUnlinked()
      }

      past = target.end

      const inLabel = inLabels.get(part.start)
      const { kept, stays } = inLabel ?? { kept: [], stays: [] }

      for (const inner of kept) {
        const own = targetAt(text, inner.end)

        if (inner.kind === 'brackets' && own !== undefined && !holdsMore(inner)) {
          addLink(inner, own, stays)
        }
      }

      // One no link may lead to is `unlinked`'s, and one parted has its pieces.
      if (!isImage && inLabel === undefined && !holdsMore(part) && barOf(target.address) === undefined) {
        addLink(part, target)
      }
    } else {
      const pairEnd = (after === '[' ? brackets.get(part.end) : undefined) ?? part.end
      // Two brackets are one link where the name in them is defined; else the second are a link of their own by the target
      // after them (`[0][x](https://x.com)`), as for Claude Code always, so in the first case neither is changed.
      const target = pairEnd > part.end && text[pairEnd] === '(' ? targetAt(text, pairEnd) : undefined
      const isDefined = definitions?.has(definitionName(text.slice(part.end + 1, pairEnd - 1) || part.text)) ?? false

      if (after === '[' || isImage || definitions !== null) {
        addWords(past, part.start)
        past = target === undefined ? pairEnd : isDefined ? target.end : part.end
        // That of a file ends at a bracket for a terminal, and is no link for Claude Code.
        glue(part.start, past, /https?:\/\/|www\./i)
      }
    }
  }

  addWords(past, text.length)

  return withUnlinked()
}

/** Where a run holds a link with a target, code or a tag over a line's end: one of its lines read by itself takes a part of it for text. */
function overLines({ at, text }: Run): { start: number; end: number }[] {
  return (partsOf(text) ?? [])
    .map(({ kind, start, end }) => ({ start, end: kind !== 'brackets' ? end : text[end] === '(' ? (targetAt(text, end)?.end ?? start) : start }))
    .filter(({ start, end }) => /[\r\n]/.test(text.slice(start, end)))
    .map(({ start, end }) => ({ start: at + start, end: at + end }))
}

/**
 * The changes of several places in the order they are written, each by where it stands and not by its place, as a link's own
 * may have another place in its label. A guard: no two of them overlap, whatever found them, as the reply's text would then be
 * written twice. Of two places that do the later of `places` goes whole.
 */
function inTurn(places: Change[][]): Change[] {
  const changes = places.flatMap((place, rank) => place.map(change => ({ ...change, rank })))
  // What is put before a text stands before what the text becomes.
  changes.sort((a, b) => a.start - b.start || Number(a.end > a.start) - Number(b.end > b.start))
  const dropped = new Set<number>()
  let last: (typeof changes)[number] | undefined

  for (const change of changes) {
    const isOver = last !== undefined && change.start < last.end && !dropped.has(change.rank)

    if (isOver) {
      dropped.add(Math.max(change.rank, last?.rank ?? 0))
    }

    last = dropped.has(change.rank) ? last : change
  }

  return changes.filter(({ rank }) => !dropped.has(rank))
}

/**
 * `reply` as Claude Code is to draw it: each web link and each file that is there a link with its icon, and one that a
 * click would run the icon and its name, highlighted, with no link (Doofess/better-tui#86). The files are looked up side by
 * side, those of links and paths before those of mere words in backticks, and past `FILES_ASKED` of them none is. Itself,
 * byte for byte, where it holds no such place. And the same `reply` as `blocks`, for the plugin to draw itself, read as they
 * are asked for from that Markdown and the places it was changed at, so that the two never tell a link differently. They are
 * of the very text given here (`shownReply` reads a reply as it is shown).
 *
 * In a window of `columns` a table that Claude Code would cut with its names' icons has none, and a label in it that names its
 * file stays as short as Claude wrote it (Doofess/better-tui#140); the blocks' pieces have both all the same (`withSwaps`).
 * With no such width known every name keeps its icon.
 */
export async function readReply(reply: string, linking: Linking, columns?: number): Promise<{ markdown: string; blocks: () => ReplyBlock[] }> {
  const blocks = blocksOf(reply)
  const definitions = definitionsIn(reply, blocks)
  const placesOf = (runs: Run[], kind: Kind) => runs.flatMap(run => placesIn(run, kind, linking, definitions))
  const startOf = (place: Place) => Math.min(...changesOf(place).map(({ start }) => start))
  // What may not stay in a stretch read as a whole, and what goes on there from line to line, counts before what its lines
  // hold read by themselves.
  const guarded = placesOf(blocks.guarded, 'guarded')
  const held = [...guarded.flatMap(changesOf), ...blocks.guarded.flatMap(overLines)]
  const isFree = (place: Place) => !changesOf(place).some(({ start, end }) => held.some(other => (start < other.end && end > other.start) || (start === other.start && end === other.end)))
  const places = [...guarded, ...placesOf(blocks.runs, 'text').filter(isFree), ...placesOf(blocks.definitions, 'definition').filter(isFree)]
  const inOrder = places
    .map(place => ({ place, start: startOf(place) }))
    .sort((a, b) => a.start - b.start)
    .flatMap(({ place }) => place)
  // Each once, as the pieces of a link that is parted share the reading in which it stays.
  const readings = [...new Set(inOrder)]
  const likelier = [...readings.filter(({ isWord }) => !isWord), ...readings.filter(({ isWord }) => isWord)]
  const asked = [...new Set(likelier.flatMap(askedBy))].slice(0, FILES_ASKED)
  const answers = await Promise.all(asked.map(linking.whatIsAt))
  const there = new Map(asked.map((file, i) => [file, answers[i]]))
  // What was not looked up may be a file.
  const isAsItSays = ({ files, folders = [], without = [], every = [] }: Reading): boolean =>
    files.every(file => there.get(file) === 'file') &&
    folders.every(file => there.get(file) === 'folder') &&
    without.every(file => (there.get(file) ?? 'file') !== 'file') &&
    every.every(some => some.some(isAsItSays))
  const holding = new Set(readings.filter(isAsItSays))
  const holds = (reading: Reading) => holding.has(reading)
  const written: Written[] = []
  let drawn = ''
  let at = 0

  for (const { start, end, icon, runs, ...change } of inTurn(places.map(place => place.find(holds)?.changes ?? []))) {
    drawn += reply.slice(at, start)
    const isBeside = drawn.endsWith('`')
    const textOf = ({ text, besideCode }: Pick<Change, 'text' | 'besideCode'>) => (isBeside ? (besideCode ?? text) : text)
    const text = textOf(change)
    const from = icon === undefined ? 0 : text.indexOf(linking[icon])
    const past = icon === undefined ? 0 : from + linking[icon].length
    const put = runs !== undefined ? { at: runs.lead, end: text.length, icon, runs: runs.name } : icon !== undefined ? { at: from, end: past, icon } : undefined
    const bare = icon === undefined ? undefined : change.bare === undefined ? `${text.slice(0, from)}${text.slice(past)}` : textOf(change.bare)
    written.push({ start, end, text, put, bare })
    drawn += text
    at = end
  }

  const markdown = `${drawn}${reply.slice(at)}`

  /** Whether no link may lead to `address`, by what was looked up: one still there is one the places above miss. */
  const isBarred = (address: string): boolean => {
    const bar = barTo(address, linking)
    return bar !== undefined && !bar.asWritten.some(isAsItSays)
  }

  const read = { markdown, blocks: () => blocksWith(blocks.tops, written, markdown, isBarred) }

  if (columns === undefined) {
    return read
  }

  try {
    const swaps = cutIcons(iconTables(blocks.tables, written, isBarred), { room: columns - INDENT, icons: linking })
    return swaps.length === 0 ? read : withSwaps(markdown, read.blocks, swaps)
  } catch {
    // A guard: a reading that fails has the reply drawn as written, with its links to files that run, and a table that is cut
    // is less to lose.
    return read
  }
}

/**
 * `reply` as it is shown, its control characters as their pictures (`shownMarkdown`): the `markdown` Claude Code draws it
 * from whole, and what the plugin draws, the `blocks` of the Markdown `shown`. The two are one but where nothing in the reply
 * was changed, which goes on as it came: Claude Code refuses a text the mod changed that holds a control character, and
 * would draw the reply as written, its link to a file that runs too. The pictures are put in before the reply is read, not
 * after: a form feed ends an address and its picture does not, so `[x](my\fsetup.exe)`, no link as written, is one to a file
 * that runs once drawn.
 */
export async function shownReply(reply: string, linking: Linking, columns?: number): Promise<{ markdown: string; shown: string; blocks: () => ReplyBlock[] }> {
  const asWritten = await readReply(reply, linking, columns)
  const pictured = shownMarkdown(reply)
  const { markdown: shown, blocks } = pictured === reply ? asWritten : await readReply(pictured, linking, columns)

  return { markdown: asWritten.markdown === reply ? reply : shown, shown, blocks }
}
