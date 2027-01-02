// Changing the score by touch: the circle of choices round a note that a finger
// holds, and at its usual place for one that is tapped.
// What a slide means is tested by itself, in `test/circle.test.ts`.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Page } from 'playwright'
import { stopClockIn } from './editorPage.ts'
import {
  assertUsable,
  coverEdges,
  modeNow,
  newScore,
  notehead,
  openApp as openPhone,
  press,
  scrolled,
  selectedCount,
  stored,
  swipeToRest,
  type Point,
} from './phonePage.ts'
import { savedScore } from './savedScore.ts'
import {
  ASIDE,
  COVERED,
  ODE,
  choice,
  choicesOn,
  circleOn,
  holderOn,
  isLit,
  middleOf,
  middleOn,
  openApp,
  openAt,
  opened,
  pencilOn,
  placeOf,
  pressedOverScore,
  raised,
  roomOnPage,
  stopMotion,
} from './circlePage.ts'

test('a finger that rests on a note opens the circle round it, a slide lights a choice, and letting go does it', async () => {
  const { page, errors, finger } = await openApp()
  const note = await notehead(page, 1)
  await finger.hold(note)
  await finger.by(0, -70)
  assert.equal(await page.locator('[data-lit]').textContent(), 'Higher')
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
  await finger.goTo(await placeOf(page, 'Higher'))
  await isLit(page, 'Higher')
  await finger.goTo({ x: note.x + 6, y: note.y - 6 })
  assert.equal(await page.locator('[data-lit]').count(), 0)
  await finger.up()
  await circleOn(page).waitFor({ state: 'detached' })
  assert.deepEqual(await stored(page, ODE), before)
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
  const said = page.getByRole('status').filter({ hasText: 'Now it’s a rest' })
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
  await stopClockIn(page, 1000)
  const sheet = page.locator('.sheet')
  await sheet.evaluate((sheet) =>
    sheet.addEventListener(
      'scrollend',
      () => sheet.setAttribute('data-came-to-rest', ''),
      { once: true },
    ),
  )
  await finger.down(note)
  await page.clock.runFor(450)
  assert.equal(await circleOn(page).count(), 0)
  await finger.by(0, -150)
  await finger.up()
  assert.ok((await scrolled(page)) > 0)
  // The page goes on by itself once the finger has left it, and would take the
  // note from under the next one.
  await sheet.and(page.locator('[data-came-to-rest]')).waitFor()
  await sheet.evaluate((sheet) => sheet.scrollTo(0, 0))

  await finger.down(note)
  await page.clock.runFor(300)
  await finger.by(0, -8)
  await page.clock.runFor(300)
  assert.equal(await circleOn(page).count(), 0)
  // It holds what it was on, once it has been still for half a second, by
  // whenever the page heard of its last step.
  await page.clock.runFor(500)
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
  const { page, errors } = await openPhone()
  await newScore(page, 'Mine')
  const finger = await holderOn(page)
  const mine = (measure = 0) => stored(page, 'Mine', measure)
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
  await choice(page, 'Shorter').tap()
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
    'rest 16th',
    'rest quarter',
    'F5 quarter',
  ])
  assert.equal((await mine(1))[0], 'G5 quarter')
  assert.deepEqual(errors, [])
})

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
    assert.equal(await choice(page, 'Higher').isVisible(), true)
    assert.deepEqual(await stored(page, ODE), before)
    assert.deepEqual(errors, [])
  },
)

test(
  'nothing may refuse a touch that starts on a score until a pencil was used, so that a finger’s scroll waits for nothing',
  chromiumOnly('Only Chromium lets a test hold a pencil.'),
  async () => {
    const { page, errors } = await openApp(820, 1180)
    const session = await page.context().newCDPSession(page)
    // The test's own tools listen on the window too, in scripts with no
    // address.
    const ofApp = new Set<string>()
    session.on('Debugger.scriptParsed', ({ scriptId, url }) => {
      if (url.startsWith('http')) ofApp.add(scriptId)
    })
    await session.send('Debugger.enable')
    const { result } = await session.send('Runtime.evaluate', {
      expression: 'window',
    })
    const { objectId } = result
    assert.ok(objectId)
    const refusing = async () => {
      const { listeners } = await session.send(
        'DOMDebugger.getEventListeners',
        { objectId },
      )
      const starts = listeners.filter(
        ({ type, scriptId }) => type === 'touchstart' && ofApp.has(scriptId),
      )
      return starts.filter(({ passive }) => !passive).length
    }
    const note = await notehead(page, 1)
    assert.equal(await refusing(), 0)
    const pencil = await pencilOn(page, note)
    await pencil.up()
    assert.equal(await refusing(), 1)
    assert.deepEqual(errors, [])
  },
)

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
    await isLit(page, 'Higher')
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
  await isLit(page, 'Higher')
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
  await isLit(page, 'Higher')
  assert.equal(await moving(), 0)
  await finger.up()
  await circleOn(page).waitFor({ state: 'detached' })
  // What goes in its place would be there by the next frame.
  await page.evaluate(() => new Promise(requestAnimationFrame))
  assert.equal(await page.locator('.circle-parting').count(), 0)
  assert.deepEqual(await raised(page), [0, 1, 0, 0])
  assert.deepEqual(errors, [])
})

