// Where each score of a list was left: the measure its page stood at, kept
// for as long as the tab is, so that a score gone back to is where it was
// left, through a reload too.

const KEY = 'gakufu.places'

function kept(): Record<string, number> {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? '{}')
    if (typeof stored !== 'object' || stored === null) return {}
    return Object.fromEntries(
      Object.entries(stored).filter((entry): entry is [string, number] =>
        Number.isInteger(entry[1]),
      ),
    )
  } catch {
    // A browser may refuse its storage, and what is stored may not be ours.
    return {}
  }
}

// The measure a score's page was left at, or nothing for one left at its
// top or not read yet.
export function leftAt(score: string): number | undefined {
  return kept()[score]
}

// Keeps the measure a score's page is left at, or with none that it is left
// at its top.
export function keepPlace(score: string, measure: number | undefined): void {
  const { [score]: _, ...others } = kept()
  const places =
    measure === undefined ? others : { ...others, [score]: measure }
  try {
    sessionStorage.setItem(KEY, JSON.stringify(places))
  } catch {
    // Without storage the score opens at its top, as it would anyway.
  }
}
