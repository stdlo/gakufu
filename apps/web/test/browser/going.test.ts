// A song that goes by itself: its sheet scrolls, or its chords are played and
// followed.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Page } from 'playwright'
import { coverEdges, swipeToRest } from './phonePage.ts'
import {
  button,
  openApp,
  openRow,
  paste,
  PHONE,
  press,
  sheet,
  toLibrary,
} from './songPage.ts'

const VERSE = [
  'G        Em',
  'Paper kites above',
  'F          G',
  'Tied to a garden chair',
]

// Several screens of a song in which a chord lasts half a second.
function songOf(verses: number, ...facts: string[]): string {
  return [
    'Long Song',
    'Tempo: 480',
    ...facts,
    ...Array.from({ length: verses }, (_, index) =>
      ['', `[Verse ${index + 1}]`, ...VERSE].join('\n'),
    ),
    '',
    '[Verse 1]',
  ].join('\n')
}

const scrolledTo = (page: Page) =>
  page.locator('.song').evaluate((song) => song.scrollTop)

// Waits until the page has scrolled past a height by itself.
async function goesPast(page: Page, height: number): Promise<void> {
  await page.waitForFunction(
    (height) => (document.querySelector('.song')?.scrollTop ?? 0) > height,
    height,
  )
}

// How far the page goes in some milliseconds of its own clock.
function goneIn(
  page: Page,
  milliseconds: number,
): Promise<{ height: number; seconds: number }> {
  return page.evaluate(
    (milliseconds) =>
      new Promise((resolve) => {
        const song = document.querySelector('.song')
        requestAnimationFrame((start) => {
          const from = song?.scrollTop ?? 0
          requestAnimationFrame(function look(now) {
            if (now - start < milliseconds) requestAnimationFrame(look)
            else {
              const height = (song?.scrollTop ?? 0) - from
              resolve({ height, seconds: (now - start) / 1000 })
            }
          })
        })
      }),
    milliseconds,
  )
}

const going = (page: Page) =>
  page.getByRole('toolbar', { name: /^(Scrolling|Playing)$/ })

// The chords that are marked in some seconds, each as its name and the number of
// its section on the sheet, and whether its line was ever out of sight.
function followed(
  page: Page,
  seconds: number,
): Promise<{ chords: string[]; isSeen: boolean }> {
  return page.evaluate(
    (milliseconds) =>
      new Promise((resolve) => {
        const chords: string[] = []
        let isSeen = true
        const until = performance.now() + milliseconds
        const sections = [...document.querySelectorAll('.sections > section')]
        const song = document.querySelector('.song')
        const top = document.querySelector('.song-head')
        const foot = document.querySelector('.song-foot')
        requestAnimationFrame(function look(now) {
          const mark = document.querySelector('[data-sounds]')
          const section = mark?.closest('section')
          if (mark && section) {
            const chord = `${mark.textContent} ${sections.indexOf(section) + 1}`
            if (chords.at(-1) !== chord) chords.push(chord)
            const { top: from, bottom: to } = mark.getBoundingClientRect()
            const { top: edge = 0 } = song?.getBoundingClientRect() ?? {}
            const { bottom = 0 } = top?.getBoundingClientRect() ?? {}
            const over = Math.max(edge, bottom)
            const { top: under = 0 } = foot?.getBoundingClientRect() ?? {}
            if (from < over - 2 || to > under + 2) isSeen = false
          }
          if (now < until) requestAnimationFrame(look)
          else resolve({ chords, isSeen })
        })
      }),
    seconds * 1000,
  )
}

test('a song scrolls so that all of it goes by in the time it is said to take, slower or faster by a press, and keeps that time', async () => {
  const { page, errors } = await openApp()
  await paste(page, songOf(20, '{duration: 0:40}'))
  await button(page, 'Scroll').click()
  await goesPast(page, 0)
  const height = await sheet(page)
    .locator('.sections')
    .evaluate((sections) => sections.getBoundingClientRect().height)
  const gone = await goneIn(page, 1500)
  const wanted = (height / 40) * gone.seconds
  assert.ok(Math.abs(gone.height - wanted) < wanted / 10)

  const time = going(page).getByRole('status')
  assert.equal(await time.textContent(), '0:40')
  await button(page, 'Slower').click()
  assert.equal(await time.textContent(), '0:44')
  await button(page, 'Faster').click()
  await button(page, 'Faster').click()
  assert.equal(await time.textContent(), '0:36')
  await page.keyboard.press('s')
  await going(page).waitFor({ state: 'hidden' })
  const stoppedAt = await scrolledTo(page)
  await goneIn(page, 200)
  assert.equal(await scrolledTo(page), stoppedAt)
  // It is no change of the song's words, so there is nothing to undo.
  assert.equal(await button(page, 'Undo').isDisabled(), true)

  await toLibrary(page)
  await openRow(page, 'Long Song')
  await page.keyboard.press('s')
  assert.equal(await time.textContent(), '0:36')
  assert.deepEqual(errors, [])
})

