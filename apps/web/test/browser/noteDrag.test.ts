// Changing the score by a finger that drags a note, which goes up and down with
// it. How far is tested by itself, in `test/noteDrag.test.ts`.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  fingerOn,
  notehead,
  openApp as openPhone,
  openSample,
  press,
  scrolled,
  stored,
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

test('a selected note is dragged along the key with its name in sight, as one change to undo, and the page stays still', async () => {
  const { page, errors, finger } = await openApp()
  const note = await notehead(page, 1)
  await page.touchscreen.tap(note.x, note.y)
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
  await page.touchscreen.tap(lowest.x, lowest.y)
  await press(page, 'Change')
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
  await page.touchscreen.tap(note.x, note.y)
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
