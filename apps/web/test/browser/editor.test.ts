// Writing a score, opening a file, and what opens over the page.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { odeToJoy, scoreToFile, type Score } from '@gakufu/core'
import type { Page } from 'playwright'
import { begin } from './begun.ts'
import { drawnAtWidth, laidOut } from './laidOut.ts'
import { savedScore, storedScore } from './savedScore.ts'
import {
  openScript,
  firstVoice,
  focusedName,
  newRecorderScore,
  openApp,
  openFrom,
  openPanel,
  openOptions,
  openSample,
  popoversOpen,
} from './editorPage.ts'

test('a melody typed on the keyboard is drawn and saved', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Typed')
  for (const key of ['g', 'a', '6', 'b']) await page.keyboard.press(key)
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Control+z')
  assert.equal(await page.locator('.overlay .cursor').count(), 1)

  const score = await savedScore(page, 'Typed')
  assert.deepEqual(
    firstVoice(score, 0)?.map((event) => [
      event.notes.map((note) => `${note.step}${note.octave}`).join(),
      event.duration.base,
    ]),
    [
      ['G5', 'quarter'],
      ['A5', 'quarter'],
      ['B5', 'half'],
    ],
  )
  assert.deepEqual(errors, [])
})

test('a change is saved by itself within a second, with the page still open', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Kept')
  await page.clock.install()
  await page.keyboard.press('g')
  await page.clock.fastForward(1000)
  const score = await storedScore(page, 'Kept')
  assert.deepEqual(
    firstVoice(score, 0)?.map((event) =>
      event.notes.map((note) => note.step).join(),
    ),
    ['G', '', ''],
  )
  assert.deepEqual(errors, [])
})

function firstNotes(score: Score): string[] | undefined {
  return firstVoice(score, 0)?.[0]?.notes.map(
    (note) => `${note.step}${note.octave}`,
  )
}

test('a note typed is kept by a reload right after it', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Reloaded')
  await page.keyboard.press('g')
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  assert.deepEqual(firstNotes(await storedScore(page, 'Reloaded')), ['G5'])
  assert.deepEqual(errors, [])
})

test('a note typed is stored at once when the page is hidden, as when another app comes in front of it', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Hidden')
  await page.keyboard.press('g')
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  assert.deepEqual(firstNotes(await storedScore(page, 'Hidden')), ['G5'])
  assert.deepEqual(errors, [])
})

// How far under the staff's bottom line the first note is drawn, in the
// spaces between two lines.
function spacesUnderStaff(page: Page): Promise<number> {
  return page.evaluate(() => {
    const lines = [...document.querySelectorAll('.systems .vf-stave path')]
      .slice(0, 5)
      .map((line) => Number(line.getAttribute('d')?.split(/[ L]/)[1]))
    const head = document.querySelector('.systems .vf-notehead text')
    const [top = 0, second = 0] = lines
    const bottom = lines[4] ?? 0
    const under = Number(head?.getAttribute('y')) - bottom
    return Math.round(under / (second - top))
  })
}

test("a soprano recorder's low C is drawn under the staff and fingered as its lowest note", async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Low C')
  await page.keyboard.press('c')
  await page.keyboard.press('Control+ArrowDown')
  assert.equal(await spacesUnderStaff(page), 1)

  await page.getByRole('button', { name: 'Fingering' }).click()
  const recorder = page.getByRole('region', { name: 'Soprano recorder' })
  await recorder.getByText('C5', { exact: true }).waitFor()
  assert.equal(await recorder.getByText('too low').count(), 0)
  await recorder
    .getByRole('img', {
      name: 'Thumb closed, holes 1 closed, 2 closed, 3 closed, 4 closed, 5 closed, 6 closed, 7 closed',
    })
    .waitFor()

  const score = await savedScore(page, 'Low C')
  assert.deepEqual(firstVoice(score, 0)?.[0]?.notes, [
    { step: 'C', alter: 0, octave: 5 },
  ])
  assert.deepEqual(errors, [])
})

test('lyrics typed under a melody move from note to note', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Sung')
  for (const key of ['g', 'a', 'b']) await page.keyboard.press(key)
  await page.keyboard.press('Escape')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('w')
  await page.keyboard.type('Glo-ri a')
  await page.keyboard.press('Enter')

  const score = await savedScore(page, 'Sung')
  assert.deepEqual(
    firstVoice(score, 0)?.map((event) => event.lyrics),
    [
      [{ verse: 1, text: 'Glo', hyphenAfter: true }],
      [{ verse: 1, text: 'ri' }],
      [{ verse: 1, text: 'a' }],
      undefined,
    ],
  )
  assert.deepEqual(errors, [])
})

test('a command run from Find transposes the score', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Moved')
  await page.keyboard.press('c')
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Find' }).fill('transpose up a tone')
  await page.keyboard.press('Enter')

  const score = await savedScore(page, 'Moved')
  assert.deepEqual(score.measures[0]?.key, { fifths: 2, mode: 'major' })
  assert.deepEqual(firstVoice(score, 0)?.[0]?.notes, [
    { step: 'D', alter: 0, octave: 6 },
  ])
  assert.deepEqual(errors, [])
})

