// How fast something is made ready to be played: a step at a time while the
// page has nothing else to do, until it is wanted, and from then on at once.

// How long a browser with no way to say that it is idle, as Safari is, is left
// to itself between two steps.
const REST_MILLISECONDS = 50
// How long a browser that has a way may take to say so: with no limit it may
// never say it, even of a page that does nothing.
const MOST_MILLISECONDS = 1000

// Settles once the page has nothing else to do, or was not said to for long.
export function whenIdle(): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>()
  if ('requestIdleCallback' in globalThis) {
    requestIdleCallback(() => resolve(), { timeout: MOST_MILLISECONDS })
  } else setTimeout(resolve, REST_MILLISECONDS)
  return promise
}

export class Pace {
  readonly #hurried = Promise.withResolvers<void>()

  constructor(isAhead: boolean) {
    if (!isAhead) this.hurry()
  }

  // Settles once there is no more waiting for the page to be idle.
  get hurried(): Promise<void> {
    return this.#hurried.promise
  }

  hurry(): void {
    this.#hurried.resolve()
  }

  // Settles when the next step may be taken.
  async step(): Promise<void> {
    await Promise.race([this.#hurried.promise, whenIdle()])
  }
}
