// Repeating a passage: how it is started and ended, its marks on the page,
// and drawing its ends. That its rounds are in time is tested where they are
// laid, in `packages/playback`.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Page } from 'playwright'
import { breakableSound } from './breakableSound.ts'
import {
  openApp,
  openOptions,
  openSample,
  openSounds,
  pianoNoted,
  pianoNotes,
} from './editorPage.ts'
import * as phone from './phonePage.ts'
import { savedScore } from './savedScore.ts'

// “Ode to Joy” is in 4/4 at 108 beats a minute.
const MEASURE_SECONDS = (4 * 60) / 108

// The left and right of what is marked on each line of music, in whole
// pixels.
function marked(page: Page): Promise<[number, number][]> {
  return page.locator('.passage').evaluateAll((tints) =>
    tints.map((tint): [number, number] => {
      const { left, right } = tint.getBoundingClientRect()
      return [Math.round(left), Math.round(right)]
    }),
  )
}

// Where a measure starts and ends on the page, as Measures boxes it.
async function measureSelected(page: Page): Promise<[number, number]> {
  const box = await page.locator('.overlay .measure').boundingBox()
  assert.ok(box)
  // The box is two pixels wider than the measure on each side.
  return [Math.round(box.x + 2), Math.round(box.x + box.width - 2)]
}

async function tapFirstNote(page: Page): Promise<void> {
  const { x, y } = await phone.notehead(page, 0)
  await page.touchscreen.tap(x, y)
}

function repeats(page: Page) {
  return page.locator('.status .said').getByText('Repeating.')
}

