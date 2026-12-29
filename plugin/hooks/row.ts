/**
 * The second row's layout (Doofess/better-tui#90): where the pieces a layout of the bar leaves it (bar.ts's `Overflow`) stand
 * on the hint line, as a row the mod draws (`placeRow`) or in Claude Code's own grey tail (`fitPieces`). Pure, as bar.ts is:
 * hint.ts says what the row opens with and which of the two it is, and the hooks module draws what comes back.
 */

import { BLOCKS, cellsOf, MARGIN, type Moved, type Overflow, SEPARATOR, type Span, type Time, toBlock, type TopBlocks, widthOf, withTime } from './bar'

/** Screen column where the engine starts the mode label, or the hint when there is none (measured on 2.1.310). */
export const HINT_X = 2

/**
 * The hint line's right limit for a tree of the hook's own, in a window `columns` wide: the screen column after the last
 * cell, the status line's own last, so the two lines' right ends stand in one column. A cell past it is cut with an
 * ellipsis, and some four to eight wrap the mode label onto a second row (measured on 2.1.358 at 60 to 200 columns:
 * agent-wiki shared/notes/claude-code/2026-12-25-hint-line-right-limit-2.1.358.md).
 */
const rowEnd = (columns: number) => HINT_X + columns - MARGIN

/**
 * The same limit for the engine's own dim `tail`, a cell short of the bar's end: the engine keeps that cell for itself and
 * ends a longer tail in an ellipsis there (measured on 2.1.358, the same note).
 */
export const tailEnd = (columns: number) => rowEnd(columns) - 1

/**
 * The separator `inRow` puts between two pieces. It has no colour of its own: a draw gives it the text colour of the background
 * it draws on.
 */
export const separatorSpan: Span = { text: SEPARATOR, colour: null, bold: false }

/** Spans at a column of the hook's tree. */
export type Placed = { col: number; spans: Span[] }

/** Spans, the cells they take, and those of the `icon` before their blocks or their text (`toBlock`). */
type Counted = { spans: Span[]; cells: number; icon: number }
const countedOf = (spans: Span[]): Counted => ({ spans, cells: widthOf(spans), icon: toBlock(spans) })

/** A meter's `spans`, its name after its icon. */
const withName = ([icon, ...rest]: Span[], name: Span | undefined): Span[] =>
  icon === undefined ? [] : name === undefined ? [icon, ...rest] : [icon, name, ...rest]

/** A plan window's meter, which alone has shorter forms (`FORMS`). */
const isPlanMeter = ({ role }: Moved | Time) => role === '5h' || role === '7d'

/** A meter, among a row's pieces and their times. */
const isMeter = (piece: Moved | Time): piece is Moved => piece.role === 'cache' || isPlanMeter(piece)

/**
 * Whether a piece lines up with the top row: the meters, the model and the effort. The cost, and a session time that has left
 * the top row, keep the row's right end (Doofess/better-tui#73).
 */
const mayLineUp = ({ role }: Moved) => role !== 'cost' && role !== 'time'

/** A `piece` as it is drawn, with its `time` or without, its cells counted. */
type Loose = Counted & { piece: Moved; time: Time | undefined }

/**
 * One at a column of the hook's tree, a stacked meter's blocks `under` some of the top row's: `isNamed`, its name drawn after
 * its icon; and `isLined`, its text under a text of the top row (`linedUp`).
 */
type Standing = Loose & { col: number; under?: TopBlocks; isNamed?: boolean; isLined?: boolean }

/** The column after a piece's last cell. */
const endOf = (piece: Standing) => piece.col + piece.cells

/** Blank cells at least after a piece, and after the row's own front. */
export const ROW_GAP = 2

/**
 * Blank cells enough on either side of a piece that lines up with the top row, and between the cache meter's percentage there
 * and its time: the rows line up to the column, and one cell off reads as a mistake (the live checks of Doofess/better-tui#84
 * and Doofess/better-tui#85, 2026-12-29).
 */
const LINED_GAP = 1

/** The first column with `gap` blank cells after what ends before the column `end`; 0 where nothing stands before it. */
const clearOf = (end: number, gap = ROW_GAP) => (end === 0 ? 0 : end + gap)

/**
 * What the second row is laid out in, by the column of the hook's tree: its cells after its own `front` up to `end`, and the
 * top row's `blocks` above it, and its `texts` (Overflow), still by the screen column, of which the tree's first is `origin`.
 * `isOneWindow` is one plan window reported, its meter in the second row: the blocks above are the context meter's alone.
 */
