// Changing a song by what is picked in it: the circle round a chord or a line
// for a finger, and the menu of the same choices for the mouse.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Page } from 'playwright'
import { choice, choicesOn, circleOn, holderOn } from './circlePage.ts'
import { button, chords, openApp, paste, PHONE, sheet } from './songPage.ts'

const SONG = 'Kites\n\n[Verse]\nG        Em\nPaper kites above\nC\nthe lane'

const chordOn = (page: Page, index: number) =>
  sheet(page).locator('section .chord').nth(index)

const textOf = (page: Page) =>
  page.getByRole('textbox', { name: 'Words, chords, and riffs' })

async function openSong() {
  const { page, errors } = await openApp(PHONE)
  await paste(page, SONG)
  return { page, errors }
}

test('a tap picks a chord of a song that is read, and Change opens its circle, where it is made higher and lower and taken away', async () => {
  const { page, errors } = await openSong()
  await chordOn(page, 1).tap()
  assert.equal(await circleOn(page).count(), 0)
  await button(page, 'Change').tap()
  await circleOn(page).waitFor()
  await choice(page, 'Higher').tap()
  await choice(page, 'Higher').tap()
  await choice(page, 'Lower').tap()
  assert.deepEqual(await chords(page), ['G', 'Fm', 'C'])
  await choice(page, 'Delete').tap()
  await circleOn(page).waitFor({ state: 'detached' })
  assert.deepEqual(await chords(page), ['G', 'C'])
  await button(page, 'Undo').tap()
  assert.deepEqual(await chords(page), ['G', 'Fm', 'C'])
  await button(page, 'Done').tap()
  await button(page, 'Write').waitFor()
  assert.deepEqual(errors, [])
})

test('a tap on a chord or a line of a song that is changed opens its circle, and a new line is written after it', async () => {
  const { page, errors } = await openSong()
  await chordOn(page, 2).tap()
  await button(page, 'Change').tap()
  await circleOn(page).waitFor()
  assert.match(await choicesOn(page), /Higher, .*Shape/)
  await sheet(page).getByText('above').tap()
  await choice(page, 'Add after').tap()
  await textOf(page).waitFor()
  await page.keyboard.type('and the [Am]sea')
  assert.deepEqual(await chords(page), ['G', 'Em', 'Am', 'C'])
  await button(page, 'Done').tap()
  await textOf(page).waitFor({ state: 'hidden' })
  await sheet(page).getByText('sea').waitFor()
  assert.deepEqual(errors, [])
})

test(
  'a finger that rests on a chord of a song that is read opens its circle',
  chromiumOnly('Only Chromium lets a test hold a finger down'),
  async () => {
    const { page, errors } = await openSong()
    const box = await chordOn(page, 1).boundingBox()
    assert.ok(box)
    const finger = await holderOn(page)
    const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await finger.choose(middle, 'Higher')
    assert.deepEqual(await chords(page), ['G', 'Fm', 'C'])
    assert.deepEqual(errors, [])
  },
)

test('a right click on a chord of a song has the choices of the circle', async () => {
  const { page, errors } = await openApp()
  await paste(page, SONG)
  await chordOn(page, 1).click({ button: 'right' })
  for (const name of ['Lower', 'Shape', 'Delete', 'More']) {
    await page.getByRole('menuitem', { name }).waitFor()
  }
  await page.getByRole('menuitem', { name: 'Higher' }).click()
  assert.deepEqual(await chords(page), ['G', 'Fm', 'C'])
  assert.deepEqual(errors, [])
})
