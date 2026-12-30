// The scores whose original pages were hidden by hand on this device, by id.

const KEY = 'gakufu.pagesHidden'

function hiddenByHand(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(stored)
      ? stored.filter((id) => typeof id === 'string')
      : []
  } catch {
    // Storage that is blocked or holds something else has none.
    return []
  }
}

export function isHiddenByHand(id: string): boolean {
  return hiddenByHand().includes(id)
}

export function keepHidden(id: string, isHidden: boolean): void {
  const hidden = hiddenByHand()
  if (hidden.includes(id) === isHidden) return
  const others = hidden.filter((other) => other !== id)
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify(isHidden ? [...others, id] : others),
    )
  } catch {
    // A browser that blocks a site's data shows them at the next opening.
  }
}
