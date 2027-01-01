// The world beneath the plugin for the status bar's, the background's, the palette's and the generated themes' tests
// (bar.test.tsx, overflow.test.tsx, background.test.tsx, palette.test.tsx, theme.test.tsx): what the engine answers the
// mod's reads and writes with, and
// the events it raises, each in the shape the engine sends.
import type { RenderNode, SessionContextBreakdown } from 'claude-code'
import { mock, type TestBody } from 'claude-code/testing'

export type On = Parameters<TestBody>[1]
export type Raise = Parameters<TestBody>[0]

/**
 * The limit of a test that takes over half the usual 5 seconds on a slow runner of GitHub's, with nothing in it done twice:
 * one that needs a drawing, a row or a colour for each of hundreds of cases. Such a runner was measured at 2.5 to 6 times
 * the owner's PC, and one runner at twice another's time for the same test (2026-12-28, Doofess/better-tui#82). The limit
 * is there to end a test that hangs, not to time one that works. A test under half of the usual limit keeps that one.
 */
export const LONG = { timeoutMs: 20_000 } as const

/** The tests' time: the demo figures' reset countdowns read 2h10m and 3d4h from here. */
export const NOW = 1_700_000_000_000
export const HOME = 'C:/Users/me'
export const CWD = 'C:/dev/claude-setup'
export const USER_SETTINGS = `${HOME}/.claude/settings.json`

/**
 * The tests fake a Windows PC's files, every one on drive C:, whatever system runs them. Off Windows the engine takes
 * `C:/Users/me/...` as relative, so it reaches a file hook after the working directory (d.ts `fs`: "a relative path is
 * under the session's working directory"), and it refuses a write to any path holding the drive, before a hook hears
 * of it (2.1.353 on Linux, observed: CI's ubuntu-latest run and WSL). So there the one folder the mod writes in, its
 * config folder, is named in the host's form (`ON_HOST`), and `faked` reads each path back as the drive path the test
 * holds.
 */
// The test file's own address, which the harness gives though the engine's types do not name it.
const ON_WINDOWS = /^file:\/\/\/[A-Za-z]:/.test((import.meta as { url?: string }).url ?? '')

/** The env that names the config folder `${HOME}/.claude` in the host's own form: on Windows none is needed. */
export const ON_HOST: Record<string, string> = ON_WINDOWS ? {} : { CLAUDE_CONFIG_DIR: `${HOME.slice(2)}/.claude` }

/** A path a file hook of the tests' is handed, as the test holds it: forward slashes, on drive C:. */
export const faked = (path: string) => {
  const slashed = path.replace(/\\/g, '/')

  if (/^[A-Za-z]:\//.test(slashed)) {
    return slashed
  }

  // A drive path the host took as relative (after the working directory), else a path in the host's own form.
  return /\/([A-Za-z]:\/.*)$/.exec(slashed)?.[1] ?? `C:${slashed}`
}

/**
 * The tests' terminal draws icons: BETTER_TUI_NERD_FONT at 1 says the font has the Nerd Font glyphs (#340), as no font
 * setting the mod reads is there. A test of the recognition itself sets it to '', no override.
 */
export const ICONS = { BETTER_TUI_NERD_FONT: '1' } as const

/**
 * VS Code's terminal with no Nerd Font: it names itself as TERM_PROGRAM vscode, as Cursor's and Devin Desktop's do
 * (background.test.tsx reads VS Code's font by the same name). On Windows, the operating system unless a test names
 * another, it draws the Symbol icons' variant for that terminal (Doofess/better-tui#36).
 */
export const IN_VSCODE = { BETTER_TUI_NERD_FONT: '0', TERM_PROGRAM: 'vscode' } as const

/**
 * The demo figures (an Opus session 1h33m in, its context at 11%, the plan windows at 23% and 41%, $1.23 spent),
 * as the engine hands them to a mod (2.1.346 d.ts: SessionUsage at its `$.session.usage()`,
 * SessionRateLimit's `kind`, `percentUsed` and ISO `resetsAt`; observed in turn.complete in agent-wiki
 * shared/notes/claude-code/2026-12-13-mod-statusbar-port-refresh-2.1.346.md, section 1).
 */
