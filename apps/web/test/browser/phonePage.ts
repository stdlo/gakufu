// What the tests of the app on a phone share: a narrow touch screen with
// the app open on it, tapped and never clicked or typed on but for text.

import assert from 'node:assert/strict'
import type { Page } from 'playwright'
import { openEmptyScore } from './begun.ts'
import { address, newContext } from './app.ts'
import { savedScore } from './savedScore.ts'

// The app on a phone, in pixels as wide as most iPhones unless said.
export async function openApp(
  width = 390,
  height = 844,
): Promise<{ page: Page; errors: string[] }> {
  const context = await newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
  })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(address)
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  return { page, errors }
}

// A phone and a tablet, each held upright.
export const UPRIGHT = [
  [390, 844],
  [820, 1180],
] as const

export async function press(page: Page, ...names: string[]): Promise<void> {
  for (const name of names) {
    await page.getByRole('button', { name, exact: true }).tap()
  }
}

// Presses Undo and Redo at the top of a score, and not the Undo that may stand
// beside what is said.
export async function stepWith(
  page: Page,
  ...names: ('Undo' | 'Redo')[]
): Promise<void> {
  const steps = page.getByRole('toolbar', { name: 'Undo and redo' })
  for (const name of names) await steps.getByRole('button', { name }).tap()
}

