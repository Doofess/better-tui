/**
 * The colour module: every colour the better-tui mod draws, worked out from the terminal background, but for a web link's, which
 * is the blue of Claude Code's own links (`LINK_BLUE`).
 *
 * Every colour starts as a reference colour (REFERENCE_COLOURS, Claude Code's dark theme, or one of the mod's own as
 * it is on REFERENCE) and is moved to the background by colour correction (`correct`, #355). A tool row's names, a
 * diff's fills and code have one picked on a light background too, and each a rule of its own (`nameInk`, `diffInk`,
 * `codeInk`). In colour correction the colour becomes an OKLCH offset from REFERENCE (Björn Ottosson's OKLab, in polar
 * form): a lightness step away from it and a chroma and hue held, but for the orange family on a light background
 * (below). On the background, a dark one (`kindOf`: below lightness 0.5, or where even black cannot read at READABLE) takes the step upwards, a light one downwards, each
 * scaled to the room between the background and white or black. Then the colour's contrast with the background (WCAG
 * 2's ratio) is held between READABLE and the contrast it has on REFERENCE (a colour below READABLE there, which no
 * word is drawn in, keeps that contrast), by a search along lightness alone, so the hue stays put; where a colour falls
 * outside sRGB only its chroma gives way. On a dark background a word's colour then rises to the contrast it has on
 * REFERENCE, so it stands out as it does there, but a hue only while it keeps KEPT_CHROMA of its chroma (`error`
 * KEPT_CHROMA_ERROR), so none turns white, and a grey only while it keeps KEPT_FROM_WHITE of its distance from white,
 * so dimmed text stays dim (Doofess/better-tui#59, the owner's Q131 and Q140). On a light background a hue's word takes
 * the lowest contrast at or above WORD and its mark (`claudeMark`: an icon, a card border) the lowest at or above
 * READABLE, the lightness nearest the background, where the most chroma fits (Doofess/claude-setup#321, the owner's
 * Q74). The orange family (ORANGE_FAMILY, Doofess/claude-setup#385: Claude
 * orange's words and marks, and the theme keys drawn from `claude`) is the one whose hue and chroma change: on a light
 * background it takes those of Anthropic's orange, #d97757 (`orangeFamilyOn`, #397), Claude orange at READABLE and
 * its shimmer at WORD. On REFERENCE every colour is its reference colour, a mark its word's, and `dim`
 * the grey Claude Code's dimColor draws, the dark theme's `inactive`, which the mod draws instead (Q76). An agent
 * colour's chip (#348), the block its agent's name is drawn on in black, is no background's: the conversation's chip
 * for that colour, the dark theme's `<colour>_FOR_SUBAGENTS_ONLY`, lightened by lightness only where black would read
 * on it below READABLE (none does), the same on every background (#395, the owner's, revising Q158); the agent colour
 * has no other (Q160).
 *
 * Building a palette converts colours; asking again for the one built converts nothing, and a draw reads the one
 * the hooks module built when it found the background. `conversions` counts each conversion, so a test can see it.
 */
import type { CodeKind as AnyCodeKind } from './highlighting'

/**
 * The background today's colours were drawn on, Windows Terminal's Campbell: the mod draws on it until it finds the
 * terminal's (background.ts), and the fallback for a dark or unknown Claude Code theme.
 */
export const REFERENCE = '#0C0C0C'

/**
 * The reference colours: every key of Claude Code's dark theme as it draws on 2.1.352, on REFERENCE, measured by
 * drawing each one (no API returns a theme's colours; agent-wiki
 * shared/notes/claude-code/2026-12-16-mod-colour-reach-dark-table-2.1.348.md, and for the five 2.1.352 changed,
 * shared/notes/claude-code/2026-12-18-dark-table-2.1.352.md). Every colour the mod draws starts here
 * but the few that are the mod's own (MOD_OWN, TRACKS) or picked by hand (FILLS, CODE, NAMES). Its four diff fills
 * are Claude Code's own diff's, through the generated themes, not the mod's (`diffInk`). Measured again after each
 * Claude Code update.
 */
export const REFERENCE_COLOURS = {
  text: '#ffffff',
  inverseText: '#000000',
  inactive: '#a8a8a8',
  inactiveShimmer: '#c1c1c1',
  subtle: '#505050',
  suggestion: '#b1b9f9',
  remember: '#b1b9f9',
  permission: '#b1b9f9',
  permissionShimmer: '#cfd7ff',
  claude: '#d77757',
  claudeShimmer: '#eb9f7f',
  success: '#4eba65',
  error: '#ff6b80',
  warning: '#ffc107',
  warningShimmer: '#ffdf39',
  merged: '#af87ff',
  promptBorder: '#888888',
  promptBorderShimmer: '#a6a6a6',
  planMode: '#48968c',
  autoAccept: '#af87ff',
  bashBorder: '#fd5db1',
  ide: '#4c8ad1',
  fastMode: '#ff7814',
  fastModeShimmer: '#ffa546',
  effortUltra: '#af87ff',
  rainbow_red: '#eb5f57',
  rainbow_red_shimmer: '#fa9b93',
  rainbow_orange: '#f58b57',
  rainbow_orange_shimmer: '#ffb989',
  rainbow_yellow: '#fac35f',
  rainbow_yellow_shimmer: '#ffe19b',
  rainbow_green: '#91c882',
  rainbow_green_shimmer: '#b9e6b4',
  rainbow_blue: '#82aadc',
  rainbow_blue_shimmer: '#b4cdf0',
  rainbow_indigo: '#9b82c8',
  rainbow_indigo_shimmer: '#c3b4e6',
  rainbow_violet: '#c882b4',
  rainbow_violet_shimmer: '#e6b4d2',
  diffAdded: '#184c19',
  diffRemoved: '#7a2936',
  diffAddedDimmed: '#47584a',
  diffRemovedDimmed: '#69484d',
  diffAddedWord: '#147d19',
  diffRemovedWord: '#a53c4b',
  userMessageBackground: '#323232',
  userMessageBackgroundHover: '#3d3d3d',
  bashMessageBackgroundColor: '#323232',
  memoryBackgroundColor: '#374146',
  selectionBg: '#194c7f',
  composerSidebarBackground: '#262626',
  rate_limit_fill: '#b1b9f9',
  rate_limit_empty: '#505370',
  briefLabelYou: '#7ab4e8',
  briefLabelClaude: '#d77757',
  autoAcceptShimmer: '#d0b4ff',
  clawd_body: '#d77757',
  clawd_background: '#000000',
  professionalBlue: '#6a9bcc',
  chromeYellow: '#fbbc04',
  red_FOR_SUBAGENTS_ONLY: '#f04747',
  blue_FOR_SUBAGENTS_ONLY: '#6a9bcc',
  green_FOR_SUBAGENTS_ONLY: '#16a34a',
  yellow_FOR_SUBAGENTS_ONLY: '#ca8a04',
  purple_FOR_SUBAGENTS_ONLY: '#857fbd',
  orange_FOR_SUBAGENTS_ONLY: '#d97757',
  pink_FOR_SUBAGENTS_ONLY: '#c7668a',
  cyan_FOR_SUBAGENTS_ONLY: '#0891b2',
} as const satisfies Record<string, string>