test('an imported file opens with a report of what the import left out', async () => {
  const { page, errors } = await openApp()
  const file = fileURLToPath(
    new URL(
      '../../../../fixtures/musicxml/auld-lang-syne.mxl',
      import.meta.url,
    ),
  )
  await page.locator('input[type=file]').setInputFiles(file)
  await page.locator('.systems svg').first().waitFor()
  const report = page.getByLabel('Import report')
  await report.getByText('3 things left out or changed.').click()
  assert.deepEqual(await report.locator('h2, li').allTextContents(), [
    'Left out',
    'Credits other than the composer',
    'Changed',
    'The part without a name, now a recorder part',
    'A short first measure, read as a pickup',
  ])
  await page
    .getByRole('heading', { name: 'Auld Lang Syne', level: 1 })
    .waitFor()
  const place = page.locator('.status .place')
  assert.equal(await place.textContent(), 'Pickup measure')
  await page.keyboard.press(']')
  assert.equal(await place.textContent(), 'Measure 1 of 32')
  assert.deepEqual(errors, [])
})

test('what an import left out is read again under the list of issues, once its bar is closed and the page reloaded', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles({
    name: 'turns.musicxml',
    mimeType: 'application/xml',
    buffer: Buffer.from(voicesTakingTurns(3)),
  })
  await page.locator('.systems svg').first().waitFor()
  const bar = page.getByLabel('Import report')
  await bar.getByRole('button', { name: 'Close' }).click()
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await bar.count(), 0)
  await page.keyboard.press('!')
  const list = page.getByLabel('Issues', { exact: true })
  await list.getByText('Import report').click()
  const tidied = list.getByText(
    'Voices that take turns, now one voice, in measures 1 to 3',
  )
  assert.equal(await tidied.isVisible(), true)

  // A score that no import made has no such line.
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('!')
  await list.waitFor()
  assert.equal(await list.getByText('Import report').count(), 0)
  assert.deepEqual(errors, [])
})

test('a measure that is too short is said on the status line', async () => {
  const { page, errors } = await openApp()
  // The first measure of a score of whole ones, made short, in a copy: the
  // sample's opening measures are the same ones each time it is asked for.
  const short = structuredClone(odeToJoy())
  const [first] = short.parts[0]?.staves[0]?.measures ?? []
  first?.voices[0]?.events.splice(1)
  await page.locator('input[type=file]').setInputFiles({
    name: 'Short.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile({ ...short, title: 'Short' })),
  })
  await page.getByRole('heading', { name: 'Short', level: 1 }).waitFor()
  assert.equal(
    await page.locator('.status .issue').textContent(),
    'Measure 1, right hand: 1 beat, not 4.',
  )
  assert.deepEqual(errors, [])
})

test('the import report names every measure whose voices it tidied', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles({
    name: 'turns.musicxml',
    mimeType: 'application/xml',
    buffer: Buffer.from(voicesTakingTurns(3)),
  })
  await page.locator('.systems svg').first().waitFor()
  const report = page.getByLabel('Import report')
  await report.getByText('left out or changed.').click()
  await report.getByRole('heading', { name: 'Tidied' }).waitFor()
  await report
    .getByText('Voices that take turns, now one voice, in measures 1 to 3')
    .waitFor()
  assert.deepEqual(errors, [])
})

// A file whose measures have a half note in one voice and then a half note in
// another.
function voicesTakingTurns(measures: number): string {
  const half = (step: string, voice: number) =>
    `<note><pitch><step>${step}</step><octave>4</octave></pitch>` +
    `<duration>2</duration><voice>${voice}</voice><type>half</type></note>`
  const measure =
    '<measure><attributes><divisions>1</divisions></attributes>' +
    `${half('G', 1)}${half('E', 5)}</measure>`
  return (
    '<score-partwise><part-list><score-part id="P1">' +
    '<part-name>Recorder</part-name></score-part></part-list>' +
    `<part id="P1">${measure.repeat(measures)}</part></score-partwise>`
  )
}

test('a MuseScore file opens with its notes drawn and a report', async () => {
  const { page, errors } = await openApp()
  const file = fileURLToPath(
    new URL(
      '../../../../fixtures/musescore/version-4/auld-lang-syne.mscz',
      import.meta.url,
    ),
  )
  await page.locator('input[type=file]').setInputFiles(file)
  await page.locator('.systems svg').first().waitFor()
  await page.getByLabel('Import report').waitFor()
  await page
    .getByRole('heading', { name: 'Auld Lang Syne', level: 1 })
    .waitFor()
  assert.notEqual(await page.locator('.vf-notehead').count(), 0)
  const score = await savedScore(page, 'Auld Lang Syne')
  assert.deepEqual(firstVoice(score, 0)?.[0]?.notes, [
    { step: 'C', alter: 0, octave: 4 },
  ])
  assert.deepEqual(errors, [])
})

