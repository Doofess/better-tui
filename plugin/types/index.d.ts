/**
 * The composer prompts prompt.submit saw, oldest first, the last 200: each one's number (counting from the
 * conversation's first), its key (its length and a hash of its text, never the text), when it came (ms since the epoch) and, once its
 * row was appended, that row's uuid (`row`, its `ui.render` `requestId`). `mid` marks one typed over a running turn
 * (prompt.submit's `turnId` set), which is delivered into that turn as a `queued_command` attachment.
 */
export type PromptTimes = { seq: number; key: string; at: number; row?: string; mid?: true }[]

/**
 * One finished main-loop turn: its number (counting from the session's first, on through a new conversation in the same
 * process), how long it ran and when it ended (ms since the epoch).
 */
export type TurnRecord = { seq: number; durationMs: number; endedAt: number }

/** A plan window as last reported: its use in percent and when it resets (ms since the epoch), when it said. */
export type PlanWindow = { percent: number; resetsAt?: number }

/**
 * The main conversation's prompt cache as Claude Code gives it: when it expires (ms since the epoch), how long it lives
 * after a request (ms), and whether it is still warm.
 */
export type PromptCache = { expiresAt: number; ttl: number; isWarm: boolean }

/**
 * What the status bar shows, gathered on events and each minute: the repo (host kind and owner/name), what the PR badge's
 * number goes after in its link, by the badge's mark (`#` or `!`; none where its repo is not known), the branch
 * (or a detached commit's short sha), the model (id and display name), the effort (`stepped` once a request or `/effort`
 * said it; before that the welcome logo's, `welcome`, for the model it was said for, and none until the logo names
 * one), the context (`tokens` of `window`; `limit` the tokens its meter is full at), the prompt cache (none where nothing
 * is cached), the plan windows as last reported, the cost in dollars, when the session began and when these were
 * gathered (ms).
 */
export type BarData = {
  repo?: { kind: 'github' | 'gitlab' | 'other'; path: string }
  badgeLinks?: Record<string, string>
  branch?: string
  model?: { id: string; label: string }
  effort?: string
  stepped?: boolean
  /** What the session's live welcome logo said before any request: the model id then, and its effort (none: it named none). */
  welcome?: { model: string; effort?: string }
  tokens: number
  window: number
  limit: number
  /** The limit Claude Code last said for each model this session has run, by the model's id; one the mod worked out is not here. */
  limitByModel?: Record<string, number>
  cache?: PromptCache
  plans: { five_hour?: PlanWindow; seven_day?: PlanWindow }
  cost?: number
  startedAt?: number
  now: number
}

declare module 'claude-code' {
  interface PluginState {
    /**
     * Claude Code empties every one of these as `/clear`, `/resume` or `/branch` begins a new conversation in the same
     * process (2.1.358). `background`, `footer`, `links`, `themeKind`, `editors`, `gitlabHost` and `bar` are written
     * again then, the bar with the new conversation's figures; the rest start over.
     */
    'better-tui': {
      promptTimes: PromptTimes
      /**
       * The terminal background (`#rrggbb`) every colour the mod draws is worked out from: found at the session's start
       * and again when Windows Terminal's settings change; the dark reference, #0C0C0C, until then.
       */
      background: string
      /** The status bar's figures, which its line and the hint line both draw from; null until first gathered. */
      bar: BarData | null
      /**
       * The status line as its last draw found it: the footer's width and whether a status line command printed (the
       * bar then steps aside); the hint line lays out at that width and draws no pieces while it printed. Null until
       * the status line is first drawn.
       */
      footer: { columns: number; aside: boolean } | null
      /** Bumped when an agent record changes and each second while a subagent runs, so Agent rows redraw. */
      agentTick: number
      /** Bumped when a finished agent's record changes (a resume, its end): finished Agent rows redraw on it alone. */
      agentChange: number
      /**
       * Bumped when the font is found after rows drew words for want of it (after a hot reload, as a draw reads no
       * file): those rows redraw with the icons it has.
       */
      fontFound: number
      /**
       * Whether the terminal shows links, as Claude Code last drew the test link (testlink.tsx); false until it has, so
       * an address stays in sight.
       */
      links: boolean
      /**
       * Bumped when a lookup says other than rows were drawn by, as a draw reads no file: a file is there (a resumed
       * conversation's) or gone. Those rows redraw, with their links or without.
       */
      filesChanged: number
      /**
       * The kind of the theme Claude Code draws, by which a link takes the blue its own links have: read at the session's
       * start and after `/theme`; null where it is not known, `auto` among them, which follows the terminal's background.
       */
      themeKind: 'dark' | 'light' | null
      /**
       * The endings of the scripts (`.js`, `.ps1`) that open in an editor on this Windows PC, whose files are links, as
       * Windows said when a row or a reply first named a script; null until then, and on any other system.
       */
      editors: string[] | null
      /**
       * The host of the session's own GitLab remote, whose issues and merge requests get a short address beside
       * gitlab.com's; null until the remote is read, and where it is no GitLab one.
       */
      gitlabHost: string | null
      /** The main loop's finished turns, oldest first, the last 200: what the turn-end line draws. */
      turns: TurnRecord[]
      /** The ids of the background shells that run now, so the turn-end lines redraw as one starts or ends. */
      runningShells: string[]
      /**
       * The theme mismatch hint the status line draws above the bar (#415): its text and until when (ms since the
       * epoch); null where the session's start found no mismatch, and once that time is past.
       */
      themeHint: { text: string; until: number } | null
    }
  }
}
