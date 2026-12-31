// The page going with the sound while a score plays, frame by frame, on a
// phone and, where a mouse is needed, on a desk. How it turns while reading,
// and with a passage there, is in `tablet.test.ts`.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  newScore,
  scoreToFile,
  setMeasureMeta,
  writeEvents,
  type Event,
} from '@gakufu/core'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Page } from 'playwright'
import { openApp as openDesk } from './editorPage.ts'
import {
  notehead,
  openApp,
  openSample,
  press,
  scales,
  swipe,
  swipeToRest,
} from './phonePage.ts'

const QUARTERS = { base: 'quarter', count: 4 } as const
const THIRTY_SECONDS = { base: '32nd', count: 32 } as const

// Opens a piano score of 40 measures of one length of note, at a tempo where
// a measure takes half a second.
async function openPiece(
  page: Page,
  { base, count }: typeof QUARTERS | typeof THIRTY_SECONDS = QUARTERS,
): Promise<void> {
  const measures = 40
  const note: Omit<Event, 'id'> = {
    duration: { base, dots: 0 },
    notes: [{ step: 'G', alter: 0, octave: 4 }],
  }
  const { score } = writeEvents(
    newScore({
      id: 'piece',
      title: 'Piece',
      instrument: 'piano',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures,
    }),
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    Array.from({ length: measures * count }, () => note),
  )
  await page.locator('input[type=file]').setInputFiles({
    name: 'Piece.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(setMeasureMeta(score, 0, { tempo: 480 }))),
  })
  await page.locator('.systems svg').first().waitFor()
}

async function play(page: Page): Promise<void> {
  await press(page, 'Play')
  await page.locator('.playhead').waitFor()
}

type Frame = {
  // How far the music is from the left of the screen, and how far down the
  // page is scrolled.
  left: number
  down: number
  // The line of music that sounds, from 0, and whether all of it shows, clear
  // of the bar a mouse has over the page's foot.
  line: number
  isWhole: boolean
  // How far across and down the part that is zoomed into starts, and whether
  // what sounds is in it.
  window: string
  isInWindow: boolean
}

// Every frame that is drawn in so many seconds, as it is drawn.
function frames(page: Page, seconds: number): Promise<Frame[]> {
  return page.evaluate(
    (milliseconds) =>
      new Promise<Frame[]>((resolve) => {
        const found: Frame[] = []
        const until = performance.now() + milliseconds
        const sheet = document.querySelector('.sheet')
        const music = document.querySelector('.systems')
        const mark = document.querySelector('.playhead')
        const zoomed = window.visualViewport
        if (!sheet || !music || !mark || !zoomed) return
        requestAnimationFrame(function look(now) {
          const screen = sheet.getBoundingClientRect()
          const at = mark.getBoundingClientRect()
          const middle = (at.top + at.bottom) / 2
          const lines = [...music.children].map((line) =>
            line.getBoundingClientRect(),
          )
          const line = lines.findIndex(
            ({ top, bottom }) => middle >= top && middle < bottom,
          )
          const sounding = lines[line]
          const bar = document.querySelector('.bar.under')
          const foot = bar?.getBoundingClientRect().top ?? screen.bottom
          found.push({
            left: music.getBoundingClientRect().left,
            down: sheet.scrollTop,
            line,
            isWhole:
              sounding !== undefined &&
              sounding.top >= screen.top - 2 &&
              sounding.bottom <= foot + 2,
            window: `${zoomed.offsetLeft}, ${zoomed.offsetTop}`,
            isInWindow:
              at.left >= zoomed.offsetLeft &&
              at.left <= zoomed.offsetLeft + zoomed.width &&
              middle >= zoomed.offsetTop &&
              middle <= zoomed.offsetTop + zoomed.height,
          })
          if (now < until) requestAnimationFrame(look)
          else resolve(found)
        })
      }),
    seconds * 1000,
  )
}

// What a value was, one after another, as it changed.
function changes<Value>(values: Value[]): Value[] {
  return values.filter((value, index) => value !== values[index - 1])
}

for (const [name, notes, lines] of [
  ['whose lines hold two measures', QUARTERS, 6],
  ['whose measures fill a line each', THIRTY_SECONDS, 12],
] as const) {
  test(`the page of a score ${name} never moves sideways as it plays, and moves down once for a screenful`, async () => {
    const { page, errors } = await openApp()
    await openPiece(page, notes)
    await play(page)
    const seen = await frames(page, 6.5)
    assert.equal(changes(seen.map(({ left }) => left)).length, 1)
    assert.ok(changes(seen.map(({ line }) => line)).length >= lines)
    const heights = changes(seen.map(({ down }) => down))
    // Three lines at least fit the screen.
    assert.ok(heights.length >= 2 && heights.length <= 1 + lines / 3)
    assert.deepEqual(
      heights,
      heights.toSorted((a, b) => a - b),
    )
    assert.equal(seen.filter(({ isWhole }) => !isWhole).length, 0)
    assert.deepEqual(errors, [])
  })
}

