// The locks that keep the screen on, as a test counts them.

import type { Page } from 'playwright'

// Each lock on the screen the page was given, in the order it asked. The
// browser's own are counted where it has them, and a stand-in's where it has
// none.
type Lock = { released: boolean }
type Counted = typeof globalThis & { screenLocks: Lock[] }

export function countScreenLocks(): void {
  const locks: Lock[] = []
  Object.assign(globalThis, { screenLocks: locks })
  const own: WakeLock | undefined = navigator.wakeLock
  const standIn = async (): Promise<Lock> => {
    const lock = {
      released: false,
      release: async () => {
        lock.released = true
      },
    }
    return lock
  }
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: {
      request: async (type: 'screen') => {
        const lock = own ? await own.request(type) : await standIn()
        locks.push(lock)
        return lock
      },
    },
  })
}

// How many locks on the screen the page holds, and how many it has let go.
export function screenLocks(
  page: Page,
): Promise<{ held: number; letGo: number }> {
  return page.evaluate(() => {
    const locks = (globalThis as Counted).screenLocks
    const held = locks.filter(({ released }) => !released).length
    return { held, letGo: locks.length - held }
  })
}

// Resolves once the page holds so many locks on the screen.
export async function holds(page: Page, count: number): Promise<void> {
  await page.waitForFunction(
    (wanted) =>
      (globalThis as Counted).screenLocks.filter(({ released }) => !released)
        .length === wanted,
    count,
  )
}