test('a song without a time of its own starts from a guess at its tempo, and one typed in “This song” comes before that until it is taken away', async () => {
  const { page, errors } = await openApp()
  // Forty-four chords of two seconds each.
  await paste(page, songOf(10).replace('480', '120'))
  await button(page, 'Scroll').click()
  const time = going(page).getByRole('status')
  assert.equal(await time.textContent(), '1:28')
  await button(page, 'Options').click()
  const field = page.getByRole('textbox', { name: 'Scrolls in' })
  assert.equal(await field.getAttribute('placeholder'), '1:28')
  await field.fill('soon')
  await field.press('Enter')
  await page
    .getByRole('dialog', { name: 'Options' })
    .getByText('Type minutes and seconds, as 3:20.')
    .waitFor()
  await field.fill('3:05')
  await field.press('Enter')
  assert.equal(await time.textContent(), '3:05')
  await field.fill('')
  await field.press('Enter')
  assert.equal(await time.textContent(), '1:28')
  assert.deepEqual(errors, [])
})

test('a song stops scrolling once its last line is in sight, and starts from its top when it is started there', async () => {
  const { page, errors } = await openApp()
  await paste(page, songOf(8, '{duration: 0:10}'))
  await button(page, 'Scroll').click()
  await going(page).waitFor()
  await going(page).waitFor({ state: 'hidden' })
  const isInSight = () =>
    page.evaluate(() => {
      const last = document.querySelector('.sections > :last-child')
      const foot = document.querySelector('.song')?.getBoundingClientRect()
      const bottom = last?.getBoundingClientRect().bottom ?? Infinity
      return bottom <= (foot?.bottom ?? 0) + 1
    })
  assert.equal(await isInSight(), true)
  // The verse that is only named again was opened, to be read.
  assert.equal(
    await sheet(page)
      .locator('details')
      .evaluate((folded) => folded.hasAttribute('open')),
    true,
  )
  const end = await scrolledTo(page)
  await page.keyboard.press('s')
  await goesPast(page, 0)
  assert.ok((await scrolledTo(page)) < end / 2)

  await toLibrary(page)
  await paste(page, 'Short Song\n\nG\nla')
  await page.keyboard.press('s')
  await page.getByText('All of it is in sight.').waitFor()
  assert.equal(await going(page).count(), 0)
  assert.deepEqual(errors, [])
})

test('a song waits for a finger that is on it and goes on from where that leaves it, and one press stops it while the bars are away', async () => {
  const { page, errors } = await openApp(PHONE)
  await paste(page, songOf(20, '{duration: 1:00}'))
  await press(button(page, 'Scroll'))
  await goesPast(page, 5)
  // Down the page, and back up.
  await swipeToRest(page, { from: { x: 180, y: 500 }, to: { x: 180, y: 200 } })
  const further = await scrolledTo(page)
  assert.ok(further > 200)
  await goesPast(page, further + 5)
  await swipeToRest(page, { from: { x: 180, y: 300 }, to: { x: 180, y: 450 } })
  const back = await scrolledTo(page)
  assert.ok(back < further)
  await goesPast(page, back + 5)

  // A tap puts the bars away, and what stops it stays.
  await page.touchscreen.tap(380, 400)
  await button(page, 'Undo').waitFor({ state: 'hidden' })
  await goesPast(page, (await scrolledTo(page)) + 5)
  await press(button(page, 'Stop'))
  await going(page).waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
})

test(
  'while a song is read, what stops it and sets its time is clear of the bar at the foot of a phone',
  chromiumOnly('Only Chromium can be told of what covers the screen'),
  async () => {
    const { page, errors } = await openApp(PHONE)
    await coverEdges(page, { bottom: 34 })
    await paste(page, songOf(20, '{duration: 1:00}'))
    await press(button(page, 'Scroll'))
    await page.touchscreen.tap(380, 400)
    await button(page, 'Undo').waitFor({ state: 'hidden' })
    for (const name of ['Stop', 'Slower', 'Faster']) {
      const box = await button(page, name).boundingBox()
      assert.ok(box && box.y + box.height <= PHONE.height - 34, name)
    }
    assert.deepEqual(errors, [])
  },
)

