// When each score was opened on this device, by its id, for the order of the
// library. It is kept beside the scores and in none, so opening one changes
// nothing of it and syncs nothing.

const KEY = 'gakufu.opened'

type Times = {
  // When it was last opened.
  opened: number
  // When it came to the library. Nothing else keeps that, so it is what the
  // score said it was last changed at as it was first opened here: until then
  // nobody has changed it since it came.
  added: number
}
export type OpenedTimes = Readonly<Record<string, Times>>

function isTimes(value: unknown): value is Times {
  return (
    typeof value === 'object' &&
    value !== null &&
    'opened' in value &&
    'added' in value &&
    typeof value.opened === 'number' &&
    typeof value.added === 'number'
  )
}

export function openedTimes(): OpenedTimes {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    if (typeof stored !== 'object' || stored === null) return {}
    return Object.fromEntries(
      Object.entries(stored).filter((entry): entry is [string, Times] =>
        isTimes(entry[1]),
      ),
    )
  } catch {
    // Storage that is blocked or holds something else has none.
    return {}
  }
}

function keep(times: OpenedTimes): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(times))
  } catch {
    // Without storage the library goes by when each score was last changed.
  }
}

export function noteOpened({ id, updated }: { id: string; updated: number }) {
  const times = openedTimes()
  const { added = updated } = times[id] ?? {}
  keep({ ...times, [id]: { opened: Date.now(), added } })
}

export function forgetOpened(id: string): void {
  const { [id]: gone, ...others } = openedTimes()
  if (gone) keep(others)
}
