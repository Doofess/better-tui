/**
 * Links and files that open (Doofess/better-tui#66): which text names a file a click can open and where it is, and how
 * a web address reads on screen. Pure helpers, but for the lookups (`Files`), which ask the engine's files.
 */

import type { Elements, EngineInterface } from 'claude-code'

import { cellsOf, cutEnd } from './bar'
import type { NameInk } from './colour'
import { isBundle, mayRun } from './runs'
import { shownLine } from './shown'

/** A mark at a word's ends that is its sentence's (a bracket, a quote, a full stop), so the word is no path as it stands. */
const WRAPPED = /^[(["'`<{]|[)\].,;:'"`}>]$/
/** What a word of plain text holds when it is a list, a pattern or an expression and no path. */
const NOT_IN_PATH = /[\s"'`<>|*?,;]/
/**
 * A name alone, its ending starting with a letter: `main.rs` and `.env.local`. In plain text `LICENSE` or `Makefile` may
 * be any word, and `1.2.3` a version.
 */
const BARE_NAME = /^\.?[\w@+-][\w@+.-]*\.[A-Za-z][A-Za-z0-9]*$/
/** A network or device path (`\\server\…`, `//server/…`, `\\?\…`): opening one can send the person's credentials. */
const NETWORK = /^[\\/]{2}/
/** Whether a path is a network or device one. */
export const isNetwork = (path: string): boolean => NETWORK.test(path)
/** A path that ends as a folder's does, in a slash or in `.`, `..` or `~`: no file, even where one has the name before it. */
const FOLDER = /(?:^~|(?:^|\/)\.{0,2})$/
/**
 * What no name on Windows holds. A guard too: after a `:` comes a part hidden in a file, and `a.exe::$DATA` is `a.exe`
 * to a click and not to `clickRuns`.
 */
const NOT_ON_WINDOWS = /[:*?"<>|]/
/**
 * A name Windows gives a device in every folder, before Windows 11 with any ending too (`COM1.log`). A guard: asking
 * about `COM1` can open the port.
 */
const DEVICE = /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[\d¹²³]) *(?:\..*)?$/i

/**
 * Whether a word of plain text, whole, reads as a path, so that no other word of a sentence is marked because a file
 * happens to have its name: one with a slash, or a name with an ending. Where the text itself says that it names
 * something (backticks, a link's target, a tool's input), any file counts, and `fileAt` alone is asked.
 */
export function looksLikePath(text: string): boolean {
  if (text === '' || WRAPPED.test(text) || NOT_IN_PATH.test(text) || NETWORK.test(text)) {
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
/**
 * The path of a GitLab issue, which GitLab may call a work item, or merge request itself: a project under its groups,
 * then `/-/`. No name in it is dots or a `-` alone, or a page of files with such a folder in it would read as one, and
 * what is under `/groups/` is a group's, no project's.
 */
const GITLAB_ISSUE = /^\/(?!groups\/)(?:(?!(?:\.+|-)\/)[\w.-]+\/)+(?!(?:\.+|-)\/)([\w.-]+)\/-\/(?:issues|work_items|(merge_requests))\/(\d+)$/
/** A web address: `http://` where it is one, the host, the path, the query and fragment. */
const WEB = /^(?:https:\/\/|(http:\/\/))([^/?#]+)([^?#]*)(.*)$/i

/**
 * A web address as it reads on screen; its link holds the whole one. A GitHub issue or pull request is
 * `better-tui#55`; a GitLab issue is `tool#12` and a merge request `tool!12`, as GitLab writes them, on gitlab.com and on
 * `ownGitlab`, the host of the session's own GitLab remote. Any other goes without `https://` and `www.`, and past 40
 * cells as the host and the last part alone, `code.claude.com/…/hooks.md`. The host is never cut, so where it leads can
 * be read; an address with a user name in it (`https://github.com@evil.example/`), which can pass for a host, stays whole.
 */
export function shortAddress(address: string, ownGitlab: string | null = null): string {
  const [, repo, number] = GITHUB_ISSUE.exec(address) ?? []

  if (repo !== undefined) {
    return `${repo}#${number}`
  }

  const [, scheme = '', host = '', path = '', rest = ''] = WEB.exec(address) ?? []

  // A `\` ends the host for a browser and not for every reader, so what follows it may be the host.
  if (host === '' || /[@\\]/.test(host)) {
    return address
  }

  // A guard: `tool#12` hides the host, and anyone can run a GitLab, so another server's address keeps its host in sight.
  // The whole host is compared, its port too: one written another way is not taken for a known one.
  const isKnown = scheme === '' && ['gitlab.com', ownGitlab].includes(host.toLowerCase())
  const [, project, merge, id] = (isKnown && /^(?:#|$)/.test(rest) && GITLAB_ISSUE.exec(path)) || []

  if (project !== undefined) {
    return `${project}${merge === undefined ? '#' : '!'}${id}`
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

/** What a path leads to: a folder that opens as a program (`isBundle`) is a `file`, and what cannot be told is `none`. */
export type What = 'file' | 'folder' | 'none'

/**
 * What the lookups said is at each path (`known`), and in which `round` it was asked. Each tool
 * call or slash command that finishes begins a new round (`outdate`), as it may have written, renamed or deleted any file: an
 * answer of an earlier one is asked again by the next draw that wants it, and nothing before. `asked` holds the lookups of
 * this round under way, and `wanted` the paths tool rows and cards wait to have looked up, each with whether it was drawn as
 * if a file is there.
 */
export type Files = {
  known: Map<string, { what: What; round: number }>
  round: number
  asked: Map<string, Promise<What>>
  wanted: Map<string, boolean>
}

/** Asks what is at `path`, or where a link there leads. */
async function lookUp($: EngineInterface, files: Files, path: string): Promise<What> {
  const { round } = files
  const what = await $.fs.stat(path).then(
    ({ kind }): What => (kind === 'file' || (kind === 'dir' && isBundle(path)) ? 'file' : kind === 'dir' ? 'folder' : 'none'),
    (): What => 'none',
  )

  // Kept as of the round it was asked in, as a call that finished since may have changed it, and never over a newer one.
  if ((files.known.get(path)?.round ?? -1) <= round) {
    files.known.delete(path)
    files.known.set(path, { what, round })
  }

  for (const oldest of files.known.keys()) {
    if (files.known.size <= FILES_KEPT) {
      break
    }

    files.known.delete(oldest)
  }

  return what
}

/**
 * What is at `path`, as looked up since the last tool call finished, else looked up now: once, however many ask while it
 * is under way.
 */
export function whatIsAt($: EngineInterface, files: Files, path: string): What | Promise<What> {
  const known = files.known.get(path)

  if (known?.round === files.round) {
    return known.what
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

/** A tool call or a slash command has finished: what was not there may be now, and what was may be gone. */
export function outdate(files: Files): void {
  files.round++
  files.asked.clear()
}

/** A link: what it shows and where it goes. */
export type Linked = { text: string; href: string }

/** How a text is marked, beside its colours. */
export type Marks = { bold?: true; italic?: true; underline?: true; strikethrough?: true }

/** Whether a `Link` takes `address`, each character past ASCII counted as the nine it may take percent-encoded. */
export const fitsLink = (address: string): boolean => address.replace(/[^!-~]/g, '%EF%BF%BD').length <= HREF_MAX

/**
 * The address of an artifact, a page Claude published on claude.ai: one that each of the patterns in Claude Code's binary
 * takes that may be that of `artifactMark` (2.1.358, offsets 107739984, 108395404 and 117082143), and one that only some do.
 */
const ARTIFACT = /^https:\/\/claude\.ai\/(?:code\/)?artifact\/(?:[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}|[1-9A-HJ-NP-Za-km-z]{22})\/?$/
const MAY_BE_ARTIFACT = /claude\.ai\/(?:code\/)?(?:artifact|frame)\//i

/**
 * What Claude Code draws before a link to an artifact in a reply (2.1.358, observed: agent-wiki shared/notes/claude-code/
 * 2026-12-31-a-name-that-wraps-and-a-live-reply-drawn-by-the-plugin-2.1.358.md, "which addresses get `⧉`"). Its blank is U+00A0
 * here, so that it goes to the next line with the link.
 */
export const ARTIFACT_MARK = '⧉\u00A0'

/** What Claude Code draws before a link to `address` in a reply, undefined where that is not known. */
export const artifactMark = (address: string): string | undefined => (ARTIFACT.test(address) ? ARTIFACT_MARK : MAY_BE_ARTIFACT.test(address) ? undefined : '')

/**
 * A web address as a link under its short address (`shortAddress`, which `ownGitlab` is for). Undefined for any other
 * text, for one with a control character in it, as for a file's path (`placeAt`), and for one longer than a link takes
 * (`fitsLink`): its short address would hide it.
 */
export function webLink(address: string, ownGitlab: string | null): Linked | undefined {
  if (!/^https?:\/\/[^\s\p{Cc}]+$/iu.test(address) || !fitsLink(address)) {
    return undefined
  }

  return { text: shortAddress(address, ownGitlab), href: address }
}

/**
 * Whether a link to `href` has the look of a web link, and not of a file's: the one place that is decided, for `linkTree` and
 * `nameIn`. What leads to neither (`docs/`, `vscode:`) keeps the look of a file's.
 */
const isPage = (href: string): boolean => /^https?:/i.test(href)

/**
 * The one place a link is drawn, on a tool row, on the hint line, in a new file's heading, among the files a shell command
 * changed and in a text (Doofess/better-tui#112, #127, #128, #143): all of its text the link, a file's on a soft fill, a page's
 * on none and in the plain blue of Claude Code's own links (the owner, 2027-01-02, Doofess/better-tui#150), each over a solid
 * line, or over the line alone under NO_COLOR, where `ink` is empty. The line is the terminal's own underline, as a plain one
 * alone takes the place of the dots Windows Terminal draws under each link (2.1.358, observed: agent-wiki shared/notes/
 * claude-code/2026-12-30-look-of-a-link-what-can-be-done-2.1.358.md). It is drawn from the left (`dir`), or a Hebrew name with
 * no Nerd Font icon before it has its ending at the left end (observed). In a reply it has the `marks` Claude gave it too, bold
 * and the like.
 */
export function linkTree(el: Pick<Elements['terminal'], 'Text' | 'Link'>, link: Linked, ink: Partial<NameInk>, marks: Marks = {}) {
  const { Link, Text } = el
  const [color, fill] = isPage(link.href) ? [ink.page, undefined] : [ink.link, ink.fill]

  return (
    <Text {...marks} color={color} backgroundColor={fill} underline dir="ltr">
      <Link href={link.href} label={link.text} />
    </Text>
  )
}

/**
 * A page's or a file's name whole after its `icon`, as a row holds it in `room` cells, `found` what was found of it: a file
 * link's with a blank at each end of its fill, then without the two, then, as a page's link, without the icon, as a whole name
 * can be clicked; a file that runs, which has no link to lose, keeps its icon. Undefined where the name is wider.
 */
export function nameIn(name: string, icon: string, room: number, found: Pick<Linked, 'href'> | 'runs' | undefined): string | undefined {
  const hasFill = found !== undefined && found !== 'runs' && !isPage(found.href)
  const forms = [...(hasFill ? [` ${icon}${name} `] : []), `${icon}${name}`, ...(found === 'runs' ? [] : [name])]
  return forms.find(text => cellsOf(text) <= room)
}

/** `text` cut to `room` cells, its end an ellipsis; none of it where there is no room. */
export const cutTo = (text: string, room: number): string => (room <= 0 ? '' : cutEnd(text, room, true))

/**
 * A file's name cut to `room` cells, after its `icon` but where there is no room for it and a letter
 * (Doofess/better-tui#112, the owner's comment).
 */
export function cutName(name: string, icon: string, room: number): string {
  const cut = cutTo(name, room - cellsOf(icon))
  return cut === '' || cut === '…' ? cutTo(name, room) : `${icon}${cut}`
}

/** The name of a row's file or page, and what was found of it: the link it is, or that the file `runs` when clicked. */
export type RowName = { text: string; found: Linked | 'runs' | undefined }

/**
 * A row's name as it stands in `room` cells: whole, a link with its address (`linkTree` draws it), or as `cut` has it, which
 * is no link.
 */
export function nameOnRow({ text, found }: RowName, icon: string, room: number, cut = cutName): { text: string; isWhole: boolean; href?: string } {
  const link = found === 'runs' ? undefined : found
  const whole = nameIn(shownLine(link?.text ?? text), icon, room, found)

  return whole === undefined ? { text: cut(shownLine(text), icon, room), isWhole: false } : { text: whole, isWhole: true, href: link?.href }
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

/** The slash of the system a whole `path` is of. */
const slashOf = (path: string) => (/^(?:[a-z]:|\\)/i.test(path) ? '\\' : '/')

/** `path` from the folder `from` on, with its own system's slashes; undefined where it is not in that folder. */
function pathFrom(path: string, from: string): string | undefined {
  const { length } = relative(path, from)

  return length === path.length ? undefined : path.slice(path.length - length).replace(/\//g, slashOf(path))
}

/** The path of a file outside the project, on every row: from the home folder `home` after a `~`, else as given. */
export function pathOutside(path: string, home: string): string {
  const within = pathFrom(path, home)

  return within === undefined ? path : `~${slashOf(path)}${within}`
}

/**
 * A file's path in the heading of a new file's result in the folded view: from the project's folder `root`, with the
 * system's own slashes, as Claude Code shows it there (2.1.358, observed on Windows), else as every row has it
 * (`pathOutside`). Claude Code writes the `~` only where the path has the slashes and the case of `home`.
 */
export const pathShown = (path: string, root: string, home: string): string => pathFrom(path, root) ?? pathOutside(path, home)

/** A file a text names: its absolute path, with forward slashes, and its address, a link's only where the file does not run (`clickRuns`). */
export type FileAt = { path: string; href: string }

/** One part of a path as an address holds it: `(` and `)` too, which would end a link in Markdown, and `~`, a mark there. */
const encoded = (part: string) => encodeURIComponent(part).replace(/[!'()*~]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)

/**
 * The file `text` names, whatever its name, relative to the session's folder `cwd`, absolute, or from the home folder
 * `home` (`~/`). Undefined where `text` can name no file or a folder alone, the folder it starts from is not known, it
 * leads to a network folder or a device, or its address is longer than a link takes. Whether the file is there, the
 * lookup says, and whether a click would run it, `clickRuns`.
 */
export function fileAt(text: string, cwd: string, home: string): FileAt | undefined {
  const found = placeAt(text, cwd, home)
  return found === 'never' ? undefined : found
}

/**
 * `fileAt`, but `never` for a path no link may lead to: a network folder's, a device's, or one Windows may read as a file
 * that runs though no name is written so (`a.exe::$DATA`).
 */
export function placeAt(text: string, cwd: string, home: string): FileAt | 'never' | undefined {
  const slashed = text.replace(/\\/g, '/')

  if (NETWORK.test(slashed)) {
    return 'never'
  }

  // A folder, but one that opens as a program (`Tool.app/`), or a file's name with a slash after it.
  if (FOLDER.test(slashed)) {
    return mayRun(slashed.replace(/[/. ]+$/, '')) ? 'never' : undefined
  }

  // A control character, a line break among them, would break the row or the link that shows it.
  if (/\p{Cc}/u.test(text)) {
    return undefined
  }

  const from = slashed.startsWith('~/') ? home : cwd
  const drive = /^[A-Za-z]:(?=\/)/

  if (from === '' && !drive.test(slashed)) {
    return undefined
  }

  const root = drive.exec(cwd.replace(/\\/g, '/'))?.[0] ?? ''
  const whole = drive.test(slashed) ? slashed : slashed.startsWith('/') ? `${root}${slashed}` : `${from.replace(/\\/g, '/')}/${slashed.replace(/^~\//, '')}`

  // A share as the folder it starts from makes any path a network one.
  if (NETWORK.test(whole)) {
    return 'never'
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

  if (at !== '' && NOT_ON_WINDOWS.test(whole.slice(at.length))) {
    return mayRun(whole.slice(at.length)) ? 'never' : undefined
  }

  if (at !== '' && DEVICE.test(parts.at(-1) ?? '')) {
    return 'never'
  }

  try {
    const href = `file://${at === '' ? '' : `/${at}`}/${parts.map(encoded).join('/')}`
    return href.length > HREF_MAX ? undefined : { path: `${at}/${parts.join('/')}`, href }
  } catch {
    // A name with half a character (a lone surrogate) has no address.
    return undefined
  }
}