test('the wheel moves a song that scrolls, and it goes on from there', async () => {
  const { page, errors } = await openApp()
  await paste(page, songOf(20, '{duration: 1:00}'))
  await button(page, 'Scroll').click()
  await goesPast(page, 5)
  await page.mouse.move(600, 500)
  await page.mouse.wheel(0, 600)
  await goesPast(page, 600)
  const from = await scrolledTo(page)
  await goesPast(page, from + 5)
  await page.keyboard.press('PageDown')
  await goesPast(page, from + 300)
  assert.deepEqual(errors, [])
})

test('a song does not go by itself while its text is open', async () => {
  const { page, errors } = await openApp()
  await paste(page, songOf(20, '{duration: 1:00}'))
  await button(page, 'Scroll').click()
  await goesPast(page, 5)
  await button(page, 'Edit').click()
  await going(page).waitFor({ state: 'hidden' })
  for (const name of ['Scroll', 'Play']) {
    await button(page, name).click()
    await page.getByText('Close the text first.').waitFor()
    assert.equal(await going(page).count(), 0)
  }
  assert.deepEqual(errors, [])
})

test('a song is counted in before it scrolls, once that is asked for', async () => {
  const { page, errors } = await openApp()
  // A measure of four beats takes two seconds.
  await paste(page, songOf(20, '{duration: 1:00}').replace('480', '120'))
  await button(page, 'Options').click()
  await page.getByLabel('Count-in').check()
  await page.keyboard.press('Escape')
  await button(page, 'Scroll').click()
  assert.equal((await goneIn(page, 1000)).height, 0)
  await goesPast(page, 5)
  assert.deepEqual(errors, [])
})

test('the chords of a song are marked one after another as they are played, through a section that is only named again, and kept in sight', async () => {
  const { page, errors } = await openApp()
  await paste(page, songOf(5))
  await button(page, 'Play').click()
  const { chords, isSeen } = await followed(page, 13)
  assert.deepEqual(chords, [
    ...['G 1', 'Em 1', 'F 1', 'G 1', 'G 2', 'Em 2', 'F 2', 'G 2'],
    ...['G 3', 'Em 3', 'F 3', 'G 3', 'G 4', 'Em 4', 'F 4', 'G 4'],
    ...['G 5', 'Em 5', 'F 5', 'G 5', 'G 6', 'Em 6', 'F 6', 'G 6'],
  ])
  assert.equal(isSeen, true)
  assert.ok((await scrolledTo(page)) > 0)
  await going(page).waitFor({ state: 'hidden' })
  assert.equal(await sheet(page).locator('[data-sounds]').count(), 0)
  assert.deepEqual(errors, [])
})

// Waits until the chord at a place of the song is marked, counted from 0.
function sounds(page: Page, chord: number): Promise<unknown> {
  return page.waitForFunction(
    (chord) =>
      document
        .querySelectorAll('.sections .chord')
        .item(chord)
        ?.hasAttribute('data-sounds'),
    chord,
  )
}

test('Space plays a song and pauses it, it goes on from the chord it stopped at, or from the line that is turned to, and in another key without a stop', async () => {
  const { page, errors } = await openApp()
  await paste(page, songOf(20).replace('480', '200'))
  await page.keyboard.press(' ')
  await sounds(page, 2)
  await page.keyboard.press(' ')
  await going(page).waitFor({ state: 'hidden' })
  assert.equal(await sheet(page).locator('[data-sounds]').count(), 0)
  await button(page, 'Play').click()
  assert.deepEqual((await followed(page, 0.5)).chords, ['F 1'])
  await button(page, 'Up a semitone').click()
  assert.deepEqual((await followed(page, 0.5)).chords, ['Gb 1'])
  await sounds(page, 3)

  await button(page, 'Pause').click()
  await page.keyboard.press('PageDown')
  await page.keyboard.press(' ')
  const { chords, isSeen } = await followed(page, 0.5)
  assert.equal(isSeen, true)
  assert.notEqual(chords[0], 'Ab 1')
  assert.deepEqual(errors, [])
})