type Room = { front: number; end: number; blocks: TopBlocks[]; texts: number[]; origin: number; isOneWindow: boolean }

/** Whether any of the `cells` from the column `col` on is under one of `blocks`, but for its `own`. */
const isUnderAny = (blocks: TopBlocks[], col: number, cells: number, own?: TopBlocks) =>
  blocks.some(above => above !== own && col < above.first + BLOCKS && col + cells > above.first)

/**
 * The cells the piece at `at` in `row` may take, up to the column `to`: `gap` blank ones after what stands before it, and
 * LINED_GAP before the next piece.
 */
const freeAt = (row: Standing[], at: number, gap: number, { front, end }: Room) => {
  const [before, after] = [row[at - 1], row[at + 1]]
  return { from: clearOf(before === undefined ? front : endOf(before), gap), to: after === undefined ? end : after.col - LINED_GAP }
}

/**
 * The pieces at a column of their own, left to right, or null where one has no place there: nothing but blocks stands under the
 * top row's blocks.
 */
function standingIn({ front, end, blocks }: Room, standing: Standing[]): Standing[] | null {
  const row = standing.toSorted((a, b) => a.col - b.col)
  let before = front

  for (const piece of row) {
    if (piece.col < clearOf(before) || isUnderAny(blocks, piece.col, piece.cells, piece.under)) {
      return null
    }

    before = endOf(piece)
  }

  return before > end ? null : row
}

/**
 * The one placement step: the second row, left to right, with the `loose` pieces beside those `standing` (`standingIn`), or
 * null where not all have a place. Nothing but blocks stands under the top row's blocks. In order from the right, each of the
 * loose stands as far right as it has a place, a separator's cells before the piece after it. The 5-hour meter stands left of
 * the 7-day one, wherever that stands, and the meter of a plan window reported alone left of the cache meter's blocks where it
 * has a place there (the owner, 2026-12-29, Doofess/better-tui#85).
 *
 * With `lined`, a loose piece may stand in line with the top row too, with LINED_GAP on either side: the places the row has once
 * its pieces are lined up, so that none is missing that fits there. `lined.beforeCost` is the cells before a cost at its own
 * column for a piece not in line.
 *
 * Written with plain loops: it runs up to some 25 times a draw, and a spread or a callback costs the plugin's runtime far more
 * than it does Node.
 */
