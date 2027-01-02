// The page under a finger stays where it is: a tap, the circle it opens, what is
// chosen there, and what comes and goes at the foot of the screen move none of
// the music.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Page } from 'playwright'
import { choice, circleOn, ODE, opened, pressButton } from './circlePage.ts'
import {
  coverEdges,
  modeNow,
  notehead,
  openApp,
  openSample,
  press,
  selectedCount,
  swipeToRest,
  UPRIGHT,
  type Point,
} from './phonePage.ts'

// The browser takes two taps nearer together than this on one thing for two of
// a double tap.
const APART = 450

async function openOde(width: number, height: number, circle?: 'off') {
  const { page, errors } = await openApp(width, height, circle ?? 'on')
  await coverEdges(page, { top: width < 500 ? 59 : 24, bottom: 34 })
  await openSample(page, ODE)
  return { page, errors }
}

// Where the music is on the screen, whatever it was that moved it there.
function musicAt(page: Page): Promise<number> {
  return page
    .locator('.systems')
    .evaluate((music) => Math.round(music.getBoundingClientRect().top))
}

// The notehead that is nearest to a place on the screen.
function noteNear(page: Page, place: Point): Promise<Point> {
  return page.locator('.systems .vf-notehead').evaluateAll((all, place) => {
    const [nearest] = all
      .map((one) => {
        const { left, top, width, height } = one.getBoundingClientRect()
        return { x: left + width / 2, y: top + height / 2 }
      })
      .toSorted(
        (one, other) =>
          Math.hypot(one.x - place.x, one.y - place.y) -
          Math.hypot(other.x - place.x, other.y - place.y),
      )
    if (!nearest) throw new Error('No note is on the page')
    return nearest
  }, place)
}

// How far the circle is from what is selected, in CSS pixels: under nothing
// where it hides some of that.
function clearance(page: Page): Promise<number> {
  return page.evaluate(() => {
    const plate = document
      .querySelector('.circle-plate')
      ?.getBoundingClientRect()
    if (!plate) throw new Error('No circle is open')
    const middle = {
      x: plate.left + plate.width / 2,
      y: plate.top + plate.height / 2,
    }
    const marks = document.querySelectorAll('.overlay :is(.selected, .measure)')
    return Math.min(
      ...[...marks].map((mark) => {
        const { left, top, right, bottom } = mark.getBoundingClientRect()
        const x = Math.max(left - middle.x, middle.x - right, 0)
        const y = Math.max(top - middle.y, middle.y - bottom, 0)
        return Math.round(Math.hypot(x, y) - plate.width / 2)
      }),
    )
  })
}

interface Tapped {
  what: string
  // Has it selected with taps alone, at a place on the screen.
  select: (page: Page, place: Point) => Promise<void>
  // Opens its circle, where no tap has by then.
  open?: string
  // What is chosen from its circle, one after the other.
  choices: string[]
}

async function tapNote(page: Page, place: Point): Promise<Point> {
  const note = await noteNear(page, place)
  await page.waitForTimeout(APART)
  await page.touchscreen.tap(note.x, note.y)
  return note
}

const TAPPED: Tapped[] = [
  {
    what: 'a note',
    select: async (page, place) => void (await tapNote(page, place)),
    open: 'Change',
    choices: ['Higher', 'Lower', 'Copy'],
  },
  {
    what: 'a rest',
    select: async (page, place) => {
      await tapNote(page, place)
      await press(page, 'Change')
      await opened(page)
      await choice(page, 'Delete').tap()
      await circleOn(page).waitFor({ state: 'detached' })
      await page.waitForTimeout(APART)
      await page.locator('.overlay .selected').tap({ force: true })
    },
    choices: ['Length', 'Eighth'],
  },
  {
    what: 'a measure',
    select: async (page, place) => {
      const note = await tapNote(page, place)
      await page.touchscreen.tap(note.x, note.y)
    },
    open: 'Change the measure',
    choices: ['Copy'],
  },
  {
    what: 'a measure on both staves',
    select: async (page, place) => {
      const note = await tapNote(page, place)
      await page.touchscreen.tap(note.x, note.y)
    },
    open: 'Change the measure',
    choices: ['Both staves', 'Copy'],
  },
]

// Each place on the screen that something is tapped at, as parts of its width
// and its height: where the circle stands, beside it, and over it.
const PLACES = [
  { x: 0.7, y: 0.72 },
  { x: 0.25, y: 0.72 },
  { x: 0.7, y: 0.35 },
]

for (const [width, height] of UPRIGHT) {
  for (const { what, select, open, choices } of TAPPED) {
    test(`on a screen ${width} wide the page stays where it is as the circle opens for ${what}, as each choice is made, and as it closes, and the circle hides none of it`, async () => {
      const { page, errors } = await openOde(width, height)
      for (const part of PLACES) {
        const before = await musicAt(page)
        const stays = async (after: string) =>
          assert.equal(await musicAt(page), before, after)
        await select(page, { x: part.x * width, y: part.y * height })
        await stays('a tap')
        if (open) await press(page, open)
        await opened(page)
        await stays('the circle opening')
        assert.ok(
          (await clearance(page)) > 0,
          'the circle hides what it is for',
        )
        for (const name of choices) {
          // Most choices close the circle.
          if ((await circleOn(page).count()) === 0) await pressButton(page)
          await choice(page, name).tap()
          await stays(name)
        }
        if (choices.includes('Copy')) await press(page, 'Don’t paste')
        await stays('the message going')
        await press(page, 'Done')
        await stays('Done')
      }
      assert.equal(await modeNow(page), 'view')
      assert.deepEqual(errors, [])
    })
  }
}