// The middle of what is selected.
async function selectedPoint(page: Page): Promise<Point | undefined> {
  const mark = page.locator('.overlay .selected').first()
  const box = (await mark.count()) > 0 && (await mark.boundingBox())
  return box
    ? { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    : undefined
}

// Opens the circle of what is selected, or else of the first note, as a finger
// does: a tap on it, and while the score is only viewed Change too.
async function openCircle(page: Page): Promise<void> {
  const { x, y } = (await selectedPoint(page)) ?? (await notehead(page, 0))
  // The buttons are pressed here faster than a finger can, and a tap too soon
  // after the last one on the same note would be a double tap.
  await page.waitForTimeout(400)
  const mode = await modeNow(page)
  await page.touchscreen.tap(x, y)
  if (mode === 'view') await press(page, 'Change')
  const circle = page.getByRole('menu')
  await circle.waitFor()
  // A tap on a note of a whole measure takes the note, and the middle the
  // measure again.
  if (mode === 'measures') {
    await circle.getByLabel(/Take the measure/).tap()
  }
}

// Closes the circle with what it is for still selected, as a tap beside it may
// not leave it, and without a key, which would have the app take it that there
// is a keyboard: “More” opens in its place, and is closed.
export async function closeCircle(page: Page): Promise<void> {
  await page.getByRole('menu').getByLabel('More', { exact: true }).tap()
  const more = page.locator('#more-selected')
  await more.getByRole('button', { name: 'Close' }).tap()
  // A choice that is made falls into the page, and lies over it till then.
  await page.locator('.circle.is-chosen').waitFor({ state: 'detached' })
}

const TABS = ['Notes', 'Words', 'Chords', 'Fingers', 'Marks']
const IN_SIGHT = [...TABS, 'Copy', 'Paste', 'Repeat', 'This measure']

// Goes to changing the score with a finger, with nothing open over it, or to
// something else by its name: a tab of the keyboard, or what More has, where what
// is not in sight is found by typing.
export async function change(page: Page, what?: string): Promise<void> {
  const mode = await modeNow(page)
  if (!what) {
    if (mode !== 'view') return
    await openCircle(page)
    await closeCircle(page)
    return
  }
  const keyboard = page.getByRole('toolbar', { name: 'Writing' })
  if (await keyboard.isVisible()) {
    if (TABS.includes(what)) return press(page, what)
    await press(page, mode === 'notes' ? 'More for this note' : 'Done')
  }
  if (mode !== 'notes') await chooseOnCircle(page, 'More')
  const more = page.locator('#more-selected')
  if (IN_SIGHT.includes(what)) {
    const row = more.getByRole('button', { name: new RegExp(`^${what}`) })
    return row.first().tap()
  }
  await more.getByRole('combobox', { name: 'Find anything' }).fill(what)
  await more.getByRole('option', { name: what }).first().tap()
}

// Taps choices of the circle one after another, and opens it first where it is
// not open.
export async function chooseOnCircle(
  page: Page,
  ...names: string[]
): Promise<void> {
  const circle = page.getByRole('menu')
  for (const name of names) {
    if (!(await circle.isVisible())) await openCircle(page)
    await circle.getByLabel(name, { exact: true }).tap()
  }
}

// Looks for something in the sheet about what is open.
export async function find(page: Page, words: string): Promise<void> {
  await press(page, 'More')
  await page.getByRole('combobox', { name: 'Find anything' }).fill(words)
}

// Copies the note that is picked or selected, which its circle has in More.
export async function copyNote(page: Page): Promise<void> {
  await change(page, 'Copy')
}

// The mode the editor is in, which a finger is shown no word for. What stands in
// for the editor while it is fetched has none.
export function modeNow(page: Page): Promise<string | null> {
  return page.locator('.editor[data-mode]').getAttribute('data-mode')
}

export async function openSample(page: Page, title: string): Promise<void> {
  await page.getByRole('link', { name: new RegExp(title) }).tap()
  await page.locator('.systems svg').first().waitFor()
}

export function newScore(page: Page, title: string): Promise<void> {
  return openEmptyScore(page, title)
}

// Makes a song of words with chords over them, which opens it.
export async function newSong(page: Page): Promise<void> {
  await press(page, 'Import', 'Paste a tab')
  await page.locator('[name=tab]').fill(`Paper Kites

[Verse 1]
G           Em              F
Paper kites above the lane, tied to a garden chair
F                   G/B      N.C.
Hold the string and count to ten, nobody is there`)
  await press(page, 'Make it')
  await page.locator('.song > .page').waitFor()
}

// The first staff's notes in a measure, as the library has them saved:
// 'G4 quarter', or 'rest half'.
export async function stored(page: Page, title: string, measure = 0) {
  const score = await savedScore(page, title)
  const events =
    score.parts[0]?.staves[0]?.measures[measure]?.voices[0]?.events ?? []
  return events.map(({ notes, duration }) => {
    const names = notes.map(({ step, octave }) => `${step}${octave}`).join(' ')
    return `${names || 'rest'} ${duration.base}`
  })
}

// How many notes, rests, or chords are selected.
export function selectedCount(page: Page): Promise<number> {
  return page.locator('.overlay .selected').count()
}

// How far the music is scrolled down.
export function scrolled(page: Page): Promise<number> {
  return page.locator('.sheet').evaluate((sheet) => sheet.scrollTop)
}

// The middle of the nth notehead of the page.
export async function notehead(page: Page, index: number) {
  const box = await page
    .locator('.systems .vf-notehead')
    .nth(index)
    .boundingBox()
  assert.ok(box)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

export type Point = { x: number; y: number }

// A finger that comes down, goes on, and is lifted when it is told to, as a
// touch screen reports it, and a second one beside it.
export async function fingerOn(page: Page) {
  const session = await page.context().newCDPSession(page)
  let at: Point = { x: 0, y: 0 }
  const send = (
    type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
    on: Point[],
  ) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: on.map((point, id) => ({ ...point, id })),
    })
  const goTo = async (to: Point) => {
    const from = at
    for (let step = 1; step <= 5; step += 1) {
      at = {
        x: from.x + ((to.x - from.x) * step) / 5,
        y: from.y + ((to.y - from.y) * step) / 5,
      }
      await send('touchMove', [at])
    }
  }
  return {
    goTo,
    by: (x: number, y: number) => goTo({ x: at.x + x, y: at.y + y }),
    down: async (point: Point) => {
      at = point
      await send('touchStart', [at])
    },
    second: (point: Point) => send('touchStart', [at, point]),
    up: () => send('touchEnd', []),
    // The browser takes the finger away, as for a call that comes in.
    cancel: () => send('touchCancel', []),
  }
}

// Taps with several fingers at once, each where it is given. Every finger slips
// sideways by `slip` pixels before they are lifted, after `heldFor`
// milliseconds.
export async function tapWith(
  page: Page,
  fingers: Point[],
  slip = 0,
  heldFor = 0,
): Promise<void> {
  const session = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', by: number) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints:
        type === 'touchEnd'
          ? []
          : fingers.map(({ x, y }, id) => ({ x: x + by, y, id })),
    })
  await send('touchStart', 0)
  if (slip !== 0) await send('touchMove', slip)
  if (heldFor > 0) await page.waitForTimeout(heldFor)
  await send('touchEnd', slip)
  await session.detach()
}

