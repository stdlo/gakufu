// The one rule by which nothing that a place refuses is asked of it without
// end. What was refused is asked again only once its owner has changed it, or
// once a wait is over, and each refusal of the same makes the next wait twice
// as long, up to an hour. Sending scores, sending files, fetching them, and
// storing them here all go by it, so that no two of them can set each other off.
// What this app can't open is no other for being read again, so that waits until
// it has changed.

const FIRST_WAIT = 60_000
const LONGEST_WAIT = 60 * 60_000

type Refused = { as: string; why: Error; wait: number; until: number }

export class Refusals {
  readonly #refused = new Map<string, Refused>()

  // Notes that `what` was refused, `as` it was then: another text for each
  // change of its owner's.
  note(what: string, as: string, why: Error): void {
    const before = this.#refused.get(what)
    const wait =
      before?.as === as ? Math.min(before.wait * 2, LONGEST_WAIT) : FIRST_WAIT
    this.#refused.set(what, { as, why, wait, until: Date.now() + wait })
  }

  // Notes that `what` is of no use here as it is, however often it is asked for.
  leave(what: string, as: string, why: Error): void {
    this.#refused.set(what, { as, why, wait: Infinity, until: Infinity })
  }

  // Whether it is not to be asked for yet, as it is. A clock that was set back
  // makes no wait longer than it was.
  isWaiting(what: string, as: string): boolean {
    const refused = this.#refused.get(what)
    if (refused?.as !== as) return false
    const left = refused.until - Date.now()
    return left > 0 && left <= refused.wait
  }

  // Why it was refused as it is, whether the wait is over or not.
  whyOf(what: string, as: string): Error | undefined {
    const refused = this.#refused.get(what)
    return refused?.as === as ? refused.why : undefined
  }

  // Lets one be asked for as if it had never been refused, once it was not.
  forget(what: string): void {
    this.#refused.delete(what)
  }

  // The same for all that only wait, as once something was deleted, which makes
  // room.
  endWaits(): void {
    for (const [what, { wait }] of this.#refused) {
      if (wait !== Infinity) this.#refused.delete(what)
    }
  }

  // Forgets all of them, as at another place.
  clear(): void {
    this.#refused.clear()
  }
}
