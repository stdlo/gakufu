// Writing on the pages of a book, with a pencil and without one.

import { goOn } from './editorPage.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Locator, Page } from 'playwright'
import { address } from './app.ts'
import { BOOK, photosOf, standInForReader } from './bookPages.ts'
import {
  button,
  chooseFiles,
  inSight,
  keepPages,
  NARROW_PHONE,
  ON_ITS_SIDE,
  openApp,
  openMenu,
  openRow,
  shows,
  stored,
  toLibrary,
  until,
  UPRIGHT,
} from './keptBook.ts'
import { madePage, photoOf, printedPdf, scannedPdf } from './madeBook.ts'
import { scales } from './phonePage.ts'

type Place = [x: number, y: number]

// How wide the side of a hand and the tip of a finger are, in CSS pixels.
const HAND = 90
const FINGER = 40

const PENCIL = chromiumOnly('Only Chromium lets a test hold a pencil.')

const ONE_SCAN = await scannedPdf([madePage({ space: 10 })])

// The lines that are in sight, but for one that is still being written.
function lines(page: Page): Locator {
  return page.locator('.written:not([data-near]) .marks path:not(:last-child)')
}

// The line that is being written.
function lineInHand(page: Page): Locator {
  return page.locator('.written:not([data-near]) .marks path:last-child')
}

// Resolves once so many lines are in sight. A dot, and a line that is level,
// have no height, and so are not in sight to Playwright.
async function haveLines(page: Page, count: number): Promise<void> {
  await until(async () => (await lines(page).count()) === count)
}

function tools(page: Page): Locator {
  return page.getByRole('toolbar', { name: 'Writing' })
}

// A pencil, and a hand's touches beside it, as the browser's own input.
async function pencilOn(page: Page) {
  const session = await page.context().newCDPSession(page)
  const send = (
    type: 'mousePressed' | 'mouseMoved' | 'mouseReleased',
    [x, y]: Place,
  ) =>
    session.send('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button: 'left',
      buttons: type === 'mouseReleased' ? 0 : 1,
      clickCount: 1,
      pointerType: 'pen',
    })
  const fingers = (
    type: 'touchStart' | 'touchMove',
    size: number,
    ...places: Place[]
  ) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: places.map(([x, y], id) => ({
        x,
        y,
        id,
        radiusX: size / 2,
        radiusY: size / 2,
      })),
    })
  const pencil = {
    session,
    fingers,
    down: (place: Place) => send('mousePressed', place),
    move: (place: Place) => send('mouseMoved', place),
    lift: (place: Place) => send('mouseReleased', place),
    async write(...places: [Place, ...Place[]]) {
      await pencil.down(places[0])
      for (const place of places.slice(1)) await pencil.move(place)
      await pencil.lift(places.at(-1) ?? places[0])
    },
    async press(name: string) {
      await pencil.write(await centreOf(button(page, name)))
    },
    // Resolves once a finger is no longer taken for the hand that wrote.
    rest: () => page.waitForTimeout(600),
    // The side of a hand, or with a smaller size a finger.
    touch: (place: Place, size = HAND) => fingers('touchStart', size, place),
    moveHand: (place: Place, size = HAND) => fingers('touchMove', size, place),
    liftHand: () =>
      session.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [],
      }),
  }
  return pencil
}

function centreOf(shown: Locator): Promise<Place> {
  return shown.evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect()
    return [(left + right) / 2, (top + bottom) / 2]
  })
}

// Waits until so many lines are stored, and not only shown.
async function areStored(page: Page, count: number): Promise<void> {
  await until(async () => (await stored(page)).marks === count)
}

test(
  'the pencil writes where it touches with nothing turned on, its tap is a dot, and a finger still turns the page',
  PENCIL,
  async () => {
    const { page, errors } = await openApp()
    await keepPages(page, printedPdf(2))
    assert.equal(await tools(page).count(), 0)
    const pencil = await pencilOn(page)
    await pencil.down([300, 400])
    await pencil.move([310, 420])
    // It is seen before the pencil is lifted.
    assert.match((await lineInHand(page).getAttribute('d')) ?? '', /^M\d/)
    await pencil.lift([310, 420])
    await haveLines(page, 1)
    // Where a finger's tap turns the page, and where it takes the bars away.
    await pencil.write([780, 600])
    await pencil.write([410, 600])
    assert.equal(await lines(page).count(), 3)
    assert.equal(await page.locator('.editor[data-full-screen]').count(), 0)
    const [x, y] = await centreOf(lines(page).nth(1))
    assert.ok(Math.hypot(x - 780, y - 600) < 1, `${x}, ${y}`)
    await shows(page, 'Page 1')
    await tools(page).waitFor()

    await page.waitForTimeout(600)
    await page.touchscreen.tap(780, 600)
    await shows(page, 'Page 2')
    assert.equal(await lines(page).count(), 0)
    assert.equal(await tools(page).count(), 0)
    await page.touchscreen.tap(40, 600)
    await shows(page, 'Page 1')
    assert.equal(await lines(page).count(), 3)
    assert.deepEqual(errors, [])
  },
)