// A long piano score opened from its file, as soon as its first line is there.
async function showLongScore(page: Page): Promise<void> {
  const file = fileURLToPath(
    new URL(
      '../../../../fixtures/musicxml/kralik-einleitung.mxl',
      import.meta.url,
    ),
  )
  await page.locator('input[type=file]').setInputFiles(file)
  await page.locator('.systems svg').first().waitFor()
}

// The same with every line laid out.
async function openLongScore(page: Page): Promise<void> {
  await showLongScore(page)
  await laidOut(page)
}

test('transposing a long score from its middle leaves the lines on the screen where they are', async () => {
  const { page, errors } = await openApp()
  await openLongScore(page)
  await page.keyboard.press('e')
  await page.locator('.sheet').evaluate((sheet) => {
    sheet.scrollTop = sheet.scrollHeight / 2
  })
  // The first line that is whole on the screen, and a note of it selected,
  // so that nothing scrolls to show the selection.
  const line = await page.evaluateHandle(() => {
    const top = document.querySelector('.sheet')?.getBoundingClientRect().top
    const lines = [...document.querySelectorAll('.systems .system')]
    return lines.find(
      (system) => system.getBoundingClientRect().top > (top ?? 0),
    )
  })
  const shown = line.asElement()
  assert.ok(shown)
  await shown.waitForSelector('svg')
  await (await shown.waitForSelector('.vf-notehead')).click({ force: true })
  const place = () =>
    shown.evaluate((system) => ({
      top: Math.round(system.getBoundingClientRect().top),
      isThere: system.isConnected,
    }))
  const before = await place()
  const heights = () =>
    page.locator('.systems').evaluate((systems) => {
      const over = [...systems.children].filter(
        (system) => system.getBoundingClientRect().bottom < 0,
      )
      return over.map((system) => system.getBoundingClientRect().height)
    })
  const heightsBefore = await heights()
  await openPanel(page, 'Transpose')
  await page.getByRole('button', { name: 'Up a semitone' }).click()
  assert.deepEqual(await place(), before)
  await laidOut(page)
  assert.deepEqual(await place(), before)
  // The lines over the screen did change: the page was kept in its place.
  assert.notDeepEqual(await heights(), heightsBefore)
  assert.deepEqual(errors, [])
})

test('lines broken anew on the screen as the window narrows are never shown with nothing drawn, nor selected notes on them without their marks', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1200, height: 720 })
  await openLongScore(page)
  await page.keyboard.press('e')
  const third = page.locator('.systems .system').nth(2)
  await third.locator('.vf-notehead').first().click({ force: true })
  await page.keyboard.press('Shift+ArrowRight')
  await page.keyboard.press('Shift+ArrowRight')
  assert.equal(await page.locator('.overlay .selected').count(), 3)
  // At every frame, how many lines on the screen have no drawing, and how
  // many notes are marked as selected.
  const frames = await page.evaluateHandle(() => {
    const seen: { blank: number; marked: number }[] = []
    requestAnimationFrame(function count() {
      const sheet = document.querySelector('.sheet')?.getBoundingClientRect()
      const lines = [...document.querySelectorAll('.systems .system')]
      const shown = lines.filter((line) => {
        const { top, bottom } = line.getBoundingClientRect()
        return sheet && bottom > sheet.top && top < sheet.bottom
      })
      seen.push({
        blank: shown.filter((line) => !line.querySelector('svg')).length,
        marked: document.querySelectorAll('.overlay .selected').length,
      })
      requestAnimationFrame(count)
    })
    return seen
  })
  for (const width of [1000, 800, 600]) {
    await page.setViewportSize({ width, height: 720 })
    // Long enough for the new width to be laid out and shown, however
    // slowly the frames come.
    await frames.evaluate(async (seen) => {
      const { length } = seen
      while (seen.length < length + 10) {
        await new Promise((resolve) => requestAnimationFrame(resolve))
      }
    })
  }
  const seen = await frames.jsonValue()
  assert.equal(Math.max(...seen.map(({ blank }) => blank)), 0)
  assert.equal(Math.min(...seen.map(({ marked }) => marked)), 3)
  assert.deepEqual(errors, [])
})

// Selects the first note of the first line that is whole on the screen, so
// that nothing scrolls to show the selection.
async function selectOnFirstWholeLine(page: Page): Promise<void> {
  const line = await page.evaluateHandle(() => {
    const top = document.querySelector('.sheet')?.getBoundingClientRect().top
    const lines = [...document.querySelectorAll('.systems .system')]
    return lines.find(
      (system) => system.getBoundingClientRect().top > (top ?? 0),
    )
  })
  const shown = line.asElement()
  assert.ok(shown)
  await (await shown.waitForSelector('.vf-notehead')).click({ force: true })
}

