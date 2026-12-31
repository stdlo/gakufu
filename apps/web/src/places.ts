// Where each score, song, and book's pages were left, kept for as long as the
// tab is, so that what is gone back to is where it was left, through a reload
// too. What is turned back to in a list is kept at its end before it opens.

// The measure, the line, or the page that stood at the top of the screen, by
// its number from 0, or the end, whose screen is the last.
export type Left = number | 'end'

const KEY = 'gakufu.places'

function isLeft(kept: unknown): kept is Left {
  return kept === 'end' || Number.isInteger(kept)
}

function kept(): Record<string, Left> {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? '{}')
    if (typeof stored !== 'object' || stored === null) return {}
    return Object.fromEntries(
      Object.entries(stored).filter((entry): entry is [string, Left] =>
        isLeft(entry[1]),
      ),
    )
  } catch {
    // A browser may refuse its storage, and what is stored may not be ours.
    return {}
  }
}

// Where a score was left, or nothing for one left at its top or not read yet.
export function leftAt(score: string): Left | undefined {
  return kept()[score]
}

// Keeps where a score is left, or with nothing that it is left at its top.
export function keepPlace(score: string, at: Left | undefined): void {
  const { [score]: _, ...others } = kept()
  const places = at === undefined ? others : { ...others, [score]: at }
  try {
    sessionStorage.setItem(KEY, JSON.stringify(places))
  } catch {
    // Without storage the score opens at its top, as it would anyway.
  }
}
