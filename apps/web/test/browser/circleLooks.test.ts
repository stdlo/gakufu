// The circle in every look: each sign and word inside its own round place on
// every screen, and how it grows and goes. They are by themselves because
// they take as long as all the other tests of the circle together.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Page } from 'playwright'
import { coverEdges, notehead, press, type Point } from './phonePage.ts'
import {
  LOOKS,
  SCREENS,
  choice,
  circleOn,
  holderOn,
  isLit,
  middleOn,
  motionsOf,
  openIn,
  opened,
  placed,
  stopMotion,
  straysOn,
} from './circlePage.ts'

// The middle of the rest that is selected.
async function restOn(page: Page): Promise<Point> {
  // Found and measured in one go, since it is drawn anew with what was deleted.
  const middle = await page.waitForFunction(() => {
    const box = document
      .querySelector('.overlay .selected')
      ?.getBoundingClientRect()
    return box?.width
      ? { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      : undefined
  })
  const at = await middle.jsonValue()
  assert.ok(at)
  return at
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
        const note = await notehead(page, 1)
        await finger.rest(note)
        await finger.up()
        assert.deepEqual(await straysOn(page), [], `a note, ${shown}`)
        // The longest name that a middle has.
        await middleOn(page).tap()
        await opened(page)
        assert.deepEqual(await straysOn(page), [], `a measure, ${shown}`)
        await middleOn(page).tap()
        await opened(page)
        assert.deepEqual(await straysOn(page), [], `both hands, ${shown}`)
        await page.keyboard.press('Escape')
        await circleOn(page).waitFor({ state: 'detached' })

        await finger.rest(note)
        await finger.up()
        await page.keyboard.press('Escape')
        await circleOn(page).waitFor({ state: 'detached' })
        await page.keyboard.press('Shift+ArrowRight')
        await press(page, 'Change')
        await opened(page)
        assert.deepEqual(await straysOn(page), [], `several notes, ${shown}`)
        await choice(page, 'Delete').tap()
        await circleOn(page).waitFor({ state: 'detached' })
        await page.keyboard.press('ArrowLeft')
        // What is said where the finger was may lie over the rest, until a press.
        await page.touchscreen.tap(100, 30)
        await finger.rest(await restOn(page))
        await finger.up()
        assert.equal(await choice(page, 'Write here').count(), 1)
        assert.deepEqual(await straysOn(page), [], `a rest, ${shown}`)
        await context.close()
      }
    }
  })
}

for (const look of LOOKS) {
  test(`the circle grows out of Change or the finger and goes back into it, and a choice that is made flies off, each in under a fifth of a second, in ${look}`, async () => {
    const { page, errors } = await openIn(look)
    // A phone whose foot the system's bar covers.
    await coverEdges(page, { bottom: 34 })
    const finger = await holderOn(page)
    await stopMotion(page)
    const stage = () => page.locator('.stage').boundingBox()
    const room = await stage()
    const note = await notehead(page, 1)
    await page.touchscreen.tap(note.x, note.y)
    const change = page.getByRole('button', { name: 'Change' })
    const box = await change.boundingBox()
    assert.ok(box)
    const button = placed({
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
    })

    await change.tap()
    await circleOn(page).waitFor()
    assert.deepEqual(await motionsOf(page), [
      `open-circle, 150 ms, at ${button}`,
    ])
    // The page keeps its room, and is not laid out anew under the circle.
    assert.deepEqual(await stage(), room)
    await page.keyboard.press('Escape')
    await page.locator('.circle-parting').waitFor({ state: 'attached' })
    assert.deepEqual(await motionsOf(page), [
      `close-circle, 100 ms, at ${button}`,
    ])

    await finger.down(note)
    await circleOn(page).waitFor()
    assert.deepEqual(await motionsOf(page), [
      `open-circle, 150 ms, at ${placed(note)}`,
    ])
    await finger.by(0, -70)
    await isLit(page, 'Higher')
    await finger.up()
    await page.locator('.circle-parting').waitFor({ state: 'attached' })
    assert.deepEqual(
      (await motionsOf(page)).map((motion) => motion.replace(/, at.*/, '')),
      ['fade-circle, 90 ms', 'land-choice, 170 ms'],
    )
    assert.deepEqual(errors, [])
  })
}

for (const look of LOOKS) {
  test(`the two round buttons over a score that is read stand on no bar, and no line is ruled across the page under them, in ${look}`, async () => {
    const { page, errors } = await openIn(look)
    const bar = page.locator('.bar[data-bare]')
    assert.deepEqual(
      await bar.evaluate((box) => {
        const { backgroundColor, borderBottomWidth, boxShadow } =
          getComputedStyle(box)
        return { backgroundColor, borderBottomWidth, boxShadow }
      }),
      {
        backgroundColor: 'rgba(0, 0, 0, 0)',
        borderBottomWidth: '0px',
        boxShadow: 'none',
      },
    )
    assert.deepEqual(errors, [])
  })
}