test('a song is strummed in its pattern, and on a piano while its shapes are shown', async () => {
  const { page, errors } = await openApp()
  await page.evaluate(() => {
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function startCounted(when) {
      const { dataset } = document.body
      // A piano's string is its one triangle wave.
      const on = this.type === 'triangle' ? 'piano' : 'guitar'
      dataset[on] = String(Number(dataset[on] ?? 0) + 1)
      start.call(this, when)
    }
  })
  const struck = (on: string) =>
    page.evaluate((on) => {
      const count = Number(document.body.dataset[on] ?? 0)
      delete document.body.dataset[on]
      return count
    }, on)
  const playedOnce = async () => {
    await button(page, 'Play').click()
    await button(page, 'Pause').waitFor()
    await button(page, 'Play').waitFor()
  }
  await paste(page, 'Short Song\nTempo: 480\n\nG  Am\nla la')
  await playedOnce()
  // The six strings of a G, and the five of an Am.
  assert.equal(await struck('guitar'), 11)

  await button(page, 'Options').click()
  await page.getByText('Strum pattern', { exact: true }).click()
  await page.locator('.strum-choices > button').first().click()
  await page.keyboard.press('Escape')
  await playedOnce()
  assert.equal(await struck('guitar'), 44)

  assert.equal(await struck('piano'), 0)
  await button(page, 'Piano').click()
  await playedOnce()
  assert.equal(await struck('piano'), 24)
  assert.deepEqual(errors, [])
})

test('a press on a strum pattern plays it by itself with the step that sounds marked, and another press stops it', async () => {
  const { page, errors } = await openApp()
  await paste(page, 'Short Song\nTempo: 240\n\nG  Am\nla la')
  await button(page, 'Options').click()
  await page.getByText('Strum pattern', { exact: true }).click()
  await page.locator('.strum-choices > button').nth(1).click()
  await page.keyboard.press('Escape')
  const pattern = page
    .getByRole('list', { name: 'Strum patterns' })
    .getByRole('button')
  // The steps that are marked, one after another, until it is over.
  const marked = page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const steps = [...document.querySelectorAll('.strums .step')]
        const seen: number[] = []
        requestAnimationFrame(function look() {
          const step = steps.findIndex((step) => step.matches('[data-sounds]'))
          if (step === -1 && seen.length > 0) {
            resolve(seen)
            return
          }
          if (step !== -1 && seen.at(-1) !== step) seen.push(step)
          requestAnimationFrame(look)
        })
      }),
  )
  await pattern.click()
  const once = [0, 1, 2, 3, 4, 5, 6, 7]
  assert.deepEqual(await marked, [...once, ...once])

  await pattern.click()
  await page.locator('.strums [data-sounds]').waitFor()
  assert.equal(await pattern.getAttribute('aria-pressed'), 'true')
  await pattern.click()
  await page.locator('.strums button[aria-pressed=false]').waitFor()
  assert.equal(await page.locator('.strums [data-sounds]').count(), 0)
  assert.deepEqual(errors, [])
})

test('a song waits for its sound to come before it plays, and is strummed in that alone', async () => {
  const { page, errors } = await openApp()
  await page.evaluate(() => {
    const count = (kind: string) => {
      const { dataset } = document.body
      dataset[kind] = String(Number(dataset[kind] ?? 0) + 1)
    }
    const play = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function startCounted(...when) {
      count('recorded')
      play.apply(this, when)
    }
    const sound = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function startCounted(when) {
      count('made')
      sound.call(this, when)
    }
  })
  const { promise: isLetThrough, resolve: letThrough } =
    Promise.withResolvers<void>()
  await page.route('**/later/sounds/**', async (route) => {
    await isLetThrough
    await route.continue()
  })
  await paste(page, 'Short Song\nTempo: 480\n\nG  Am\nla la')
  await button(page, 'Options').click()
  await page.locator('.sounds > summary').click()
  await page
    .getByRole('button', { name: 'Steel-string guitar, Loads 0.8 MB' })
    .click()
  await page.keyboard.press('Escape')
  await button(page, 'Play').click()
  await button(page, 'Loading').waitFor()
  await page.getByText('“Steel-string guitar” is loading.').waitFor()
  letThrough()
  await button(page, 'Pause').waitFor()
  await button(page, 'Play').waitFor()
  // The six strings of a G, and the five of an Am.
  assert.deepEqual(await page.evaluate(() => ({ ...document.body.dataset })), {
    recorded: '11',
  })
  assert.deepEqual(errors, [])
})

test('a person who scrolls a song that is played has the page', async () => {
  const { page, errors } = await openApp(PHONE)
  await paste(page, songOf(20).replace('480', '200'))
  await press(button(page, 'Play'))
  await sounds(page, 1)
  await swipeToRest(page, { from: { x: 180, y: 500 }, to: { x: 180, y: 80 } })
  const left = await scrolledTo(page)
  assert.ok(left > 300)
  await sounds(page, 4)
  assert.equal(await scrolledTo(page), left)
  assert.deepEqual(errors, [])
})
