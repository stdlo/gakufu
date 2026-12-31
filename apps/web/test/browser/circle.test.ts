// Changing the score by a finger that holds a note: the circle of choices round
// it, and the button that opens it.
// What a slide means is tested by itself, in `test/circle.test.ts`.

import { stopClockIn } from './editorPage.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Page } from 'playwright'
import { address, newContext } from './app.ts'
import {
  assertUsable,
  coverEdges,
  fingerOn,
  modeNow,
  newScore,
  notehead,
  openApp as openPhone,
  openSample,
  press,
  scrolled,
  stored,
  type Point,
} from './phonePage.ts'
import { savedScore } from './savedScore.ts'

const ODE = 'Ode to Joy'
// Clear of the music, on a phone held upright.
const ASIDE = { x: 330, y: 600 }

// The app with the circle on and a score open.
async function openApp(width?: number, height?: number) {
  const opened = await openPhone(width, height, 'on')
  await openSample(opened.page, ODE)
  return { ...opened, finger: await holderOn(opened.page) }
}

// A finger that holds what it is on, and chooses from the circle that opens.
async function holderOn(page: Page) {
  const finger = await fingerOn(page)
  // Comes down and rests until the circle is open, and for as long as it takes
  // to read it, so that a slide goes by where it is on the circle.
  const hold = async (point: Point) => {
    await finger.down(point)
    await opened(page)
    await page.waitForTimeout(600)
  }
  return {
    ...finger,
    hold,
    choose: async (point: Point, name: string) => {
      await hold(point)
      await finger.goTo(await placeOf(page, name))
      // What takes music away is lit once the finger has rested on it.
      await isLit(page, name)
      await finger.up()
      await circleOn(page).waitFor({ state: 'detached' })
    },
  }
}

function circleOn(page: Page) {
  return page.getByRole('menu')
}

// Waits for a circle, and for it to be as large as it gets.
async function opened(page: Page): Promise<void> {
  await circleOn(page).waitFor()
  await circleOn(page).evaluate((circle) =>
    Promise.all(
      circle.getAnimations({ subtree: true }).map(({ finished }) => finished),
    ),
  )
}

function choice(page: Page, name: string) {
  return circleOn(page).getByLabel(name, { exact: true })
}

async function isLit(page: Page, name: string): Promise<void> {
  await choice(page, name).and(page.locator('[data-lit]')).waitFor()
}

