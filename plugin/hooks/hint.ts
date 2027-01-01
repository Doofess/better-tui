/**
 * What the hint line holds (Doofess/better-tui#92): which parts of Claude Code's `hint` stand beside the second row, and
 * whether the mod draws the line or Claude Code does. Pure, as bar.ts and row.ts are: the hooks module hands it the hint and
 * draws what comes back.
 */

import { cellsOf, type Overflow } from './bar'
import { fitPieces, HINT_X, type Placed, placeRow, ROW_GAP, tailEnd } from './row'

/** The default permission mode's hint, which no other mode has. */
export const DEFAULT_HINT = '? for shortcuts'
/** The hint of every permission mode but the default one. */
export const CYCLE_HINT = '(shift+tab to cycle)'

/** What Claude Code puts between two parts of its hint. */
const BETWEEN = ' · '

/**
 * The hints: parts of Claude Code's `hint` that only name a key or a command. None stands on a row with a piece of the bar,
 * whether or not the pieces need the room (the owner, 2026-12-27, Doofess/better-tui#67), but beside a `$ 0.00` alone, which
 * tells nothing yet (2026-12-28, Doofess/better-tui#73). Observed on 2.1.358, in each mode, idle and while a turn runs:
 * agent-wiki shared/notes/claude-code/2026-12-27-hint-line-hint-strings-and-pills-2.1.358.md, and 2026-12-29-hint-line-agent-count-2.1.358.md
 * for the two that come and go (Doofess/better-tui#92): `/tasks to see subagents`, for half a minute after a subagent ends, and
 * the sessions just finished (`isHint`).
 */
const HINTS: ReadonlySet<string> = new Set([
  CYCLE_HINT,
  DEFAULT_HINT,
  'esc to interrupt',
  '← for agents',
  '↓ to manage',
  'ctrl+t to hide tasks',
  'ctrl+t to show tasks',
  '/tasks to see subagents',
])

/** Whether a part of the hint is a hint: one of HINTS, or `← 2 done`, the background sessions finished in the last seconds. */
const isHint = (part: string) => HINTS.has(part) || /^← \d+\+? done$/.test(part)

/**
 * Whether a part of the hint is the waiting count: `← 2 agents`, the background sessions, of any folder, that wait for the
 * person (the note of 2026-12-29 `HINTS` names; `← 99+ agents` by Claude Code's docs). It is news, so it goes with no
 * hint, but the first of all: it stands only where the row has cells to spare (the owner's Q181, 2026-12-29,
 * Doofess/better-tui#92).
 */
const isWaiting = (part: string) => /^← \d+\+? agents?$/.test(part)

/**
 * The parts that leave the whole line Claude Code's, its hints and all, with the pieces in the engine's tail: shell mode's own
 * hint, and the one while a pill is selected, whose highlight a changed line would lose (the notes `HINTS` names).
 */
const OWN_LINE: ReadonlySet<string> = new Set(['! for shell mode', 'enter to view tasks'])

/**
 * The background-tasks pill as the engine labels it: shells and monitors, agents, workflows, teams, MCP tasks, a
 * count of tasks, cloud sessions and ultraplan behind a ◇ or ◆, or a lone task with no count (`dreaming`). Read from
 * 2.1.332's label switch on 2026-11-30; `local agents` is 2.1.310's.
 */
const PILL = new RegExp(
  '^(?:' +
    [
      String.raw`\d+ shells?(?:, \d+ monitors?)?`,
      String.raw`\d+ (?:(?:Artifact comment )?monitors?|teams?|(?:local|background) agents?|background dynamic workflows?|MCP tasks?|(?:background|scheduled) tasks?)`,
      String.raw`◇ \d+ cloud (?:sessions?|dynamic workflows?)`,
      '◇ ultraplan(?: needs your input)?|◆ ultraplan ready',
      'dreaming|auto-mode scan|saving memories',
    ].join('|') +
    ')$',
  'u',
)

