// Whose turn it is at the place, among the tabs of one browser: one lock,
// which a tab holds while it syncs, joins a place, or leaves it. No tab
// waits for ever on one the browser has suspended.

const TURN = 'gakufu-place'

// The longest a sync keeps its turn, in milliseconds. One with more to do
// ends there, and goes on in a turn of its own.
export const TURN_LASTS = 2 * 60_000

// How long a tab waits for its turn before it takes it: longer than a tab
// that is running keeps one, with the time its last request may take. A
// tab that has kept its turn that long is one the browser has suspended.
const GONE_AFTER = TURN_LASTS + 60_000

// Does `work` once the lock is had as `options` ask for it. `taken` tells
// the work that another tab has taken the lock from it.
function holding<T>(
  options: LockOptions,
  work: (taken: AbortSignal) => Promise<T>,
): Promise<T> {
  const taken = new AbortController()
  let worked: Promise<T> | undefined
  const begin = () => {
    worked = work(taken.signal)
    return worked
  }
  return navigator.locks
    .request(TURN, options, begin)
    .catch((error: unknown) => {
      if (!worked) throw error
      // The work began, so either it failed, and says so itself, or the
      // lock was taken from under it.
      taken.abort()
      return worked
    })
}

// Takes the turn from whichever tab has it, and does `work` in it.
export function takeTurn<T>(
  work: (taken: AbortSignal) => Promise<T>,
): Promise<T> {
  return holding({ steal: true }, work)
}

// Does `work` in this tab's turn: after the tabs that asked before it, or
// in the place of one that is gone.
export async function inTurn<T>(
  work: (taken: AbortSignal) => Promise<T>,
): Promise<T> {
  const waited = new AbortController()
  const timer = setTimeout(() => waited.abort(), GONE_AFTER)
  try {
    return await holding({ signal: waited.signal }, (taken) => {
      clearTimeout(timer)
      return work(taken)
    })
  } catch (error) {
    if (!waited.signal.aborted) throw error
    return takeTurn(work)
  }
}