// The seconds between two frames of a screen that draws sixty a second.
const FRAME = 1 / 60

// Draws a finger, or each of two, from one place to another, as a touch
// screen reports it. The second comes down after the first.
export async function swipe(
  page: Page,
  ...fingers: { from: Point; to: Point }[]
): Promise<void> {
  const session = await page.context().newCDPSession(page)
  // Each report is stamped a frame after the one before. How far a lifted
  // finger throws what it moved follows from how fast it went, and without
  // a stamp that is how fast the machine happened to send the reports.
  const down = Date.now() / 1000
  let reports = 0
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at: Point[]) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: at.map((point, id) => ({ ...point, id })),
      timestamp: down + FRAME * reports++,
    })
  const starts = fingers.map(({ from }) => from)
  for (const [index] of fingers.entries()) {
    await send('touchStart', starts.slice(0, index + 1))
  }
  for (let step = 1; step <= 10; step += 1) {
    await send(
      'touchMove',
      fingers.map(({ from, to }) => ({
        x: from.x + ((to.x - from.x) * step) / 10,
        y: from.y + ((to.y - from.y) * step) / 10,
      })),
    )
  }
  await send('touchEnd', [])
}

// Draws a finger as `swipe` does, and waits for what it set scrolling to
// stop: a finger that is lifted leaves what it threw going on for a while,
// and a tap then only stops it. The page says when each thing that scrolls
// has come to rest.
export async function swipeToRest(
  page: Page,
  ...fingers: { from: Point; to: Point }[]
): Promise<void> {
  const scrolling = await page.evaluateHandle(() => {
    const going = new Set<EventTarget | null>()
    const watching = new AbortController()
    const heard = { capture: true, signal: watching.signal }
    document.addEventListener(
      'scroll',
      ({ target }) => going.add(target),
      heard,
    )
    document.addEventListener(
      'scrollend',
      ({ target }) => going.delete(target),
      heard,
    )
    return { going, watching }
  })
  await swipe(page, ...fingers)
  await scrolling.evaluate(
    ({ going, watching }) =>
      new Promise<void>((resolve) => {
        const look = () => {
          if (going.size > 0) {
            requestAnimationFrame(look)
            return
          }
          watching.abort()
          resolve()
        }
        // What the finger moved has said so by the frame after the next.
        requestAnimationFrame(() => requestAnimationFrame(look))
      }),
  )
}

// What on the page a finger or a screen reader would have trouble with:
// a control with no name, one smaller than a fingertip, and a text box that
// Safari would zoom into.
export function troubles(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = []
    const controls = document.querySelectorAll<HTMLElement>(
      'button, input, select, textarea, summary, a:not(.import-pdf a), ' +
        '.fretboard .pick',
    )
    for (const control of controls) {
      if (!control.checkVisibility()) continue
      const label = control.closest('label')
      const name =
        control.getAttribute('aria-label') ??
        (label ?? control).textContent?.trim() ??
        ''
      if (name === '') found.push(`no name: ${control.outerHTML}`)
      const target = (label ?? control).getBoundingClientRect()
      // The browser lays out in sixty-fourths of a pixel, and may be one short.
      const [width, height] = [target.width, target.height].map(Math.round)
      if (Number(width) < 44 || Number(height) < 44) {
        found.push(`${name} is ${target.width} by ${target.height}`)
      }
      const isText = control.matches('input, select, textarea')
      if (
        isText &&
        Number.parseFloat(getComputedStyle(control).fontSize) < 16
      ) {
        found.push(`${name} has letters under 16 pixels`)
      }
    }
    return found
  })
}

// What is wider than the screen, and so slides sideways.
export function sliding(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    ['html', '.sheet', '.foot', '.cells'].filter((selector) => {
      const box = document.querySelector(selector)
      return box && box.scrollWidth > box.clientWidth
    }),
  )
}

export async function assertUsable(page: Page, shown: string): Promise<void> {
  // The circle grows as it opens and shrinks as it closes, and is pressed at the
  // size it grows to.
  await page
    .locator('.circle')
    .evaluateAll((all) =>
      Promise.allSettled(
        all
          .flatMap((circle) => circle.getAnimations({ subtree: true }))
          .map((motion) => motion.finished),
      ),
    )
  assert.deepEqual(await troubles(page), [], shown)
  assert.deepEqual(await sliding(page), [], shown)
}