export const usage = (over: Record<string, unknown> = {}) => ({
  startedAt: NOW - 5_580_000,
  context: { tokens: 112_000, window: 1_000_000, percent: 11 },
  rateLimits: [
    { kind: 'five_hour', percentUsed: 23, resetsAt: new Date(NOW + (2 * 3600 + 10 * 60) * 1000).toISOString() },
    { kind: 'seven_day', percentUsed: 41, resetsAt: new Date(NOW + (3 * 86400 + 4 * 3600) * 1000).toISOString() },
  ],
  cost: { usd: 1.23 },
  ...over,
})

/**
 * The main conversation's prompt cache as the usage holds it (`promptCache`, d.ts 2.1.358 SessionPromptCache at 18052:
 * `isWarm`, `expiresAt` on `$.clock.now()`'s clock and absent when nothing is cached, `ttl`), `left` ms before it expires.
 * Observed on 2.1.357 (agent-wiki shared/notes/claude-code/2026-12-24-prompt-cache-lifetime-for-a-mod.md): once it has
 * expired `isWarm` is false and `expiresAt` stays where it was, with no event to say so; before a conversation's first
 * response, as after `/clear` and a resume, the usage has no `promptCache`.
 */
export const promptCache = (left: number, ttl: '5m' | '1h' = '1h') => ({ isWarm: left > 0, expiresAt: NOW + left, ttl })

/**
 * What a summary breakdown adds to the usage's `context` (d.ts 2.1.358 SessionContextBreakdown at 17193, its rows and
 * lists left empty): the auto-compact window as `rawMaxTokens` and `threshold`, where Claude Code compacts, as
 * `autoCompactThreshold`. With no threshold auto-compact is off, and the window is the model's whole one, its source
 * `auto` (observed: agent-wiki shared/notes/claude-code/
 * 2026-12-25-session-usage-breakdown-auto-compact-point-2.1.358.md, "Settled cases").
 */
export const breakdown = (window: number, threshold?: number): SessionContextBreakdown => ({
  categories: [],
  totalTokens: 112_003,
  maxTokens: window,
  rawMaxTokens: window,
  autocompactSource: threshold === undefined ? 'auto' : 'settings',
  percentage: Math.round((112_003 / window) * 100),
  gridRows: [],
  model: 'claude-opus-5-5',
  memoryFiles: [],
  mcpTools: [],
  agents: [],
  ...(threshold === undefined ? {} : { autoCompactThreshold: threshold }),
  isAutoCompactEnabled: threshold !== undefined,
  apiUsage: { input_tokens: 2, output_tokens: 5, cache_read_input_tokens: 111_000, cache_creation_input_tokens: 998 },
})

/** A working copy as `vcs.detect` answers (d.ts VcsWorkingCopy; the engine takes any credential out of `remote`). */
export const copy = (remote: string | null = 'https://github.com/Doofess/claude-setup.git', branch: string | null = 'main') => ({
  vcs: 'git',
  root: CWD,
  mainRoot: CWD,
  revision: '0123456789abcdef0123456789abcdef01234567',
  branch,
  defaultBranch: 'main',
  remote,
})

/**
 * WT_PROFILE_ID as Windows Terminal sets it, a profile's guid in braces (observed in a Terminal window on 2.1.346:
 * agent-wiki shared/notes/claude-code/2026-12-13-mod-bg-colour-sources-2.1.346.md, section 1).
 */
export const ID = '{3ad42e7b-e073-5f3e-ac57-1c259ffa86a8}'
export const LOCAL = `${HOME}/AppData/Local`
/** Terminal's Stable settings file (its path observed on this PC: the 2026-12-13 note above, section 2). */
export const STABLE = `${LOCAL}/Packages/Microsoft.WindowsTerminal_8wekyb3d8bbwe/LocalState/settings.json`