test(
  'a line goes on to where the browser expects the pencil next while it is written, and is kept only as far as the pencil went',
  PENCIL,
  async () => {
    const { page, errors } = await openApp()
    await keepPages(page, printedPdf(1))
    // The browser expects this pencil 40 pixels to the right of where it is.
    await page.evaluate(() => {
      PointerEvent.prototype.getPredictedEvents = function () {
        const { clientX, clientY, pointerId, pointerType } = this
        const next = { clientX: clientX + 40, clientY, pointerId, pointerType }
        return [new PointerEvent('pointermove', next)]
      }
    })
    const widthOf = (line: Locator) =>
      line.evaluate((path: SVGPathElement) => path.getBBox().width)
    const pencil = await pencilOn(page)
    await pencil.down([300, 400])
    await pencil.move([340, 420])
    const inHand = await widthOf(lineInHand(page))
    await pencil.lift([340, 420])
    await haveLines(page, 1)
    const kept = await widthOf(lines(page))
    assert.equal(Math.round((inHand / kept) * 100) / 100, 2)
    assert.deepEqual(errors, [])
  },
)

test(
  'a hand that rests on the page before, while, and after the pencil writes draws nothing, turns nothing, and presses nothing',
  PENCIL,
  async () => {
    const { page } = await openApp()
    await keepPages(page, printedPdf(3))
    const pencil = await pencilOn(page)
    await pencil.touch([780, 800])
    await pencil.down([500, 600])
    await pencil.move([520, 640])
    await pencil.lift([520, 640])
    await pencil.liftHand()
    await pencil.touch([780, 800])
    await pencil.liftHand()
    // Later too, by how wide it is, on the tools as on the page.
    await pencil.rest()
    await pencil.touch([780, 800])
    await pencil.liftHand()
    await pencil.touch(await centreOf(button(page, 'Clear page 1')))
    await pencil.liftHand()
    await page.waitForTimeout(100)
    await shows(page, 'Page 1')
    assert.equal(await lines(page).count(), 1)
    await pencil.touch([780, 800], FINGER)
    await pencil.liftHand()
    await shows(page, 'Page 2')
    // And once the tools are gone, though it comes down bit by bit.
    assert.equal(await tools(page).count(), 0)
    await pencil.touch([780, 800])
    await pencil.liftHand()
    await pencil.touch([780, 800], FINGER)
    await pencil.moveHand([740, 800])
    await pencil.moveHand([680, 800])
    await pencil.liftHand()
    await page.waitForTimeout(100)
    await shows(page, 'Page 2')
    // Nor before the pencil has touched a score that is opened later.
    await page.reload()
    await shows(page, 'Page 2')
    await pencil.touch([780, 800])
    await pencil.liftHand()
    await page.waitForTimeout(100)
    await shows(page, 'Page 2')
  },
)

test(
  'on a curled page a line written beside a resting hand stays where it was written, and the hand does not show the page as it was',
  PENCIL,
  async () => {
    const { page } = await openApp()
    await keepPages(page, photoOf(madePage({ space: 9 }), 'one.png'))
    const pencil = await pencilOn(page)
    const asItWas = page.locator('.screen.over')
    // Nothing tells the first touch from a finger's, which holds the page.
    await pencil.touch([300, 900])
    await asItWas.waitFor()
    await pencil.down([600, 1000])
    await pencil.move([660, 1000])
    await pencil.move([740, 1000])
    const sides = (line: Locator) =>
      line.evaluate((path) => {
        const { left, right, top, bottom } = path.getBoundingClientRect()
        return [left, right, top, bottom]
      })
    const written = await sides(lineInHand(page))
    await pencil.lift([740, 1000])
    await haveLines(page, 1)
    const kept = await sides(lines(page))
    for (const [at, side] of kept.entries()) {
      assert.ok(Math.abs(side - (written[at] ?? 0)) < 1, `${written} ${kept}`)
    }
    await pencil.liftHand()
    await pencil.rest()
    await pencil.touch([300, 900])
    await page.waitForTimeout(700)
    assert.equal(await asItWas.count(), 0)
  },
)

