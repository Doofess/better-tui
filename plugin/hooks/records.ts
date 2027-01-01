/**
 * Reading a record Claude Code hands the mod, a call's input or a tool's result, whose shape is Claude Code's to change.
 */

/** A call's input field `key` (or any record's), undefined where the input is no object. */
export const field = (input: unknown, key: string): unknown =>
  typeof input === 'object' && input !== null ? (input as Record<string, unknown>)[key] : undefined

/** Whether a value is a record whose keys are all among `keys`, one of no value aside: a stored record leaves it out. */
export const only = (value: unknown, keys: readonly string[]): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && Object.entries(value).every(([key, set]) => keys.includes(key) || set === undefined)