// How far under the top of the screen the line with the selected note
// starts, in whole pixels.
function topOfSelectedLine(page: Page): Promise<number | undefined> {
  return page.evaluate(() => {
    const sheet = document.querySelector('.sheet')?.getBoundingClientRect()
    const mark = document
      .querySelector('.overlay .selected')
      ?.getBoundingClientRect()
    if (!sheet || !mark) return undefined
    const middle = (mark.top + mark.bottom) / 2
    const line = [...document.querySelectorAll('.systems .system')]
      .map((system) => system.getBoundingClientRect())
      .find(({ top, bottom }) => middle >= top && middle < bottom)
    return line && Math.round(line.top - sheet.top)
  })
}

test('widening the window near the end of a long score, which shortens the page, leaves the line at the top of the screen there', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 700, height: 720 })
  await openLongScore(page)
  await page.keyboard.press('e')
  await page.locator('.sheet').evaluate((sheet) => {
    sheet.scrollTop = sheet.scrollHeight * 0.8
  })
  await selectOnFirstWholeLine(page)
  const before = await topOfSelectedLine(page)
  assert.ok(before !== undefined)
  await page.setViewportSize({ width: 1000, height: 720 })
  await laidOut(page)
  const after = await topOfSelectedLine(page)
  assert.ok(after !== undefined)
  assert.ok(Math.abs(after - before) <= 1, `from ${before} to ${after}`)
  assert.deepEqual(errors, [])
})

// Keeps what the page would do when idle waiting from `holdIdle(true)`
// until `holdIdle(false)`. A browser with no way to say that it is idle is
// given one that runs what is asked a moment later, which is what the page
// does there by itself, so that its idle work comes this way in every
// browser.
function idleWorkOnRequest(): void {
  if (typeof window.requestIdleCallback !== 'function') {
    window.requestIdleCallback = (run) =>
      window.setTimeout(
        () => run({ didTimeout: true, timeRemaining: () => 0 }),
        1,
      )
    window.cancelIdleCallback = (request) => window.clearTimeout(request)
  }
  const request = window.requestIdleCallback.bind(window)
  const waiting: (() => void)[] = []
  let isHeld = false
  window.requestIdleCallback = (run, options) => {
    if (!isHeld) return request(run, options)
    waiting.push(() => request(run, options))
    return 0
  }
  Object.assign(window, {
    holdIdle: (held: boolean) => {
      isHeld = held
      if (!held) for (const ask of waiting.splice(0)) ask()
    },
  })
}

function holdIdle(page: Page, held: boolean): Promise<void> {
  return page.evaluate((held) => {
    const { holdIdle } = window as { holdIdle?: (held: boolean) => void }
    holdIdle?.(held)
  }, held)
}

test('narrowing the window before a transposed long score is laid out again leaves the line at the top of the screen there', async () => {
  const { page, errors } = await openApp(idleWorkOnRequest)
  await page.setViewportSize({ width: 1000, height: 720 })
  await openLongScore(page)
  await page.keyboard.press('e')
  await page.locator('.sheet').evaluate((sheet) => {
    sheet.scrollTop = sheet.scrollHeight * 0.7
  })
  await selectOnFirstWholeLine(page)
  const before = await topOfSelectedLine(page)
  assert.ok(before !== undefined)
  await holdIdle(page, true)
  await openPanel(page, 'Transpose')
  await page.getByRole('button', { name: 'Up a semitone' }).click()
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 800, height: 720 })
  await drawnAtWidth(page)
  const narrowed = await topOfSelectedLine(page)
  assert.ok(narrowed !== undefined)
  assert.ok(Math.abs(narrowed - before) <= 1, `from ${before} to ${narrowed}`)
  await holdIdle(page, false)
  await laidOut(page)
  const after = await topOfSelectedLine(page)
  assert.ok(after !== undefined)
  assert.ok(Math.abs(after - before) <= 1, `from ${before} to ${after}`)
  assert.deepEqual(errors, [])
})

test('a row shown or hidden under the staves of a long score is drawn on the lines on the screen at once, where they are, and on the rest when the page is idle', async () => {
  const { page, errors } = await openApp(idleWorkOnRequest)
  await page.setViewportSize({ width: 1000, height: 720 })
  await openLongScore(page)
  await page.keyboard.press('e')
  await page.locator('.sheet').evaluate((sheet) => {
    sheet.scrollTop = sheet.scrollHeight / 2
  })
  await selectOnFirstWholeLine(page)
  const before = await topOfSelectedLine(page)
  assert.ok(before !== undefined)
  // How tall the score's first line, far over the screen, and the line
  // with the selection are.
  const heights = () =>
    page.locator('.systems .system').evaluateAll((systems) => {
      const height = (system: Element | undefined) =>
        system?.getBoundingClientRect().height
      const selected = document.querySelector('.selected')
      const onScreen = systems.find((system) => {
        const { top, bottom } = system.getBoundingClientRect()
        const at = selected?.getBoundingClientRect().top ?? NaN
        return top <= at && at <= bottom
      })
      return { first: height(systems[0]), onScreen: height(onScreen) }
    })
  await page.getByRole('button', { name: 'Options' }).click()
  for (const row of ['Guitar tablature', 'Recorder fingerings', 'Note names']) {
    for (const turn of ['shown', 'hidden']) {
      const was = await heights()
      await holdIdle(page, true)
      await page.getByLabel(row, { exact: true }).click()
      const atOnce = await heights()
      assert.notEqual(atOnce.onScreen, was.onScreen, `${row}, ${turn}`)
      assert.equal(atOnce.first, was.first, `${row}, ${turn}`)
      const held = await topOfSelectedLine(page)
      assert.ok(held !== undefined)
      assert.ok(Math.abs(held - before) <= 1, `${row}, ${turn}: ${held}`)

      await holdIdle(page, false)
      await laidOut(page)
      const idle = await heights()
      assert.equal(idle.onScreen, atOnce.onScreen, `${row}, ${turn}`)
      assert.notEqual(idle.first, was.first, `${row}, ${turn}`)
      const after = await topOfSelectedLine(page)
      assert.ok(after !== undefined)
      assert.ok(Math.abs(after - before) <= 1, `${row}, ${turn}: ${after}`)
    }
  }
  assert.deepEqual(errors, [])
})