test('% repeats the selected measure in time and marks it over both staves, more is taken by the keys, and Escape ends it with nothing saved', async () => {
  const { page, errors } = await openApp(pianoNoted)
  await openSample(page, 'Ode to Joy')
  const before = await savedScore(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press('m')
  const measure = await measureSelected(page)
  await page.keyboard.press('%')
  await repeats(page).waitFor()
  assert.deepEqual(await marked(page), [measure])

  // Seven notes a round: four in the right hand and a chord of three.
  await page.waitForFunction(() => (window.pianoNotes?.length ?? 0) >= 21)
  const starts = (await pianoNotes(page)).map(({ start }) => start)
  const [first = 0, second = 0, third = 0] = [starts[0], starts[7], starts[14]]
  assert.ok(Math.abs(second - first - MEASURE_SECONDS) < 1e-6)
  assert.ok(Math.abs(third - second - MEASURE_SECONDS) < 1e-6)

  await page.keyboard.press('Shift+ArrowRight')
  const [grown] = await marked(page)
  assert.equal(grown?.[0], measure[0])
  assert.ok((grown?.[1] ?? 0) > measure[1])

  await page.keyboard.press('Escape')
  await repeats(page).waitFor({ state: 'detached' })
  assert.deepEqual(await marked(page), [])
  assert.deepEqual(await savedScore(page, 'Ode to Joy'), before)
  assert.deepEqual(errors, [])
})

test('% repeats nothing in the library, in a lyric box, which takes it as text, or behind something open over the score', async () => {
  const { page, errors } = await openApp()
  await page.keyboard.press('%')
  await openSample(page, 'Ode to Joy')
  await openOptions(page)
  await page.keyboard.press('%')
  await page.keyboard.press('Escape')
  await page.keyboard.press('e')
  await page.keyboard.press('w')
  await page.keyboard.type('%')
  assert.equal(await page.locator('.text-entry').inputValue(), '%')
  await page.getByRole('button', { name: 'Play', exact: true }).waitFor()
  assert.deepEqual(await marked(page), [])
  assert.deepEqual(errors, [])
})

test('a finger repeats the measure of the note it taps, and Pause ends it, so that Play plays on past it', async () => {
  const { page, errors } = await phone.openApp()
  await phone.openSample(page, 'Ode to Joy')
  await tapFirstNote(page)
  await phone.press(page, 'Repeat')
  assert.equal((await marked(page)).length, 1)
  assert.equal(await phone.selectedCount(page), 4)
  await phone.press(page, 'Pause')
  await page.getByRole('button', { name: 'Play', exact: true }).waitFor()
  assert.deepEqual(await marked(page), [])
  assert.equal(await phone.selectedCount(page), 1)
  await phone.press(page, 'Play')
  await page.getByRole('button', { name: 'Pause' }).waitFor()
  assert.deepEqual(await marked(page), [])
  // Repeating takes the place of what plays.
  await phone.press(page, 'Repeat')
  assert.equal((await marked(page)).length, 1)
  assert.deepEqual(errors, [])
})

test('a finger draws the end of the passage along the music, while the page stays where it is', async () => {
  const { page, errors } = await phone.openApp()
  await phone.openSample(page, 'Ode to Joy')
  await tapFirstNote(page)
  await phone.press(page, 'Repeat')
  const [measure] = await marked(page)
  assert.ok(measure)
  const places = await phone.places(page)
  const knob = await page.locator('.passage-end.end > span').boundingBox()
  assert.ok(knob)
  assert.ok(knob.width >= 44 && knob.height >= 44)
  const from = { x: knob.x + knob.width / 2, y: knob.y + knob.height / 2 }
  // To the end of the melody's sixth note, where the seventh starts: three
  // heads of the left hand's chord are drawn before those of measure 2.
  const seventh = await phone.notehead(page, 4 + 3 + 2)
  // The line goes as far as the finger, wherever that took hold.
  const across = seventh.x - measure[1]
  await phone.swipe(page, { from, to: { x: from.x + across, y: from.y } })
  assert.equal(await phone.selectedCount(page), 6)
  const [longer] = await marked(page)
  assert.equal(longer?.[0], measure[0])
  assert.ok(Math.abs((longer?.[1] ?? 0) - seventh.x) < 20)
  assert.deepEqual(phone.moved(places, await phone.places(page)), [])
  assert.deepEqual(errors, [])
})

test('the start of the passage is drawn on to the line under it, and not past its end', async () => {
  const { page, errors } = await phone.openApp()
  await phone.openSample(page, 'Ode to Joy')
  await tapFirstNote(page)
  await phone.press(page, 'Repeat')
  const end = page.locator('.passage-end.end > span')
  const start = page.locator('.passage-end.start > span')
  const at = async (knob: typeof end) => {
    const box = await knob.boundingBox()
    assert.ok(box)
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const lineUnder = await page.locator('.systems svg').nth(1).boundingBox()
  const line = await page.locator('.systems svg').nth(0).boundingBox()
  assert.ok(line && lineUnder)
  const down = lineUnder.y - line.y
  const from = await at(end)
  await phone.swipe(page, { from, to: { x: from.x, y: from.y + down } })
  assert.equal((await marked(page)).length, 2)
  const drawn = await marked(page)
  const above = await at(start)
  await phone.swipe(page, {
    from: above,
    to: { x: from.x + 100, y: above.y + down },
  })
  const [left, ...others] = await marked(page)
  assert.deepEqual(others, [])
  assert.equal(left?.[1], drawn[1]?.[1])
  assert.deepEqual(errors, [])
})

test('a passage whose sound is taken is paused as playing is, and Play goes on repeating it', async () => {
  const { page, errors } = await openApp(breakableSound)
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('%')
  await repeats(page).waitFor()
  const passage = await marked(page)
  await page.waitForFunction(() => window.sound.opened === 1)
  await page.evaluate(() => window.sound.breakAs('interrupted'))
  await page.getByText('The sound stopped. Press Play to go on.').waitFor()
  assert.deepEqual(await marked(page), [])
  await page.keyboard.press('Space')
  await repeats(page).waitFor()
  assert.deepEqual(await marked(page), passage)
  assert.deepEqual(errors, [])
})

test('a passage that got no sound is tried again by Play', async () => {
  const { page, errors } = await openApp(() => {
    const resume = AudioContext.prototype.resume
    AudioContext.prototype.resume = function refusedOnce() {
      AudioContext.prototype.resume = resume
      return Promise.reject(new DOMException('No', 'NotAllowedError'))
    }
  })
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('%')
  await page.locator('.status .notice').getByText('then Play').waitFor()
  assert.deepEqual(await marked(page), [])
  await page.keyboard.press('Space')
  await repeats(page).waitFor()
  assert.equal((await marked(page)).length, 1)
  assert.deepEqual(errors, [])
})

test('“Count-in” counts one measure before the first round and none before the next', async () => {
  const { page, errors } = await openApp(() => {
    // The click is the one sound here that is not made of waves.
    window.started = { recorded: 0, made: 0 }
    const play = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function startCounted(...when) {
      if (window.started) window.started.recorded += 1
      play.apply(this, when)
    }
    const sound = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function startCounted(when) {
      if (window.started) window.started.made += 1
      sound.call(this, when)
    }
  })
  await openSample(page, 'Ode to Joy')
  await page.getByRole('button', { name: 'Options' }).click()
  const countIn = page.getByRole('checkbox', { name: 'Count-in' })
  assert.equal(await countIn.isChecked(), false)
  await countIn.check()
  await page.keyboard.press('Escape')
  const repeat = page.getByRole('button', { name: 'Repeat', exact: true })
  await repeat.click()
  await repeats(page).waitFor()
  await page.waitForFunction(() => window.started?.recorded === 4)
  // Each of the seven notes of a round is made of two waves.
  await page.waitForFunction(() => (window.started?.made ?? 0) > 2 * 7 * 2)
  assert.equal(await page.evaluate(() => window.started?.recorded), 4)
  // The button beside Play ends it too.
  assert.equal(await repeat.getAttribute('aria-pressed'), 'true')
  await repeat.click()
  await repeats(page).waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
})

test('a passage goes on in the sound made here while its own is on its way, and takes that at the start of a round', async () => {
  const { page, errors } = await openApp(() => {
    const started = { recorded: 0, made: 0 }
    window.started = started
    const play = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function startCounted(...when) {
      started.recorded += 1
      play.apply(this, when)
    }
    const sound = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function startCounted(when) {
      started.made += 1
      sound.call(this, when)
    }
  })
  await page.clock.install()
  const { promise: isLetThrough, resolve: letThrough } =
    Promise.withResolvers<void>()
  await page.route('**/later/sounds/**', async (route) => {
    await isLetThrough
    await route.continue()
  })
  await openSample(page, 'Ode to Joy')
  await openSounds(page)
  await page.getByRole('button', { name: 'Grand piano, Loads 2.0 MB' }).click()
  await page.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Repeat', exact: true }).click()
  await page.getByRole('button', { name: 'Loading' }).waitFor()
  await page.clock.fastForward(5000)
  await page.waitForFunction(() => (window.started?.made ?? 0) > 0)
  letThrough()
  const started = await page.waitForFunction(
    () => (window.started?.recorded ?? 0) > 0 && { ...window.started },
  )
  // Each of the seven notes of a round is made of two waves, and no round was
  // begun in one sound and ended in the other.
  const { made = 0 } = (await started.jsonValue()) || {}
  assert.equal(made % (7 * 2), 0)
  await page.waitForFunction(() => (window.started?.recorded ?? 0) > 7)
  assert.equal(await page.evaluate(() => window.started?.made), made)
  assert.deepEqual(errors, [])
})

test('a finger repeats what it changes from “+” in any kit, and ends it from there', async () => {
  const { page, errors } = await phone.openApp()
  await phone.openSample(page, 'Ode to Joy')
  await phone.change(page, 'Repeat')
  assert.equal((await marked(page)).length, 1)
  await phone.press(page, 'Pause')
  assert.deepEqual(await marked(page), [])
  // This kit has no button that plays, so what ends it is over it.
  await phone.change(page, 'Whole measure')
  await phone.change(page, 'Repeat')
  assert.equal((await marked(page)).length, 1)
  await phone.assertUsable(page, 'A measure repeating while it is changed')
  await phone.press(page, 'Stop')
  assert.deepEqual(await marked(page), [])
  assert.deepEqual(errors, [])
})

for (const width of [390, 320]) {
  test(`on a phone ${width} wide nothing slides sideways where a passage ends at the edge of a line, repeated or drawn there`, async () => {
    const { page, errors } = await phone.openApp(width)
    await phone.openSample(page, 'Ode to Joy')
    const line = page.locator('.systems svg').first()
    const heads = await line.locator('.vf-notehead').evaluateAll((drawn) =>
      drawn.map((head) => {
        const { x, y, width: wide, height } = head.getBoundingClientRect()
        return { x: x + wide / 2, y: y + height / 2 }
      }),
    )
    const last = heads.toSorted((a, b) => b.x - a.x)[0]
    assert.ok(last)
    const isWithinScreen = async () => {
      const knobs = await page.locator('.passage-end > span').all()
      assert.equal(knobs.length, 2)
      for (const knob of knobs) {
        const box = await knob.boundingBox()
        assert.ok(box && box.width >= 44 && box.height >= 44)
        assert.ok(box.x >= 0 && box.x + box.width <= width)
      }
      assert.deepEqual(await phone.sliding(page), [])
    }
    // The last measure of the line.
    await page.touchscreen.tap(last.x, last.y)
    await phone.press(page, 'Repeat')
    const [atEdge] = await marked(page)
    assert.ok(atEdge && atEdge[1] > last.x)
    await isWithinScreen()

    // The first one, with its end drawn as far.
    await phone.press(page, 'Pause')
    const [first] = heads.toSorted((a, b) => a.x - b.x)
    assert.ok(first)
    await page.touchscreen.tap(first.x, first.y)
    await phone.press(page, 'Repeat')
    const knob = await page.locator('.passage-end.end > span').boundingBox()
    assert.ok(knob)
    const from = { x: knob.x + knob.width / 2, y: knob.y + knob.height / 2 }
    await phone.swipe(page, { from, to: { x: width - 1, y: from.y } })
    assert.equal((await marked(page)).at(-1)?.[1], atEdge[1])
    await isWithinScreen()
    assert.deepEqual(errors, [])
  })
}
