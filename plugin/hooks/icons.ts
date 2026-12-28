/**
 * The icons the mod draws, in one set the whole plugin shares (Doofess/better-tui#28): the session chooses its set
 * once (register.tsx's `drawnIcons`), and each place asks it for its icon and for the cells after it (`iconAt`), so no
 * place looks at the font, the operating system or the terminal. A set is data: a new place is a `Site` with its icon in
 * each set, and a new environment a set of its own, spread from the Symbol icons, with its own symbols and gaps.
 */

import type { Role } from './colour'

/** A tool row, by the kind of its tool: `tool` is any other. A web fetch and a web search are two, as a set may part them. */
export type ToolSite = 'shell' | 'edit' | 'write' | 'read' | 'search' | 'skill' | 'question' | 'webFetch' | 'webSearch' | 'mcp' | 'tool'

/**
 * A place that draws an icon: a card's head, a tool row, an agent row's head, the permission mode's shield on the hint
 * line, a link in a reply to the web or to a file, a piece of the status bar (its model's and its effort's icons are the
 * agent row's too).
 */
export type Site = 'prompt' | 'command' | ToolSite | 'agent' | 'shield' | 'web' | 'file' | 'github' | 'gitlab' | 'git' | 'branch' | 'model' | 'effort' | 'ctx' | 'cache' | '5h' | '7d' | 'time'

/**
 * What a set has at a place: an icon, or a word label where no icon can be drawn safely (`Branch →`). It takes the
 * place's own colour, or the role in `ink` where the set gives it another.
 */
type Mark = string | { icon: string; ink: Role } | { word: string; ink?: Role }

/** A set: its mark at each place, and the cells after a mark (`gap`), but at the places `gaps` names. */
type Icons = { marks: Record<Site, Mark>; gap: number; gaps?: Partial<Record<Site, number>> }

/** The cards' heads stand two cells off their icon; every other icon one (a non-Mono Nerd Font draws it wider than a cell). */
const CARD_GAPS = { prompt: 2, command: 2 } as const

/** The Nerd Font icons, where a Nerd Font is recognised (font.ts). */
const NERD: Icons = {
  marks: {
    prompt: '\u{F007}',
    command: '\u{F120}',
    shell: '\u{F120}',
    edit: '\u{F040}',
    write: '\u{F15C}',
    read: '\u{F0F6}',
    search: '\u{F002}',
    skill: '\u{F0E7}',
    question: '\u{F059}',
    webFetch: '\u{F0AC}',
    webSearch: '\u{F0AC}',
    mcp: '\u{F1E6}',
    tool: '\u{F111}',
    agent: '\u{F0C0}',
    shield: '\u{F0BC5}', // md-shield_key_outline
    web: '\u{F08E}', // fa-external-link
    file: '\u{F15C}',
    github: '\u{F09B}',
    gitlab: '\u{F296}',
    git: '\u{F1D3}',
    branch: '\u{E0A0}', // Powerline's branch
    model: '\u{F06A9}', // md-robot
    effort: '\u{F0E7}', // fa-flash, not U+26A1, which draws as a colour emoji
    ctx: '\u{F1C0}',
    cache: '\u{F01E}', // fa-repeat, the Symbol icon's shape (Doofess/better-tui#30)
    '5h': '\u{F017}',
    '7d': '\u{F073}',
    time: '\u{F0150}', // md-clock-outline, since fa-clock-o is the 5-hour window's
  },
  gap: 1,
  gaps: CARD_GAPS,
}

/** The one repo symbol, whatever the host, in the text colour (Doofess/claude-setup#414, the owner's Q2). */
const REPO: Mark = { icon: '\u26B7', ink: 'text' } // ⚷

/**
 * The Symbol icons (Doofess/claude-setup#414, Doofess/better-tui#28), where no Nerd Font is recognised: plain Unicode
 * any font shows, the owner's picks. Each, in the variants below too, is one code point, one cell in Claude Code's width
 * count (but `VSCODE_WINDOWS`'s ☰ and ☷, two), with no Emoji property (bar.test.tsx holds every one drawn to that).
 */
const SYMBOLS: Icons = {
  marks: {
    prompt: '\u25B2', // ▲
    command: '\u2318', // ⌘
    shell: '\u276F', // ❯
    edit: '\u270E', // ✎
    write: '\u2193', // ↓
    read: '\u2338', // ⌸
    search: '\u2315', // ⌕
    skill: '\u2605', // ★
    question: '?',
    webFetch: '\u2295', // ⊕
    webSearch: '\u2295', // ⊕
    mcp: '\u23DA', // ⏚
    tool: '\u263C', // ☼
    agent: '\u2B22', // ⬢
    shield: '\u26CA', // ⛊
    web: '\u279A', // ➚, not ↗, which has the Emoji property, nor ⬈, which reads as a slash (Doofess/better-tui#65, Q148)
    file: '\u25A4', // ▤
    github: REPO,
    gitlab: REPO,
    git: REPO,
    branch: '\u260D', // ☍, heavier than the ⑂ before it, which read under 4.5:1 on a light background (Doofess/better-tui#22)
    model: '\u273B', // ✻
    effort: '\u21AF', // ↯
    ctx: '\u2261', // ≡
    cache: '\u21BB', // ↻ (Doofess/better-tui#30, the owner's Q137)
    '5h': '\u25F7', // ◷
    '7d': '\u25A6', // ▦
    time: '\u25F4', // ◴, not the 5-hour window's ◷
  },
  gap: 1,
  gaps: CARD_GAPS,
}