test('a long score shows its first line before the rest of the screen is laid out, and answers a key in between', async () => {
  const { page, errors } = await openApp(() => {
    // Each look at the clock finds a turn's time spent, as on a slow phone.
    const now = performance.now.bind(performance)
    let spent = 0
    performance.now = () => now() + (spent += 10)
  })
  await page.evaluate(idleWorkOnRequest)
  await holdIdle(page, true)
  await showLongScore(page)
  const lines = page.locator('.systems .system')
  assert.equal(await lines.count(), 1)
  // The page is already as long as the screen and more, so that what is under
  // the score is not seen there.
  const height = (of: string) =>
    page.locator(of).evaluate(({ clientHeight }) => clientHeight)
  assert.ok((await height('.systems')) > (await height('.sheet')))

  const head = page.locator('.systems .vf-notehead text').first()
  const y = Number(await head.getAttribute('y'))
  await page.keyboard.press('e')
  await page.keyboard.press('ArrowUp')
  assert.ok(Number(await head.getAttribute('y')) < y)
  assert.equal(await lines.count(), 1)
  await holdIdle(page, false)
  await laidOut(page)
  assert.ok((await lines.count()) > 100)
  assert.deepEqual(errors, [])
})

test('a long score taken to its end keeps only the drawings near the screen, and every line its height', async () => {
  const { page, errors } = await openApp()
  const file = fileURLToPath(
    new URL(
      '../../../../fixtures/musicxml/kralik-einleitung.mxl',
      import.meta.url,
    ),
  )
  await page.locator('input[type=file]').setInputFiles(file)
  const first = page.locator('.systems .system').first()
  await first.locator('svg').waitFor()
  const height = (await first.boundingBox())?.height
  await page.keyboard.press('e')
  await page.keyboard.press('$')
  await page.locator('.systems .system').last().locator('svg').waitFor()
  await first.locator('svg').waitFor({ state: 'detached' })
  const lines = await page.locator('.systems .system').count()
  const drawn = await page.locator('.systems .system > svg').count()
  assert.ok(lines > 100, `${lines} lines`)
  assert.ok(drawn < 30, `${drawn} of them drawn`)
  // It is far over the screen, where a box has the height it has on it.
  assert.equal(
    await first.evaluate((system) => system.getBoundingClientRect().height),
    height,
  )
  // Back at the start, the first line is drawn again.
  await page.keyboard.press('^')
  await first.locator('svg').waitFor()
  assert.deepEqual(errors, [])
})

test('a score opens for viewing, where typing changes nothing until Edit', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Backspace')
  await page.getByText('Viewing. E to edit.').waitFor()
  const untouched = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(firstVoice(untouched, 0)?.[0]?.notes, [
    { step: 'E', alter: 0, octave: 4 },
  ])

  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.keyboard.press('ArrowUp')
  const edited = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(firstVoice(edited, 0)?.[0]?.notes, [
    { step: 'F', alter: 0, octave: 4 },
  ])
  assert.deepEqual(errors, [])
})

test('H and L go from note to note, and Shift with J or K changes the note', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press('l')
  await page.keyboard.press('Shift+K')
  await page.keyboard.press('l')
  await page.keyboard.press('l')
  await page.keyboard.press('h')
  await page.keyboard.press('Shift+J')
  // J alone goes to the lower staff and changes nothing.
  await page.keyboard.press('j')
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    firstVoice(score, 0)?.map((event) =>
      event.notes.map((note) => `${note.step}${note.octave}`).join(),
    ),
    ['E4', 'F4', 'E4', 'G4'],
  )
  assert.deepEqual(
    score.parts[0]?.staves[1]?.measures[0],
    odeToJoy().parts[0]?.staves[1]?.measures[0],
  )
  assert.deepEqual(errors, [])
})

