/**
 * Links and files in Claude's replies (Doofess/better-tui#65): the Markdown Claude Code draws in place of a reply's own,
 * where each web link and each file that opens is a link with an icon. It changes single places of the reply's text
 * (markdown.ts finds it) and leaves the rest byte for byte; what it cannot write back exactly stays as written.
 */

import { type FileAt, fileAt, relative, webLink } from './links'
import { DEFINITIONS, type Part, partsOf, type Run, runsOf, targetAt } from './markdown'

/** The most files one reply asks for, in its own order, so that a second draw asks for the same ones. */
const FILES_ASKED = 200
/** The longest word read for a path or an address: neither may be so long (links.tsx). */
const WORD_MAX = 4096

/**
 * What a reply is linked with: each icon with the blanks after it, the folders its paths start from (the one the session
 * started in, and the home folder), and the lookup.
 */
export type Linking = { web: string; file: string; root: string; home: string; isFile: (path: string) => boolean | Promise<boolean> }

/** What stands from `start` to `end` becomes `text`. */
type Change = { start: number; end: number; text: string }

/** The changes that make one link, where `file`, if it names one, is there. */
type Reading = { file?: string; changes: Change[] }

/** A place that may be a link: its readings, the first whose file is there counts. */
type Place = Reading[]

/** `text` in a label, each character Markdown would read there as its own written so that it comes out as itself. */
const asText = (text: string): string => text.replace(/[\\`*_[\]~<&|]/g, '\\$&')

/** A label's text, less its backticks and the backslashes before its marks. */
const plainLabel = (label: string): string =>
  label
    .replace(/`+/g, '')
    .replace(/\\([!-/:-@[-`{-~])/g, '$1')
    .trim()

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

/** What may stand before a text of its own: after anything else it is the end of a longer one (`a/b`, `x=b`). */
const BEFORE = /^[\s([{<>"'\u2018\u201C\u2013\u2014\u2192*_~:,;|]?$/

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

/** The end of the address at the start of `text`: what ends a sentence or wraps the address is no part of it. */
function addressEnd(text: string): number {
  let end = text.search(/[\s<]|$/)
  const count = (mark: string) => text.slice(0, end).split(mark).length

  for (;;) {
    const last = text[end - 1] ?? ''

    if (/[?!.,:;*_'"~]/.test(last) || (last === ')' && count(')') > count('(')) || (last === ']' && count(']') > count('['))) {
      end--
    } else {
      return end
    }
  }
}

/** The line a path names after it, as Marshell reads one, or a web page's own (`#L12`). */
const LINE = /(?::\d+(?::\d+)?|\(\d+(?:,\d+)?\)|#L(\d+))$/

/** A path and the line after it, a page's written as the others are: `#L12` is `:12`. */
function splitLine(text: string): { path: string; line: string } {
  const found = LINE.exec(text)

  return found === null ? { path: text, line: '' } : { path: text.slice(0, found.index), line: found[1] === undefined ? found[0] : `:${found[1]}` }
}

/**
 * What stands around a path in a word of text: what Marshell takes off its ends (Doofess/marshell,
 * src/features/preview/pathCandidates.ts at 80e47c35), and the marks of emphasis, which the screen does not show. An
 * underscore is a mark or the name's own, so it is read both ways.
 */
const WRAPS = [
  [/^(?:[(["'`<{*]|~~)*/, /(?:[.,;:'"`\]}>*]|~~)*$/],
  [/^(?:[(["'`<{*_]|~~)*/, /(?:[.,;:'"`\]}>*_]|~~)*$/],
] as const

/** An underscore Markdown could read as emphasis: beside no letter or digit. */
const LOOSE_UNDERSCORE = /(?:^|[^\p{L}\p{N}_])_|_(?![\p{L}\p{N}_])/u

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

/** What may follow a link to a file in its word for Marshell to read the path before it: a line, and what it takes off. */
const AFTER_PATH = /^(?::\d+(?::\d+)?)?(?:[.,;:'"`\]})>*_]|~~)*(?:\s|$)/

/** The file a link's target names, and its line: its address's part after `#` is a line, or a place no file link has. */
function targetFile(address: string): { path: string; line: string } {
  const [named = '', ...place] = address.split('#')
  let path = named

  try {
    path = decodeURIComponent(named)
  } catch {
    // Not encoded.
  }

  // `file:///C:/a.ts` or `file:///home/u/a.ts`.
  const own = splitLine(path.replace(/^file:\/\/\/(?=[a-z]:)/i, '').replace(/^file:\/\/(?=\/)/i, ''))
  const number = /^L(\d+)/.exec(place.join('#'))?.[1]

  return { path: own.path, line: own.line === '' && number !== undefined ? `:${number}` : own.line }
}

/**
 * Whether a label can stand as text of its own after `before`, out of its link: it starts no list, heading or table,
 * holds no address and no HTML, its emphasis is all of it or none, and emphasis right before it starts with a word.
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

/** The places of one run that may be links, in order. */
function placesIn({ at, text }: Run, linking: Linking, hasDefinitions: boolean): Place[] {
  const parts = partsOf(text)
  const places: Place[] = []

  // A line that starts with three backticks and holds more, less those a link takes off, would start a fence.
  if (parts === undefined || /^[ \t]*`{3}/m.test(text)) {
    return places
  }

  const change = (start: number, end: number, to: string): Change => ({ start: at + start, end: at + end, text: to })
  const isRead = (end: number) => AFTER_PATH.test(text.slice(end, end + WORD_MAX))
  const fileLink = (shown: string, { href }: FileAt, title = '') => `[${linking.file}${asText(shown)}](${href}${title})`

  // Whether the text read so far holds a ~, or an underscore that may start emphasis.
  let hasTilde = false
  let hasUnderscore = false

  const noteMarks = (read: string) => {
    hasTilde ||= read.includes('~')
    hasUnderscore ||= LOOSE_UNDERSCORE.test(read)
  }

  /** An address from `start` to `end`, as a link under `label`, or under its short address. */
  const addAddress = (start: number, end: number, address: string, label?: string) => {
    const link = PLAIN_ADDRESS.test(address) && !TWO_ADDRESSES.test(address) ? webLink(address) : undefined

    const isSplit = (hasTilde && address.includes('~')) || (hasUnderscore && LOOSE_UNDERSCORE.test(address))

    // A mark in the address could end the emphasis one before it starts.
    if (link !== undefined && canLink(text, start, end) && !isSplit) {
      places.push([{ changes: [change(start, end, `[${linking.web}${asText(label ?? link.text)}](${address})`)] }])
    }
  }

  /** What may be a path and its line, from each `start` to its `end`, as `named` reads them. */
  const addPath = (names: { start: number; end: number; named: string }[]) => {
    const readings = names.flatMap(({ start, end, named }): Reading[] => {
      const { path, line } = splitLine(named)
      const file = fileAt(path, linking.root, linking.home)

      return file !== undefined && BEFORE.test(text[start - 1] ?? '') && canLink(text, start, end) && isRead(end) ? [{ file: file.path, changes: [change(start, end, fileLink(`${path}${line}`, file))] }] : []
    })

    if (readings.length > 0) {
      places.push(readings)
    }
  }

  // Whether the part after the last words read is glued to an address, which Claude Code reads on to the next blank.
  let isGlued = false

  /** The words from `from` to `to`, between two parts. */
  const addWords = (from: number, to: number) => {
    const wasGlued = isGlued
    const last = text.slice(Math.max(from, to - WORD_MAX), to).split(/[\s<]/).at(-1) ?? ''
    isGlued = /:\/\/|www\./i.test(last) || (isGlued && last.length === to - from)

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
        addPath(pathsIn(word).map(path => ({ start: start + path.from, end: start + path.to, named: word.slice(path.from, path.to) })))
      }
    }
  }

  /** A web link: the icon in its label, which else stays, but for its backticks: code has a colour of its own. */
  const addWeb = (label: Part, address: string) => {
    const link = webLink(address)
    const name = plainLabel(label.text)
    const [from, to] = [label.start + 1, label.end - 1]
    const code = (partsOf(label.text) ?? []).filter(part => part.kind === 'code')

    if (link === undefined || name === '' || code.some(({ text: held }) => held.trim() === '' || /[\r\n]|\\\|/.test(held))) {
      return
    }

    if (isAddress(name)) {
      if (bareAddress(name) === bareAddress(address)) {
        places.push([{ changes: [change(from, to, `${linking.web}${asText(link.text)}`)] }])
        return
      }

      // Another address, as written, so that the link hides nothing. A site's name over its own page is a label.
      if (bareAddress(name) !== bareAddress(address).replace(/[/?#].*$/, '')) {
        return
      }
    }

    places.push([{ changes: [change(from, from, linking.web), ...code.map(part => change(from + part.start, from + part.end, asText(part.text.trim())))] }])
  }

  /** A link to a file: under its path where the label names it, else the label and the path after it. */
  const addFile = (label: Part, { address, title, end }: { address: string; title: string; end: number }) => {
    const target = targetFile(address)
    const file = fileAt(target.path, linking.root, linking.home)
    const name = splitLine(plainLabel(label.text))

    if (file === undefined || name.path === '' || /[\r\n]/.test(title) || !isRead(end)) {
      return
    }

    const onDrive = (path: string) => (/^[a-z]:/i.test(path) ? path.toLowerCase() : path)
    const isFileAt = (path: string) => onDrive(fileAt(path, linking.root, linking.home)?.path ?? '') === onDrive(file.path)
    // From the session's folder where the target is written from the root and lies in it, as a tool row says it.
    const inside = /^(?:[a-z]:)?[\\/]/i.test(target.path) ? relative(file.path, linking.root) : target.path
    const path = isFileAt(inside) ? inside : target.path
    const isSame = isFileAt(name.path)
    const isEnd = file.path.endsWith(`/${name.path.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '')}`)

    if (isSame || isEnd) {
      if (canLink(text, label.start, end)) {
        places.push([{ file: file.path, changes: [change(label.start, end, fileLink(`${isSame ? name.path : path}${name.line || target.line}`, file, title))] }])
      }
    } else if (!isAddress(name.path) && canLink(text, label.start, end) && isLoneText(label.text, text.slice(0, label.start))) {
      places.push([{ file: file.path, changes: [change(label.start, label.start + 1, ''), change(label.end - 1, end, ` (${fileLink(`${path}${target.line}`, file, title)})`)] }])
    }
  }

  // Where each pair of brackets ends, by its start: a reference link is two.
  const brackets = new Map(parts.filter(part => part.kind === 'brackets').map(part => [part.start, part.end]))
  let past = 0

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
        return places
      } else {
        const code = part.text.trim()
        addAddress(part.start, part.end, code, code)
        addPath([{ start: part.start, end: part.end, named: code }])
      }

      continue
    }

    const isImage = text[part.start - 1] === '!'
    const after = text[part.end]

    if (after === '(') {
      addWords(past, part.start)
      const target = targetAt(text, part.end)

      // A link of a shape this does not know, or one an address may take in: the rest of the run stays.
      if (target === undefined || isGlued) {
        return places
      }

      past = target.end

      // A link in the label, or an image: more than text.
      if (!isImage && !/\][([]/.test(part.text)) {
        if (/^https?:/i.test(target.address)) {
          addWeb(part, target.address)
        } else {
          addFile(part, target)
        }
      }
    } else if (after === '[') {
      addWords(past, part.start)
      past = brackets.get(part.end) ?? part.end + 1
    } else if (isImage || hasDefinitions) {
      addWords(past, part.start)
      past = part.end
    }
  }

  addWords(past, text.length)

  return places
}

/**
 * `reply` as Claude Code is to draw it: each web link and each file that is there a link with its icon. The files are
 * looked up side by side, and past `FILES_ASKED` of them none is. Itself, byte for byte, where it holds no such place.
 */
export async function linkedReply(reply: string, linking: Linking): Promise<string> {
  const hasDefinitions = DEFINITIONS.test(reply)
  const places = runsOf(reply).flatMap(run => placesIn(run, linking, hasDefinitions))
  const asked = [...new Set(places.flatMap(place => place.flatMap(({ file }) => file ?? [])))].slice(0, FILES_ASKED)
  const answers = await Promise.all(asked.map(linking.isFile))
  const there = new Set(asked.filter((_, i) => answers[i]))
  let drawn = ''
  let at = 0

  for (const place of places) {
    for (const { start, end, text } of place.find(({ file }) => file === undefined || there.has(file))?.changes ?? []) {
      drawn += `${reply.slice(at, start)}${text}`
      at = end
    }
  }

  return `${drawn}${reply.slice(at)}`
}
