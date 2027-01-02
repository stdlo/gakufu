// The work a long score costs the page: what a change, an undo, and an
// opening take in 1,000 measures, each held against the same in a short
// score on the same machine.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { importMusicXml, readMxl, scoreToFile, type Score } from '@gakufu/core'
import { chromiumOnly } from '@gakufu/test-browser'
import type { CDPSession, Page } from 'playwright'
import { address, newContext } from './app.ts'
import { laidOut } from './laidOut.ts'

// For a test that measures a page's work on a long score. It counts the
// page's own work alone, which a busy machine does not add to, but the test
// then takes minutes, so it has longer than the others to end in.
const measuringWork = {
  ...chromiumOnly('Only Chromium tells a test how long a page worked'),
  timeout: 300_000,
}

// A piano piece of 333 measures, gone round or cut short until it has as
// many measures as asked for.
async function pieceOf(count: number): Promise<Score> {
  const file = new URL(
    '../../../../fixtures/musicxml/kralik-einleitung.mxl',
    import.meta.url,
  )
  const { score } = importMusicXml(readMxl(await readFile(file)), 'piece')
  const round = <T>(measures: T[]): T[] =>
    Array.from({ length: count }, (_, index) =>
      structuredClone(measures[index % measures.length] as T),
    )
  return {
    ...score,
    title: `${count} measures`,
    measures: round(score.measures),
    parts: score.parts.map((part) => ({
      ...part,
      staves: part.staves.map((staff) => ({ measures: round(staff.measures) })),
    })),
  }
}

declare global {
  interface Window {
    // How many times the page has asked its storage to store something,
    // and how many of those are stored.
    stores: { begun: number; done: number }
    holdWaits: (held: boolean) => void
  }
}

// Has a page count what it stores, so that a test can tell when a change
// has been saved, and keeps what the page would do after a wait from
// `holdWaits(true)` until `holdWaits(false)`, when its wait begins: a
// change is saved a moment after it is made. What the page does with no
// wait, as after a frame, is not kept, so the frames go on as they do.
function savesOnRequest(): void {
  const put = IDBObjectStore.prototype.put
  window.stores = { begun: 0, done: 0 }
  IDBObjectStore.prototype.put = function (...stored) {
    window.stores.begun += 1
    this.transaction.addEventListener(
      'complete',
      () => (window.stores.done += 1),
      { once: true },
    )
    return put.apply(this, stored)
  }
  const wait = window.setTimeout.bind(window)
  const kept: (() => void)[] = []
  let isHeld = false
  Object.assign(window, {
    setTimeout: (run: TimerHandler, delay?: number, ...given: unknown[]) => {
      const isAtOnce = delay === undefined || delay === 0
      if (!isHeld || isAtOnce) return wait(run, delay, ...given)
      kept.push(() => wait(run, delay, ...given))
      return 0
    },
  })
  window.holdWaits = (held) => {
    isHeld = held
    if (!held) for (const begin of kept.splice(0)) begin()
  }
}

// A score opened from a file and laid out, with its first note selected for
// editing, in a page that saves on request, in a window this high.
async function openToEdit(
  score: Score,
  height = 800,
): Promise<{ page: Page; session: CDPSession }> {
  const context = await newContext({
    viewport: { width: 1280, height },
  })
  const page = await context.newPage()
  await page.addInitScript(savesOnRequest)
  await page.goto(address)
  await page.locator('input[type=file]').setInputFiles({
    name: 'score.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(score)),
  })
  await page.locator('.systems svg').first().waitFor()
  await laidOut(page)
  await page.keyboard.press('e')
  const session = await context.newCDPSession(page)
  await session.send('Performance.enable')
  return { page, session }
}

// Resolves once the page has shown a frame and has nothing left to do.
async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => setTimeout(resolve, 0)),
      ),
  )
}