/** Terminal's settings.json, its profiles in the `list` and `defaults` form this PC's Terminal 1.25 writes. */
export const settings = (profile: object, more: object = {}) =>
  JSON.stringify({ profiles: { defaults: {}, list: [{ guid: '{0caa0dad-35be-5f56-a8ff-afceeeaa6101}', name: 'Command Prompt', background: '#123456' }, { guid: ID, name: 'PowerShell', ...profile }] }, ...more })

/**
 * Where the engine runs, as `$.session.info()` names it (2.1.352 d.ts SessionInfo at 17516, `platform?: 'macos' |
 * 'windows' | 'wsl' | 'linux' | 'unknown'` at 17549, "the engine always gives it"; `transcriptPath` the one field it
 * always has; engine 2.1.353). `platform` is read again at every call; unset, Windows, the system the tests' files are,
 * never the host's, as a system may have Symbol icons of its own. `isScreenReader` can change, and is to be read at each
 * use (d.ts 2.1.358 SessionInfo at 17580).
 */
export const runsOn = (on: On, platform: () => string = () => 'windows', isScreenReader: () => boolean = () => false) =>
  on('session.info', () => ({ value: { transcriptPath: '', platform: platform(), isScreenReader: isScreenReader() } }) as never)

/** The world beneath the plugin, each answer read again at every call, so a test can change it as it goes. */
export const engine = (
  on: On,
  options: {
    usage?: () => object
    /** The session's id; unset, one that stays. */
    session?: () => string
    model?: () => string
    label?: () => string | undefined
    /** The summary breakdown (`breakdown`), less its model and label; undefined, the answer holds none. */
    breakdown?: () => SessionContextBreakdown | undefined
    vcs?: () => object | null
    /**
     * Each file's JSON, or its text as a string; read again at every call, so a test may change or drop one. A write
     * lands here as its text, so a test reads back what the mod wrote.
     */
    files?: Record<string, object | string>
    env?: Record<string, string>
    /** Claude Code's settings, merged over their sources (d.ts 2.1.358 `$.settings.read` at 5290); unset, none. */
    settings?: () => object
    mode?: () => string | undefined
    /** Each file call as it reaches the files, `<event> <path>` (forward slashes): a test counts reads and writes. */
    calls?: string[]
    /** The operating system `$.session.info()` names (d.ts SessionInfo.platform); unset, windows. */
    platform?: () => string
    /** Whether Claude Code runs for a screen reader; unset, not. */
    isScreenReader?: () => boolean
    /**
     * What Windows answers when asked how scripts open: the lines its process prints, or undefined for one that ends
     * badly; `asked` gets each process's argv. Unset, no Windows folder is named, so nothing can be asked.
     */
    associations?: () => string | undefined | Promise<string | undefined>
    asked?: (readonly string[])[]
  } = {},
) => {
  const time = mock.clock(on, { now: NOW })
  mock.env(on, { USERPROFILE: HOME, ...ON_HOST, ...ICONS, ...(options.associations === undefined ? {} : { SystemRoot: 'C:\\WINDOWS' }), ...options.env })
  // A read of one key raises this too, and takes its value from the answer (d.ts 2.1.358, 5249).
  on('settings.read', () => ({ value: (options.settings?.() ?? {}) as never }))
  // A process run to its end (d.ts 2.1.358 `process.run` at 10774 and 11019, ProcessRunResult at 12901). No test starts one.
  on('process.run', async (_, e) => {
    options.asked?.push(e.argv)
    const stdout = await options.associations?.()

    return stdout === undefined
      ? { value: { exitCode: 1, stdout: '', stderr: 'refused', isStdoutTruncated: false, isStderrTruncated: false } }
      : { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  // d.ts SessionMeasureResult: `{ changed }`, echoed by core.
  on('session.measure', (_, e) => ({ changed: e.changed }))
  on('session.cwd', () => ({ value: CWD }))
  // d.ts 2.1.358 `$.session.id()` (3919): a string, another after /clear, /resume and /branch.
  on('session.id', () => ({ value: options.session?.() ?? 's1' }))
  on('session.root', () => ({ value: CWD }))
  on('session.model', () => ({ value: options.model?.() ?? 'claude-opus-5-5' }))
  // The display name comes with a summary breakdown (d.ts SessionContextBreakdown.modelLabel; observed as
  // `Haiku 5.5` in the 2026-12-14 note mod-statusline-redraw-text-chain, section 6).
  on('session.usage', (_, e) => {
    const figures = (options.usage ?? usage)() as { context: object }
    const label = options.label === undefined ? 'Opus' : options.label()
    const parts = options.breakdown === undefined ? breakdown(300_000, 267_000) : options.breakdown()

    if (e.breakdown === undefined || parts === undefined) {
      return { value: figures as never }
    }

    const named = { ...parts, model: options.model?.() ?? parts.model, ...(label === undefined ? {} : { modelLabel: label }) }
    return { value: { ...figures, context: { ...figures.context, breakdown: named } } as never }
  })
  runsOn(on, options.platform, options.isScreenReader)
  // The event's own result (d.ts VcsDetectResult: a VcsWorkingCopy, or null outside one). Its folders go back in the
  // form the engine asked in (`ON_WINDOWS`'s why): the engine holds `root` to be absolute on its own system and at or
  // above the folder it asked about.
  on('vcs.detect', async (_, e) => {
    const found = (await (options.vcs === undefined ? copy() : options.vcs())) as { root?: string; mainRoot?: string } | null
    const asked = e.path.replace(/\\/g, '/')
    const before = asked.endsWith(faked(asked)) ? asked.slice(0, asked.length - faked(asked).length) : ''
    const asAsked = (path?: string) => (path === undefined ? path : `${before}${path}`)
    return (found === null ? null : { ...found, root: asAsked(found.root), mainRoot: asAsked(found.mainRoot) }) as never
  })
  // The live permission mode (d.ts EngineState.mode, as settings spell it); unset, the host serves none.
  on('state.get', (_, e, next) => {
    const at = e as { plugin: string; key: string }
    return at.plugin === 'engine' && at.key === 'mode' && options.mode !== undefined ? { value: { value: options.mode(), version: 1 } as never } : next(e)
  })
  const files: Record<string, object | string> = options.files ?? { [USER_SETTINGS]: { effortLevel: 'high' } }
  const at = (event: string, path: string) => {
    const slashed = faked(path)
    options.calls?.push(`${event} ${slashed}`)
    return slashed
  }
  // A file the test does not hold is refused (d.ts OpEventResult `{ deny }`), so the call rejects here. Why not a throw:
  // a hook that throws is skipped and the host's own files answer in its place, which differ from one system to another.
  on('fs.read', (_, e) => {
    const file = files[at('fs.read', e.path)]

    if (file === undefined) {
      return { deny: 'ENOENT' }
    }

    return { value: typeof file === 'string' ? file : JSON.stringify(file) }
  })
  // A write (d.ts 2.1.348 `fs.write` at 10561: `{ path, text }`, `text` always) lands as the file's text, its folders
  // made as needed; with no `ifVersion` it answers nothing (the result `void | StoreSetResult` at 10918).
  on('fs.write', (_, e) => {
    files[at('fs.write', e.path)] = e.text
    return { value: undefined }
  })
  on('fs.exists', (_, e) => ({ value: files[at('fs.exists', e.path)] !== undefined }))
  // What a path leads to (d.ts 2.1.353 FsStat at 7808: `kind`, `size`, `mtimeMs`, `isLink`): a file the test holds, or a
  // folder one is under; rejects for any other (observed on 2.1.358, ENOENT: agent-wiki shared/notes/claude-code/
  // 2026-12-26-links-and-paths-drawing-2.1.358.md, Q6).
  on('fs.stat', (_, e) => {
    const path = at('fs.stat', e.path)
    const kind = files[path] !== undefined ? ('file' as const) : Object.keys(files).some(file => file.startsWith(`${path}/`)) ? ('dir' as const) : undefined
    return kind === undefined ? { deny: 'ENOENT' } : { value: { kind, size: 100, mtimeMs: 0, isLink: false } }
  })
  // A folder's entries (2.1.348 d.ts `fs.list` at 10922, FsEntry at 7641), from the files under it;
  // rejects where no file is under it, as for a folder that is not there.
  on('fs.list', (_, e) => {
    const dir = `${at('fs.list', e.path).replace(/\/$/, '')}/`
    const names = Object.keys(files).filter(path => path.startsWith(dir)).map(path => path.slice(dir.length))

    if (names.length === 0) {
      return { deny: 'ENOENT' }
    }

    const entry = (name: string) => ({ name, kind: names.includes(name) ? ('file' as const) : ('dir' as const), size: 100, mtimeMs: 0, isLink: false })
    return { value: [...new Set(names.map(name => name.split('/')[0] as string))].map(entry) }
  })
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    if (e.component === 'PromptHint') {
      // As on 2.1.310: the engine draws its own ` · ` between the hint and a hook's tail. With an empty hint the tail
      // comes right after the mode label's own ` · ` (2.1.358, read off the screens recorded for agent-wiki
      // shared/notes/claude-code/2026-12-25-hint-line-right-limit-2.1.358.md, default mode at 60 and 100 columns).
      const props = e.props as { hint: string; tail?: string }
      return <Text>{`engine ${[props.hint, props.tail ?? ''].filter(part => part !== '').join(' · ')}`}</Text>
    }

    if (e.component === 'StatusLine') {
      // The command's output, as the engine draws it.
      return <Text>{`engine ${(e.props as { text: string | null }).text ?? ''}`}</Text>
    }

    if (e.component === 'AssistantMessage') {
      // The Markdown Claude Code draws the reply from: what the hooks passed on.
      return <Text>{(e.props as { text: string }).text}</Text>
    }

    if (e.component === 'CommandOutput') {
      // Claude Code's own drawing, as `next` answers it (`isEngines`).
      return { type: 'engine', ref: 0 } as const
    }

    return <Text>engine</Text>
  })

  return time
}

/**
 * A new conversation in the same process, as `/clear`, `/resume` and `/branch` begin one (`next`): `session.load`
 * wraps a `classic.SessionStart` of source `clear`, `resume` or `fork`, with no `session.start`, and every value the
 * plugin wrote to the session state is emptied with no `state.set` to say so; the plugin's module, its hooks and its
 * timers go on (2.1.357 and 2.1.358, observed: agent-wiki shared/notes/claude-code/2026-12-24-clear-wipes-mod-state.md
 * and 2026-12-24-resume-branch-mod-state.md, "Order"; the shapes, d.ts 2.1.358 SessionLoadInput at 17672 and
 * SessionStartHookInput at 18455). Two facts of the second note, "Inside a classic.SessionStart hook": a read before
 * the SessionStart hook's `next(e)` can still show the old values, so they are emptied beneath it; and the usage is
 * the conversation's just left until `session.load`'s `next(e)` resolves, when `bound` makes it the new one's. Both were
 * observed at `/resume` and `/branch`; that `/clear` does the same is read from the d.ts, not observed.
 *
 * `begun` is the SessionStart alone, and `wipe` the emptying alone. `on` is the test's, called before the session
 * starts.
 *
 * An emptied value reads undefined at version 0 (the same note), as one never written (d.ts StateRead), and its next
 * write is version 1. The harness cannot drop a value it holds, so an emptied one is held here from then on, a write to
 * it kept to its `ifVersion` as the host keeps one (d.ts StateSetResult). A drawing mounted before is not drawn again
 * at such a write, as the harness does not see it: draw anew.
 */
export const conversations = (on: On) => {
  const written = new Set<string>()
  const emptied = new Map<string, { value: unknown; version: number }>()
  on('state.get', { plugin: 'better-tui' }, async (_, e, next) => {
    const own = emptied.get(e.key)
    return own === undefined ? next(e) : ({ value: own } as never)
  })
  on('state.set', { plugin: 'better-tui' }, async (_, e, next) => {
    const own = emptied.get(e.key)

    if (own === undefined) {
      written.add(e.key)
      return next(e)
    }

    if (e.ifVersion !== undefined && e.ifVersion !== own.version) {
      return { value: { isSet: false, version: own.version } } as never
    }

    emptied.set(e.key, { value: e.value, version: own.version + 1 })
    return { value: { isSet: true, version: own.version + 1 } } as never
  })

  const wipe = () => {
    for (const key of written) {
      emptied.set(key, { value: undefined, version: 0 })
    }
  }

  // No settings hook answers it: it settles with nothing of its own (d.ts ClassicResultOf).
  let swapping = false
  on('classic.SessionStart', () => {
    if (swapping) {
      swapping = false
      wipe()
    }

    return {}
  })

  const begun = ($: Raise, source: 'clear' | 'resume' | 'fork') => {
    swapping = true
    return $.classic.SessionStart({ source })
  }

  let swap = async () => {}
  // The engine answers `{ id }`, which the harness lets no test do (2.1.358: "returned neither { skip } nor the { id }
  // next() answered"), so the swap made is answered as a refused one: the plugin does not tell the two apart.
  on('session.load', async () => {
    await swap()
    return { skip: 'made by the test' }
  })

  return {
    wipe,
    begun,
    next: ($: Raise, source: 'clear' | 'resume' | 'fork', bound = () => {}) => {
      swap = async () => {
        await begun($, source)
        bound()
      }
      // `{ id }` resumes, `{ messages: [] }` clears, `{ messages }` branches (d.ts SessionLoadInput).
      return $.session.load(source === 'resume' ? { id: 'next' } : { messages: source === 'clear' ? [] : [{ role: 'user', text: 'hello', toolUses: [] }] })
    },
  }
}

export const start = ($: Raise) => $.session.start({ cwd: CWD, surface: 'terminal', isInteractive: true } as never)

/**
 * The welcome logo drawn, as the engine asks for it (d.ts 2.1.353 `Welcome` at 15771, engine 2.1.353): `model` is "The
 * model of the session ... with its effort where the logo names one. Empty at start-up until the session's model is
 * known" (15776 to 15781), `isLive` false in a copy of the header (15794), `requestId` "site:welcome" in the session's
 * own (15751). The text in the shape a probe logged it on 2.1.346 (agent-wiki
 * shared/notes/claude-code/2026-12-14-mod-statusline-redraw-text-chain-2.1.346.md: `"model":"Haiku 5.5 with low
 * effort"`) and the owner's capture of 2026-12-20 showed it on 2.1.353 (`Fable 5.2 with medium effort`: agent-wiki
 * shared/notes/claude-code/2026-12-20-fable-effort-welcome-vs-bar-2.1.353.md, section 2). Then a moment passes on the
 * engine's clock (`time`, `engine`'s), so what the mod does once the draw has ended runs.
 */
export const welcome = async ($: Raise, time: ReturnType<typeof engine>, model: string, props: object = {}) => {
  const ui = await $.ui.mount({
    plugin: 'better-tui',
    surface: 'terminal',
    component: 'Welcome',
    requestId: 'site:welcome',
    props: { version: '2.1.353', model, plan: 'Claude Ultra', cwd: CWD, agent: null, isLive: true, ...props },
  } as never)
  await ui.unmount()
  await time.advance(1)
}

/**
 * The session started and its welcome logo drawn, as an interactive session draws it as it starts: the logo's model line
 * `model`, by default Opus at high effort, the level the bar shows before any request (#472).
 */
export const opened = async ($: Raise, time: ReturnType<typeof engine>, model = 'Opus 5.5 with high effort') => {
  await start($)
  await welcome($, time, model)
}

/**
 * Usage moved, as the engine says it (d.ts SessionMeasureInput: the figures `$.session.usage()` answers, less
 * `startedAt`, and the units that moved; observed with `changed: ["context","rateLimits","cost"]` on a first request,
 * agent-wiki shared/notes/claude-code/2026-12-14-mod-statusline-redraw-text-chain-2.1.346.md, section 1).
 */
export const measure = ($: Raise, figures: { context: object; rateLimits: object[]; cost?: object } = usage()) =>
  $.session.measure({ context: figures.context, rateLimits: figures.rateLimits, ...(figures.cost ? { cost: figures.cost } : {}), changed: ['context', 'rateLimits', 'cost'] } as never)

/** The band above the prompt as the engine asks for the plugin's own row of it (d.ts 2.1.353 AbovePrompt at 15968). */
export const BAND = (props: object = {}, extra: object = {}) =>
  ({
    plugin: 'better-tui',
    surface: 'terminal',
    component: 'AbovePrompt',
    requestId: 'site:above-prompt',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 15, bodyColumns: 115, scroll: { offset: 0, bodyRows: 15 }, view: {}, ...props },
    viewport: { columns: 120, rows: 30 },
    ...extra,
  }) as const

