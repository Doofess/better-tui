/**
 * What highlight.js reads in code (Doofess/better-tui#117, ADR 0009): the languages it is asked for, and its answer as the
 * kinds Claude Code's own previews draw. It is shipped in vendor/highlight, as an install copies nothing but plugin/.
 */

import highlight from './vendor/highlight/core.js'
import bash from './vendor/highlight/languages/bash.js'
import css from './vendor/highlight/languages/css.js'
import dos from './vendor/highlight/languages/dos.js'
import ini from './vendor/highlight/languages/ini.js'
import javascript from './vendor/highlight/languages/javascript.js'
import json from './vendor/highlight/languages/json.js'
import markdown from './vendor/highlight/languages/markdown.js'
import powershell from './vendor/highlight/languages/powershell.js'
import python from './vendor/highlight/languages/python.js'
import rust from './vendor/highlight/languages/rust.js'
import typescript from './vendor/highlight/languages/typescript.js'
import xml from './vendor/highlight/languages/xml.js'
import yaml from './vendor/highlight/languages/yaml.js'

/** What a run of code is; `plain` has no colour of its own. Types and functions are `builtin`, literals `number`. */
export type CodeKind = 'keyword' | 'declaration' | 'parameter' | 'builtin' | 'string' | 'number' | 'comment' | 'plain'

const GRAMMARS = { bash, css, dos, ini, javascript, json, markdown, powershell, python, rust, typescript, xml, yaml }

export type Language = keyof typeof GRAMMARS

for (const [name, grammar] of Object.entries(GRAMMARS)) {
  highlight.registerLanguage(name, grammar)
}

/** Each language by the endings of its files' names and by the names a code block gives it. */
const NAMES: Record<Language, string> = {
  bash: 'sh bash shell zsh',
  css: 'css',
  dos: 'bat cmd dos batch',
  ini: 'toml ini',
  javascript: 'js jsx mjs cjs javascript',
  json: 'json jsonc json5',
  markdown: 'md markdown',
  powershell: 'ps1 psm1 powershell pwsh',
  python: 'py python python3',
  rust: 'rs rust',
  typescript: 'ts tsx mts cts typescript',
  xml: 'html xml svg',
  yaml: 'yml yaml',
}

const LANGUAGES = new Map(Object.entries(NAMES).flatMap(([language, names]) => names.split(' ').map(name => [name, language as Language] as const)))

/** The language `name` says: a file's by its ending, else a code block's by its own name, which has no folder before it. */
export function languageOf(name: string): Language | undefined {
  const file = name.slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1)
  const dot = file.lastIndexOf('.')

  return dot < 0 && file !== name ? undefined : LANGUAGES.get(file.slice(dot + 1).toLowerCase())
}

/**
 * The kinds Claude Code's own previews draw highlight.js's scopes as (2.1.358, observed: agent-wiki
 * shared/notes/claude-code/2026-12-31-splitting-code-into-kinds-in-a-plugin-2.1.358.md). A scope that is not here is of
 * the kind of what it stands in.
 */
const KINDS = new Map<string, CodeKind>(
  Object.entries({
    keyword: 'keyword',
    operator: 'keyword',
    params: 'parameter',
    built_in: 'builtin',
    type: 'builtin',
    title: 'builtin',
    attr: 'builtin',
    attribute: 'builtin',
    string: 'string',
    regexp: 'string',
    number: 'number',
    literal: 'number',
    symbol: 'number',
    comment: 'comment',
    doctag: 'comment',
    quote: 'comment',
    meta: 'comment',
    subst: 'plain',
    section: 'plain',
    code: 'plain',
    link: 'plain',
    bullet: 'plain',
    name: 'plain',
    property: 'plain',
    variable: 'plain',
    'selector-tag': 'plain',
    'selector-class': 'plain',
    'selector-pseudo': 'plain',
    'selector-id': 'plain',
    'selector-attr': 'plain',
  }),
)

/**
 * The keywords that declare something, which Claude Code gives a colour of their own on dark: observed (the same note) for
 * `const`, `let` and `function` in TypeScript, `fn` and `let` in Rust, `def` in Python, and `function` and `class` in
 * PowerShell; the others by the same sense. A script in a page (`xml`) has JavaScript's.
 */
