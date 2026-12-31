/**
 * The types of highlight.js as highlighting.ts uses it (highlight/, ADR 0009): it is JavaScript, and `claude plugin
 * validate --strict` refuses a module with no declaration. TypeScript takes the first pattern that matches: the core's,
 * then, for every other file, a grammar's.
 */

/** A language as highlight.js's grammars give it: only the core looks inside. */
type Grammar = (core: object) => object

declare module '*/highlight/core.js' {
  const highlight: {
    registerLanguage(name: string, grammar: Grammar): void
    /** `errorRaised` where the library failed on the code and gave it back with no span. */
    highlight(code: string, options: { language: string; ignoreIllegals: boolean }): { value: string; errorRaised?: Error }
  }
  export default highlight
}

declare module '*.js' {
  const grammar: Grammar
  export default grammar
}