/**
 * The terminal shows links, or does not: the test link laid out as Claude Code draws it there, its label alone, one cell,
 * or the label with its address after it, 44 (2.1.358, observed: agent-wiki shared/notes/claude-code/
 * 2026-12-26-mod-detects-hyperlink-support-2.1.358.md, runs a to f; its zero-height host reports `rows: 0`).
 */
export const laidOut = async ($: Raise, columns: number) => {
  const band = await $.ui.mount(BAND())
  await band.resize({ columns, rows: 0 })
  await band.unmount()
}

/**
 * One block of a reply as the engine asks for it (d.ts 2.1.358 AssistantMessage at 15315: `text`, `isFirstOfReply`,
 * `isSummary` on a summary alone, and `onScreen`, null while drawn outside the viewport).
 */
export const REPLY = (text: string, props: object = {}, extra: object = {}) =>
  ({
    plugin: 'better-tui',
    surface: 'terminal',
    component: 'AssistantMessage',
    requestId: 'r1',
    props: { text, isFirstOfReply: true, onScreen: null, ...props },
    viewport: { columns: 120, rows: 30 },
    ...extra,
  }) as const

/**
 * A block Claude Code draws the whole of, from the Markdown the mod hands on: a summary. Of any other reply the mod draws the
 * paragraphs, headings, lists, quotes and short tables that hold a name itself (drawn.test.tsx).
 */