const SCRIPT_WORDS = 'const let var function class interface enum namespace type'
const DECLARING = new Map(
  Object.entries({
    javascript: SCRIPT_WORDS,
    typescript: SCRIPT_WORDS,
    xml: SCRIPT_WORDS,
    rust: 'fn let const static struct enum trait impl mod type union',
    python: 'def class lambda',
    powershell: 'function class enum filter',
    bash: 'function',
  }).map(([language, words]) => [language, new Set(words.split(' '))]),
)

/**
 * Python's built-in functions: Claude Code draws a method's name as a function only where it is one of theirs, `re.compile(`
 * and not `pattern.fullmatch(` (the same note's captures). In the other languages every method's is.
 */
const PYTHON_FUNCTIONS = new Set(
  (
    'abs aiter all anext any ascii bin bool breakpoint bytearray bytes callable chr classmethod compile complex delattr dict dir divmod ' +
    'enumerate eval exec filter float format frozenset getattr globals hasattr hash help hex id input int isinstance issubclass iter len ' +
    'list locals map max memoryview min next object oct open ord pow print property range repr reversed round set setattr slice sorted ' +
    'staticmethod str sum super tuple type vars zip'
  ).split(' '),
)

const ENTITIES = new Map(Object.entries({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'" }))

const SPANS = ['comment', 'string', 'regexp', 'subst'] as const

/**
 * A comment, a string, a regular expression or the code put into a string (`${...}`), from one place of the text to
 * another; `outer` where it stands in none of the others. `braces` counts a `subst`'s own that are open at its end.
 */
export type Span = { scope: (typeof SPANS)[number]; from: number; to: number; outer: boolean; braces: number }

/** A part of the text, its kind, and the innermost span it stands in. */
type Part = { text: string; kind: CodeKind; span: Span | undefined }

/** What the library reads in a text: its parts in order, its spans by where they start, and those its last part is in, the outermost first. */
export type Reading = { parts: Part[]; spans: Span[]; last: Span[] }

const count = (text: string, character: string) => text.split(character).length - 1

/**
 * What highlight.js reads in `text`. Its one public answer is HTML, so its spans are read back. Undefined where the
 * library fails, or answers with another text than it was given.
 */
export function readingOf(language: Language, text: string): Reading | undefined {
  let html: string

  try {
    const answer = highlight.highlight(text, { language, ignoreIllegals: true })

    if (answer.errorRaised !== undefined) {
      return undefined
    }

    html = answer.value
  } catch {
    return undefined
  }

  const reading: Reading = { parts: [], spans: [], last: [] }
  const open: { kind: CodeKind; span: Span | undefined; own: boolean }[] = []
  let at = 0
  let lastScope: string | undefined

  for (const [part, scope] of html.matchAll(/<span class="([^"]*)">|<\/span>|[^<]+/g)) {
    const { kind, span } = open.at(-1) ?? { kind: 'plain', span: undefined }
    const isInvoked = lastScope === 'hljs-title function_ invoke__'
    lastScope = scope

    if (scope !== undefined) {
      // `hljs-title function_` is the scope `title`; any other class is a language of its own inside this one.
      const name = scope.startsWith('hljs-') ? (scope.slice(5).split(' ', 1)[0] as string) : ''
      const inside = name === '' ? 'plain' : KINDS.get(name)
      const spanScope = SPANS.find(s => s === name)
      const own = spanScope && { scope: spanScope, from: at, to: at, outer: span === undefined, braces: 0 }

      if (own !== undefined) {
        reading.spans.push(own)
      }

      // JSON's `true` is a keyword in a literal, and a literal is what it is.
      open.push({ kind: inside === undefined || (inside === 'keyword' && kind === 'number') ? kind : inside, span: own ?? span, own: own !== undefined })
    } else if (part === '</span>') {
      const closed = open.pop()

      if (closed?.own && closed.span !== undefined) {
        closed.span.to = at
        // The innermost closes first.
        reading.last.push(closed.span)
      }
    } else {
      const words = part.replace(/&(?:amp|lt|gt|quot|#x27);/g, entity => ENTITIES.get(entity) as string)
      at += words.length

      if (span?.scope === 'subst') {
        span.braces += count(words, '{') - count(words, '}')
      }

      const isMethod = language === 'python' && isInvoked && !PYTHON_FUNCTIONS.has(words)
      reading.parts.push({ text: words, kind: kind === 'keyword' && DECLARING.get(language)?.has(words.trim()) ? 'declaration' : isMethod ? 'plain' : kind, span })
      reading.last = []
    }
  }

  reading.last.reverse()

  return reading.parts.map(part => part.text).join('') === text ? reading : undefined
}