/** The repo's word label, in the text colour as its symbol is. */
const REPO_WORD: Mark = { word: 'Repo', ink: 'text' }

/**
 * The Symbol icons with word labels for the repo and the branch, `Repo → owner/name │ Branch → main`
 * (Doofess/claude-setup#466): drawn on any system after a hot reload, until the environment's own set is found
 * (register.tsx's `drawnIcons`).
 */
const WORDS: Icons = {
  ...SYMBOLS,
  marks: { ...SYMBOLS.marks, github: REPO_WORD, gitlab: REPO_WORD, git: REPO_WORD, branch: { word: 'Branch' } },
}

/**
 * Linux's Symbol icons (Doofess/better-tui#35, the owner's picks): the word labels, as no symbol for the repo and the
 * branch is safe in its fonts, and two cells after every mark, as a symbol the terminal takes from a wider font runs
 * into the cell after it (agent-wiki better-tui/2026-12-23-symbol-fonts-macos-ubuntu.md, its third run).
 */
const LINUX: Icons = {
  marks: {
    ...WORDS.marks,
    mcp: '\u21C4', // ⇄
    agent: '\u25C6', // ◆
    shield: '\u265C', // ♜
  },
  gap: 2,
}

/**
 * The Symbol icons in VS Code's terminal on Windows, which Cursor and Devin Desktop share (Doofess/better-tui#36): the
 * owner's stand-ins for the symbols it squeezes into one cell, and two cells after each, as a symbol it does not
 * squeeze may spill past its cell. Claude Code counts ☰ and ☷ as two cells (bar.ts's `cellsOf`) where the terminal draws
 * one, which leaves a blank cell of its own, so one space after them makes the two (the owner's Q84).
 */
const VSCODE_WINDOWS: Icons = {
  marks: {
    ...SYMBOLS.marks,
    command: '\u2756', // ❖
    read: '\u2630', // ☰
    webFetch: '\u03A6', // Φ
    webSearch: '\u2315', // ⌕, a file search's too, the owner's choice
    agent: '\u2617', // ☗, not the diamond U+2666, which has the Emoji property
    '5h': '\u29D7', // ⧗
    '7d': '\u2637', // ☷
    time: '\u2707', // ✇
  },
  gap: 2,
  gaps: { read: 1, '7d': 1 },
}

const SETS = { nerd: NERD, symbols: SYMBOLS, words: WORDS, linux: LINUX, vscodeWindows: VSCODE_WINDOWS }

/**
 * The sets by name: the Nerd Font icons, the Symbol icons, those with word labels for the repo and the branch, and the
 * two variants, Linux's and that of VS Code's terminal on Windows.
 */
export type IconSet = keyof typeof SETS

/** A set of Symbol icons: what the environment draws where no Nerd Font is recognised. */
export type SymbolSet = Exclude<IconSet, 'nerd'>

/**
 * What `set` draws at `site`: `text`, an icon or a word label's word; `after`, what stands between it and what it
 * marks, the set's cells, behind a word label's arrow; and `ink`, its colour where that is not the site's own.
 */
export function iconAt(set: IconSet, site: Site): { text: string; after: string; isWord: boolean; ink?: Role } {
  const { marks, gap, gaps }: Icons = SETS[set]
  const mark = marks[site]
  const cells = ' '.repeat(gaps?.[site] ?? gap)

  if (typeof mark === 'string') {
    return { text: mark, after: cells, isWord: false }
  }

  return 'word' in mark ? { text: mark.word, after: ` →${cells}`, isWord: true, ink: mark.ink } : { text: mark.icon, after: cells, isWord: false, ink: mark.ink }
}

/**
 * What `set` draws of a repo in its shortest form, with no name: its host's Nerd Font icon alone, or, in the sets with one
 * mark for every host, the word `Git` (the owner, 2026-12-28, Doofess/better-tui#76). The two take the host's colour alike,
 * as the word says no host by itself (the owner, 2026-12-28, Doofess/better-tui#79).
 */
export function repoAlone(set: IconSet, site: 'github' | 'gitlab' | 'git'): string {
  return set === 'nerd' ? iconAt(set, site).text : 'Git'
}

/** What `set` draws at `site` in front of a text of one colour: its mark and the cells after it. */
export function iconText(set: IconSet, site: Site): string {
  const { text, after } = iconAt(set, site)
  return `${text}${after}`
}

/** Every text `iconText` has, in any set. */
export const iconTexts = (): string[] =>
  (Object.keys(SETS) as IconSet[]).flatMap(set => (Object.keys(SETS[set].marks) as Site[]).map(site => iconText(set, site)))

/**
 * What `set` draws at `site` in front of a link's text, in its label: its icon and the cells after it as U+00A0, so that
 * no line ends between the icon and the text (2.1.358, observed: agent-wiki shared/notes/claude-code/
 * 2026-12-27-link-colour-redraw-labels-streaming-2.1.358.md, Q3).
 */
export function labelIcon(set: IconSet, site: 'web' | 'file'): string {
  return iconText(set, site).replaceAll(' ', '\u00A0')
}
