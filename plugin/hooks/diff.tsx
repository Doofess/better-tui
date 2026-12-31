/**
 * The diff the mod draws itself (#416, spec #409): an Edit or Write result's patch, the `structuredPatch` its ToolResult
 * render carries, drawn in the mod's own colours (colour.ts `diffInk`) under any theme, where Claude Code's own diff
 * takes the theme's, its code in the colours of its kinds (`codeInk`, Doofess/better-tui#118). The tool-row path
 * (register.tsx's ToolResult hook) asks `patchOf` (patch.ts) whether a result is one it draws; any it does not recognise
 * stays Claude Code's.
 */
import type { Elements } from 'claude-code'

import type { CodeInk, DiffInk } from './colour'
import { type DiffRow, diffRows, digitsOf, type Patch, summaryOf, wordsOf } from './patch'
import { shownPieces } from './shown'

/** Cells before the line under a tool row (the diff's, a result's): `  ⎿  `, its connector, as Claude Code draws it. */
export const CONNECTOR = '  \u23BF  '

/** The diff's colours: its text and fills, its code's, the gutter's (its line numbers, the gap and the note) and the connector's. */
export type DiffTreeInk = DiffInk & { code: CodeInk; gutter: string; connector: string }

/** The terminal's Box and Text. */
type El = Pick<Elements['terminal'], 'Box' | 'Text'>

/** Cells before a diff row, under the tool row: as Claude Code's own diff sits (2.1.353, compare-dark.png of Q13). */
const INDENT = 5
/** Cells Claude Code's diff leaves at its right, past its fills (the same picture). */
const RIGHT = 7

/**
 * The diff of `patch` as a tree of `Box` and `Text` (`el`, the terminal's), in `ink`, in a viewport `columns` wide:
 * the line saying what changed, then its rows (`rowTrees`). Every row, however long the diff: Claude Code's own diff
 * folds none (2.1.353, a 60-line Edit drew all 123 rows; the live check of 2026-12-19, #416). Undefined for one longer
 * than Claude Code takes from a plugin (`diffRows`, which counts what this draws: patch.ts, `areDrawnWhole`).
 */
export function diffTree(el: El, patch: Patch, ink: DiffTreeInk, columns: number) {
  const { Box, Text } = el
  const rows = diffRows(patch)

  return (
    rows && (
      <Box flexDirection="column">
        <Text>
          <Text color={ink.connector}>{CONNECTOR}</Text>
          <Text color={ink.text}>{summaryOf(patch)}</Text>
        </Text>
        {rowTrees(el, rows, ink, columns)}
      </Box>
    )
  )
}

/**
 * The rows of a diff, one under another: each line's number in the gutter colour and its text on its line's fill, its
 * changed words on the word fill, wrapping to the width; what is said of the lines a fold leaves out stands where the
 * numbers do.
 */
export function rowTrees({ Box, Text }: El, rows: readonly DiffRow[], ink: DiffTreeInk, columns: number) {
  const digits = digitsOf(rows)
  const width = Math.max(1, columns - INDENT - RIGHT)
  const grounds = { added: ['added', 'addedWord'], removed: ['removed', 'removedWord'], context: ['background', 'background'] } as const
  const fills = { ...ink, background: undefined }
  const marks = { added: '+', removed: '-', context: ' ' } as const

  return rows.map(row => {
    if (!('pieces' in row)) {
      return (
        <Box paddingLeft={INDENT + (row.kind === 'fold' ? 0 : digits + 2)} width={INDENT + width}>
          <Text color={ink.gutter}>{wordsOf(row)}</Text>
        </Box>
      )
    }

    const [line, word] = grounds[row.kind]

    return (
      <Box flexDirection="row" paddingLeft={INDENT} width={INDENT + width}>
        <Text color={ink.gutter}>{`${String(row.number).padStart(digits)} `}</Text>
        <Box flexGrow={1} backgroundColor={fills[line]}>
          <Text>
            <Text color={ink.text} backgroundColor={fills[line]}>
              {marks[row.kind]}
            </Text>
            {shownPieces(row.pieces).map(({ text, changed, kind }) => {
              const ground = changed ? word : line

              return (
                <Text color={kind === 'plain' ? ink.text : ink.code[ground][kind]} backgroundColor={fills[ground]}>
                  {text}
                </Text>
              )
            })}
          </Text>
        </Box>
      </Box>
    )
  })
}