export const WHOLE_REPLY = (text: string, extra: object = {}) => REPLY(text, { isSummary: true }, extra)

/** The status line as the engine asks for it (d.ts StatusLine; `text` null with no command or an empty one, observed). */
export const STATUS = (columns: number, text: string | null = null) =>
  ({
    plugin: 'better-tui',
    surface: 'terminal',
    component: 'StatusLine',
    requestId: 'status',
    props: { text, isManaged: false, isWorking: false, maxRows: 5, columns },
  }) as const

/**
 * One status line for a sweep over the widths, and its line at each: a mounted one is drawn again with its new `columns`,
 * as the engine does when its props change (d.ts 2.1.358 `redraw` at 25424, StatusLine's `columns` at 15909), and none is
 * mounted anew.
 */
export const resized = async ($: Raise) => {
  const ui = await $.ui.mount(STATUS(200))
  return {
    lineAt: async (columns: number) => {
      await ui.redraw(STATUS(columns).props)
      return (await ui.find({ type: 'Text' }))?.text ?? ''
    },
    unmount: () => ui.unmount(),
  }
}

/** The hint line as the engine asks for it (d.ts PromptHint), in a window `columns` wide. */
export const HINT_ROW = (hint: string, columns: number, extra: object = {}) =>
  ({
    plugin: 'better-tui',
    surface: 'terminal',
    component: 'PromptHint',
    requestId: 'h1',
    props: { isDraft: false, isWorking: false, hint },
    viewport: { columns, rows: 30 },
    ...extra,
  }) as const

