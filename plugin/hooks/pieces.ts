/**
 * What a reply holds as the screen shows it (Doofess/better-tui#129), for the plugin to draw itself: its blocks, and the
 * text in them as pieces, each link and each file that runs a piece of its own. All of it is read from the Markdown Claude
 * Code is handed (replies.ts), with the parts and targets markdown.ts finds, so a link here is one there and leads where it
 * does. What Claude Code draws of the rest is as observed in 2.1.358 (agent-wiki shared/notes/claude-code/
 * 2026-12-31-replies-drawn-by-the-plugin-to-the-cell-2.1.358.md and 2026-12-30-marked-version-and-images-in-replies-2.1.358.md):
 * it reads no definitions and no single `~`, and writes out HTML, entities, images and mail addresses. A text it is not
 * known to read so has no pieces, and the block it stands in is Claude Code's to draw.
 */

import { artifactMark } from './links'
import { matchAt, type Outline, type Part, partsOf, type Run, startsBlock, targetAt, type TopBlock, unescaped } from './markdown'

/** Which icon stands before a name, a web link's or a file's. */
export type Icon = 'web' | 'file'

type Style = { bold?: true; italic?: true; strikethrough?: true; code?: true }
/** A text in one style, a line break in it one on screen. */
export type Styled = { text: string } & Style

/**
 * A piece of a line of text: text; a link, with where it leads and its `label`, its icon apart; or the name of a file that a
 * click would run, or of one on another PC, which is no link. One with no `icon` has none in Claude Code's drawing either: a
 * link left as Claude wrote it, a file that runs and is not there.
 */
export type Piece = ({ is: 'text' } & Styled) | { is: 'link'; href: string; icon?: Icon; label: Styled[] } | ({ is: 'runs'; icon?: Icon } & Styled)

/**
 * A block at the top level of a reply: where it stands in the reply as written, from the `start` of its first line to the
 * `end` of its last, the `markdown` Claude Code draws it from, which stands `at` that place of the reply's, and what is
 * `drawn`: undefined where that cannot be told exactly, and Claude Code is to draw the block. `holdsName` where it holds a
 * link or a file that runs, or, where what is drawn cannot be told, where it may. What is drawn of a block that holds none is
 * read when asked for, as most are such.
 */
export type ReplyBlock = { start: number; end: number; kind: Outline['kind']; at: number; markdown: string; holdsName: boolean; drawn: () => Outline<Piece[]> | undefined }

/**
 * A change of the reply (replies.ts) as it was written: what stood from `start` to `end` is `text` now, in which `put` is an
 * icon or, with its icon and marks, the name of a file that runs, and `bare` what it is without that icon.
 */
export type Written = { start: number; end: number; text: string; put?: Put | undefined; bare?: string | undefined }
/** From `at` to `end` of a text the plugin has put an `icon`, or the name `runs` after it. */
type Put = { at: number; end: number; icon?: Icon | undefined; runs?: string | undefined }