test(
  'the tools go by themselves, and the pencil then writes, whatever it did last',
  PENCIL,
  async () => {
    const { page } = await openApp()
    await keepPages(page, printedPdf(1))
    const pencil = await pencilOn(page)
    await page.clock.install()
    await pencil.write([300, 400], [400, 400])
    await pencil.press('Red')
    await pencil.press('Eraser')
    await page.clock.runFor(5000)
    assert.equal(await tools(page).count(), 1)
    await page.clock.runFor(2000)
    assert.equal(await tools(page).count(), 0)
    await pencil.write([300, 400], [400, 420])
    assert.equal(await lines(page).count(), 2)
    // In the ink that was chosen.
    const inks = await lines(page).evaluateAll((all) =>
      all.map((line) => line.getAttribute('stroke')),
    )
    assert.deepEqual(inks, ['#1b1b1b', '#c2181f'])
    // Also where a finger that would erase becomes two that pinch.
    await pencil.press('Eraser')
    await pencil.rest()
    await pencil.touch([350, 400], FINGER)
    await pencil.fingers('touchStart', FINGER, [350, 400], [500, 600])
    // They spread, as two that tap and undo do not.
    await pencil.fingers('touchMove', FINGER, [330, 380], [520, 620])
    await pencil.liftHand()
    await page.clock.runFor(7000)
    assert.equal(await tools(page).count(), 0)
    assert.equal(await lines(page).count(), 2)
  },
)

test(
  'the tools are pressed only by what stays where it came down on them, and the pencil writes from there and over them',
  PENCIL,
  async () => {
    const { page } = await openApp()
    await keepPages(page, printedPdf(1))
    const pencil = await pencilOn(page)
    await pencil.write([300, 600], [340, 600])
    await tools(page).waitFor()
    const clear = button(page, 'Clear page 1')
    const [x, y] = await centreOf(clear)
    await pencil.write([x, y], [x - 20, y - 30], [x - 40, y - 60])
    await haveLines(page, 2)
    const [atX, atY] = await centreOf(lines(page).nth(1))
    assert.ok(Math.hypot(atX - x + 20, atY - y + 30) < 2, `${atX}, ${atY}`)
    // They stand at the other edge now, and a line comes to them there.
    const [overX, overY] = await centreOf(clear)
    assert.ok(overY < 100, `${overY}`)
    await pencil.write([overX, 500], [overX, 200], [overX, overY])
    await haveLines(page, 3)
    // Pressed and moved, though not off the button.
    const [clearX, clearY] = await centreOf(clear)
    await page.mouse.move(clearX - 8, clearY)
    await page.mouse.down()
    await page.mouse.move(clearX + 8, clearY)
    await page.mouse.up()
    await page.waitForTimeout(100)
    assert.equal(await lines(page).count(), 3)
    // Pressed, with the hand coming down on them beside the pencil.
    await pencil.down([clearX, clearY])
    await pencil.touch([clearX - 60, clearY])
    await pencil.lift([clearX + 2, clearY + 2])
    await pencil.liftHand()
    await haveLines(page, 0)
    // From a button that has nothing to do.
    assert.ok(await button(page, 'Clear').isDisabled())
    await pencil.write([clearX, clearY], [clearX, clearY + 40])
    await haveLines(page, 1)
  },
)

test('what is hidden is shown by the first press of Undo, Clear, or the eraser, and changed only by the next', async () => {
  const { page } = await openApp()
  await keepPages(page, printedPdf(1))
  await page.keyboard.press('w')
  for (const x of [300, 340, 380]) await page.mouse.click(x, 400)
  await areStored(page, 3)
  const hide = async () => {
    await page.keyboard.press('w')
    await (await openMenu(page)).getByLabel('Marks').click()
    await haveLines(page, 0)
    await page.keyboard.press('Escape')
  }
  await hide()
  await page.keyboard.press('u')
  await haveLines(page, 3)
  await areStored(page, 3)
  await page.keyboard.press('u')
  await haveLines(page, 2)
  await areStored(page, 2)

  await page.keyboard.press('w')
  await hide()
  await page.keyboard.press('w')
  await button(page, 'Clear page 1').click()
  await haveLines(page, 2)
  await areStored(page, 2)
  await button(page, 'Clear page 1').click()
  await haveLines(page, 0)
  await button(page, 'Undo').click()
  await haveLines(page, 2)

  await hide()
  await page.keyboard.press('w')
  await button(page, 'Eraser').click()
  const erase = async () => {
    await page.mouse.move(280, 400)
    await page.mouse.down()
    await page.mouse.move(400, 400, { steps: 4 })
    await page.mouse.up()
  }
  await erase()
  await haveLines(page, 2)
  await areStored(page, 2)
  await erase()
  await haveLines(page, 0)
})