function inRow(standing: readonly Standing[], loose: Loose[], room: Room, lined?: { beforeCost: number }): Standing[] | null {
  if (loose.length === 0) {
    return [...standing]
  }

  const { front, end, blocks, texts, origin, isOneWindow } = room
  const gap = lined === undefined ? ROW_GAP : LINED_GAP
  const last = standing.at(-1)?.col ?? 0
  let start = clearOf(front, gap)
  let least = -gap

  for (const { cells } of standing) {
    least += cells + gap
  }

  for (const { cells } of loose) {
    least += cells + gap
  }

  // Blocks above with none of these under them leave the row blank there: it starts after them, or has a gap as wide.
  for (const above of blocks) {
    const to = above.first + BLOCKS

    if (to > start && to <= last && !standing.some(({ under }) => under === above)) {
      if (above.first <= start) {
        start = to
      } else {
        least += BLOCKS - gap
      }
    }
  }

  // The fewest cells they all take: a row too short for them is mostly so by far, and no place is looked for in it.
  if (start + least > end) {
    return null
  }

  const row = [...standing]

  // The cells a loose piece may not reach into: under the blocks above, and the standing pieces with the cells around them.
  const taken: { from: number; to: number }[] = []

  for (const { first } of blocks) {
    taken.push({ from: first, to: first + BLOCKS })
  }

  for (const { piece, col, cells } of row) {
    taken.push({ from: col - (piece.col === undefined || lined === undefined ? SEPARATOR.length : lined.beforeCost), to: col + cells + ROW_GAP })
  }

  /** The column furthest right where `cells` have a place that ends at `limit` or before it, undefined where none is left. */
  const lastBefore = (limit: number, cells: number) => {
    let col = limit - cells

    for (let i = 0; i < taken.length; i++) {
      const { from, to } = taken[i] as (typeof taken)[number]

      if (col < to && col + cells > from) {
        col = from - cells
        i = -1 // left of this one, any other may be in the way
      }
    }

    return col < clearOf(front) ? undefined : col
  }
  /** The same for a piece in line, its `icon` before a text of the top row. */
  const lastLined = (limit: number, { cells, icon }: Loose) => {
    for (let i = texts.length - 1; i >= 0; i--) {
      const col = (texts[i] as number) - origin - icon

      if (
        col + cells <= limit &&
        col >= clearOf(front, LINED_GAP) &&
        !isUnderAny(blocks, col, cells) &&
        standing.every(piece => col >= endOf(piece) + LINED_GAP || col + cells + LINED_GAP <= piece.col)
      ) {
        return col
      }
    }

    return undefined
  }
  const plan = standing.find(({ piece }) => isPlanMeter(piece))
  const cache = isOneWindow ? standing.find(({ under }) => under !== undefined) : undefined

  /**
   * Stands the first `count` of the loose pieces, `after` the piece right of them, false where they have no place. The place
   * further right leaves the pieces before it more room; but one in line needs fewer cells around it, so a piece with a place
   * not in line further right may still have to stand in line.
   */
  const stand = (count: number, after: { col: number; isLined?: boolean } | undefined): boolean => {
    const one = loose[count - 1]

    if (one === undefined) {
      return true
    }

    const { piece, cells } = one
    const other = isPlanMeter(piece) ? plan : undefined
    /** Whether the one and those left of it have places with the one at `col`. */
    const standsAt = (col: number | undefined, isLined: boolean) => {
      if (col === undefined || (other !== undefined && other.piece.rank < piece.rank && col < other.col)) {
        return false
      }

      const placed = { ...one, col, isLined }
      row.push(placed)

      if (stand(count - 1, placed)) {
        return true
      }

      row.pop()
      return false
    }
    /** The same with the one at its place furthest right before the column `to` of a standing piece, if any, or at the next. */
    const standsBefore = (to: number) => {
      const edge = after === undefined ? end : after.col - (after.isLined ? LINED_GAP : SEPARATOR.length)
      const col = lastBefore(Math.min(edge, to - SEPARATOR.length), cells)

      if (lined === undefined || !mayLineUp(piece)) {
        return standsAt(col, false)
      }

      const inLine = lastLined(Math.min(after === undefined ? end : after.col - LINED_GAP, to - LINED_GAP), one)

      if (inLine !== undefined && (col === undefined || inLine >= col)) {
        return standsAt(inLine, true)
      }

      return standsAt(col, false) || standsAt(inLine, true)
    }

    return (cache !== undefined && isPlanMeter(piece) && standsBefore(cache.col)) || standsBefore(other !== undefined && other.piece.rank > piece.rank ? other.col : Number.POSITIVE_INFINITY)
  }

  return stand(loose.length, undefined) ? row.sort((a, b) => a.col - b.col) : null
}

/**
 * The piece at `at` in a laid-out `row` with its name (the cache meter's) in the blank cells before it, its icon moved to their
 * start; undefined where it has none to say, or its cells are not blank or stand under the top row's blocks: the name costs no
 * piece its place, its time or its blocks (the owner, 2026-12-28, Doofess/better-tui#80).
 */
function named(row: Standing[], at: number, room: Room): Standing | undefined {
  const placed = row[at]

  if (placed?.piece.name === undefined || placed.isNamed) {
    return undefined
  }

  const { piece, under } = placed
  const more = cellsOf(placed.piece.name.text)
  const wider = { ...placed, col: placed.col - more, cells: placed.cells + more }

  if (wider.col < freeAt(row, at, ROW_GAP, room).from || isUnderAny(room.blocks, wider.col, more)) {
    return undefined
  }

  // Without blocks its icon and its name line up, not its percentage, so it is lined up anew.
  return { ...wider, spans: withName(placed.spans, piece.name), isNamed: true, isLined: under !== undefined && placed.isLined }
}

/**
 * The piece at `at` in a laid-out `row` lined up with the top row (the owner, 2026-12-29, Doofess/better-tui#85), undefined
 * where it is, or has no place for it. The cache meter's percentage, behind blocks, moves right to stand under what the top
 * row says after its arrow. A piece without blocks has its text under the nearest text of the top row, its icon under the icon
 * or the arrow before that.
 */