test('Find has every command with its key, whatever the mode', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Find' }).fill('stack')
  const chord = page.getByRole('option', { name: /^Write a chord/ })
  assert.equal(
    await chord.innerText().then((text) => text.replace(/\s+/g, ' ')),
    'Write a chord in Notes O',
  )
  await page.getByRole('combobox', { name: 'Find' }).fill('note g')
  const letter = page.getByRole('option', { name: /^Note G/ })
  assert.equal(
    await letter.innerText().then((text) => text.replace(/\s+/g, ' ')),
    'Note G in Notes G',
  )
  assert.deepEqual(errors, [])
})

// A place on the staff over the nth notehead of the page, for the mouse.
async function overNote(page: Page, index: number) {
  const box = await page
    .locator('.systems .vf-notehead')
    .nth(index)
    .boundingBox()
  assert.ok(box)
  // A head's letter is as high over its middle as under it.
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 - 25 }
}

test('a press on the music that closes something open over it changes nothing', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1600, height: 900 })
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'Home', 'n']) await page.keyboard.press(key)
  await page.getByRole('button', { name: 'Flatten' }).click()
  const before = await savedScore(page, 'Ode to Joy')
  assert.notDeepEqual(before.parts, odeToJoy().parts)
  const { x, y } = await overNote(page, 1)
  const covers: [open: () => Promise<void>, cover: string][] = [
    [() => openOptions(page), '#options:popover-open'],
    [() => page.keyboard.press('Control+k'), '.find-line'],
  ]
  // A tool that would change the score, and that stands first in its bar: how
  // much of the bar Options covers goes by the letters the browser has.
  const undo = page.getByRole('button', { name: 'Undo', exact: true })
  for (const [open, cover] of covers) {
    for (const press of [
      () => page.mouse.click(x, y),
      () => undo.click(),
      () => page.getByRole('button', { name: 'Fingers' }).click(),
      () => page.getByRole('link', { name: 'Back to the library' }).click(),
    ]) {
      await open()
      await page.locator(cover).waitFor()
      await press()
      await page.locator(cover).waitFor({ state: 'hidden' })
      assert.equal(await page.locator('.status .mode').textContent(), 'Notes')
    }
  }
  const untouched = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(untouched.parts, before.parts)
  // With nothing open, the same press writes a note.
  await page.mouse.click(x, y)
  const written = await savedScore(page, 'Ode to Joy')
  assert.notDeepEqual(written.parts, before.parts)
  assert.deepEqual(errors, [])
})

test('no key reaches the score behind Find, whichever key opened it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  for (const key of ['Control+k', ':']) {
    await page.keyboard.press(key)
    const box = page.getByRole('combobox', { name: 'Find' })
    await box.waitFor()
    await page.keyboard.press('Tab')
    await page.keyboard.press('n')
    assert.equal(await box.inputValue(), 'n')
    // Nor with the focus gone, as when a tablet puts its keyboard away.
    await box.blur()
    await page.keyboard.press('n')
    assert.equal(await page.locator('.status .mode').textContent(), 'Edit')
    await page.keyboard.press('Escape')
    assert.equal(await box.count(), 0)
  }
  assert.deepEqual(errors, [])
})

test('what a button of the library opens is alone, under it, and takes and gives back the keyboard', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1440, height: 900 })
  const opened = [
    ['New', 'Piano'],
    ['Paste a tab', 'Tab or chord sheet'],
    ['Import', 'Choose files'],
    ['Options', 'Label'],
    // What Help holds is fetched when it is opened, and its search is
    // there before that.
    ['Help', 'Search Help'],
  ] as const
  for (const [name, first] of opened) {
    // One that is opened from inside another stands where that one stood.
    const isInside = name === 'Paste a tab'
    if (isInside) await openFrom(page, 'Import')
    await page.getByRole('button', { name, exact: true }).click()
    assert.deepEqual(await popoversOpen(page), [{ name, isUnder: true }])
    assert.equal(await focusedName(page), first)
  }
  await page.keyboard.press('Escape')
  assert.deepEqual(await popoversOpen(page), [])
  assert.equal(await focusedName(page), 'Help')

  // A press outside closes a form too, and what was typed in it is kept.
  const openPaste = async () => {
    await openFrom(page, 'Import')
    await page.getByRole('button', { name: 'Paste a tab' }).click()
  }
  await openPaste()
  await page.keyboard.type('Morning')
  await page.mouse.click(40, 700)
  assert.deepEqual(await popoversOpen(page), [])
  await openPaste()
  const tab = page.getByRole('textbox', { name: 'Tab or chord sheet' })
  assert.equal(await tab.inputValue(), 'Morning')
  assert.deepEqual(errors, [])
})

test('Tab goes round inside a popover of the page, and out of a menu, which it closes', async () => {
  const { page, errors } = await openApp()
  await openFrom(page, 'New')
  // The keyboard starts on the first thing that can be begun.
  await page.keyboard.press('Shift+Tab')
  assert.equal(await focusedName(page), 'Close')
  await page.keyboard.press('Shift+Tab')
  assert.equal(await focusedName(page), 'List')
  await page.keyboard.press('Tab')
  assert.equal(await focusedName(page), 'Close')
  assert.equal((await popoversOpen(page)).length, 1)
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'More for Study in A minor' }).click()
  await page.getByRole('menu').waitFor()
  await page.keyboard.press('Tab')
  await page.getByRole('menu').waitFor({ state: 'detached' })
  // Samples that were stored in the same moment are in the order of their names.
  const row = page.locator('.column > .rows > li', {
    hasText: 'Study in A minor',
  })
  const after = row.locator('+ li').getByRole('link')
  assert.equal(await focusedName(page), await after.textContent())
  assert.deepEqual(errors, [])
})