test(
  'a line is erased, by the pencil or a finger, and a page cleared, and each is taken back and done again',
  PENCIL,
  async () => {
    const { page } = await openApp()
    await keepPages(page, printedPdf(2))
    const pencil = await pencilOn(page)
    for (const x of [200, 300, 400]) await pencil.write([x, 400], [x, 440])
    const count = (wanted: number) => haveLines(page, wanted)
    await count(3)
    await pencil.press('Eraser')
    await pencil.write([180, 420], [320, 420])
    await count(1)
    await pencil.press('Undo')
    await count(3)
    await pencil.press('Redo')
    await count(1)
    // A finger on a line, while the eraser is out, and beside it, which turns.
    await page.waitForTimeout(600)
    await page.touchscreen.tap(400, 420)
    await count(0)
    await shows(page, 'Page 1')
    await page.keyboard.press('u')
    await page.keyboard.press('u')
    await count(3)
    await button(page, 'Clear page 1').tap()
    await count(0)
    assert.ok(await button(page, 'Clear').isDisabled())
    await areStored(page, 0)
    await button(page, 'Undo').tap()
    await count(3)
    await areStored(page, 3)
    await page.touchscreen.tap(780, 900)
    await shows(page, 'Page 2')
  },
)

test(
  'two fingers tapped on a page take back the line written last and three write it again, and the hand beside the pencil does neither',
  PENCIL,
  async () => {
    const { page } = await openApp()
    await keepPages(page, printedPdf(2))
    const pencil = await pencilOn(page)
    for (const x of [200, 300]) await pencil.write([x, 400], [x, 440])
    await haveLines(page, 2)
    // Two parts of the hand that has just written come down and go.
    await pencil.fingers('touchStart', HAND, [500, 600], [560, 640])
    await pencil.liftHand()
    await pencil.rest()
    await haveLines(page, 2)
    // Later two parts of it come down bit by bit.
    await pencil.fingers('touchStart', FINGER, [500, 600], [560, 640])
    await pencil.fingers('touchMove', HAND, [504, 600], [564, 640])
    await pencil.liftHand()
    await pencil.fingers('touchStart', FINGER, [300, 600], [380, 620])
    await pencil.liftHand()
    await haveLines(page, 1)
    await page.getByRole('status').getByText('Undone.').waitFor()
    await pencil.fingers(
      'touchStart',
      FINGER,
      [300, 600],
      [380, 620],
      [460, 630],
    )
    await pencil.liftHand()
    await haveLines(page, 2)
    await page.getByRole('status').getByText('Redone.').waitFor()
    await shows(page, 'Page 1')
  },
)

test(
  'two fingers tapped on a page whose marks are hidden, or three, show them and say that nothing else was done',
  PENCIL,
  async () => {
    const { page } = await openApp()
    await keepPages(page, printedPdf(1))
    const pencil = await pencilOn(page)
    for (const x of [200, 300]) await pencil.write([x, 400], [x, 440])
    await haveLines(page, 2)
    await pencil.press('Undo')
    await haveLines(page, 1)
    await pencil.rest()
    for (const [fingers, said] of [
      [2, 'Marks shown, nothing undone.'],
      [3, 'Marks shown, nothing redone.'],
    ] as const) {
      await (await openMenu(page)).getByLabel('Marks').tap()
      await haveLines(page, 0)
      await page.keyboard.press('Escape')
      const places: Place[] = [
        [300, 600],
        [380, 620],
        [460, 630],
      ]
      await pencil.fingers('touchStart', FINGER, ...places.slice(0, fingers))
      await pencil.liftHand()
      await page.getByRole('status').getByText(said).waitFor()
      await haveLines(page, 1)
    }
  },
)

test(
  'what is written is stored line by line, and a line that is being written when the app is closed is kept',
  PENCIL,
  async () => {
    const { page } = await openApp()
    await keepPages(page, printedPdf(1))
    const pencil = await pencilOn(page)
    await pencil.write([200, 400], [240, 440])
    await pencil.write([300, 400])
    await pencil.down([400, 400])
    await pencil.move([440, 440])
    await page.reload()
    await haveLines(page, 3)
    const [x, y] = await centreOf(lines(page).nth(2))
    assert.ok(Math.hypot(x - 420, y - 420) < 2, `${x}, ${y}`)
  },
)