/** A key of the dark theme: a reference colour's name, as a Claude Code theme names it. */
export type ReferenceKey = keyof typeof REFERENCE_COLOURS

/**
 * The background-tasks pill's words at rest, as Claude Code draws them (#420): the dark theme's `background` key,
 * #00CCCC (observed on 2.1.353, agent-wiki shared/notes/claude-code/2026-12-19-pill-colour-background-key-2.1.353.md;
 * its rgb(0,204,204) is in that binary's colour strings at offset 108951445), with no inverse, the engine's being
 * inverted only while hovered or selected (read on 2.1.310: the live-check skill's "Engine surfaces a mod cannot
 * change"). The key is not in REFERENCE_COLOURS, so the generated themes leave it as the base theme has it.
 */
export const PILL_COLOUR = '#00cccc'

/** The contrast every role reaches at least, where the background leaves room for it: WCAG 2's AA for text. */
const READABLE = 4.5

/**
 * The colours the mod draws that are no key of REFERENCE_COLOURS, each as it is on REFERENCE: they are corrected as the
 * reference colours are.
 */
const MOD_OWN = {
  // The status bar's own (#322): a meter's green and yellow fills (its orange and red are `claude` and `error`), the
  // yellow its branch icon shares, and GitLab's orange for a GitLab repo.
  meterLow: '#4cc86e',
  meterMid: '#ebc83c',
  gitlab: '#fc6d26',
  // Fable's name on the bar and its agent rows (#467, the owner's, reversing #407's red on the rows): a gold gradient
  // (#FFD700 to #FF8C00, linear in RGB) in five stops, each a word.
  fableGold1: '#ffd700',
  fableGold2: '#ffc400',
  fableGold3: '#ffb200',
  fableGold4: '#ff9f00',
  fableGold5: '#ff8c00',
  // The background-tasks pill: the dark theme's `background`, corrected as every word so it reads on a light terminal
  // too, where the raw key's #00CCCC reads at about 1.8:1.
  pill: PILL_COLOUR,
} as const satisfies Record<string, string>

/** Each role's colour on REFERENCE: the dark theme's key it stands for, or one of the mod's own. */
const ROLES = {
  text: REFERENCE_COLOURS.text,
  dim: REFERENCE_COLOURS.inactive, // which dimColor draws: dimmed words, drawn as this hex instead
  claude: REFERENCE_COLOURS.claude, // Opus, the prompt card, the turn-end star
  success: REFERENCE_COLOURS.success, // low effort, a turn's `done`
  error: REFERENCE_COLOURS.error, // high effort, max's bolt, a failure
  warning: REFERENCE_COLOURS.warning, // medium effort, max's letters, the PR mark
  permission: REFERENCE_COLOURS.permission, // command cards, the bar's repo and session time
  planMode: REFERENCE_COLOURS.planMode, // Haiku
  autoAccept: REFERENCE_COLOURS.autoAccept, // xhigh
  ide: REFERENCE_COLOURS.ide, // Sonnet
  meterLow: MOD_OWN.meterLow,
  meterMid: MOD_OWN.meterMid,
  gitlab: MOD_OWN.gitlab,
  // The bar's still effects (#322, Q83), still frames of the /effort picker's animations: xhigh's shimmer light on its
  // autoAccept violet, and max's rainbow (red, orange, yellow, green).
  autoAcceptShimmer: REFERENCE_COLOURS.autoAcceptShimmer,
  rainbowRed: REFERENCE_COLOURS.rainbow_red,
  rainbowOrange: REFERENCE_COLOURS.rainbow_orange,
  rainbowYellow: REFERENCE_COLOURS.rainbow_yellow,
  rainbowGreen: REFERENCE_COLOURS.rainbow_green,
  fableGold1: MOD_OWN.fableGold1,
  fableGold2: MOD_OWN.fableGold2,
  fableGold3: MOD_OWN.fableGold3,
  fableGold4: MOD_OWN.fableGold4,
  fableGold5: MOD_OWN.fableGold5,
  pill: MOD_OWN.pill, // the background-tasks pill's words at rest
} as const satisfies Record<string, string>

/** The colours an agent's definition may set (`color:`), Claude Code's eight. */
export const AGENT_COLOURS = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan'] as const

/** A colour an agent's definition may set. */
export type AgentColour = (typeof AGENT_COLOURS)[number]

