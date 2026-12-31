// What was run lately from a menu, the command list, or the typed line on this
// device, by what is typed for each, so that what is used most is found first.

const KEY = 'gakufu.used'
// As many as show what somebody is at now, and not what they were last year.
const MOST_KEPT = 60

function load(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(stored)
      ? stored.filter((one) => typeof one === 'string')
      : []
  } catch {
    // Storage that is blocked or holds something else has none.
    return []
  }
}

export function noteUsed(typed: string): void {
  try {
    const used = [typed, ...load()].slice(0, MOST_KEPT)
    localStorage.setItem(KEY, JSON.stringify(used))
  } catch {
    // A browser that blocks a site's data has nothing found first.
  }
}

// What was used, each once: the last first, and then what was used most.
export function usedFirst(): string[] {
  return mostUsed(load())
}

export function mostUsed(used: string[]): string[] {
  const times = Map.groupBy(used, (typed) => typed)
  const [last] = used
  return [...times.keys()].toSorted(
    (a, b) =>
      Number(b === last) - Number(a === last) ||
      (times.get(b)?.length ?? 0) - (times.get(a)?.length ?? 0),
  )
}
