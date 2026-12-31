// The piano's window: where it stands, and writing with it by a mouse, the
// computer's own keys, and a MIDI keyboard, and a chord in other inversions.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Page } from 'playwright'
import { savedScore } from './savedScore.ts'
import {
  newPianoScore,
  openApp,
  openSample,
  pianoNoted,
  pianoNotes,
  staffMeasures,
  switchPiano,
} from './editorPage.ts'

declare global {
  interface Window {
    midi?: {
      plug: (name: string) => void
      send: (name: string, bytes: number[]) => void
    }
  }
}

function pianoOf(page: Page) {
  return page.getByRole('complementary', { name: 'Piano' })
}

function keyOf(page: Page, name: string) {
  return page
    .getByRole('group', { name: 'Piano keys' })
    .getByRole('button', { name, exact: true })
}

// The first measure of each staff, as its notes and their lengths.
async function firstMeasures(page: Page, title: string) {
  const staves = staffMeasures(await savedScore(page, title)) ?? []
  return staves.map(([first]) =>
    first?.map(([notes, base]) => `${notes || 'rest'} ${base}`).join(', '),
  )
}

test('the piano opens by its button or its key, docks at the bottom under the score, and floats', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await switchPiano(page)
  const piano = pianoOf(page)
  const [score, docked] = await Promise.all([
    page.locator('.sheet').boundingBox(),
    piano.boundingBox(),
  ])
  assert.ok(score && docked)
  assert.ok(score.y + score.height <= docked.y + 1)
  assert.equal(docked.width, page.viewportSize()?.width)

  await piano.getByRole('button', { name: 'Dock and settings' }).click()
  await piano.getByRole('menuitemradio', { name: 'Float' }).click()
  await page.keyboard.press('Escape')
  const floating = await piano.boundingBox()
  assert.ok(floating && floating.width < docked.width)
  await page.keyboard.press('y')
  await piano.waitFor({ state: 'detached' })
  await page.keyboard.press('y')
  assert.deepEqual(await piano.boundingBox(), floating)
  assert.deepEqual(errors, [])
})

test('with a mouse, keys kept down with Shift are one chord, and what is beside the keys writes a length, a rest, a tie, and for the other hand', async () => {
  const { page, errors } = await openApp()
  await newPianoScore(page, 'Mouse')
  await switchPiano(page)
  const piano = pianoOf(page)
  const press = (name: string) =>
    piano.getByRole('button', { name, exact: true }).click()
  await page.keyboard.down('Shift')
  for (const name of ['C4', 'E4', 'G4']) await keyOf(page, name).click()
  await page.keyboard.up('Shift')
  await press('Rest')
  await press('Length: half note')
  await keyOf(page, 'D4').click()
  assert.deepEqual(await firstMeasures(page, 'Mouse'), [
    'C4+E4+G4 quarter, rest quarter, D4 half',
    'rest whole',
  ])

  await press('Back one step')
  await press('Length: quarter note')
  await keyOf(page, 'D4').click()
  await press('Tie')
  const [first] = (await savedScore(page, 'Mouse')).parts[0]?.staves ?? []
  const [, , tied, last] = first?.measures[0]?.voices[0]?.events ?? []
  assert.deepEqual(tied?.notes, [
    { step: 'D', alter: 0, octave: 4, tieToNext: true },
  ])
  assert.deepEqual(last?.notes, [{ step: 'D', alter: 0, octave: 4 }])

  await piano
    .getByRole('group', { name: 'Hand' })
    .getByRole('button', { name: 'Left' })
    .click()
  await page.keyboard.press('Home')
  await keyOf(page, 'C3').click()
  assert.deepEqual(await firstMeasures(page, 'Mouse'), [
    'C4+E4+G4 quarter, rest quarter, D4 quarter, D4 quarter',
    'C3 quarter, rest quarter, rest half',
  ])
  assert.deepEqual(errors, [])
})