// What can be slid in what is open over the page: sideways never, and up
// and down only when it is taller than the screen leaves it.
export function slides(page: Page, id: string) {
  return page.locator(`#${id} > .popover-body`).evaluate((body) => ({
    sideways: body.scrollWidth > body.clientWidth,
    upAndDown: body.scrollHeight > body.clientHeight,
  }))
}

// Has the screen's edges covered as far in as is said, as a phone's round
// corners and the system's bar cover them.
export async function coverEdges(
  page: Page,
  insets: { top?: number; left?: number; right?: number; bottom?: number },
): Promise<void> {
  const session = await page.context().newCDPSession(page)
  await session.send('Emulation.setSafeAreaInsetsOverride', { insets })
  // The bars fit themselves to the room that is left in the next frame.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
}

// Has a keyboard on the screen, which leaves the page its height and makes less
// of it seen, or takes it away where all of the page is seen.
export async function showKeyboard(
  page: Page,
  height: number,
  offsetTop: number,
): Promise<void> {
  await page.evaluate(
    (seen) => {
      const viewport = window.visualViewport
      if (!viewport) throw new Error('The browser has no visual viewport')
      for (const [name, value] of Object.entries(seen)) {
        Object.defineProperty(viewport, name, { value, configurable: true })
      }
      viewport.dispatchEvent(new Event('resize'))
    },
    { height, offsetTop },
  )
}

// How much larger than its own size the browser shows the page, with the bars,
// and how much larger the music or a book's pages are in it.
export function scales(page: Page): Promise<{ page: number; music: number }> {
  return page.evaluate(() => {
    const music = document.querySelector<HTMLElement>('.sheet, .pages')
    return {
      page: window.visualViewport?.scale ?? 1,
      music: Number(music?.dataset.larger ?? 1),
    }
  })
}

// Where each thing that a finger could move has been scrolled to, across and
// down, and where the bars stand.
export function places(page: Page): Promise<Record<string, number>> {
  return page.evaluate(() => {
    const found: Record<string, number> = {}
    for (const box of document.querySelectorAll('*')) {
      const name = box === document.body ? 'page' : box.className
      if (box.scrollLeft !== 0) found[`${name} across`] = box.scrollLeft
      if (box.scrollTop !== 0) found[`${name} down`] = box.scrollTop
    }
    const bars =
      '.bar.top, .cells, .status, .popover:popover-open, .song-head, .song-foot'
    for (const bar of document.querySelectorAll(bars)) {
      const name = bar.className || bar.localName
      found[`the place of ${name}`] = bar.getBoundingClientRect().top
    }
    return found
  })
}

// Notes from now on, at each frame with something open in it, where every bar
// stands and how large it is, and the way back that is on one, where that is
// not as at the frame before.
export async function noteBars(page: Page): Promise<void> {
  await page.evaluate(() => {
    const noted: string[][] = []
    window.barsNoted = noted
    const bars =
      '.window, .bar, .report, .cells, .status, .bar .way-back, .cells > a'
    requestAnimationFrame(function note() {
      requestAnimationFrame(note)
      const open = document.querySelector('.editor')
      if (!open) return
      const now = [...open.querySelectorAll(bars)]
        .filter((bar) => bar.checkVisibility({ visibilityProperty: true }))
        .map((bar) => {
          const { x, y, width, height } = bar.getBoundingClientRect()
          const at = [x, y, width, height].map((side) => Math.round(side))
          return `${bar.className}: ${at.join(' ')}`
        })
      if (noted.at(-1)?.join() !== now.join()) noted.push(now)
    })
  })
}

// What was noted, up to a frame that begins now.
export function barsNoted(page: Page): Promise<string[][]> {
  return page.evaluate(
    () =>
      new Promise<string[][]>((resolve) => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => resolve(window.barsNoted ?? [])),
        )
      }),
  )
}

// What has moved between one time and another.
export function moved(
  before: Record<string, number>,
  after: Record<string, number>,
): string[] {
  return Object.keys({ ...before, ...after }).filter(
    (name) => before[name] !== after[name],
  )
}

declare global {
  interface Window {
    // Where the bars stood, each time that changed, where a test notes it.
    barsNoted?: string[][]
  }
}