function linedUp(row: Standing[], at: number, room: Room): Standing | undefined {
  const placed = row[at]

  if (placed === undefined || placed.isLined) {
    return undefined
  }

  const { blocks, texts, origin } = room
  const { piece, under, time } = placed

  if (under !== undefined) {
    const [said, percent] = [under.said, piece.stacked?.at(-1)]

    if (said === undefined || percent === undefined || isPlanMeter(piece)) {
      return undefined
    }

    const past = under.first + BLOCKS
    const text = `${' '.repeat(said - past)}${percent.text.trimStart()}`
    const cells = placed.cells + text.length - percent.text.length + (time === undefined ? 0 : LINED_GAP - time.gap)

    if (placed.col + cells > freeAt(row, at, LINED_GAP, room).to || isUnderAny(blocks, past, placed.col + cells - past)) {
      return undefined
    }

    const whole = withTime([...(piece.stacked ?? []).slice(0, -1), { ...percent, text }], time === undefined ? undefined : { ...time, gap: LINED_GAP })
    return { ...placed, spans: placed.isNamed ? withName(whole, piece.name) : whole, cells, isLined: true }
  }

  const { from, to } = freeAt(row, at, LINED_GAP, room)
  let nearest: number | undefined

  for (const text of texts) {
    const col = text - origin - placed.icon

    if (col >= from && col + placed.cells <= to && !isUnderAny(blocks, col, placed.cells)) {
      nearest = nearest === undefined || Math.abs(col - placed.col) < Math.abs(nearest - placed.col) ? col : nearest
    }
  }

  return nearest === undefined ? undefined : { ...placed, col: nearest, isLined: true }
}

/**
 * A laid-out `row` with its pieces lined up with the top row (`linedUp`), and the cache meter's name before that (`named`), as
 * lining up costs no piece anything: each takes only cells that are blank. The more important of two pieces goes first, and
 * each move may give another its place, so they are asked again until none moves. They keep their order.
 */
function settled(row: Standing[], room: Room): Standing[] {
  const now = [...row]
  const byRank = [...now.keys()]
    .filter(at => row[at] !== undefined && mayLineUp(row[at].piece))
    .sort((a, b) => (row[a]?.piece.rank ?? 0) - (row[b]?.piece.rank ?? 0))
  const withNames = byRank.filter(at => row[at]?.piece.name !== undefined)
  /** Moves the first of the pieces `at` that `step` has a place for, false where it has none. */
  const moveFirst = (pieces: number[], step: typeof named) => {
    for (const at of pieces) {
      const moved = step(now, at, room)

      if (moved !== undefined) {
        now[at] = moved
        return true
      }
    }

    return false
  }

  while (moveFirst(withNames, named) || moveFirst(byRank, linedUp)) {
    // Each move is one of the few a piece has: its name, then its one place in line.
  }

  return now
}

/** A laid-out `row` with a separator between two pieces just its cells apart. */
const withSeparators = (row: Standing[]): Placed[] =>
  row.map((piece, i) => ({ col: piece.col, spans: row[i + 1]?.col === endOf(piece) + SEPARATOR.length ? [...piece.spans, separatorSpan] : piece.spans }))

/**
 * The forms of a plan meter in the second row, in the order they are tried (Doofess/better-tui#82): whole, with its blocks
 * or its percentage, as every other meter always is; then its blocks without its icon; then its percentage without its time.
 */
const FORMS = ['whole', 'noIcon', 'noTime'] as const
type Forms = ReadonlyMap<Moved, (typeof FORMS)[number]>

/** A meter with its blocks in the form `form`: none without its time, nor for a meter that has no such form. */
const stackedIn = (meter: Moved, form: (typeof FORMS)[number]) => (form === 'noTime' ? undefined : form === 'noIcon' ? meter.noIcon : meter.stacked)

/** One way to try a row: the plan meters `formed`, each meter in its one of `places`, and the cells `beforeCost` (`inRow`). */
type Way = { formed: Forms; places: (TopBlocks | undefined)[]; beforeCost: number }

/** Every way to give the plan meters `plans` a form each: the first keeps the earliest of its forms the longest. */
const formings = ([first, ...rest]: Moved[]): Forms[] =>
  first === undefined ? [new Map()] : FORMS.flatMap(form => formings(rest).map(others => new Map([[first, form], ...others])))

/**
 * Every way to put `meters` each in one of its `placesOf`, no two under the same blocks: the first meter chooses first.
 */