for (const [across, open] of [
  ['both staves of a piano', openPiece],
  [
    'a guitar’s staff and its tablature',
    (page: Page) => openSample(page, 'Study in A minor'),
  ],
] as const) {
  test(`the line at what sounds reaches across ${across}`, async () => {
    const { page, errors } = await openApp()
    await open(page)
    await play(page)
    const { line, staves } = await page.evaluate(() => {
      const reach = (element: Element) => {
        const { top, bottom } = element.getBoundingClientRect()
        return { top, bottom }
      }
      const mark = document.querySelector('.playhead')
      if (!mark) throw new Error('Nothing sounds')
      return {
        line: reach(mark),
        staves: [...document.querySelectorAll('.systems .vf-stave')]
          .slice(0, 2)
          .map(reach),
      }
    })
    const [upper, lower] = staves
    assert.ok(upper && lower && lower.top > upper.bottom)
    assert.ok(line.top <= upper.top, `${line.top} is under ${upper.top}`)
    assert.ok(line.bottom >= lower.bottom, `${line.bottom}, ${lower.bottom}`)
    assert.deepEqual(errors, [])
  })
}

test('a passage of two lines that fits the screen is brought up as it starts to repeat, and the page then stays', async () => {
  const { page, errors } = await openApp()
  await openPiece(page)
  // From the last measure of a line that is cut off by the screen's foot to
  // the first of the next.
  const { x, y } = await notehead(page, 0)
  await page.touchscreen.tap(x, y)
  for (let note = 0; note < 7 * 4; note += 1) {
    await page.keyboard.press('ArrowRight')
  }
  for (let note = 0; note < 7; note += 1) {
    await page.keyboard.press('Shift+ArrowRight')
  }
  await page.locator('.sheet').evaluate((sheet) => sheet.scrollTo(0, 0))
  await page.keyboard.press('%')
  await page.locator('.passage').nth(1).waitFor()
  await page.locator('.playhead').waitFor()
  // Three rounds.
  const seen = await frames(page, 3)
  assert.equal(changes(seen.map(({ down }) => down)).length, 1)
  assert.ok(changes(seen.map(({ line }) => line)).length >= 5)
  assert.equal(seen.filter(({ isWhole }) => !isWhole).length, 0)
  assert.deepEqual(errors, [])
})

test('what sounds stays in sight when something takes room from the score', async () => {
  const { page, errors } = await openApp()
  await openPiece(page)
  await play(page)
  // On the third line, which the screen then has no room for.
  await page.waitForFunction(() => {
    const line = document.querySelector('.systems')?.children[2]
    const mark = document.querySelector('.playhead')
    if (!line || !mark) return false
    return mark.getBoundingClientRect().top > line.getBoundingClientRect().top
  })
  await page.setViewportSize({ width: 390, height: 480 })
  await page.waitForFunction(
    () => (document.querySelector('.sheet')?.scrollTop ?? 0) > 0,
  )
  const seen = await frames(page, 1.5)
  assert.equal(seen.filter(({ isWhole }) => !isWhole).length, 0)
  assert.deepEqual(errors, [])
})

function scrollBar(page: Page): Promise<string> {
  return page
    .locator('.sheet')
    .evaluate((sheet) => getComputedStyle(sheet).scrollbarWidth)
}

