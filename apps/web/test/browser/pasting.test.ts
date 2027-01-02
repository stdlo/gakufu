// Copying, pasting, and taking back with a finger alone.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Page } from 'playwright'
import { ODE, circleOn } from './circlePage.ts'
import {
  modeNow,
  notehead,
  openApp,
  openSample,
  press,
  selectedCount,
  stored,
  swipeToRest,
  type Point,
} from './phonePage.ts'

const FIRST = ['E4 quarter', 'E4 quarter', 'F4 quarter', 'G4 quarter']
const THIRD = ['C4 quarter', 'C4 quarter', 'D4 quarter', 'E4 quarter']

async function openOde(circle: 'on' | 'off', width?: number, height?: number) {
  const { page, errors } = await openApp(width, height, circle)
  await openSample(page, ODE)
  return { page, errors }
}

async function tap(page: Page, { x, y }: Point): Promise<void> {
  await page.touchscreen.tap(x, y)
}

// A note of the third measure, which starts the second line of a phone's page.
async function inThirdMeasure(page: Page, index: number): Promise<Point> {
  const system = page.locator('.systems svg').nth(1)
  const box = await system.locator('.vf-notehead').nth(index).boundingBox()
  assert.ok(box)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

// Two or three fingers that come down on the page together and go up.
async function tapWithFingers(page: Page, count: 2 | 3): Promise<void> {
  const session = await page.context().newCDPSession(page)
  const touchPoints = [100, 180, 260]
    .slice(0, count)
    .map((x, id) => ({ x, y: 300, id }))
  const type = 'Input.dispatchTouchEvent'
  await session.send(type, { type: 'touchStart', touchPoints })
  await session.send(type, { type: 'touchEnd', touchPoints: [] })
}

// Moves the note that “Change” was pressed for a step up, with what there is for
// it with the circle and without.
async function raise(page: Page, circle: 'on' | 'off'): Promise<void> {
  if (circle === 'off') await press(page, 'Up a step')
  else await circleOn(page).getByLabel('Higher', { exact: true }).tap()
}

const what = (page: Page) => page.locator('.saying').getByRole('status')
const paste = (page: Page) =>
  page.locator('.saying').getByRole('button', { name: 'Paste', exact: true })

for (const circle of ['on', 'off'] as const) {
  test(`with the circle ${circle}, a note touched is copied, and a tap on its place and one on Paste put it there, in sight, with Undo beside what is said`, async () => {
    const { page, errors } = await openOde(circle)
    await tap(page, await notehead(page, 3))
    await press(page, 'Copy')
    await what(page).getByText('Copied 1 note. Tap where to paste.').waitFor()
    assert.equal(await paste(page).getAttribute('aria-disabled'), 'true')
    // Too soon, it says what comes first.
    await paste(page).tap({ force: true })
    await what(page).getByText('First tap where to paste.').waitFor()
    assert.deepEqual(await stored(page, ODE), FIRST)

    await tap(page, await inThirdMeasure(page, 0))
    await paste(page).tap()
    await what(page).getByText('Pasted.').waitFor()
    assert.deepEqual(await stored(page, ODE, 2), [
      'G4 quarter',
      ...THIRD.slice(1),
    ])
    assert.equal(await selectedCount(page), 1)
    assert.equal(await circleOn(page).count(), 0)

    await page.locator('.saying').getByRole('button', { name: 'Undo' }).tap()
    assert.deepEqual(await stored(page, ODE, 2), THIRD)
    assert.deepEqual(errors, [])
  })
}

test(
  'several notes drawn over are copied and pasted, and all that was pasted is selected',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openOde('on')
    await swipeToRest(page, {
      from: await notehead(page, 1),
      to: await notehead(page, 3),
    })
    await page.getByRole('button', { name: 'From here' }).waitFor()
    // The browser takes a tap this soon after for one that stops what the
    // finger set going.
    await page.waitForTimeout(400)
    await press(page, 'Copy')
    await what(page).getByText('Copied 3 notes.').waitFor()
    await tap(page, await inThirdMeasure(page, 0))
    await paste(page).tap()
    await what(page).getByText('Pasted.').waitFor()
    assert.deepEqual(await stored(page, ODE, 2), [
      ...['E4 quarter', 'F4 quarter', 'G4 quarter'],
      'E4 quarter',
    ])
    assert.equal(await selectedCount(page), 3)
    assert.deepEqual(errors, [])
  },
)

test('a whole measure is pasted over the measure that one tap is in, wherever in it that is', async () => {
  const { page, errors } = await openOde('on')
  const note = await notehead(page, 1)
  await tap(page, note)
  await tap(page, note)
  await press(page, 'Change the measure')
  await circleOn(page).getByLabel('Copy', { exact: true }).tap()
  await what(page).getByText('Copied 1 measure.').waitFor()
  await tap(page, await inThirdMeasure(page, 2))
  assert.equal(await circleOn(page).count(), 0)
  await paste(page).tap()
  await what(page).getByText('Pasted.').waitFor()
  assert.deepEqual(await stored(page, ODE, 2), FIRST)
  // None of it went on over the barline.
  const next = ['E4 quarter', 'D4 eighth', 'D4 half']
  assert.deepEqual(await stored(page, ODE, 3), next)
  assert.equal(await modeNow(page), 'measures')
  assert.deepEqual(errors, [])
})