function stackings([meter, ...rest]: Moved[], placesOf: (meter: Moved) => (TopBlocks | undefined)[]): (TopBlocks | undefined)[][] {
  if (meter === undefined) {
    return [[]]
  }

  const others = stackings(rest, placesOf)
  return placesOf(meter).flatMap(under => others.filter(places => under === undefined || !places.includes(under)).map(places => [under, ...places]))
}

/**
 * Whether `piece` waits for another that is not among the `drawn`. A time never stands without its meter, nor a meter
 * without the more important ones: the 7-day meter waits for the 5-hour one (the review of Doofess/better-tui#72), and the
 * cache meter for both (the owner, 2026-12-28, Doofess/better-tui#82). And nothing stands in for a missing model: the effort
 * and every meter wait for it (the owner, 2026-12-29, Doofess/better-tui#84). One on the top row, or a model not known yet,
 * is not among the `pieces`.
 */
const isHeldBack = (piece: Moved | Time, pieces: Moved[], drawn: ReadonlySet<Moved | Time>) => {
  const isOfModel = piece.role === 'effort' || isMeter(piece)
  return pieces.some(
    other =>
      !drawn.has(other) &&
      (other.time === piece || (isMeter(piece) && isMeter(other) && other.rank < piece.rank) || (isOfModel && other.role === 'model')),
  )
}

/**
 * The second row (null where no piece has a place), as offsets inside the hook's tree, which starts after the mode label at
 * screen column `HINT_X + record.label` and opens with `front` cells of its own (the shield, the pill, the PR badge) and
 * ROW_GAP blank cells, or with the pieces where it has none.
 *
 * The owner's rules (2026-12-27, Doofess/better-tui#73): a meter's blocks here stand right under a meter's of the top row,
 * first block under first block; a time stands right after its own meter; the cost stands under the session time; and
 * nothing else stands under blocks. A meter with no place under blocks has its percentage for its own and stands with the other
 * pieces, as far right as they have a place (`inRow`).
 *
 * A plan meter stands under blocks wherever one fits there (the owner, 2026-12-29, Doofess/better-tui#85): of the ways that
 * fit, those with one under blocks come first (`isPlanUnder`), whichever blocks, so that the 7-day one keeps its icon under the
 * 5-hour one's where it has no place for it under the context meter's. The cache meter then takes the leftmost blocks that
 * leave a plan meter some: the context meter's where the 7-day one has a place under the 5-hour one's. It does not come in
 * where it would cost the plan meters their last, but for a plan window reported alone, whose meter leaves the context meter's
 * to it and stands to its left.
 *
 * A piece has a place where the row has one for it with a separator's cells between the pieces or, failing that, with the
 * pieces in line and LINED_GAP around them (`firstOf`): none is missing that the lined-up row has the cells for, and none
 * gives way to a less important one there (the review of pull request 78). Nor does a plan meter lack its icon or its
 * time there, but for the other one's (`saysMore`). The model, or a plan meter, that needs them
 * stands ROW_GAP before the cost too: that it is drawn counts for more than the gap (the lead, 2026-12-29, of the plan meters).
 *
 * The cost under the session time goes in before any other piece, as the two are a pair (the owner, 2026-12-28): only
 * `front` keeps it off. Then by rank, the lowest first (`TIME_RANK` in bar.ts), each piece is drawn that has a place beside
 * those already in. A meter coming in may move those before it, or cost one its blocks, as a meter without them still says
 * how full it is. No other piece costs a meter its place or its blocks: the effort (Doofess/better-tui#79), then the
 * cache's time, take only the room the meters leave, though a meter without blocks may stand further left for the effort.
 * Some pieces wait for another (`isHeldBack`): with no place for the model there is neither an effort nor a meter.
 *
 * Once all are in, the cache meter says its name, and each piece lines up with the top row, in cells they all leave blank
 * (`settled`).
 *
 * A plan meter gives up its icon or its time where it has no place whole (`FORMS`), and the 5-hour one its own where only
 * that leaves the 7-day one a place, as two percentages say more than one with its time, or the blocks above it. The cache
 * meter never costs a plan meter either, and is not drawn while one is on neither row (the owner, 2026-12-28,
 * Doofess/better-tui#82). A model with a long name takes a shorter form before it, or a plan meter, has no place (`inNames`).
 */
