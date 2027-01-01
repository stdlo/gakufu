// Changing the score by a finger or a mouse that drags a note, which goes up and
// down with it. How far a finger moves it is tested by itself, in `test/noteDrag.test.ts`.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Page } from 'playwright'
import {
  fingerOn,
  modeNow,
  notehead,
  openApp as openPhone,
  openSample,
  press,
  scales,
  scrolled,
  stored,
  swipe,
  type Point,
} from './phonePage.ts'
import { savedScore } from './savedScore.ts'

const ODE = 'Ode to Joy'

// The app with a score open, and the circle of choices, which a finger moves a
// note beside.
async function openApp() {
  const opened = await openPhone(390, 844, 'on')
  await openSample(opened.page, ODE)
  return { ...opened, finger: await fingerOn(opened.page) }
}

// Selects a note to change it, as a finger does.
async function change(page: Page, { x, y }: Point): Promise<void> {
  await page.touchscreen.tap(x, y)
  await press(page, 'Change')
}

test('while a score is only read, a finger drawn up from a note it has just tapped scrolls, one drawn across it selects, and neither changes a note', async () => {
  const { page, errors, finger } = await openApp()
  const before = await savedScore(page, ODE)
  const note = await notehead(page, 1)
  await page.touchscreen.tap(note.x, note.y)
  await finger.down(note)
  await finger.by(0, -120)
  await finger.up()
  assert.ok((await scrolled(page)) > 0)
  await page.locator('.sheet').evaluate((sheet) => sheet.scrollTo(0, 0))
  await finger.down(note)
  await finger.by(60, 0)
  await finger.up()
  assert.equal(await modeNow(page), 'view')
  assert.deepEqual(await savedScore(page, ODE), before)
  assert.deepEqual(errors, [])
})

test('a selected note is dragged along the key with its name in sight, as one change to undo, and the page stays still', async () => {
  const { page, errors, finger } = await openApp()
  const note = await notehead(page, 1)
  await change(page, note)
  await finger.down(note)
  await finger.by(0, -40)
  const name = page.locator('.passing-name')
  assert.equal(await name.textContent(), 'A4')
  // Clear of the finger, which is over the note.
  const box = await name.boundingBox()
  assert.ok(box && box.y + box.height < note.y - 40 - 30)
  await finger.up()
  await name.waitFor({ state: 'hidden' })
  assert.deepEqual(await stored(page, ODE), [
    'E4 quarter',
    'A4 quarter',
    'F4 quarter',
    'G4 quarter',
  ])
  assert.equal(await scrolled(page), 0)
  await press(page, 'Undo')
  assert.equal((await stored(page, ODE))[1], 'E4 quarter')
  assert.equal(
    await page.getByRole('button', { name: 'Undo' }).isDisabled(),
    true,
  )
  assert.deepEqual(errors, [])
})

test('a picked note of a chord is dragged by itself', async () => {
  const { page, finger } = await openApp()
  const lowest = await notehead(page, 4)
  await change(page, lowest)
  await page.waitForTimeout(400)
  await page.touchscreen.tap(lowest.x, lowest.y)
  await finger.down(lowest)
  await finger.by(0, 16)
  await finger.up()
  const { parts } = await savedScore(page, ODE)
  const [chord] = parts[0]?.staves[1]?.measures[0]?.voices[0]?.events ?? []
  assert.deepEqual(
    chord?.notes.map(({ step, octave }) => `${step}${octave}`),
    ['B2', 'E3', 'G3'],
  )
})

test('a finger that slips, one beside what is selected, and one that a second joins move no note', async () => {
  const { page, errors, finger } = await openApp()
  const before = await stored(page, ODE)
  const note = await notehead(page, 1)
  await change(page, note)
  await finger.down(note)
  await finger.by(3, -12)
  await finger.up()
  assert.deepEqual(await stored(page, ODE), before)

  await finger.down(note)
  await finger.by(0, 40)
  await finger.second({ x: 300, y: 600 })
  await finger.up()
  assert.deepEqual(await stored(page, ODE), before)

  await finger.down({ x: 200, y: 500 })
  await finger.by(0, -120)
  await finger.up()
  assert.deepEqual(await stored(page, ODE), before)
  assert.ok((await scrolled(page)) > 0)
  assert.deepEqual(errors, [])
})

test('a note dragged off the music goes on with the finger, its name goes with the finger, and a call puts it back', async () => {
  const { page, errors, finger } = await openApp()
  const before = await stored(page, ODE)
  const note = await notehead(page, 1)
  const name = page.locator('.passing-name')
  await change(page, note)
  // Further than the top of the music.
  const music = await page.locator('.systems').boundingBox()
  assert.ok(music && note.y - 160 < music.y)
  await finger.down(note)
  await finger.by(0, -160)
  assert.equal(await name.textContent(), 'D6')
  await finger.cancel()
  await name.waitFor({ state: 'hidden' })
  assert.deepEqual(await stored(page, ODE), before)

  await finger.down(note)
  await finger.by(0, -160)
  await finger.up()
  await name.waitFor({ state: 'hidden' })
  assert.equal((await stored(page, ODE))[1], 'D6 quarter')
  assert.deepEqual(errors, [])
})

for (const pointer of ['finger', 'mouse'] as const) {
  test(
    `a note dragged with a ${pointer} on music made four times as large goes no further than it does`,
    chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
    async () => {
      const { page, errors, finger } = await openApp()
      const { x, y } = await notehead(page, 1)
      await swipe(
        page,
        { from: { x, y: y - 20 }, to: { x, y: y - 80 } },
        { from: { x, y: y + 20 }, to: { x, y: y + 80 } },
      )
      assert.equal((await scales(page)).music, 4)
      await change(page, await notehead(page, 1))
      const note = await notehead(page, 1)
      if (pointer === 'finger') {
        await finger.down(note)
        await finger.by(0, -70)
        await finger.up()
      } else {
        await page.mouse.move(note.x, note.y)
        await page.mouse.down()
        await page.mouse.move(note.x, note.y - 70, { steps: 5 })
        await page.mouse.up()
      }
      assert.equal((await stored(page, ODE))[1], 'A4 quarter')
      // The note before it is as high as it was. Three steps of the staff are
      // 60 pixels here.
      const [before, dragged] = [
        await notehead(page, 0),
        await notehead(page, 1),
      ]
      assert.equal(Math.round(before.y - dragged.y), 60)
      assert.deepEqual(errors, [])
    },
  )
}