test('without a pencil, the mouse writes from when Write is pressed until Done, and turns the page before and after', async () => {
  const { page } = await openApp()
  await keepPages(page, printedPdf(3))
  const drag = async () => {
    await page.mouse.move(600, 500)
    await page.mouse.down()
    await page.mouse.move(700, 560, { steps: 4 })
    await page.mouse.up()
  }
  await page.mouse.click(780, 600)
  await shows(page, 'Page 2')
  await page.keyboard.press('Escape')
  await button(page, 'Write').click()
  await tools(page).waitFor()
  await drag()
  await page.mouse.click(780, 600)
  assert.equal(await lines(page).count(), 2)
  await shows(page, 'Page 2')
  // The keys and a pedal turn it all the same.
  await page.keyboard.press('PageDown')
  await shows(page, 'Page 3')
  await page.keyboard.press('PageUp')
  assert.equal(await lines(page).count(), 2)
  await button(page, 'Done').click()
  assert.equal(await tools(page).count(), 0)
  await page.mouse.click(780, 600)
  await shows(page, 'Page 3')
  // Its key, and Escape to end it.
  await page.keyboard.press('w')
  await tools(page).waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await tools(page).count(), 0)
  assert.equal(await page.locator('.editor[data-full-screen]').count(), 1)
})

test(
  'the pencil ends writing with a finger, so that the hand that holds it does not write',
  PENCIL,
  async () => {
    const { page } = await openApp()
    await keepPages(page, printedPdf(2))
    const pencil = await pencilOn(page)
    await page.keyboard.press('w')
    await page.touchscreen.tap(780, 600)
    assert.equal(await lines(page).count(), 1)
    await pencil.touch([780, 800])
    await pencil.write([500, 600], [520, 640])
    await pencil.liftHand()
    assert.equal(await lines(page).count(), 2)
    assert.equal(await button(page, 'Done').count(), 0)
  },
)

test(
  'a mark on a note of a curled photo is on it when the page is cleaned, as it was, held on its side, and turned',
  PENCIL,
  async () => {
    const { page } = await openApp()
    await keepPages(page, photoOf(madePage({ space: 9 }), 'one.png'))
    // The place of a notehead in sight, low on the page and at its side, where a
    // page that curls is bent the most: the nearest that is dark all round.
    const note = await inSight(page)
      .locator('canvas')
      .evaluate((canvas: HTMLCanvasElement): [number, number] => {
        const copy = new OffscreenCanvas(canvas.width, canvas.height)
        const context = copy.getContext('2d')
        if (!context) throw new Error('No context')
        context.drawImage(canvas, 0, 0)
        const box = canvas.getBoundingClientRect()
        for (let y = canvas.height * 0.8; y < canvas.height; y += 1) {
          for (let x = canvas.width * 0.8; x < canvas.width; x += 1) {
            const { data } = context.getImageData(x, y, 5, 5)
            if (data.some((light, at) => at % 4 === 0 && light > 60)) continue
            const by = box.width / canvas.width
            return [box.left + (x + 2.5) * by, box.top + (y + 2.5) * by]
          }
        }
        throw new Error('No note')
      })
    const pencil = await pencilOn(page)
    await pencil.write(note)
    await haveLines(page, 1)
    // How light the page is under the middle of the mark, from 0 to 255.
    const lightUnder = () =>
      page.evaluate(() => {
        const mark = document
          .querySelector('.written:not([data-near]) .marks path')
          ?.getBoundingClientRect()
        const canvas = [
          ...document.querySelectorAll<HTMLCanvasElement>(
            '.screen:not([aria-hidden="true"]) canvas, .screen.over canvas[data-drawn]',
          ),
        ].at(-1)
        if (!mark || !canvas) throw new Error('No mark')
        const box = canvas.getBoundingClientRect()
        const by = canvas.width / box.width
        const copy = new OffscreenCanvas(canvas.width, canvas.height)
        const context = copy.getContext('2d')
        context?.drawImage(canvas, 0, 0)
        const x = (mark.left + mark.width / 2 - box.left) * by
        const y = (mark.top + mark.height / 2 - box.top) * by
        return context?.getImageData(x, y, 1, 1).data[1] ?? 255
      })
    assert.ok((await lightUnder()) < 100, 'cleaned')
    await page.keyboard.down('o')
    await page.locator('.screen.over canvas[data-drawn]').waitFor()
    assert.ok((await lightUnder()) < 100, 'as it was')
    await page.keyboard.up('o')
    await page.setViewportSize(ON_ITS_SIDE)
    await page.waitForTimeout(500)
    assert.ok((await lightUnder()) < 100, 'on its side')
    await page.setViewportSize(UPRIGHT)
    const menu = await openMenu(page)
    await goOn(page, 'Pages')
    await menu.getByRole('button', { name: 'Page 1', exact: true }).tap()
    await menu.getByText('Cleaning it again…').waitFor()
    await menu.getByText('Cleaning it again…').waitFor({ state: 'detached' })
    await page.waitForTimeout(500)
    assert.ok((await lightUnder()) < 100, 'turned')
  },
)