// Keeps a change from being saved until `saved` is called, and gives how
// many times the page has asked its storage to store something so far.
function holdSaves(page: Page): Promise<number> {
  return page.evaluate(() => {
    window.holdWaits(true)
    return window.stores.begun
  })
}

// Lets a change made since `holdSaves` be saved, and waits until it is stored.
async function saved(page: Page, begun: number): Promise<void> {
  await page.evaluate(() => window.holdWaits(false))
  await page.waitForFunction(
    (begun) =>
      window.stores.begun > begun && window.stores.done === window.stores.begun,
    begun,
  )
}

// The milliseconds of a processor's time the page's main thread takes for
// a key that changes the score, from the press until the frame that shows
// it is done. It is the thread's own time: on a busy machine a thread waits
// for a processor, and the waiting is none of its work.
//
// What earlier presses left for the garbage collector is collected first.
// A change leaves megabytes, so a collection falls on every second or
// third press, and where two keys are pressed in turn that is the same key
// each time: its presses then pay for the other's too, and more in a long
// score, whose collections take longer.
//
// A change is saved a moment after it, and a save copies the whole score,
// which is none of what the key costs and is far more in a long score: on
// a busy machine the frame can come after the save has begun. So the save
// waits until the key's work is timed, and is stored before the next key.
async function workOf(
  { page, session }: { page: Page; session: CDPSession },
  key: string,
): Promise<number> {
  const threadTime = async () => {
    const { metrics } = await session.send('Performance.getMetrics')
    const seconds = metrics.find(({ name }) => name === 'ThreadTime')?.value
    return (seconds ?? NaN) * 1000
  }
  await session.send('HeapProfiler.collectGarbage')
  const begun = await holdSaves(page)
  const before = await threadTime()
  await page.keyboard.press(key)
  await settle(page)
  await settle(page)
  const took = (await threadTime()) - before
  await saved(page, begun)
  return took
}

// The middle one of some numbers: as many of them are over it as under.
function middle(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? NaN
}

// How many times the work of a pitch change in one line of music the same
// change may take in 1,000 measures. Some of the work is done for every
// measure, as the keys the lines are kept by are, and the long score's
// page has more on it: in six runs on a busy machine it took between 1.88
// and 2.07 times the work. With the drawings not kept, so that each line
// near the screen is drawn again where the one line is, it took 3.69 and
// 3.97 times.
const MOST_TIMES_THE_WORK = 2.5

// A window two screens high, which has more lines near it: so much the
// more is drawn again at each change when a drawing is not kept.
const TWO_SCREENS = 1600

// One time is held against another taken in turn with it, press by press,
// so a slow or busy machine slows both alike: no time is held to a number.
// Both scores are the same music, so that a line of one costs what a line
// of the other does: against a sparser score the denser one costs nearly
// twice as much to draw, whatever its length. The first 4 measures are one
// line of it in a window this wide.
test(
  'changing a pitch in a score of 1,000 measures takes no more than two and a half times the work it takes in its first line',
  measuringWork,
  async (t) => {
    const short = await openToEdit(await pieceOf(4), TWO_SCREENS)
    const long = await openToEdit(await pieceOf(1000), TWO_SCREENS)
    assert.equal(await short.page.locator('.systems .system').count(), 1)
    // How many times the short score's work the long one's was, for each
    // press of a key in the one and then the other.
    const times: number[] = []
    // The first changes run code the browser has not compiled yet.
    for (let round = -2; round < 8; round += 1) {
      for (const key of ['ArrowUp', 'ArrowDown']) {
        await short.page.bringToFront()
        const shortWork = await workOf(short, key)
        await long.page.bringToFront()
        const longWork = await workOf(long, key)
        if (round >= 0) times.push(longWork / shortWork)
      }
    }
    const seen = `${times.map((ratio) => ratio.toFixed(2)).join(', ')} times`
    t.diagnostic(seen)
    // A press that the machine slowed in one score and not the other is
    // far from the rest, on either side, and the middle one is not.
    assert.ok(middle(times) <= MOST_TIMES_THE_WORK, seen)
    await short.page.context().close()
    await long.page.context().close()
  },
)