for (const [width, height] of UPRIGHT) {
  test(`on a screen ${width} wide the page stays where it is as one thing after another is tapped while the score is changed, a note twice too`, async () => {
    const { page, errors } = await openOde(width, height)
    await tapNote(page, { x: width / 2, y: height * 0.4 })
    await press(page, 'Change')
    await opened(page)
    const before = await musicAt(page)
    // The first note of a line is at the other side than the circle.
    const starts = [1, 2].map(async (line) => {
      const system = page.locator('.systems svg').nth(line)
      const box = await system.locator('.vf-notehead').first().boundingBox()
      assert.ok(box)
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    })
    const places = await Promise.all(starts)
    for (const place of places) {
      await tapNote(page, place)
      await opened(page)
      assert.equal(await musicAt(page), before, 'a tap')
      assert.ok((await clearance(page)) > 0, 'the circle hides the note')
    }
    for (const place of places) {
      const note = await tapNote(page, place)
      await page.touchscreen.tap(note.x, note.y)
      await circleOn(page).waitFor({ state: 'detached' })
      assert.ok((await selectedCount(page)) > 1)
      assert.equal(await musicAt(page), before, 'a second tap')
    }
    assert.deepEqual(errors, [])
  })

  test(`on a screen ${width} wide the page stays where it is, near its end, as the circle opens for the last note and closes`, async () => {
    const { page, errors } = await openOde(width, height)
    // The last line is low on the screen, where the circle stands.
    const last = (await page.locator('.systems .vf-notehead').count()) - 1
    const { y } = await notehead(page, last)
    await page
      .locator('.sheet')
      .evaluate((sheet, by) => sheet.scrollBy(0, by), y - height * 0.85)
    const before = await musicAt(page)
    await tapNote(page, await notehead(page, last))
    assert.equal(await musicAt(page), before, 'a tap')
    await press(page, 'Change')
    await opened(page)
    assert.equal(await musicAt(page), before, 'the circle opening')
    assert.ok((await clearance(page)) > 0, 'the circle hides the note')
    await press(page, 'Done')
    assert.equal(await musicAt(page), before, 'Done')
    assert.deepEqual(errors, [])
  })

  test(
    `on a screen ${width} wide the page stays where it is as the circle opens for several notes and a choice is done to them`,
    chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
    async () => {
      const { page, errors } = await openOde(width, height)
      const from = await noteNear(page, { x: width * 0.3, y: height * 0.7 })
      const to = await noteNear(page, { x: width * 0.6, y: from.y })
      const before = await musicAt(page)
      await swipeToRest(page, { from, to })
      // The browser takes a tap too soon after for one that stops what the
      // finger set going.
      await page.waitForTimeout(1000)
      await press(page, 'Change')
      await opened(page)
      assert.equal(await musicAt(page), before, 'the circle opening')
      assert.ok((await clearance(page)) > 0, 'the circle hides some of them')
      await choice(page, 'Higher').tap()
      assert.equal(await musicAt(page), before, 'Higher')
      assert.deepEqual(errors, [])
    },
  )

  test(`with the circle off, on a screen ${width} wide, the page stays where it is as the row at the foot comes, changes, and goes`, async () => {
    const { page, errors } = await openOde(width, height, 'off')
    const before = await musicAt(page)
    const stays = async (after: string) =>
      assert.equal(await musicAt(page), before, after)
    await tapNote(page, { x: width / 2, y: height * 0.6 })
    await stays('a tap')
    for (const name of ['Change', 'Up a step', 'Copy', 'Don’t paste', 'Done']) {
      await press(page, name)
      await stays(name)
    }
    assert.deepEqual(errors, [])
  })
}

test('a paste out of sight, and a change to a note under the row at the foot, scroll the page only as far as shows it', async () => {
  const { page, errors } = await openOde(390, 844)
  const row = () =>
    page
      .locator('.cells')
      .evaluate((cells) => Math.round(cells.getBoundingClientRect().top))
  const marked = () =>
    page
      .locator('.overlay .selected')
      .evaluate((mark) => Math.round(mark.getBoundingClientRect().bottom))
  // The second line of the page is under the row once it is there.
  const before = await musicAt(page)
  await tapNote(page, { x: 200, y: 770 })
  await press(page, 'Change')
  await opened(page)
  assert.equal(await musicAt(page), before)
  const under = (await marked()) - (await row())
  assert.ok(under > 0, `the note is ${under} under the row`)
  await choice(page, 'Higher').tap()
  const shown = (await row()) - (await marked())
  assert.ok(shown >= 0 && shown <= 32, `the note is ${shown} over the row`)

  // What was copied is pasted under the title, which is out of sight by then.
  await press(page, 'Done')
  await tapNote(page, { x: 200, y: 500 })
  await press(page, 'Copy')
  await tapNote(page, { x: 200, y: 330 })
  await page
    .locator('.sheet')
    .evaluate((sheet) => sheet.scrollTo(0, sheet.scrollHeight))
  await page.locator('.saying').getByText('Paste', { exact: true }).tap()
  await page.getByText('Pasted.').waitFor()
  const { top } = await page
    .locator('.overlay .selected')
    .evaluate((mark) => mark.getBoundingClientRect())
  assert.ok(top >= 59 && top <= 120, `what was pasted is at ${top}`)
  assert.deepEqual(errors, [])
})