test('a press that closes a menu does not open the score it falls on', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('button', { name: 'More for Ode to Joy' }).click()
  const menu = page.getByRole('menu')
  await menu.waitFor()
  await page.getByText('Ode to Joy', { exact: true }).click()
  await menu.waitFor({ state: 'detached' })
  // A link is followed within the press on it, so this one was not.
  assert.equal(new URL(page.url()).hash, '')
  assert.deepEqual(errors, [])
})

test('Transpose and Play in stay open while the score is worked on, one at a time, and leave it its keys', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1440, height: 900 })
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const names = async () => (await popoversOpen(page)).map(({ name }) => name)
  for (const name of ['Transpose', 'Play in'] as const) {
    await openPanel(page, name)
    assert.deepEqual(await popoversOpen(page), [{ name, isUnder: true }])
    assert.equal(await focusedName(page), null)
    const { x, y } = await overNote(page, 60)
    await page.mouse.click(x, y)
    assert.deepEqual(await names(), [name])
  }
  await openOptions(page)
  assert.deepEqual(await names(), ['Options'])
  await page.keyboard.press('Escape')
  await openPanel(page, 'Transpose')
  await page.keyboard.press('n')
  assert.equal(await page.locator('.status .mode').textContent(), 'Notes')
  await page.keyboard.press('Escape')
  assert.deepEqual(await names(), [])
  assert.equal(await page.locator('.status .mode').textContent(), 'Notes')
  assert.deepEqual(errors, [])
})

test('why a file was not opened is said under the header until something else is done', async () => {
  const { page, errors } = await openApp()
  const refusal = page.getByRole('alert')
  const goOn = [
    () => page.getByRole('button', { name: 'Close' }).click(),
    () => page.getByRole('searchbox').fill('ode'),
    () => page.getByRole('button', { name: 'Import', exact: true }).click(),
  ]
  for (const act of goOn) {
    await page.locator('input[type=file]').setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Not music'),
    })
    await refusal.waitFor()
    const isUnderHeader = await refusal.evaluate(
      (line) =>
        line.getBoundingClientRect().bottom <
        (document.querySelector('.library .rows')?.getBoundingClientRect()
          .top ?? 0),
    )
    assert.equal(isUnderHeader, true)
    await act()
    await refusal.waitFor({ state: 'detached' })
  }
  assert.deepEqual(errors, [])
})

test('why a file was not opened is said in the popover that is open', async () => {
  const { page, errors } = await openApp()
  const refusal = page.getByRole('alert')
  const notMusic = {
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Not music'),
  }
  await openScript(page)
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Open both files' }).click(),
  ])
  await chooser.setFiles(notMusic)
  const asked = page.getByRole('dialog', { name: 'Read with a script' })
  await asked.getByRole('alert').getByText('notes.txt').waitFor()
  await page.keyboard.press('Escape')
  await refusal.waitFor({ state: 'detached' })

  await openFrom(page, 'New')
  await page.evaluate(() => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File(['Not music'], 'dropped.txt'))
    document.body.dispatchEvent(
      new DragEvent('drop', { bubbles: true, dataTransfer }),
    )
  })
  const form = page.getByRole('dialog', { name: 'New' })
  await form.getByRole('alert').getByText('dropped.txt').waitFor()
  assert.equal(await refusal.count(), 1)
  assert.deepEqual(errors, [])
})

test('“New” makes a tune at once, and its title, key, time, and instrument are changed by a press on each where it stands', async () => {
  const { page, errors } = await openApp()
  await begin(page, 'Piano')
  const title = page.locator('.heading').getByLabel('Title')
  await title.click()
  await page.keyboard.type('Morning')
  await page.keyboard.press('Enter')
  const start = page.getByRole('button', { name: 'Key, time, and instrument' })
  // One for each staff of the piano.
  await start.nth(1).waitFor()
  for (const names of [
    [/^Key/, /^D major/],
    [/^Time/, /^3\/4/],
    [/^Instrument/, /^recorder/],
  ]) {
    await start.first().click()
    for (const name of names) await page.getByRole('option', { name }).click()
  }
  await start.nth(1).waitFor({ state: 'detached' })
  const { parts, measures } = await savedScore(page, 'Morning')
  const [first] = measures
  assert.equal(measures.length, 16)
  assert.deepEqual(
    [first?.key.fifths, first?.time, parts[0]?.instrument],
    [2, { beats: 3, beatType: 4 }, 'recorder'],
  )
  // Nothing was written by the presses.
  const notes = parts.flatMap(({ staves }) =>
    staves.flatMap((staff) =>
      staff.measures.flatMap(({ voices }) =>
        voices.flatMap(({ events }) => events.flatMap(({ notes }) => notes)),
      ),
    ),
  )
  assert.deepEqual(notes, [])
  // While it is read none of it is there to be pressed.
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await title.waitFor({ state: 'detached' })
  assert.equal(await start.count(), 0)
  assert.deepEqual(errors, [])
})