test(
  'changing a pitch draws one system again, and no other',
  measuringWork,
  async () => {
    const { page } = await openToEdit(await pieceOf(1000))
    // The note is in a middle measure of its line: one at an end of a line
    // is also what its neighbour's ties and accidentals are drawn from. The
    // piece starts with a pickup, and its next measure with a rest.
    await page.keyboard.press(']')
    await page.keyboard.press(']')
    await settle(page)
    // A line that changed has something new in its drawing.
    const drawn = () =>
      page.evaluate(() => {
        const systems = [...document.querySelectorAll('.systems .system > svg')]
        const anew = systems.filter((svg) =>
          [...svg.children].some((child) => !child.hasAttribute('data-seen')),
        )
        for (const svg of anew) {
          for (const child of svg.children) child.setAttribute('data-seen', '')
        }
        return { now: systems.length, anew: anew.length }
      })
    const { now } = await drawn()
    assert.ok(now > 1, `${now} systems are drawn`)
    await page.keyboard.press('ArrowUp')
    await settle(page)
    assert.deepEqual(await drawn(), { now, anew: 1 })
    await page.context().close()
  },
)

// The lines after the first screen are laid out while the page is idle.
// With that held off, only what a key asks for is laid out.
test(
  'moving to a measure past the lines laid out so far lays out the lines up to it, and not the rest of 1,000 measures',
  measuringWork,
  async () => {
    const context = await newContext({
      viewport: { width: 1280, height: 800 },
    })
    const page = await context.newPage()
    await page.addInitScript(() => {
      window.requestIdleCallback = () => 0
    })
    await page.goto(address)
    await page.locator('input[type=file]').setInputFiles({
      name: 'score.gakufu',
      mimeType: 'application/json',
      buffer: Buffer.from(scoreToFile(await pieceOf(1000))),
    })
    await page.locator('.systems svg').first().waitFor()
    await page.keyboard.press('e')
    const lines = page.locator('.systems .system')
    const atFirst = await lines.count()
    assert.ok(atFirst < 20, `${atFirst} lines at first`)
    for (let measure = 0; measure < 60; measure += 1) {
      await page.keyboard.press(']')
    }
    const asked = await lines.count()
    assert.ok(asked > atFirst, `${asked} lines after ${atFirst}`)
    assert.ok(asked < 40, `${asked} lines`)
    await context.close()
  },
)

// One thing a browser's trace says happened: a task run on a thread, or a
// thread's name.
type Traced = {
  name: string
  pid: number
  tid: number
  // How long a task took of its thread's own time, in microseconds.
  tdur?: number
  args?: { name?: string }
}

// The longest a single task of a page took while something was done to
// it, in milliseconds of its thread's own time. No key or tap is answered
// while a task runs. The time a thread waits for a processor on a busy
// machine is not counted: it is not the page's work.
async function longestTask(
  page: Page,
  act: () => Promise<void>,
): Promise<number> {
  const browser = page.context().browser()
  assert.ok(browser)
  await browser.startTracing(page, {
    categories: ['disabled-by-default-devtools.timeline'],
  })
  let traced: Buffer
  try {
    await act()
  } finally {
    traced = await browser.stopTracing()
  }
  const trace: { traceEvents: Traced[] } = JSON.parse(traced.toString())
  // The thread of each process that runs a page's script.
  const pages = new Set(
    trace.traceEvents
      .filter(({ args }) => args?.name === 'CrRendererMain')
      .map(({ pid, tid }) => `${pid} ${tid}`),
  )
  const tasks = trace.traceEvents.filter(
    ({ name, pid, tid, tdur }) =>
      name === 'RunTask' && tdur !== undefined && pages.has(`${pid} ${tid}`),
  )
  assert.notEqual(tasks.length, 0, 'The trace has no tasks of a page')
  return Math.max(...tasks.map(({ tdur = 0 }) => tdur / 1000))
}

