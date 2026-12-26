// The colour measures the palette and theme tests share, each from its published formula, independent of the mod's
// colour module: WCAG 2's contrast and Ottosson's OKLab (https://bottosson.github.io/posts/oklab/), in polar form too.

/** A `#rrggbb` colour's channels, 0 to 255. */
export const rgb = (hex: string): [number, number, number] => [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]

const linear = (hex: string) => rgb(hex).map(c => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number]

/** WCAG 2's relative luminance. */
export const luminance = (hex: string): number => {
  const [r, g, b] = linear(hex)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG 2's contrast ratio of two `#rrggbb` colours, 1 to 21. */
export const contrast = (a: string, b: string): number => {
  const [low, high] = [luminance(a), luminance(b)].sort((p, q) => p - q) as [number, number]
  return (high + 0.05) / (low + 0.05)
}

/** OKLab from sRGB by Ottosson's published matrices: lightness, a and b. */
export const oklab = (hex: string): [number, number, number] => {
  const [r, g, b] = linear(hex)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

/** OKLab distance between two colours. */
export const distance = (a: string, b: string): number => {
  const [p, q] = [oklab(a), oklab(b)]
  return Math.hypot(...p.map((v, i) => v - (q[i] as number)))
}

/** OKLCH hue, degrees. */
export const hueOf = (hex: string): number => {
  const [, a, b] = oklab(hex)
  return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360
}

/** OKLCH chroma. */
export const chromaOf = (hex: string): number => {
  const [, a, b] = oklab(hex)
  return Math.hypot(a, b)
}

/** Whether a colour is a grey, with no chroma but its rounding's. */
export const isGrey = (hex: string): boolean => chromaOf(hex) < 0.01

/**
 * The words 1.2.7 already drew past the limit `standsOnDark` tells of, by reference colour on each of the tests' dark
 * backgrounds that has any: #636363's as 1.1.2's colour module worked them out in this test kit (2026-12-17; no release
 * to 1.2.7 changed them), the others' as 1.2.7's did (its colour.ts at a0c9a89). #636363's are the palette's alone.
 */
const PALE: Record<string, Record<string, string>> = {
  '#464646': { '#ff6b80': '#ff9ca5' },
  '#505050': {
    '#ff6b80': '#ffabb2', '#af87ff': '#cbb7ff', '#888888': '#c2c2c2', '#fd5db1': '#ffa8cf', '#ff7814': '#ffaf85', '#eb5f57': '#ffada4',
    '#fc6d26': '#ffaf8e',
  },
  '#636363': {
    '#a8a8a8': '#dfdfde', '#d77757': '#ffd7c9', '#ff6b80': '#ffd5d7', '#ffc107': '#ffdc93', '#b1b9f9': '#d8deff', '#af87ff': '#e3daff',
    '#4c8ad1': '#c9e2ff', '#fc6d26': '#ffd7c6', '#d0b4ff': '#e6d9ff', '#eb5f57': '#ffd6d0', '#f58b57': '#ffd7c4', '#ffd700': '#ffe993',
    '#ffc400': '#ffde93', '#ffb200': '#ffdaa1', '#ff9f00': '#ffd9b1', '#ff8c00': '#ffd8ba',
  },
}

/**
 * Where a word's colour stands on a dark background (Doofess/better-tui#59, the owner's Q140 of 2026-12-26, and pull
 * request 63's review): `held` at the contrast its `reference` colour has on #0C0C0C, white at white; `limit` short of
 * that contrast, where it would lose too much of its colour: at 60% of the reference's chroma, 70% for `error`'s, or
 * for a grey at 60% of the reference's lightness distance from white; `stays` as 1.2.7 drew it, where that was past the
 * limit already (PALE); else what it measures. One step of an 8-bit channel moves the contrast by up to about 1%, and
 * the share of a pale colour by up to about 3%.
 */
export const standsOnDark = (hex: string, reference: string, background: string): string => {
  const pale = PALE[background]?.[reference]

  if (pale !== undefined || reference === '#ffffff') {
    return hex === (pale ?? reference) ? (pale === undefined ? 'held' : 'stays') : `${hex} for ${pale ?? reference}`
  }

  const target = contrast(reference, '#0c0c0c')
  const here = contrast(hex, background)
  const fromWhite = (colour: string) => 1 - oklab(colour)[0]
  const share = isGrey(reference) ? fromWhite(hex) / fromWhite(reference) : chromaOf(hex) / chromaOf(reference)
  const least = reference === '#ff6b80' ? 0.7 : 0.6

  if (share >= least && Math.abs(here / target - 1) < 0.012) {
    return 'held'
  }

  return share >= least && share < least + 0.03 && here < target ? 'limit' : `${here} for ${target}, keeping ${share}`
}

/** Whether `standsOnDark` finds a colour where the rule puts it, not a measure. */
export const isPlaced = (stands: string): boolean => ['held', 'limit', 'stays'].includes(stands)

/** Degrees between two hues, either way round. */
export const hueGap = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180)

/** Whether a colour is at the edge of sRGB: a channel spent, so no more chroma fits at its lightness and hue. */
export const atGamutEdge = (hex: string): boolean => rgb(hex).some(v => v === 0 || v === 255)

/**
 * Anthropic's orange, the primary accent of its brand guidelines (anthropics/skills, skills/brand-guidelines/SKILL.md:
 * "Orange: `#d97757`"): OKLCH chroma 0.1308, hue 38.76.
 */
export const ANTHROPIC_ORANGE = '#d97757'

/**
 * Whether a colour has ANTHROPIC_ORANGE's chroma: within rounding, or less where sRGB cuts it at the gamut's edge;
 * never more.
 */
export const hasAnthropicChroma = (hex: string): boolean => {
  const gap = chromaOf(ANTHROPIC_ORANGE) - chromaOf(hex)
  return gap > -0.003 && (gap < 0.003 || atGamutEdge(hex))
}