/** What a text can hold that is drawn as anything but itself. */
const MARKED = /[\\`*_~[<\t]|:\/\/|www\.|#\d| {2}\n/i
/** An address Claude Code makes a link of by itself, or may, which ends where it is not always known. That of a file it does not. */
const ADDRESS = /(?:https?|ftp):\/\/|www\./i
/** One that surely ends where this does, before what ends a sentence or wraps it. */
const PLAIN_ADDRESS = /(?:https?:\/\/|www\.)[a-z\d][\w./:?=&#%+@,;!-]*[a-z\d/#=%+-](?=[?!.,:;)"'\]]*(?:\s|$))/iy
/** A GitHub issue or pull request in short, `owner/repo#12`, which Claude Code links by this rule (2.1.358's binary, offset 117217283). */
const ISSUE = /(?<![\w./-])([a-z\d][\w-]*\/[a-z\d][\w.-]*)#(\d+)\b/gi
/** In brackets after brackets, words that are no target for any reader: `[1](see below)`. */
const NO_TARGET = /\([^\s()<>"'`\\[\]]+[ \t]+[^\s()<>"'`\\[\]][^()<>"'`\\[\]]*\)/y
/** Where a tag's letters stand, and what it holds, nothing of which is read as more than text. */
const PLAIN_TAG = /^(?:[^\\`*_~[\]]|(?<=[a-z\d])_(?=[a-z\d]))*$/i

/** A sign of emphasis at one place, one or more of `*` or `_`, or `~~`, and what of it is not used yet. */
type Sign = { char: string; start: number; end: number; length: number; opens: boolean; closes: boolean }
/** What a pair of signs holds is drawn in `style`: `length` of each makes the pair, from `from` and from `to`. */
type Pair = { from: number; to: number; length: number; style: Style }

const isBlank = (char: string) => char === '' || /\s/.test(char)
const isPunctuation = (char: string) => /[\p{P}\p{S}]/u.test(char)

/** Of more signs waiting for their end than this none are paired, so that a long text is read in time. */
const OPEN_MAX = 100

/**
 * The pairs `signs` make where CommonMark and `marked` agree on them: each of the last one open, with none left over
 * between the two (`_a **b_ c**`), and as long as the one it closes or three (`*a**` they read apart). Undefined where they
 * may not.
 */
function pairsOf(signs: Sign[]): Pair[] | undefined {
  const pairs: Pair[] = []
  const open: Sign[] = []
  // Where the last that could only close found none to.
  let stray = -1

  for (const sign of signs) {
    if (sign.length > 3 || open.length > OPEN_MAX) {
      return undefined
    }

    while (sign.closes && sign.start < sign.end && open.some(({ char }) => char === sign.char)) {
      const opener = open.at(-1)

      if (opener?.char !== sign.char || opener.start < stray || (opener.length !== sign.length && opener.length < 3 && sign.length < 3)) {
        return undefined
      }

      const length = Math.min(2, opener.end - opener.start, sign.end - sign.start)
      opener.end -= length
      pairs.push({ from: opener.end, to: sign.start, length, style: sign.char === '~' ? { strikethrough: true } : length === 2 ? { bold: true } : { italic: true } })
      sign.start += length

      if (opener.start === opener.end) {
        open.pop()
      }
    }

    if (sign.start < sign.end) {
      if (sign.opens) {
        open.push(sign)
      } else if (sign.closes) {
        stray = sign.start
      }
    }
  }

  return pairs
}

/** Two texts in the same style, as a reply has it or as it is drawn, where a heading's has a line under it too. */
export const isSameStyle = (a: Style & { underline?: true }, b: Style & { underline?: true }): boolean =>
  a.bold === b.bold && a.italic === b.italic && a.underline === b.underline && a.strikethrough === b.strikethrough && a.code === b.code

/** `parts` of a text, those beside each other that are one as what `asOne` makes of them. */
export function joined<T>(parts: readonly T[], asOne: (last: T, part: T) => T | undefined): T[] {
  const kept: T[] = []

  for (const part of parts) {
    const last = kept.at(-1)
    const one = last === undefined ? undefined : asOne(last, part)

    if (one === undefined) {
      kept.push(part)
    } else {
      kept[kept.length - 1] = one
    }
  }

  return kept
}

/** `pieces` without those of no text, and texts of one style beside each other as one. */
const inStyles = (pieces: Piece[]): Piece[] =>
  joined(
    pieces.filter(piece => piece.is !== 'text' || piece.text !== ''),
    (last, piece) => (last.is === 'text' && piece.is === 'text' && isSameStyle(last, piece) ? { ...last, text: last.text + piece.text } : undefined),
  )

/** Whether no link may lead to `address`: a click could run something, by what was looked up there. */
type IsBarred = (address: string) => boolean

/**
 * The pieces of one text of the Markdown Claude Code is handed, in order, undefined where they cannot be told, or where a
 * link in it is `isBarred`: one the plugin missed, which no piece is to make a link of too.
 */
function piecesOf(text: string, puts: Put[], isBarred: IsBarred): Piece[] | undefined {
  if (!MARKED.test(text) && puts.length === 0) {
    return text === '' ? [] : [{ is: 'text', text }]
  }

  const parts = partsOf(text)

  if (parts === undefined || /^ |\t|\\\n/.test(text)) {
    return undefined
  }

  // The icons no link is found for yet.
  const icons = new Map(puts.filter(({ runs }) => runs === undefined).map(put => [put.at, put]))
  const names = puts.filter(({ runs }) => runs !== undefined)
  // Asked once of the whole text, and not of each stretch of it: whether any is drawn as other than itself, and where an
  // address or an issue may be, of which the first not passed.
  const isPlain = !/\\| {2}\n/.test(text)
  const spots = Array.from(text.matchAll(/:\/\/|www\.|#\d/gi), ({ index }) => index)
  let spot = 0
  let isTold = true

  /** What cannot be told ends the reading. */
  const untold = (): Piece[] => {
    isTold = false
    return []
  }

  /**
   * The text from `from` to `to`, with no marks of emphasis and no parts in it, but links it makes by itself, where it is no
   * label's. `starts` and `ends` where what stands beside it there is a line's end or a mark that is not drawn.
   */
  const plain = (from: number, to: number, style: Style, isLabel: boolean, starts: boolean, ends: boolean): Piece[] => {
    const own = text.slice(from, to)

    while ((spots[spot] ?? to) < from) {
      spot++
    }

    const mayLink = !isLabel && (spots[spot] ?? to) < to

    if (isPlain && !mayLink) {
      return [{ is: 'text', text: own, ...style }]
    }

    const shown = (part: string): Piece => ({ is: 'text', ...style, text: isPlain ? part : unescaped(part.replace(/ {2,}\n/g, '\n')) })

    if (!mayLink) {
      return [shown(own)]
    }

    const links: { at: number; end: number; href: string }[] = [...own.matchAll(ISSUE)].map(({ 0: whole, 1: repo, 2: number, index }) => ({ at: index, end: index + whole.length, href: `https://github.com/${repo}/issues/${number}` }))

    for (let at = own.search(ADDRESS); at >= 0; ) {
      const [address = ''] = matchAt(PLAIN_ADDRESS, own, at) ?? []
      const end = at + address.length
      const isWhole = /^[?!.,:;)"'\]]*\s/.test(own.slice(end)) || ends

      const isSite = /^www/i.test(address)

      if (address === '' || !isWhole || !(at === 0 ? starts : (isSite ? /[\s(]/ : /[\s([{"']/).test(own[at - 1] ?? '')) || /&\w+$/.test(address)) {
        return untold()
      }

      links.push({ at, end, href: isSite ? `http://${address}` : address })
      const next = own.slice(end).search(ADDRESS)
      at = next < 0 ? -1 : end + next
    }

    const pieces: Piece[] = []
    let past = 0

    for (const { at, end, href } of links.sort((a, b) => a.at - b.at)) {
      // An issue in an address is a part of it.
      if (at >= past) {
        pieces.push(shown(own.slice(past, at)), { is: 'link', href, label: [{ ...style, text: own.slice(at, end) }] })
        past = end
      }
    }

    return [...pieces, shown(own.slice(past))]
  }

  /** Whether a `!` no `\` writes as text stands right before `start`. */
  const isImageAt = (start: number) => text[start - 1] === '!' && (/\\*$/.exec(text.slice(0, start - 1))?.[0].length ?? 0) % 2 === 0

  /** A part of the text, as `draw` gives it in a style. */
  type Held = { from: number; to: number; draw: (style: Style) => Piece[] }

  /** The link or image that `label` starts, undefined where it is text. */
  const linkAt = (label: Part, index: number, isLabel: boolean): Held | undefined => {
    if (text[label.end] !== '(') {
      return undefined
    }

    const target = targetAt(text, label.end)
    const [from, to] = [label.start, target?.end ?? label.end]

    if (target === undefined) {
      const [words] = matchAt(NO_TARGET, text, label.end) ?? []
      // Some read no marks in brackets with a link's shape.
      return words === undefined || /[*_~]/.test(`${label.text}${words}`) ? { from, to, draw: untold } : undefined
    }

    const { address } = target
    // The title in the marks it is always shown in.
    const title = target.title === '' ? '' : ` ("${target.title.trim().slice(1, -1)}")`
    // Behind a label with brackets in it `marked` reads the marks in an address too.
    const isOdd = address === '' || /[\\\n]/.test(title) || (label.text.includes('[') && /[*_~]/.test(text.slice(label.end, to)))

    if (isImageAt(label.start)) {
      const shown = label.text === '' ? address : `${label.text} (${address}${title.replace(/^ \((.*)\)$/, ' $1')})`
      return { from: from - 1, to, draw: style => (isOdd || /[[\]\\<\n]/.test(label.text) || (label.text === '' && title !== '') ? untold() : [{ is: 'text', ...style, text: shown }]) }
    }

    const draw = (style: Style): Piece[] => {
      const put = icons.get(label.start + 1)
      icons.delete(label.start + 1)
      const pieces = read(put?.end ?? label.start + 1, label.end - 1, index + 1, style, true)
      const own = pieces.flatMap(({ is, ...styled }) => (is === 'text' && 'text' in styled ? [styled] : []))

      // A link in the label of one is drawn by itself, and a file that runs is not known to be.
      if (isOdd || isLabel || own.length < pieces.length || (put === undefined && isBarred(address))) {
        return untold()
      }

      if (/^mailto:/i.test(address)) {
        const mail = address.slice('mailto:'.length)
        return title !== '' || own.map(({ text }) => text).join('') === mail ? untold() : [...pieces, { is: 'text', ...style, text: ` (${mail})` }]
      }

      const link: Piece = { is: 'link', href: address, ...(put?.icon === undefined ? {} : { icon: put.icon }), label: own.length === 0 ? [{ ...style, text: address }] : own }
      return title === '' ? [link] : [link, { is: 'text', ...style, text: ` (${address})${title}` }]
    }

    return { from, to, draw }
  }

  /** What a part other than brackets is drawn as. */
  const drawnPart = (part: Part, isLabel: boolean): Held['draw'] => {
    const whole = text.slice(part.start, part.end)

    if (part.kind === 'code') {
      const own = part.text.replace(/\n/g, ' ')
      const shown = /^ .*[^ ].* $/.test(own) ? own.slice(1, -1) : own
      // Claude Code links an address in code too, over how much of it is not known.
      return style => (ADDRESS.test(own) ? untold() : [{ is: 'text', ...style, code: true, text: shown }])
    }

    if (part.kind === 'address' || /^[a-z][a-z\d+.-]{1,31}:/i.test(part.text)) {
      return style => (isLabel || /^mailto:/i.test(part.text) || isBarred(part.text) ? untold() : [{ is: 'link', href: part.text, label: [{ ...style, text: part.text }] }])
    }

    // A mail address loses its brackets and is no link.
    if (/^[^\s@:]+@[^\s@]+$/.test(part.text)) {
      return style => [{ is: 'text', ...style, text: part.text }]
    }

    return style => (PLAIN_TAG.test(whole) && !/:\/\/|www\.|#\d| {2}\n|<[^\s<>]+[:@]/i.test(whole) ? [{ is: 'text', ...style, text: whole }] : untold())
  }

  /** The parts, and the names that run, that stand by themselves between `from` and `to`, from the part `index` on. */
  const heldIn = (from: number, to: number, index: number, isLabel: boolean): Held[] => {
    // A name's backticks and those beside it are read as one mark.
    const isBeside = (at: number) => text[at - 1] === '`' && text[at] === '`'
    const held: Held[] = names
      .filter(({ at }) => at >= from && at < to)
      .map(({ at, end, icon, runs = '' }) => ({ from: at, to: end, draw: style => (isLabel || ADDRESS.test(runs) || isBeside(at) || isBeside(end) ? untold() : [{ is: 'runs', ...(icon === undefined ? {} : { icon }), ...style, text: runs }]) }))
    const ofNames = held.length
    let past = from
    let name = 0

    for (let i = index; i < parts.length; i++) {
      const part = parts[i]

      if (part === undefined || part.start >= to) {
        break
      }

      while (name < ofNames && (held[name]?.to ?? 0) <= part.start) {
        name++
      }

      if (part.start < past || (name < ofNames && (held[name]?.from ?? 0) <= part.start)) {
        continue
      }

      const one = part.kind === 'brackets' ? linkAt(part, i, isLabel) : { from: part.start, to: part.end, draw: drawnPart(part, isLabel) }

      if (one !== undefined) {
        held.push(one)
        past = one.to
      }
    }

    held.sort((a, b) => a.from - b.from)

    // A name that runs in an image or a link.
    return held.some(({ to: end }, i) => end > (held[i + 1]?.from ?? end)) ? [{ from, to, draw: untold }] : held
  }

  /** The signs of emphasis from `from` to `to` that stand in none of `held`. */
  const signsIn = (from: number, to: number, held: Held[]): Sign[] => {
    const signs: Sign[] = []
    let past = from

    for (const { from: start, to: end } of [...held, { from: to, to }]) {
      for (const { 0: found, index } of text.slice(past, start).matchAll(/\\[^\n]|\*+|_+|~+/g)) {
        const at = past + index
        const char = found.charAt(0)

        if (char === '\\' || (char === '~' && found.length !== 2)) {
          continue
        }

        // Whole characters, of two units each past the first 65,536: of the one before, its second is at hand.
        const isPair = /[\uDC00-\uDFFF]/.test(text.charAt(at - 1))
        const before = at === from ? '' : text.slice(at - (isPair ? 2 : 1), at)
        const after = at + found.length === to ? '' : String.fromCodePoint(text.codePointAt(at + found.length) ?? 0)
        const isLeft = !isBlank(after) && (!isPunctuation(after) || isBlank(before) || isPunctuation(before))
        const isRight = !isBlank(before) && (!isPunctuation(before) || isBlank(after) || isPunctuation(after))
        const [opens, closes] = char === '_' ? [isLeft && (!isRight || isPunctuation(before)), isRight && (!isLeft || isPunctuation(after))] : [isLeft, isRight]
        signs.push({ char, start: at, end: at + found.length, length: found.length, opens, closes })
      }

      past = end
    }

    return signs
  }

  /** The pieces from `from` to `to`, the text of a line or of a label (`isLabel`), in `style`. */
  const read = (from: number, to: number, index: number, style: Style, isLabel: boolean): Piece[] => {
    const held = heldIn(from, to, index, isLabel)
    const pairs = pairsOf(signsIn(from, to, held))

    if (pairs === undefined) {
      return untold()
    }

    // Where the style changes, over the marks that do it, and what is drawn by itself.
    const turns: (Held | { from: number; to: number; pair: Pair; isStart: boolean })[] = [
      ...held,
      ...pairs.flatMap(pair => [
        { from: pair.from, to: pair.from + pair.length, pair, isStart: true },
        { from: pair.to, to: pair.to + pair.length, pair, isStart: false },
      ]),
    ].sort((a, b) => a.from - b.from)
    const pieces: Piece[] = []
    // The style of each pair open, the outer first.
    const styles = [style]
    let at = from
    let starts = true

    for (const turn of [...turns, undefined]) {
      const own = styles.at(-1) ?? style
      const end = turn?.from ?? to

      if (end > at) {
        pieces.push(...plain(at, end, own, isLabel, starts, turn === undefined || ('pair' in turn && !turn.isStart)))
      }

      if (turn === undefined || !isTold) {
        break
      }

      if ('draw' in turn) {
        pieces.push(...turn.draw(own))
      } else if (turn.isStart) {
        styles.push({ ...own, ...turn.pair.style })
      } else {
        styles.pop()
      }

      starts = 'pair' in turn && turn.isStart
      at = turn.to
    }

    return isTold ? inStyles(pieces) : []
  }

  const pieces = read(0, text.length, 0, {}, false)

  return isTold && icons.size === 0 ? pieces : undefined
}

/**
 * An item's `blocks` with the box of a task as it is drawn, `[X]` as `[x]`; undefined where what stands after it may be read
 * as a block of its own, or its blanks as one.
 */
function boxed(blocks: Outline<Piece[]>[] | undefined): Outline<Piece[]>[] | undefined {
  const [first, ...others] = blocks ?? []

  if (first === undefined || !('text' in first)) {
    return blocks
  }

  const [piece, ...rest] = first.text
  const [box, after] = piece?.is === 'text' ? [piece.text.slice(0, '[x] '.length), piece.text.slice('[x] '.length)] : []

  if (piece?.is !== 'text' || box === undefined || after === undefined || !/^\[[ x]\] $/i.test(box) || (after === '' && rest.length === 0)) {
    return blocks
  }

  return after.startsWith(' ') || startsBlock(after) ? undefined : [{ ...first, text: [{ ...piece, text: `${box.toLowerCase()}${after}` }, ...rest] }, ...others]
}

/** What may be a link in a block no more is known of. */
const MAY_LINK = /\]\(|:\/\/|www\.|#\d|<[^\s<>]+[:@]/i

/** The texts of a block, in the order they stand. */
export function textsOf(block: Outline<Piece[]>): Piece[][] {
  switch (block.kind) {
    case 'paragraph':
    case 'heading':
      return [block.text]
    case 'list':
      return block.items.flatMap(({ blocks }) => blocks.flatMap(textsOf))
    case 'quote':
      return block.blocks.flatMap(textsOf)
    case 'table':
      return block.rows.flat()
    default:
      return []
  }
}

/** Whether any text of a block holds a link or a file that runs. */
const holdsName = (block: Outline<Piece[]>): boolean => textsOf(block).some(text => text.some(({ is }) => is !== 'text'))

/**
 * What writes each of `changes` in the `run` it stands in, the runs given in their order, and what is put there; undefined
 * where one stands in more than that run. Its later lines lose the blanks they start with, a cell its `\` before a `|`.
 */
function writerOf(changes: Written[]) {
  // The first change not written yet.
  let next = 0

  const write = ({ at, text }: Run, isCell: boolean): { text: string; puts: Put[] } | undefined => {
    const own = (part: string) => (isCell ? part.replace(/\\\|/g, '|') : part.replace(/(?:\r\n|\r|\n)[ \t]*/g, '\n'))
    const end = at + text.trimEnd().length
    const puts: Put[] = []
    let past = at + (isCell ? text.length - text.trimStart().length : 0)
    let written = ''

    for (let change = changes[next]; change !== undefined && change.start <= end; change = changes[next]) {
      if (change.start < past || change.end > end) {
        return undefined
      }

      written += own(text.slice(past - at, change.start - at))

      if (change.put !== undefined) {
        const [from, to] = [change.put.at, change.put.end].map(place => written.length + own(change.text.slice(0, place)).length)
        puts.push({ ...change.put, at: from ?? 0, end: to ?? 0 })
      }

      written += own(change.text)
      past = change.end
      next++
    }

    return { text: written + own(text.slice(past - at, end - at)), puts }
  }

  return { write, isDone: () => next === changes.length }
}

/** A table's `rows` as they are drawn, each of as many cells as the first, its head: what is more is left out, and one that is missing is empty. */
const asDrawn = (rows: Piece[][][]): Piece[][][] => rows.map(row => (rows[0] ?? []).map((_, column) => row[column] ?? []))

/** `outline` with its texts as pieces, each of `changes` written in the text it stands in; undefined where that cannot be told. */
function drawnBy(outline: Outline, changes: Written[], isBarred: IsBarred): Outline<Piece[]> | undefined {
  const { write, isDone } = writerOf(changes)

  /** The pieces of a run with its changes written. */
  const read = (run: Run, isCell: boolean): Piece[] | undefined => {
    const written = write(run, isCell)
    return written && piecesOf(written.text, written.puts, isBarred)
  }

  /** `found`, undefined where one of it is. */
  const all = <T>(found: (T | undefined)[]): T[] | undefined => (found.some(one => one === undefined) ? undefined : found.flatMap(one => (one === undefined ? [] : [one])))

  const drawnAll = (blocks: Outline[]) => all(blocks.map(drawn))

  const drawn = (block: Outline): Outline<Piece[]> | undefined => {
    switch (block.kind) {
      case 'paragraph':
      case 'heading': {
        const text = read(block.text, false)
        return text && { ...block, text }
      }
      case 'list': {
        const items = all(
          block.items.map(({ blanks, blocks }) => {
            const own = boxed(drawnAll(blocks))
            return own && { blanks, blocks: own }
          }),
        )
        return items && { ...block, items }
      }
      case 'quote': {
        const blocks = drawnAll(block.blocks)
        return blocks && { ...block, blocks }
      }
      case 'table': {
        const rows = all(block.rows.map(row => all(row.map(cell => read(cell, true)))))
        return rows && { ...block, rows: asDrawn(rows) }
      }
      default:
        return block
    }
  }

  const found = drawn(outline)

  // One in none of its texts is in what is drawn as written.
  return isDone() ? found : undefined
}

/**
 * A text whose pieces cannot be told as no less than what Claude Code may draw for it: its Markdown, each link as its label
 * alone, but for one whose address, or a mark before it, may be drawn too.
 */
function atMost(text: string): string {
  let shown = ''
  let past = 0

  for (const { kind, start, end } of partsOf(text) ?? []) {
    const target = kind === 'brackets' && start >= past && text[start - 1] !== '!' && text[end] === '(' ? targetAt(text, end) : undefined

    if (target !== undefined && target.title === '' && /^(?:https?|file):/i.test(target.address) && artifactMark(target.address) === '') {
      shown += `${text.slice(past, start)}${text.slice(start + 1, end - 1)}`
      past = target.end
    }
  }

  return `${shown}${text.slice(past)}`
}

/** What stands from `at` to `end` of a reply's Markdown becomes `text`. */
export type Swap = { at: number; end: number; text: string }
/**
 * A table with a name's icon in it: its `rows` as they are drawn, its head first, each cell in pieces, and what takes its
 * `icons` out of the Markdown, one in a cell that is not drawn among them: it goes or stays with the others, and no one sees
 * it. A cell whose pieces cannot be told is one text, no shorter than its own (`atMost`).
 */
export type IconTable = { rows: Piece[][][]; icons: Swap[] }

/** Those of a reply's `tables` (`blocksOf`) that hold a name's icon, `changes` written in them. */
export function iconTables(tables: Run[][][], changes: Written[], isBarred: IsBarred): IconTable[] {
  // The first change not passed yet, and how much longer those before it have made the text.
  let next = 0
  let longer = 0

  return tables.flatMap(rows => {
    // Of any row, as one that has but begun, a lone `|`, has no cell.
    const cells = rows.flat()
    const [first, last] = [cells[0], cells.at(-1)]
    const own: Written[] = []
    const icons: Swap[] = []

    for (let change = changes[next]; change !== undefined && first !== undefined && last !== undefined && change.start <= last.at + last.text.length; change = changes[next]) {
      const { start, end, text, bare } = change

      if (start >= first.at) {
        own.push(change)
        icons.push(...(bare === undefined ? [] : [{ at: start + longer, end: start + longer + text.length, text: bare }]))
      }

      longer += text.length - (end - start)
      next++
    }

    if (icons.length === 0) {
      return []
    }

    const { write } = writerOf(own)
    const read = (run: Run): Piece[] => {
      const { text, puts } = write(run, true) ?? { text: run.text, puts: [] }
      return piecesOf(text, puts, isBarred) ?? [{ is: 'text', text: atMost(text) }]
    }

    // Each cell is read, drawn or not, as the changes are written in their turn.
    return [{ icons, rows: asDrawn(rows.map(row => row.map(read))) }]
  })
}

/**
 * A reply's `markdown` with `swaps` made, in the order they stand, and its `blocks` in it. What is `drawn` of them stays, a
 * name there with the icon that is taken out here: by these pieces the table is long and Claude Code's to draw (parts.ts), and
 * without the icons it might pass for a short one.
 */
export function withSwaps(markdown: string, blocks: () => ReplyBlock[], swaps: Swap[]): { markdown: string; blocks: () => ReplyBlock[] } {
  let text = ''
  let past = 0

  for (const { at, end, text: own } of swaps) {
    text += `${markdown.slice(past, at)}${own}`
    past = end
  }

  text += markdown.slice(past)

  const moved = () => {
    // The first swap not passed yet, and how much longer those before it have made the text.
    let next = 0
    let longer = 0

    /** Where a place has gone, each asked for no earlier than the last: one where a swap stands is before it. */
    const placeOf = (place: number): number => {
      for (let swap = swaps[next]; swap !== undefined && swap.at < place; swap = swaps[next]) {
        longer += swap.text.length - (swap.end - swap.at)
        next++
      }

      return place + longer
    }

    return blocks().map(block => {
      const at = placeOf(block.at)
      return { ...block, at, markdown: text.slice(at, placeOf(block.at + block.markdown.length)) }
    })
  }

  return { markdown: text, blocks: moved }
}

/** The blocks of a reply, `tops` as markdown.ts finds them, and `markdown` what `changes`, in the order they stand, make of it. */
export function blocksWith(tops: TopBlock[], changes: Written[], markdown: string, isBarred: IsBarred): ReplyBlock[] {
  // The first change not passed yet, and how much longer those before it have made the text.
  let next = 0
  let longer = 0

  /** The changes not passed that start before `end`. */
  const passed = (end: number): Written[] => {
    const first = next

    for (let change = changes[next]; change !== undefined && change.start < end; change = changes[next]) {
      longer += change.text.length - (change.end - change.start)
      next++
    }

    return changes.slice(first, next)
  }

  return tops.map(({ start, end, kind, outline }) => {
    passed(start)
    const from = start + longer
    // One may stand right at its end.
    const own = passed(end + 1)
    const block = { start, end, kind, at: from, markdown: markdown.slice(from, end + longer) }

    if (own.length === 0 && !MAY_LINK.test(block.markdown)) {
      return { ...block, holdsName: false, drawn: () => outline && drawnBy(outline, own, isBarred) }
    }

    const drawn = outline && drawnBy(outline, own, isBarred)
    return { ...block, holdsName: drawn === undefined || holdsName(drawn), drawn: () => drawn }
  })
}
