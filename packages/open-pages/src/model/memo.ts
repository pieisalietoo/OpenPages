/**
 * Memoizes a pure function of one string (sanitize, inline-run parsing). Results are shared,
 * so callers must not mutate them; past `limit` entries the cache starts over.
 */
export function memoizeByString<T>(fn: (input: string) => T, limit = 500): (input: string) => T {
  const cache = new Map<string, T>()
  return (input) => {
    if (cache.has(input)) return cache.get(input) as T
    const value = fn(input)
    if (cache.size >= limit) cache.clear()
    cache.set(input, value)
    return value
  }
}