export function placeRow(record: Overflow, front: number, columns: number): Placed[] | null {
  const row = inNames(record.pieces, pieces => rowOf({ ...record, pieces }, front, columns), row => row?.map(({ piece }) => piece) ?? [])
  return row === null ? null : withSeparators(row)
}

/**
 * What `lay` makes of a second row's `pieces`, with the model's name in the longest of its forms (`shorter`) that leaves
 * neither it nor a plan meter out, or the fewest of them: names shrink before information goes (the review of pull request
 * 78). `drawnIn` is the pieces a row has.
 */
function inNames<Row>(pieces: Moved[], lay: (pieces: Moved[]) => Row, drawnIn: (row: Row) => (Moved | Time)[]): Row {
  let row = lay(pieces)
  const shorter = pieces.find(({ role }) => role === 'model')?.shorter

  if (shorter === undefined) {
    return row
  }

  const isKept = (piece: Moved | Time) => isPlanMeter(piece) || piece.role === 'model'
  let most = drawnIn(row).filter(isKept).length

  for (const spans of shorter) {
    if (most === pieces.filter(isKept).length) {
      break
    }

    const next = lay(pieces.map(piece => (piece.role === 'model' ? { ...piece, spans } : piece)))
    const kept = drawnIn(next).filter(isKept).length

    if (kept > most) {
      ;[row, most] = [next, kept]
    }
  }

  return row
}

