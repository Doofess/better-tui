/**
 * What a shell command's result says of the files it changed (Doofess/better-tui#127), before a colour or an element: which
 * files, their patches, and how many more. changed.tsx draws them.
 *
 * Only a result whose drawing by Claude Code is known is read (2.1.358, its cells: agent-wiki shared/notes/claude-code/
 * 2027-01-01-how-claude-code-draws-the-files-a-shell-call-changed-2.1.358.md). Any other is Claude Code's to draw, whole.
 */
import { hunksFrom, isUncut, type Patch } from './patch'
import { only } from './records'

/** A file a command changed, and what became of it. */
type Changed = { filePath: string; what: 'created' | 'updated' | 'deleted' }

/** One with its patch, which has no hunks where Claude Code has none to show. */
export type ChangedFile = Patch & Changed

/** The files a command changed. */
export type Changes = {
  /** Those Claude Code has a diff of. */
  files: readonly ChangedFile[]
  /** The others: how many, those of them it names, and how many more it says there are after those. */
  others: { count: number; named: readonly Changed[]; unnamed: number }
  /** Whether another command ran in the repository at the same time. */
  isShared: boolean
  /** Whether a part of the diff could not be had. */
  isPartial: boolean
}

/** The names Claude Code gives of the files it has no diff of. */
const NAMED = 3

/** A changed file as a result holds it (d.ts 2.1.358, `bashEditDiff` at 31061), where its patch is whole. */
function changedFile(file: unknown): ChangedFile | undefined {
  if (!only(file, ['filePath', 'hunks', 'created', 'deleted']) || typeof file.filePath !== 'string' || (file.created === true && file.deleted === true)) {
    return undefined
  }

  const hunks = hunksFrom(file.hunks)
  const patch = hunks && { filePath: file.filePath, hunks }

  return patch && isUncut(patch) ? { ...patch, what: file.created === true ? 'created' : file.deleted === true ? 'deleted' : 'updated' } : undefined
}

/** A result's list of paths, undefined where it has none; null for anything else, which is of no known shape. */
const pathsIn = (list: unknown): readonly string[] | undefined | null =>
  list === undefined ? undefined : Array.isArray(list) && list.every(path => typeof path === 'string') ? list : null

/** Whether the `list` of the files that were `what`, where a result has one, says the same of `file` as the file itself. */
const agrees = (list: readonly string[] | undefined, file: Changed, what: Changed['what']): boolean => list === undefined || list.includes(file.filePath) === (file.what === what)

/** The files in a result's `bashEditDiff`, undefined where there is none to name or Claude Code's drawing is not known. */
function changesIn(diff: unknown): Changes | undefined {
  // `screened` changes nothing that is drawn, and the d.ts names it in the comment alone; the counts drawn are the hunks'
  // own, whatever `changedLines` says. One `skipped` is no list at all.
  if (!only(diff, ['files', 'moreFiles', 'changedFiles', 'changedLines', 'createdFiles', 'deletedFiles', 'screened', 'shared', 'unavailable']) || !Array.isArray(diff.files)) {
    return undefined
  }

  const { moreFiles: count, shared, unavailable } = diff
  const files = diff.files.map(changedFile).filter(file => file !== undefined)
  const [all, created, deleted] = [pathsIn(diff.changedFiles), pathsIn(diff.createdFiles), pathsIn(diff.deletedFiles)]

  if (files.length < diff.files.length || typeof count !== 'number' || all === null || created === null || deleted === null) {
    return undefined
  }

  // Claude Code names no file that it does not count, and with no list says how many alone.
  const others = count === 0 ? [] : (all?.filter(path => !files.some(({ filePath }) => filePath === path)) ?? [])
  const named = others.slice(0, NAMED).map((filePath): Changed => ({ filePath, what: deleted?.includes(filePath) ? 'deleted' : created?.includes(filePath) ? 'created' : 'updated' }))

  const isKnown =
    files.length + named.length > 0 &&
    // It names nothing where it has no diff at all, and what it says where another command ran too was not seen.
    !(unavailable === true && (files.length === 0 || shared === true)) &&
    // How many it says are left of a list cut short (at 200 names) was not seen.
    (all === undefined || others.length === count) &&
    files.every(file => agrees(created, file, 'created') && agrees(deleted, file, 'deleted'))

  return isKnown ? { files, others: { count, named, unnamed: others.length - named.length }, isShared: shared === true, isPartial: unavailable === true } : undefined
}

/**
 * The fields of a shell's result that may be set beside its files (d.ts 2.1.358, BuiltinToolResults Bash at 30967): what the
 * command printed, whole or the start of what was saved to a file, notes only the model reads, and three that say nothing
 * where files stand under the row (section 3 of the note above; of `gitOperation` a merge's was seen in the same probe, under
 * a command that was none). A result with any other, such as a failed test run's (`hiddenRunFailure`), may be drawn with
 * more than these.
 */
const BESIDE = new Set([
  'stdout',
  'stderr',
  'persistedOutputPath',
  'persistedOutputSize',
  'dangerouslyDisableSandbox',
  'staleReadFileStateHint',
  'ghRateLimitHint',
  'triggeredNote',
  'noOutputExpected',
  'returnCodeInterpretation',
  'gitOperation',
])

/** What a command printed: the rest of its result, for Claude Code to draw. */
type Printed = { stdout: string; stderr: string }

/**
 * The files a shell call changed (`changes`), and the rest of its `output`, for which Claude Code draws what the command
 * `printed` alone (2.1.358, observed). None where it printed nothing: Claude Code draws nothing above the files then, and
 * would say so in words (`(No output)`) for a result without them. Undefined for a result that is Claude Code's to draw.
 */
export function changedFiles(tool: string, output: unknown): { changes: Changes; printed?: Printed } | undefined {
  // PowerShell's Claude Code draws without its files.
  if (tool !== 'Bash' || typeof output !== 'object' || output === null) {
    return undefined
  }

  const { bashEditDiff, ...rest } = output as Record<string, unknown>
  const { stdout, stderr } = rest

  // A flag stored false (`isImage: false`) is no flag.
  if (typeof stdout !== 'string' || typeof stderr !== 'string' || !Object.entries(rest).every(([key, value]) => BESIDE.has(key) || value === false || value === undefined)) {
    return undefined
  }

  const changes = changesIn(bashEditDiff)

  return changes && { changes, ...(`${stdout}${stderr}`.trim() === '' ? {} : { printed: { ...rest, stdout, stderr } }) }
}
