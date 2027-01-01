/**
 * The generated themes (#358, ADR 0004): two Claude Code themes, `better-tui-dark` and `better-tui-light`, each the
 * reference colours after colour correction for the latest terminal background of its kind that a session read, and for
 * its kind's reference background until one did. A theme file holds `name` (its label in `/theme`), `base` (the built-in
 * theme unlisted keys and the syntax and markdown colours come from) and `overrides`, one colour a key
 * (code.claude.com terminal-config, "Create a custom theme"; a running session redraws when its file changes, 2.1.348:
 * agent-wiki shared/notes/claude-code/2026-12-16-custom-theme-file-mod-write-reload-2.1.348.md).
 */
import type { EngineInterface } from 'claude-code'

import { LIGHT_REFERENCE } from './background'
import { correctKey, kindOf, REFERENCE, REFERENCE_COLOURS, type ReferenceKey } from './colour'
import { folders, noColourIn } from './home'

/** The theme text last worked out, kept until another background is asked for. */
let last: { background: string; text: string } | undefined

/**
 * The file text of the generated theme for `background`, of its kind (`kindOf`, the palette's rule), every reference key
 * corrected for it (`correctKey`: the orange family in Anthropic's orange on light, the agent chips as the rows' own,
 * the changed-word diff fills on light lightened under the diff's text, any other as the palette corrects a word in that
 * colour): on REFERENCE the reference colours themselves. Worked out once per background.
 */
function themeText(background: string): string {
  const key = background.toLowerCase()

  if (last?.background === key) {
    return last.text
  }

  const kind = kindOf(key)
  const overrides = Object.fromEntries((Object.keys(REFERENCE_COLOURS) as ReferenceKey[]).map(name => [name, correctKey(name, key)]))
  const text = `${JSON.stringify({ name: `better-tui ${kind}`, base: kind, overrides }, null, 2)}\n`
  last = { background: key, text }

  return text
}

/**
 * The terminal background a session draws on, and whether it read it (TERMINAL_BACKGROUND or Terminal's settings) or
 * fell back to the one Claude Code's theme gives (background.ts).
 */
export type Found = { background: string; read: boolean }

/**
 * Keeps the generated theme of the background's kind in the config folder `config`'s `themes`. A background read keeps
 * it current: written only where the file's text would change, as another session of that kind may have written it
 * already (an unreadable file is written). One not read writes it only where there is no file yet, so `/theme` lists it,
 * and never overwrites one (the owner's Q243), nor writes where it cannot tell whether one is there; its colours are
 * worked out only for that write. A file it cannot write stays as it was.
 */
async function keepTheme($: EngineInterface, config: string, { background, read }: Found): Promise<void> {
  const path = `${config}/themes/better-tui-${kindOf(background)}.json`
  const write = read ? (await $.fs.read(path).catch(() => undefined)) !== themeText(background) : !(await $.fs.exists(path).catch(() => true))

  if (write) {
    await $.fs.write(path, themeText(background)).catch(() => undefined)
  }
}

/**
 * The background a session last kept its generated theme for, lower case, and whether it read it; none before its
 * start.
 */
export type Themed = { background?: string; read?: boolean }

/**
 * Keeps the generated themes for the background found (#358). Its own kind's: at a session's start (which empties
 * `themed` first), and on a change of Terminal's settings where the background changed with it, or was read where it
 * fell back before (the same colour, but now the file is kept current). The other kind's: at the start alone, as for a
 * background not read, its kind's reference background, so that `/theme` lists both on a PC that only ever sees one kind
 * (Doofess/better-tui#126). None where no background was found (a settings file that cannot be read now keeps the last),
 * under NO_COLOR, where no theme applies (2.1.348, observed), nor where no config folder is known.
 */
export async function themeFor($: EngineInterface, themed: Themed, found: Found | undefined): Promise<void> {
  if (found === undefined) {
    return
  }

  const background = found.background.toLowerCase()
  const starts = themed.background === undefined

  if (background === themed.background && (themed.read === true || !found.read)) {
    return
  }

  themed.background = background
  themed.read = found.read
  const { config } = await folders($)

  if (config === '' || (await noColourIn($))) {
    return
  }

  await keepTheme($, config, found)

  if (starts) {
    await keepTheme($, config, { background: kindOf(background) === 'dark' ? LIGHT_REFERENCE : REFERENCE, read: false })
  }
}