test(
  'a note in a margin that was cut is in sight on a screen with less room, once it is turned and when it is opened',
  PENCIL,
  async () => {
    const { page } = await openApp({ width: 820, height: 1500 })
    await keepPages(page, ONE_SCAN)
    const pencil = await pencilOn(page)
    await pencil.write([300, 60], [340, 64])
    await areStored(page, 1)
    // Once the page is laid out for the turned screen, all of whose width can
    // be written on.
    const isInSight = async () => {
      const under = (await page.locator('.pages').boundingBox())?.y ?? NaN
      const shown = await lines(page).evaluateAll((all) =>
        all.map((line) => ({
          top: line.getBoundingClientRect().top,
          width: line.closest('svg')?.getBoundingClientRect().width,
        })),
      )
      const [line] = shown
      return line?.width === ON_ITS_SIDE.width && line.top > under
    }
    await page.setViewportSize(ON_ITS_SIDE)
    await until(isInSight)
    await page.reload()
    await until(isInSight)
  },
)

test(
  'each piece cut from a page shows what is written on its part of it, and a cut that is moved, a piece that is dropped and kept again, a copy, and hiding the marks lose none',
  PENCIL,
  async () => {
    const { page, errors } = await openApp()
    await chooseFiles(page, await photosOf(BOOK))
    await page.getByLabel('Title').fill('Studies')
    await button(page, 'Keep').tap()
    await page.getByLabel('Name of the book').waitFor()
    // On the book itself: a line on its first piece and one on its second.
    await openRow(page, /^Studies/)
    await shows(page, 'Pages 1, 2')
    const pencil = await pencilOn(page)
    await pencil.write([300, 200], [500, 200])
    await pencil.write([300, 600], [500, 600])
    await areStored(page, 2)
    await pencil.rest()

    // How many of the marks are where the piece shows its part of the page.
    async function seenOn(title: RegExp): Promise<number> {
      await openRow(page, title)
      await haveLines(page, 2)
      return lines(page).evaluateAll(
        (all) =>
          all.filter((line) => {
            const { top } = line.getBoundingClientRect()
            const part = line.closest('svg')?.getBoundingClientRect()
            return part && top > part.top && top < part.bottom
          }).length,
      )
    }
    async function cutAgain(): Promise<void> {
      const menu = await openMenu(page)
      await menu.getByRole('button', { name: 'Turn into…' }).tap()
      await menu.getByRole('button', { name: 'Cut into pieces' }).tap()
      await page.getByLabel('Name of the book').waitFor()
    }
    async function keep(count: number): Promise<void> {
      await button(page, `Keep ${count}`).tap()
      await page.getByLabel('Name', { exact: true }).waitFor()
    }
    await cutAgain()
    await keep(3)
    // Its pieces are in the row of the book, which stays open from now on.
    await toLibrary(page)
    await page.getByText('Studies', { exact: true }).tap()
    assert.equal(await seenOn(/^No. 2/), 1)
    assert.equal(await seenOn(/^No. 1/), 1)
    // “Clear” leaves what is written in the other piece of the page.
    await pencil.write([300, 400], [320, 400])
    await haveLines(page, 3)
    await pencil.press('Clear page 1')
    await haveLines(page, 1)
    await pencil.press('Undo')
    await pencil.press('Undo')
    await haveLines(page, 2)
    await pencil.rest()

    // The first piece to where the second ended.
    await cutAgain()
    await button(page, 'Join No. 2 to the one before').tap()
    await keep(2)
    assert.equal(await seenOn(/^No. 1/), 2)

    await (await openMenu(page)).getByLabel('Marks').tap()
    await haveLines(page, 0)
    await page.keyboard.press('Escape')
    const isHidden = async () => {
      await inSight(page).locator('canvas[data-drawn]').first().waitFor()
      assert.equal(await lines(page).count(), 0)
    }
    const first = page.getByRole('checkbox', {
      name: 'Keep No. 1',
      exact: true,
    })
    await cutAgain()
    await first.uncheck()
    await keep(1)
    await toLibrary(page)
    const row = (title: RegExp) => page.getByRole('link', { name: title })
    // A book of one piece is that piece's own row.
    await row(/^Studies, No. 2/).waitFor()
    assert.equal(await row(/^Studies, No. 1/).count(), 0)
    await openRow(page, /^Studies, No. 2/)
    await inSight(page).waitFor()
    await cutAgain()
    await first.check()
    await keep(2)
    await openRow(page, /^No. 1/)
    await isHidden()

    const menu = await openMenu(page)
    await menu.getByRole('button', { name: 'Duplicate' }).tap()
    await page.waitForFunction(() => document.title.startsWith('Copy of'))
    await isHidden()
    await (await openMenu(page)).getByLabel('Marks').tap()
    await haveLines(page, 2)
    // Hidden on the one alone, until it is written on.
    await openRow(page, /^No. 1/)
    await isHidden()
    await pencil.write([300, 400], [320, 400])
    await haveLines(page, 3)
    assert.deepEqual(errors, [])
  },
)

