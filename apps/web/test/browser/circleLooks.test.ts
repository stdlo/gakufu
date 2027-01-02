// The circle in every look: each sign and word inside its own round place on
// every screen, and how it grows and goes. They are by themselves because
// they take as long as all the other tests of the circle together.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { coverEdges, notehead, press } from './phonePage.ts'
import {
  LOOKS,
  SCREENS,
  choice,
  circleOn,
  holderOn,
  isLit,
  motionsOf,
  openIn,
  opened,
  placeOf,
  placed,
  pressButton,
  stopMotion,
  straysOn,
  written,
} from './circlePage.ts'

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
        await finger.rest(note)
        await finger.up()
        assert.deepEqual(await straysOn(page), [], `a note, ${shown}`)
        await choice(page, 'Length').tap()
        await choice(page, 'Whole').waitFor()
        await opened(page)
        assert.deepEqual(await straysOn(page), [], `Length, ${shown}`)
        await choice(page, 'Back').tap()
        await choice(page, 'More').tap()
        await press(page, 'Finger', 'Finger 4', 'Done')
        await finger.rest(await written(page, '4'))
        await finger.up()
        assert.deepEqual(await straysOn(page), [], `a finger, ${shown}`)
        await choice(page, 'Finger').tap()
        await choice(page, 'Finger 1').waitFor()
        await opened(page)
        assert.deepEqual(await straysOn(page), [], `Finger, ${shown}`)
        await page.keyboard.press('Escape')
        await page.keyboard.press('Escape')
        await circleOn(page).waitFor({ state: 'detached' })
        await finger.rest({ x: note.x, y: note.y + 36 })
        await finger.up()
        assert.deepEqual(await straysOn(page), [], `a measure, ${shown}`)
        await page.keyboard.press('Escape')
        await circleOn(page).waitFor({ state: 'detached' })
        await finger.rest(note)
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
