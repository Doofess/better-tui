/**
 * Links and files that open (Doofess/better-tui#66): which text names a file a click can open and where it is, and how
 * a web address reads on screen. Pure helpers, but for the lookups (`Files`), which ask the engine's files.
 */

import type { Elements, EngineInterface } from 'claude-code'

import { cellsOf } from './bar'
import type { Kind } from './colour'

/** The longest path Marshell looks up. */
const PATH_MAX = 1024
/** What Marshell takes off a word's ends before it reads a path: a text that starts or ends so opens as another. */
const WRAPPED = /^[(["'`<{]|[)\].,;:'"`}>]$/
/** What no path in Marshell's rule holds: a space, a quote, or a character that ends a list or an expression. */
const NOT_IN_PATH = /[\s"'`<>|*?,;]/
/** A name alone, its extension starting with a letter: `main.rs` and `.env.local`, not `.gitignore` or `1.2.3`. */
const BARE_NAME = /^\.?[\w@+-][\w@+.-]*\.[A-Za-z][A-Za-z0-9]*$/
/** A network or device path (`\\server\…`, `//server/…`, `\\?\…`): opening one can send the person's credentials. */
const NETWORK = /^[\\/]{2}/
/**
 * A file a click would run. A guard: Windows Terminal (1.25) asks before it opens a file whose ending is in PATHEXT and
 * not before these, so a click meant to read would run one; `.exe` and `.com` are never there to read. The scripts one
 * does read (`.ps1`, `.bat`) stay links.
 */
const RUNS = /\.(?:lnk|hta|msi|msp|scr|pif|cpl|jar|reg|url|scf|appref-ms|application|command|exe|com)[. ]*$/i

/**
 * Whether `text`, whole, is a path Marshell would look up on a Ctrl+click, so that no file is marked which does not open
 * there: its own rule (Doofess/marshell, src/features/preview/pathCandidates.ts at 80e47c35), and nothing it would cut
 * off first. Whether the file exists, `fileAt` and the lookup say.
 */
export function looksLikePath(text: string): boolean {
  if (text === '' || text.length > PATH_MAX || WRAPPED.test(text) || NOT_IN_PATH.test(text) || NETWORK.test(text)) {
    return false
  }

  if (/^[A-Za-z]:[\\/][^\\/]/.test(text)) {
    return !text.slice(2).includes(':')
  }

  if (text.includes(':')) {
    return false
  }

  if (/^\/[^/]/.test(text) || /^~[\\/][^\\/]/.test(text)) {
    return true
  }

  if (/^\.{1,2}([\\/]|$)/.test(text)) {
    return /^(?:\.{1,2}[\\/])+[^\\/]/.test(text)
  }

  const parts = text.split(/[\\/]/)

  return parts.length > 1 ? parts.every(part => part !== '') && !parts.every(part => /^\d+$/.test(part)) : BARE_NAME.test(text)
}

/** The most cells an address takes on screen before its middle goes. */
const SHORT_MAX = 40
/** A GitHub issue or pull request itself, with or without a place on its page. */
const GITHUB_ISSUE = /^https:\/\/github\.com\/[\w-]+\/([\w.-]*[\w-][\w.-]*)\/(?:issues|pull)\/(\d+)(?:#.*)?$/i
/** A web address: `http://` where it is one, the host, the path, the query and fragment. */
const WEB = /^(?:https:\/\/|(http:\/\/))([^/?#]+)([^?#]*)(.*)$/i

/**
 * A web address as it reads on screen; its link holds the whole one. A GitHub issue or pull request is
 * `better-tui#55`. Any other goes without `https://` and `www.`, and past 40 cells as the host and the last part alone,
 * `code.claude.com/…/hooks.md`. The host is never cut, so where it leads can be read; an address with a user name in it
 * (`https://github.com@evil.example/`), which can pass for a host, stays whole.
 */
export function shortAddress(address: string): string {
  const [, repo, number] = GITHUB_ISSUE.exec(address) ?? []

  if (repo !== undefined) {
    return `${repo}#${number}`
  }

  const [, scheme = '', host = '', path = '', rest = ''] = WEB.exec(address) ?? []

  // A `\` ends the host for a browser and not for every reader, so what follows it may be the host.
  if (host === '' || /[@\\]/.test(host)) {
    return address
  }

  const site = `${scheme}${host.replace(/^www\.(?=.*\.)/i, '')}`
  const whole = `${site}${path}${rest}`

  if (cellsOf(whole) <= SHORT_MAX) {
    return whole
  }

  const parts = path.split('/').filter(part => part !== '')
  const last = parts.at(-1)

  return last === undefined ? site : `${site}/${parts.length > 1 ? '…/' : ''}${last}`
}

/** The longest address a `Link` takes (d.ts 2.1.358 LinkProps.href): past it, the terminal draws its text alone. */
const HREF_MAX = 2048

/** The most paths whose answers are kept: the oldest go past it. */
const FILES_KEPT = 5000

/**
 * What the lookups said of each path (`known`): a file is there, or none is, and in which `round` it was asked. Each tool
 * call that finishes begins a new round (`outdate`), as it may have written, renamed or deleted any file: an answer of an
 * earlier one is asked again by the next draw that wants it, and nothing before. `asked` holds the lookups of this round
 * under way, and `wanted` the paths tool rows wait to have looked up, each with whether the row was drawn as if a file
 * is there.
 */
export type Files = {
  known: Map<string, { isFile: boolean; round: number }>
  round: number
  asked: Map<string, Promise<boolean>>
  wanted: Map<string, boolean>
}

/** Asks whether a file is at `path`: a link that leads to one counts, a folder does not. */
async function lookUp($: EngineInterface, files: Files, path: string): Promise<boolean> {
  const { round } = files
  const isFile = await $.fs.stat(path).then(
    ({ kind }) => kind === 'file',
    () => false,
  )

  // Kept as of the round it was asked in, as a call that finished since may have changed it, and never over a newer one.
  if ((files.known.get(path)?.round ?? -1) <= round) {
    files.known.delete(path)
    files.known.set(path, { isFile, round })
  }

  for (const oldest of files.known.keys()) {
    if (files.known.size <= FILES_KEPT) {
      break
    }

    files.known.delete(oldest)
  }

  return isFile
}

/**
 * Whether a file is at `path`, as looked up since the last tool call finished, else looked up now: once, however many ask
 * while it is under way.
 */
export function isFileAt($: EngineInterface, files: Files, path: string): boolean | Promise<boolean> {
  const known = files.known.get(path)

  if (known?.round === files.round) {
    return known.isFile
  }

  const underWay = files.asked.get(path)

  if (underWay !== undefined) {
    return underWay
  }

  const asked = lookUp($, files, path).finally(() => {
    if (files.asked.get(path) === asked) {
      files.asked.delete(path)
    }
  })
  files.asked.set(path, asked)

  return asked
}

/** A tool call has finished: what was not there may be now, and what was may be gone. */
export function outdate(files: Files): void {
  files.round++
  files.asked.clear()
}

/** A link: what it shows and where it goes. */
export type Linked = { text: string; href: string }

/**
 * A web address as a link under its short address. Undefined for any other text, and for one longer than a link takes,
 * each character past ASCII counted as the nine it may take percent-encoded: its short address would hide it.
 */
export function webLink(address: string): Linked | undefined {
  if (!/^https?:\/\/\S+$/i.test(address) || address.replace(/[^!-~]/g, '%EF%BF%BD').length > HREF_MAX) {
    return undefined
  }

  return { text: shortAddress(address), href: address }
}

/**
 * The blue of a link in Claude Code's own replies, by the kind of its theme: the terminal palette's bright blue under a
 * dark one, its blue under a light one (2.1.358, observed: agent-wiki shared/notes/claude-code/
 * 2026-12-27-link-colour-redraw-labels-streaming-2.1.358.md, Q1: an `ansi:` name drops the whole tree, `blue` and
 * `blueBright` are fixed colours of their own, and a `Link` alone has none).
 */
export const LINK_BLUE: Readonly<Record<Kind, string>> = { dark: 'ansi256(12)', light: 'ansi256(4)' }

/** The one place a link is drawn, in `color`, or in none under NO_COLOR, where the link itself stays. */
export function linkTree(el: Pick<Elements['terminal'], 'Text' | 'Link'>, link: Linked, color: string | undefined) {
  const { Link, Text } = el

  return (
    <Text color={color}>
      <Link href={link.href} label={link.text} />
    </Text>
  )
}

/** Forward slashes, relative to `cwd` when under it, else as given. */
export function relative(path: string, cwd: string): string {
  const slashed = path.replace(/\\/g, '/')
  const root = cwd.replace(/\\/g, '/').replace(/\/+$/, '')
  const drive = /^[a-z]:/i.test(slashed)
  const same = (a: string, b: string) => (drive ? a.toLowerCase() === b.toLowerCase() : a === b)

  if (root !== '' && slashed.length > root.length && slashed[root.length] === '/' && same(slashed.slice(0, root.length), root)) {
    return slashed.slice(root.length + 1)
  }

  return slashed
}

/** A file a text names: its absolute path, with forward slashes, and its address. */
export type FileAt = { path: string; href: string }

/** One part of a path as an address holds it: `(` and `)` too, which would end a link in Markdown, and `~`, a mark there. */
const encoded = (part: string) => encodeURIComponent(part).replace(/[!'()*~]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)

/**
 * The file `text` names, relative to the session's folder `cwd`, absolute, or from the home folder `home` (`~/`).
 * Undefined where `text` is no path (`looksLikePath`), the folder it starts from is not known, it leads to a network
 * folder, a click would run it (`RUNS`), or its address is longer than a link takes. Whether the file is there, the
 * lookup says.
 */
export function fileAt(text: string, cwd: string, home: string): FileAt | undefined {
  if (!looksLikePath(text)) {
    return undefined
  }

  const slashed = text.replace(/\\/g, '/')
  const from = slashed.startsWith('~/') ? home : cwd
  const drive = /^[A-Za-z]:(?=\/)/

  if (from === '' && !drive.test(slashed)) {
    return undefined
  }

  const root = drive.exec(cwd.replace(/\\/g, '/'))?.[0] ?? ''
  const whole = drive.test(slashed) ? slashed : slashed.startsWith('/') ? `${root}${slashed}` : `${from.replace(/\\/g, '/')}/${slashed.replace(/^~\//, '')}`

  // A share as the folder it starts from makes any path a network one.
  if (NETWORK.test(whole)) {
    return undefined
  }

  const at = drive.exec(whole)?.[0] ?? ''
  const parts: string[] = []

  for (const part of whole.slice(at.length).split('/')) {
    if (part === '..') {
      parts.pop()
    } else if (part !== '' && part !== '.') {
      parts.push(part)
    }
  }

  // By the file it leads to, as `a.lnk/.` leads to `a.lnk`.
  if (RUNS.test(parts.at(-1) ?? '')) {
    return undefined
  }

  try {
    const href = `file://${at === '' ? '' : `/${at}`}/${parts.map(encoded).join('/')}`
    return href.length > HREF_MAX ? undefined : { path: `${at}/${parts.join('/')}`, href }
  } catch {
    // A name with half a character (a lone surrogate) has no address.
    return undefined
  }
}