test('a score that is read into notes is read from its pages with nothing that is written on them', async () => {
  const { page, errors } = await openApp()
  await keepPages(page, printedPdf(1))
  await page.addInitScript(standInForReader)
  // The bytes of the page that is kept beside each score that was read.
  const originals = () =>
    page.evaluate(async () => {
      const database = await new Promise<IDBDatabase>((resolve) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => resolve(request.result)
      })
      const all = await new Promise<{ pages: { bytes: ArrayBuffer }[] }[]>(
        (resolve) => {
          const read = database
            .transaction('sources')
            .objectStore('sources')
            .getAll()
          read.onsuccess = () => resolve(read.result)
        },
      )
      database.close()
      return all.map(({ pages }) =>
        pages.map(({ bytes }) => [...new Uint8Array(bytes)].join()),
      )
    })
  async function read(): Promise<void> {
    const menu = await openMenu(page)
    await goOn(page, 'Turn into')
    await menu.getByRole('button', { name: 'Read', exact: true }).tap()
    await page.locator('.systems svg').first().waitFor()
  }
  const pages = page.url()
  await page.reload()
  await shows(page, 'Page 1')
  await read()
  await page.goto(pages)
  await shows(page, 'Page 1')
  await page.keyboard.press('w')
  await page.mouse.click(300, 300)
  await page.keyboard.press('w')
  await areStored(page, 1)
  await read()
  const [first, second] = await originals()
  assert.ok(first)
  assert.deepEqual(second, first)
  assert.deepEqual(errors, [])
})

test(
  'a PDF is made with the marks there are by then or without, as is asked where there are any',
  PENCIL,
  async () => {
    const { page } = await openApp()
    const printed = printedPdf(1)
    await keepPages(page, printed)
    const pencil = await pencilOn(page)
    await pencil.write([200, 400], [240, 440])
    await pencil.press('Red')
    await pencil.rest()
    const menu = await openMenu(page)
    await goOn(page, 'Save a copy as')
    await menu.getByRole('button', { name: 'PDF', exact: true }).tap()
    await menu.getByRole('button', { name: 'With marks' }).waitFor()
    // Written while the question stands.
    await page.keyboard.press('Escape')
    await pencil.write([300, 400])
    await areStored(page, 2)
    await pencil.rest()
    await openMenu(page)
    async function exported(answer: string): Promise<Buffer> {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        menu.getByRole('button', { name: answer, exact: true }).tap(),
      ])
      const chunks: Buffer[] = []
      for await (const chunk of await download.createReadStream()) {
        chunks.push(chunk)
      }
      return Buffer.concat(chunks)
    }
    const text = (await exported('With marks')).toString('latin1')
    const colours = [...text.matchAll(/1 J 1 j ([\d. ]+) RG/g)].map(
      ([, colour]) => colour,
    )
    assert.deepEqual(colours, ['0.106 0.106 0.106', '0.761 0.094 0.122'])
    await goOn(page, 'Save a copy as')
    await menu.getByRole('button', { name: 'PDF', exact: true }).tap()
    assert.ok((await exported('Without marks')).equals(printed.buffer))
  },
)

