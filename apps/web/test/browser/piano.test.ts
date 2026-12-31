// Playing a chord of the piano another way.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Page } from 'playwright'
import { savedScore } from './savedScore.ts'
import {
  openApp,
  openSample,
  pianoNoted,
  pianoNotes,
  staffMeasures,
} from './editorPage.ts'

// The first measure of each staff, as its notes and their lengths.
async function firstMeasures(page: Page, title: string) {
  const staves = staffMeasures(await savedScore(page, title)) ?? []
  return staves.map(([first]) =>
    first?.map(([notes, base]) => `${notes || 'rest'} ${base}`).join(', '),
  )
}

test('a chord’s inversions and voicings are heard as they are pointed at, one press writes one in its place, and keys step through them', async () => {
  const { page, errors } = await openApp(pianoNoted)
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'p', 'j']) await page.keyboard.press(key)
  const hand = page.getByRole('region', { name: 'Left hand' })
  await hand.getByRole('button', { name: 'Inversions' }).click()
  const leftHand = async () => (await firstMeasures(page, 'Ode to Joy'))[1]
  assert.equal(await leftHand(), 'C3+E3+G3 whole')
  const heard = async () =>
    (await pianoNotes(page)).map(({ hertz }) => Math.round(hertz))

  const spread = hand.getByRole('button', { name: /^Write C, Spread/ })
  await spread.hover()
  assert.deepEqual(await heard(), [131, 196, 330])
  assert.equal(await leftHand(), 'C3+E3+G3 whole')
  await spread.click()
  assert.equal(await leftHand(), 'C3+G3+E4 whole')
  await page.keyboard.press('u')
  assert.equal(await leftHand(), 'C3+E3+G3 whole')

  const before = (await heard()).length
  await page.keyboard.press('Shift+I')
  assert.deepEqual((await heard()).slice(before), [165, 196, 262])
  assert.equal(await leftHand(), 'E3+G3+C4 whole')
  assert.equal(
    await hand
      .getByRole('button', { name: /1st inversion/ })
      .getAttribute('aria-current'),
    'true',
  )
  await page.keyboard.press('Shift+Q')
  await page.keyboard.press('Shift+Q')
  assert.equal(await leftHand(), 'G2+C3+E3 whole')
  assert.deepEqual(errors, [])
})