/** The fill of an agent colour's chip (#348): the block its agent's name is drawn on, in `chipText`. */
export type Chip = `chip${Capitalize<AgentColour>}`

/** The palette key of an agent colour's chip fill. */
export const chipOf = (colour: AgentColour): Chip => `chip${colour[0]?.toUpperCase()}${colour.slice(1)}` as Chip

/**
 * A meter's unfilled cells at each level on REFERENCE (the mod's own), each its fill's hue at a third of the
 * brightness: a step from the background, not a word, so below READABLE there; corrected, it keeps that contrast.
 */
const TRACKS = {
  low: '#194325',
  mid: '#4e4314',
  high: '#48281d',
  max: '#55242b',
  spent: '#383838', // dim's, for a meter with nothing left (Doofess/better-tui#30)
} as const satisfies Record<string, string>

/** A meter level: below 50%, from 50, from 70, from 90, and the grey of an expired cache's. */
export type Level = keyof typeof TRACKS

/** A `#rrggbb` colour for each level's unfilled meter cells. */
export type Tracks = Readonly<Record<Level, string>>

/** The greys: text and dimmed text keep the contrast they have on REFERENCE on every background. */
const GREYS = ['text', 'dim'] as const

/** A role a word is drawn in. */
export type Role = keyof typeof ROLES

/** A role with a hue: on a light background a word in it aims at WORD, a mark (an icon, a card border) at READABLE. */
export type Hue = Exclude<Role, (typeof GREYS)[number]>

/**
 * A `#rrggbb` colour for each role's words, and for each hue's marks (`claudeMark`), one with its word on dark; and
 * each agent colour's chip fill with the black its name takes on it (`chipText`), the same on every background.
 */
export type Palette = Readonly<Record<Role | `${Hue}Mark` | Chip | 'chipText', string>>

type Rgb = readonly [number, number, number]

let converted = 0

const count = () => {
  converted++
}

/** How many colour conversions the module has made so far. */
export const conversions = (): number => converted

const toLinear = (c: number) => {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

const toGamma = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)