/** The second row as `placeRow` says, its pieces `settled`, for one form of the model's name. */
function rowOf(record: Overflow, front: number, columns: number): Standing[] | null {
  const origin = HINT_X + (record.label ?? 0)
  const room: Room = {
    front,
    end: rowEnd(columns) - origin,
    blocks: (record.blocks ?? []).map(({ first, said }) => ({ first: first - origin, said: said === undefined ? undefined : said - origin })),
    texts: record.texts ?? [],
    origin,
    isOneWindow: record.blocks?.length === 1 && record.pieces.filter(isPlanMeter).length === 1,
  }
  const { blocks } = room
  // The meters first: one without blocks then has the cells before a model or effort that is loose too.
  const pieces = [...record.pieces.filter(isMeter), ...record.pieces.filter(piece => !isMeter(piece))]

  // A `piece` drawn as `spans`, its own or its stacked ones, with its time after them or not. Counted once for all the rows
  // tried here, as a crowded row is tried in many forms, under many blocks.
  const [bare, timed] = [new Map<Span[], Loose>(), new Map<Span[], Loose>()]
  const counted = (piece: Moved, spans: Span[], time: Time | undefined): Loose => {
    const counts = time === undefined ? bare : timed
    const known = counts.get(spans)

    if (known !== undefined) {
      return known
    }

    const count = { piece, time, ...countedOf(withTime(spans, time)) }
    counts.set(spans, count)
    return count
  }

  const model = pieces.find(piece => piece.role === 'model')
  const placesKnown = new Map<Span[], (TopBlocks | undefined)[]>()

  /**
   * The pieces `shown`, the meters first, with the times among the `drawn`: those with a column of their own, each meter in its
   * one of the forms `formed` and under its one of `places`, and the loose ones.
   */
  const partsOf = (shown: Moved[], drawn: ReadonlySet<Moved | Time>, { formed, places }: Way) => {
    const standing: Standing[] = []
    const loose: Loose[] = []

    for (const [i, piece] of shown.entries()) {
      const form = formed.get(piece) ?? 'whole'
      const time = form === 'noTime' || (piece.time?.mayDrop === true && !drawn.has(piece.time)) ? undefined : piece.time
      const stacked = stackedIn(piece, form)
      const above = places[i]

      if (above !== undefined && stacked !== undefined) {
        const count = counted(piece, stacked, time)
        standing.push({ ...count, col: above.first - count.icon, under: above })
      } else if (piece.col !== undefined) {
        standing.push({ ...counted(piece, piece.spans, undefined), col: piece.col - origin })
      } else {
        loose.push(counted(piece, piece.spans, time))
      }
    }

    return { standing, loose }
  }

  /**
   * Where `meter` may stand in the form `form`: under each of the top row's blocks with the cells for it, the leftmost first,
   * and last under none (undefined). Without its icon it has a place under blocks alone, and without its time under none.
   */
  const placesOf = (meter: Moved, form: (typeof FORMS)[number]) => {
    const stacked = stackedIn(meter, form)

    if (stacked === undefined) {
      return [undefined]
    }

    const known = placesKnown.get(stacked)

    if (known !== undefined) {
      return known
    }

    const { cells, icon } = counted(meter, stacked, meter.time?.mayDrop === true ? undefined : meter.time)
    const places: (TopBlocks | undefined)[] = blocks.filter(({ first }) => first - icon >= clearOf(front) && first - icon + cells <= room.end)

    if (form === 'whole') {
      places.push(undefined)
    }

    placesKnown.set(stacked, places)
    return places
  }

  /** Whether a plan meter among `meters` stands under blocks. */
  const isPlanUnder = (meters: Moved[], places: (TopBlocks | undefined)[]) =>
    places.some((place, i) => place !== undefined && isPlanMeter(meters[i] as Moved))

  // The cells the meters have between `front` and the cost, or the row's end, less the model's, and the fewest that `meters` take
  // `formed` so, blank ones and all. A row too short for one more meter mostly is so by far: no row is tried for those.
  const cost = pieces.find(({ col }) => col !== undefined)
  const cellsForMeters =
    (cost?.col === undefined ? room.end + LINED_GAP : cost.col - origin) - clearOf(front, LINED_GAP) - (model === undefined ? 0 : counted(model, model.spans, undefined).cells + LINED_GAP)
  const cellsAtLeast = (meters: Moved[], formed: Forms) => {
    let cells = 0

    for (const meter of meters) {
      const form = formed.get(meter)
      const spans = (form === 'noIcon' ? stackedIn(meter, form) : undefined) ?? meter.spans
      cells += counted(meter, spans, form === 'noTime' || meter.time?.mayDrop === true ? undefined : meter.time).cells + LINED_GAP
    }

    return cells
  }

  /** The ways to have all of `meters` with the plan meters `formed` so, but for that as they stand `now`. */
  const waysOf = (meters: Moved[], formed: Forms, now: Way): Way[] =>
    stackings(meters, meter => placesOf(meter, formed.get(meter) ?? 'whole')).map(places => ({ ...now, formed, places }))

  /** The ways for a plan meter coming in, in each of `forms`, with one of the `meters` under blocks; the others go in `none`. */
  const waysForPlan = function* (meters: Moved[], forms: Forms[], now: Way, none: Way[]): Iterable<Way> {
    for (const formed of forms) {
      for (const way of waysOf(meters, formed, now)) {
        if (isPlanUnder(meters, way.places)) {
          yield way
        } else {
          none.push(way)
        }
      }
    }
  }

  /** Whether a meter says more one `way` than the `other`, with its icon, its time or blocks to stand under, and none says less. */
  const saysMore = (way: Way, other: Way) => {
    let isMore = false

    for (const [meter, form] of other.formed) {
      const own = way.formed.get(meter) ?? 'whole'

      if (own !== form) {
        if (own !== 'whole') {
          return false
        }

        isMore = true
      }
    }

    for (const [i, place] of other.places.entries()) {
      if ((place === undefined) !== (way.places[i] === undefined)) {
        if (place !== undefined) {
          return false
        }

        isMore = true
      }
    }

    return isMore
  }

  /** The ways for the cache meter, `piece`: the forms are settled before it comes in, so it takes only the room they leave. */
  const waysForCache = (piece: Moved, meters: Moved[], now: Way): Way[] => {
    const ways = waysOf(meters, now.formed, now)

    if (!isPlanUnder(meters.filter(other => other !== piece), now.places)) {
      return ways
    }

    // A plan meter keeps its blocks, but for the meter of a window reported alone, which leaves the context meter's to the cache
    // meter. With the cache meter under blocks, a plan meter may have its icon back.
    const isKept = ({ places }: Way) => isPlanUnder(meters, places)
    const at = meters.indexOf(piece)
    const isWhole = [...now.formed.values()].every(form => form === 'whole')
    const whole = isWhole ? ways : waysOf(meters, new Map(), now)
    return [...whole.filter(way => way.places[at] !== undefined && (room.isOneWindow || isKept(way))), ...ways.filter(isKept)]
  }

  /**
   * The first of `ways` that has a place for all of `shown`, and its row: with a separator's cells between the pieces, or where
   * none has, with the pieces in line (`inRow`). One before it in which a meter `saysMore` comes first with the pieces in line,
   * so that no meter gives up its icon or its time for the gaps alone.
   */
  const firstOf = (ways: Iterable<Way>, shown: Moved[], drawn: ReadonlySet<Moved | Time>, beforeCost: number) => {
    const tried: { way: Way; standing: Standing[]; loose: Loose[] }[] = []
    const firstInLine = (than?: Way) => {
      for (const { way, standing, loose } of tried) {
        const row = than === undefined || saysMore(way, than) ? inRow(standing, loose, room, { beforeCost }) : null

        if (row !== null) {
          return { way: { ...way, beforeCost }, row }
        }
      }

      return undefined
    }

    for (const way of ways) {
      const { standing: own, loose } = partsOf(shown, drawn, way)
      const standing = standingIn(room, own)

      if (standing === null) {
        continue
      }

      const row = inRow(standing, loose, room)

      if (row !== null) {
        return firstInLine(way) ?? { way, row }
      }

      tried.push({ way, standing, loose })
    }

    return firstInLine()
  }

  let drawn: ReadonlySet<Moved | Time> = new Set()
  let now: Way = { formed: new Map(), places: [], beforeCost: SEPARATOR.length }
  let row: Standing[] | null = null
  const hasColumn = (piece: Moved | Time) => Number('col' in piece)
  const byRank = pieces.flatMap(piece => (piece.time?.mayDrop === true ? [piece, piece.time] : [piece])).sort((a, b) => hasColumn(b) - hasColumn(a) || a.rank - b.rank)

  for (const piece of byRank) {
    if (isHeldBack(piece, pieces, drawn)) {
      continue
    }

    const more = new Set([...drawn, piece])
    const shown = pieces.filter(other => more.has(other))
    const meters = isMeter(piece) ? shown.filter(isMeter) : []
    let first: ReturnType<typeof firstOf>

    if (isPlanMeter(piece)) {
      const forms = formings(meters.filter(isPlanMeter)).filter(formed => cellsAtLeast(meters, formed) <= cellsForMeters)
      const none: Way[] = []
      first = firstOf(waysForPlan(meters, forms, now, none), shown, more, ROW_GAP) ?? firstOf(none, shown, more, ROW_GAP)
    } else {
      first = firstOf(isMeter(piece) ? waysForCache(piece, meters, now) : [now], shown, more, piece === model ? ROW_GAP : now.beforeCost)
    }

    if (first !== undefined) {
      ;[drawn, now, row] = [more, first.way, first.row]
    }
  }

  return row === null ? null : settled(row, room)
}