test('in musical typing the computer’s keys play the piano, with their letters on it, and Escape gives the letters back', async () => {
  const { page, errors } = await openApp()
  await newPianoScore(page, 'Typed')
  await switchPiano(page)
  await pianoOf(page).getByRole('button', { name: 'Musical typing' }).click()
  await page
    .locator('.status')
    .getByText('Letters are the piano’s keys.')
    .waitFor()
  assert.equal(await keyOf(page, 'C4').locator('kbd').textContent(), 'A')
  assert.equal(await keyOf(page, 'F♯4').locator('kbd').textContent(), 'T')

  // F sharp, then C E G held together, an octave higher an eighth, and a rest.
  await page.keyboard.press('t')
  for (const key of ['a', 'd', 'g']) await page.keyboard.down(key)
  for (const key of ['a', 'd', 'g']) await page.keyboard.up(key)
  for (const key of ['x', '4', 'a', '0']) await page.keyboard.press(key)
  assert.equal(
    (await firstMeasures(page, 'Typed'))[0],
    [
      ...['F4 quarter', 'C4+E4+G4 quarter', 'C5 eighth', 'rest eighth'],
      'rest quarter',
    ].join(', '),
  )

  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.entry-piano kbd').count(), 0)
  assert.equal(await page.locator('.status .mode').textContent(), 'Notes')
  await page.keyboard.press('a')
  assert.equal(
    (await firstMeasures(page, 'Typed'))[0]?.split(', ')[4],
    'A4 eighth',
  )
  assert.deepEqual(errors, [])
})

test('a MIDI keyboard writes while the piano is open once it is let, a chord held as one, and so does one plugged in later, but not under the tools', async () => {
  const { page, errors } = await openApp(() => {
    const inputs = new Map<string, EventTarget>()
    const access = Object.assign(new EventTarget(), { inputs })
    window.midi = {
      plug(name) {
        const input = Object.assign(new EventTarget(), {
          id: name,
          name,
          state: 'connected',
          open: () => Promise.resolve(),
        })
        inputs.set(name, input)
        access.dispatchEvent(new Event('statechange'))
      },
      send(name, bytes) {
        const message = new Event('midimessage')
        Object.defineProperty(message, 'data', { value: new Uint8Array(bytes) })
        inputs.get(name)?.dispatchEvent(message)
      },
    }
    window.midi.plug('Stage')
    Object.defineProperty(Navigator.prototype, 'requestMIDIAccess', {
      value: () => Promise.resolve(access),
    })
    Object.defineProperty(Permissions.prototype, 'query', {
      value: () => Promise.resolve({ state: 'prompt' }),
    })
  })
  const send = (name: string, ...messages: number[][]) =>
    page.evaluate(
      ([from, all]) => {
        for (const bytes of all) window.midi?.send(from, bytes)
      },
      [name, messages] as const,
    )
  await newPianoScore(page, 'Plugged')
  await switchPiano(page)
  const piano = pianoOf(page)
  await piano.getByRole('button', { name: 'Dock and settings' }).click()
  await piano.getByRole('menuitem', { name: 'Connect MIDI keyboard' }).click()
  await page
    .locator('.status')
    .getByText('Stage plays the piano now.')
    .waitFor()

  await send('Stage', [0x90, 60, 90], [0x80, 60, 0])
  await send(
    'Stage',
    [0x90, 64, 90],
    [0x90, 67, 90],
    [0x90, 64, 0],
    [0x90, 67, 0],
  )
  await page.evaluate(() => window.midi?.plug('Travel'))
  await send('Travel', [0x90, 72, 90], [0x80, 72, 0])
  assert.equal(
    (await firstMeasures(page, 'Plugged'))[0],
    'C4 quarter, E4+G4 quarter, C5 quarter, rest quarter',
  )

  // What is played while the tools are over the score is not for it.
  await page.evaluate(() => {
    location.hash = '#/tools'
  })
  await page.getByRole('button', { name: 'Start', exact: true }).waitFor()
  await send('Stage', [0x90, 60, 90], [0x80, 60, 0])
  await page.goBack()
  await piano.waitFor()
  await switchPiano(page)
  await send('Stage', [0x90, 60, 90], [0x80, 60, 0])
  assert.equal(
    (await firstMeasures(page, 'Plugged'))[0],
    'C4 quarter, E4+G4 quarter, C5 quarter, rest quarter',
  )
  assert.deepEqual(errors, [])
})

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
