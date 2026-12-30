import type { Page } from 'playwright'

// Waits until the lines on the screen are drawn at the width the page has
// now, as after the window has changed its size.
export async function drawnAtWidth(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const sheet = document.querySelector('.sheet')?.getBoundingClientRect()
    const width = document.querySelector('.systems')?.clientWidth
    const lines = [...document.querySelectorAll('.systems .system')]
    const shown = lines.filter((line) => {
      const { top, bottom } = line.getBoundingClientRect()
      return sheet && bottom > sheet.top && top < sheet.bottom
    })
    return (
      width !== undefined &&
      shown.length > 0 &&
      shown.every((line) => {
        const drawing = line.querySelector('svg')?.getBoundingClientRect()
        return drawing && Math.abs(drawing.width - width) < 1
      })
    )
  })
}

declare global {
  interface Window {
    // The turns the page waits to be idle for, once a test has asked.
    idleTurns?: Set<number>
  }
}

// Resolves once every line of the open score is laid out, and those near the
// screen are drawn. The lines away from the screen are laid out while the
// page is idle, a turn at a time, and each turn asks for the next until none
// is left: so this lets the page be idle until it asks for no more.
export async function laidOut(page: Page): Promise<void> {
  await drawnAtWidth(page)
  await page.evaluate(async () => {
    if (!window.idleTurns) {
      // A browser that can't say when it is idle is given a way that runs
      // what is asked a moment later, as the page itself does there.
      const request =
        window.requestIdleCallback?.bind(window) ??
        ((run: IdleRequestCallback) =>
          window.setTimeout(
            () => run({ didTimeout: true, timeRemaining: () => 0 }),
            1,
          ))
      const cancel =
        window.cancelIdleCallback?.bind(window) ??
        window.clearTimeout.bind(window)
      const turns = new Set<number>()
      window.idleTurns = turns
      window.requestIdleCallback = (run, options) => {
        const turn = request((deadline) => {
          turns.delete(turn)
          run(deadline)
        }, options)
        turns.add(turn)
        return turn
      }
      window.cancelIdleCallback = (turn) => {
        turns.delete(turn)
        cancel(turn)
      }
    }
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    do {
      // The browser tells the page in a frame which lines came near the
      // screen. A turn that was asked for before comes before this one.
      await frame()
      await frame()
      await new Promise<void>((resolve) => {
        window.requestIdleCallback(() => resolve(), { timeout: 1000 })
      })
    } while (window.idleTurns.size > 0)
  })
}

// What each line of the open score shows, as it is in the page. VexFlow
// numbers what it draws as it goes, so those numbers are left out.
export function drawings(page: Page): Promise<string[]> {
  return page
    .locator('.systems .system')
    .evaluateAll((systems) =>
      systems.map((system) =>
        (system.querySelector('svg')?.outerHTML ?? '').replace(
          / id="[^"]*"/g,
          '',
        ),
      ),
    )
}