/** `#rrggbb` or `#rgb`, any case, as 0 to 255 a channel. */
function rgbOf(hex: string): Rgb {
  const digits = hex.replace(/^#/, '')
  const full = digits.length === 3 ? [...digits].map(d => d + d).join('') : digits
  const n = Number.parseInt(full, 16)

  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

const hexOf = (rgb: Rgb) => `#${rgb.map(c => c.toString(16).padStart(2, '0')).join('')}`

/** OKLab of an sRGB colour (Ottosson's matrices): lightness, then a and b. */
function oklab(rgb: Rgb): Rgb {
  count()
  const [r, g, b] = rgb.map(toLinear) as unknown as Rgb
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)

  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

/** OKLab's lightness of an sRGB colour. */
const lightness = (rgb: Rgb): number => oklab(rgb)[0]

/** WCAG 2's relative luminance. */
function luminance(rgb: Rgb): number {
  count()
  const [r, g, b] = rgb.map(toLinear) as unknown as Rgb

  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG 2's contrast ratio of two luminances, 1 to 21. */
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)

/** Linear sRGB of an OKLCH colour, each channel possibly outside 0 to 1. */
function linearOf(l: number, c: number, h: number): Rgb {
  count()
  const a = c * Math.cos((h * Math.PI) / 180)
  const b = c * Math.sin((h * Math.PI) / 180)
  const l3 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m3 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s3 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3

  return [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  ]
}

const inGamut = (rgb: Rgb) => rgb.every(v => v >= -1e-4 && v <= 1 + 1e-4)

/** The sRGB colour at lightness `l` and hue `h`, with chroma `c` or, where that falls outside sRGB, the most that fits. */
function colourAt(l: number, c: number, h: number): Rgb {
  const at = Math.min(1, Math.max(0, l))
  let linear = linearOf(at, c, h)

  if (!inGamut(linear)) {
    let [lo, hi] = [0, c]

    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2
      ;[lo, hi] = inGamut(linearOf(at, mid, h)) ? [mid, hi] : [lo, mid]
    }

    linear = linearOf(at, lo, h)
  }

  return linear.map(v => Math.round(toGamma(Math.min(1, Math.max(0, v))))) as unknown as Rgb
}

/** The contrast a coloured word aims at on a light background: the lowest at or above it, keeping the most colour. */
const WORD = 7

/**
 * The orange family (#385): the reference keys drawn from `claude` (the palette's `claude` role, its words and marks
 * alike, and these keys of the generated themes), each with the contrast it aims at on a light background, where it
 * takes ANTHROPIC_ORANGE's hue and chroma at the lowest contrast at or above that aim (`orangeFamilyOn`). Claude
 * orange aims at READABLE, not WORD; its shimmer at WORD, a darker step, so the shimmer between the two shows (the
 * owner's decisions of 2026-12-17, #385; the hue and chroma of 2026-12-18, #397, revising #385's vivid orange at the
 * gamut's edge).
 */
const ORANGE_FAMILY = {
  claude: READABLE,
  briefLabelClaude: READABLE,
  clawd_body: READABLE,
  claudeShimmer: WORD,
} as const satisfies Partial<Record<ReferenceKey, number>>

/**
 * Anthropic's orange, the primary accent of its brand guidelines (anthropics/skills, skills/brand-guidelines/SKILL.md),
 * whose hue and chroma the orange family takes on a light background (#397). The dark theme's `claude`, #d77757, is
 * essentially the same colour.
 */
const ANTHROPIC_ORANGE = '#d97757'

/**
 * Whether colours on a background go lighter than it: below OKLab lightness 0.5, and from it where even black cannot
 * read at READABLE (a background from 0.50 to about 0.56), as white reads there.
 */
const isDark = (background: Rgb): boolean => lightness(background) < 0.5 || ratio(luminance([0, 0, 0]), luminance(background)) < READABLE

/** A kind of background: dark or light, as `kindOf` decides, and the base of the generated theme for it. */
export type Kind = 'dark' | 'light'

/** The kind of a background (`#rrggbb` or `#rgb`): dark where colour correction moves colours lighter than it, else light. */
export const kindOf = (background: string): Kind => (isDark(rgbOf(background)) ? 'dark' : 'light')

/**
 * Bisects lightness, 20 steps, between a value that breaks a bound (`breaks`) and one that keeps it (`keeps`), ending on
 * the one nearest `breaks` that keeps it.
 */
function searchLightness(breaks: number, keeps: number, ok: (l: number) => boolean): number {
  for (let i = 0; i < 20; i++) {
    const mid = (breaks + keeps) / 2
    ;[breaks, keeps] = ok(mid) ? [breaks, mid] : [mid, keeps]
  }

  return keeps
}

/** A colour as an offset from REFERENCE: its lightness step from it, its chroma and its hue (degrees). */
type Offset = readonly [number, number, number]

/**
 * The share of its reference colour's chroma a hue keeps while it rises to its contrast on a dark background (the
 * owner's Q140 of 2026-12-26, Doofess/better-tui#59): past it the brightest colours would turn white.
 */
const KEPT_CHROMA = 0.6

/**
 * The share `error`'s red keeps instead: at KEPT_CHROMA it comes too near Claude orange on the greys around #3a3a3a,
 * beside which it stands on the bar as the meters' 90% to their 70% (Doofess/better-tui#59, pull request 63's review).
 */
const KEPT_CHROMA_ERROR = 0.7

/**
 * The share of its lightness distance from white a grey keeps, as KEPT_CHROMA is a hue's: past it dimmed text would be
 * as white as text (Doofess/better-tui#59, pull request 63's review).
 */
const KEPT_FROM_WHITE = 0.6

/** The OKLCH chroma below which a reference colour is a grey, with no chroma to keep but its rounding's. */
const GREY_CHROMA = 0.01

/**
 * One colour on a background, by its `offset` (a reference colour's): the step scaled by the room the background
 * leaves, against REFERENCE's `referenceRoom`, then its contrast held by lightness between READABLE (or `ceiling`, where
 * that is lower: a colour no word is drawn in keeps its contrast) and `ceiling`, its contrast on REFERENCE. On a dark
 * background it then rises to `ceiling`, but only as far as its limit: a hue while it keeps `keptChroma` of its chroma,
 * a grey while it keeps KEPT_FROM_WHITE of its distance from white. One already past its limit stays where it was. On a
 * light background a colour with an `aim` takes instead the lowest contrast at or above it (or at or above READABLE,
 * where the aim is out of reach), the lightness nearest the background, where sRGB holds the most chroma.
 */
function colourOn(background: Rgb, offset: Offset, referenceRoom: number, ceiling: number, keptChroma: number, aim?: number): Rgb {
  const [step, chroma, hue] = offset
  const floor = Math.min(READABLE, ceiling)
  const base = lightness(background)
  const bgLuminance = luminance(background)
  const contrast = (l: number) => ratio(luminance(colourAt(l, chroma, hue)), bgLuminance)
  const up = isDark(background)
  const room = (up ? 1 - base : base) / referenceRoom
  const start = up ? base + step * room : base - step * room
  const far = up ? 1 : 0

  if (!up && aim !== undefined) {
    const most = contrast(far)
    const target = most >= aim ? aim : READABLE
    return colourAt(most < target ? far : searchLightness(base, far, l => contrast(l) >= target), chroma, hue)
  }

  const now = contrast(start)

  if (now > ceiling) {
    return colourAt(searchLightness(start, base, l => contrast(l) <= ceiling), chroma, hue)
  }

  // The lightness nearest `from` that reaches a contrast, or the furthest where none does.
  const reaching = (from: number, least: number) => (contrast(far) < least ? far : searchLightness(from, far, l => contrast(l) >= least))
  const held = now < floor ? reaching(start, floor) : start
  const withinLimit = (l: number) => {
    const [drawn, left] = oklch(colourAt(l, chroma, hue))

    // White is lightness 1, `referenceRoom` above REFERENCE, so the reference colour is `referenceRoom - step` from it.
    return chroma < GREY_CHROMA ? 1 - drawn >= KEPT_FROM_WHITE * (referenceRoom - step) : left >= keptChroma * chroma
  }

  if (!up || contrast(held) >= ceiling || !withinLimit(held)) {
    return colourAt(held, chroma, hue)
  }

  const full = reaching(held, ceiling)

  return colourAt(withinLimit(full) ? full : searchLightness(full, held, withinLimit), chroma, hue)
}

const ROLE_NAMES = Object.keys(ROLES) as Role[]
const HUES = ROLE_NAMES.filter((role): role is Hue => !(GREYS as readonly Role[]).includes(role))

/** The text of every chip: black, on dark and light terminals alike, as the conversation's chips (#395, revising Q158). */
const CHIP_TEXT: Rgb = [0, 0, 0]

/** OKLCH of an sRGB colour: OKLab's lightness, its chroma, and its hue in degrees from 0 to 360. */
function oklch(rgb: Rgb): Rgb {
  const [l, a, b] = oklab(rgb)

  return [l, Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360]
}

/**
 * A fill from the colour it starts at, for words in `ink` (a chip's CHIP_TEXT by default): the colour as it is where
 * `ink` reads on it at READABLE, else moved by lightness alone, its chroma giving way only where sRGB has no room: for
 * a `light` fill (dark words) lightened to the darkest at which `ink` reads on it at READABLE, for a `dark` one (light
 * words on a dark background, #416) darkened to the lightest at which it does; or at the contrast `least` names instead.
 */
function fillFrom(start: Rgb, ink: Rgb = CHIP_TEXT, kind: Kind = 'light', least: number = READABLE): Rgb {
  const text = luminance(ink)
  const reads = (fill: Rgb) => ratio(text, luminance(fill)) >= least

  if (reads(start)) {
    return start
  }

  const [l, chroma, hue] = oklch(start)

  return colourAt(
    searchLightness(l, kind === 'light' ? 1 : 0, mid => reads(colourAt(mid, chroma, hue))),
    chroma,
    hue,
  )
}

/** The fill a chip starting at `colour` (`#rrggbb` or `#rgb`) takes (`fillFrom`): each agent colour's starts at its conversation chip's. */
export const chipFill = (colour: string): string => hexOf(fillFrom(rgbOf(colour)))

/**
 * Each agent colour's chip fill: the conversation's chip for that colour, the dark theme's `<colour>_FOR_SUBAGENTS_ONLY`
 * (#395), as `fillFrom` takes it (all eight read as they are).
 */
function chipFills(): Record<Chip, Rgb> {
  return Object.fromEntries(
    AGENT_COLOURS.map(colour => [chipOf(colour), fillFrom(rgbOf(REFERENCE_COLOURS[`${colour}_FOR_SUBAGENTS_ONLY`]))]),
  ) as Record<Chip, Rgb>
}

const REFERENCE_RGB = rgbOf(REFERENCE)

/** REFERENCE's lightness and room above it, worked out once. */
let reference: { base: number; room: number } | undefined

const onReference = () => {
  if (reference === undefined) {
    const base = lightness(REFERENCE_RGB)
    reference = { base, room: 1 - base }
  }

  return reference
}

/**
 * Each colour asked for, as its offset from REFERENCE and its contrast there, where it is the reference colour (the
 * contrast it rises to on a dark background, and the most it takes on a light one without an aim): worked out once a
 * colour.
 */
const offsets = new Map<string, { offset: Offset; ceiling: number }>()

function offsetOf(rgb: Rgb): { offset: Offset; ceiling: number } {
  const key = hexOf(rgb)
  let found = offsets.get(key)

  if (found === undefined) {
    const [l, chroma, hue] = oklch(rgb)
    found = { offset: [l - onReference().base, chroma, hue], ceiling: ratio(luminance(rgb), luminance(REFERENCE_RGB)) }
    offsets.set(key, found)
  }

  return found
}

/**
 * Colour correction: a reference colour (`#rrggbb` or `#rgb`, as it is on REFERENCE) moved to `background`. On
 * REFERENCE it is unchanged; on any other background it keeps its hue, and its contrast is held between READABLE
 * (or its contrast on REFERENCE, where that is lower) and its contrast on REFERENCE, on a dark one as near the latter
 * as its limit (`colourOn`) lets it rise. With an `aim`, on a light background it takes the lowest contrast at or above
 * the aim instead, keeping the most chroma (the palette's words aim at WORD, its marks at READABLE).
 */
export function correct(colour: string, background: string, aim?: number): string {
  const rgb = rgbOf(colour)
  const on = rgbOf(background)

  if (on.every((c, i) => c === REFERENCE_RGB[i])) {
    return hexOf(rgb)
  }

  const { offset, ceiling } = offsetOf(rgb)

  const keptChroma = hexOf(rgb) === REFERENCE_COLOURS.error ? KEPT_CHROMA_ERROR : KEPT_CHROMA

  return hexOf(colourOn(on, offset, onReference().room, ceiling, keptChroma, aim))
}

/**
 * An orange family colour (ORANGE_FAMILY, its reference colour `colour`) on `background`: on a dark one `colour` as
 * `correct` moves it; on a light one not `colour` but ANTHROPIC_ORANGE, whose hue and chroma (`oklch`, through
 * `correct`'s offset) it takes at the lowest contrast at or above `aim`, the chroma giving way only where sRGB cannot
 * hold it at that lightness.
 */
function orangeFamilyOn(colour: string, background: string, aim: number): string {
  return isDark(rgbOf(background)) ? correct(colour, background) : orangeOnLight(background, aim)
}

/** An orange family colour on a light `background`, at `aim`: ANTHROPIC_ORANGE's hue and chroma (`orangeFamilyOn`). */
const orangeOnLight = (background: string, aim: number): string => correct(ANTHROPIC_ORANGE, background, aim)

/**
 * The text of Claude Code's own diff on a light background: #333333, measured live on 2.1.352 under the light generated theme on
 * #f6f5f3 (#403). It is the light base's syntax colour, which no theme key sets (the theme's `text` is the palette's),
 * so it is the text the changed-word fills (DIFF_WORDS) are made to read under.
 */
const DIFF_TEXT_LIGHT: Rgb = [0x33, 0x33, 0x33]

/** The theme's keys for a diff's line fills, each with that of the changed-word fill drawn inside it: the one pairing. */
const DIFF_LINES = { diffAdded: 'diffAddedWord', diffRemoved: 'diffRemovedWord' } as const satisfies Partial<Record<ReferenceKey, ReferenceKey>>

/** A diff line fill's key. */
type DiffLine = keyof typeof DIFF_LINES

/** A diff changed-word fill's key. */
type DiffWord = (typeof DIFF_LINES)[DiffLine]

/** The theme's keys for a diff's changed-word fills (DIFF_LINES' words). */
const DIFF_WORDS: readonly ReferenceKey[] = Object.values(DIFF_LINES)

/**
 * A changed-word fill (DIFF_WORDS) on a light `background`: as colour correction gives it, then lightened as a chip's
 * fill is (`fillFrom`) to the darkest at which DIFF_TEXT_LIGHT reads on it at READABLE (#403).
 */
const wordFillOn = (key: DiffWord, background: string): Rgb => fillFrom(rgbOf(correct(REFERENCE_COLOURS[key], background)), DIFF_TEXT_LIGHT)

/**
 * The least OKLab distance a light theme's line fill keeps from the changed-word fill inside it (the owner's ruling of
 * 2026-12-19, #403): the repo's "apart" step, as the orange family's shimmer keeps from `claude`. The mod's own diff
 * keeps it too, and from the background (`diffLineOn`).
 */
const WORD_STEP = 0.07

/** The OKLab distance between two colours. */
function distanceOf(a: Rgb, b: Rgb): number {
  const [p, q] = [oklab(a), oklab(b)]

  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
}

/**
 * A light theme's line fill from the one colour correction gives, with `wordFill` the changed-word fill drawn inside
 * it: as it is where it is the lighter of the two and stands WORD_STEP or more from `wordFill`; else lightened by
 * lightness alone, its chroma giving way only where sRGB has no room, only as far as it takes to be so (#405: on a
 * greyer background, past a word fill it starts lighter than). So DIFF_TEXT_LIGHT reads on it as on the word fill, or
 * better.
 */
function lineFrom(start: Rgb, wordFill: Rgb): Rgb {
  const word = luminance(wordFill)
  const apart = (fill: Rgb) => luminance(fill) > word && distanceOf(fill, wordFill) >= WORD_STEP

  if (apart(start)) {
    return start
  }

  const [l, chroma, hue] = oklch(start)

  return colourAt(
    searchLightness(l, 1, mid => apart(colourAt(mid, chroma, hue))),
    chroma,
    hue,
  )
}

/**
 * The colours of a diff the mod draws itself (#416): its text, each line fill (`added`, `removed`) and the changed-word
 * fill drawn inside it (`addedWord`, `removedWord`), each `#rrggbb`.
 */
export type DiffInk = Readonly<{ text: string; added: string; removed: string; addedWord: string; removedWord: string }>

/** The light background the owner picks colours on, from drawn samples: Windows Terminal's One Half Light. */
const PICKED_LIGHT = '#fafafa'

/** WCAG 2's contrast ratio of two sRGB colours. */
const contrastOf = (a: Rgb, b: Rgb): number => ratio(luminance(a), luminance(b))

/**
 * A `colour` the owner picked on a background of `background`'s kind (REFERENCE or PICKED_LIGHT), moved to `background`:
 * there it keeps the contrast it has where he picked it, on a dark one as `correct` moves any other.
 */
function pickedOn(colour: string, background: string): Rgb {
  if (kindOf(background) === 'dark') {
    return rgbOf(correct(colour, background))
  }

  // `correct` starts from REFERENCE, so a colour picked on light is given the contrast it had there as its aim.
  return rgbOf(background === PICKED_LIGHT ? colour : correct(colour, background, contrastOf(rgbOf(colour), rgbOf(PICKED_LIGHT))))
}

/** The owner's picks for a diff's fills, on REFERENCE and on PICKED_LIGHT (Doofess/better-tui#115, 2026-12-30). */
const FILLS: Readonly<Record<Kind, Omit<DiffInk, 'text'>>> = {
  dark: { added: '#133414', removed: '#501e26', addedWord: '#136917', removedWord: '#893340' },
  light: { added: '#b6d9b5', removed: '#f7bdc2', addedWord: '#64b763', removedWord: '#ea8891' },
}

/**
 * The least contrast plain text has on a changed word's fill. Not READABLE: a colour of code reads there only between
 * that and plain text's own, and where plain text is at 4.5:1 too every kind turns as white or black as it. These leave
 * them 0.05 of OKLab apart (Doofess/better-tui#115; on dark a parameter from a comment, the nearest two, takes 6.3); on
 * light it is also what the text had there in 1.2.15.
 */
const CODE_ROOM: Readonly<Record<Kind, number>> = { dark: 6.4, light: 7.6 }

/** The lightness a line fill moves by at a time (`diffLineOn`): about one step of an 8-bit channel. */
const LINE_STEP = 0.002

/**
 * A line fill of the mod's diff on `background`, from the `start` the owner's pick has there, with `word` the
 * changed-word fill drawn inside it: as it is where it stands WORD_STEP or more from both and at the luminance `limit`
 * or on its far side from plain text (no lighter on dark, no darker on light); else moved away from the text by
 * lightness alone, only as far as it takes. Stepped, not bisected: on its way a fill may pass the background, so what
 * holds nearer may not hold a little further.
 */
function diffLineOn(background: Rgb, start: Rgb, word: Rgb, kind: Kind, limit: number): Rgb {
  const holds = (fill: Rgb) =>
    (kind === 'dark' ? luminance(fill) <= limit : luminance(fill) >= limit) && distanceOf(fill, word) >= WORD_STEP && distanceOf(fill, background) >= WORD_STEP
  const [from, chroma, hue] = oklch(start)
  let [l, fill] = [from, start]

  while (!holds(fill) && l > 0 && l < 1) {
    l += kind === 'dark' ? -LINE_STEP : LINE_STEP
    fill = colourAt(l, chroma, hue)
  }

  return fill
}

/**
 * A diff's colours on `background` (#416, the fills the owner's of Doofess/better-tui#115): the text the palette's, and
 * his four fills (FILLS) at the contrast with the background they have where he picked them. A changed word's fill then
 * gives way until plain text has CODE_ROOM on it, and its line's fill (`diffLineOn`) until it is in sight on the
 * background and the word on it, plain text reading better there than on the word, and on a light background no worse
 * than on the line fill Claude Code's own diff takes from the generated theme (`correctKey`), as in 1.2.15. Built each
 * call: the hooks module keeps the one for its background with the palette (register.tsx `inkFor`).
 */
export function diffInk(background: string): DiffInk {
  const key = background.toLowerCase()
  const text = palette(key).text
  const kind = kindOf(key)
  const picked = FILLS[kind]
  const wordFill = (colour: string) => fillFrom(pickedOn(colour, key), rgbOf(text), kind, CODE_ROOM[kind])
  const lineFill = (colour: string, word: Rgb, theme: DiffLine) => {
    const limit = kind === 'dark' ? luminance(word) : Math.max(luminance(word), luminance(rgbOf(correctKey(theme, key))))
    return diffLineOn(rgbOf(key), pickedOn(colour, key), word, kind, limit)
  }
  const [addedWord, removedWord] = [wordFill(picked.addedWord), wordFill(picked.removedWord)]

  return {
    text,
    added: hexOf(lineFill(picked.added, addedWord, 'diffAdded')),
    removed: hexOf(lineFill(picked.removed, removedWord, 'diffRemoved')),
    addedWord: hexOf(addedWord),
    removedWord: hexOf(removedWord),
  }
}

/**
 * A kind of code: a `keyword`, a `declaration` (the keywords that name a thing: `const`, `let`, `function`, `fn`, `def`,
 * `class`), a `parameter`, a `builtin` (and the name of a type or a function), a `string`, a `number` (and any other
 * literal) and a `comment`. All else is plain text, in the palette's.
 */
type CodeKind = Exclude<AnyCodeKind, 'plain'>

/** What code stands on: the background, or one of a diff's fills. */
export type CodeGround = 'background' | Exclude<keyof DiffInk, 'text'>

/** The colour of each kind of code on each ground, each `#rrggbb`. */
export type CodeInk = Readonly<Record<CodeGround, Readonly<Record<CodeKind, string>>>>

/**
 * The colours of code where they were picked (Doofess/better-tui#115): on REFERENCE those of Claude Code's own previews
 * on a dark background (2.1.358, read from its cells and from a screenshot), on PICKED_LIGHT the owner's (his Q201 on
 * Doofess/better-tui#105, 2026-12-30). A kind with none of its own names whose it takes: the `keyword`'s, or plain
 * `text`'s.
 */
const CODE: Readonly<Record<Kind, Readonly<Record<'keyword', `#${string}`> & Record<CodeKind, `#${string}` | 'keyword' | 'text'>>>> = {
  dark: { keyword: '#fa4687', declaration: '#66d9ef', parameter: '#fd971f', builtin: '#a6e22e', string: '#e6db74', number: '#be84ff', comment: '#999580' },
  light: { keyword: '#d1005f', declaration: 'keyword', parameter: 'text', builtin: '#3c7d00', string: '#956300', number: '#7c3aed', comment: '#6f726a' },
}

/**
 * The colours of code on `background` and on the fills `diffInk` gives there (Doofess/better-tui#115): each as picked
 * (CODE) where it reads at READABLE on that ground, else moved by lightness alone, away from the ground, to the nearest
 * colour that does. On every ground but the background itself where it is a mid-tone (plain text at about 6:1 or less on
 * it) those of their own stand 0.05 of OKLab or more from each other and from plain text, as CODE_ROOM leaves them; on
 * such a background they read, but crowd towards the text's white or black. Built each call.
 */
export function codeInk(background: string): CodeInk {
  const { text, ...fills } = diffInk(background)
  const kind = kindOf(background)
  const picks = CODE[kind]
  const colourOn = (pick: (typeof picks)[CodeKind], ground: string) =>
    // `fillFrom` lightens or darkens a colour until another reads on it, and contrast is the same both ways.
    pick === 'text' ? text : hexOf(fillFrom(rgbOf(pick === 'keyword' ? picks.keyword : pick), rgbOf(ground), kind === 'dark' ? 'light' : 'dark'))
  const on = (ground: string) => Object.fromEntries(Object.entries(picks).map(([code, pick]) => [code, colourOn(pick, ground)]))

  return Object.fromEntries(Object.entries({ background, ...fills }).map(([ground, colour]) => [ground, on(colour)])) as CodeInk
}

/**
 * The colours of a name wherever the mod draws one, from a tool row (Doofess/better-tui#112) to a prompt card, a notice and one
 * of Claude's replies (Doofess/better-tui#124): a file link's text and underline (`link`) and the `fill` it stands on, a web
 * link's (`page`), which stands on none, as a file that runs (`runs`) does. Each is `#rrggbb` but `page` (LINK_BLUE).
 */
export type NameInk = Readonly<{ link: string; fill: string; page: string; runs: string }>

/** The owner's picks, on REFERENCE and on PICKED_LIGHT (Doofess/better-tui#108's comment and #112, 2026-12-30). */
const NAMES: Readonly<Record<Kind, Omit<NameInk, 'page'>>> = {
  dark: { link: '#6cb8d8', fill: '#092936', runs: '#ffb000' },
  light: { link: '#2e5ec7', fill: '#dbe5fb', runs: '#00873c' },
}

/**
 * The blue of a link in Claude Code's own replies, which a web link has (the owner, 2027-01-02, Doofess/better-tui#150): the
 * terminal palette's bright blue on dark, its blue on light (2.1.358, observed: agent-wiki shared/notes/claude-code/
 * 2026-12-27-link-colour-redraw-labels-streaming-2.1.358.md, Q1: an `ansi:` name drops the whole tree, `blue` and
 * `blueBright` are fixed colours of their own, and a `Link` alone has none). The terminal's own colour, so never corrected.
 */
const LINK_BLUE: Readonly<Record<Kind, string>> = { dark: 'ansi256(12)', light: 'ansi256(4)' }

const WHITE: Rgb = [255, 255, 255]
const BLACK: Rgb = [0, 0, 0]

/**
 * A name's colours on `background`. A file link's text and its fill each keep the contrast with it that they have where the
 * owner picked them, so the fill stays in sight and the text as clear on it; the text then goes further from the
 * background where it takes that to read on the fill at READABLE. Where no text could, as on a mid-grey, the fill stands
 * on the background's other side instead. A file that runs is moved as a word on dark, and on light, where the owner's
 * green is a little under READABLE, takes the lowest contrast at or above it, as a mark does.
 */
export function nameInk(background: string): NameInk {
  const key = background.toLowerCase()
  const kind = kindOf(key)
  const on = rgbOf(key)
  const { link, fill, runs } = NAMES[kind]
  let under = pickedOn(fill, key)

  if (contrastOf(kind === 'dark' ? WHITE : BLACK, under) < READABLE) {
    const [, chroma, hue] = oklch(rgbOf(fill))
    const wanted = contrastOf(rgbOf(fill), rgbOf(kind === 'dark' ? REFERENCE : PICKED_LIGHT))
    const other = searchLightness(lightness(on), kind === 'dark' ? 0 : 1, l => contrastOf(colourAt(l, chroma, hue), on) >= wanted)
    under = colourAt(other, chroma, hue)
  }

  return {
    // `fillFrom` lightens or darkens a colour until another reads on it, and contrast is the same both ways.
    link: hexOf(fillFrom(pickedOn(link, key), under, kind === 'dark' ? 'light' : 'dark')),
    fill: hexOf(under),
    page: LINK_BLUE[kind],
    runs: kind === 'dark' ? correct(runs, key) : correct(runs, key, READABLE),
  }
}

/**
 * A reference key's colour on `background`, as the generated themes draw it: an agent colour's key
 * (`<colour>_FOR_SUBAGENTS_ONLY`, the conversation's chip) as the mod's own chip of that colour, the same on every
 * background (#395); an orange family key (ORANGE_FAMILY) as `orangeFamilyOn` moves it at its aim; any other as the
 * palette moves a word drawn in its colour, where a hue's word (`permission`, a rainbow step) is that colour, at that
 * word's aim (WORD on a light background), else by `correct` alone. So the themes agree with the mod's own rows
 * wherever the two share a colour. On a light background a changed-word fill (DIFF_WORDS) is then lightened, as a
 * chip's fill is, to the darkest at which the diff's text (DIFF_TEXT_LIGHT) reads on it at READABLE (#403): the
 * contrast it keeps with the terminal would leave that text below it. The line fill it sits in (DIFF_LINES) is then
 * lightened only as far as it takes to be the lighter of the two and stand WORD_STEP from the word fill (`lineFrom`;
 * the owner's ruling of 2026-12-19, #403, and #405): of the pairs on #f6f5f3 and #FAFAFA only the removed line on
 * #f6f5f3 moves (to #f3969d), the others standing that far apart already. On a greyer light background (#e0e0e0 and
 * below, #d5ccba) colour correction leaves the line fills close to or darker than the word fills, and they move further.
 */
export function correctKey(key: ReferenceKey, background: string): string {
  const hex = REFERENCE_COLOURS[key]
  const agent = AGENT_COLOURS.find(colour => key === `${colour}_FOR_SUBAGENTS_ONLY`)

  if (agent !== undefined) {
    return hexOf(builtChips()[chipOf(agent)])
  }

  const aim = HUES.some(hue => ROLES[hue] === hex) ? WORD : undefined

  // On a dark background every other key is `correct` alone: an orange family key too (`orangeFamilyOn`), and an aim
  // moves no colour there.
  if (isDark(rgbOf(background))) {
    return correct(hex, background, aim)
  }

  if (key in ORANGE_FAMILY) {
    return orangeOnLight(background, ORANGE_FAMILY[key as keyof typeof ORANGE_FAMILY])
  }

  if (DIFF_WORDS.includes(key)) {
    return hexOf(wordFillOn(key as DiffWord, background))
  }

  if (key in DIFF_LINES) {
    return hexOf(lineFrom(rgbOf(correct(hex, background)), wordFillOn(DIFF_LINES[key as DiffLine], background)))
  }

  return correct(hex, background, aim)
}

/** The chips, which no background changes, built once. */
let chips: Record<Chip, Rgb> | undefined

const builtChips = (): Record<Chip, Rgb> => {
  chips ??= chipFills()
  return chips
}

let last: { background: string; palette: Palette; tracks: Tracks } | undefined

/** Each meter level's unfilled cells on `background`, built with its palette (`palette`), kept as it is. */
export function tracks(background: string): Tracks {
  palette(background)

  return (last as NonNullable<typeof last>).tracks
}

/** Every role's colour on `background` (`#rrggbb` or `#rgb`): built once per background, kept until another is asked for. */
export function palette(background: string): Palette {
  const key = background.toLowerCase()

  if (last?.background === key) {
    return last.palette
  }

  // The `claude` role is the reference key `claude`, of the orange family: its words and marks alike at its aim.
  const on = (role: Role, aim?: number) => (role === 'claude' ? orangeFamilyOn(ROLES.claude, key, ORANGE_FAMILY.claude) : correct(ROLES[role], key, aim))
  const wordAim = (role: Role) => ((HUES as Role[]).includes(role) ? WORD : undefined)
  const made = Object.fromEntries([
    ...ROLE_NAMES.map(role => [role, on(role, wordAim(role))]),
    ...HUES.map(hue => [`${hue}Mark`, on(hue, READABLE)]),
    ...Object.entries(builtChips()).map(([chip, c]) => [chip, hexOf(c)]),
    ['chipText', hexOf(CHIP_TEXT)],
  ]) as Palette
  const levels = Object.fromEntries((Object.keys(TRACKS) as Level[]).map(level => [level, correct(TRACKS[level], key)])) as Tracks
  last = { background: key, palette: made, tracks: levels }

  return made
}
