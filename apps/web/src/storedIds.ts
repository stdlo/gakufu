// Ids that this device keeps under a name, as of the books that are open in its
// library.

function idsUnder(key: string): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(stored)
      ? stored.filter((id) => typeof id === 'string')
      : []
  } catch {
    // Storage that is blocked or holds something else has none.
    return []
  }
}

export function storedIds(key: string): {
  all: () => string[]
  keep: (id: string, isIn: boolean) => void
} {
  return {
    all: () => idsUnder(key),
    keep(id, isIn) {
      const ids = idsUnder(key)
      if (ids.includes(id) === isIn) return
      const others = ids.filter((other) => other !== id)
      try {
        localStorage.setItem(
          key,
          JSON.stringify(isIn ? [...others, id] : others),
        )
      } catch {
        // A browser that blocks a site's data keeps none past the visit.
      }
    },
  }
}