/**
 * Claude Code's theme setting `value`, as `$.config.list()` gives its `/config` row (d.ts 2.1.352 ConfigRow at 2760; the
 * row observed on 2.1.346, its value the setting as written: agent-wiki
 * shared/notes/claude-code/2026-12-13-mod-bg-colour-sources-2.1.346.md, section 4). `value` is read again at every call.
 */
export const themeSetting = (on: On, value: () => string) =>
  on('config.list', () => ({
    value: [
      {
        key: 'theme',
        label: 'Theme',
        kind: 'choice' as const,
        value: value(),
        options: ['auto', 'dark', 'light', 'light-daltonized', 'dark-daltonized', 'light-ansi', 'dark-ansi'],
        provider: { plugin: 'engine' },
        isLocked: false,
      },
    ] as never,
  }))

/** How the theme mismatch hint starts (#415): it names the mod. */
export const HINT_START = 'better-tui: This terminal is '

/**
 * The theme mismatch hint as the status line draws it, a row of its own (#415): its text and colour, or undefined
 * where it draws none. The status line as the engine asks for it (`STATUS`), with `maxRows` as given.
 */
export const themeHint = async ($: Raise, maxRows = 5) => {
  const ui = await $.ui.mount({ ...STATUS(200), props: { ...STATUS(200).props, maxRows } })
  const row = (await ui.findAll({ type: 'Text' })).find(t => t.text.startsWith(HINT_START))
  await ui.unmount()
  return row === undefined ? undefined : { text: row.text, color: row.props.color }
}

