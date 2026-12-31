// A take belongs to one tab at a time, which keeps the whole of what is done to
// it: two would keep theirs over each other.

export type HeldTake = {
  // Aborted once another tab has taken it over.
  lost: AbortSignal
  letGo: () => Promise<void>
}

// How many takes this page holds.
let held = 0

// Holds a take for this tab, or gives nothing while another tab has it, unless
// it is taken over.
export function holdTake(
  id: string,
  isTakingOver = false,
): Promise<HeldTake | undefined> {
  const lost = new AbortController()
  // A page served over plain HTTP has no locks.
  if (!('locks' in navigator)) {
    return Promise.resolve({ lost: lost.signal, letGo: async () => undefined })
  }
  const over = Promise.withResolvers<void>()
  const taken = Promise.withResolvers<HeldTake | undefined>()
  const ended = navigator.locks
    .request(
      `gakufu-take-${id}`,
      isTakingOver ? { steal: true } : { ifAvailable: true },
      async (lock) => {
        if (!lock) {
          taken.resolve(undefined)
          return
        }
        held += 1
        taken.resolve({
          lost: lost.signal,
          letGo: () => {
            over.resolve()
            return ended
          },
        })
        await over.promise
        held -= 1
      },
    )
    .catch((error) => {
      // It was taken over, unless it was never had.
      lost.abort()
      over.resolve()
      taken.reject(error)
    })
  return taken.promise
}

// A page the browser kept while it was left, and shows again as it was, may no
// longer hold its take, which another tab may have changed meanwhile.
window.addEventListener('pageshow', (event) => {
  if (event.persisted && held > 0) location.reload()
})