test(
  'a finger that scrolls away from what sounds has the page to itself, until what sounds is on the screen again',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openPiece(page)
    await play(page)
    await page.locator('.sheet[data-follows]').waitFor()
    assert.equal(await scrollBar(page), 'none')

    const session = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchEnd') =>
      session.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchStart' ? [{ x: 195, y: 500 }] : [],
      })
    // A finger that rests on the page holds it, and has the scroll bar.
    await touch('touchStart')
    await page.locator('.sheet:not([data-follows])').waitFor()
    assert.equal(await scrollBar(page), 'auto')
    const held = await frames(page, 4)
    assert.deepEqual(changes(held.map(({ down }) => down)), [0])
    assert.ok(held.some(({ isWhole }) => !isWhole))
    // It scrolled nothing, so the page goes on with the sound.
    await touch('touchEnd')
    await page.waitForFunction(
      () => (document.querySelector('.sheet')?.scrollTop ?? 0) > 0,
    )

    // Back to the top, while the sound goes on under the screen.
    await swipeToRest(page, {
      from: { x: 195, y: 100 },
      to: { x: 195, y: 700 },
    })
    const away = await frames(page, 1.5)
    assert.deepEqual(changes(away.map(({ down }) => down)), [0])
    assert.ok(away.every(({ isWhole }) => !isWhole))

    // On to the line that sounds, and from there with it.
    await page.evaluate(() => {
      const top = document
        .querySelector('.playhead')
        ?.getBoundingClientRect().top
      document.querySelector('.sheet')?.scrollBy(0, (top ?? 0) - 100)
    })
    const back = await frames(page, 4)
    assert.ok(changes(back.map(({ down }) => down)).length >= 2)
    assert.equal(back.at(-1)?.isWhole, true)
    assert.deepEqual(errors, [])
  },
)

test(
  'a page that is laid out anew while a finger scrolls it away from what sounds stays where the finger leaves it',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openPiece(page)
    await play(page)
    await page.waitForFunction(
      () => (document.querySelector('.sheet')?.scrollTop ?? 0) > 0,
    )
    const session = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
      session.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: y === undefined ? [] : [{ x: 195, y }],
      })
    // It comes down clear of the bar at the head of the page.
    await touch('touchStart', 130)
    for (let y = 150; y <= 830; y += 20) await touch('touchMove', y)
    const height = () =>
      page.locator('.sheet').evaluate(({ clientHeight }) => clientHeight)
    const before = await height()
    await page.setViewportSize({ width: 390, height: 600 })
    await page.waitForFunction(
      (was) => document.querySelector('.sheet')?.clientHeight !== was,
      before,
    )
    await touch('touchEnd')
    // What the finger threw goes on until it comes to rest.
    const left = await page.locator('.sheet').evaluate(
      (sheet) =>
        new Promise<number>((resolve) => {
          let [top, still] = [sheet.scrollTop, 0]
          const look = () => {
            still = sheet.scrollTop === top ? still + 1 : 0
            top = sheet.scrollTop
            if (still < 6) requestAnimationFrame(look)
            else resolve(top)
          }
          look()
        }),
    )
    const away = await frames(page, 1.5)
    assert.deepEqual(changes(away.map(({ down }) => down)), [left])
    assert.ok(away.every(({ isWhole }) => !isWhole))
    assert.deepEqual(errors, [])
  },
)

test(
  'the part of the page that is zoomed into goes along a line in steps, and on to the next',
  chromiumOnly('Only Chromium lets a test zoom into the page'),
  async () => {
    const { page, errors } = await openApp()
    await openPiece(page)
    await play(page)
    const session = await page.context().newCDPSession(page)
    await session.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 })
    const seen = await frames(page, 3)
    const windows = changes(seen.map(({ window }) => window))
    // Three lines, each with a step or two along it and one back.
    assert.ok(windows.length >= 4 && windows.length <= 10, windows.join('; '))
    // A step is taken in the frame that what sounds has left the window in.
    assert.ok(
      seen.filter(({ isInWindow }) => !isInWindow).length <= windows.length,
    )
    assert.equal(changes(seen.map(({ left }) => left)).length, 1)
    assert.deepEqual(errors, [])
  },
)

test(
  'music made larger with two fingers goes along a line in steps, and on to the next, with the bars where they are',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openPiece(page)
    const { x, y } = await notehead(page, 0)
    await swipe(
      page,
      { from: { x: x + 20, y }, to: { x, y } },
      { from: { x: x + 60, y }, to: { x: x + 80, y } },
    )
    assert.deepEqual(await scales(page), { page: 1, music: 2 })
    await play(page)
    const seen = await frames(page, 3)
    // Three lines, each with a step or two along it and one back.
    const steps = changes(seen.map(({ left }) => left))
    assert.ok(steps.length >= 4 && steps.length <= 10, steps.join('; '))
    assert.ok(
      seen.filter(({ isInWindow }) => !isInWindow).length <= steps.length,
    )
    assert.equal(changes(seen.map(({ window }) => window)).length, 1)
    assert.deepEqual(errors, [])
  },
)