/**
 * The notice of a background task as a conversation keeps it, by the id `uuid` its row is drawn by, before that row is drawn:
 * the main one's a prompt, an agent's an attachment with the agent's id (d.ts 2.1.358 SessionAppendInput at 16873; both
 * observed in the live probe of agent-wiki shared/notes/claude-code/
 * 2027-01-01-how-claude-code-draws-question-answers-and-task-notices-2.1.358.md, section C; the attachment's door:
 * 2026-12-14-prompt-typed-over-running-turn.md there, item 2).
 */
export const noticeKept = ($: Raise, uuid: string, agentId?: string) => {
  const content = [{ type: 'text', text: '<task-notification>\n<task-id>b1</task-id>\n</task-notification>' }]

  return $.session.append({
    ...(agentId === undefined
      ? { message: { type: 'user', role: 'user', content }, door: 'prompt', origin: { kind: 'task-notification' } }
      : { message: { type: 'attachment', name: 'queued_command', role: 'user', isMeta: true, content }, door: 'delivery', origin: { kind: 'engine' }, agentId }),
    uuid,
  } as never)
}

/** What an element of a drawn tree holds; nothing where the node is a string, or none. */
export const childrenOf = (node: RenderNode | undefined): RenderNode[] => (typeof node === 'object' && 'children' in node ? ((node.children ?? []) as RenderNode[]) : [])
export const propsOf = (node: RenderNode | undefined) => (node as { props?: Record<string, unknown> } | undefined)?.props ?? {}

