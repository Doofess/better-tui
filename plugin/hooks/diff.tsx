/**
 * The diff the mod draws itself (#416, spec #409): an Edit or Write result's patch, the `structuredPatch` its ToolResult
 * render carries, drawn in the mod's own colours (colour.ts `diffInk`) under any theme, where Claude Code's own diff
 * takes the theme's, its code in the colours of its kinds (`codeInk`, Doofess/better-tui#118). The tool-row path
 * (register.tsx's ToolResult hook) asks `patchOf` (patch.ts) whether a result is one it draws; any it does not recognise
 * stays Claude Code's.
 */
import type { Elements } from 'claude-code'

import type { CodeInk, DiffInk } from './colour'
import { type DiffRow, diffRows, type Patch } from './patch'
import { shownPieces } from './shown'

/** Cells before the line under a tool row (the diff's, a result's): `  ⎿  `, its connector, as Claude Code draws it. */
export const CONNECTOR = '  \u23BF  '

/** The diff's colours: its text and fills, its code's, the gutter's (its line numbers, the gap and the note) and the connector's. */
type DiffTreeInk = DiffInk & { code: CodeInk; gutter: string; connector: string }

/** Cells before a diff row, under the tool row: as Claude Code's own diff sits (2.1.353, compare-dark.png of Q13). */
const INDENT = 5
/** Cells Claude Code's diff leaves at its right, past its fills (the same picture). */
const RIGHT = 7

/** `1 line`, `2 lines`. */
const lineCount = (n: number) => `${n} ${n === 1 ? 'line' : 'lines'}`

/** What a diff did, as Claude Code's line above its diff says it: `Added 1 line, removed 1 line`. */
function summaryOf(rows: readonly DiffRow[]): string {
  const added = rows.filter(row => row.kind === 'added').length
  const removed = rows.filter(row => row.kind === 'removed').length
  const words = [added > 0 ? `added ${lineCount(added)}` : '', removed > 0 ? `removed ${lineCount(removed)}` : ''].filter(w => w !== '').join(', ')

  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`
}

/**
 * The diff of `patch` as a tree of `Box` and `Text` (`el`, the terminal's), in `ink`, in a viewport `columns` wide:
 * the line saying what changed, then each row, its number in the gutter colour and its text on its line's fill,
 * its changed words on the word fill, wrapping to the width. Every row, however long the diff: Claude Code's own diff
 * folds none (2.1.353, a 60-line Edit drew all 123 rows; the live check of 2026-12-19, #416). Undefined for one longer
 * than Claude Code takes from a plugin (`diffRows`, whose NODES count what this draws).
 */
export function diffTree(el: Pick<Elements['terminal'], 'Box' | 'Text'>, patch: Patch, ink: DiffTreeInk, columns: number) {
  const { Box, Text } = el
  const rows = diffRows(patch)

  if (rows === undefined) {
    return undefined
  }

  const numbers = rows.map(row => ('number' in row ? row.number : 0))
  const digits = String(Math.max(...numbers, 1)).length
  const width = Math.max(1, columns - INDENT - RIGHT)
  const grounds = { added: ['added', 'addedWord'], removed: ['removed', 'removedWord'], context: ['background', 'background'] } as const
  const fills = { ...ink, background: undefined }
  const marks = { added: '+', removed: '-', context: ' ' } as const

  return (
    <Box flexDirection="column">
      <Text>
        <Text color={ink.connector}>{CONNECTOR}</Text>
        <Text color={ink.text}>{summaryOf(rows)}</Text>
      </Text>
      {rows.map(row => {
        if (row.kind === 'gap' || row.kind === 'note') {
          return (
            <Box paddingLeft={INDENT + digits + 2} width={INDENT + width}>
              <Text color={ink.gutter}>{row.kind === 'gap' ? '...' : shownPieces([row])[0]?.text}</Text>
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
      })}
    </Box>
  )
}
