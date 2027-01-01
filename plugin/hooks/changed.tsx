/**
 * The files a shell command changed, under its output (Doofess/better-tui#127), as Claude Code tells of them: `Updated
 * config.json +3 -1`, its name with the look of a tool row's, over the mod's own diff. Which results have a shape the mod
 * knows, changes.ts says; any other stays Claude Code's, whole. The output above them is always Claude Code's.
 *
 * The words and their places are those of its cells in the folded view (2.1.358, observed at 45, 80 and 130 columns:
 * agent-wiki shared/notes/claude-code/2027-01-01-how-claude-code-draws-the-files-a-shell-call-changed-2.1.358.md).
 */
import type { Elements, RenderElement } from 'claude-code'

import { cellsOf } from './bar'
import type { ChangedFile, Changes } from './changes'
import type { NameInk } from './colour'
import { CONNECTOR, type DiffTreeInk, rowTrees } from './diff'
import { cutName, type Linked, linkTree, nameIn } from './links'
import { countsOf, rowsTogether } from './patch'
import { besideConnector } from './results'
import { shownLine } from './shown'

/** The terminal's Box, Text and Link. */
type El = Pick<Elements['terminal'], 'Box' | 'Text' | 'Link'>

/**
 * What Claude Code says under the files, in this order: of a command with a git step that can move the working tree, of a
 * result that another command may share, and under one result of a session.
 */
const GIT = '(a git step in this command can move the working tree, so these may be its changes, not edits)'
const SHARED = '(another command ran in this repository at the same time; a change made by either may show under either result)'
const NOTE = '(files that changed while this command ran, by the command or by another process; a convenience view, not a review or audit of the command)'

/** What it says of the files it has no diff of, before their names. */
function othersWords({ files, others: { count }, isPartial }: Changes): string {
  const changed = `${count} ${count === 1 ? 'file' : 'files'} changed`

  return files.length === 0 ? `${changed} (binary, mode only, too large, or hidden by a rule or hook)` : `… +${changed}${isPartial ? ' (part of the diff is unavailable)' : ''}`
}

/** What it says before a file's name. */
const DID = { created: 'Created ', updated: 'Updated ', deleted: 'Deleted ' } as const

/** A changed file's name as a tool row writes it, and what a click on it does there. */
export type Name = { text: string; found: Linked | 'runs' | undefined }

/** The colours of those rows: the diff's, the names' and the counts'. */
type ChangedInk = DiffTreeInk & NameInk & { success: string; error: string }

/** A file's name after its `icon` as a tool row has it in `room` cells: a link where it is whole, cut short where it is not. */
function nameTree(el: El, { text, found }: Name, icon: string, room: number, ink: ChangedInk) {
  const { Text } = el
  const shown = shownLine(text)
  const whole = nameIn(shown, icon, room, found === undefined ? 'plain' : found === 'runs' ? 'runs' : 'link')

  return typeof found === 'object' && whole !== undefined ? (
    linkTree(el, { text: whole, href: found.href }, ink)
  ) : (
    <Text color={found === 'runs' ? ink.runs : undefined}>{whole ?? cutName(shown, icon, room)}</Text>
  )
}

/** A changed file's row: what became of it, its name, and the lines it was given and has lost, but for none. */
function headTree(el: El, file: ChangedFile, name: Name, icon: string, columns: number, ink: ChangedInk) {
  const { Text } = el
  const { added, removed } = countsOf(file)
  const counts = [
    { text: `+${added}`, color: ink.success, isSaid: added > 0 },
    { text: `-${removed}`, color: ink.error, isSaid: removed > 0 },
  ].filter(({ isSaid }) => isSaid)
  const room = columns - cellsOf(`${CONNECTOR}${DID[file.what]}${counts.map(({ text }) => ` ${text}`).join('')}`)

  return (
    // `dir`: a name in Hebrew would turn the row about (`linkTree`).
    <Text wrap="truncate-end" dir="ltr">
      <Text color={ink.connector}>{CONNECTOR}</Text>
      {DID[file.what]}
      {nameTree(el, name, icon, room, ink)}
      {counts.flatMap(({ text, color }) => [' ', <Text color={color}>{text}</Text>])}
    </Text>
  )
}