test('under a camera cut into the screen the round buttons are under it', async () => {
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
  assert.deepEqual(errors, [])
})

test('the bar stays beside an open Options on an iPad held upright, and on a phone is under it', async () => {
  for (const [width, height, isInSight] of [
    [820, 1180, true],
    [390, 844, false],
  ] as const) {
    const { page, errors } = await openApp(width, height)
    await press(page, 'Play')
    await page.getByRole('button', { name: 'Pause' }).waitFor()
    await press(page, 'Options')
    const isOver = await page
      .getByRole('toolbar', { name: 'Score' })
      .getByRole('button', { name: 'Pause' })
      .evaluate((pause) => {
        const { x, y, width, height } = pause.getBoundingClientRect()
        const there = document.elementFromPoint(x + width / 2, y + height / 2)
        return pause.contains(there)
      })
    assert.equal(isOver, isInSight, `${width} wide`)
    assert.deepEqual(errors, [])
  }
})

for (const { width, height, top, bottom } of COVERED) {
  test(`on a screen ${width} wide a page that is read starts under the round buttons and on a phone ends over the bar, with room between, and the music goes under them once it is scrolled`, async () => {
    const { page, errors } = await openApp(width, height)
    await coverEdges(page, { top, bottom })
    const atRest = await roomOnPage(page)
    assert.equal(atRest.buttons, top + 44)
    assert.equal(atRest.title, atRest.buttons + 16)
    assert.ok(atRest.composer > atRest.title)
    assert.ok(atRest.music > atRest.composer)
    // Over what covers the foot of the screen, and on a phone on paper that is
    // whole from a little over them. On a wider screen it would hide a line.
    assert.ok(atRest.barFoot <= height - bottom)
    assert.equal(atRest.isPaperShown, width < 660)
    if (width < 660) assert.ok(atRest.paper <= atRest.bar)

    await page.locator('.sheet').evaluate((sheet) => sheet.scrollBy(0, 160))
    await page.locator('.sheet[data-scrolled]').waitFor()
    const scrolled = await roomOnPage(page)
    assert.equal(scrolled.buttons, atRest.buttons)
    assert.equal(scrolled.bar, atRest.bar)
    assert.ok(scrolled.title < scrolled.buttons)
    assert.equal(scrolled.isPaperShown, false)

    await page.locator('.sheet').evaluate((sheet) => sheet.scrollTo(0, 0))
    await page.locator('.sheet:not([data-scrolled])').waitFor()
    assert.deepEqual(await roomOnPage(page), atRest)
    assert.deepEqual(errors, [])
  })
}

test(
  'on paper a score read by touch starts at the top and has none of the buttons over its page, so that what fits on one sheet takes one',
  chromiumOnly('Only Chromium prints to a file'),
  async () => {
    const { page, errors } = await openApp()
    await coverEdges(page, { top: 59, bottom: 34 })
    const printed = (await page.pdf({ format: 'A4' })).toString('latin1')
    assert.equal(printed.match(/\/Type\s*\/Page\b/g)?.length, 1)
    await page.emulateMedia({ media: 'print' })
    assert.deepEqual(await pressedOverScore(page), [])
    assert.deepEqual(errors, [])
  },
)