// The longest task of a page while it opens a score from the library for
// the first time, from the click until every line is laid out.
async function longestTaskOpening(page: Page, title: RegExp): Promise<number> {
  await page.goto(address)
  const link = page.getByRole('link', { name: title })
  await link.waitFor()
  await settle(page)
  return longestTask(page, async () => {
    await link.click()
    await page.locator('.systems svg').first().waitFor()
    await laidOut(page)
  })
}

// The first lines of both scores fill a screen and are the same music, so
// what the long one adds is all that can make its longest task longer. It
// is held to twice the short one's, taken in turn with it on the same
// machine, and to no number: laying the long score out whole in one task
// took over ten times as long.
test(
  'opening a score of 1,000 measures for the first time holds the page no more than twice as long as opening its first 40',
  measuringWork,
  async (t) => {
    const { page } = await openToEdit(await pieceOf(40))
    const context = page.context()
    await page.goBack()
    await page.locator('input[type=file]').setInputFiles({
      name: 'score.gakufu',
      mimeType: 'application/json',
      buffer: Buffer.from(scoreToFile(await pieceOf(1000))),
    })
    await page.locator('.systems svg').first().waitFor()
    await page.close()
    // Each opening is the first in a page of its own. One opening of each
    // score with no longer task shows that the app has none of its own.
    const longest = { short: [] as number[], long: [] as number[] }
    for (let opening = 0; opening < 3; opening += 1) {
      for (const [name, title] of [
        ['short', '40 measures'],
        ['long', '1000 measures'],
      ] as const) {
        const fresh = await context.newPage()
        longest[name].push(
          await longestTaskOpening(fresh, new RegExp(`^${title}`)),
        )
        await fresh.close()
      }
    }
    const [short, long] = [
      Math.min(...longest.short),
      Math.min(...longest.long),
    ]
    const seen =
      `${longest.long.map(Math.round).join(', ')} ms against ` +
      `${longest.short.map(Math.round).join(', ')} ms`
    t.diagnostic(`longest tasks: ${seen}`)
    assert.ok(long <= 2 * short, seen)
    await context.close()
  },
)

// Every measure of both scores changes, and the first lines of both fill
// a screen with the same music. The lines of the long one that are away
// from the screen wait for the page to be idle. Its undo was seen to take
// from 1.5 to 2.5 times as long as the short one's, and from 5.5 to 11
// times with every line planned again in the one task, so four times tells
// the two apart.
test(
  'undoing a change to every measure of 1,000 holds the page no more than four times as long as undoing it in the first 40',
  measuringWork,
  async (t) => {
    const short = await openToEdit(await pieceOf(40))
    const long = await openToEdit(await pieceOf(1000))
    const longest = { short: [] as number[], long: [] as number[] }
    for (const [name, { page }] of [
      ['short', short],
      ['long', long],
    ] as const) {
      await page.bringToFront()
      await page.keyboard.press('Control+a')
      // The first change and undo run code the browser has not compiled yet.
      for (let round = -1; round < 3; round += 1) {
        const beforeChange = await holdSaves(page)
        await page.keyboard.press('Shift+X')
        await laidOut(page)
        await saved(page, beforeChange)
        const beforeUndo = await holdSaves(page)
        const took = await longestTask(page, async () => {
          await page.keyboard.press('Control+z')
          await settle(page)
        })
        if (round >= 0) longest[name].push(took)
        await laidOut(page)
        await saved(page, beforeUndo)
      }
    }
    const seen =
      `${longest.long.map(Math.round).join(', ')} ms against ` +
      `${longest.short.map(Math.round).join(', ')} ms`
    t.diagnostic(`longest tasks: ${seen}`)
    assert.ok(Math.min(...longest.long) <= 4 * Math.min(...longest.short), seen)
    await short.page.context().close()
    await long.page.context().close()
  },
)