test('the ghost note goes when Notes is left by a key', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press('n')
  const { x, y } = await overNote(page, 1)
  await page.mouse.move(x, y)
  const ghost = page.locator('.ghost')
  await ghost.waitFor()
  await page.keyboard.press('Escape')
  await ghost.waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
})

test('the question mark opens Help at the mode it is pressed in, with the keys that work there, and is typed in a word', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const help = page.getByRole('dialog', { name: 'Help' })
  const keys = () =>
    help
      .getByRole('list', { name: 'Keys here' })
      .getByRole('listitem')
      .evaluateAll((rows) =>
        rows.map((row) =>
          [...row.querySelectorAll('span, kbd')]
            .map((part) => part.textContent)
            .join(' '),
        ),
      )
  await page.keyboard.press('?')
  await help.getByRole('heading', { name: 'Reading and playing' }).waitFor()
  assert.deepEqual(await keys(), [
    'Play, pause Space',
    'Turn the page, and back PgDn PgUp',
    'Full screen R',
    'Round and round %',
    'Fingering, piano P Y',
    'Edit E',
    'Find anything else :',
  ])
  await page.keyboard.press('Escape')

  await page.keyboard.press('e')
  await page.keyboard.press('n')
  await page.keyboard.press('?')
  await help.getByRole('heading', { name: 'Writing notes' }).waitFor()
  assert.deepEqual(await keys(), [
    'A note A to G',
    'A rest 0',
    'Its length, and a dot 3 to 7 .',
    'Sharp, flat + -',
    'A chord: the next notes stack O',
    'Tie, slur T S',
    'Undo, redo Ctrl+Z Shift+U',
    'Find anything else :',
  ])
  await page.keyboard.press('Escape')
  await help.waitFor({ state: 'hidden' })

  await page.keyboard.press('Escape')
  await page.keyboard.press('w')
  await page.keyboard.type('Why?')
  assert.equal(await page.locator('.text-entry').inputValue(), 'Why?')
  assert.equal(await help.isVisible(), false)
  assert.deepEqual(errors, [])
})

test('the undo button takes back the last change', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const undo = page.getByRole('button', { name: 'Undo' })
  assert.equal(await undo.isDisabled(), true)
  await page.keyboard.press('ArrowUp')
  await undo.click()
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(firstVoice(score, 0)?.[0]?.notes, [
    { step: 'E', alter: 0, octave: 4 },
  ])
  assert.deepEqual(errors, [])
})

test('Ctrl with the wheel makes the music larger with what is under the pointer staying there, and nothing round it, over a bar it makes nothing larger, and the browser is never left to make the page larger', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  // A turn of the wheel that the page did not answer itself.
  await page.evaluate(() => {
    window.addEventListener('wheel', ({ defaultPrevented }) => {
      if (!defaultPrevented) document.documentElement.dataset.left = 'wheel'
    })
  })
  const shown = () =>
    page.evaluate(() => {
      const box = (selector: string) =>
        document.querySelector(selector)?.getBoundingClientRect()
      return {
        music: Number(
          document.querySelector<HTMLElement>('.sheet')?.dataset.larger ?? 1,
        ),
        page: window.visualViewport?.scale,
        bar: box('.bar.top')?.height,
        left: box('.systems svg')?.left ?? 0,
        top: box('.systems svg')?.top ?? 0,
        leftToBrowser: document.documentElement.dataset.left,
      }
    })
  const before = await shown()
  const pointer = { x: before.left + 300, y: before.top + 120 }
  await page.mouse.move(pointer.x, pointer.y)
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -120)
  await page.locator('.sheet[data-larger]').waitFor()
  const larger = await shown()
  // One notch of a wheel is a little over a quarter larger.
  assert.equal(larger.music.toFixed(2), '1.27')
  assert.equal(((pointer.x - larger.left) / 300).toFixed(2), '1.27')
  assert.equal(((pointer.y - larger.top) / 120).toFixed(2), '1.27')
  assert.deepEqual(
    [larger.page, larger.bar, larger.leftToBrowser],
    [1, before.bar, undefined],
  )

  const bar = await page.locator('.bar.top').boundingBox()
  assert.ok(bar)
  await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2)
  await page.mouse.wheel(0, -120)
  await page.mouse.move(pointer.x, pointer.y)
  await page.mouse.wheel(0, 120)
  await page.mouse.wheel(0, 120)
  await page.locator('.sheet:not([data-larger])').waitFor()
  await page.keyboard.up('Control')
  const after = await shown()
  assert.deepEqual(
    [after.music, after.page, after.bar, after.leftToBrowser],
    [1, 1, before.bar, undefined],
  )
  assert.deepEqual(errors, [])
})