test(
  'a tap on the page with a thumb on the bar under it leaves the page going with the sound',
  chromiumOnly('Only Chromium lets a test put two fingers on the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openPiece(page)
    await play(page)
    const foot = await page.locator('.foot').boundingBox()
    assert.ok(foot)
    const thumb = { x: 4, y: foot.y + foot.height / 2, id: 0 }
    const finger = { x: 195, y: 500, id: 1 }
    const session = await page.context().newCDPSession(page)
    const touch = (
      type: 'touchStart' | 'touchEnd',
      touchPoints: (typeof thumb)[],
    ) => session.send('Input.dispatchTouchEvent', { type, touchPoints })
    await touch('touchStart', [thumb])
    await touch('touchStart', [thumb, finger])
    await page.locator('.sheet:not([data-follows])').waitFor()
    // The finger is lifted, and the thumb after it.
    await touch('touchEnd', [finger])
    await page.locator('.sheet[data-follows]').waitFor()
    await touch('touchEnd', [])
    await page.waitForFunction(
      () => (document.querySelector('.sheet')?.scrollTop ?? 0) > 0,
    )
    assert.deepEqual(errors, [])
  },
)

test('the line that sounds is clear of the bar a mouse has over the foot of the page', async () => {
  const { page, errors } = await openDesk()
  await page.setViewportSize({ width: 1280, height: 625 })
  await openPiece(page)
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  const { x, y } = await notehead(page, 0)
  await page.mouse.click(x, y)
  await page.locator('.bar.under').waitFor()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.locator('.playhead').waitFor()
  const seen = await frames(page, 8)
  assert.ok(changes(seen.map(({ down }) => down)).length >= 2)
  assert.equal(seen.filter(({ isWhole }) => !isWhole).length, 0)
  assert.deepEqual(errors, [])
})

test('a page made wider as it plays stays with what sounds, and goes to a note that is selected then', async () => {
  const { page, errors } = await openApp()
  await openPiece(page)
  const { x, y } = await notehead(page, 0)
  await page.touchscreen.tap(x, y)
  await page.locator('.overlay .selected').waitFor()
  await play(page)
  await page.waitForFunction(
    () => (document.querySelector('.sheet')?.scrollTop ?? 0) > 0,
  )
  const watched = frames(page, 1.5)
  await page.setViewportSize({ width: 430, height: 844 })
  const seen = await watched
  const heights = changes(seen.map(({ down }) => down))
  assert.deepEqual(
    heights,
    heights.toSorted((a, b) => a - b),
  )
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(() => {
    const note = document.querySelector('.overlay .selected')
    const sheet = document.querySelector('.sheet')
    if (!note || !sheet) return false
    const { top } = note.getBoundingClientRect()
    return top >= sheet.getBoundingClientRect().top
  })
  assert.deepEqual(errors, [])
})

test('a line that an edit gives the measure that sounds, off the screen, is brought up at once', async () => {
  const { page, errors } = await openDesk()
  // Room for the first line, and not for the next.
  await page.setViewportSize({ width: 700, height: 480 })
  await openPiece(page)
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  // The first measure of the five on the first line.
  const { x, y } = await notehead(page, 0)
  await page.mouse.click(x, y)
  for (let note = 0; note < 3; note += 1) {
    await page.keyboard.press('Shift+ArrowRight')
  }
  const last = await notehead(page, 4 * 4)
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.waitForFunction((across) => {
    const mark = document.querySelector('.playhead')
    return mark !== null && mark.getBoundingClientRect().left >= across
  }, last.x)
  // As 32nd notes with rests it is wider, and the line has no room for the
  // last measure, which sounds.
  await page.keyboard.press('2')
  const seen = await frames(page, 1.5)
  const next = seen.filter(({ line }) => line === 1)
  assert.ok(next.length > 0)
  assert.equal(next.filter(({ isWhole }) => !isWhole).length, 0)
  assert.deepEqual(errors, [])
})

test('the page goes on with the sound that comes to a line a person scrolled partly past, on a screen of about one line', async () => {
  const { page, errors } = await openApp(844, 390)
  await openPiece(page)
  await play(page)
  await page.locator('.sheet[data-follows]').waitFor()
  await page.evaluate(() => {
    const sheet = document.querySelector('.sheet')
    const line = document.querySelector('.systems')?.children[2]
    if (!sheet || !line) return
    const down =
      line.getBoundingClientRect().top - sheet.getBoundingClientRect().top
    sheet.scrollBy(0, down + 30)
  })
  const seen = await frames(page, 9)
  const heights = changes(seen.map(({ down }) => down))
  // Never back to the start of the line that was scrolled past.
  assert.deepEqual(
    heights,
    heights.toSorted((a, b) => a - b),
  )
  assert.ok(heights.length >= 2)
  assert.equal(seen.at(-1)?.isWhole, true)
  assert.deepEqual(errors, [])
})