async function placeOf(page: Page, name: string): Promise<Point> {
  const box = await choice(page, name).boundingBox()
  assert.ok(box)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

// What is on the open circle, each choice after its place.
function choicesOn(page: Page): Promise<string> {
  return circleOn(page)
    .locator('.circle > button')
    .evaluateAll((all) =>
      all
        .map(
          (one) =>
            `${one.getAttribute('data-way')} ${one.getAttribute('aria-label')}`,
        )
        .join(', '),
    )
}

async function pressButton(page: Page): Promise<void> {
  await press(page, 'What to do')
  await opened(page)
}

// The middle of a word, a chord name, or a finger's number on the page.
async function written(page: Page, text: string): Promise<Point> {
  const box = await page
    .locator('.systems text')
    .getByText(text, { exact: true })
    .first()
    .boundingBox()
  assert.ok(box)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

// How far the first staff's notes in the first measure are raised.
async function raised(page: Page): Promise<number[]> {
  const { parts } = await savedScore(page, ODE)
  const events = parts[0]?.staves[0]?.measures[0]?.voices[0]?.events ?? []
  return events.map(({ notes }) => notes[0]?.alter ?? 0)
}

test('a finger that rests on a note opens the circle round it, a slide lights a choice, and letting go does it', async () => {
  const { page, errors, finger } = await openApp()
  const note = await notehead(page, 1)
  await finger.hold(note)
  await finger.by(0, -70)
  assert.equal(await page.locator('[data-lit]').textContent(), 'Sharp')
  assert.deepEqual(await raised(page), [0, 0, 0, 0])
  await finger.up()
  await circleOn(page).waitFor({ state: 'detached' })
  assert.deepEqual(await raised(page), [0, 1, 0, 0])
  assert.equal(await scrolled(page), 0)
  assert.deepEqual(errors, [])
})

test('back in the middle, with a second finger down, or by a tap beside it, the circle closes with nothing done', async () => {
  const { page, finger } = await openApp()
  const before = await stored(page, ODE)
  const note = await notehead(page, 1)
  const closed = async (how: string) => {
    await circleOn(page).waitFor({ state: 'detached' })
    assert.deepEqual(await stored(page, ODE), before, how)
    assert.equal(await modeNow(page), 'view', how)
  }
  await finger.hold(note)
  await finger.by(-70, 0)
  await finger.by(68, 0)
  await finger.up()
  await closed('the middle')

  await finger.hold(note)
  await finger.by(-70, 0)
  await finger.second(ASIDE)
  await finger.up()
  await closed('a second finger')

  await finger.hold(note)
  await finger.by(-70, 0)
  await finger.cancel()
  await closed('a call')

  const measure = { ...note, y: note.y + 36 }
  for (const [how, held, beside] of [
    ['a tap far from it', note, () => ASIDE],
    // Past the plate, in the direction of a choice.
    ['a tap close to it', note, ({ x, y }) => ({ x: x - 104, y: y + 104 })],
    [
      'a tap close to a measure’s',
      measure,
      ({ x, y }) => ({ x: x - 104, y: y + 104 }),
    ],
  ] satisfies [string, Point, (middle: Point) => Point][]) {
    await finger.hold(held)
    await finger.up()
    // It stays open for whoever reads it first.
    const plate = await page.locator('.circle-plate').boundingBox()
    assert.ok(plate)
    const { x, y } = beside({
      x: plate.x + plate.width / 2,
      y: plate.y + plate.height / 2,
    })
    await page.touchscreen.tap(x, y)
    await closed(how)
  }
})

test('near an edge, where the circle stands beside the finger, a slide back to where it began does nothing', async () => {
  const { page, finger } = await openApp()
  const before = await stored(page, ODE)
  const note = await notehead(page, 0)
  await finger.hold(note)
  await finger.goTo(await placeOf(page, 'Sharp'))
  await isLit(page, 'Sharp')
  await finger.goTo({ x: note.x + 6, y: note.y - 6 })
  assert.equal(await page.locator('[data-lit]').count(), 0)
  await finger.up()
  await circleOn(page).waitFor({ state: 'detached' })
  assert.deepEqual(await stored(page, ODE), before)
})

test('a slide that goes back from the circle of Length lights the way back, does nothing, and leaves the first circle for a tap', async () => {
  const { page, finger } = await openApp()
  const before = await stored(page, ODE)
  const note = await notehead(page, 1)
  await finger.hold(note)
  await finger.goTo(await placeOf(page, 'Length'))
  await choice(page, 'Whole').waitFor()
  await finger.goTo(note)
  await isLit(page, 'Back')
  await finger.up()
  await choice(page, 'Sharp').waitFor()
  assert.deepEqual(await stored(page, ODE), before)
})

test('a finger that rests on Back goes back without being lifted: the first circle stands where it stood, and the finger goes on to choose there', async () => {
  const { page, errors, finger } = await openApp()
  const note = await notehead(page, 1)
  await finger.hold(note)
  const plate = () => circleOn(page).locator('.circle-plate').boundingBox()
  const stood = await plate()
  await finger.goTo(await placeOf(page, 'Length'))
  await choice(page, 'Whole').waitFor()
  await finger.goTo(note)
  await choice(page, 'Sharp').waitFor()
  await opened(page)
  assert.equal(await choice(page, 'Whole').count(), 0)
  assert.deepEqual(await plate(), stood)
  await finger.by(0, -70)
  await isLit(page, 'Sharp')
  await finger.up()
  await circleOn(page).waitFor({ state: 'detached' })
  assert.deepEqual(await raised(page), [0, 1, 0, 0])
  assert.deepEqual(errors, [])
})

test('a finger that rests in the middle of the speeds, which have no Back, goes back to the page’s circle without being lifted', async () => {
  const { page, errors, finger } = await openApp()
  const button = await page.locator('.circle-button').boundingBox()
  assert.ok(button)
  await finger.down({ x: button.x + 30, y: button.y + 30 })
  await opened(page)
  await finger.goTo(await placeOf(page, 'Speed'))
  await choice(page, '100%').waitFor()
  await opened(page)
  const middle = await circleOn(page).locator('.circle-middle').boundingBox()
  assert.ok(middle)
  await finger.goTo({
    x: middle.x + middle.width / 2,
    y: middle.y + middle.height / 2,
  })
  await choice(page, 'Speed').waitFor()
  assert.equal(await choice(page, '100%').count(), 0)
  await finger.up()
  assert.equal(await choice(page, 'Speed').isVisible(), true)
  assert.deepEqual(errors, [])
})

test('a finger that passes over Delete deletes nothing, one that rests there does, and Undo is where the finger was', async () => {
  const { page, errors, finger } = await openApp()
  const before = await stored(page, ODE)
  const note = await notehead(page, 1)
  await finger.hold(note)
  await finger.goTo(await placeOf(page, 'Delete'))
  await finger.up()
  // It is a tap away then.
  assert.equal(await choice(page, 'Delete').isVisible(), true)
  assert.deepEqual(await stored(page, ODE), before)
  await page.keyboard.press('Escape')

  await finger.choose(note, 'Delete')
  assert.equal((await stored(page, ODE))[1], 'rest quarter')
  const said = page.getByRole('status').filter({ hasText: 'Deleted' })
  const box = await said.boundingBox()
  assert.ok(box)
  assert.ok(Math.abs(box.x + box.width / 2 - note.x) < 60)
  assert.ok(Math.abs(box.y + box.height / 2 - note.y) < 80)
  await said.getByRole('button', { name: 'Undo' }).tap()
  assert.deepEqual(await stored(page, ODE), before)
  await said.waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
})

test('a finger that rests for less than half a second, or creeps, scrolls, and a longer slide than the circle is wide does nothing', async () => {
  const { page, errors, finger } = await openApp()
  const before = await stored(page, ODE)
  const note = await notehead(page, 1)
  // Only the test moves the clock: on a slow machine the time between two
  // of its steps would count as resting too.
  await page.clock.install()
  await stopClockIn(page, 0)
  await finger.down(note)
  await page.clock.runFor(450)
  assert.equal(await circleOn(page).count(), 0)
  await finger.by(0, -150)
  await finger.up()
  assert.ok((await scrolled(page)) > 0)
  await page.locator('.sheet').evaluate((sheet) => sheet.scrollTo(0, 0))

  await finger.down(note)
  await page.clock.runFor(300)
  await finger.by(0, -8)
  await page.clock.runFor(300)
  assert.equal(await circleOn(page).count(), 0)
  // It holds what it was on, once it is still.
  await page.clock.runFor(200)
  await circleOn(page).waitFor()
  await finger.by(0, -150)
  assert.equal(await page.locator('[data-lit]').count(), 0)
  await finger.up()
  await circleOn(page).waitFor({ state: 'detached' })
  assert.deepEqual(await stored(page, ODE), before)
  assert.equal(await modeNow(page), 'view')
  assert.deepEqual(errors, [])
})

test('while notes are written, each choice is for what is held, and writing goes on where it was', async () => {
  const { page, errors } = await openPhone(390, 844, 'on')
  await newScore(page, 'Mine')
  const finger = await holderOn(page)
  const mine = (measure = 0) => stored(page, 'Mine', measure)
  await pressButton(page)
  await choice(page, 'Note').tap()
  assert.equal(await modeNow(page), 'notes')
  assert.equal((await mine())[0], 'B4 whole')

  await page.keyboard.type('cdef')
  assert.deepEqual(await mine(), [
    'C5 quarter',
    'D5 quarter',
    'E5 quarter',
    'F5 quarter',
  ])
  await finger.choose(await notehead(page, 2), 'Delete')
  await finger.hold(await notehead(page, 1))
  await finger.up()
  await choice(page, 'Length').tap()
  await choice(page, 'Eighth').tap()
  // A circle that is closed leaves writing where it was too.
  await finger.hold(await notehead(page, 0))
  await finger.up()
  await page.keyboard.press('Escape')
  await circleOn(page).waitFor({ state: 'detached' })
  assert.equal(await modeNow(page), 'notes')
  await page.keyboard.type('g')
  assert.deepEqual(await mine(), [
    'C5 quarter',
    'D5 eighth',
    'rest eighth',
    'rest quarter',
    'F5 quarter',
  ])
  assert.equal((await mine(1))[0], 'G5 quarter')
  assert.deepEqual(errors, [])
})

// A pencil that is down on a place, as the browser's own input.
async function pencilOn(page: Page, { x, y }: Point) {
  const session = await page.context().newCDPSession(page)
  const send = (type: 'mousePressed' | 'mouseReleased', buttons: number) =>
    session.send('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button: 'left',
      buttons,
      clickCount: 1,
      pointerType: 'pen',
    })
  await send('mousePressed', 1)
  return { up: () => send('mouseReleased', 0) }
}

test(
  'a hand that comes down beside a pencil neither holds, chooses, nor scrolls, and the pencil keeps what it holds',
  chromiumOnly('Only Chromium lets a test hold a pencil.'),
  async () => {
    const { page, errors, finger } = await openApp(820, 1180)
    const before = await stored(page, ODE)
    const note = await notehead(page, 1)
    const pencil = await pencilOn(page, note)
    await finger.down({ x: note.x + 60, y: note.y + 36 })
    await opened(page)
    assert.equal(
      await circleOn(page).getAttribute('aria-label'),
      'What to do with the note',
    )
    await finger.by(0, -76)
    assert.equal(await page.locator('[data-lit]').count(), 0)
    await finger.up()
    assert.equal(await scrolled(page), 0)
    await pencil.up()
    assert.equal(await choice(page, 'Sharp').isVisible(), true)
    assert.deepEqual(await stored(page, ODE), before)
    assert.deepEqual(errors, [])
  },
)

test('the finger that is held on a chord is taken away by itself', async () => {
  const { page, errors, finger } = await openApp()
  const chord = await notehead(page, 4)
  for (const number of ['5', '3', '1']) {
    await finger.hold(chord)
    await finger.up()
    await choice(page, 'Finger').tap()
    await choice(page, `Finger ${number}`).tap()
  }
  const fingers = async () => {
    const { parts } = await savedScore(page, ODE)
    const [event] = parts[0]?.staves[1]?.measures[0]?.voices[0]?.events ?? []
    return event?.notes.map((note) => note.finger)
  }
  assert.deepEqual(await fingers(), [5, 3, 1])
  await finger.choose(await written(page, '3'), 'Delete')
  assert.deepEqual(await fingers(), [5, undefined, 1])
  assert.deepEqual(errors, [])
})

test('a finger that passes over Length falls into no second circle, and the one it rests into says whose it is and goes back at a tap on its middle', async () => {
  const { page, errors, finger } = await openApp()
  const before = await stored(page, ODE)
  await finger.hold(await notehead(page, 1))
  const length = await placeOf(page, 'Length')
  const slur = await placeOf(page, 'Slur')
  await finger.goTo(length)
  await finger.goTo(slur)
  await isLit(page, 'Slur')
  assert.equal(await choice(page, 'Whole').count(), 0)
  await finger.goTo(length)
  await choice(page, 'Whole').waitFor()
  // The circle that went is still in sight for a moment, as a picture.
  const middle = circleOn(page).locator('.circle-middle')
  assert.equal(await middle.textContent(), 'Length')
  assert.equal(await circleOn(page).getAttribute('aria-label'), 'Length')
  await finger.up()
  // Lifted where it went in, it has chosen nothing, and the circle stays.
  await choice(page, 'Whole').waitFor()
  const box = await middle.boundingBox()
  assert.ok(box)
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  await choice(page, 'Sharp').waitFor()
  assert.equal(await choice(page, 'Whole').count(), 0)
  assert.deepEqual(await stored(page, ODE), before)
  assert.deepEqual(errors, [])
})

// Has every motion stand still at its start, as on a phone too busy to draw.
async function stopMotion(page: Page): Promise<void> {
  const session = await page.context().newCDPSession(page)
  await session.send('Animation.enable')
  await session.send('Animation.setPlaybackRate', { playbackRate: 0 })
}

test('a choice waits for no motion: with all of it standing still, one is made as the circle opens, and the next circle opens while the last one goes', async () => {
  const { page, errors, finger } = await openApp()
  await stopMotion(page)
  for (const [index, after] of [
    [1, [0, 1, 0, 0]],
    [2, [0, 1, 1, 0]],
  ] as const) {
    await finger.down(await notehead(page, index))
    await circleOn(page).waitFor()
    await finger.by(0, -70)
    await finger.up()
    await circleOn(page).waitFor({ state: 'detached' })
    assert.deepEqual(await raised(page), after)
  }
  assert.deepEqual(errors, [])
})

test('the choice that is made lands on the note where the change has left it, and nothing of the circle is left', async () => {
  const { page, errors, finger } = await openApp()
  await stopMotion(page)
  await finger.down(await notehead(page, 2))
  await circleOn(page).waitFor()
  await finger.by(0, -70)
  await finger.up()
  const landing = page.locator('.circle-parting .is-chosen > button')
  await landing.waitFor()
  const away = await landing.evaluate((choice) => {
    const [motion] = choice.getAnimations()
    const note = document.querySelector('.overlay .selected')
    if (!motion || !note) return undefined
    // When it lands, before it spreads.
    motion.currentTime = 102
    const [one, other] = [choice, note].map((box) => {
      const { left, top, width, height } = box.getBoundingClientRect()
      return { x: left + width / 2, y: top + height / 2 }
    })
    return one && other && Math.hypot(one.x - other.x, one.y - other.y)
  })
  assert.ok(away !== undefined && away < 1, `${away} pixels away`)
  await page.evaluate(() => {
    for (const motion of document.getAnimations()) motion.finish()
  })
  await page.locator('.circle-parting').waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
})

test('for a person who asked for less motion the circle only appears and goes', async () => {
  const { page, errors, finger } = await openApp()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await stopMotion(page)
  const moving = () => page.evaluate(() => document.getAnimations().length)
  await finger.down(await notehead(page, 1))
  await circleOn(page).waitFor()
  assert.equal(await moving(), 0)
  await finger.by(0, -70)
  assert.equal(await choice(page, 'Sharp').getAttribute('data-lit'), 'true')
  assert.equal(await moving(), 0)
  await finger.up()
  await circleOn(page).waitFor({ state: 'detached' })
  // What goes in its place would be there by the next frame.
  await page.evaluate(() => new Promise(requestAnimationFrame))
  assert.equal(await page.locator('.circle-parting').count(), 0)
  assert.deepEqual(await raised(page), [0, 1, 0, 0])
  assert.deepEqual(errors, [])
})

test('Length opens a second circle where the finger rests on it, with the lengths in the order of the clock and the way back across from where the finger came in', async () => {
  const { page, errors, finger } = await openApp()
  await finger.hold(await notehead(page, 1))
  await finger.by(76, 0)
  await choice(page, 'Whole').waitFor()
  assert.equal(
    await choicesOn(page),
    'n Whole, ne Half, e Quarter, se Eighth, s 16th, sw 32nd, nw Dot, w Back',
  )
  assert.equal(
    await choice(page, 'Quarter').getAttribute('aria-checked'),
    'true',
  )
  await finger.by(55, 55)
  await finger.up()
  await circleOn(page).waitFor({ state: 'detached' })
  assert.equal((await stored(page, ODE))[1], 'E4 eighth')
  assert.deepEqual(errors, [])
})

test('each kind of thing has a circle of its own, with what they share in the same places', async () => {
  const { page, errors, finger } = await openApp()
  // What is written over a line moves it down.
  const note = () => notehead(page, 1)
  const held = async (point: Point) => {
    await finger.hold(point)
    await finger.up()
    const all = await choicesOn(page)
    await page.keyboard.press('Escape')
    await circleOn(page).waitFor({ state: 'detached' })
    return all
  }
  assert.equal(
    await held(await note()),
    'n Sharp, ne Slur, e Length, se Word, s Flat, sw More, w Finger, nw Delete',
  )
  const { x, y } = await note()
  assert.equal(
    await held({ x, y: y + 36 }),
    'n Add after, ne Repeat sign, e Both staves, se Copy, s Paste, sw More, w From here, nw Delete',
  )

  await finger.choose(await note(), 'Word')
  await page.locator('textarea').fill('one two')
  await press(page, 'Keep', 'Done')
  assert.equal(
    await held(await written(page, 'one')),
    'se Change, sw More, nw Delete',
  )

  await finger.choose(await note(), 'More')
  await press(page, 'Chord name')
  await page.keyboard.type('Am')
  await press(page, 'Done')
  assert.equal(
    await held(await written(page, 'Am')),
    'se Change, sw More, nw Delete',
  )

  // Finger opens the fingers of the instrument, clockwise from the top.
  await finger.hold(await note())
  await finger.up()
  await choice(page, 'Finger').tap()
  await choice(page, 'Finger 1').waitFor()
  assert.equal(
    await choicesOn(page),
    'n Finger 1, ne Finger 2, se Finger 3, s Finger 4, sw Finger 5, e Back',
  )
  await choice(page, 'Finger 4').tap()
  assert.equal(
    await held(await written(page, '4')),
    'sw More, w Finger, nw Delete',
  )

  await finger.choose(await note(), 'Delete')
  assert.equal(await held(await note()), 'n Note, e Length, sw More, nw Delete')
  assert.deepEqual(errors, [])
})

// What of the open circle is not where it belongs: a sign or a word that comes
// within `ROOM` pixels of the rim of its own round place or lies past it, a
// place that is not whole on the plate or touches another, and a plate that is
// not whole on the screen. A sign in letters or in the music font is measured
// as it is inked, not as the line it stands on, and no sign runs into the word
// under it.
function straysOn(page: Page): Promise<string[]> {
  return circleOn(page).evaluate((layer) => {
    const ROOM = 3
    type Box = { left: number; top: number; right: number; bottom: number }
    const canvas = document.createElement('canvas').getContext('2d')
    if (!canvas) throw new Error('The browser has no canvas')
    const inked = (sign: HTMLElement): Box => {
      const { fontStyle, fontWeight, fontSize, fontFamily } =
        getComputedStyle(sign)
      canvas.font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`
      const ink = canvas.measureText(sign.textContent ?? '')
      const range = document.createRange()
      range.selectNodeContents(sign)
      const { left } = range.getBoundingClientRect()
      // Where the line the sign stands on is: the foot of something with no
      // height put after it.
      const mark = sign.appendChild(document.createElement('i'))
      mark.style.cssText = 'display:inline-block;width:0;height:0'
      const line = mark.getBoundingClientRect().bottom
      mark.remove()
      return {
        left: left - ink.actualBoundingBoxLeft,
        right: left + ink.actualBoundingBoxRight,
        top: line - ink.actualBoundingBoxAscent,
        bottom: line + ink.actualBoundingBoxDescent,
      }
    }
    // The lines of the words that stand in something itself, beside any sign.
    const linesOf = (word: Element): Box[] =>
      [...word.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .flatMap((text) => {
          const range = document.createRange()
          range.selectNodeContents(text)
          return [...range.getClientRects()]
        })
    const round = (box: DOMRect) => ({
      x: box.left + box.width / 2,
      y: box.top + box.height / 2,
      reach: box.width / 2,
    })
    const found: string[] = []
    const plate = layer.querySelector('.circle-plate')
    if (!plate) return ['no plate']
    const whole = round(plate.getBoundingClientRect())
    if (
      whole.x - whole.reach < 0 ||
      whole.y - whole.reach < 0 ||
      whole.x + whole.reach > innerWidth ||
      whole.y + whole.reach > innerHeight
    ) {
      found.push('the plate is not whole on the screen')
    }
    const places = [
      ...layer.querySelectorAll<HTMLElement>(
        '.circle > button, .circle-middle',
      ),
    ].map((place) => ({
      place,
      name: place.getAttribute('aria-label') ?? 'the middle',
      ...round(place.getBoundingClientRect()),
    }))
    for (const [index, one] of places.entries()) {
      const fromMiddle = Math.hypot(one.x - whole.x, one.y - whole.y)
      if (fromMiddle + one.reach > whole.reach - ROOM) {
        found.push(`${one.name} is not whole on the plate`)
      }
      for (const other of places.slice(index + 1)) {
        const apart = Math.hypot(one.x - other.x, one.y - other.y)
        if (apart < one.reach + other.reach) {
          found.push(`${one.name} touches ${other.name}`)
        }
      }
      const parts: [string, Box][] = [
        ...[...one.place.querySelectorAll<HTMLElement>('.glyph, .symbol')].map(
          (sign): [string, Box] => ['sign', inked(sign)],
        ),
        ...[...one.place.querySelectorAll('svg')].map((sign): [string, Box] => [
          'sign',
          sign.getBoundingClientRect(),
        ]),
        ...[...one.place.querySelectorAll('.word')]
          .flatMap(linesOf)
          .map((line): [string, Box] => ['word', line]),
        ...(one.place.matches('.circle-middle')
          ? linesOf(one.place).map((line): [string, Box] => ['word', line])
          : []),
      ]
      const foot = (what: string) =>
        parts.filter(([part]) => part === what).map(([, box]) => box.bottom)
      const head = parts
        .filter(([part]) => part === 'word')
        .map(([, box]) => box.top)
      if (Math.max(...foot('sign')) > Math.min(...head)) {
        found.push(`the sign of ${one.name} runs into its word`)
      }
      for (const [what, { left, top, right, bottom }] of parts) {
        const out = Math.max(
          ...[left, right].flatMap((x) =>
            [top, bottom].map((y) => Math.hypot(x - one.x, y - one.y)),
          ),
        )
        if (out > one.reach - ROOM) {
          found.push(
            `the ${what} of ${one.name} reaches ${out.toFixed(1)} of ${one.reach}`,
          )
        }
      }
    }
    return found
  })
}

// The names of what can be pressed over a score, and whether each is round.
function pressedOverScore(page: Page): Promise<string[]> {
  return page
    .locator('.editor')
    .locator('button:visible, a:visible')
    .evaluateAll((all) =>
      all
        .filter((one) => !one.closest('.systems'))
        .map((one) => {
          const { width, height } = one.getBoundingClientRect()
          const isRound =
            width === height && getComputedStyle(one).borderRadius === '50%'
          return `${one.getAttribute('aria-label') ?? one.textContent}${isRound ? ', round' : ''}`
        }),
    )
}

test('a score read by touch has four round buttons over its page and no bar, the button by the thumb opens the page’s circle, and the music stays where it is while it plays', async () => {
  const { page, errors } = await openApp()
  assert.deepEqual(await pressedOverScore(page), [
    'Back to the library, round',
    'Options, round',
    'Play, round',
    'What to do, round',
  ])
  const places = async () =>
    Promise.all(
      ['Back to the library', 'Options', 'Play', 'What to do'].map(
        async (name) => {
          const box = await page
            .locator('.editor')
            .getByRole('button', { name })
            .or(page.locator('.editor').getByRole('link', { name }))
            .first()
            .boundingBox()
          return box && [box.x, box.y, box.width]
        },
      ),
    )
  assert.deepEqual(await places(), [
    [9, 6, 44],
    [337, 6, 44],
    [256, 777, 56],
    [321, 775, 60],
  ])
  const first = await notehead(page, 0)

  await pressButton(page)
  assert.equal(
    await choicesOn(page),
    'n Fingering, ne Piano, e Write, s From the top, sw More, w Repeat, nw Bare page, se Speed',
  )
  await choice(page, 'Speed').tap()
  await choice(page, '100%').waitFor()
  assert.equal(
    await choicesOn(page),
    'n 100%, ne 110%, e 125%, se 150%, s 50%, sw 60%, w 75%, nw 85%',
  )
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await circleOn(page).waitFor({ state: 'detached' })

  await press(page, 'Play')
  await page.locator('.plays[data-going]').waitFor()
  assert.deepEqual(await notehead(page, 0), first)
  await pressButton(page)
  assert.equal(
    await choicesOn(page),
    'n Faster, e Pause, s Slower, w From the top, nw Stop',
  )
  await choice(page, 'Stop').tap()
  await circleOn(page).waitFor({ state: 'detached' })
  await page.locator('.plays:not([data-going])').waitFor()
  assert.deepEqual(await notehead(page, 0), first)
  assert.deepEqual(errors, [])
})

test('under a camera cut into the screen the round buttons are under it, and nothing in colour shows through what opens over it', async () => {
  const { page, errors } = await openApp()
  await coverEdges(page, { top: 59 })
  const top = async (selector: string) => {
    const box = await page.locator(selector).first().boundingBox()
    assert.ok(box)
    return box
  }
  const back = await top('.editor .way-back')
  assert.equal(back.y, 59)
  const arrow = await top('.editor .way-back .icon')
  assert.equal(arrow.x + arrow.width / 2, back.x + back.width / 2)

  await pressButton(page)
  assert.equal(await page.locator('.by-thumb > .plays').isVisible(), false)
  await page.keyboard.press('Escape')
  await page.locator('.by-thumb > .plays').waitFor()
  await press(page, 'Options')
  assert.equal(await page.locator('.by-thumb').isVisible(), false)
  await page.keyboard.press('Escape')
  await page.locator('.by-thumb').waitFor()

  await page.getByRole('link', { name: 'Back to the library' }).tap()
  await press(page, 'Options')
  const newScore = page.locator('.library > header > .primary')
  const shown = () =>
    newScore.evaluate((button) => getComputedStyle(button).opacity)
  assert.equal(await shown(), '0')
  await page.keyboard.press('Escape')
  await page.locator('#options').waitFor({ state: 'hidden' })
  assert.equal(await shown(), '1')
  assert.deepEqual(errors, [])
})

// A phone, and a tablet upright and on its side, each with what covers its top
// and its foot.
const COVERED = [
  { width: 390, height: 844, top: 59, bottom: 34 },
  { width: 820, height: 1180, top: 24, bottom: 20 },
  { width: 1180, height: 820, top: 24, bottom: 20 },
]

// Where things of the page and over it stand, from the top of the screen: the
// foot of the lower of the two round buttons at the top, the top of the title,
// of the composer’s name, and of the music, the top of the higher of the two
// buttons by the thumb, how far down the paper under them is whole, and whether
// that paper is shown.
function roomOnPage(page: Page) {
  return page.evaluate(() => {
    const box = (selector: string) => {
      const found = document.querySelector(`.editor ${selector}`)
      if (!found) throw new Error(`Nothing is ${selector}`)
      return found.getBoundingClientRect()
    }
    const margin = box('.foot-margin')
    const shown = document
      .querySelector('.foot-margin')
      ?.checkVisibility({ opacityProperty: true })
    return {
      buttons: Math.max(box('.way-back').bottom, box('.options-opener').bottom),
      title: box('.heading h2').top,
      composer: box('.heading p').top,
      music: box('.systems svg').top,
      byThumb: Math.min(box('.plays .tool').top, box('.circle-button').top),
      byThumbFoot: box('.circle-button').bottom,
      paper: margin.top + 24,
      isPaperShown: shown,
    }
  })
}

for (const { width, height, top, bottom } of COVERED) {
  test(`on a screen ${width} wide a page that is read starts under the round buttons and ends over those by the thumb, with room between, and the music goes under them once it is scrolled`, async () => {
    const { page, errors } = await openApp(width, height)
    await coverEdges(page, { top, bottom })
    const atRest = await roomOnPage(page)
    assert.equal(atRest.buttons, top + 44)
    assert.equal(atRest.title, atRest.buttons + 16)
    assert.ok(atRest.composer > atRest.title)
    assert.ok(atRest.music > atRest.composer)
    // Over what covers the foot of the screen, and on a phone on paper that is
    // whole from a little over them. On a wider screen it would hide a line.
    assert.equal(atRest.byThumbFoot, height - bottom)
    assert.equal(atRest.isPaperShown, width < 660)
    if (width < 660) assert.equal(atRest.paper, atRest.byThumb - 12)

    await page.locator('.sheet').evaluate((sheet) => sheet.scrollBy(0, 160))
    await page.locator('.sheet[data-scrolled]').waitFor()
    const scrolled = await roomOnPage(page)
    assert.equal(scrolled.buttons, atRest.buttons)
    assert.equal(scrolled.byThumb, atRest.byThumb)
    assert.ok(scrolled.title < scrolled.buttons)
    assert.equal(scrolled.isPaperShown, false)

    await page.locator('.sheet').evaluate((sheet) => sheet.scrollTo(0, 0))
    await page.locator('.sheet:not([data-scrolled])').waitFor()
    assert.deepEqual(await roomOnPage(page), atRest)
    assert.deepEqual(errors, [])
  })
}

test('with several notes selected the button by the thumb opens their circle, and a choice is done to them all', async () => {
  const { page, errors, finger } = await openApp()
  await finger.hold(await notehead(page, 1))
  await finger.up()
  await page.keyboard.press('Escape')
  await circleOn(page).waitFor({ state: 'detached' })
  await page.keyboard.press('Shift+ArrowRight')
  await pressButton(page)
  assert.equal(
    await choicesOn(page),
    'n Octave up, ne Slur, e Length, se Copy, s Octave down, sw More, w Repeat, nw Delete',
  )
  await choice(page, 'Delete').tap()
  await circleOn(page).waitFor({ state: 'detached' })
  assert.deepEqual(await stored(page, ODE), [
    'E4 quarter',
    'rest quarter',
    'rest quarter',
    'G4 quarter',
  ])
  assert.deepEqual(errors, [])
})

// On a small phone, a phone, and a tablet, each also with the browser's letters
// as large as they are set.
const SCREENS = [
  [320, 568],
  [390, 844],
  [820, 1180],
] as const

const LOOKS = ['label', 'riso', 'sheer', 'sheer as glass']

// The app in a look, with the circle on and a score open.
async function openIn(look: string, width = 390, height = 844) {
  const context = await newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
  })
  const [name, , kind] = look.split(' ')
  await context.addInitScript(
    (settings) => {
      localStorage['gakufu.settings'] ??= JSON.stringify(settings)
    },
    { circle: 'on', look: name, ...(kind && { sheer: kind }) },
  )
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(address)
  await openSample(page, ODE)
  return { context, page, errors }
}

for (const look of LOOKS) {
  test(`every sign and word of a circle lies inside its own round place with room round it, on each screen and with large letters, in ${look}`, async () => {
    for (const [width, height] of SCREENS) {
      for (const letters of ['usual', 'large']) {
        const { context, page } = await openIn(look, width, height)
        if (letters === 'large') {
          await page.addStyleTag({
            content: ':root:root { font-size: 175% !important }',
          })
        }
        const finger = await holderOn(page)
        const shown = `${width} wide, ${letters} letters`
        await pressButton(page)
        assert.deepEqual(await straysOn(page), [], `the page, ${shown}`)
        await choice(page, 'Speed').tap()
        await choice(page, '100%').waitFor()
        await opened(page)
        assert.deepEqual(await straysOn(page), [], `Speed, ${shown}`)
        await page.keyboard.press('Escape')
        await page.keyboard.press('Escape')
        await circleOn(page).waitFor({ state: 'detached' })
        await press(page, 'Play')
        await pressButton(page)
        assert.deepEqual(await straysOn(page), [], `playing, ${shown}`)
        await choice(page, 'Stop').tap()
        await circleOn(page).waitFor({ state: 'detached' })
        const note = await notehead(page, 1)
        await finger.hold(note)
        await finger.up()
        assert.deepEqual(await straysOn(page), [], `a note, ${shown}`)
        await choice(page, 'Length').tap()
        await choice(page, 'Whole').waitFor()
        await opened(page)
        assert.deepEqual(await straysOn(page), [], `Length, ${shown}`)
        await choice(page, 'Back').tap()
        // The circle it came from is whole again before it is pressed.
        await choice(page, 'Finger').waitFor()
        await page.waitForTimeout(400)
        await choice(page, 'Finger').tap()
        await choice(page, 'Finger 1').waitFor()
        await opened(page)
        assert.deepEqual(await straysOn(page), [], `Finger, ${shown}`)
        await page.keyboard.press('Escape')
        await page.keyboard.press('Escape')
        await circleOn(page).waitFor({ state: 'detached' })
        await finger.hold({ x: note.x, y: note.y + 36 })
        await finger.up()
        assert.deepEqual(await straysOn(page), [], `a measure, ${shown}`)
        await page.keyboard.press('Escape')
        await circleOn(page).waitFor({ state: 'detached' })
        await finger.hold(note)
        await finger.up()
        await page.keyboard.press('Escape')
        await circleOn(page).waitFor({ state: 'detached' })
        await page.keyboard.press('Shift+ArrowRight')
        await pressButton(page)
        assert.deepEqual(await straysOn(page), [], `several notes, ${shown}`)
        await context.close()
      }
    }
  })
}

// What of the circle moves now, with every motion held at its start: the name
// of each motion, how long it takes, and for a circle the place on the screen
// that it grows out of or goes into. Anything but a motion of `opacity` or a
// transform is named too. All of it is then ended, and the picture of a circle
// that went is gone before the next one is looked for.
async function motionsOf(page: Page): Promise<string[]> {
  const motions = await page.evaluate(() => {
    const FREE = ['opacity', 'scale', 'rotate', 'translate', 'transform']
    const found = document.getAnimations().flatMap((motion) => {
      const { effect } = motion
      if (!(motion instanceof CSSAnimation)) return []
      if (!(effect instanceof KeyframeEffect)) return []
      const moved = effect.target
      if (!moved?.matches('.circle-layer :is(.circle, .is-chosen > button)')) {
        return []
      }
      const { left, top, transformOrigin } = getComputedStyle(moved)
      const [x = 0, y = 0] = [left, top].map(Number.parseFloat)
      const [byX = 0, byY = 0] = transformOrigin
        .split(' ')
        .map(Number.parseFloat)
      const place = moved.matches('.circle')
        ? `, at ${Math.round(x + byX)} ${Math.round(y + byY)}`
        : ''
      const others = effect
        .getKeyframes()
        .flatMap((frame) => Object.keys(frame))
        .filter((name) => !FREE.includes(name))
        .filter(
          (name) => !/^(offset|computedOffset|easing|composite)$/.test(name),
        )
      const costly = others.length > 0 ? `, moving ${others.join(' ')}` : ''
      const { duration } = effect.getComputedTiming()
      return [`${motion.animationName}, ${duration} ms${place}${costly}`]
    })
    for (const motion of document.getAnimations()) motion.finish()
    return found.toSorted()
  })
  await page.locator('.circle-parting').waitFor({ state: 'detached' })
  return motions
}

const placed = ({ x, y }: Point) => `${Math.round(x)} ${Math.round(y)}`

for (const look of LOOKS) {
  test(`the circle grows out of its button or the finger and goes back into it, the circle of a choice out of that choice, and a choice that is made flies off, each in under a fifth of a second, in ${look}`, async () => {
    const { page, errors } = await openIn(look)
    // A phone whose foot the system's bar covers.
    await coverEdges(page, { bottom: 34 })
    const finger = await holderOn(page)
    await stopMotion(page)
    const stage = () => page.locator('.stage').boundingBox()
    const room = await stage()
    const box = await page.locator('.circle-button').boundingBox()
    assert.ok(box)
    const button = placed({
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
    })

    await press(page, 'What to do')
    await circleOn(page).waitFor()
    assert.deepEqual(await motionsOf(page), [
      `open-circle, 150 ms, at ${button}`,
    ])
    // The page keeps its room, and is not laid out anew under the circle.
    assert.deepEqual(await stage(), room)

    const speed = placed(await placeOf(page, 'Speed'))
    await choice(page, 'Speed').tap()
    await page.locator('.circle-parting').waitFor({ state: 'attached' })
    assert.deepEqual(await motionsOf(page), [
      `close-circle, 100 ms, at ${speed}`,
      `open-circle, 150 ms, at ${speed}`,
    ])
    await page.keyboard.press('Escape')
    await page.locator('.circle-parting').waitFor({ state: 'attached' })
    assert.deepEqual(await motionsOf(page), [
      `close-circle, 100 ms, at ${speed}`,
      `open-circle, 150 ms, at ${speed}`,
    ])
    await page.keyboard.press('Escape')
    await page.locator('.circle-parting').waitFor({ state: 'attached' })
    assert.deepEqual(await motionsOf(page), [
      `close-circle, 100 ms, at ${button}`,
    ])

    const note = await notehead(page, 1)
    await finger.down(note)
    await circleOn(page).waitFor()
    assert.deepEqual(await motionsOf(page), [
      `open-circle, 150 ms, at ${placed(note)}`,
    ])
    await finger.by(0, -70)
    await finger.up()
    await page.locator('.circle-parting').waitFor({ state: 'attached' })
    assert.deepEqual(
      (await motionsOf(page)).map((motion) => motion.replace(/, at.*/, '')),
      ['fade-circle, 90 ms', 'land-choice, 170 ms'],
    )
    assert.deepEqual(errors, [])
  })
}

// Where the middle of the open circle is.
async function middleOf(page: Page): Promise<Point> {
  const plate = await page.locator('.circle-plate').boundingBox()
  assert.ok(plate)
  return { x: plate.x + plate.width / 2, y: plate.y + plate.height / 2 }
}

test('a finger that comes down on a note has a ring round it from the start, and the circle opens round the finger, which may slip a little', async () => {
  const { page, errors, finger } = await openApp()
  const note = await notehead(page, 1)
  await finger.down(note)
  const ring = page.locator('.hold-ring:not([hidden])')
  await ring.waitFor({ state: 'attached' })
  const box = await ring.boundingBox()
  assert.ok(box)
  const ringed = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  assert.ok(Math.hypot(ringed.x - note.x, ringed.y - note.y) < 1)
  await finger.by(3, 2)
  await opened(page)
  assert.equal(await ring.count(), 0)
  const middle = await middleOf(page)
  assert.ok(Math.hypot(middle.x - note.x, middle.y - note.y) <= 4)
  await finger.up()
  assert.deepEqual(errors, [])
})

test('while the score is changed a tap on a note opens its circle at the place it always has, clear of the note, a tap on another note has it be that note’s, and a tap on no note closes it', async () => {
  const { page, errors } = await openApp()
  // A sharp moves the notes after it, so each is looked for as it is tapped.
  const second = () => notehead(page, 1)
  const fourth = () => notehead(page, 3)
  const tap = async (place: Point | Promise<Point>) => {
    const { x, y } = await place
    // A tap too soon after the last one would be the second of two.
    await page.waitForTimeout(400)
    await page.touchscreen.tap(x, y)
  }
  // While it is only read, a tap offers what to play, and no circle.
  await tap(second())
  await page.getByRole('button', { name: 'Change', exact: true }).waitFor()
  assert.equal(await circleOn(page).count(), 0)
  await press(page, 'Change')
  await opened(page)
  const usual = await middleOf(page)
  assert.deepEqual(usual, { x: 252, y: 649 })
  await choice(page, 'Sharp').tap()
  await circleOn(page).waitFor({ state: 'detached' })
  assert.deepEqual(await raised(page), [0, 1, 0, 0])

  await tap(fourth())
  await opened(page)
  assert.deepEqual(await middleOf(page), usual)
  await tap(second())
  await opened(page)
  assert.deepEqual(await middleOf(page), usual)
  await choice(page, 'Flat').tap()
  assert.deepEqual(await raised(page), [0, 0, 0, 0])

  await tap(fourth())
  await opened(page)
  await tap({ x: 60, y: 480 })
  await circleOn(page).waitFor({ state: 'detached' })
  assert.equal(await modeNow(page), 'normal')
  assert.deepEqual(errors, [])
})

test('the round button does all of it by taps alone, a second circle and the list of the rest too', async () => {
  const { page, errors } = await openApp()
  const { x, y } = await notehead(page, 1)
  await page.touchscreen.tap(x, y)
  await pressButton(page)
  await assertUsable(page, 'the circle')
  await choice(page, 'Flat').tap()
  assert.deepEqual(await raised(page), [0, -1, 0, 0])
  await pressButton(page)
  await choice(page, 'Length').tap()
  await choice(page, 'Eighth').tap()
  assert.equal((await stored(page, ODE))[1], 'E4 eighth')
  await pressButton(page)
  await choice(page, 'More').tap()
  const more = page.getByRole('dialog', { name: 'More' })
  await more.getByRole('button', { name: 'Marks' }).waitFor()
  assert.deepEqual(errors, [])
})

test('a keyboard goes round the circle with its arrows and out of it with Escape', async () => {
  const { page, errors } = await openApp()
  const { x, y } = await notehead(page, 1)
  await page.touchscreen.tap(x, y)
  const button = page.getByRole('button', { name: 'What to do' })
  await button.press('Enter')
  await circleOn(page).waitFor()
  const focused = () =>
    page.evaluate(() => document.activeElement?.getAttribute('aria-label'))
  assert.equal(await focused(), 'What to do with the note')
  await page.keyboard.press('ArrowRight')
  assert.equal(await focused(), 'Sharp')
  await page.keyboard.press('ArrowLeft')
  assert.equal(await focused(), 'Delete')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  await choice(page, 'Finger 1').waitFor()
  assert.equal(await focused(), 'Finger')
  await page.keyboard.press('ArrowDown')
  assert.equal(await focused(), 'Finger 1')
  // Back a circle, and then to the page.
  await page.keyboard.press('Escape')
  await choice(page, 'Sharp').waitFor()
  await page.keyboard.press('Escape')
  await circleOn(page).waitFor({ state: 'detached' })
  assert.equal(await focused(), 'What to do')
  assert.deepEqual(errors, [])
})

for (const [screen, width, height, insets] of [
  ['a phone upright', 390, 844, { bottom: 34 }],
  ['a phone on its side', 844, 390, { left: 59, right: 59, bottom: 21 }],
  ['a tablet', 820, 1180, { bottom: 20 }],
] as const) {
  test(`on ${screen} the circle and its button are whole, clear of the round corners, in either corner`, async () => {
    const { page, errors, finger } = await openApp(width, height)
    await coverEdges(page, insets)
    const { left = 0, right = 0, bottom } = { left: 0, right: 0, ...insets }
    const beyond = (what: string) =>
      page.locator(what).evaluateAll(
        (all, seen) =>
          all
            .map((one) => ({
              text: one.textContent,
              box: one.getBoundingClientRect(),
            }))
            .filter(
              ({ box }) =>
                box.width > 0 &&
                (box.left < seen.left ||
                  box.top < 0 ||
                  box.right > seen.right ||
                  box.bottom > seen.bottom),
            )
            .map(({ text }) => text),
        { left, right: width - right, bottom: height - bottom },
      )
    // The last head in sight is near an edge.
    for (const index of [0, 7]) {
      await finger.hold(await notehead(page, index))
      await finger.up()
      assert.deepEqual(await beyond('.circle > button, .circle .word'), [])
      await page.keyboard.press('Escape')
      await circleOn(page).waitFor({ state: 'detached' })
    }
    assert.deepEqual(await beyond('.circle-button'), [])
    const middle = async () => {
      const box = await page.locator('.circle-button').boundingBox()
      assert.ok(box)
      return box.x + box.width / 2
    }
    assert.ok((await middle()) > width / 2)
    await press(page, 'Options')
    await page.getByRole('tab', { name: 'Gakufu' }).tap()
    await page.locator('#options .for-touch > summary').tap()
    await page.getByLabel('Its button on the left').tap()
    await press(page, 'Close')
    assert.ok((await middle()) < width / 2)
    assert.deepEqual(await beyond('.circle-button'), [])
    assert.deepEqual(errors, [])
  })
}

test('with the circle off in Options the row of tools is back, a finger that rests opens nothing, and one drawn up a note scrolls', async () => {
  const { page, errors, finger } = await openApp()
  await press(page, 'Options')
  await page.getByRole('tab', { name: 'Gakufu' }).tap()
  await page.locator('#options .for-touch > summary').tap()
  await page.getByLabel('Circle menu').tap()
  await press(page, 'Close')
  const before = await stored(page, ODE)
  const note = await notehead(page, 20)
  await page.touchscreen.tap(note.x, note.y)
  await press(page, 'Change')
  const kit = page.getByRole('toolbar', { name: 'Changing the score' })
  await kit.getByRole('button', { name: 'Sharpen' }).waitFor()
  assert.equal(
    await page.getByRole('button', { name: 'What to do' }).count(),
    0,
  )
  await finger.down(note)
  await page.waitForTimeout(500)
  assert.equal(await circleOn(page).count(), 0)
  await finger.up()
  await finger.down(note)
  await finger.by(0, -120)
  await finger.up()
  assert.ok((await scrolled(page)) > 0)
  assert.deepEqual(await stored(page, ODE), before)
  assert.deepEqual(errors, [])
})

test('Help says what is held for each thing, and has an entry on the circle', async () => {
  const { page, errors } = await openApp()
  await press(page, 'Options', 'Help')
  const help = page.getByRole('dialog', { name: 'Help' })
  const search = help.getByRole('searchbox', { name: 'Search Help' })
  for (const [words, title, where] of [
    ['sharpen', 'Sharpen', 'round a note you hold'],
    ['up a step', 'Up a step', 'after “Change” on a note'],
    ['tie', 'Tie', '“More” round a note you hold'],
    [
      'delete measures',
      'Delete the selected measures',
      'round a measure you hold',
    ],
    ['first ending', 'First ending', '“More” round a measure you hold'],
    ['fermata', 'Fermata', '“Marks” in “More”'],
  ] as const) {
    await search.fill(words)
    const row = help
      .getByRole('listitem')
      .filter({ has: page.getByText(title, { exact: true }) })
      .first()
    assert.equal(await row.locator('.where').textContent(), where, title)
  }
  await search.fill('')
  await help.getByText('The circle menu').tap()
  await help.getByText('Hold a note until the circle opens').waitFor()
  assert.deepEqual(errors, [])
})
