/**
 * The folder each shell command of the session's own conversation ran in, as far as its transcript says it (Doofess/
 * better-tui#136). A command may move the shell for the ones after it, and a transcript's rows hold no folder (d.ts 2.1.358
 * SessionMessage at 17798), so it is the session's until something may have moved the shell, and not known from there on.
 */
import type { SessionMessage } from 'claude-code'

import { field } from './records'

/** The most rows one read of a transcript gives, the newest (d.ts 2.1.358, 3863). */
const ROWS_READ = 4096

/** A word that moves a shell (`cd`, `cd..`), wherever it stands in a command: one in quotes too, as it may be run. */
const MOVE = /(?<![\w.$-])(?:cd|chdir|pushd|popd|sl|(?:set|push|pop)-location)(?![\w-]|\.\w)/gi
/** A command that first goes to a folder it gives whole. With no quotes a `\` is none of a path's for Bash. */
const GOES_TO = /^\s*(?:cd|set-location)\s+(?:"([^"$`]+)"|'([^']+)'|([^\s"'$`\\;&|()<>]+))\s*(?:[;\n]|&&|$)/i
/** What the person ran themselves (`! cd docs`), as a transcript has it (2.1.358, observed in the owner's own). */
const TYPED = /^<bash-input>(.*)/s
/** A tool that moves the whole session to another folder, and its root with it: which rows were of the root of now no one says. */
const MOVES_ALL = /^(?:Enter|Exit)Worktree$/

/** A folder written one way: `/c/dev/app/` and `C:\dev\app` are `c:/dev/app`. */
function folderKey(path: string): string {
  const key = path
    .replace(/\\/g, '/')
    .replace(/^\/([a-z])(?=\/|$)/i, '$1:')
    .replace(/(?<=[^/])\/+$/, '')

  return /^[a-z]:/i.test(key) ? key.toLowerCase() : key
}

/** Where a shell in `folder` stands after `command`, null where that is not known: in `root` again after a `cd` to it alone. */
function after(command: string, folder: string | null, root: string): string | null {
  const moves = command.match(MOVE)?.length ?? 0
  const [, double, single, bare] = GOES_TO.exec(command) ?? []
  const to = double ?? single ?? bare

  return moves === 0 ? folder : moves === 1 && to !== undefined && folderKey(to) === folderKey(root) ? root : null
}

/** The folder of each call of the tools `shells` among the `rows` of a transcript, by its id, in a session of the folder `root`. */
export function foldersRanIn(rows: readonly SessionMessage[], root: string, shells: ReadonlySet<string>): Map<string, string | null> {
  const found = new Map<string, string | null>()
  const isMoved = rows.some(({ toolUses }) => toolUses.some(({ tool }) => MOVES_ALL.test(tool)))
  let folder = rows.length >= ROWS_READ ? null : root

  for (const { role, text, toolUses } of rows) {
    folder = after((role === 'user' && TYPED.exec(text)?.[1]) || '', folder, root)

    for (const { tool, tool_use_id, input } of toolUses) {
      if (shells.has(tool)) {
        const command = field(input, 'command')
        found.set(tool_use_id, isMoved ? null : folder)
        folder = typeof command === 'string' ? after(command, folder, root) : null
      }
    }
  }

  return found
}
