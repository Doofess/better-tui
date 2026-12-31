/**
 * The files a shell command changed, under its output (Doofess/better-tui#127): each as Claude Code writes it, `Updated
 * config.json +3 -1`, but its name with the look of a tool row's and its diff the mod's own. Which results have a shape the
 * mod knows, `changedFiles` says; any other stays Claude Code's, whole. The output above them is always Claude Code's.
 *
 * Its words and their places were read from its cells (2.1.358, on the main screen and in fullscreen, at 130 columns:
 * agent-wiki shared/notes/claude-code/2026-12-31-every-place-a-file-name-shows-2.1.358.md, folded view row 2).
 */
import type { Elements, RenderElement } from 'claude-code'

import { cellsOf } from './bar'
import type { NameInk } from './colour'
import { CONNECTOR, type DiffTreeInk, rowTrees } from './diff'
import type { Size } from './limits'
import { cutName, type Linked, linkTree, nameIn } from './links'
import { countsOf, isUncut, type Patch, patchFrom, rowsTogether } from './patch'
import { besideConnector, field, only, ranPlain } from './results'
import { shownLine } from './shown'

/** What Claude Code says under the files. */
const NOTE = '(files that changed while this command ran, by the command or by another process; a convenience view, not a review or audit of the command)'

/** What it says before a file's name. */
const UPDATED = 'Updated '

/** What a record says: its fields but those that are undefined or an empty list, which say nothing. */
const saidIn = (record: unknown): unknown =>
  typeof record === 'object' && record !== null ? Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined && !(Array.isArray(value) && value.length === 0))) : undefined

/**
 * The patch of one changed file where the mod draws it: one updated, its patch whole, with a line added. Not one the
 * command made or removed (`created`, `deleted`), nor one that only lost lines, whose counts may be `-2` or `+0 -2`:
 * Claude Code's cells for those have not been read.
 */
function updated(file: unknown): Patch | undefined {
  const said = saidIn(file)
  const patch = only(said, ['filePath', 'hunks']) && typeof said.filePath === 'string' ? patchFrom(said.filePath, said.hunks) : undefined

  return patch !== undefined && isUncut(patch) && countsOf(patch).added > 0 ? patch : undefined
}

/** Whether the counts Claude Code gives beside its list (`changedLines`, at the places of `changedFiles`) are the patches'. */
function areCounted(patches: readonly Patch[], { changedFiles: paths, changedLines: lines }: Record<string, unknown>): boolean {
  return (
    lines === undefined ||
    (Array.isArray(paths) &&
      Array.isArray(lines) &&
      patches.every(patch => {
        const line = lines[paths.indexOf(patch.filePath)]
        const { added, removed } = countsOf(patch)

        return line === null || (field(line, 'added') === added && field(line, 'removed') === removed)
      }))
  )
}

/**
 * The files a shell call changed, and the rest of its `output`, for which Claude Code draws what the command printed alone
 * (2.1.358, observed). Undefined where any part is of a shape whose drawing by Claude Code is not known: a file made or
 * removed, more files than it lists, files whose changes another command shares or that it has no diff of, a command that
 * printed nothing, and what `ranPlain` leaves out.
 */
export function changedFiles(tool: string, output: unknown): { patches: readonly Patch[]; rest: { stdout: string } } | undefined {
  if (tool !== 'Bash' || !ranPlain(output) || output.stdout.trim() === '') {
    return undefined
  }

  const { bashEditDiff, ...rest } = output
  const changed = saidIn(bashEditDiff)

  // `screened` is on every result 2.1.358 stores, true; the d.ts names it in the comment alone (31060).
  if (!only(changed, ['files', 'moreFiles', 'changedFiles', 'changedLines', 'screened']) || changed.moreFiles !== 0 || !Array.isArray(changed.files)) {
    return undefined
  }

  const patches = changed.files.map(updated).filter(patch => patch !== undefined)

  return patches.length === changed.files.length && areCounted(patches, changed) ? { patches, rest } : undefined
}

/** A changed file: its patch, its name as a tool row writes it, and what a click on that does there. */
type Named = { patch: Patch; name: string; found: Linked | 'runs' | undefined }

/** The colours of those rows: the diff's, the names' and the counts'. */
type ChangedInk = DiffTreeInk & NameInk & { success: string; error: string }

/** The most nodes of a file's row, and those of the note, the Box around all and Claude Code's drawing of the output. */
const NODES = { row: 12, around: 8 }

/**
 * The rows of the changed `files`, each file's with its diff under it, then Claude Code's note. Undefined where they are
 * more than Claude Code takes from a plugin in one drawing, whose characters are `printed` already.
 */
export function changedRows(
  el: Pick<Elements['terminal'], 'Box' | 'Text' | 'Link'>,
  files: readonly Named[],
  { icon, printed, columns }: { icon: string; printed: number; columns: number },
  ink: ChangedInk,
): RenderElement[] | undefined {
  const { Box, Text } = el
  const heads = files.map(({ patch, name, found }) => {
    const { added, removed } = countsOf(patch)
    const counts = [{ text: `+${added}`, color: ink.success }, ...(removed === 0 ? [] : [{ text: `-${removed}`, color: ink.error }])]
    const room = columns - cellsOf(`${CONNECTOR}${UPDATED}${counts.map(({ text }) => ` ${text}`).join('')}`)
    const shown = shownLine(name)
    const whole = nameIn(shown, icon, room, found === undefined ? 'plain' : found === 'runs' ? 'runs' : 'link')

    // A name is a link where it is whole, as on a tool row.
    return { counts, longest: ` ${icon}${shown} `, label: whole ?? cutName(shown, icon, room), href: whole === undefined || found === 'runs' ? undefined : found?.href, runs: found === 'runs' }
  })
  // By each name at its longest, so that the diffs are not worked out again where a name is found or a window resized.
  const around = heads.reduce<Size>(
    ({ nodes, characters }, { counts, longest }) => ({
      nodes: nodes + NODES.row,
      characters: characters + CONNECTOR.length + UPDATED.length + longest.length + counts.reduce((sum, { text }) => sum + 1 + text.length, 0),
    }),
    { nodes: NODES.around, characters: printed + CONNECTOR.length + NOTE.length },
  )
  const diffs = rowsTogether(
    files.map(({ patch }) => patch),
    around,
  )

  return (
    diffs && [
      ...heads.flatMap(({ counts, label, href, runs }, i) => [
        // `dir`: a name in Hebrew would turn the row about (`linkTree`).
        <Text wrap="truncate-end" dir="ltr">
          <Text color={ink.connector}>{CONNECTOR}</Text>
          {UPDATED}
          {href === undefined ? <Text color={runs ? ink.runs : undefined}>{label}</Text> : linkTree(el, { text: label, href }, ink)}
          {counts.flatMap(({ text, color }) => [' ', <Text color={color}>{text}</Text>])}
        </Text>,
        ...rowTrees(el, diffs[i] ?? [], ink, columns),
      ]),
      <Box flexDirection="row">
        <Text color={ink.connector}>{CONNECTOR}</Text>
        <Box width={besideConnector(columns)}>
          <Text color={ink.connector}>{NOTE}</Text>
        </Box>
      </Box>,
    ]
  )
}

/** A shell call's result: what Claude Code draws of its output, `printed`, over the changed files' `rows`. */
export const changedTree = ({ Box }: Pick<Elements['terminal'], 'Box'>, printed: RenderElement, rows: readonly RenderElement[]) => (
  <Box flexDirection="column">
    {printed}
    {rows}
  </Box>
)