test('Change opens the circle of several notes that were picked, and a choice is done to them all', async () => {
  const { page, errors } = await openApp()
  const [second, third] = [await notehead(page, 1), await notehead(page, 2)]
  await swipeToRest(page, { from: second, to: third })
  // The browser takes a tap this soon after for one that stops what the finger
  // set going.
  await page.waitForTimeout(400)
  await press(page, 'Change')
  await opened(page)
  assert.equal(await middleOn(page).textContent(), '2 notesmeasure')
  assert.equal(
    await choicesOn(page),
    'n Higher, s Lower, w Shorter, e Longer, ne Copy, nw Paste, sw Delete, se More',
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

test('while a score is only read, a scroll that began with a rest makes no choice as it passes one, and a finger that stops on a choice for 300 milliseconds makes it', async () => {
  const { page, errors, finger } = await openApp()
  const note = await notehead(page, 1)
  // Only the test moves the clock, which says how long the finger rests.
  await page.clock.install()
  await stopClockIn(page, 1000)
  await finger.down(note)
  await page.clock.runFor(500)
  await circleOn(page).waitFor()
  await finger.by(0, -84)
  await page.clock.runFor(250)
  assert.equal(await page.locator('[data-lit]').count(), 0)
  await finger.up()
  assert.deepEqual(await raised(page), [0, 0, 0, 0])
  assert.equal(await modeNow(page), 'view')
  // It is a tap away then.
  assert.equal(await choice(page, 'Higher').isVisible(), true)
  await page.keyboard.press('Escape')

  await finger.down(note)
  await page.clock.runFor(500)
  await circleOn(page).waitFor()
  await finger.by(0, -84)
  await page.clock.runFor(300)
  await isLit(page, 'Higher')
  await finger.up()
  assert.deepEqual(await raised(page), [0, 1, 0, 0])

  // While it is changed, a slide needs no rest.
  await finger.down(await notehead(page, 1))
  await page.clock.runFor(500)
  await circleOn(page).waitFor()
  await finger.by(0, 84)
  await finger.up()
  assert.deepEqual(await raised(page), [0, 0, 0, 0])
  assert.deepEqual(errors, [])
})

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

// How large a thing is drawn at most, as a part of the size it stands at, at any
// time of what moves it.
function largestOf(page: Page, selector: string): Promise<number> {
  return page.evaluate((selector) => {
    const moved = document.querySelector<HTMLElement>(selector)
    if (!moved) throw new Error(`There is no ${selector}`)
    const motions = document
      .getAnimations()
      .filter((motion) => motion.effect instanceof KeyframeEffect)
      .filter(({ effect }) =>
        (effect as KeyframeEffect).target?.contains(moved),
      )
    const sizes: number[] = []
    for (let time = 0; time <= 500; time += 10) {
      for (const motion of motions) motion.currentTime = time
      const { width } = moved.getBoundingClientRect()
      sizes.push(width / moved.offsetWidth)
    }
    for (const motion of motions) motion.currentTime = 0
    return Number(Math.max(...sizes).toFixed(2))
  }, selector)
}

test('the ring round a finger fills for as long as the hold takes, and neither it nor the circle that grows out of it is ever drawn larger than it stands, which would have its edge jagged', async () => {
  const { page, errors, finger } = await openApp()
  await stopMotion(page)
  await finger.down(await notehead(page, 1))
  await page.locator('.hold-ring:not([hidden])').waitFor({ state: 'attached' })
  assert.equal(await largestOf(page, '.hold-ring'), 1)
  const empty = await page.locator('.hold-ring .fills').evaluate((line) => {
    const [motion] = line.getAnimations()
    if (!motion) return []
    return [0, 250, 500].map((time) => {
      motion.currentTime = time
      return Math.round(
        Number.parseFloat(getComputedStyle(line).strokeDashoffset),
      )
    })
  })
  const [atFirst = 0, halfway = 0, atLast] = empty
  assert.ok(atFirst > halfway && halfway > 0, `${empty}`)
  assert.equal(atLast, 0)
  await circleOn(page).waitFor()
  assert.equal(await largestOf(page, '.circle-plate'), 1)
  await finger.up()
  assert.deepEqual(errors, [])
})

test('while the score is changed a tap on a note opens its circle at the place it always has, clear of the note, Higher and Lower go on by a step a tap, a tap on another note has it be that note’s, and a tap on no note closes it', async () => {
  const { page, errors } = await openApp()
  // A note that is moved stands elsewhere, so each is looked for as it is tapped.
  const second = () => notehead(page, 1)
  const fourth = () => notehead(page, 3)
  const tap = async (place: Point | Promise<Point>) => {
    const { x, y } = await place
    // A tap too soon after the last one would be the second of two.
    await page.waitForTimeout(400)
    await page.touchscreen.tap(x, y)
  }
  // While it is only read, a tap picks the note, and opens no circle.
  await tap(second())
  await page.getByRole('button', { name: 'Change', exact: true }).waitFor()
  assert.equal(await selectedCount(page), 1)
  assert.equal(await circleOn(page).count(), 0)
  await press(page, 'Change')
  await opened(page)
  const usual = await middleOf(page)
  assert.deepEqual(usual, { x: 195, y: 619 })
  // Three taps as fast as they come are three steps.
  const higher = await placeOf(page, 'Higher')
  for (const _ of [1, 2, 3]) await page.touchscreen.tap(higher.x, higher.y)
  assert.deepEqual(await raised(page), [0, 3, 0, 0])
  assert.deepEqual(await middleOf(page), usual)

  await tap(fourth())
  await opened(page)
  assert.deepEqual(await middleOf(page), usual)
  await tap(second())
  await opened(page)
  assert.deepEqual(await middleOf(page), usual)
  await choice(page, 'Lower').tap()
  assert.deepEqual(await raised(page), [0, 2, 0, 0])

  await tap(fourth())
  await opened(page)
  await tap({ x: 60, y: 480 })
  await circleOn(page).waitFor({ state: 'detached' })
  assert.equal(await modeNow(page), 'normal')
  assert.deepEqual(errors, [])
})

test('what is refused while the circle is open is said over it, and a rest says nothing that its circle has', async () => {
  const { page, errors } = await openApp()
  await openAt(page, 1)
  const higher = await placeOf(page, 'Higher')
  const said = page.locator('.saying')
  for (let steps = 0; steps < 40 && !(await said.isVisible()); steps += 1) {
    await page.touchscreen.tap(higher.x, higher.y)
  }
  await said.getByText('A piano has no note that high.').waitFor()
  const [words, plate] = [
    await said.boundingBox(),
    await page.locator('.circle-plate').boundingBox(),
  ]
  assert.ok(words && plate)
  assert.ok(words.y + words.height <= plate.y)

  await choice(page, 'Delete').tap()
  await circleOn(page).waitFor({ state: 'detached' })
  const rest = await notehead(page, 0)
  await page.waitForTimeout(400)
  await page.touchscreen.tap(rest.x + 30, rest.y)
  await choice(page, 'Write here').waitFor()
  assert.equal(await page.locator('.saying').count(), 0)
  assert.deepEqual(errors, [])
})

test('a tap on the middle takes the measure, then both hands, then the note again, with the circle where it is', async () => {
  const { page, errors } = await openApp()
  await openAt(page, 1)
  const stands = await middleOf(page)
  const taken: [string | null, number][] = []
  for (let taps = 0; taps < 3; taps += 1) {
    await middleOn(page).tap()
    const marks = page.locator('.overlay .measure')
    taken.push([await middleOn(page).textContent(), await marks.count()])
    assert.deepEqual(await middleOf(page), stands)
  }
  assert.deepEqual(taken, [
    ['Measure 1both hands', 1],
    ['Both handsnote', 2],
    ['Emeasure', 0],
  ])
  await middleOn(page).tap()
  assert.equal(
    await choicesOn(page),
    'n Higher, s Lower, w Add before, e Add after, ne Copy, nw Paste, sw Delete, se More',
  )
  assert.deepEqual(errors, [])
})

test('a second tap soon after the first, on a note that the circle has opened over, has the circle of its measure and makes no choice, and a choice elsewhere on the circle is made at once', async () => {
  const { page, errors } = await openApp()
  const before = await savedScore(page, ODE)
  const first = await notehead(page, 1)
  await openAt(page, 1)
  const middle = await middleOf(page)
  // A note of the melody, and chords that are all their measure has.
  // The last is scrolled clear of the bar at the foot.
  for (const [index, top] of [
    [34, 0],
    [24, 0],
    [40, 40],
  ] as const) {
    await page
      .locator('.sheet')
      .evaluate((sheet, top) => sheet.scrollTo(0, top), top)
    // Longer after the last tap than a second one comes.
    await page.waitForTimeout(400)
    const { x, y } = await notehead(page, index)
    assert.ok(Math.hypot(x - middle.x, y - middle.y) < 138)
    await page.keyboard.press('Escape')
    await page.touchscreen.tap(x, y)
    await page
      .getByRole('menu', { name: 'What to do with the note', exact: true })
      .waitFor()
    await page.touchscreen.tap(x, y)
    await page
      .getByRole('menu', { name: 'What to do with the measure', exact: true })
      .waitFor()
    assert.deepEqual(await savedScore(page, ODE), before)
  }

  await page.locator('.sheet').evaluate((sheet) => sheet.scrollTo(0, 0))
  await page.waitForTimeout(400)
  await page.touchscreen.tap(first.x, first.y)
  await circleOn(page).waitFor()
  await choice(page, 'Higher').tap()
  assert.deepEqual(await raised(page), [0, 1, 0, 0])
  assert.deepEqual(errors, [])
})

test('the circle does all of it by taps alone, and shows the length that each way gives', async () => {
  const { page, errors } = await openApp()
  await openAt(page, 1)
  await assertUsable(page, 'the circle')
  await choice(page, 'Lower').tap()
  await choice(page, 'Sharp').tap()
  assert.equal((await stored(page, ODE))[1], 'D4 quarter')
  assert.match((await middleOn(page).textContent()) ?? '', /^D♯/)
  const signs = () =>
    Promise.all(
      ['Shorter', 'Longer'].map((name) =>
        choice(page, name).locator('.glyph').textContent(),
      ),
    )
  const [dottedEighth, dottedQuarter] = ['\uE1D7\uE1E7', '\uE1D5\uE1E7']
  assert.deepEqual(await signs(), [dottedEighth, dottedQuarter])
  await choice(page, 'Shorter').tap()
  await choice(page, 'Shorter').tap()
  assert.equal((await stored(page, ODE))[1], 'D4 eighth')
  assert.deepEqual(await signs(), ['\uE1D9', dottedEighth])
  await choice(page, 'More').tap()
  const more = page.getByRole('dialog', { name: 'More' })
  await more.getByRole('button', { name: 'Marks' }).waitFor()
  assert.deepEqual(errors, [])
})

test('a circle closes as the screen changes its size, and a tap opens it again', async () => {
  const { page, errors } = await openApp()
  await openAt(page, 1)
  await page.setViewportSize({ width: 844, height: 390 })
  await circleOn(page).waitFor({ state: 'detached' })
  // The music is laid out for the new size by then.
  await page.waitForTimeout(400)
  const { x, y } = await notehead(page, 1)
  await page.touchscreen.tap(x, y)
  await opened(page)
  assert.deepEqual(errors, [])
})

test('a keyboard goes round the circle with its arrows and out of it with Escape', async () => {
  const { page, errors } = await openApp()
  const { x, y } = await notehead(page, 1)
  await page.touchscreen.tap(x, y)
  await page.getByRole('button', { name: 'Change' }).press('Enter')
  await circleOn(page).waitFor()
  const focused = () =>
    page.evaluate(() => document.activeElement?.getAttribute('aria-label'))
  assert.equal(await focused(), 'What to do with the note')
  await page.keyboard.press('ArrowRight')
  assert.equal(await focused(), 'Higher')
  await page.keyboard.press('ArrowLeft')
  assert.equal(await focused(), 'E. Take the measure')
  for (const next of ['Higher', 'Lower', 'Shorter']) {
    await page.keyboard.press('ArrowRight')
    assert.equal(await focused(), next)
  }
  await page.keyboard.press('Enter')
  assert.equal((await stored(page, ODE))[1], 'E4 eighth')
  // The middle takes the measure, and its circle has the keyboard.
  await middleOn(page).press('Enter')
  await page
    .getByRole('menu', { name: 'What to do with the measure' })
    .waitFor()
  await page.keyboard.press('Escape')
  await circleOn(page).waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
})

for (const [screen, width, height, insets] of [
  ['a phone upright', 390, 844, { bottom: 34 }],
  ['a phone on its side', 844, 390, { left: 59, right: 59, bottom: 21 }],
  ['a tablet', 820, 1180, { bottom: 20 }],
] as const) {
  test(`on ${screen} the circle and the bar are whole, clear of the round corners, on either side`, async () => {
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
    assert.deepEqual(await beyond('.cells > .tool'), [])
    await openAt(page, 0)
    assert.deepEqual(await beyond('.circle > button, .circle .word'), [])
    const { x } = await middleOf(page)
    await page.keyboard.press('Escape')
    if (width < 660) {
      assert.equal(x, width / 2)
      return
    }
    assert.ok(x > width / 2)
    await press(page, 'Options')
    await page.getByRole('tab', { name: 'Gakufu' }).tap()
    await page.locator('#options .for-touch > summary').tap()
    await page.getByLabel('Circle on the left').tap()
    await press(page, 'Close', 'Done')
    await openAt(page, 0)
    assert.ok((await middleOf(page)).x < width / 2)
    assert.deepEqual(await beyond('.circle > button, .circle .word'), [])
    assert.deepEqual(errors, [])
  })
}

test('Help in a score says how the circle is opened, and no key', async () => {
  const { page, errors } = await openApp()
  await press(page, 'Options', 'Help')
  const help = page.getByRole('dialog', { name: 'Help' })
  await help.getByRole('heading', { name: 'By touch' }).waitFor()
  await help.getByText('Tap a note, then “Change”, or hold it').waitFor()
  assert.equal(await help.getByRole('list', { name: 'Keys here' }).count(), 0)
  assert.deepEqual(errors, [])
})