test(
  'on a page made larger the pencil writes and does not move it, and the tools stand in what is in sight',
  PENCIL,
  async () => {
    const { page } = await openApp()
    await keepPages(page, printedPdf(1))
    const pencil = await pencilOn(page)
    await pencil.session.send('Input.synthesizePinchGesture', {
      x: 400,
      y: 500,
      scaleFactor: 3,
    })
    await page.locator('.screen.over canvas[data-drawn]').waitFor()
    const view = () =>
      page.evaluate(() => {
        const { offsetLeft, offsetTop, width, height } =
          window.visualViewport ?? new VisualViewport()
        return [offsetLeft, offsetTop, width, height] as const
      })
    const before = await view()
    // The browser takes these places from the corner of what is in sight.
    await pencil.down([100, 100])
    await pencil.move([60, 60])
    // This pencil touches nothing as the browser sees it, and a real one does:
    // that touch would move the page, and a hand's would pinch it.
    const refused = () =>
      page.locator('.pages').evaluate((pages) =>
        ['touchstart', 'touchmove'].map((kind) => {
          const touch = new Event(kind, { bubbles: true, cancelable: true })
          return !pages.dispatchEvent(touch)
        }),
      )
    assert.deepEqual(await refused(), [true, true])
    await pencil.lift([30, 30])
    await haveLines(page, 1)
    await pencil.rest()
    assert.deepEqual(await refused(), [false, false])
    await page.waitForTimeout(300)
    assert.deepEqual(await view(), before)
    const box = await tools(page).evaluate((bar) => {
      const { left, top, right, bottom } = bar.getBoundingClientRect()
      return { left, top, right, bottom }
    })
    const [left, top, width, height] = before
    assert.ok(box.left >= left - 1 && box.right <= left + width + 1)
    assert.ok(box.top >= top - 1 && box.bottom <= top + height + 1)
  },
)

test(
  'on a page that two fingers made larger the pencil writes where it is, and the tools stay as they are',
  PENCIL,
  async () => {
    const { page } = await openApp()
    await keepPages(page, printedPdf(1))
    const pencil = await pencilOn(page)
    await pencil.write([200, 400], [240, 440])
    await haveLines(page, 1)
    const before = await tools(page).boundingBox()
    await pencil.rest()
    await pencil.session.send('Input.synthesizePinchGesture', {
      x: 400,
      y: 500,
      scaleFactor: 3,
      gestureSourceType: 'touch',
    })
    await page.locator('.screen.over canvas[data-drawn]').waitFor()
    const larger = await scales(page)
    assert.ok(larger.music > 2 && larger.page === 1)
    await pencil.write([300, 600], [360, 660])
    await haveLines(page, 2)
    const line = await lines(page).last().boundingBox()
    assert.ok(line)
    const { x, y, width, height } = line
    for (const [is, was] of [
      ...[
        [x, 300],
        [x + width, 360],
      ],
      ...[
        [y, 600],
        [y + height, 660],
      ],
    ] as const) {
      assert.ok(Math.abs(Number(is) - Number(was)) < 5, `${is} for ${was}`)
    }
    assert.deepEqual(await tools(page).boundingBox(), before)
  },
)

test('on the narrowest phone every tool is in sight while a finger writes', async () => {
  const { page } = await openApp(NARROW_PHONE)
  await keepPages(page, printedPdf(1))
  const bar = await page
    .locator('.bar.top :is(a, button)')
    .evaluateAll((all) => all.map((one) => one.getBoundingClientRect().right))
  assert.ok(Math.max(...bar) <= 320, `${bar}`)
  await button(page, 'Write').tap()
  await tools(page).waitFor()
  const edges = await tools(page)
    .getByRole('button')
    .evaluateAll((all) =>
      all.map((one) => {
        const { left, right } = one.getBoundingClientRect()
        return [left, right] as const
      }),
    )
  assert.equal(edges.length, 6)
  for (const [left, right] of edges) assert.ok(left >= 0 && right <= 320)
})

test('a library from before there were marks keeps its books, whose pages are then written on', async () => {
  const { page } = await openApp()
  await keepPages(page, printedPdf(1))
  // A page of the same address that has nothing of the app open.
  await page.goto(`${address}licences.txt`)
  await page.evaluate(async () => {
    const done = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    const now = await done(indexedDB.open('gakufu'))
    const stores = [...now.objectStoreNames].filter((name) => name !== 'marks')
    const kept = await Promise.all(
      stores.map(async (name) => {
        const store = now.transaction(name).objectStore(name)
        const { keyPath } = store
        const [keys, all] = await Promise.all([
          done(store.getAllKeys()),
          done(store.getAll()),
        ])
        return { name, keyPath, keys, all }
      }),
    )
    now.close()
    await done(indexedDB.deleteDatabase('gakufu'))
    const opening = indexedDB.open('gakufu', 11)
    opening.onupgradeneeded = () => {
      for (const { name, keyPath, keys, all } of kept) {
        const store = opening.result.createObjectStore(name, { keyPath })
        for (const [at, one] of all.entries()) {
          store.put(one, keyPath ? undefined : keys[at])
        }
      }
    }
    ;(await done(opening)).close()
  })
  await toLibrary(page)
  await openRow(page, 'Printed')
  await shows(page, 'Page 1')
  await page.keyboard.press('w')
  await page.mouse.click(300, 300)
  assert.equal(await lines(page).count(), 1)
  await areStored(page, 1)
})