/**
 * The pieces that fit between the screen columns `start` and `end`, joined by the separator in the bar's order; '' where
 * none does. By rank, the lowest first, as on the row the mod draws (`placeRow`), each is kept that has room beside those
 * already kept, and a meter's time, here a piece of its own for a plan meter too, only right after its meter, the cache
 * meter only beside every plan meter, and the effort and every meter only beside a model that left the bar (`isHeldBack`).
 * The cache meter's name comes last, where the whole still fits with it. The engine squeezes the tail's spaces, so they are
 * squeezed before they are counted. A long name of the model is as short as `inNames` has it.
 */
export function fitPieces(pieces: Moved[], start: number, end: number): string {
  return inNames(pieces, pieces => tailOf(pieces, start, end), ({ kept }) => [...kept]).text
}

/** The tail as `fitPieces` says, for one form of the model's name, and what is `kept` in it. */
function tailOf(pieces: Moved[], start: number, end: number): { text: string; kept: ReadonlySet<Moved | Time> } {
  const text = (kept: ReadonlySet<Moved | Time>, isNamed = false) =>
    pieces
      .filter(piece => kept.has(piece))
      .map(({ spans, name, time }) => withTime(withName(spans, isNamed ? name : undefined), time !== undefined && kept.has(time) ? time : undefined))
      .map(spans => spans.map(span => span.text).join('').replace(/ {2,}/g, ' '))
      .join(SEPARATOR)
  let kept: ReadonlySet<Moved | Time> = new Set()

  for (const piece of pieces.flatMap(piece => [piece, ...(piece.time === undefined ? [] : [piece.time])]).sort((a, b) => a.rank - b.rank)) {
    const more = new Set([...kept, piece])

    if (!isHeldBack(piece, pieces, kept) && start + cellsOf(text(more)) <= end) {
      kept = more
    }
  }

  const named = text(kept, true)
  return { text: start + cellsOf(named) <= end ? named : text(kept), kept }
}
