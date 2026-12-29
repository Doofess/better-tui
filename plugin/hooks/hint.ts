/**
 * What the hint line holds (Doofess/better-tui#92): which parts of Claude Code's `hint` stand beside the second row, and
 * whether the mod draws the line or Claude Code does. Pure, as bar.ts and row.ts are: the hooks module hands it the hint and
 * draws what comes back.
 */

import { cellsOf, type Overflow } from './bar'
import { fitPieces, HINT_X, type Placed, placeRow, tailEnd } from './row'

/** The default permission mode's hint, which no other mode has. */
export const DEFAULT_HINT = '? for shortcuts'
/** The hint of every permission mode but the default one. */
export const CYCLE_HINT = '(shift+tab to cycle)'

/** What Claude Code puts between two parts of its hint. */
const BETWEEN = ' · '

/**
 * The hints: parts of Claude Code's `hint` that only name a key. None stands on a row with a piece of the bar, whether or
 * not the pieces need the room (the owner, 2026-12-27, Doofess/better-tui#67), but beside a `$ 0.00` alone, which tells
 * nothing yet (2026-12-28, Doofess/better-tui#73). Observed on 2.1.358, in each mode, idle and while a turn runs:
 * agent-wiki shared/notes/claude-code/2026-12-27-hint-line-hint-strings-and-pills-2.1.358.md. Left out on purpose, so a
 * line with one stays Claude Code's: shell mode's `! for shell mode`, and `enter to view tasks`, there while the pill is
 * selected.
 */
const HINTS: ReadonlySet<string> = new Set([
  CYCLE_HINT,
  DEFAULT_HINT,
  'esc to interrupt',
  '← for agents',
  '↓ to manage',
  'ctrl+t to hide tasks',
  'ctrl+t to show tasks',
])

/**
 * What `hint` keeps on a row with a piece of the bar, the pill and the PR badge; null where another part is there too,
 * information the plugin does not know.
 */
const withoutHints = (hint: string): string | null => {
  const kept = hint.split(BETWEEN).filter(part => part !== '' && !HINTS.has(part))
  return kept.every(part => PILL.test(part) || PR_BADGE.test(part)) ? kept.join(BETWEEN) : null
}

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

/** One part of a hint the hook draws: dim text, the PR badge, or the background-tasks pill. */
export type HintPiece =
  | { kind: 'text'; text: string }
  | { kind: 'badge'; word: string; mark: string; number: string }
  | { kind: 'pill'; text: string }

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
 * it, an icon and the blank cells after it, or none.
 */
export function hintLine(record: Overflow, hint: string, shield: { text: string; after: string }, columns: number): HintLine {
  const withTail = (): HintLine => {
    // The engine squeezes the tail's spaces, so no blocks could line up under others: the flat list packs left.
    // The tail is one dim grey, so the list has each meter's percentage for its blocks.
    // The engine draws a ` · ` of its own between the hint and the tail; with an empty hint the tail comes right after
    // the label's (2.1.358, on the screens recorded for the note row.ts's `rowEnd` names).
    const whole = `${shield.text}${shield.after}${hint}`
    const start = HINT_X + (record.label ?? 0) + (whole === '' ? 0 : cellsOf(whole) + BETWEEN.length)
    return { tail: fitPieces(record.pieces, start, tailEnd(columns)) }
  }

  // A row with a piece of the bar that tells something keeps the pill and the PR badge, and no hint (`HINTS`), idle and
  // while a turn runs. Only a line with a part the plugin does not know, which may be live (a cloud session, the bridge),
  // keeps its hints (`kept` null), with the pieces in the engine's tail; where it opens with the mode's own hint, which
  // the engine draws as plain text, they are drawn here, after all of it.
  const kept = withoutHints(hint)

  if (kept === null && !hint.startsWith(DEFAULT_HINT) && !hint.startsWith(CYCLE_HINT)) {
    return withTail()
  }

  const rowAfter = (after: string) => {
    const front = after === '' ? shield.text : `${shield.text}${shield.after}${after}`
    return { after, front, cells: cellsOf(front), placed: placeRow(record, cellsOf(front), columns) }
  }
  const withoutHint = rowAfter(kept ?? hint)
  // A `$ 0.00` alone tells nothing yet, so the hints stay beside it, while the two fit (2026-12-28, Doofess/better-tui#73).
  const zero = record.pieces.find(piece => piece.isZero)?.spans
  const withHint = withoutHint.placed?.every(piece => piece.spans === zero) === true ? rowAfter(hint) : null
  const { after, front, cells, placed } = withHint === null || withHint.placed === null ? withoutHint : withHint

  if (placed === null) {
    // With no hint on it the engine's line may still have a piece in its tail, which may stand under blocks.
    return kept === hint ? withTail() : { tail: '' }
  }

  // The shield apart from the rest, as a PR badge is told by a part of its own.
  const mark = front.slice(0, front.length - after.length)
  return { parts: [...(mark === '' ? [] : [{ kind: 'text' as const, text: mark }]), ...hintPieces(after)], cells, placed }
}