/** The PR badge as the hint line reads it: `PR #12`, or GitLab's `MR !12`. */
const PR_BADGE = /^([PM]R) ([#!])(\d+)$/

/**
 * One part of a hint the hook draws: dim text, the PR badge, the same as the link it is where its repo is known (`linked`), or
 * the background-tasks pill.
 */
export type HintPiece =
  | { kind: 'text'; text: string }
  | { kind: 'badge'; word: string; mark: string; number: string }
  | { kind: 'link'; text: string; href: string }
  | { kind: 'pill'; text: string }

/** The cells a part of a hint takes. */
const pieceCells = (piece: HintPiece) => cellsOf(piece.kind === 'badge' ? `${piece.word} ${piece.mark}${piece.number}` : piece.text)

/**
 * The pieces with the PR badge as a link of the transcript looks (`linkTree` of links.tsx draws it), where `links` has its repo
 * (Doofess/better-tui#143): the web `icon` in the word's place and the number, with or without a blank at each end. The icon
 * never goes (the owner, 2027-01-01), as a tool row's may: it takes no more cells than the word it replaces.
 */
const linked = (pieces: HintPiece[], links: Overflow['badgeLinks'], icon: string, hasBlanks: boolean): HintPiece[] =>
  pieces.map(piece => {
    const before = piece.kind === 'badge' ? links?.[piece.mark] : undefined

    if (piece.kind !== 'badge' || before === undefined) {
      return piece
    }

    const text = `${icon}${piece.mark}${piece.number}`
    return { kind: 'link', text: hasBlanks ? ` ${text} ` : text, href: `${before}${piece.number}` }
  })

/** The hint's ` · `-separated parts as pieces, with the separators in the text pieces around them. */
export function hintPieces(hint: string): HintPiece[] {
  const pieces: HintPiece[] = []
  const text = (more: string) => {
    const last = pieces[pieces.length - 1]

    if (last?.kind === 'text') {
      last.text += more
    } else if (more !== '') {
      pieces.push({ kind: 'text', text: more })
    }
  }

  hint.split(BETWEEN).forEach((part, i) => {
    text(i === 0 ? '' : BETWEEN)
    const badge = PR_BADGE.exec(part)

    if (PILL.test(part)) {
      pieces.push({ kind: 'pill', text: part })
    } else if (badge !== null) {
      // The regex's three groups always match; the defaults only satisfy the index type.
      const [, word = '', mark = '', number = ''] = badge
      pieces.push({ kind: 'badge', word, mark, number })
    } else {
      text(part)
    }
  })

  return pieces
}

/**
 * The hint line as it is drawn: a row of the mod's own, its `parts`, the `cells` they take and the pieces `placed` after them
 * (`placeRow`); or Claude Code's line, whole, with the pieces in its own dim `tail`, '' for none.
 */
export type HintLine = { parts: HintPiece[]; cells: number; placed: Placed[] } | { tail: string }

/**
 * The hint line in a window of `columns`, for the second row's `record` and Claude Code's `hint`, which has the `shield` before
 * it, an icon and the blank cells after it, or none. `webIcon` stands before a web link (`labelIcon`).
 */
export function hintLine(record: Overflow, hint: string, shield: { text: string; after: string }, columns: number, webIcon: string): HintLine {
  const parts = hint.split(BETWEEN)
  const withTail = (): HintLine => {
    // The engine squeezes the tail's spaces, so no blocks could line up under others: the flat list packs left.
    // The tail is one dim grey, so the list has each meter's percentage for its blocks.
    // The engine draws a ` · ` of its own between the hint and the tail; with an empty hint the tail comes right after
    // the label's (2.1.358, on the screens recorded for the note row.ts's `rowEnd` names).
    const whole = `${shield.text}${shield.after}${hint}`
    const start = HINT_X + (record.label ?? 0) + (whole === '' ? 0 : cellsOf(whole) + BETWEEN.length)
    return { tail: fitPieces(record.pieces, start, tailEnd(columns)) }
  }

  if (parts.some(part => OWN_LINE.has(part))) {
    return withTail()
  }

  // A row with a piece of the bar that tells something keeps the pill, the PR badge and a part the plugin does not know, which
  // may be news (a cloud session, the bridge), and no hint (`isHint`), idle and while a turn runs.
  const kept = parts.filter(part => !isHint(part) && !isWaiting(part))
  /** The shield before the parts of the hint the row has after it, alone where it has none. */
  const markOf = (after: readonly string[]) => (after.join('') === '' ? shield.text : `${shield.text}${shield.after}`)
  // A PR badge counts as Claude Code's words (`PR #12`) where it is drawn as a link too (`linked`), which takes no more cells: a
  // front a cell shorter may have the plan meters in other places, one of them without its blocks or its time, and the look of
  // the number may cost no piece anything (Doofess/better-tui#143).
  const cellsBefore = (after: readonly string[]) => cellsOf(`${markOf(after)}${after.join(BETWEEN)}`)
  const placed = placeRow(record, cellsBefore(kept), columns)

  if (placed === null) {
    // With no hint on it the engine's line may still have a piece in its tail, which may stand under blocks.
    return kept.length === parts.length ? withTail() : { tail: '' }
  }

  // The pieces have their places by now, whatever else is on the line: more of the hint takes only cells they leave blank, and
  // two stay blank after it, so nothing of a piece goes for it, and none moves when it changes.
  const zero = record.pieces.find(piece => piece.isZero)?.spans
  // One on neither row has gone for want of room, and the waiting count goes before any.
  const isAll = placed.length === record.pieces.length
  const more: (readonly string[])[] = [
    // A `$ 0.00` alone tells nothing yet, so the hints stay beside it, while the two fit (2026-12-28, Doofess/better-tui#73).
    ...(placed.every(piece => piece.spans === zero) ? [isAll ? parts : parts.filter(part => !isWaiting(part))] : []),
    ...(isAll ? [[...kept, ...parts.filter(isWaiting)]] : []),
  ]
  const hasRoom = (cells: number) => cells + ROW_GAP <= (placed[0]?.col ?? 0)
  const after = more.find(after => hasRoom(cellsBefore(after))) ?? kept
  // The shield apart from the rest, as a PR badge is told by a part of its own.
  const mark = markOf(after)
  const pieces = hintPieces(after.join(BETWEEN))
  const opening = (hasBlanks: boolean) => {
    const parts: HintPiece[] = [...(mark === '' ? [] : [{ kind: 'text' as const, text: mark }]), ...linked(pieces, record.badgeLinks, webIcon, hasBlanks)]
    return { parts, cells: parts.reduce((cells, part) => cells + pieceCells(part), 0) }
  }
  // The blanks of a link come last of all, in cells left blank too, so no hint and no count goes for them either.
  const whole = opening(true)
  return { ...(hasRoom(whole.cells) ? whole : opening(false)), placed }
}
