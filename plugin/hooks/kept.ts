/**
 * Answers kept by what was asked, for work too slow to do at each drawing: Claude Code asks for a row again at each step
 * of a scroll. `ask(key, make)` is what was made for `key` before, else what `make` makes now. The keys kept come to
 * `most` characters together at most: past it, those asked for the longest ago are made again, and one longer than that alone
 * is made each time.
 */
export function keeping<T>(most: number): (key: string, make: () => T) => T {
  const kept = new Map<string, T>()
  let size = 0

  return (key, make) => {
    // Kept, it would push out all the others and then itself.
    if (key.length > most) {
      return make()
    }

    const isKept = kept.has(key)
    const answer = isKept ? (kept.get(key) as T) : make()

    // Set anew, so that the last asked for stands last.
    kept.delete(key)
    kept.set(key, answer)
    size += isKept ? 0 : key.length

    for (const old of kept.keys()) {
      if (size <= most) {
        break
      }

      kept.delete(old)
      size -= old.length
    }

    return answer
  }
}