test('the circle has Paste once something was copied, for as many more times as it is wanted', async () => {
  const { page, errors } = await openOde('on')
  await tap(page, await notehead(page, 3))
  await press(page, 'Change')
  const onCircle = (name: string) =>
    circleOn(page).getByLabel(name, { exact: true })
  await onCircle('Copy').waitFor()
  assert.equal(await onCircle('Paste').count(), 0)
  await onCircle('Copy').tap()
  await tap(page, await inThirdMeasure(page, 0))
  await paste(page).tap()
  await what(page).getByText('Pasted.').waitFor()
  await tap(page, await inThirdMeasure(page, 2))
  await onCircle('Paste').tap()
  await what(page).getByText('Pasted.').waitFor()
  assert.deepEqual(await stored(page, ODE, 2), [
    ...['G4 quarter', 'C4 quarter', 'G4 quarter', 'E4 quarter'],
  ])
  assert.deepEqual(errors, [])
})

test('what is copied is pasted in another score, or let go of', async () => {
  const { page, errors } = await openOde('on')
  await tap(page, await notehead(page, 3))
  await press(page, 'Copy')
  await page.getByRole('link', { name: 'Back to the library' }).tap()
  await openSample(page, 'Study in A minor')
  await what(page).getByText('Copied 1 note. Tap where to paste.').waitFor()
  await press(page, 'Don’t paste')
  assert.equal(await page.locator('.saying').count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Play' }).count(), 1)
  assert.deepEqual(errors, [])
})

for (const look of ['label', 'material', 'riso', 'sheer'] as const) {
  test(`what a finger is told over the foot of the page can be read in the look ${look}`, async () => {
    const { page, errors } = await openApp(390, 844, 'on')
    await page.evaluate((look) => {
      const key = 'gakufu.settings'
      const kept = JSON.parse(localStorage.getItem(key) ?? '{}')
      localStorage.setItem(key, JSON.stringify({ ...kept, look }))
    }, look)
    await page.reload()
    await openSample(page, ODE)
    await tap(page, await notehead(page, 1))
    await press(page, 'Change')
    await raise(page, 'on')
    await tapWithFingers(page, 2)
    await what(page).getByText('Undid: ').waitFor()
    // It is what the screen shows there, and nothing is drawn over it.
    const shown = async () => (await what(page).screenshot()).toString('base64')
    const told = await shown()
    await what(page).evaluate((words) => {
      words.style.color = 'transparent'
    })
    assert.notEqual(await shown(), told)
    assert.deepEqual(errors, [])
  })
}

test(
  'after Done, two fingers and three ask before they undo and redo, with the button that does it, and say when there is nothing to undo',
  chromiumOnly('Only Chromium lets a test put two fingers on the screen'),
  async () => {
    const { page, errors } = await openOde('on')
    await tapWithFingers(page, 2)
    await what(page).getByText('Nothing to undo.').waitFor()
    assert.equal(await modeNow(page), 'view')
    await tap(page, await notehead(page, 1))
    await press(page, 'Change')
    await raise(page, 'on')
    await press(page, 'Done')
    await tapWithFingers(page, 2)
    await what(page).getByText('Undo: Up a step?').waitFor()
    assert.equal((await stored(page, ODE))[1], 'F4 quarter')
    await page.locator('.saying').getByRole('button', { name: 'Undo' }).tap()
    assert.deepEqual(await stored(page, ODE), FIRST)
    assert.equal(await modeNow(page), 'normal')
    await press(page, 'Done')
    await tapWithFingers(page, 3)
    await what(page).getByText('Redo: Up a step?').waitFor()
    await page.locator('.saying').getByRole('button', { name: 'Redo' }).tap()
    assert.equal((await stored(page, ODE))[1], 'F4 quarter')
    assert.deepEqual(errors, [])
  },
)

for (const circle of ['on', 'off'] as const) {
  for (const [width, height] of [
    [390, 844],
    [820, 1180],
  ] as const) {
    test(`Undo and Redo are in sight and in reach for as long as the score is edited, with the circle ${circle}, on a screen ${width} wide`, async () => {
      const { page, errors } = await openOde(circle, width, height)
      const steps = page.getByRole('toolbar', { name: 'Undo and redo' })
      assert.equal(await steps.count(), 0)
      await tap(page, await notehead(page, 1))
      await press(page, 'Change')
      await raise(page, circle)
      await steps.getByRole('button', { name: 'Undo' }).tap()
      assert.deepEqual(await stored(page, ODE), FIRST)
      await steps.getByRole('button', { name: 'Redo' }).tap()
      assert.equal((await stored(page, ODE))[1], 'F4 quarter')
      assert.deepEqual(errors, [])
    })
  }
}