/** The row of a file that has no diff: its name under the words before it, and whether it is gone. */
function listedTree(el: El, name: Name, isGone: boolean, icon: string, columns: number, ink: ChangedInk) {
  const { Text } = el
  const gone = isGone ? ' (deleted)' : ''

  return (
    <Text wrap="truncate-end" dir="ltr">
      {' '.repeat(CONNECTOR.length)}
      {nameTree(el, name, icon, columns - CONNECTOR.length - gone.length, ink)}
      {isGone && <Text color={ink.connector}>{gone}</Text>}
    </Text>
  )
}

/** What Claude Code says of the files in words of its own, on as many rows as they take. */
function wordsTree({ Box, Text }: El, words: string, columns: number, ink: ChangedInk) {
  return (
    <Box flexDirection="row">
      <Text color={ink.connector}>{CONNECTOR}</Text>
      <Box width={besideConnector(columns)}>
        <Text color={ink.connector}>{words}</Text>
      </Box>
    </Box>
  )
}

/** The lines of each file's diff before it is folded, as Claude Code folds them. */
const LINES = 40

/** The most nodes a row that is no diff's takes, and its most characters but for a file's name. */
const ROW = { nodes: 12, characters: 200 }

/**
 * The rows of the changed files: each file's with its diff under it, the names of those that have none, then what Claude
 * Code says under them: of git, where a step of the command's can move the working tree (`isGits`), with no diff under any
 * file then, and its note, where this result is the one that has it (`hasNote`). `nameOf` gives a file's name by its path. Undefined where they are more than
 * Claude Code takes from a plugin in one drawing, whose characters are `printed` already.
 */
export function changedRows(
  el: El,
  changes: Changes,
  nameOf: (filePath: string) => Name,
  { icon, printed, columns, isGits, hasNote }: { icon: string; printed: number; columns: number; isGits: boolean; hasNote: boolean },
  ink: ChangedInk,
): RenderElement[] | undefined {
  const { Text } = el
  const { files, others, isShared } = changes
  // By the most the rows may take, so that the diffs are not worked out again where a name is found or a window resized. The
  // six more are the words and the count of the files with no diff, the three sentences, and the Box around all with Claude
  // Code's drawing of the output.
  const names = [...files, ...others.named].map(({ filePath }) => shownLine(nameOf(filePath).text))
  const rows = names.length + 6
  const around = { nodes: rows * ROW.nodes, characters: printed + rows * ROW.characters + names.join('').length }
  // Claude Code shows no line of a diff that may be git's own doing, but for the full view.
  const diffs = rowsTogether(isGits ? [] : files, around, LINES)

  return (
    diffs && [
      ...files.flatMap((file, i) => [headTree(el, file, nameOf(file.filePath), icon, columns, ink), ...rowTrees(el, diffs[i] ?? [], ink, columns)]),
      ...(others.count === 0 ? [] : [wordsTree(el, othersWords(changes), columns, ink)]),
      ...others.named.map(({ filePath, what }) => listedTree(el, nameOf(filePath), what === 'deleted', icon, columns, ink)),
      ...(others.unnamed === 0 ? [] : [<Text color={ink.connector}>{`${' '.repeat(CONNECTOR.length)}+${others.unnamed} more`}</Text>]),
      ...(isGits ? [wordsTree(el, GIT, columns, ink)] : []),
      ...(isShared ? [wordsTree(el, SHARED, columns, ink)] : []),
      ...(hasNote ? [wordsTree(el, NOTE, columns, ink)] : []),
    ]
  )
}

/** A shell call's result: what Claude Code draws of its output, `printed`, where it has any, over the changed files' `rows`. */
export const changedTree = ({ Box }: El, printed: RenderElement | undefined, rows: readonly RenderElement[]) => (
  <Box flexDirection="column">
    {printed}
    {rows}
  </Box>
)