/**
 * Whether a node is Claude Code's own drawing of what it asked for: "{ type: "engine", ref } is core's own drawing" (d.ts 2.1.358
 * at 7108; observed for a reply: agent-wiki shared/notes/claude-code/2026-12-26-mod-detects-hyperlink-support-2.1.358.md).
 */
const isEngines = (node: RenderNode | undefined): boolean => typeof node === 'object' && node.type === 'engine'

/** The text a node draws, a link's its label, and `engine` for a drawing of Claude Code's own. */
export const textOf = (node: RenderNode | undefined): string =>
  typeof node === 'string' ? node : isEngines(node) ? 'engine' : `${propsOf(node).label ?? ''}${childrenOf(node).map(textOf).join('')}`

/** The nodes of a tree as Claude Code counts them: each element and each string (2.1.358, observed: a mounted tree of 20,000 is drawn, one of 20,001 refused). */
export const nodesOf = (node: RenderNode): number => 1 + childrenOf(node).reduce((sum, child) => sum + nodesOf(child), 0)

/** Each Nerd Font icon (a private-use code point) as one space, to read a line without the font. */
export const plain = (text: string | undefined) => (text ?? '').replace(/[\u{E000}-\u{F8FF}\u{F0000}-\u{FFFFD}]/gu, ' ')
