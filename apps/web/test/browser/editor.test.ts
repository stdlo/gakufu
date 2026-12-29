import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { after, afterEach, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  guitarStudy,
  newScore,
  odeToJoy,
  scoreFromFile,
  scoreToFile,
  toggleHairpin,
  writeTake,
  type Event,
  type Score,
  type Step,
} from '@gakufu/core'
import { scoreToLink } from '@gakufu/core/link'
import { clipboardPermissions, engine, launch } from '@gakufu/test-browser'
import type {
  Browser,
  BrowserContextOptions,
  Download,
  Locator,
  Page,
} from 'playwright'
import { createServer, type ViteDevServer } from 'vite'
import { accompaniment } from '../../../../packages/core/test/accompaniment.ts'
import type { Command, Place } from '../../src/command.ts'
import { COMMANDS } from '../../src/commands.ts'
import { MODE_WORD, type ModeName } from '../../src/editor.ts'
import { commandOn, isOffered, keysOf, type Where } from '../../src/lookup.ts'
import { FOUR_LINES, FOUR_TO_CHECK } from './fourToCheck.ts'
import { savedScore } from './savedScore.ts'

let server: ViteDevServer
let browser: Browser

before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    logLevel: 'warn',
  })
  await server.listen()
  browser = await launch()
})

after(async () => {
  await browser?.close()
  await server?.close()
})

// A test's pages are closed when it ends, so the next has the browser to
// itself: every page left open keeps running the app.
afterEach(async () => {
  await Promise.all(browser.contexts().map((context) => context.close()))
})

// A fresh browser profile, so each test starts with an empty library.
// `standIn` runs in the page before the app does, to put something in
// the place of a device the test browser doesn't have. What stands in for
// a part of `navigator` is put on its class: WebKit forgets within seconds
// what a script puts on the object itself.
async function openApp(
  standIn?: () => void,
): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext()
  const page = await context.newPage()
  if (standIn) await page.addInitScript(standIn)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(server.resolvedUrls?.local[0] ?? '')
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
  return { page, errors }
}

async function newRecorderScore(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'New score' }).click()
  await page.getByLabel('Title').fill(title)
  await page.getByLabel('Instrument').selectOption('recorder')
  await page.getByLabel('Measures').fill('2')
  await page.getByRole('button', { name: 'Make a score' }).click()
  await page.locator('.systems svg').first().waitFor()
}

function firstVoice(score: Score, measure: number) {
  return score.parts[0]?.staves[0]?.measures[measure]?.voices[0]?.events
}

test('a melody typed on the keyboard is drawn and saved', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Typed')
  await page.keyboard.press('n')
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
  await page.keyboard.press('n')
  await page.keyboard.press('c')
  await page.keyboard.press('Control+ArrowDown')
  assert.equal(await spacesUnderStaff(page), 1)

  await page.getByRole('button', { name: 'Fingering' }).click()
  const recorder = page.getByRole('region', { name: 'Recorder' })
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
  await page.keyboard.press('n')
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

test('a command run from the palette transposes the score', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Moved')
  await page.keyboard.press('n')
  await page.keyboard.press('c')
  await page.keyboard.press('Control+k')
  await page
    .getByRole('combobox', { name: 'Search commands' })
    .fill('transpose up a tone')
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

test('what an import left out is read again under the list of what to check, once its bar is closed and the page reloaded', async () => {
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
  const list = page.getByLabel('To check', { exact: true })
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
    await page.locator('.status .checking').textContent(),
    'Measure 1, right hand: 1 beat where the time signature wants 4.',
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

// Resolves once every line of the open score is laid out: the lines after
// the first screen, and after a change to the whole score the lines away
// from the screen, are laid out while the page is idle.
async function laidOut(page: Page): Promise<void> {
  let lines = ''
  for (let stable = 0; stable < 5; stable += 1) {
    await page.waitForTimeout(100)
    const now = await page
      .locator('.systems')
      .evaluate((systems) =>
        Array.from(systems.children, (system) =>
          system.getBoundingClientRect().height.toFixed(1),
        ).join(),
      )
    if (now !== lines) stable = 0
    lines = now
  }
}

test('transposing a long score from its middle leaves the lines on the screen where they are', async () => {
  const { page, errors } = await openApp()
  const file = fileURLToPath(
    new URL(
      '../../../../fixtures/musicxml/kralik-einleitung.mxl',
      import.meta.url,
    ),
  )
  await page.locator('input[type=file]').setInputFiles(file)
  await page.locator('.systems svg').first().waitFor()
  await laidOut(page)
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
  await page.getByRole('button', { name: 'Transpose', exact: true }).click()
  await page.getByRole('button', { name: 'Up a semitone' }).click()
  assert.deepEqual(await place(), before)
  await laidOut(page)
  assert.deepEqual(await place(), before)
  // The lines over the screen did change: the page was kept in its place.
  assert.notDeepEqual(await heights(), heightsBefore)
  assert.deepEqual(errors, [])
})

// A long piano score opened from its file, with every line laid out.
async function openLongScore(page: Page): Promise<void> {
  const file = fileURLToPath(
    new URL(
      '../../../../fixtures/musicxml/kralik-einleitung.mxl',
      import.meta.url,
    ),
  )
  await page.locator('input[type=file]').setInputFiles(file)
  await page.locator('.systems svg').first().waitFor()
  await laidOut(page)
}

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
  await page.getByRole('button', { name: 'Transpose', exact: true }).click()
  await page.getByRole('button', { name: 'Up a semitone' }).click()
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 800, height: 720 })
  await page.waitForTimeout(300)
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
  await page.getByRole('button', { name: 'This score' }).click()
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

// Opens one of the sample scores an empty library starts with.
async function openSample(page: Page, title: string): Promise<void> {
  await page.getByRole('link', { name: new RegExp(title) }).click()
  await page.locator('.systems svg').first().waitFor()
}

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

test('the command list has every command with its key, whatever the mode', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Search commands' }).fill('stack')
  const stack = page.getByRole('option', { name: /^Stack/ })
  assert.equal(
    await stack.innerText().then((text) => text.replace(/\s+/g, ' ')),
    'Stack in Notes O',
  )
  await page.getByRole('combobox', { name: 'Search commands' }).fill('note g')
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
  return { x: box.x + box.width / 2, y: box.y - 12 }
}

test('a press on the music that closes something open over it changes nothing', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press('n')
  const { x, y } = await overNote(page, 1)
  const covers: [open: () => Promise<void>, cover: string][] = [
    [
      () => page.getByRole('button', { name: 'Options' }).click(),
      '#options:popover-open',
    ],
    [() => page.keyboard.press('Control+k'), '.palette'],
    [() => page.keyboard.press(':'), '.typed-line'],
  ]
  // A tool that Options, which is wide, does not cover, and that would
  // change the score.
  const adding = page.getByRole('button', {
    name: 'Add a measure after',
  })
  for (const [open, cover] of covers) {
    for (const press of [
      () => page.mouse.click(x, y),
      () => adding.click(),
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
  assert.deepEqual(untouched.parts, odeToJoy().parts)
  // With nothing open, the same press writes a note.
  await page.mouse.click(x, y)
  const written = await savedScore(page, 'Ode to Joy')
  assert.notDeepEqual(written.parts, odeToJoy().parts)
  assert.deepEqual(errors, [])
})

test('no key reaches the score behind the command list or the typed line', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  for (const [key, name] of [
    ['Control+k', 'Search commands'],
    [':', 'Typed line'],
  ] as const) {
    await page.keyboard.press(key)
    const box = page.getByLabel(name, { exact: true })
    await box.waitFor()
    await page.keyboard.press('Tab')
    await page.keyboard.press('n')
    assert.equal(await box.inputValue(), 'n')
    // Nor with the focus gone, as when a tablet puts its keyboard away.
    await box.blur()
    await page.keyboard.press('n')
    assert.equal(await page.locator('.status .mode').textContent(), 'Normal')
    await page.keyboard.press('Escape')
    assert.equal(await box.count(), 0)
  }
  assert.deepEqual(errors, [])
})

// What is open over the page: each popover's name, whether it stands right
// under its button.
function popoversOpen(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('.popover:popover-open')].map((popover) => {
      const opener = document.querySelector(`[popovertarget="${popover.id}"]`)
      if (!opener) throw new Error(`Nothing opens ${popover.id}`)
      const box = popover.getBoundingClientRect()
      const button = opener.getBoundingClientRect()
      const gap = box.top - button.bottom
      return {
        name: popover.getAttribute('aria-label'),
        isUnder:
          gap >= 0 &&
          gap < 10 &&
          box.left < button.right &&
          button.left < box.right,
      }
    }),
  )
}

// Presses a button that opens a popover, until the button says it has.
async function openFrom(page: Page, name: string): Promise<void> {
  const opener = page.getByRole('button', { name, exact: true })
  await opener.click()
  await page
    .getByRole('button', { name, exact: true, expanded: true })
    .waitFor()
}

// What unfolds the script in Import PDF.
const ANOTHER_WAY = 'A script, for lyrics too'

// The words of what the keyboard is on, or of its label, or the name of a
// box that has neither.
function focusedName(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const focused = document.activeElement
    if (!focused || focused === document.body) return null
    const label = focused.closest('label, fieldset')
    const named = label?.querySelector('span, legend') ?? label ?? focused
    const words = named.textContent
    return words === '' ? (focused.getAttribute('aria-label') ?? '') : words
  })
}

test('what a button of the library opens is alone, under it, and takes and gives back the keyboard', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1440, height: 900 })
  const opened = [
    ['New score', 'Title'],
    ['Import PDF', 'PDF or photos'],
    ['Paste a tab', 'Tab or chord sheet'],
    ['Options', 'Label'],
    // What Help holds is fetched when it is opened, and its search is
    // there before that.
    ['Help', 'Search Help'],
  ] as const
  for (const [name, first] of opened) {
    await openFrom(page, name)
    assert.deepEqual(await popoversOpen(page), [{ name, isUnder: true }])
    assert.equal(await focusedName(page), first)
  }
  await page.keyboard.press('Escape')
  assert.deepEqual(await popoversOpen(page), [])
  assert.equal(await focusedName(page), 'Help')

  // A press outside closes a form too, and what was typed in it is kept.
  const newScore = page.getByRole('button', { name: 'New score' })
  await newScore.click()
  await page.keyboard.type('Morning')
  await page.mouse.click(40, 700)
  assert.deepEqual(await popoversOpen(page), [])
  await newScore.click()
  const title = page.getByRole('textbox', { name: 'Title' })
  assert.equal(await title.inputValue(), 'Morning')
  assert.deepEqual(errors, [])
})

test('Tab goes round inside a popover of the page, and out of a menu, which it closes', async () => {
  const { page, errors } = await openApp()
  await openFrom(page, 'New score')
  await page.keyboard.press('Shift+Tab')
  assert.equal(await focusedName(page), 'Close')
  await page.keyboard.press('Shift+Tab')
  assert.equal(await focusedName(page), 'Make a score')
  await page.keyboard.press('Tab')
  assert.equal(await focusedName(page), 'Close')
  assert.equal((await popoversOpen(page)).length, 1)
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'More for Study in A minor' }).click()
  await page.getByRole('menu').waitFor()
  await page.keyboard.press('Tab')
  await page.getByRole('menu').waitFor({ state: 'detached' })
  assert.match((await focusedName(page)) ?? '', /^Jingle Bells/)
  assert.deepEqual(errors, [])
})

test('a press that closes a menu does not open the score it falls on', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('button', { name: 'More for Ode to Joy' }).click()
  const menu = page.getByRole('menu')
  await menu.waitFor()
  await page.getByText('Ode to Joy', { exact: true }).click()
  await menu.waitFor({ state: 'detached' })
  await page.waitForTimeout(200)
  assert.equal(new URL(page.url()).hash, '')
  assert.deepEqual(errors, [])
})

test('Transpose and Play in stay open while the score is worked on, one at a time, and leave it its keys', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1440, height: 900 })
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const names = async () => (await popoversOpen(page)).map(({ name }) => name)
  for (const name of ['Transpose', 'Play in']) {
    await openFrom(page, name)
    assert.deepEqual(await popoversOpen(page), [{ name, isUnder: true }])
    assert.equal(await focusedName(page), null)
    const { x, y } = await overNote(page, 60)
    await page.mouse.click(x, y)
    assert.deepEqual(await names(), [name])
  }
  await openFrom(page, 'Options')
  assert.deepEqual(await names(), ['Options'])
  await page.keyboard.press('Escape')
  await openFrom(page, 'Transpose')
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
    () => page.getByRole('button', { name: 'Paste a tab' }).click(),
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
        (document.querySelector('.library > ul')?.getBoundingClientRect().top ??
          0),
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
  await openFrom(page, 'Import PDF')
  await page.getByText(ANOTHER_WAY).click()
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Open both files' }).click(),
  ])
  await chooser.setFiles(notMusic)
  const asked = page.getByRole('dialog', { name: 'Import PDF' })
  await asked.getByRole('alert').getByText('notes.txt').waitFor()
  await page.keyboard.press('Escape')
  await refusal.waitFor({ state: 'detached' })

  await openFrom(page, 'New score')
  await page.evaluate(() => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File(['Not music'], 'dropped.txt'))
    document.body.dispatchEvent(
      new DragEvent('drop', { bubbles: true, dataTransfer }),
    )
  })
  const form = page.getByRole('dialog', { name: 'New score' })
  await form.getByRole('alert').getByText('dropped.txt').waitFor()
  assert.equal(await refusal.count(), 1)
  assert.deepEqual(errors, [])
})

test('a new score with no title, a title too long for a file, or no measures is refused beside its fields', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('button', { name: 'New score' }).click()
  const make = page.getByRole('button', { name: 'Make a score' })
  const refusal = page.getByRole('alert')
  await make.click()
  assert.equal(await refusal.textContent(), 'A score needs a title.')
  await page.getByLabel('Title').fill('a'.repeat(1001))
  await make.click()
  await refusal.getByText('Title too long. At most 1,000 characters.').waitFor()
  await page.getByLabel('Title').fill('')
  await page.keyboard.type('Empty')
  await page.getByLabel('Measures').fill('0')
  await make.click()
  await refusal.getByText('Measures: a whole number, 1 or more.').waitFor()
  assert.equal(await page.getByLabel('Title').inputValue(), 'Empty')
  assert.equal(await page.locator('.library li').count(), 3)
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

// The rows of the open list, each as its words and its keys.
function listed(page: Page): Promise<string[]> {
  return page
    .getByRole('option')
    .evaluateAll((rows) =>
      rows.map((row) => (row.textContent ?? '').replace(/\s+/g, ' ')),
    )
}

test("the question mark lists the keys of the mode it is pressed in, the mode's own first", async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('?')
  await page.getByRole('combobox', { name: 'Keys in View' }).waitFor()
  const viewing = await listed(page)
  assert.deepEqual(viewing.slice(0, 3), [
    'Edit the scoreE',
    'Select this measureM',
    'Every key of this mode?',
  ])
  // Nothing that changes the score has a key while viewing.
  assert.equal(viewing.includes('Delete⌫'), false)
  await page.keyboard.press('Escape')

  await page.keyboard.press('e')
  await page.keyboard.press('n')
  await page.keyboard.press('?')
  await page.getByRole('combobox', { name: 'Keys in Notes' }).waitFor()
  const writing = await listed(page)
  assert.deepEqual(writing.slice(0, 3), ['Note AA', 'Note BB', 'Note CC'])
  assert.equal(writing.includes('Delete⌫'), true)
  assert.equal(writing.includes('Edit the scoreE'), false)
  assert.deepEqual(errors, [])
})

test("the app's name turns to kanji at a click, and stays so", async () => {
  const { page, errors } = await openApp()
  await page.getByRole('button', { name: 'Gakufu' }).click()
  const name = page.getByRole('heading', { level: 1 })
  await name.getByRole('img', { name: '楽譜' }).waitFor()
  assert.equal(await name.getByRole('button').getAttribute('lang'), 'ja')
  // It is a drawing with a size, on a device with no Japanese font too.
  const box = await name.locator('svg path').boundingBox()
  assert.ok(box && box.width > 30 && box.height > 15)
  await page.reload()
  await page.getByRole('heading', { level: 1 }).getByRole('img').waitFor()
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

test('an appearance option is applied at once and kept after a reload', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByRole('radio', { name: 'Teal' }).check()
  await page.getByRole('radio', { name: 'Dark' }).check()
  await page.getByRole('radio', { name: 'Plain' }).check()
  const applied = () =>
    page.evaluate(() => ({
      look: document.documentElement.dataset.look,
      accent: document.documentElement.dataset.accent,
      dark: document.documentElement.hasAttribute('data-dark'),
      // The bars of a phone's browser go with the app's own.
      bars: document.querySelector<HTMLMetaElement>('meta[name=theme-color]')
        ?.content,
    }))
  const chosen = {
    look: 'plain',
    accent: 'teal',
    dark: true,
    bars: '#202226',
  }
  // The look is put on once it is fetched.
  await page.locator(':root[data-look=plain]').waitFor()
  assert.deepEqual(await applied(), chosen)
  await page.reload()
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
  assert.deepEqual(await applied(), chosen)
  assert.deepEqual(errors, [])
})

// Every look, ground, paper, and colour the app can wear, each with what
// is under its line: a pair of colours that are too close to read, or two
// modes whose colours are too close to tell apart. The colours are those
// the stylesheets give, worked out by the browser. The score's sheet is
// dressed for itself, so a mode's cursor is measured there, on a sheet
// dressed as the app is and, in a dark app, on one left light.
function tooClose(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    // Each pair: what it is, the foreground, the ground, with what a
    // translucent ground lies over after a slash, the least ratio, and
    // the looks it is in, when not all.
    const pairs: [string, string, string, number, string[]?][] = [
      ['ink on paper', '--ink', '--paper', 4.5],
      ['ink on the bars', '--ink', '--chrome', 4.5],
      ['ink on the desk', '--ink', '--desk', 4.5],
      ['small print on paper', '--soft', '--paper', 4.5],
      ['small print on the bars', '--soft', '--chrome', 4.5],
      ['small print on the desk', '--soft', '--desk', 4.5],
      ['the colour on paper', '--accent', '--paper', 4.5],
      ['the colour on the bars', '--accent', '--chrome', 4.5],
      ['a problem on paper', '--warn', '--paper', 4.5],
      ['a problem on the bars', '--warn', '--chrome', 4.5],
      ['a problem on the desk', '--warn', '--desk', 4.5],
      ['a field’s edge on paper', '--field-edge', '--paper', 3],
      ['a field’s edge on the bars', '--field-edge', '--chrome', 3],
      ['a field’s edge on the desk', '--field-edge', '--desk', 3],
      ['the focus ring on the desk', '--accent', '--desk', 3],
      ['the focus ring on paper', '--accent', '--paper', 3],
      ['the focus ring on the bars', '--accent', '--chrome', 3],
      // What is pressed or chosen, and the primary button, as each look
      // shows them. The words on them and the focus ring inside them have
      // one colour.
      [
        'what is on the tint',
        '--on-pressed',
        '--accent-soft/--paper',
        4.5,
        ['plain'],
      ],
      [
        'what is on the tint on a bar',
        '--on-pressed',
        '--accent-soft/--chrome',
        4.5,
        ['plain'],
      ],
      [
        'what is printed solid in the colour',
        '--on-pressed',
        '--accent-soft',
        4.5,
        ['label'],
      ],
      ['what is on ink', '--on-pressed', '--ink', 4.5, ['treatise']],
      [
        'what is on the first ink',
        '--on-pressed',
        '--riso-first',
        4.5,
        ['riso'],
      ],
      ['ink on the second ink’s wash', '--ink', '--riso-wash', 4.5, ['riso']],
      [
        'words on the colour',
        '--on-accent',
        '--accent',
        4.5,
        ['label', 'plain'],
      ],
      ['the round label’s print', '--paper', '--label-ground', 4.5, ['label']],
    ]
    const grounds: Record<string, boolean[]> = {
      label: [false, true],
      plain: [false, true],
      treatise: [false, true],
      riso: [false],
    }
    const root = document.documentElement
    const editor = document.querySelector<HTMLElement>('.editor')
    if (!editor) throw new Error('No score is open')
    const sheet = editor.querySelector<HTMLElement>('.page')
    if (!sheet) throw new Error('The score has no sheet')
    const probe = editor.appendChild(document.createElement('div'))
    const onSheet = sheet.appendChild(document.createElement('div'))
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('The browser has no canvas')
    type Colour = [number, number, number, number]
    // A colour as the browser works it out: red, green, blue, and how
    // much of it there is.
    const colour = (variable: string, at = probe): Colour => {
      at.style.color = `var(${variable})`
      context.clearRect(0, 0, 1, 1)
      context.fillStyle = getComputedStyle(at).color
      context.fillRect(0, 0, 1, 1)
      const [red = 0, green = 0, blue = 0, alpha = 0] = context.getImageData(
        0,
        0,
        1,
        1,
      ).data
      return [red, green, blue, alpha / 255]
    }
    const laid = (name: string): Colour => {
      const [top = '', under] = name.split('/')
      const [red, green, blue, alpha] = colour(top)
      if (!under) return [red, green, blue, 1]
      const [r, g, b] = colour(under)
      const mix = (over: number, below: number) =>
        over * alpha + below * (1 - alpha)
      return [mix(red, r), mix(green, g), mix(blue, b), 1]
    }
    const linear = (value: number) =>
      value / 255 <= 0.04045
        ? value / 255 / 12.92
        : ((value / 255 + 0.055) / 1.055) ** 2.4
    const light = ([red, green, blue]: Colour) =>
      0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
    const ratio = (one: Colour, other: Colour) => {
      const [more = 0, less = 0] = [light(one), light(other)].toSorted(
        (a, b) => b - a,
      )
      return (more + 0.05) / (less + 0.05)
    }
    // Where a colour is in Oklab, in which equal distances look equal.
    const oklab = ([red, green, blue]: Colour) => {
      const [r, g, b] = [linear(red), linear(green), linear(blue)]
      const l = Math.cbrt(
        0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b,
      )
      const m = Math.cbrt(
        0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b,
      )
      const s = Math.cbrt(
        0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b,
      )
      return [
        0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
      ]
    }
    const apart = (one: Colour, other: Colour) => {
      const [a, b] = [oklab(one), oklab(other)]
      return Math.hypot(...a.map((value, axis) => value - (b[axis] ?? 0)))
    }
    const found: string[] = []
    for (const [look, darks] of Object.entries(grounds)) {
      for (const dark of darks) {
        for (const paper of ['white', 'cream', 'grey']) {
          for (const accent of [
            ...['vermilion', 'amber', 'teal'],
            ...['blue', 'violet', 'rose'],
          ]) {
            root.dataset.look = look
            root.toggleAttribute('data-dark', dark)
            root.dataset.paper = paper
            root.dataset.accent = accent
            sheet.dataset.look = look
            sheet.dataset.paper = paper
            sheet.dataset.accent = accent
            const worn = `${look}, ${dark ? 'dark' : 'light'}, ${paper}, ${accent}`
            for (const [name, over, under, least, looks] of pairs) {
              if (looks && !looks.includes(look)) continue
              const is = ratio(laid(over), laid(under))
              if (is < least) found.push(`${worn}: ${name} is ${is.toFixed(2)}`)
            }
            // A problem and a notice stand in one place on the status line.
            const fromNotice = apart(colour('--warn'), colour('--accent'))
            if (['treatise', 'riso'].includes(look) && fromNotice < 0.1) {
              found.push(
                `${worn}: a problem and a notice are ${fromNotice.toFixed(3)} apart`,
              )
            }
            const modes = [
              ...['view', 'normal', 'notes', 'fingers'],
              ...['lyrics', 'chords', 'measures'],
            ].map((mode) => {
              editor.dataset.mode = mode
              const block = colour('--mode')
              const word = ratio(colour('--on-accent'), block)
              if (word < 4.5)
                found.push(`${worn}: ${mode}’s word is ${word.toFixed(2)}`)
              for (const darkSheet of dark ? [true, false] : [false]) {
                sheet.toggleAttribute('data-dark', darkSheet)
                const cursor = ratio(
                  colour('--mode', onSheet),
                  colour('--paper', onSheet),
                )
                if (cursor < 3) {
                  const where = darkSheet === dark ? '' : ' on a light score'
                  found.push(
                    `${worn}: ${mode}’s cursor${where} is ${cursor.toFixed(2)}`,
                  )
                }
              }
              return { mode, block }
            })
            for (const [index, one] of modes.entries()) {
              for (const other of modes.slice(index + 1)) {
                const far = apart(one.block, other.block)
                if (far < 0.06) {
                  found.push(
                    `${worn}: ${one.mode} and ${other.mode} are ${far.toFixed(3)} apart`,
                  )
                }
              }
            }
          }
        }
      }
    }
    return found
  })
}

test('in every look, on every ground, paper, and colour, words read and the modes are told apart', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  // Options has a picture of each look, and so every look's stylesheet.
  await page.getByRole('button', { name: 'Options' }).click()
  for (const look of ['label', 'plain', 'treatise', 'riso']) {
    await page.locator(`.miniature[data-look=${look}] .mini-bar`).waitFor()
  }
  assert.deepEqual(await tooClose(page), [])
  assert.deepEqual(errors, [])
})

const LOOKS = ['label', 'plain', 'treatise', 'riso']

// The app with some settings chosen before it opens.
async function openWith(
  settings: Record<string, string>,
  options: BrowserContextOptions = {},
): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext(options)
  const page = await context.newPage()
  await page.addInitScript(
    (chosen) => localStorage.setItem('gakufu.settings', chosen),
    JSON.stringify(settings),
  )
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(server.resolvedUrls?.local[0] ?? '')
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  return { page, errors }
}

// The ring round what the keyboard is on, or round the choice it is on,
// and a colour of the look as the browser works it out.
function ringShown(page: Page, variable: string) {
  return page.evaluate((name) => {
    const focused = document.activeElement
    const ringed = focused?.closest('.pictures > label') ?? focused
    if (!ringed) throw new Error('The keyboard is on nothing')
    const { outlineStyle, outlineWidth, outlineColor } =
      getComputedStyle(ringed)
    // Beside what is ringed, since a box to tick holds nothing.
    const probe = document.createElement('i')
    ringed.after(probe)
    probe.style.color = `var(${name})`
    const { color } = getComputedStyle(probe)
    probe.remove()
    return {
      isDrawn: outlineStyle === 'solid' && outlineWidth === '2px',
      isInColour: outlineColor === color,
    }
  }, variable)
}

// Opens a popover from its button with the keyboard, which is when what the
// keyboard is on has a ring.
async function openWithKeys(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name, exact: true }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('dialog', { name }).waitFor()
  // Its button looks pressed a moment after it is open.
  await page
    .getByRole('button', { name, exact: true, expanded: true })
    .waitFor()
}

test('in every look the keyboard has a ring on each setting of Options, and inside a pressed button', async () => {
  const ring = { isDrawn: true, isInColour: true }
  for (const look of LOOKS) {
    const { page, errors } = await openWith({ look })
    await openSample(page, 'Ode to Joy')
    await openWithKeys(page, 'Options')
    const groups = await page
      .locator('#options fieldset[data-setting] legend')
      .allTextContents()
    assert.ok(groups.includes('Colour') && groups.includes('Music size'))
    for (const group of groups) {
      assert.equal(
        await page.evaluate(
          () => document.activeElement?.closest('fieldset')?.textContent,
        ),
        await page.getByRole('group', { name: group }).textContent(),
      )
      assert.deepEqual(await ringShown(page, '--accent'), ring, group)
      await page.keyboard.press('Tab')
      // Riso's switch stands under the looks.
      if (look === 'riso' && group === 'Look') {
        assert.deepEqual(await ringShown(page, '--accent'), ring, 'the switch')
        await page.keyboard.press('Tab')
      }
    }
    await page.keyboard.press('Escape')
    const pressed = page.getByRole('button', { name: 'View', exact: true })
    await pressed.focus()
    assert.deepEqual(await ringShown(page, '--on-pressed'), ring, look)
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('with forced colours, what is pressed, chosen, and focused differs from what is not', async () => {
  for (const look of LOOKS) {
    const { page, errors } = await openWith(
      { look },
      { forcedColors: 'active', viewport: { width: 1440, height: 900 } },
    )
    await openSample(page, 'Ode to Joy')
    await page.keyboard.press('e')
    const ground = (name: string) =>
      page
        .getByRole('button', { name, exact: true })
        .evaluate((button) => getComputedStyle(button).backgroundColor)
    for (const [on, off] of [
      ['Edit', 'View'],
      ['Normal', 'Notes'],
      ['Voice 1', 'Voice 2'],
    ] as const) {
      assert.notEqual(await ground(on), await ground(off), `${look}: ${on}`)
    }
    await openWithKeys(page, 'Options')
    // The button is told that its popover opened a moment after it shows.
    await page
      .getByRole('button', { name: 'Options', exact: true, expanded: true })
      .waitFor()
    assert.equal(await ground('Options'), await ground('Edit'), look)
    const outlineOf = (selector: string) =>
      page
        .locator(`#options ${selector}`)
        .first()
        .evaluate((one) => {
          const { outlineStyle, outlineWidth } = getComputedStyle(one)
          return outlineStyle === 'solid' ? outlineWidth : '0px'
        })
    for (const setting of ['look', 'accent', 'scoreSize', 'density']) {
      const choice = `[data-setting=${setting}] input`
      assert.equal(await outlineOf(`${choice}:checked + .name + *`), '3px')
      assert.notEqual(
        await outlineOf(`${choice}:not(:checked) + .name + *`),
        '3px',
      )
    }
    assert.equal(await outlineOf('label:has(input:focus-visible)'), '3px')
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('with forced colours and a theme chosen against the system’s, the score’s title is in the look’s ink and a fingering is drawn on the look’s ground', async () => {
  for (const look of LOOKS) {
    const { page, errors } = await openWith(
      { look, theme: 'light' },
      { forcedColors: 'active', colorScheme: 'dark' },
    )
    await openSample(page, 'Ode to Joy')
    await page.keyboard.press('e')
    await page.keyboard.press('p')
    await page.locator('.side svg').first().waitFor()
    const shown = await page.evaluate(() => {
      const sheet = document.querySelector('.page')
      const title = document.querySelector('.heading h2')
      const drawing = document.querySelector('.side svg')
      if (!sheet || !title || !drawing) throw new Error('No score is open')
      // The sheet keeps the look's colours, so a colour of the look is
      // worked out there as the look gives it.
      const probe = sheet.appendChild(document.createElement('i'))
      const ofTheLook = (name: string) => {
        probe.style.color = `var(${name})`
        return getComputedStyle(probe).color
      }
      const colours = {
        titleIsInInk: getComputedStyle(title).color === ofTheLook('--ink'),
        drawingIsOnChrome:
          getComputedStyle(drawing).backgroundColor === ofTheLook('--chrome'),
      }
      probe.remove()
      return colours
    })
    assert.deepEqual(
      shown,
      { titleIsInInk: true, drawingIsOnChrome: true },
      look,
    )
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('in every look a lyric is typed on paper, in a box edged in the colour of the mode', async () => {
  for (const look of LOOKS) {
    const { page, errors } = await openWith({ look })
    await openSample(page, 'Ode to Joy')
    await page.keyboard.press('e')
    await page.keyboard.press('w')
    await page.getByLabel('Lyric, verse 1').waitFor()
    const { ground, paper, edge, mode } = await page.evaluate(() => {
      const box = document.querySelector('.text-entry')
      const sheet = document.querySelector('.page')
      const word = document.querySelector('.status .mode')
      if (!box || !sheet || !word) throw new Error('Nothing is typed in')
      return {
        ground: getComputedStyle(box).backgroundColor,
        paper: getComputedStyle(sheet).backgroundColor,
        edge: getComputedStyle(box).borderTopColor,
        mode: getComputedStyle(word).backgroundColor,
      }
    })
    assert.deepEqual([ground, edge], [paper, mode], look)
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('in every look what is said on the status line is a sentence in ordinary letters, and a title is as it was typed', async () => {
  for (const look of LOOKS) {
    const { page, errors } = await openWith({ look })
    await openSample(page, 'Ode to Joy')
    await page.keyboard.press('ArrowUp')
    const notice = page.locator('.status .notice')
    // The text as it is drawn, with its capitals.
    assert.equal(await notice.innerText(), 'Viewing. E to edit.')
    assert.deepEqual(
      await notice.evaluate((said) => {
        const page = document.documentElement
        const [own, all] = [getComputedStyle(said), getComputedStyle(page)]
        return [own.fontSize, own.fontFamily, own.letterSpacing].map(
          (value, index) =>
            value === [all.fontSize, all.fontFamily, all.letterSpacing][index],
        )
      }),
      [true, true, true],
    )
    await openFrom(page, 'This score')
    assert.match(
      await page.locator('#this-score p.detail').innerText(),
      /^Ode to Joy · Ludwig van Beethoven · 16 measures$/i,
    )
    assert.equal(
      await page.locator('#this-score .typed').innerText(),
      'Ode to Joy · Ludwig van Beethoven',
    )
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('in Riso a press moves the buttons printed out of register, and no tool of a bar nor a dimmed one', async () => {
  const { page, errors } = await openWith(
    { look: 'riso' },
    { viewport: { width: 1440, height: 900 } },
  )
  // How far a button has moved while it is held down.
  const moved = async (button: Locator) => {
    await button.hover({ force: true })
    await page.mouse.down()
    const translate = await button.evaluate(
      (held) => getComputedStyle(held).translate,
    )
    await page.mouse.move(0, 0)
    await page.mouse.up()
    return translate !== 'none'
  }
  const named = (name: string) =>
    page.getByRole('button', { name, exact: true })
  assert.equal(await moved(named('Open a file')), true)
  await named('More for Ode to Joy').click()
  assert.equal(await moved(page.getByRole('menuitem').first()), false)
  await page.keyboard.press('Escape')
  await openSample(page, 'Ode to Joy')
  assert.equal(await moved(named('View')), false)
  assert.equal(await moved(named('Commands')), false)
  await openFrom(page, 'This score')
  assert.equal(await moved(named('Export MIDI')), true)
  // Dimmed while viewing.
  assert.equal(await moved(named('Change to guitar')), false)
  assert.deepEqual(errors, [])
})

test('a look that cannot be fetched is said, with the app in the first look, light or dark as chosen', async () => {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.addInitScript(() =>
    localStorage.setItem(
      'gakufu.settings',
      JSON.stringify({ look: 'treatise', theme: 'dark' }),
    ),
  )
  await page.route('**/looks/treatise.css*', (route) => route.abort())
  await page.goto(server.resolvedUrls?.local[0] ?? '')
  await page
    .getByRole('status')
    .getByText('The Treatise look didn’t load.')
    .waitFor()
  assert.deepEqual(
    await page.evaluate(() => ({ ...document.documentElement.dataset })),
    {
      look: 'label',
      dark: '',
      accent: 'vermilion',
      paper: 'white',
      density: 'roomy',
    },
  )
})

test('a font that never arrives does not keep the app from opening', async () => {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.addInitScript(() =>
    localStorage.setItem('gakufu.settings', '{"look":"treatise"}'),
  )
  // The font itself, and not the module that says where it is.
  await page.route(/jost-latin-[^?]*\.woff2$/, () => undefined)
  await page.goto(server.resolvedUrls?.local[0] ?? '', {
    waitUntil: 'commit',
  })
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  await page.locator(':root[data-look=treatise]').waitFor()
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

test('the round label covers nothing and makes no page wider, from a tablet up, in every look that has one', async () => {
  for (const look of ['label', 'treatise', 'riso']) {
    const { page, errors } = await openWith({ look })
    for (const width of [600, 768, 1024, 1180, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.deepEqual(
        await page.evaluate(() => {
          const label = document.querySelector('.library > .sticker')
          if (!label?.checkVisibility()) throw new Error('There is no label')
          const box = label.getBoundingClientRect()
          const others = document.querySelectorAll(
            '.library > header > *, .library .rows > li, .at-risk',
          )
          return {
            covers: [...others].filter((other) => {
              const { left, right, top, bottom } = other.getBoundingClientRect()
              return (
                left < box.right &&
                right > box.left &&
                top < box.bottom &&
                bottom > box.top
              )
            }).length,
            isWhole:
              box.left >= 0 &&
              box.right <= document.documentElement.clientWidth,
            slides:
              document.documentElement.scrollWidth >
              document.documentElement.clientWidth,
          }
        }),
        { covers: 0, isWhole: true, slides: false },
        `${look} at ${width}`,
      )
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
})

// The rows of the library's header: what stands in each, from the left, and
// where, with whether any two things in a row touch or the page slides.
function headerRows(page: Page) {
  return page.evaluate(() => {
    const rows = new Map<number, { name: string; box: DOMRect }[]>()
    for (const child of document.querySelectorAll<HTMLElement>(
      '.library > header > :not([hidden], .bring-in), ' +
        '.library .bring-in > :not([hidden])',
    )) {
      const box = child.getBoundingClientRect()
      const row = Math.round(box.top + box.height / 2)
      const name =
        child instanceof HTMLInputElement
          ? child.placeholder
          : child.textContent
      rows.set(row, [...(rows.get(row) ?? []), { name, box }])
    }
    const inOrder = [...rows.entries()]
      .toSorted(([one], [other]) => one - other)
      .map(([, row]) => row.toSorted((one, other) => one.box.x - other.box.x))
    return {
      rows: inOrder.map((row) => row.map(({ name }) => name)),
      places: inOrder.flat().map(({ box }) => [box.x, box.y, box.width]),
      touching: inOrder.some((row) =>
        row.some(
          ({ box }, index) =>
            (row[index + 1]?.box.left ?? Infinity) < box.right + 1,
        ),
      ),
      slides:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    }
  })
}

test('the top of the library is one row on a wide window, two on a tablet, and three on a phone, nothing in it touches, and it stays put when the name is turned to kanji, in every look', async () => {
  const wide = [
    [
      ...['Gakufu', 'Search', 'New score', 'Open a file', '?'],
      ...['Import PDF', 'Paste a tab', 'Options', 'Help'],
    ],
  ]
  const broughtIn = ['Open a file', '?', 'Import PDF', 'Paste a tab']
  const tablet = [
    ['Gakufu', 'Search', 'New score', 'Options', 'Help'],
    broughtIn,
  ]
  const phone = [
    ['Gakufu', 'New score', 'Options'],
    ['Search', 'Help'],
  ]
  for (const look of LOOKS) {
    const { page, errors } = await openWith({ look })
    await page.locator(`:root[data-look=${look}]`).waitFor()
    await page.evaluate(() => document.fonts.ready)
    for (const width of [320, 390, 521, 768, 820, 821, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      const worn = `${look} at ${width}`
      const latin = await headerRows(page)
      if (width > 820) assert.deepEqual(latin.rows, wide, worn)
      else if (width > 520) assert.deepEqual(latin.rows, tablet, worn)
      else {
        assert.deepEqual(latin.rows.slice(0, 2), phone, worn)
        assert.deepEqual(latin.rows.slice(2).flat(), broughtIn, worn)
      }
      assert.deepEqual(
        { touching: latin.touching, slides: latin.slides },
        { touching: false, slides: false },
        worn,
      )
      await page.getByRole('button', { name: 'Gakufu' }).click()
      const kanji = await headerRows(page)
      assert.deepEqual(kanji.places, latin.places, worn)
      await page.getByRole('button', { name: '楽譜' }).click()
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
})

// The words in sight that are set under 11 pixels, but for the round label's
// first lines, which say again what the library shows, and drawings.
function tooSmall(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('body *')].flatMap((element) => {
      const words = [...element.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent?.trim())
        .join('')
      const size = Number.parseFloat(getComputedStyle(element).fontSize)
      const isRead = !element.closest('svg, .sticker span')
      return words && isRead && element.checkVisibility() && size < 11
        ? [`${words} at ${size}`]
        : []
    }),
  )
}

test('no words are set under 11 pixels in any look, on a laptop, a tablet, or a phone', async () => {
  for (const look of LOOKS) {
    for (const density of ['roomy', 'compact']) {
      const { page, errors } = await openWith({ look, density })
      await page.locator(`:root[data-look=${look}]`).waitFor()
      const isLargeEnough = async (where: string) => {
        for (const width of [1440, 1280, 1180, 768, 390]) {
          await page.setViewportSize({ width, height: 900 })
          assert.deepEqual(await tooSmall(page), [], `${look}, ${where}`)
        }
      }
      await isLargeEnough('the library')
      await openSample(page, 'Ode to Joy')
      await page.keyboard.press('e')
      await isLargeEnough('the editor')
      assert.deepEqual(errors, [])
      await page.close()
    }
  }
})

test('a “?” in a panel opens Help over it, and the panel is there with what was typed when Help closes', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('button', { name: 'Paste a tab' }).click()
  const tab = page.getByLabel('Tab or chord sheet')
  await tab.fill('Am  C  G')
  await page.getByRole('button', { name: 'Help: Pasting a tab' }).click()
  const help = page.getByRole('dialog', { name: 'Help' })
  await help.getByText('A tab is a line of dashes').waitFor()
  await page.keyboard.press('Escape')
  await help.waitFor({ state: 'hidden' })
  assert.equal(await tab.isVisible(), true)
  assert.equal(await tab.inputValue(), 'Am  C  G')
  await page.keyboard.press('Escape')
  await tab.waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
})

test('Help opened by its own button opens at the top, whatever a “?” asked before', async () => {
  const { page, errors } = await openApp()
  const opener = page.getByRole('button', { name: 'Help', exact: true })
  const files = page.getByRole('button', { name: 'Help: Files that open' })
  const entry = page.locator('#help-files')
  await files.click()
  assert.equal(await entry.getAttribute('open'), '')
  // The same button closes it, and asks for nothing.
  await files.click()
  await entry.waitFor({ state: 'hidden' })
  await opener.click()
  await entry.waitFor()
  assert.equal(await entry.getAttribute('open'), null)
  assert.deepEqual(errors, [])
})

test('the search in Help shows the entries of how things work that have its words, open', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  await page.getByLabel('Search Help').fill('headphones')
  await page.getByText('Wear headphones for the click').waitFor()
  assert.equal(await page.getByText('Nothing here has those words.').count(), 0)
  await page.getByLabel('Search Help').fill('hemi zither')
  await page.getByText('Nothing here has those words.').waitFor()
  assert.deepEqual(errors, [])
})

test('the typed line has a “?” by what it takes, until what is typed can be run', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press(':')
  const more = page.getByRole('button', { name: 'Help: The typed line' })
  await more.waitFor()
  await page.keyboard.type('key G')
  await more.waitFor({ state: 'detached' })
  for (let typed = 0; typed < 5; typed += 1) {
    await page.keyboard.press('Backspace')
  }
  await more.click()
  await page.getByText('Fingers for a chord: one for each note').waitFor()
  assert.deepEqual(errors, [])
})

test('“This score” names the choice of a recorder once', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Jingle Bells')
  await page.keyboard.press('e')
  await page.getByRole('button', { name: 'This score' }).click()
  const panel = page.getByRole('dialog', { name: 'This score' })
  await panel
    .getByRole('button', { name: 'Set Recorder', exact: true })
    .waitFor()
  // The words beside its field, and not the instrument's own button.
  assert.equal(
    await panel
      .locator('legend, .field > span')
      .getByText(/^Recorder$/)
      .count(),
    1,
  )
  assert.deepEqual(errors, [])
})

test('a look with a ground of its own offers no choice of light or dark, and is light on a dark system', async () => {
  const context = await browser.newContext({ colorScheme: 'dark' })
  const page = await context.newPage()
  await page.goto(server.resolvedUrls?.local[0] ?? '')
  await page.getByRole('button', { name: 'Options' }).click()
  const theme = page.getByRole('group', { name: 'Light or dark' })
  await theme.waitFor()
  await page.getByRole('radio', { name: 'Riso' }).check()
  await theme.waitFor({ state: 'detached' })
  await page.locator(':root[data-look=riso]').waitFor()
  assert.equal(
    await page.evaluate(() =>
      document.documentElement.hasAttribute('data-dark'),
    ),
    false,
  )
  await page.getByRole('radio', { name: 'Treatise' }).check()
  await theme.waitFor()
  await page.locator(':root[data-dark]').waitFor()
})

test('Riso has a switch for its simpler print, which is kept, and no other look has one', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('button', { name: 'Options' }).click()
  const simpler = page.getByRole('checkbox', { name: 'Simpler print' })
  assert.equal(await simpler.count(), 0)
  await page.getByRole('radio', { name: 'Riso' }).check()
  await page.locator(':root[data-look=riso]').waitFor()
  // What the page wears, and whether the screen of dots is printed.
  const printed = () =>
    page.evaluate(() => ({
      print: document.documentElement.dataset.riso,
      screen: getComputedStyle(document.body, '::before').content !== 'none',
    }))
  assert.equal(await simpler.isChecked(), false)
  assert.deepEqual(await printed(), { print: 'full', screen: true })
  await simpler.check()
  assert.deepEqual(await printed(), { print: 'simple', screen: false })
  await page.reload()
  await page.locator(':root[data-look=riso]').waitFor()
  assert.deepEqual(await printed(), { print: 'simple', screen: false })
  await page.getByRole('button', { name: 'Options' }).click()
  assert.equal(await simpler.isChecked(), true)
  await page.getByRole('radio', { name: 'Label' }).check()
  await page.locator(':root[data-look=label]').waitFor()
  assert.equal(await simpler.count(), 0)
  assert.deepEqual(errors, [])
})

test('settings kept before Riso had a simpler print load with the whole of it', async () => {
  const { page, errors } = await openWith({ look: 'riso', accent: 'teal' })
  await page.locator(':root[data-look=riso]').waitFor()
  assert.deepEqual(
    await page.evaluate(() => ({ ...document.documentElement.dataset })),
    {
      look: 'riso',
      riso: 'full',
      accent: 'teal',
      paper: 'white',
      density: 'roomy',
    },
  )
  assert.deepEqual(errors, [])
})

test('when the system goes dark while the page is open, the page and the pictures of Options follow it', async () => {
  const context = await browser.newContext({ colorScheme: 'light' })
  const page = await context.newPage()
  await page.goto(server.resolvedUrls?.local[0] ?? '')
  await page.getByRole('button', { name: 'Options' }).click()
  const picture = page.locator('.miniature[data-look=label]')
  await picture.locator('.mini-bar').waitFor()
  const dark = async () => ({
    page: await page.locator(':root[data-dark]').count(),
    picture: await picture.and(page.locator('[data-dark]')).count(),
  })
  assert.deepEqual(await dark(), { page: 0, picture: 0 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.locator(':root[data-dark]').waitFor()
  assert.deepEqual(await dark(), { page: 1, picture: 1 })
  await context.close()
})

test('a theme chosen against the system’s stays when the system’s scheme changes, and after a reload', async () => {
  const context = await browser.newContext({ colorScheme: 'dark' })
  const page = await context.newPage()
  await page.goto(server.resolvedUrls?.local[0] ?? '')
  await page.locator(':root[data-dark]').waitFor()
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByRole('radio', { name: 'Light', exact: true }).check()
  const shown = () =>
    page.evaluate(() => ({
      dark: document.documentElement.hasAttribute('data-dark'),
      scheme: document.documentElement.style.colorScheme,
    }))
  const light = { dark: false, scheme: 'light' }
  assert.deepEqual(await shown(), light)
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    assert.deepEqual(await shown(), light, colorScheme)
  }
  await page.reload()
  await page.locator(':root[data-look]').waitFor()
  assert.deepEqual(await shown(), light)
  await context.close()
})

// The score's sheet and the desk it lies on, as the browser draws them: the
// drawn music is turned over on a dark sheet, and the line that follows the
// sound has the colour.
function sheetShown(page: Page) {
  return page.evaluate(() => {
    const styleOf = (selector: string) => {
      const element = document.querySelector(selector)
      if (!element) throw new Error(`The page has no ${selector}`)
      return getComputedStyle(element)
    }
    return {
      desk: styleOf('body').backgroundColor,
      paper: styleOf('.page').backgroundColor,
      title: styleOf('.heading h2').color,
      music: styleOf('.systems svg').filter,
      playhead: styleOf('.playhead').borderLeftColor,
    }
  })
}

test('a dark theme leaves the score on its light paper where Options says so, with the app dark around it, and the choice is kept', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByRole('radio', { name: 'Dark', exact: true }).check()
  assert.deepEqual(await sheetShown(page), {
    desk: 'rgb(9, 9, 9)',
    paper: 'rgb(22, 21, 20)',
    title: 'rgb(235, 232, 225)',
    music: 'invert(1) hue-rotate(180deg)',
    playhead: 'rgb(229, 98, 61)',
  })
  const choice = page.getByRole('group', { name: 'Score when dark' })
  assert.equal(await choice.getByLabel('As the app').isChecked(), true)
  await choice.getByLabel('On its paper').check()
  const light = {
    desk: 'rgb(9, 9, 9)',
    paper: 'rgb(246, 244, 238)',
    title: 'rgb(21, 21, 20)',
    music: 'none',
    playhead: 'rgb(168, 58, 34)',
  }
  assert.deepEqual(await sheetShown(page), light)
  // The paper chosen is the score's, and its picture shows it.
  await page.getByRole('radio', { name: 'Cream' }).check()
  const cream = { ...light, paper: 'rgb(241, 230, 204)' }
  assert.deepEqual(await sheetShown(page), cream)
  assert.equal(
    await page
      .locator('[data-setting=paper] input:checked ~ .sheet-of')
      .evaluate((sheet) => getComputedStyle(sheet).backgroundColor),
    'rgb(241, 230, 204)',
  )
  // A light theme has nothing to leave light.
  await page.getByRole('radio', { name: 'Light', exact: true }).check()
  assert.equal(await choice.count(), 0)
  await page.getByRole('radio', { name: 'Dark', exact: true }).check()
  assert.equal(await choice.getByLabel('On its paper').isChecked(), true)
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  assert.deepEqual(await sheetShown(page), cream)
  assert.deepEqual(errors, [])
})

test('a score left light is on the look’s own light paper in every look with a dark page, under a dark system, forced colours, and in print', async () => {
  const sheets = {
    label: {
      desk: 'rgb(9, 9, 9)',
      paper: 'rgb(241, 230, 204)',
      title: 'rgb(21, 21, 20)',
      music: 'none',
      playhead: 'rgb(168, 58, 34)',
    },
    plain: {
      desk: 'rgb(16, 17, 19)',
      paper: 'rgb(251, 245, 230)',
      title: 'rgb(27, 27, 26)',
      music: 'none',
      playhead: 'rgb(168, 58, 34)',
    },
    treatise: {
      desk: 'rgb(20, 18, 13)',
      paper: 'rgb(244, 237, 218)',
      title: 'rgb(17, 17, 16)',
      music: 'none',
      playhead: 'rgb(168, 58, 34)',
    },
  }
  for (const [look, sheet] of Object.entries(sheets)) {
    for (const forcedColors of ['none', 'active'] as const) {
      // The theme is the system's, which is dark.
      const { page, errors } = await openWith(
        { look, darkScore: 'light', paper: 'cream' },
        { colorScheme: 'dark', forcedColors },
      )
      await openSample(page, 'Ode to Joy')
      const shown = await sheetShown(page)
      // With forced colours the ground around the sheet is the browser's.
      assert.deepEqual(
        forcedColors === 'active' ? { ...shown, desk: sheet.desk } : shown,
        sheet,
        `${look}, forced colours ${forcedColors}`,
      )
      await page.emulateMedia({ media: 'print' })
      assert.equal((await sheetShown(page)).paper, 'rgb(255, 255, 255)', look)
      assert.deepEqual(errors, [])
      await page.context().close()
    }
  }
})

test('a score is printed as ink on white paper in every look', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const look of ['Label', 'Plain', 'Treatise', 'Riso']) {
    await page.getByRole('button', { name: 'Options' }).click()
    await page.getByRole('radio', { name: look }).check()
    await page.getByRole('radio', { name: 'Cream' }).check()
    await page.keyboard.press('Escape')
    await page.emulateMedia({ media: 'print' })
    assert.deepEqual(
      await page.evaluate(() => {
        const sheet = document.querySelector('.page')
        if (!sheet) throw new Error('The page has no paper')
        const paper = getComputedStyle(sheet)
        const body = getComputedStyle(document.body)
        return {
          paper: paper.backgroundColor,
          shadow: paper.boxShadow,
          ground: `${body.backgroundColor} ${body.backgroundImage}`,
          bars: [...document.querySelectorAll('.bar, .status')].filter((bar) =>
            bar.checkVisibility(),
          ).length,
        }
      }),
      {
        paper: 'rgb(255, 255, 255)',
        shadow: 'none',
        ground: 'rgb(255, 255, 255) none',
        bars: 0,
      },
      look,
    )
    await page.emulateMedia({ media: 'screen' })
  }
  assert.deepEqual(errors, [])
})

test('the menu of an open score offers what its menu in the library does, but Delete, and Options is the app’s alone', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: 'More for Ode to Joy' }).click()
  const inLibrary = await page.getByRole('menuitem').allTextContents()
  assert.deepEqual(inLibrary, [
    'Change to recorder',
    'Change to guitar',
    'Share a link',
    'Save a copy',
    'Export MusicXML',
    'Export MIDI',
    'Export PDF',
    'Delete',
  ])
  await page.keyboard.press('Escape')
  await openSample(page, 'Ode to Joy')
  await openFrom(page, 'This score')
  const menu = page.getByRole('dialog', { name: 'This score' })
  // Sharing, saving, and exporting come first here, and the instrument after.
  assert.deepEqual(await menu.locator('.actions button').allTextContents(), [
    'Share a link',
    'Save a copy',
    'Export MusicXML',
    'Export MIDI',
    'Export PDF',
    'Change to recorder',
    'Change to guitar',
  ])
  await menu
    .getByText('Ode to Joy · Ludwig van Beethoven · 16 measures')
    .waitFor()
  // While viewing, a change is refused, and the menu says so itself. A
  // dimmed tool is still pressed, to be told why.
  await menu
    .getByRole('button', { name: 'Change to guitar' })
    .click({ force: true })
  await menu
    .getByRole('status')
    .getByText(/E to edit/)
    .waitFor()
  await page.keyboard.press('Escape')
  await page.keyboard.press('e')
  await openFrom(page, 'This score')
  await menu.getByRole('button', { name: 'Change to recorder' }).click()
  await menu.getByText(/The lower staff is in use/).waitFor()
  // The app's own options open from the bar, where it has room for their
  // button, and have nothing of the score in them.
  assert.equal(await menu.getByRole('button', { name: 'Options' }).count(), 0)
  await openFrom(page, 'Options')
  assert.deepEqual(await popoversOpen(page), [
    { name: 'Options', isUnder: true },
  ])
  const options = page.getByRole('dialog', { name: 'Options' })
  assert.equal(await options.getByText('Guitar tablature').count(), 0)
  assert.equal(await options.locator('.sounds').count(), 0)
  assert.deepEqual(await options.locator('legend').allTextContents(), [
    'Look',
    'Light or dark',
    'Score when dark',
    'Colour',
    'Paper',
    'Music size',
    'Buttons',
    'Shown',
    'Keys being tried',
  ])
  assert.deepEqual(errors, [])
})

test('a press on the build opens what changed, and Escape gives the keyboard back', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1440, height: 900 })
  const pressing = page.getByRole('button', { name: 'Pressing dev' })
  await pressing.focus()
  await page.keyboard.press('Enter')
  const changes = page.getByRole('dialog', { name: 'What changed' })
  await changes.getByText('This is build dev.').waitFor()
  await changes.getByRole('heading', { name: 'On a phone' }).waitFor()
  await page.keyboard.press('Escape')
  await changes.waitFor({ state: 'hidden' })
  assert.equal(
    await pressing.evaluate((label) => label === document.activeElement),
    true,
  )
  // From the foot of Options it opens in its place, and closed it gives the
  // keyboard to the button of Options.
  await page.getByRole('button', { name: 'Options' }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'build dev' }).focus()
  await page.keyboard.press('Enter')
  await changes.getByRole('heading', { name: 'Unreleased' }).waitFor()
  assert.deepEqual(
    (await popoversOpen(page)).map(({ name }) => name),
    ['What changed'],
  )
  const [stands, options] = await Promise.all([
    changes.boundingBox(),
    page.getByRole('button', { name: 'Options' }).boundingBox(),
  ])
  assert.ok(stands && options)
  assert.ok(Math.abs(stands.x + stands.width - options.x - options.width) < 1)
  await page.keyboard.press('Escape')
  await changes.waitFor({ state: 'hidden' })
  assert.equal(await focusedName(page), 'Options')
  assert.deepEqual(errors, [])
})

test('a button turned on looks turned on with the pointer still over it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const ground = (name: string) =>
    page
      .getByRole('button', { name })
      .evaluate((button) => getComputedStyle(button).backgroundColor)
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByRole('button', { name: 'Notes', exact: true }).click()
  // It has the mode's colour, as the mode's block on the status line has.
  const block = page.locator('.status .mode')
  assert.equal(
    await ground('Notes'),
    await block.evaluate((word) => getComputedStyle(word).backgroundColor),
  )
  assert.deepEqual(errors, [])
})

test('a guitar score shows its notes on the neck, and its tablature can be hidden', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Study in A minor')
  const neck = page.getByRole('img', { name: /^Fretboard/ })
  assert.equal(
    await neck.getAttribute('aria-label'),
    'Fretboard: string 5 fret 0',
  )
  await page.keyboard.press('ArrowRight')
  assert.equal(
    await neck.getAttribute('aria-label'),
    'Fretboard: string 4 fret 2',
  )
  const stavesWithTab = await page.locator('.systems svg').first().innerHTML()
  await page.getByRole('button', { name: 'This score' }).click()
  await page.getByLabel('Guitar tablature').uncheck()
  await page.waitForTimeout(200)
  const stavesWithout = await page.locator('.systems svg').first().innerHTML()
  // The first system is drawn again without its tablature staff.
  assert.ok(stavesWithout.length < stavesWithTab.length * 0.8)
  // Its word on the typed line brings the tablature back.
  await page.keyboard.press('Escape')
  for (const key of ['e', ':']) await page.keyboard.press(key)
  await page.keyboard.type('tab')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(200)
  const stavesAgain = await page.locator('.systems svg').first().innerHTML()
  assert.equal(stavesAgain.length, stavesWithTab.length)
  assert.deepEqual(errors, [])
})

test('each row under the staff is switched on from “This score” and kept after a reload', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const rows = [
    ['Guitar tablature', '.vf-tabnote'],
    ['Recorder fingerings', '.vf-fingering'],
    ['Note names', '.vf-note-name'],
  ] as const
  const drawn = (kind: string) =>
    page.locator(`.systems svg >> nth=0 >> ${kind}`).first()
  await page.getByRole('button', { name: 'This score' }).click()
  for (const [label, kind] of rows) {
    assert.equal(await page.locator(kind).count(), 0)
    await page.getByLabel(label).check()
    await drawn(kind).waitFor({ state: 'attached' })
  }
  await savedScore(page, 'Ode to Joy')
  await page.reload()
  await page.getByRole('button', { name: 'This score' }).click()
  for (const [label, kind] of rows) {
    await drawn(kind).waitFor({ state: 'attached' })
    assert.equal(await page.getByLabel(label).isChecked(), true)
  }
  assert.deepEqual(errors, [])
})

test('a click on the neck while editing moves the selected note along its string', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Study in A minor')
  await page.keyboard.press('e')
  const neck = page.getByRole('img', { name: /^Fretboard/ })
  await neck.locator('rect.pick:has(title:text-is("String 5, fret 3"))').click()
  assert.equal(
    await neck.getAttribute('aria-label'),
    'Fretboard: string 5 fret 3',
  )
  const score = await savedScore(page, 'Study in A minor')
  assert.deepEqual(firstVoice(score, 0)?.[0]?.notes, [
    { step: 'C', alter: 0, octave: 3, string: 5, fret: 3 },
  ])
  assert.equal(firstVoice(score, 0)?.[0]?.duration.base, 'eighth')
  assert.deepEqual(errors, [])
})

// The mode's word and the colour of its block, and what marks the cursor
// on the page: the kinds of marks laid over the music, and the colour the
// first of a kind is drawn in.
function modeShown(page: Page, mark: string, paint: string) {
  return page.evaluate(
    (read) => {
      const block = document.querySelector('.status .mode')
      const marks = [...document.querySelectorAll('.overlay > div')]
      const cursor = document.querySelector(`.music ${read.mark}`)
      if (!block || !cursor) throw new Error(`The page has no ${read.mark}`)
      return {
        word: block.textContent ?? '',
        block: getComputedStyle(block).backgroundColor,
        marks: [...new Set(marks.map(({ className }) => className))],
        cursor: getComputedStyle(cursor).getPropertyValue(read.paint),
      }
    },
    { mark, paint },
  )
}

test("each mode's word is on the status line in its colour, and the cursor has that colour and a shape of its own", async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const shown: Awaited<ReturnType<typeof modeShown>>[] = []
  const enter = async (keys: string[], mark: string, paint: string) => {
    for (const key of keys) await page.keyboard.press(key)
    shown.push(await modeShown(page, mark, paint))
  }
  await enter([], '.selected', 'outline-color')
  await enter(['e'], '.selected', 'background-color')
  await enter(['n'], '.cursor', 'border-left-color')
  await enter(['#'], '.slot', 'border-top-color')
  await enter(['m'], '.measure', 'outline-color')
  await enter(['Escape', 'w'], '.text-entry', 'border-top-color')
  await enter(['Escape', 'q'], '.text-entry', 'border-top-color')
  assert.deepEqual(
    shown.map(({ word, marks }) => [word, marks.join()]),
    [
      ['View', 'selected'],
      ['Normal', 'selected'],
      ['Notes', 'selected,cursor'],
      ['Fingers', 'selected,slot'],
      ['Measures', 'measure'],
      ['Lyrics', 'selected'],
      ['Chords', 'selected'],
    ],
  )
  // View is grey and Normal the accent; the others are the accent turned.
  const [view, normal, ...turned] = shown
  assert.equal(view?.block, 'rgb(90, 88, 79)')
  assert.equal(view?.cursor, 'rgb(90, 88, 79)')
  assert.equal(normal?.block, 'rgb(168, 58, 34)')
  // The same colour, as a tint over the note.
  assert.equal(normal?.cursor, 'color(srgb 0.658824 0.227451 0.133333 / 0.16)')
  for (const mode of turned) assert.equal(mode.cursor, mode.block, mode.word)
  assert.equal(new Set(shown.map(({ block }) => block)).size, 7)
  assert.deepEqual(errors, [])
})

test('five notes are fingered with five keys, and the numbers are drawn over the right hand', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', '#', '3', '3', '4', '5', '5']) {
    await page.keyboard.press(key)
  }
  const drawn = await page.evaluate(() => {
    const system = document.querySelector('.systems svg')
    const block = document.querySelector('.status .mode')
    if (!system || !block) throw new Error('The page has no score')
    const numbers = [
      ...system.querySelectorAll<SVGTextElement>('.vf-finger text'),
    ]
    const heads = [
      ...system.querySelectorAll<SVGTextElement>('.vf-notehead text'),
    ]
    const [line] = system.querySelectorAll('.vf-stave path')
    const top = Number(line?.getAttribute('d')?.split(/[ L]/)[1])
    // The middle of what a text takes of its line. The middle of its box
    // is another place in Firefox, whose box is as wide as the ink.
    const middle = (text: SVGTextElement) =>
      Number(text.getAttribute('x')) + text.getComputedTextLength() / 2
    return {
      numbers: numbers.map((number) => number.textContent),
      // From the line's upper edge, in whole pixels.
      over: numbers.map((number) =>
        Math.floor(top - Number(number.getAttribute('y'))),
      ),
      // Whether each number's middle is within a pixel of a head's.
      overHead: numbers.map((number) =>
        heads.some((head) => Math.abs(middle(head) - middle(number)) <= 1),
      ),
      fill: numbers.map((number) => getComputedStyle(number).fill),
      block: getComputedStyle(block).backgroundColor,
    }
  })
  assert.deepEqual(drawn.numbers, ['3', '3', '4', '5', '5'])
  // Half a space clear of the staff, or of a stem that reaches out of it,
  // as the stems of the two Gs do.
  assert.deepEqual(drawn.over, [5, 5, 5, 10, 10])
  assert.deepEqual(drawn.overHead, [true, true, true, true, true])
  // Every number is in the mode's colour while the mode is on.
  assert.deepEqual(
    drawn.fill,
    Array.from({ length: 5 }, () => drawn.block),
  )
  assert.equal(
    await page.locator('.status .mode-detail').textContent(),
    'right hand, above',
  )
  await page.keyboard.press('Escape')
  assert.equal(
    await page
      .locator('.systems .vf-finger text')
      .first()
      .evaluate((number) => getComputedStyle(number).fill),
    'rgb(0, 0, 0)',
  )
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    [...(firstVoice(score, 0) ?? []), ...(firstVoice(score, 1) ?? [])].map(
      (event) => event.notes[0]?.finger,
    ),
    [3, 3, 4, 5, 5, undefined, undefined, undefined],
  )
  assert.deepEqual(errors, [])
})

test('a chord shows where its next number goes, clear of the ones it has', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'j', '#', '5']) await page.keyboard.press(key)
  const slot = await page.locator('.overlay .slot').boundingBox()
  const number = await page.locator('.systems .vf-finger text').boundingBox()
  assert.ok(slot && number)
  // The left hand's numbers stand under the staff.
  assert.ok(slot.y > number.y + number.height / 2)
  await page.keyboard.press('3')
  await page.keyboard.press('1')
  assert.equal(await page.locator('.systems .vf-finger text').count(), 3)
  assert.deepEqual(errors, [])
})

test('a guitar note with a fretting finger is marked no wider than its head and its stem', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Study in A minor')
  for (const key of ['e', '#', '0', 'h']) await page.keyboard.press(key)
  const mark = await page.locator('.overlay .selected').boundingBox()
  assert.ok(mark)
  assert.ok(mark.width < 40, `the mark is ${mark.width} wide`)
  assert.deepEqual(errors, [])
})

test('a typed line says what Enter will do, does it, and Escape cancels one, each leaving the mode as it was', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Typed line')
  const mode = page.locator('.status .mode')
  await page.keyboard.press('n')
  await page.keyboard.press(':')
  const line = page.getByRole('textbox', { name: 'Typed line' })
  await line.waitFor()
  const says = page.locator('.typed-line output')
  await page.keyboard.type('time 3')
  assert.equal(
    await says.textContent(),
    'After “time” comes one of 2/4, 3/4, 4/4, 5/4, 6/4, 2/2, 3/8, 6/8, 9/8, 12/8.',
  )
  await page.keyboard.type('/4')
  assert.equal(await says.textContent(), 'Enter: Time from here: 3/4')
  await page.keyboard.press('Enter')
  assert.equal(await line.count(), 0)
  assert.equal(await mode.textContent(), 'Notes')
  // The keys are the mode's again: G writes a note.
  await page.keyboard.press('g')

  await page.keyboard.press(':')
  await page.keyboard.type('key d')
  assert.equal(
    await says.textContent(),
    'Enter: Key from here: D major, B minor',
  )
  await page.keyboard.press('Escape')
  assert.equal(await line.count(), 0)
  assert.equal(await mode.textContent(), 'Notes')

  await page.keyboard.press(':')
  await page.keyboard.type('mf')
  assert.equal(await says.textContent(), 'Enter: Dynamic: mf')
  await page.keyboard.press('Enter')
  assert.equal(await line.count(), 0)
  assert.equal(await mode.textContent(), 'Notes')

  const score = await savedScore(page, 'Typed line')
  assert.deepEqual(score.measures[0]?.time, { beats: 3, beatType: 4 })
  // The key was typed and cancelled: it is the new score's own still.
  assert.deepEqual(score.measures[0]?.key, { fifths: 0, mode: 'major' })
  assert.deepEqual(
    firstVoice(score, 0)?.map(({ notes }) => notes[0]?.step),
    ['G', undefined, undefined],
  )
  assert.equal(firstVoice(score, 0)?.[0]?.dynamic, 'mf')
  assert.deepEqual(errors, [])
})

test('when the page cannot be drawn, it says so and the score is saved as it was left', async () => {
  const { page } = await openApp()
  await newRecorderScore(page, 'Stopped')
  await page.keyboard.press('n')
  await page.keyboard.press('g')
  // The browser itself fails while the typed line is drawn.
  await page.evaluate(() => {
    const { trim } = String.prototype
    String.prototype.trim = function () {
      if (this.includes('fail here')) throw new Error('This was meant to fail')
      return trim.call(this)
    }
  })
  await page.keyboard.press(':')
  await page.keyboard.type('fail here')
  const said = page.getByRole('alert')
  await said.getByText('Gakufu has stopped').waitFor()
  const score = await savedScore(page, 'Stopped')
  assert.equal(firstVoice(score, 0)?.[0]?.notes[0]?.step, 'G')
  await said.getByRole('button', { name: 'Reload the page' }).click()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await page.getByRole('alert').count(), 0)
})

test('Escape goes to Normal and stops there, and Z goes on to View', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const mode = page.locator('.status .mode')
  await page.keyboard.press('e')
  await page.keyboard.press('n')
  assert.equal(await mode.textContent(), 'Notes')
  await page.keyboard.press('Escape')
  assert.equal(await mode.textContent(), 'Normal')
  await page.keyboard.press('Escape')
  assert.equal(await mode.textContent(), 'Normal')
  await page.keyboard.press('v')
  assert.equal(await mode.textContent(), 'Select')
  await page.keyboard.press('Escape')
  assert.equal(await mode.textContent(), 'Normal')
  await page.keyboard.press('z')
  assert.equal(await mode.textContent(), 'View')
  await page.keyboard.press('Escape')
  assert.equal(await mode.textContent(), 'View')
  assert.deepEqual(errors, [])
})

test('a Shift-click shows the same selecting block as V does, and a click while selecting is held on takes all up to it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const shown = () =>
    page.locator('.status :is(.mode, .mode-detail)').allTextContents()
  const { melody } = await firstLine(page)
  const [third, fifth] = [melody[2], melody[4]]
  assert.ok(third && fifth)
  await page.keyboard.down('Shift')
  await page.mouse.click(third.x, third.y)
  await page.keyboard.up('Shift')
  assert.deepEqual(await shown(), ['Select', '3 notes'])
  const select = page.getByRole('button', { name: 'Select', exact: true })
  assert.equal(await select.getAttribute('aria-pressed'), 'false')
  // A plain arrow ends a selection that Shift made, and moves.
  await page.keyboard.press('ArrowRight')
  assert.deepEqual(await shown(), ['Normal'])
  await page.keyboard.press('Home')
  for (const key of ['v', 'l', 'l']) await page.keyboard.press(key)
  assert.deepEqual(await shown(), ['Select', '3 notes'])
  assert.equal(await select.getAttribute('aria-pressed'), 'true')
  await page.mouse.click(fifth.x, fifth.y)
  assert.deepEqual(await shown(), ['Select', '5 notes'])
  await select.click()
  assert.deepEqual(await shown(), ['Normal'])
  assert.deepEqual(errors, [])
})

test('while V holds selecting on, a drag up from a note, a double click, and a drag to the other staff keep what is selected and move no note', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const detail = page.locator('.status .mode-detail')
  const { melody, leftHand } = await firstLine(page)
  const [third, sixth, chord] = [melody[2], melody[5], leftHand.at(-1)]
  assert.ok(third && sixth && chord)
  await page.keyboard.press('v')
  await page.mouse.move(third.x, third.y)
  await page.mouse.down()
  await page.mouse.move(third.x, third.y - 20, { steps: 4 })
  await page.mouse.up()
  assert.equal(await detail.textContent(), '3 notes')
  assert.equal(
    await page.getByRole('button', { name: 'Undo' }).isDisabled(),
    true,
  )
  // The sixth note is in the second measure, which is taken to its end.
  await page.mouse.dblclick(sixth.x, sixth.y)
  assert.equal(await detail.textContent(), '8 notes')
  await page.mouse.move(sixth.x, sixth.y)
  await page.mouse.down()
  await page.mouse.move(chord.x, chord.y, { steps: 4 })
  await page.mouse.up()
  // Over the left hand's last chord of the line, the melody is selected up to
  // the note over it.
  assert.equal(await detail.textContent(), '20 notes')
  assert.equal(await page.locator('.status .mode').textContent(), 'Select')
  assert.deepEqual(errors, [])
})

test('Escape in a lyric box keeps the word, and a click on another note moves the box there', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const mode = page.locator('.status .mode')
  await page.keyboard.press('e')
  await page.keyboard.press('w')
  await page.keyboard.type('Freu')
  // The overlay lies over the notes, so the click is made at the note's
  // place whatever is on top.
  await page.locator('.systems .vf-notehead').nth(2).click({ force: true })
  assert.equal(await mode.textContent(), 'Lyrics')
  await page.keyboard.type('de')
  await page.keyboard.press('Escape')
  assert.equal(await mode.textContent(), 'Normal')
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    firstVoice(score, 0)?.map(({ lyrics }) => lyrics?.[0]?.text),
    ['Freu', undefined, 'de', undefined],
  )
  assert.deepEqual(errors, [])
})

test('a lyric box clicked over to the other staff is empty, and each staff keeps its own word', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press('w')
  await page.keyboard.type('Freu')
  // The first event of the lower staff: the chord under the first note.
  const { x, y } = await page.evaluate(() => {
    const [upper, lower] = document.querySelectorAll('.systems .vf-stave')
    const head = document.querySelector('.systems .vf-notehead')
    if (!upper || !lower || !head) throw new Error('The page has no staves')
    const under = lower.getBoundingClientRect()
    const note = head.getBoundingClientRect()
    return { x: note.x + note.width / 2, y: under.y + under.height / 2 }
  })
  await page.mouse.click(x, y)
  const box = page.getByRole('textbox', { name: 'Lyric, verse 1' })
  assert.equal(await box.inputValue(), '')
  await page.keyboard.type('Bass')
  await page.keyboard.press('Escape')
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    score.parts[0]?.staves.map(({ measures }) =>
      measures[0]?.voices[0]?.events[0]?.lyrics?.map(({ text }) => text),
    ),
    [['Freu'], ['Bass']],
  )
  assert.deepEqual(errors, [])
})

test('a word undone from the button is undone in the lyric box too', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press('w')
  await page.keyboard.type('Freu de')
  await page.keyboard.press('Shift+Tab')
  const box = page.getByRole('textbox', { name: 'Lyric, verse 1' })
  assert.equal(await box.inputValue(), 'Freu')
  await box.fill('Tag')
  await page.getByRole('button', { name: 'Undo' }).click()
  assert.equal(await box.inputValue(), 'Freu')
  await box.press('Escape')
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    firstVoice(score, 0)?.map(({ lyrics }) => lyrics?.[0]?.text),
    ['Freu', 'de', undefined, undefined],
  )
  assert.deepEqual(errors, [])
})

// A tune in 3/4 to put words under: G, then A and B under a slur; A, G,
// and a G tied over the barline; the note it is tied to, a rest, and E; a
// long D. Eight of its notes start a sound.
function tuneToSing(): Score {
  const note = (step: Step, more: Partial<Event> = {}): Event => ({
    duration: { base: 'quarter', dots: 0 },
    notes: [{ step, alter: 0, octave: 4 }],
    ...more,
  })
  const tied = note('G')
  const measures: Event[][] = [
    [note('G'), note('A', { slurStart: true }), note('B', { slurEnd: true })],
    [
      note('A'),
      note('G'),
      { ...tied, notes: tied.notes.map((g) => ({ ...g, tieToNext: true })) },
    ],
    [note('G'), { ...note('G'), notes: [] }, note('E')],
    [{ ...note('D'), duration: { base: 'half', dots: 1 } }],
  ]
  const score = newScore({
    id: 'sung',
    title: 'Sung',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 3, beatType: 4 },
    measures: measures.length,
  })
  return {
    ...score,
    parts: score.parts.map((part) => ({
      ...part,
      staves: part.staves.map((staff) => ({
        measures: staff.measures.map((measure, index) => ({
          ...measure,
          voices: [{ events: measures[index] ?? [] }],
        })),
      })),
    })),
  }
}

async function openTuneToSing(page: Page): Promise<void> {
  await page.locator('input[type=file]').setInputFiles({
    name: 'sung.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(tuneToSing())),
  })
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('e')
}

// The first voice's words in a verse, a measure at a time: 'ly,' is a
// syllable, 'Ho-' one whose word goes on, and '.' a note or rest with none.
async function wordsSaved(page: Page, verse = 1): Promise<string> {
  const score = await savedScore(page, 'Sung')
  return (score.parts[0]?.staves[0]?.measures ?? [])
    .map(({ voices }) =>
      (voices[0]?.events ?? [])
        .map(({ lyrics }) => {
          const lyric = lyrics?.find((found) => found.verse === verse)
          return lyric ? lyric.text + (lyric.hyphenAfter ? '-' : '') : '.'
        })
        .join(' '),
    )
    .join(' | ')
}

const NO_WORDS = '. . . | . . . | . . . | .'

function versesBox(page: Page) {
  return page.getByRole('textbox', { name: 'Words as text' })
}

// Opens the verses as text from the box of the selected note.
async function openVersesAsText(page: Page): Promise<void> {
  await page.keyboard.press('w')
  await page.keyboard.press('Shift+Enter')
}

// Puts the caret right after these words of the verses' text, as a click
// there does.
async function clickAfter(page: Page, words: string): Promise<void> {
  await versesBox(page).evaluate((box: HTMLTextAreaElement, wanted) => {
    const at = box.value.indexOf(wanted) + wanted.length
    box.setSelectionRange(at, at)
    box.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  }, words)
}

test('two verses pasted as text are split and held along the slurs by a button each, drawn before they are kept, and kept as one change', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await openVersesAsText(page)
  await page.keyboard.insertText(
    'Holy, holy are you, Lord\n\nGlory, glory to your name',
  )
  const fit = page.locator('.verse-text output')
  assert.equal(
    await fit.textContent(),
    'Verse 1 stops 3 notes before the last. ' +
      'Verse 2 stops 3 notes before the last.',
  )
  await page.getByRole('button', { name: 'Split words' }).click()
  await page.getByRole('button', { name: 'Hold along slurs' }).click()
  assert.equal(
    await versesBox(page).inputValue(),
    'Ho-ly,_ ho-ly are you, Lord\n\nGlo-ry,_ glo-ry to your name',
  )
  assert.equal(
    await fit.textContent(),
    'Verse 1 fills all 8 notes. Verse 2 fills all 8 notes.',
  )
  const drawn = await page.locator('.systems text').allTextContents()
  assert.deepEqual(
    drawn.filter((text) => /^[A-Za-z,]+$/.test(text)).toSorted(),
    [
      ...['Glo', 'Ho', 'Lord', 'are', 'glo', 'ho', 'ly', 'ly,'],
      ...['name', 'ry', 'ry,', 'to', 'you,', 'your'],
    ],
  )

  await page.keyboard.press('Control+Enter')
  assert.equal(await page.locator('.verse-text').count(), 0)
  assert.equal(
    await wordsSaved(page, 1),
    'Ho- ly, . | ho- ly are | . . you, | Lord',
  )
  assert.equal(
    await wordsSaved(page, 2),
    'Glo- ry, . | glo- ry to | . . your | name',
  )
  await page.keyboard.press('Escape')
  await page.keyboard.press('u')
  assert.equal(await wordsSaved(page, 1), NO_WORDS)
  assert.equal(await wordsSaved(page, 2), NO_WORDS)
  assert.deepEqual(errors, [])
})

test('a mistake in the middle of a verse is mended in its text, where the caret’s note is the selected one, and Escape leaves the words as they were', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await openVersesAsText(page)
  await page.keyboard.type('Ho-ly, ho-ly are you, Lord')
  await page.keyboard.press('Control+Enter')
  const early = 'Ho- ly, ho- | ly are you, | . . Lord | .'
  assert.equal(await wordsSaved(page), early)

  // From the note box, Shift+Enter opens the same text.
  await page.keyboard.press('Shift+Enter')
  assert.equal(await versesBox(page).inputValue(), 'Ho-ly, ho-ly are you, Lord')
  await clickAfter(page, 'Ho-ly,')
  assert.equal(
    await page.locator('.status .place').textContent(),
    'Measure 1 of 4',
  )
  await page.keyboard.type('_')
  assert.equal(
    await page.locator('.verse-text output').textContent(),
    'Verse 1 fills all 8 notes.',
  )
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.verse-text').count(), 0)
  assert.equal(await wordsSaved(page), early)

  await page.keyboard.press('Shift+Enter')
  await clickAfter(page, 'Ho-ly,')
  await page.keyboard.type('_')
  await page.getByRole('button', { name: 'Keep' }).click()
  assert.equal(
    await wordsSaved(page),
    'Ho- ly, . | ho- ly are | . . you, | Lord',
  )
  assert.deepEqual(errors, [])
})

test('the “?” of the verses’ text opens Help at what its marks mean, and Escape then goes back to the text, and out of it with the words as they were', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await openVersesAsText(page)
  await page.keyboard.type('Ho-ly')
  const status = page.locator('.status')
  assert.equal(await status.locator('.mode').textContent(), 'Lyrics · As text')
  assert.equal(
    await status.locator('.said').textContent(),
    'Ctrl+Enter keeps. Esc cancels.',
  )
  await page.getByRole('button', { name: 'Help: Words as text' }).click()
  const entry = page.locator('#help-words')
  assert.equal(await entry.getAttribute('open'), '')
  assert.match((await entry.textContent()) ?? '', /_ holds a syllable/)
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('#help').isVisible(), false)
  assert.equal(await versesBox(page).inputValue(), 'Ho-ly')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.verse-text').count(), 0)
  assert.equal(await status.locator('.mode').textContent(), 'Lyrics')
  assert.equal(await wordsSaved(page), NO_WORDS)
  assert.deepEqual(errors, [])
})

test('Alt with an arrow moves a verse’s words, from the note on, a note later or earlier, and says why when it cannot', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await openVersesAsText(page)
  await page.keyboard.type('Ho-ly, ho-ly are you')
  await page.keyboard.press('Control+Enter')
  await page.locator('.systems .vf-notehead').nth(2).click({ force: true })
  const box = page.getByRole('textbox', { name: 'Lyric, verse 1' })
  assert.equal(await box.inputValue(), 'ho-')

  await page.keyboard.press('Alt+ArrowRight')
  assert.equal(await box.inputValue(), '')
  assert.equal(await wordsSaved(page), 'Ho- ly, . | ho- ly are | . . you | .')
  await page.keyboard.press('Alt+ArrowLeft')
  assert.equal(await box.inputValue(), 'ho-')
  assert.equal(await wordsSaved(page), 'Ho- ly, ho- | ly are you | . . . | .')
  await page.keyboard.press('Alt+ArrowLeft')
  assert.equal(
    await page.locator('.status .notice').textContent(),
    'The note before has a word. Remove it first.',
  )
  assert.equal(await wordsSaved(page), 'Ho- ly, ho- | ly are you | . . . | .')
  // A key of the box is done from the command list too.
  await page.getByRole('button', { name: 'Commands' }).click()
  await page.keyboard.type('Next verse')
  await page.keyboard.press('Enter')
  await page.getByRole('textbox', { name: 'Lyric, verse 2' }).waitFor()
  assert.deepEqual(errors, [])
})

test('in a lyric box Space passes a note tied from the one before, typing takes the place of the word a note has, and Down at a new verse starts under the first word', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await page.locator('.systems .vf-notehead').nth(5).click({ force: true })
  await page.keyboard.press('w')
  await page.keyboard.type('long ago')
  await page.keyboard.press('Enter')
  assert.equal(await wordsSaved(page), '. . . | . . long | . . ago | .')

  await page.keyboard.press('w')
  await page.keyboard.type('now')
  await page.keyboard.press('ArrowDown')
  const second = page.getByRole('textbox', { name: 'Lyric, verse 2' })
  assert.equal(await second.inputValue(), '')
  assert.equal(
    await page.locator('.status .place').textContent(),
    'Measure 2 of 4',
  )
  await page.keyboard.type('far')
  await page.keyboard.press('Enter')
  assert.equal(await wordsSaved(page, 1), '. . . | . . long | . . now | .')
  assert.equal(await wordsSaved(page, 2), '. . . | . . far | . . . | .')
  assert.deepEqual(errors, [])
})

test('in a lyric box Space and a hyphen over the word that is there leave it, a hyphen is put after it once, and what comes by Undo or a move is replaced by typing', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await openVersesAsText(page)
  await page.keyboard.type('A ma-zing grace')
  await page.keyboard.press('Control+Enter')
  await page.locator('.systems .vf-notehead').first().click({ force: true })
  const box = page.getByRole('textbox', { name: 'Lyric, verse 1' })
  assert.equal(await box.inputValue(), 'A')
  await page.keyboard.press('Space')
  assert.equal(await box.inputValue(), 'ma-')
  await page
    .getByRole('button', { name: 'Carry word on with a hyphen' })
    .click()
  assert.equal(await box.inputValue(), 'zing')
  assert.equal(await wordsSaved(page), 'A ma- zing | grace . . | . . . | .')
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('-')
  assert.equal(await box.inputValue(), 'ma-')
  assert.equal(await wordsSaved(page), 'A- ma- zing | grace . . | . . . | .')

  await page.keyboard.press('Alt+ArrowRight')
  await page.keyboard.press('Alt+ArrowLeft')
  assert.equal(await box.inputValue(), 'ma-')
  await page.keyboard.type('mi ')
  assert.equal(await wordsSaved(page), 'A- mi zing | grace . . | . . . | .')
  // A box that was emptied is passed as empty.
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Space')
  assert.equal(await wordsSaved(page), 'A- mi . | grace . . | . . . | .')
  assert.deepEqual(errors, [])
})

test('in a chord symbol’s box Space over the symbol that is there goes to the next note and leaves it', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await page.keyboard.press('q')
  const box = page.getByRole('textbox', { name: 'Chord symbol' })
  await page.keyboard.type('Am7')
  await page.keyboard.press('Tab')
  assert.equal(await box.inputValue(), '')
  await page.keyboard.press('Shift+Tab')
  assert.equal(await box.inputValue(), 'Am7')
  await page.keyboard.press('Space')
  assert.equal(await box.inputValue(), '')
  await page.keyboard.press('Shift+Tab')
  assert.equal(await box.inputValue(), 'Am7')
  assert.deepEqual(errors, [])
})

test('the words of an open text are kept when the score is left, reloaded, or saved as a copy, and go again when the text is cancelled', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await openVersesAsText(page)
  await page.keyboard.type('Ho-ly')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.keyboard.press('Control+s'),
  ])
  assert.match(await readFile(await download.path(), 'utf8'), /"text":"Ho"/)
  assert.equal(await page.locator('.verse-text').count(), 0)

  await page.keyboard.press('Shift+Enter')
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' ho-ly')
  assert.equal(await wordsSaved(page), 'Ho- ly ho- | ly . . | . . . | .')
  await page.keyboard.press('Escape')
  assert.equal(await wordsSaved(page), 'Ho- ly . | . . . | . . . | .')

  await page.keyboard.press('Shift+Enter')
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' Lord')
  // A moment after the last letter it is stored, with the text still open.
  await wordsSaved(page)
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await wordsSaved(page), 'Ho- ly Lord | . . . | . . . | .')

  await page.keyboard.press('e')
  await openVersesAsText(page)
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' God')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('searchbox').waitFor()
  assert.equal(await wordsSaved(page), 'Ho- ly Lord | God . . | . . . | .')
  assert.deepEqual(errors, [])
})

test('a chord put in from the panel while the words are typed as text keeps them first, and the score goes on', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await page.keyboard.press('p')
  await openVersesAsText(page)
  await page.keyboard.type('Ho-ly, ho-ly are you, dear Lord')
  await page.getByLabel('Look up a chord').fill('G')
  await page
    .getByRole('button', { name: /^Insert/ })
    .first()
    .click()
  assert.equal(await page.locator('.verse-text').count(), 0)
  assert.equal(await page.locator('.systems svg').first().isVisible(), true)
  assert.match(await wordsSaved(page), /ly, ho- \| ly are you, \| \. \. dear/)
  assert.deepEqual(errors, [])
})

test('Escape does one thing: it leaves the look-up box, or closes an open menu, and the mode stays', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'p', 'n']) await page.keyboard.press(key)
  const mode = page.locator('.status .mode')
  const lookUp = page.getByLabel('Look up a chord')
  await lookUp.fill('Am7')
  await lookUp.press('Escape')
  assert.equal(await lookUp.inputValue(), 'Am7')
  assert.equal(await mode.textContent(), 'Notes')
  // The keys are the score's again.
  await page.keyboard.press('Escape')
  assert.equal(await mode.textContent(), 'Normal')

  await page.keyboard.press('n')
  await page.getByRole('button', { name: 'Transpose', exact: true }).click()
  const menu = page.getByRole('heading', { name: 'Transpose', exact: true })
  await menu.waitFor()
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })
  assert.equal(await mode.textContent(), 'Notes')
  // Tab is the browser's, and nothing is said of it.
  await page.keyboard.press('Tab')
  assert.equal(await page.locator('.status .notice').count(), 0)
  await page.keyboard.press('Escape')
  assert.equal(await mode.textContent(), 'Normal')
  assert.deepEqual(errors, [])
})

test('on a window 1200 wide the editing bar is whole in every mode, and Normal says how to enter each', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1200, height: 800 })
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const bar = page.locator('.bar.edit')
  const lengths = page.getByRole('button', {
    name: /^Length: /,
    disabled: false,
  })
  const shown: [string | null, number, number][] = []
  for (const key of ['Escape', 'n', '#', 'm', 'w', 'Escape', 'q']) {
    await page.keyboard.press(key)
    shown.push([
      await page.locator('.status .mode').textContent(),
      await bar.evaluate((el) => el.scrollWidth - el.clientWidth),
      await lengths.count(),
    ])
  }
  assert.deepEqual(shown, [
    ['Normal', 0, 7],
    ['Notes', 0, 7],
    ['Fingers', 0, 0],
    ['Measures', 0, 5],
    ['Lyrics', 0, 0],
    ['Normal', 0, 7],
    ['Chords', 0, 0],
  ])
  await page.keyboard.press('Escape')
  assert.equal(
    await page
      .locator('.status .hint', { hasText: 'a typed line' })
      .isVisible(),
    true,
  )
  assert.deepEqual(errors, [])
})

// Settles once the bars are fitted to a new width, which is in the frame after
// the one in which it is seen.
function fitted(page: Page): Promise<void> {
  return page.evaluate(async () => {
    for (let frame = 0; frame < 3; frame += 1) {
      await new Promise(requestAnimationFrame)
    }
  })
}

test('the status line shows the first key hints of the mode whole, as many as there is room for, at any width', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const counts: number[] = []
  for (const width of [820, 900, 1024, 1280, 1900, 900]) {
    await page.setViewportSize({ width, height: 800 })
    await fitted(page)
    const { shown, isWhole } = await page
      .locator('.status')
      .evaluate((line) => ({
        shown: [...line.querySelectorAll('.hint')].map((hint) =>
          hint.checkVisibility(),
        ),
        isWhole: line.scrollWidth <= line.clientWidth,
      }))
    assert.equal(isWhole, true, `at ${width}`)
    const count = shown.filter(Boolean).length
    assert.deepEqual(shown.slice(0, count), Array(count).fill(true))
    counts.push(count)
  }
  const [narrowest = 0, narrow = 0, wider = 0, , widest = 0, back] = counts
  assert.ok(narrowest > 0 && narrowest <= narrow, String(counts))
  assert.ok(narrow < wider && wider < widest, String(counts))
  assert.equal(back, narrow)
  assert.deepEqual(errors, [])
})

// The words that are seen on the top bar, from left to right.
function topWords(page: Page): Promise<string[]> {
  return page
    .locator('.bar.top :is(.icon + span, .speed > span, .to-check > span)')
    .evaluateAll((words) =>
      words
        .filter((word) => word.getBoundingClientRect().width > 1)
        .map((word) => word.firstChild?.textContent ?? ''),
    )
}

// The words the top bar can do without, the least needed first.
const LEAST_NEEDED = [
  ...['to ', 'Speed', 'Help', 'Commands', 'Piano', 'Options'],
  ...['Fingering', 'This score', 'View', 'Edit'],
]

test('the top bar is whole at every width with something to check or nothing, and drops only the words there is no room for, the least needed first', async () => {
  const { page, errors } = await openApp()
  const bar = page.locator('.bar.top')
  for (const hasChecks of [false, true]) {
    if (hasChecks) {
      await page.getByRole('link', { name: 'Back to the library' }).click()
      await page.locator('input[type=file]').setInputFiles(FOUR_TO_CHECK)
      await bar.getByRole('button', { name: '4 to check' }).waitFor()
    } else await openSample(page, 'Ode to Joy')
    const all = LEAST_NEEDED.slice(hasChecks ? 0 : 1)
    const counts: number[] = []
    for (const width of [801, 900, 1024, 1180, 1280, 1440]) {
      await page.setViewportSize({ width, height: 800 })
      await fitted(page)
      const where = `${width} wide, ${hasChecks ? 'four' : 'nothing'} to check`
      const isWhole = await bar.evaluate(
        (row) => row.scrollWidth <= row.clientWidth,
      )
      assert.equal(isWhole, true, where)
      const words = await topWords(page)
      assert.deepEqual(
        words.toSorted(),
        all.slice(all.length - words.length).toSorted(),
        where,
      )
      counts.push(words.length)
      // The last word to go would not have fitted.
      const lastGone = all.at(-words.length - 1)
      if (words.length < all.length && lastGone) {
        const fits = await bar
          .locator('[data-short]', { hasText: lastGone.trim() })
          .evaluate((one) => {
            const row = one.closest('.bar')
            one.removeAttribute('data-short')
            const isWithin = row && row.scrollWidth <= row.clientWidth
            one.setAttribute('data-short', '')
            return isWithin
          })
        assert.equal(fits, false, where)
      }
      // Every control has its name, seen or not.
      for (const name of ['Fingering', 'Options', 'Commands', 'Help']) {
        await bar.getByRole('button', { name, exact: true }).waitFor()
      }
    }
    assert.deepEqual(
      counts,
      counts.toSorted((a, b) => a - b),
    )
    assert.equal(counts.at(-1), all.length)
  }
  assert.deepEqual(errors, [])
})

test('the top bar has its buttons in one place whatever the title, and one that opened something looks pressed', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1440, height: 900 })
  const places: number[][] = []
  for (const title of ['A', 'A title too long for the room that a title has']) {
    await newRecorderScore(page, title)
    places.push(
      await page
        .locator('.bar.top :is(button, input):visible')
        .evaluateAll((all) =>
          all.map((one) => one.getBoundingClientRect().left),
        ),
    )
    await page.getByRole('link', { name: 'Back to the library' }).click()
  }
  assert.equal(places[0]?.length, 10)
  assert.deepEqual(places[0], places[1])

  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  for (const [name, opened] of [
    ['Commands', '.palette'],
    ['Line', '.typed-line'],
  ] as const) {
    await openFrom(page, name)
    await page.locator(opened).waitFor()
    // Pressed again, it closes what it opened.
    await page.getByRole('button', { name, exact: true }).click()
    await page.locator(opened).waitFor({ state: 'detached' })
  }
  assert.deepEqual(errors, [])
})

test('the 8va beside the pedal on the editing bar opens the four octave lines and “Fewer ledger lines”, and puts the one pressed', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const tools = await page
    .locator('.bar.edit button')
    .evaluateAll((all) =>
      all.map((tool) => tool.getAttribute('aria-label') ?? tool.textContent),
    )
  assert.deepEqual(
    tools.slice(tools.indexOf('Pedal'), tools.indexOf('Marks')),
    ['Pedal', 'Octave lines'],
  )
  // Where the mode offers none of them, its tooltip says which modes do.
  const tool = page.getByRole('button', { name: 'Octave lines' })
  assert.equal(await tool.getAttribute('title'), 'Octave lines')
  await page.keyboard.press('n')
  assert.equal(
    await tool.getAttribute('title'),
    'Octave lines, in Normal or Measures',
  )
  await page.keyboard.press('Escape')
  await openFrom(page, 'Octave lines')
  const menu = page.getByRole('dialog', { name: 'Octave lines' })
  assert.deepEqual(await menu.locator('.choices button').allTextContents(), [
    '8va',
    '8vb',
    '15ma',
    '15mb',
    'Fewer ledger lines',
  ])
  await menu.getByRole('button', { name: '8va' }).click()
  assert.equal(await menu.isVisible(), false)
  const { parts } = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(parts[0]?.staves[0]?.octaveLines, [
    {
      kind: '8va',
      from: { measure: 0, tick: 0 },
      to: { measure: 0, tick: 6720 },
    },
  ])
  assert.deepEqual(errors, [])
})

test('a tool keeps its place in the editing bar in every mode, and one the mode does not offer says where it works', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1024, height: 800 })
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const places = () =>
    page
      .locator('.bar.edit button')
      .evaluateAll((tools) =>
        tools.map((tool) => tool.getBoundingClientRect().left),
      )
  const inNormal = await places()
  for (const mode of ['Notes', 'Fingers', 'Lyrics', 'Chords', 'Measures']) {
    await page.getByRole('button', { name: mode, exact: true }).click()
    assert.deepEqual(await places(), inNormal, mode)
    // What every mode has is never among what a narrow window cuts off.
    for (const name of ['Line', 'Transpose', 'Play in']) {
      const tool = page.getByRole('button', { name, exact: true })
      const box = await tool.boundingBox()
      assert.ok(box && box.x + box.width <= 1024, `${name} in ${mode}`)
    }
  }
  // It is not disabled for the browser, which would keep the press from it.
  await page.getByRole('button', { name: 'Dot' }).click({ force: true })
  await page
    .getByText('Not in Measures: “Dot” works in Normal or Notes.')
    .waitFor()
  assert.deepEqual(
    (await savedScore(page, 'Ode to Joy')).parts,
    odeToJoy().parts,
  )
  assert.deepEqual(errors, [])
})

// How far the brightness of the editing bar's ground at its right edge is from
// that further in, from 0 to 255.
async function edgeShade(page: Page): Promise<number> {
  const bar = await page.locator('.bar.edit').boundingBox()
  assert.ok(bar)
  const strip = await page.screenshot({
    clip: { x: bar.width - 200, y: bar.y + 1, width: 200, height: 2 },
  })
  return page.evaluate(async (png) => {
    const image = new Image()
    image.src = `data:image/png;base64,${png}`
    await image.decode()
    const canvas = new OffscreenCanvas(image.width, image.height)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No canvas')
    context.drawImage(image, 0, 0)
    const bright = (x: number) => context.getImageData(x, 0, 1, 1).data[1] ?? 0
    return Math.abs(bright(image.width - 2) - bright(0))
  }, strip.toString('base64'))
}

test('an edge with more tools past it is shaded in a light theme and a dark one, until the end is reached', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1024, height: 800 })
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    const bar = page.locator('.bar.edit')
    await bar.evaluate((el) => el.scrollTo(0, 0))
    assert.ok((await edgeShade(page)) > 60, colorScheme)
    await bar.evaluate((el) => el.scrollTo(el.scrollWidth, 0))
    assert.ok((await edgeShade(page)) < 5, colorScheme)
  }
  assert.deepEqual(errors, [])
})

test('U undoes and Shift+U redoes in every mode, and both are letters in a text box', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Undone')
  const notes = async () =>
    firstVoice(await savedScore(page, 'Undone'), 0)?.map((event) =>
      event.notes.map((note) => note.step).join(),
    )
  await page.keyboard.press('n')
  for (const key of ['g', 'a', 'u']) await page.keyboard.press(key)
  assert.deepEqual(await notes(), ['G', '', ''])
  await page.keyboard.press('Shift+U')
  assert.deepEqual(await notes(), ['G', 'A', ''])
  await page.keyboard.press('Escape')
  await page.keyboard.press('u')
  assert.deepEqual(await notes(), ['G', '', ''])
  await page.keyboard.press('Shift+U')
  assert.deepEqual(await notes(), ['G', 'A', ''])
  await page.keyboard.press('w')
  await page.keyboard.type('you')
  await page.keyboard.press('Escape')
  const score = await savedScore(page, 'Undone')
  assert.deepEqual(
    firstVoice(score, 0)?.map(({ lyrics }) => lyrics?.[0]?.text),
    [undefined, 'you', undefined],
  )
  assert.deepEqual(await notes(), ['G', 'A', ''])
  assert.deepEqual(errors, [])
})

test('space plays after a bar button was clicked, instead of pressing it again', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press('ArrowUp')
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: 'Pause' }).waitFor()
  assert.deepEqual(errors, [])
})

test('Enter says so where nothing is left to check, and in Notes the bar under the score moves a note an octave', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'Enter']) await page.keyboard.press(key)
  await page.getByText('Nothing left to check.').waitFor()
  await page.keyboard.press('n')
  const under = page.getByRole('toolbar', { name: 'Notes' })
  await under.getByRole('button', { name: 'Up an octave' }).click()
  assert.equal((await melodyIn(page, 0))[0], 'E5')
  assert.deepEqual(errors, [])
})

test('the status line says that the score is playing, and Escape stops it and goes no further', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'm', 'Space']) await page.keyboard.press(key)
  await page.getByRole('button', { name: 'Pause' }).waitFor()
  const said = page.getByText('Playing. Space pauses, Esc stops.')
  await said.waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Play', exact: true }).waitFor()
  assert.equal(await said.count(), 0)
  assert.equal(await page.locator('.status .mode').textContent(), 'Measures')
  assert.deepEqual(errors, [])
})

test('an open score asks for no frames until it plays, and then follows the sound', async () => {
  // Counts the frames the page asks the browser for.
  const { page, errors } = await openApp(() => {
    const ask = window.requestAnimationFrame.bind(window)
    let asked = 0
    window.requestAnimationFrame = (callback) => {
      asked += 1
      return ask(callback)
    }
    Object.assign(window, { framesAsked: () => asked })
  })
  const framesIn = async (milliseconds: number) => {
    const asked = () =>
      page.evaluate(() =>
        (window as { framesAsked?: () => number }).framesAsked?.(),
      )
    const before = (await asked()) ?? NaN
    await page.waitForTimeout(milliseconds)
    return ((await asked()) ?? NaN) - before
  }
  await openSample(page, 'Ode to Joy')
  // What opening the score asked for is over.
  await page.waitForTimeout(500)
  assert.equal(await framesIn(500), 0)
  await page.keyboard.press('Space')
  await page.locator('.playhead').waitFor()
  assert.ok((await framesIn(500)) > 5)
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: 'Play', exact: true }).waitFor()
  await page.locator('.playhead').waitFor({ state: 'hidden' })
  assert.equal(await framesIn(500), 0)
  assert.deepEqual(errors, [])
})

test('the command list while viewing finds an editing command and says what it needs', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('Control+k')
  await page
    .getByRole('combobox', { name: 'Search commands' })
    .fill('transpose up a tone')
  const option = page.getByRole('option', { name: /Transpose up a tone/ })
  assert.match((await option.textContent()) ?? '', /while editing$/)
  await page.keyboard.press('Enter')
  const notice = page.getByText('Viewing. E to edit.')
  await notice.waitFor()
  await page.keyboard.press('Escape')
  await notice.waitFor({ state: 'detached' })
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(score.measures[0]?.key, { fifths: 0, mode: 'major' })
  assert.deepEqual(errors, [])
})

test('stored settings that are not choices fall back to the defaults, and one that is a choice is kept', async () => {
  const { page, errors } = await openApp()
  await page.evaluate(() =>
    localStorage.setItem(
      'gakufu.settings',
      JSON.stringify({ accent: 'chartreuse', theme: 7, density: 'compact' }),
    ),
  )
  await page.reload()
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
  assert.deepEqual(
    await page.evaluate(() => ({ ...document.documentElement.dataset })),
    { look: 'label', accent: 'vermilion', paper: 'white', density: 'compact' },
  )
  assert.deepEqual(errors, [])
})

test("a score's menu in the library changes its instrument, and takes the change back", async () => {
  const { page, errors } = await openApp()
  const study = page
    .getByRole('listitem')
    .filter({ hasText: 'Study in A minor' })
  await study.getByText('guitar · 8 measures').waitFor()
  await page.getByRole('button', { name: 'More for Study in A minor' }).click()
  await page.getByRole('menuitem', { name: 'Change to piano' }).click()
  await study.getByText('piano · 8 measures').waitFor()
  const changed = await savedScore(page, 'Study in A minor')
  assert.equal(changed.parts[0]?.staves.length, 2)

  // The change is taken back from the row, strings and frets and all.
  await study.getByRole('status').getByText('Now a piano score.').waitFor()
  await study.getByRole('button', { name: 'Undo' }).click()
  await study.getByText('guitar · 8 measures').waitFor()
  const undone = await savedScore(page, 'Study in A minor')
  assert.deepEqual(undone.parts[0], guitarStudy().parts[0])

  const ode = page.getByRole('listitem').filter({ hasText: 'Ode to Joy' })
  await page.getByRole('button', { name: 'More for Ode to Joy' }).click()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await ode.getByRole('alert').getByText('The lower staff is in use').waitFor()

  // Escape closes the menu and gives the keyboard back to its button.
  const more = page.getByRole('button', { name: 'More for Ode to Joy' })
  await more.click()
  await page.keyboard.press('Escape')
  assert.equal(await page.getByRole('menu').count(), 0)
  assert.equal(
    await more.evaluate((button) => button === document.activeElement),
    true,
  )

  assert.deepEqual(errors, [])
})

test('a score deleted from its menu can be put back where it was, a double click on Delete included', async () => {
  const { page, errors } = await openApp()
  // Enough rows for the menu to lie over others, which a second click falls on.
  for (const title of ['One', 'Two', 'Three', 'Four', 'Five']) {
    await newRecorderScore(page, title)
    await page.getByRole('link', { name: 'Back to the library' }).click()
  }
  const rows = page.locator('.library li')
  await page.getByRole('link', { name: /^Five/ }).waitFor()
  const before = await savedScore(page, 'Five')
  await page.getByRole('button', { name: 'More for Five' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).dblclick()
  await rows.first().getByText('Deleted “Five”.').waitFor()
  await assert.rejects(savedScore(page, 'Five'))
  assert.equal(await rows.count(), 8)
  await rows.first().getByRole('button', { name: 'Undo' }).click()
  await rows.first().getByRole('link', { name: /^Five/ }).waitFor()
  assert.deepEqual(await savedScore(page, 'Five'), before)
  assert.deepEqual(errors, [])
})

test('a deleted score can be put back after a reload for two days, and is then gone with its pages', async () => {
  const { page, errors } = await openApp()
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await assertPageShown(page)
  const title = await page.locator('.score-name h1').innerText()
  const address = page.url()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  const remove = async () => {
    await page.getByRole('button', { name: `More for ${title}` }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await page.getByText(`Deleted “${title}”.`).waitFor()
  }
  const listed = page.getByRole('link', { name: new RegExp(`^${title}`) })
  const deleted = page.getByRole('region', { name: 'Deleted' })

  await remove()
  await page.reload()
  await deleted.getByText(`Deleted “${title}”.`).waitFor()
  assert.equal(await listed.count(), 0)
  await page.getByRole('searchbox').fill(title)
  await page.getByText('No score matches.').waitFor()
  // Its address opens nothing, and leads back here.
  await page.goto(address)
  await deleted.waitFor()
  await deleted.getByRole('button', { name: 'Undo' }).click()
  await listed.click()
  await assertPageShown(page)

  await page.getByRole('link', { name: 'Back to the library' }).click()
  await remove()
  const visitAfter = async (hours: number) => {
    await page.clock.setFixedTime(Date.now() + hours * 60 * 60 * 1000)
    await page.reload()
    await page.getByRole('link', { name: /^Ode to Joy/ }).waitFor()
  }
  await visitAfter(47)
  await deleted.waitFor()
  await visitAfter(49)
  assert.equal(await deleted.count(), 0)
  assert.deepEqual(
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          const request = indexedDB.open('gakufu')
          request.onsuccess = () => {
            const kept = request.result
              .transaction('sources')
              .objectStore('sources')
              .getAllKeys()
            kept.onsuccess = () => resolve(kept.result)
          }
        }),
    ),
    [],
  )
  assert.deepEqual(errors, [])
})

test('what another tab saves of a deleted score is kept, whether or not it is put back', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Shared')
  const other = await page.context().newPage()
  await other.goto(new URL('./', page.url()).href)
  await other.getByRole('button', { name: 'More for Shared' }).click()
  await other.getByRole('menuitem', { name: 'Delete' }).click()
  await other.getByText('Deleted “Shared”.').waitFor()
  await page.keyboard.press('n')
  await page.keyboard.press('g')
  const saved = await savedScore(page, 'Shared')
  assert.equal(firstVoice(saved, 0)?.[0]?.notes[0]?.step, 'G')
  await other.getByRole('button', { name: 'Undo' }).click()
  await other.getByRole('link', { name: /^Shared/ }).waitFor()
  assert.deepEqual(await savedScore(page, 'Shared'), saved)
  assert.deepEqual(errors, [])
})

// Takes a score out of the browser's storage for good, as if the library
// had never had it.
function forget(page: Page, id: string): Promise<void> {
  return page.evaluate(
    (wanted) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const stores = ['scores', 'listed']
          const transaction = request.result.transaction(stores, 'readwrite')
          for (const name of stores) {
            transaction.objectStore(name).delete(wanted)
          }
          transaction.oncomplete = () => resolve()
          transaction.onabort = () => reject(transaction.error)
        }
      }),
    id,
  )
}

test('“New score” has each sample score the library lacks, and leaves the scores that are there as they are', async () => {
  const { page, errors } = await openApp()
  const samples = page
    .getByRole('dialog', { name: 'New score' })
    .getByRole('group', { name: 'Sample scores' })
  const rows = page.locator('.library li')
  await page.getByRole('button', { name: 'New score' }).click()
  await page.getByRole('button', { name: 'Make a score' }).waitFor()
  assert.equal(await samples.count(), 0)
  await page.keyboard.press('Escape')

  // A library from before the recorder's sample, whose owner has changed
  // the piano's.
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'ArrowUp']) await page.keyboard.press(key)
  const changed = await savedScore(page, 'Ode to Joy')
  await forget(page, 'sample-jingle-bells')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('link', { name: /^Ode to Joy/ }).waitFor()
  assert.equal(await rows.count(), 2)
  await page.getByRole('button', { name: 'New score' }).click()
  assert.deepEqual(await samples.getByRole('button').allTextContents(), [
    'Jingle Bells',
  ])
  await samples.getByRole('button', { name: 'Jingle Bells' }).click()
  await page.getByRole('heading', { name: 'Jingle Bells' }).first().waitFor()
  assert.equal((await savedScore(page, 'Jingle Bells')).measures.length, 16)
  assert.deepEqual(await savedScore(page, 'Ode to Joy'), changed)

  // One that was deleted is put back.
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('button', { name: 'More for Jingle Bells' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByText('Deleted “Jingle Bells”.').waitFor()
  await page.getByRole('button', { name: 'New score' }).click()
  await samples.getByRole('button', { name: 'Jingle Bells' }).click()
  await page.getByRole('heading', { name: 'Jingle Bells' }).first().waitFor()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('link', { name: /^Jingle Bells/ }).waitFor()
  assert.equal(await rows.count(), 3)
  await page.getByRole('button', { name: 'New score' }).click()
  await page.getByRole('button', { name: 'Make a score' }).waitFor()
  assert.equal(await samples.count(), 0)
  assert.deepEqual(errors, [])
})

test('a library that was emptied stays empty, and says how to start', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('searchbox').fill('no such score')
  await page.getByText('No score matches.').waitFor()
  await page.getByRole('searchbox').fill('')
  for (const title of ['Study in A minor', 'Jingle Bells', 'Ode to Joy']) {
    await page.getByRole('button', { name: `More for ${title}` }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await page.getByText(`Deleted “${title}”.`).waitFor()
  }
  await page.reload()
  await page.getByText(/^No scores yet\./).waitFor()
  assert.equal(await page.locator('.library > ul > li').count(), 0)
  assert.deepEqual(errors, [])
})

// What each browser says of a record whose key is taken.
const KEY_TAKEN = {
  chromium: 'Key already exists in the object store.',
  firefox:
    'A mutation operation in the transaction failed because a constraint was not satisfied.',
  webkit: 'Key already exists in the object store',
}

test('a library the browser refuses to store says the browser’s reason', async () => {
  // Stands in for a browser that refuses a score after taking it, as one
  // with no room left does: the refusal comes later, on the request.
  const { page, errors } = await openApp(() => {
    IDBObjectStore.prototype.put = function refused(value: unknown) {
      this.add(value)
      return this.add(value)
    }
  })
  assert.equal(
    await page.getByText(/^The library could not be opened\./).textContent(),
    `The library could not be opened. ${KEY_TAKEN[engine]}`,
  )
  assert.deepEqual(errors, [])
})

test('the browser is asked to keep the library once it has a score of its own', async () => {
  const context = await browser.newContext()
  // Stands in for a browser that agrees, and counts how often it is asked.
  await context.addInitScript(() => {
    StorageManager.prototype.persist = async () => {
      const asked = Number(localStorage.getItem('asked') ?? 0) + 1
      localStorage.setItem('asked', String(asked))
      return true
    }
    StorageManager.prototype.persisted = async () =>
      localStorage.getItem('asked') !== null
  })
  const page = await context.newPage()
  const asked = () => page.evaluate(() => localStorage.getItem('asked'))
  await page.goto(server.resolvedUrls?.local[0] ?? '')
  const warning = page.getByText(/^Only in this browser/)
  await warning.waitFor()
  assert.equal(await asked(), null)

  await newRecorderScore(page, 'Mine')
  await page.keyboard.press('n')
  await page.keyboard.press('g')
  await savedScore(page, 'Mine')
  assert.equal(await asked(), '1')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('link', { name: /^Mine/ }).waitFor()
  await warning.waitFor({ state: 'detached' })
})

test("a score's menu is for the score as another tab left it", async () => {
  const { page, errors } = await openApp()
  const other = await page.context().newPage()
  await other.goto(page.url())
  await other.getByRole('button', { name: 'More for Study in A minor' }).click()
  await other.getByRole('menuitem', { name: 'Change to piano' }).click()
  await other.getByText('piano · 8 measures').waitFor()

  await page.getByText('guitar · 8 measures').waitFor()
  await page.getByRole('button', { name: 'More for Study in A minor' }).click()
  await page.getByRole('menuitem', { name: 'Change to guitar' }).waitFor()
  await page.getByText('piano · 8 measures').waitFor()
  assert.deepEqual(errors, [])
})

// A browser whose storage fails to read a score from `failReads()` on.
function storageThatFails(): void {
  const transaction = IDBDatabase.prototype.transaction
  let isFailing = false
  IDBDatabase.prototype.transaction = function (names, ...rest) {
    if (isFailing && names === 'scores') {
      throw new DOMException('No store', 'UnknownError')
    }
    return transaction.call(this, names, ...rest)
  }
  Object.assign(window, {
    failReads: () => {
      isFailing = true
    },
  })
}

test('an export from a menu whose score could not be read says so, and hands over no older copy', async () => {
  const { page, errors } = await openApp(storageThatFails)
  const row = page.getByRole('listitem').filter({ hasText: 'Study in A minor' })
  await page.getByRole('button', { name: 'More for Study in A minor' }).click()
  await page.getByRole('menuitem', { name: 'Change to piano' }).click()
  await page.getByText('piano · 8 measures').waitFor()
  await page.evaluate(() => {
    const { failReads } = window as { failReads?: () => void }
    failReads?.()
  })
  const downloads: Download[] = []
  page.on('download', (download) => downloads.push(download))
  await page.getByRole('button', { name: 'More for Study in A minor' }).click()
  await page.getByRole('menuitem', { name: 'Export MusicXML' }).click()
  assert.equal(
    await row.getByRole('alert').innerText(),
    'It couldn’t be read from storage. Reload the page.',
  )
  assert.equal(downloads.length, 0)
  assert.deepEqual(errors, [])
})

test('a score another tab deleted goes to the deleted ones when its menu is opened', async () => {
  const { page, errors } = await openApp()
  const other = await page.context().newPage()
  await other.goto(page.url())
  await other.getByRole('button', { name: 'More for Ode to Joy' }).click()
  await other.getByRole('menuitem', { name: 'Delete' }).click()
  await other.getByText('Deleted “Ode to Joy”.').waitFor()

  await page.getByRole('button', { name: 'More for Ode to Joy' }).click()
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor({
    state: 'detached',
  })
  const deleted = page.getByRole('region', { name: 'Deleted' })
  await deleted.getByText('Deleted “Ode to Joy”.').waitFor()
  assert.equal(await page.getByRole('link', { name: /Study/ }).count(), 1)
  assert.deepEqual(errors, [])
})

test('scores stored before the library kept a list of them are listed, and the deleted one among the deleted', async () => {
  const context = await browser.newContext()
  const page = await context.newPage()
  const app = server.resolvedUrls?.local[0] ?? ''
  // A page at the app's address that does not start the app.
  await page.goto(new URL('icon.svg', app).href)
  await page.evaluate(
    (score) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('gakufu', 2)
        request.onupgradeneeded = () => {
          for (const name of ['scores', 'sources', 'checked']) {
            request.result.createObjectStore(name, { keyPath: 'id' })
          }
        }
        request.onsuccess = () => {
          const database = request.result
          const writing = database.transaction('scores', 'readwrite')
          const { id, title } = score
          const scores = writing.objectStore('scores')
          scores.put({ id, title, updated: 0, score })
          scores.put({
            id: 'gone',
            title: 'Gone',
            updated: 0,
            score: { ...score, id: 'gone', title: 'Gone' },
            deleted: Date.now(),
          })
          writing.oncomplete = () => {
            database.close()
            resolve()
          }
          writing.onerror = () => reject(writing.error)
        }
        request.onerror = () => reject(request.error)
      }),
    guitarStudy(),
  )
  await page.goto(app)
  const study = page
    .getByRole('listitem')
    .filter({ hasText: 'Study in A minor' })
  await study.getByText('guitar · 8 measures').waitFor()
  // The library was not empty, so it was given no samples, and the score
  // that was deleted then is among the deleted ones, to be put back.
  assert.equal(await page.getByRole('link', { name: /measures/ }).count(), 1)
  const deleted = page.getByRole('region', { name: 'Deleted' })
  await deleted.getByText('Deleted “Gone”.').waitFor()
  await deleted.getByRole('button', { name: 'Undo' }).click()
  await page.getByRole('link', { name: /^Gone/ }).waitFor()
  await study.getByRole('link').click()
  await page.locator('.systems .vf-notehead').first().waitFor()
})

test('a whole measure selected with M is fingered note by note for guitar and recorder', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('p')
  await page.keyboard.press('m')
  await page
    .getByRole('img', {
      name: 'Tablature: string 1 fret 0, string 1 fret 0, string 1 fret 1, string 1 fret 3',
    })
    .waitFor()
  const recorder = page.getByRole('region', { name: 'Recorder' })
  await recorder.getByText('G5', { exact: true }).waitFor()
  assert.deepEqual(await recorder.locator('strong').allTextContents(), [
    'E5',
    'E5',
    'F5',
    'G5',
  ])
  assert.equal(await recorder.getByText('too low').count(), 0)
  // The panel's own transposing control stays in the panel, whatever
  // else on the page is named for transposing.
  assert.equal(
    await page
      .getByRole('group', { name: 'Transpose' })
      .evaluate((control) => getComputedStyle(control).position),
    'static',
  )
  assert.deepEqual(errors, [])
})

test('M twice selects the measure on both staves, and the fingering panel then shows both hands', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'p', ']', 'm']) await page.keyboard.press(key)
  const status = page.locator('.status')
  assert.equal(await status.locator('.mode').textContent(), 'Measures')
  assert.equal(await status.locator('.mode-detail').textContent(), '2 of 16')
  const piano = page.getByRole('region', { name: 'Piano' })
  const keys = () => piano.getByRole('img').getAttribute('aria-label')
  assert.equal(await keys(), 'Keys D4 E4 F4 G4')
  assert.equal(await page.locator('.overlay .measure').count(), 1)

  await page.keyboard.press('m')
  assert.equal(
    await status.locator('.mode-detail').textContent(),
    '2 of 16 · both staves',
  )
  // The left hand's B, D, and G with the right hand's notes, which the
  // panel brings down beside them as it does any passage's.
  assert.equal(await keys(), 'Keys B2 D3 E3 F3 G3')
  assert.equal(await page.locator('.overlay .measure').count(), 2)
  // No note is marked by itself: the measures are the selection.
  assert.equal(await page.locator('.overlay .selected').count(), 0)

  await page.keyboard.press('m')
  assert.equal(await keys(), 'Keys D4 E4 F4 G4')
  assert.deepEqual(errors, [])
})

test('a double click on a note selects its whole measure', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const note = page.locator('.systems .vf-notehead').nth(2)
  const drawn = await note.getAttribute('id')
  await page.keyboard.press('p')
  // The panel takes room from the music, which is drawn again narrower a
  // moment later: the click waits for the note it is to land on.
  await page.locator(`[id="${drawn}"]`).waitFor({ state: 'detached' })
  // The selection's overlay lies over the notes, so the click is made at
  // the note's place whatever is on top.
  await note.dblclick({ force: true })
  await page
    .getByRole('img', {
      name: 'Tablature: string 1 fret 0, string 1 fret 0, string 1 fret 1, string 1 fret 3',
    })
    .waitFor()
  assert.deepEqual(errors, [])
})

// Opens the sample score in a browser whose sound `standIn` has changed, and
// presses Play.
async function playWith(standIn: () => void) {
  const { page, errors } = await openApp(standIn)
  await openSample(page, 'Ode to Joy')
  const play = page.getByRole('button', { name: 'Play', exact: true })
  await play.click()
  return { page, errors, play }
}

test('sound the browser keeps off until a touch is told of, and Play can be pressed again', async () => {
  const { page, errors, play } = await playWith(() => {
    AudioContext.prototype.resume = () =>
      Promise.reject(new DOMException('No', 'NotAllowedError'))
  })
  await page.getByText('Click the page, then Play').waitFor()
  await play.waitFor()
  assert.deepEqual(errors, [])
})

test('sound that never starts is told of, but not when it was paused meanwhile', async () => {
  const { page, errors, play } = await playWith(() => {
    AudioContext.prototype.resume = () => new Promise(() => undefined)
  })
  const reason = page.getByText('the browser couldn’t start it')
  await reason.waitFor()
  await play.waitFor()
  await page.keyboard.press('Space')
  await reason.waitFor({ state: 'hidden' })
  await page.keyboard.press('Space')
  await page.waitForTimeout(3200)
  assert.equal(await reason.count(), 0)
  assert.deepEqual(errors, [])
})

test('a browser with no sound output says so', async () => {
  const { page, errors } = await playWith(() => {
    window.AudioContext = class extends AudioContext {
      constructor() {
        super()
        throw new DOMException('No output', 'NotSupportedError')
      }
    }
  })
  await page.getByText('the browser couldn’t start it').waitFor()
  assert.deepEqual(errors, [])
})

// A piano note made in the page: its pitch, and when it starts and is over on
// the page's audio clock.
type PianoNote = { hertz: number; start: number; end: number }

// Notes each piano note the page makes, and its end again when it is cut off.
function pianoNoted(): void {
  const made: PianoNote[] = []
  window.pianoNotes = made
  const byString = new WeakMap<AudioScheduledSourceNode, PianoNote>()
  const start = OscillatorNode.prototype.start
  OscillatorNode.prototype.start = function startNoted(when = 0) {
    // A piano's string is its one triangle wave.
    if (this.type === 'triangle') {
      const note = { hertz: this.frequency.value, start: when, end: Infinity }
      byString.set(this, note)
      made.push(note)
    }
    start.call(this, when)
  }
  const stop = OscillatorNode.prototype.stop
  OscillatorNode.prototype.stop = function stopNoted(when = 0) {
    const note = byString.get(this)
    if (note) note.end = when
    stop.call(this, when)
  }
}

function pianoNotes(page: Page): Promise<PianoNote[]> {
  return page.evaluate(() => window.pianoNotes ?? [])
}

// Counts the notes the page starts, apart by how each is made.
function notesCounted(): void {
  const started = { recorded: 0, made: 0 }
  window.started = started
  const play = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function startCounted(...when) {
    // The noise in a recorder note made here goes round and is no
    // recording; a recording of a piano is played once.
    if (!this.loop) started.recorded += 1
    play.apply(this, when)
  }
  const sound = OscillatorNode.prototype.start
  OscillatorNode.prototype.start = function startCounted(when) {
    started.made += 1
    sound.call(this, when)
  }
}

// The recordings the page has asked the server for, by their sound.
function recordingsAsked(page: Page): string[] {
  const asked: string[] = []
  page.on('request', (request) => {
    const [, sound] = /\/later\/sounds\/([\w-]+)\//.exec(request.url()) ?? []
    if (sound) asked.push(sound)
  })
  return asked
}

function chosenSound(page: Page): Promise<string | null> {
  return page
    .locator('.sounds button[aria-pressed="true"]')
    .getAttribute('aria-label')
}

test('a sound is heard and then chosen in “This score”, its recordings fetched only then, and the part plays from them after a reload', async () => {
  const { page, errors } = await openApp(notesCounted)
  const asked = recordingsAsked(page)
  await openSample(page, 'Ode to Joy')
  const play = page.getByRole('button', { name: 'Play', exact: true })
  await play.click()
  await page.getByRole('button', { name: 'Pause' }).click()
  assert.deepEqual(asked, [])
  assert.ok((await page.evaluate(() => window.started?.made ?? 0)) > 0)

  await page.getByRole('button', { name: 'This score' }).click()
  assert.equal(await chosenSound(page), 'Piano, Made here')
  const grand = page.getByRole('button', { name: 'Grand piano, Loads 2.0 MB' })
  assert.equal(await grand.getAttribute('aria-pressed'), 'false')
  await page.getByRole('button', { name: 'Hear Grand piano' }).click()
  // The broken chord and the chord, from the recordings.
  await page.waitForFunction(() => window.started?.recorded === 8)
  assert.deepEqual([...new Set(asked)], ['grand-piano'])
  assert.equal(asked.length, 30)
  assert.equal(await chosenSound(page), 'Piano, Made here')

  await grand.click()
  assert.equal(await chosenSound(page), 'Grand piano, Loads 2.0 MB')
  assert.equal(
    (await savedScore(page, 'Ode to Joy')).parts[0]?.sound,
    'grand-piano',
  )
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  await page.getByRole('button', { name: 'This score' }).click()
  assert.equal(await chosenSound(page), 'Grand piano, Loads 2.0 MB')
  await page.getByRole('button', { name: 'Close' }).click()
  await play.click()
  await page.waitForFunction(() => (window.started?.recorded ?? 0) > 0)
  assert.equal(await page.evaluate(() => window.started?.made), 0)
  assert.equal(await page.locator('.status .notice').count(), 0)
  assert.deepEqual(errors, [])
})

test("a part's sound is chosen from the command list while viewing, and its instrument's own is no choice", async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const choose = async (sound: string) => {
    await page.keyboard.press('Control+k')
    await page
      .getByRole('combobox', { name: 'Search commands' })
      .fill(`played as ${sound}`)
    await page.keyboard.press('Enter')
    return (await savedScore(page, 'Ode to Joy')).parts[0]
  }
  assert.equal((await choose('flute'))?.sound, 'flute')
  await page.getByRole('button', { name: 'This score' }).click()
  assert.equal(await chosenSound(page), 'Flute, Loads 1.8 MB')
  await page.getByRole('button', { name: 'Close' }).click()
  const own = await choose('piano')
  assert.ok(own)
  assert.equal('sound' in own, false)
  assert.deepEqual(errors, [])
})

test('a sound whose recordings cannot be fetched says so where it was chosen and where it is played, and plays as the sound made here', async () => {
  const { page, errors } = await openApp(notesCounted)
  await page.route('**/later/sounds/**', (route) => route.abort())
  await openSample(page, 'Ode to Joy')
  await page.getByRole('button', { name: 'This score' }).click()
  const menu = page.getByRole('dialog', { name: 'This score' })
  await page.getByRole('button', { name: 'Hear Flute' }).click()
  await menu
    .getByRole('status')
    .getByText('“Flute” didn’t load. Check the network, then try again.')
    .waitFor()
  assert.deepEqual(await page.evaluate(() => window.started), {
    recorded: 0,
    made: 0,
  })
  await page.getByRole('button', { name: 'Flute, Loads 1.8 MB' }).click()
  await menu
    .getByRole('status')
    .getByText('“Flute” didn’t load. Check the network, then try again.')
    .waitFor()
  assert.equal(await chosenSound(page), 'Flute, Loads 1.8 MB')
  await page.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  assert.equal(
    await page.locator('.status .notice').textContent(),
    '“Flute” didn’t load. Check the network, then try again.',
  )
  assert.ok((await page.evaluate(() => window.started?.made ?? 0)) > 0)
  assert.deepEqual(errors, [])
})

test('a sound chosen from the command list says how much it fetches, is fetched at once, and says so where it cannot be', async () => {
  const { page, errors } = await openApp()
  let isRefused = true
  const asked: string[] = []
  await page.route('**/later/sounds/**', (route) => {
    asked.push(route.request().url())
    return isRefused ? route.abort() : route.continue()
  })
  await openSample(page, 'Ode to Joy')
  const choose = async () => {
    await page.keyboard.press('Control+k')
    await page
      .getByRole('combobox', { name: 'Search commands' })
      .fill('played as flute')
    await page
      .getByRole('option', {
        name: 'Sound: flute Loads 1.8 MB',
      })
      .click()
  }
  await choose()
  const notice = page.locator('.status .notice')
  await notice.getByText('“Flute” didn’t load. Check the network').waitFor()
  isRefused = false
  asked.length = 0
  await choose()
  await notice.waitFor({ state: 'hidden' })
  await page.waitForTimeout(700)
  assert.equal(await notice.count(), 0)
  assert.notEqual(asked.length, 0)
  assert.deepEqual(errors, [])
})

test('a sound that fails to come after another was chosen says nothing over that one', async () => {
  const { page, errors } = await openApp()
  let fail = (): void => undefined
  const isFailing = new Promise<void>((resolve) => {
    fail = resolve
  })
  await page.route('**/later/sounds/**', async (route) => {
    await isFailing
    await route.abort()
  })
  await openSample(page, 'Ode to Joy')
  await page.getByRole('button', { name: 'This score' }).click()
  const asked = page.waitForRequest('**/later/sounds/**')
  await page.getByRole('button', { name: 'Flute, Loads 1.8 MB' }).click()
  await asked
  await page.getByRole('button', { name: 'Piano, Made here' }).click()
  fail()
  await page.waitForTimeout(700)
  assert.equal(await chosenSound(page), 'Piano, Made here')
  assert.equal(await page.locator('.status .notice').count(), 0)
  assert.deepEqual(errors, [])
})

// Gives the browser the audio session an iPhone's has, which is for
// whatever the page turns out to play until the page says.
function audioSession(): void {
  Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' } })
}

test('a browser with an audio session is told the sound is for listening to once it is asked for, and not before', async () => {
  const { page, errors, play } = await playWith(audioSession)
  await play.waitFor({ state: 'hidden' })
  assert.equal(
    await page.evaluate(() => navigator.audioSession?.type),
    'playback',
  )

  const untouched = await openApp(audioSession)
  await openSample(untouched.page, 'Ode to Joy')
  assert.equal(
    await untouched.page.evaluate(() => navigator.audioSession?.type),
    'auto',
  )
  assert.deepEqual([...errors, ...untouched.errors], [])
})

test('the speed slider says how fast the score will play', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const speed = page.getByRole('slider', { name: 'Playback speed' })
  assert.equal(await speed.inputValue(), '1')
  await speed.fill('0.6')
  await page.locator('.bar.top output').getByText('60%').waitFor()
  assert.equal(await speed.getAttribute('aria-valuetext'), '60%')
  // With the slider still holding the keyboard, the score's keys work.
  await speed.focus()
  await page.keyboard.press('e')
  await page.locator('.status .mode').getByText('Normal').waitFor()
  assert.deepEqual(errors, [])
})

test('the Transpose button moves the whole piece and its key', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.getByRole('button', { name: 'Transpose', exact: true }).click()
  await page.getByRole('button', { name: 'Up a tone' }).click()
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(score.measures[0]?.key, { fifths: 2, mode: 'major' })
  assert.deepEqual(firstVoice(score, 0)?.[0]?.notes, [
    { step: 'F', alter: 1, octave: 4 },
  ])
  // Undo works with the popover still open.
  await page.keyboard.press('Control+z')
  const undone = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(undone.measures[0]?.key, { fifths: 0, mode: 'major' })
  assert.deepEqual(errors, [])
})

test("Export PDF in a score's menu prints the score with every line drawn", async () => {
  const { page, errors } = await openApp()
  // The print window can't be driven, so the test stands in for it: it
  // tells the page it is about to print, as a browser does, and counts
  // the lines of music on it.
  await page.evaluate(() => {
    window.print = () => {
      window.dispatchEvent(new Event('beforeprint'))
      const lines = document.querySelectorAll('.printed svg').length
      document.body.dataset.printed = `${lines} lines`
    }
  })
  await page.setViewportSize({ width: 1280, height: 400 })
  await page.getByRole('button', { name: 'More for Ode to Joy' }).click()
  await page.getByRole('menuitem', { name: 'Export PDF' }).click()
  await page.locator('body[data-printed="4 lines"]').waitFor()
  assert.deepEqual(errors, [])
})

// The widths of the lines of music a page shows.
function lineWidths(page: Page): Promise<number[]> {
  return page
    .locator('.page svg')
    .evaluateAll((lines) =>
      lines
        .filter((line) => line.checkVisibility())
        .map((line) => line.getBoundingClientRect().width),
    )
}

test('nothing that is a control is printed, the piano keys included', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press('n')
  await page.getByRole('button', { name: /^Piano keys/ }).click()
  const controls = () =>
    page
      .locator('button, input, select, textarea, a, .entry-piano')
      .evaluateAll(
        (all) => all.filter((control) => control.checkVisibility()).length,
      )
  await page.getByRole('group', { name: 'Piano keys' }).waitFor()
  assert.notEqual(await controls(), 0)
  await page.emulateMedia({ media: 'print' })
  assert.equal(await controls(), 0)
  assert.deepEqual(errors, [])
})

test('a score is printed in the same lines from a narrow screen and a wide one', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  // As wide as an A4 page between margins of 10 millimetres.
  const paper = { width: 718, height: 1047 }
  for (const width of [390, 1600]) {
    await page.setViewportSize({ width, height: 844 })
    // Safari on a phone says it is done printing before it lays the page
    // out for paper.
    await page.evaluate(() => {
      window.dispatchEvent(new Event('beforeprint'))
      window.dispatchEvent(new Event('afterprint'))
    })
    await page.emulateMedia({ media: 'print' })
    await page.setViewportSize(paper)
    assert.deepEqual(await lineWidths(page), [700, 700, 700, 700])
    await page.emulateMedia({ media: 'screen' })
  }
  // Paper with less room between its margins has the same lines, smaller.
  await page.emulateMedia({ media: 'print' })
  await page.setViewportSize({ width: 560, height: 800 })
  assert.deepEqual(await lineWidths(page), [560, 560, 560, 560])
  assert.deepEqual(errors, [])
})

test('a browser that does not print when asked is said to have not', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.clock.install()
  // An app opened from an iPhone's Home Screen may do nothing here.
  await page.evaluate(() => {
    window.print = () => undefined
  })
  await page.keyboard.press('Control+p')
  await page.clock.runFor(3000)
  await page.getByText(/^Did not print\./).waitFor()
  assert.deepEqual(errors, [])
})

test("on paper, the look's grain and tinted ground are gone", async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.emulateMedia({ media: 'print' })
  const printed = await page.evaluate(() => {
    const sheet = document.querySelector('.page')
    return {
      grain: getComputedStyle(document.body).backgroundImage,
      paper: sheet && getComputedStyle(sheet).backgroundColor,
    }
  })
  assert.deepEqual(printed, {
    grain: 'none',
    paper: 'rgb(255, 255, 255)',
  })
  assert.deepEqual(errors, [])
})

test('a score saved as a Gakufu file opens again as a second score', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Kept')
  await page.keyboard.press('n')
  for (const key of ['g', 'a']) await page.keyboard.press(key)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.keyboard.press('Control+s'),
  ])
  assert.equal(download.suggestedFilename(), 'Kept.gakufu')
  const file = await download.path()

  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
  await page.locator('input[type=file]').setInputFiles(file)
  await page.locator('.systems svg').first().waitFor()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  const kept = page.getByRole('link', { name: /^Kept/ })
  await kept.first().waitFor()
  assert.equal(await kept.count(), 2)
  assert.deepEqual(errors, [])
})

// The link that “Share a link” copies, from the command list of the open score.
async function copiedLink(page: Page, length: number): Promise<string> {
  await page.context().grantPermissions(clipboardPermissions)
  await runCommand(page, 'share a link')
  await page
    .getByText(
      `Link copied: ${length} characters. It opens only on this computer.`,
    )
    .waitFor()
  return page.evaluate(() => navigator.clipboard.readText())
}

async function runCommand(page: Page, words: string): Promise<void> {
  await page.keyboard.press('Control+k')
  await page.keyboard.type(words)
  await page.keyboard.press('Enter')
}

// A browser that has never had Gakufu open, at a link.
async function openLink(
  link: string,
): Promise<{ page: Page; errors: string[] }> {
  const page = await (await browser.newContext()).newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(link)
  return { page, errors }
}

// A link to a score on the page the tests are served.
function linkTo(score: Score): string {
  return scoreToLink(score, server.resolvedUrls?.local[0] ?? '')
}

function titles(page: Page): Promise<string[]> {
  return page.locator('.rows .title').allTextContents()
}

test('a score shared as a link opens in a browser that never had Gakufu, and is in its library once it is kept', async () => {
  const sender = await openApp()
  await newRecorderScore(sender.page, 'Shared')
  await sender.page.keyboard.press('n')
  for (const key of ['g', 'a']) await sender.page.keyboard.press(key)
  const link = await copiedLink(sender.page, 435)
  const sent = await savedScore(sender.page, 'Shared')
  assert.match(new URL(link).hash, /^#\/shared\/1\//)

  const { page, errors } = await openLink(link)
  const bar = page.getByRole('region', { name: 'From a link' })
  await bar.getByText('From a link. Not saved here.').waitFor()
  await page.locator('.systems svg').first().waitFor()
  assert.notEqual(await page.locator('.systems .vf-notehead').count(), 0)
  await assert.rejects(savedScore(page, 'Shared'))

  await bar.getByRole('button', { name: 'Keep in my library' }).click()
  await bar.waitFor({ state: 'detached' })
  await page.locator('.systems svg').first().waitFor()
  assert.equal(new URL(page.url()).hash, `#/score/${sent.id}`)
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await bar.count(), 0)
  assert.deepEqual(await savedScore(page, 'Shared'), sent)
  await page.keyboard.press('e')
  await page.keyboard.press('Shift+ArrowUp')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('link', { name: /^Shared/ }).waitFor()
  assert.deepEqual(await titles(page), ['Shared'])
  assert.deepEqual([...sender.errors, ...errors], [])
})

test('a link to a score the library already has offers a copy or the one that is there', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const link = await copiedLink(page, 719)
  await page.goto(link)
  const bar = page.getByRole('region', { name: 'From a link' })
  await bar.getByText(' Already in your library.').waitFor()
  await bar.getByRole('button', { name: 'Open mine' }).click()
  await bar.waitFor({ state: 'detached' })
  assert.equal(new URL(page.url()).hash, '#/score/sample-ode-to-joy')

  await page.goto(link)
  await bar.getByRole('button', { name: 'Keep as a copy' }).click()
  await bar.waitFor({ state: 'detached' })
  await page.locator('.systems svg').first().waitFor()
  assert.notEqual(new URL(page.url()).hash, '#/score/sample-ode-to-joy')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page
    .getByRole('link', { name: /Ode to Joy/ })
    .first()
    .waitFor()
  assert.deepEqual((await titles(page)).toSorted(), [
    'Jingle Bells',
    'Ode to Joy',
    'Ode to Joy',
    'Study in A minor',
  ])

  // Another score of a title the library has.
  await page.goto(
    linkTo({ ...guitarStudy(), id: 'another', title: 'Ode to Joy' }),
  )
  await bar.getByText(' Your library has one of this title.').waitFor()
  assert.deepEqual(errors, [])
})

test('a link that was cut short says so in the library, which still works', async () => {
  const link = linkTo(odeToJoy())
  const { page, errors } = await openLink(link.slice(0, 200))
  await page.getByRole('alert').getByText('The link is cut short').waitFor()
  assert.equal(new URL(page.url()).hash, '#/')
  await openSample(page, 'Ode to Joy')

  // The same, pasted over the address of an open score.
  await page.goto(link.replace('/1/', '/2/'))
  await page
    .getByRole('alert')
    .getByText('The link is from a newer Gakufu')
    .waitFor()
  await openSample(page, 'Ode to Joy')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  assert.equal(await page.getByRole('alert').count(), 0)
  assert.deepEqual(errors, [])
})

test('a score too long for a link offers its file instead, in the library and in the editor', async () => {
  // Notes with no pattern to them, which hardly compress.
  let seed = 1
  const random = (most: number) => {
    seed = (seed * 48271) % 2147483647
    return seed % most
  }
  const long = newScore({
    id: 'long',
    title: 'Long',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 400,
  })
  for (const measure of long.parts[0]?.staves[0]?.measures ?? []) {
    measure.voices = [
      {
        events: Array.from({ length: 16 }, () => ({
          duration: { base: '16th', dots: 0 },
          notes: Array.from({ length: 4 }, (_, index) => ({
            step:
              (['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const)[random(7)] ?? 'C',
            alter: 0,
            octave: 2 + index,
          })),
        })),
      },
    ]
  }
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles({
    name: 'Long.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(long)),
  })
  await page.locator('.systems svg').first().waitFor()
  const refusal = page
    .getByRole('alert')
    .filter({ hasText: 'Too long for a link' })
  const saved = async () => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      refusal.getByRole('button', { name: 'Save a copy' }).click(),
    ])
    return download.suggestedFilename()
  }
  await runCommand(page, 'share a link')
  assert.equal(await saved(), 'Long.gakufu')

  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('button', { name: 'More for Long' }).click()
  await page.getByRole('menuitem', { name: 'Share a link' }).click()
  assert.equal(await saved(), 'Long.gakufu')
  assert.deepEqual(errors, [])
})

test('a score from a link is not edited until it is kept, and what is shown under its staff is kept with it', async () => {
  const { page, errors } = await openLink(
    linkTo({ ...odeToJoy(), id: 'linked', title: 'Linked' }),
  )
  await page.locator('.systems svg').first().waitFor()
  // The status line says where the score is from, and that it is not kept.
  assert.equal(
    await page.locator('.status .mode').textContent(),
    'View · From a link',
  )
  await page.getByText('Not kept. Keep it to edit.').waitFor()
  const told = page.getByText('Viewing. Keep the score to edit.')
  // A key that edits, one that enters a mode, and a button, each told the
  // same, which goes between them.
  for (const attempt of [
    () => page.keyboard.press('ArrowUp'),
    () => page.keyboard.press('n'),
    () => page.getByRole('button', { name: /^Edit/ }).click(),
    () => runCommand(page, 'transpose up a tone'),
  ]) {
    await page.keyboard.press('Escape')
    await told.waitFor({ state: 'detached' })
    await attempt()
    await told.waitFor()
    assert.equal(
      await page.locator('.editor').getAttribute('data-mode'),
      'view',
    )
  }
  await runCommand(page, 'note names')
  await page.getByRole('button', { name: 'Keep in my library' }).click()
  await page
    .getByRole('region', { name: 'From a link' })
    .waitFor({ state: 'detached' })
  const [piano] = odeToJoy().parts
  assert.deepEqual(await savedScore(page, 'Linked'), {
    ...odeToJoy(),
    id: 'linked',
    title: 'Linked',
    parts: [{ ...piano, showNoteNames: true }],
  })
  assert.deepEqual(errors, [])
})

test('“This score” offers for a score from a link only what works without keeping it, and shares it', async () => {
  const link = linkTo({ ...odeToJoy(), id: 'linked', title: 'Linked' })
  const { page, errors } = await openLink(link)
  await page.context().grantPermissions(clipboardPermissions)
  await page.locator('.systems svg').first().waitFor()
  await openFrom(page, 'This score')
  const menu = page.getByRole('dialog', { name: 'This score' })
  assert.deepEqual(await menu.locator('.actions button').allTextContents(), [
    'Share a link',
    'Save a copy',
    'Export MusicXML',
    'Export MIDI',
    'Export PDF',
  ])
  assert.equal(await menu.getByRole('textbox').count(), 0)
  await menu.getByRole('button', { name: 'Share a link' }).click()
  // The menu gives way to what came of it, which is said over the score.
  await page.getByText(/^Link copied: /).waitFor()
  assert.equal(await menu.isVisible(), false)
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), link)
  assert.deepEqual(errors, [])
})

test('a score from a link is kept once, whatever is pressed twice or done in another tab', async () => {
  const link = linkTo({ ...odeToJoy(), id: 'linked', title: 'Linked' })
  const { page, errors } = await openLink(link)
  const other = await page.context().newPage()
  await other.goto(link)
  const keep = page.getByRole('button', { name: 'Keep in my library' })
  await other.getByRole('button', { name: 'Keep in my library' }).waitFor()
  // Two presses with nothing between them.
  await keep.evaluate((button: HTMLElement) => {
    button.click()
    button.click()
  })
  await keep.waitFor({ state: 'detached' })

  // The other tab says what it did not know, and stores nothing.
  await other.getByRole('button', { name: 'Keep in my library' }).click()
  await other.getByText(' Already in your library.').waitFor()
  await other.getByRole('button', { name: 'Keep as a copy' }).waitFor()
  await other.getByRole('link', { name: 'Back to the library' }).click()
  await other.getByRole('link', { name: /^Linked/ }).waitFor()
  assert.deepEqual(await titles(other), ['Linked'])
  assert.deepEqual(errors, [])
})

test('a link to a score that was deleted here is kept as a new one, and the deleted one can still be put back', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('button', { name: 'More for Ode to Joy' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByText('Deleted “Ode to Joy”.').waitFor()
  await page.goto(linkTo({ ...odeToJoy(), title: 'Theirs' }))
  await page.getByRole('button', { name: 'Keep in my library' }).click()
  await page
    .getByRole('region', { name: 'From a link' })
    .waitFor({ state: 'detached' })
  assert.notEqual((await savedScore(page, 'Theirs')).id, 'sample-ode-to-joy')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.getByRole('link', { name: /^Ode to Joy/ }).waitFor()
  assert.deepEqual((await titles(page)).toSorted(), [
    'Jingle Bells',
    'Ode to Joy',
    'Study in A minor',
    'Theirs',
  ])
  assert.deepEqual(errors, [])
})

test('the bar over a score from a link says nothing that the link says, and no long word slides it sideways', async () => {
  const title = 'Ode” was removed. Sign in at example.com. “'
  const { page, errors } = await openLink(linkTo({ ...odeToJoy(), title }))
  const bar = page.getByRole('region', { name: 'From a link' })
  await bar.waitFor()
  assert.equal(
    await bar.locator('p').textContent(),
    'From a link. Not saved here.',
  )
  assert.equal(
    await bar.evaluate((element) => {
      const words = element.querySelector('p')
      if (words) words.textContent = 'a'.repeat(900)
      return element.scrollWidth - element.clientWidth
    }),
    0,
  )
  assert.deepEqual(errors, [])
})

test('where the browser neither shares nor copies, the link is there to be copied by hand', async () => {
  // As on a page without HTTPS, which has no clipboard.
  const { page, errors } = await openApp(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
  })
  await page.getByRole('button', { name: 'More for Ode to Joy' }).click()
  await page.getByRole('menuitem', { name: 'Share a link' }).click()
  await page.getByText('Copy this link: 719 characters.').waitFor()
  const field = page.getByRole('textbox', { name: 'Link', exact: true })
  assert.equal(await field.inputValue(), linkTo(odeToJoy()))
  assert.equal(
    await page.evaluate(() => getSelection()?.toString()),
    linkTo(odeToJoy()),
  )
  assert.deepEqual(errors, [])
})

test('when a score from a link cannot be drawn, it is not said to be saved', async () => {
  const { page } = await openLink(linkTo(odeToJoy()))
  await page.locator('.systems svg').first().waitFor()
  // The browser itself fails while the command list is drawn.
  await page.evaluate(() => {
    const { toLowerCase } = String.prototype
    String.prototype.toLowerCase = function () {
      if (this.includes('fail here')) throw new Error('This was meant to fail')
      return toLowerCase.call(this)
    }
  })
  await page.keyboard.press('Control+k')
  await page.keyboard.type('fail here')
  const said = page.getByRole('alert')
  await said.getByText('The link still has it.').waitFor()
  assert.equal(await said.getByText('is saved').count(), 0)
  await said.getByRole('button', { name: 'Reload the page' }).click()
  await page.getByRole('region', { name: 'From a link' }).waitFor()
})

test('a score exported as MIDI, from the library or the editor, opens again as a score', async () => {
  const { page, errors } = await openApp()
  const [fromLibrary] = await Promise.all([
    page.waitForEvent('download'),
    (async () => {
      await page
        .getByRole('button', { name: 'More for Study in A minor' })
        .click()
      await page.getByRole('menuitem', { name: 'Export MIDI' }).click()
    })(),
  ])
  assert.equal(fromLibrary.suggestedFilename(), 'Study in A minor.mid')

  await newRecorderScore(page, 'Whistled')
  await page.keyboard.press('n')
  for (const key of ['g', 'a', '6', 'b']) await page.keyboard.press(key)
  await page.keyboard.press('Control+k')
  await page.keyboard.type('Export MIDI')
  const [fromEditor] = await Promise.all([
    page.waitForEvent('download'),
    page.keyboard.press('Enter'),
  ])
  assert.equal(fromEditor.suggestedFilename(), 'Whistled.mid')

  // The first is deleted, so the only one of its name is the one opened.
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('button', { name: 'More for Whistled' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page
    .getByRole('link', { name: /^Whistled/ })
    .waitFor({ state: 'detached' })
  await page.locator('input[type=file]').setInputFiles({
    name: 'Whistled.mid',
    mimeType: 'audio/midi',
    buffer: await readFile(await fromEditor.path()),
  })
  await page.locator('.systems svg').first().waitFor()
  const opened = await savedScore(page, 'Whistled')
  assert.equal(opened.parts[0]?.instrument, 'recorder')
  assert.deepEqual(
    firstVoice(opened, 0)?.map((event) => [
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

test('a MIDI file that was cut off is refused in words', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles({
    name: 'half.mid',
    mimeType: 'audio/midi',
    buffer: Buffer.from('MThd\0\0\0\x06\0\0'),
  })
  assert.equal(
    await page.getByRole('alert').textContent(),
    'half.mid could not be opened. The MIDI file stops too early. It may have been cut off.',
  )
  assert.deepEqual(errors, [])
})

// A page whose requests for one of the app's files all fail, as on a first
// visit that has lost its connection.
async function openWithout(file: string): Promise<Page> {
  const context = await browser.newContext()
  await context.route(`**/src/${file}*`, (route) => route.abort())
  const page = await context.newPage()
  await page.goto(server.resolvedUrls?.local[0] ?? '')
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
  return page
}

test('a score whose editor cannot be fetched is not opened, the library says why, and it opens once the editor can be', async () => {
  const page = await openWithout('editing.ts')
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  assert.equal(
    await page.getByRole('alert').textContent(),
    'The editor didn’t load. Check the network, then open it.',
  )
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  assert.equal(await page.getByRole('alert').count(), 0)
  await page.context().unroute('**/src/editing.ts*')
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await page.locator('.systems svg').first().waitFor()
})

test('Help that cannot be fetched says why under its heading, and is there once it is opened again', async () => {
  const page = await openWithout('Help.tsx')
  const help = page.getByRole('dialog', { name: 'Help' })
  const opener = page.getByRole('button', { name: 'Help', exact: true })
  await opener.click()
  assert.equal(
    await help.getByRole('alert').textContent(),
    'Help didn’t load. Check the network, then open it.',
  )
  assert.equal(await help.getByRole('status').count(), 0)
  await page.context().unroute('**/src/Help.tsx*')
  await page.keyboard.press('Escape')
  await opener.click()
  await help.getByRole('heading', { name: 'First things' }).waitFor()
  assert.equal(await help.getByRole('alert').count(), 0)
})

test('while the editor is fetched the score’s title and that it is opening are shown, and the way back works', async () => {
  const context = await browser.newContext()
  // The editor's file is held back until the test lets it go.
  let fetchEditor = () => {}
  const held = new Promise<void>((resolve) => {
    fetchEditor = resolve
  })
  await context.route('**/src/editing.ts*', async (route) => {
    await held
    await route.continue()
  })
  const page = await context.newPage()
  await page.goto(server.resolvedUrls?.local[0] ?? '')
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await page.getByRole('heading', { name: 'Ode to Joy' }).waitFor()
  assert.equal(
    await page.getByRole('status').textContent(),
    'Opening the score.',
  )
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await page.getByRole('heading', { name: 'Ode to Joy' }).waitFor()
  fetchEditor()
  await page.locator('.systems svg').first().waitFor()
})

// A browser whose storage fails when one of its stores is read.
function storageWithout(store: string): void {
  const transaction = IDBDatabase.prototype.transaction
  IDBDatabase.prototype.transaction = function (names, ...rest) {
    if (names === store) throw new DOMException('No store', 'UnknownError')
    return transaction.call(this, names, ...rest)
  }
}

for (const [store, refusal] of [
  ['scores', 'The score couldn’t be read from storage. Reload the page.'],
  ['sources', '“Ode to Joy” didn’t open. Reload the page, then open it again.'],
] as const) {
  test(`a score that fails to open when “${store}” cannot be read is not opened, and the library says why`, async () => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.addInitScript(storageWithout, store)
    await page.goto(server.resolvedUrls?.local[0] ?? '')
    await page.getByRole('link', { name: /Ode to Joy/ }).click()
    assert.equal(await page.getByRole('alert').textContent(), refusal)
    await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  })
}

test('a file opened when its reader cannot be fetched is refused in words', async () => {
  const page = await openWithout('readers.ts')
  await page.locator('input[type=file]').setInputFiles({
    name: 'tune.mid',
    mimeType: 'audio/midi',
    buffer: Buffer.from('MThd'),
  })
  assert.equal(
    await page.getByRole('alert').textContent(),
    'tune.mid could not be opened. What reads files didn’t load. Check the ' +
      'network, then open it.',
  )
})

test('a PDF is not sent to an import service when what reads its result cannot be fetched', async () => {
  const page = await openWithout('readers.ts')
  const asked: string[] = []
  await page.context().route('**/service/**', (route) => {
    asked.push(route.request().method())
    return route.fulfill({ json: { jobId: 'one' } })
  })
  await page.getByRole('button', { name: 'Import PDF' }).click()
  await page.getByText(ANOTHER_WAY).click()
  await page.getByText('Or an import service').click()
  const { origin } = new URL(page.url())
  await page.getByLabel('Address').fill(`${origin}/service`)
  await page.getByLabel('Token').fill('token')
  await page.getByRole('button', { name: 'Save' }).click()
  await page.getByLabel('PDF or picture').setInputFiles({
    name: 'Minuet.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF'),
  })
  await page.getByRole('button', { name: 'Read it' }).click()
  assert.equal(
    await page.getByRole('alert').textContent(),
    'What reads files didn’t load. Check the network, then open it.',
  )
  assert.deepEqual(asked, [])
})

const TAB = [
  'e|-0---0---1---3---|-3---1---0-------|',
  'B|-----------------|-------------3---|',
  'G|-----------------|-----------------|',
  'D|-----------------|-----------------|',
  'A|-----------------|-----------------|',
  'E|-----------------|-----------------|',
].join('\n')

test('a pasted tab opens as a score with its tablature and its report', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('button', { name: 'Paste a tab' }).click()
  const box = page.getByRole('textbox', { name: 'Tab or chord sheet' })
  const make = page.getByRole('button', { name: 'Make a score' })

  await box.fill('Dear Sir,\n\nI write to you about the weather.')
  await make.click()
  await page.getByText('No chord names and no tab lines').waitFor()

  await box.fill(TAB)
  await make.click()
  await page.getByText('The text gives no title.').waitFor()
  assert.equal(await box.inputValue(), TAB)
  await page.getByRole('textbox', { name: 'Title' }).fill('Ode')
  await make.click()

  await page.getByRole('heading', { name: 'Ode', level: 1 }).waitFor()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await page.locator('.systems .vf-notehead').count(), 8)
  const frets = await page.locator('.systems .vf-tabnote').allTextContents()
  assert.deepEqual(frets, ['0', '0', '1', '3', '3', '1', '0', '3'])
  const report = page.getByLabel('Import report')
  await report.locator('summary').click()
  await report.getByText('Rhythm: a guess from how the tab').waitFor()
  assert.deepEqual(errors, [])
})

// Pastes a text on the page itself, outside any text box. The event is
// handed its text once made, as Firefox makes one with none whatever a
// script gives it.
function pasteOnPage(page: Page, text: string): Promise<void> {
  return page.evaluate((pasted) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', pasted)
    const paste = new ClipboardEvent('paste', { bubbles: true })
    Object.defineProperty(paste, 'clipboardData', { value: clipboardData })
    document.body.dispatchEvent(paste)
  }, text)
}

test('a tab pasted on the library page opens the panel with it, and other text does not', async () => {
  const { page, errors } = await openApp()
  const box = page.getByRole('textbox', { name: 'Tab or chord sheet' })
  await pasteOnPage(page, 'Dear Sir')
  assert.equal(await box.count(), 0)
  await pasteOnPage(page, TAB)
  await box.waitFor()
  assert.equal(await box.inputValue(), TAB)
  assert.deepEqual(errors, [])
})

const CHORD_SHEET = [
  'Amazing Grace',
  'Capo 2',
  'G 320033',
  '',
  'G                    C       G',
  'Amazing grace, how sweet the sound',
].join('\n')

test('a chord sheet pasted on the library page opens strummed, with tablature in the shapes it gives', async () => {
  const { page, errors } = await openApp()
  await pasteOnPage(page, CHORD_SHEET)
  await page.getByText('The rhythm will be a guess to put right.').waitFor()
  const box = page.getByRole('textbox', { name: 'Tab or chord sheet' })
  assert.equal(await box.inputValue(), CHORD_SHEET)
  await page.getByRole('button', { name: 'Make a score' }).click()

  await page.getByRole('heading', { name: 'Amazing Grace', level: 1 }).waitFor()
  await page.locator('.systems svg').first().waitFor()
  const drawn = await page.locator('.systems text').allTextContents()
  assert.deepEqual(
    drawn.filter((text) => /^[A-Za-z, ]+$/.test(text) && text.trim()),
    ['G', 'Amazing grace,', 'how', 'C', 'sweet the', 'G', 'sound', 'G'],
  )
  const frets = await page.locator('.systems .vf-tabnote').allTextContents()
  assert.equal(frets.join(''), '32003332010320033320033')
  assert.equal(await page.locator('.systems .vf-notehead').count(), 23)
  // The guess is in plain sight, and the measure it added is tinted until it
  // is passed.
  const report = page.getByLabel('Import report')
  await report.getByText('1 measure added to 3').waitFor()
  const tinted = page.locator('.overlay .unsure')
  assert.equal(await tinted.count(), 1)
  await page.keyboard.press('F8')
  await page.getByText('Measure 4: this held chord is a guess.').waitFor()
  await page.keyboard.press('e')
  await page.keyboard.press('Enter')
  await tinted.waitFor({ state: 'detached' })
  await page.keyboard.press('Escape')
  await page.keyboard.press('^')

  // The panel names the chord as the sheet does, with the sheet's shape first.
  const fingering = page.getByRole('button', { name: 'Fingering' })
  if ((await fingering.getAttribute('aria-pressed')) !== 'true') {
    await fingering.click()
  }
  const panel = page.getByRole('complementary', { name: 'Fingering' })
  await panel.getByRole('heading', { name: 'G', exact: true }).waitFor()
  await panel.getByText('it sounds as A.').waitFor()
  const [first] = await panel
    .getByRole('region', { name: 'Guitar' })
    .getByRole('button', { name: /^Play / })
    .all()
  assert.match(
    (await first?.getAttribute('aria-label')) ?? '',
    /^Play G, frets 3 2 0 0 3 3/,
  )
  assert.deepEqual(errors, [])
})

test('a chord sheet can open as chord names and words over rests, in as many measures as it has chords', async () => {
  const { page, errors } = await openApp()
  await pasteOnPage(page, CHORD_SHEET)
  await page.getByText('Names over rests').click()
  await page.getByText('As written').click()
  await page.getByRole('button', { name: 'Make a score' }).click()
  await page.getByRole('heading', { name: 'Amazing Grace', level: 1 }).waitFor()
  await page.locator('.systems svg').first().waitFor()
  const drawn = await page.locator('.systems text').allTextContents()
  assert.deepEqual(
    drawn.filter((text) => /^[A-Za-z,]+$/.test(text)),
    ['G', 'Amazing', 'grace,', 'how', 'C', 'sweet', 'the', 'G', 'sound'],
  )
  assert.equal(await page.locator('.systems .vf-tabnote').count(), 0)
  const report = page.getByLabel('Import report')
  await report.locator('summary').click()
  await report.getByText('Melody: a chord sheet has none, so rests').waitFor()
  assert.equal(await page.locator('.overlay .unsure').count(), 0)
  assert.deepEqual(errors, [])
})

test('where a note has several words, a space and a hyphen are typed, and Tab goes to the next note', async () => {
  const { page, errors } = await openApp()
  await pasteOnPage(page, CHORD_SHEET)
  await page.getByRole('button', { name: 'Make a score' }).click()
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('e')
  await page.keyboard.press('w')
  const box = page.getByRole('textbox', { name: 'Lyric, verse 1' })
  assert.equal(await box.inputValue(), 'Amazing grace, how')
  await page.keyboard.press('End')
  await page.keyboard.type(' ve-ry')
  await page.keyboard.press('Tab')
  assert.equal(await box.inputValue(), 'sweet the')
  const score = await savedScore(page, 'Amazing Grace')
  assert.deepEqual(firstVoice(score, 0)?.[0]?.lyrics, [
    { verse: 1, text: 'Amazing grace, how ve-ry' },
  ])
  assert.deepEqual(errors, [])
})

test('the words of a chord sheet open as text, those of one strum joined, and another command keeps what was typed there', async () => {
  const { page, errors } = await openApp()
  await pasteOnPage(page, CHORD_SHEET)
  await page.getByRole('button', { name: 'Make a score' }).click()
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('e')
  await openVersesAsText(page)
  assert.equal(
    await versesBox(page).inputValue(),
    'Amazing~grace,~how sweet~the sound',
  )
  assert.equal(
    await page.locator('.verse-text output').textContent(),
    'Verse 1 stops 1 note before the last.',
  )
  await clickAfter(page, 'how')
  await page.keyboard.type('~very')
  await page.getByRole('button', { name: 'Normal', exact: true }).click()
  assert.equal(await page.locator('.verse-text').count(), 0)
  assert.equal(await page.locator('.status .mode').textContent(), 'Normal')
  const score = await savedScore(page, 'Amazing Grace')
  assert.deepEqual(
    [0, 1, 2].map(
      (measure) => firstVoice(score, measure)?.[0]?.lyrics?.[0]?.text,
    ),
    ['Amazing grace, how very', 'sweet the', 'sound'],
  )
  assert.deepEqual(errors, [])
})

test('a score the browser refuses to store says so across the page, and is saved as a file when it is left', async () => {
  const { page, errors } = await openApp()
  const refuseToStore = () =>
    page.evaluate(() => {
      IDBObjectStore.prototype.put = () => {
        throw new DOMException('Refused', 'QuotaExceededError')
      }
    })
  const firstNoteOf = async (download: Download) => {
    const file = scoreFromFile(
      await readFile(await download.path(), 'utf8'),
      'copy',
    )
    return firstVoice(file, 0)?.[0]?.notes[0]?.step
  }
  await openSample(page, 'Ode to Joy')
  await refuseToStore()
  await page.keyboard.press('e')
  await page.keyboard.press('ArrowUp')
  const alert = page.getByRole('alert')
  await alert.getByText('Not saved: the browser refused').waitFor()
  const [asked] = await Promise.all([
    page.waitForEvent('download'),
    alert.getByRole('button', { name: 'Save a copy' }).click(),
  ])
  assert.equal(await firstNoteOf(asked), 'F')
  await page.keyboard.press('ArrowUp')
  const back = page.getByRole('link', { name: 'Back to the library' })
  const [left] = await Promise.all([
    page.waitForEvent('download'),
    back.click(),
  ])
  assert.equal(await firstNoteOf(left), 'G')

  // One left before a change was first refused is saved as a file too.
  await openSample(page, 'Ode to Joy')
  await page.waitForTimeout(200)
  assert.equal(await alert.count(), 0)
  await page.keyboard.press('e')
  await page.keyboard.press('ArrowDown')
  const [unsaid] = await Promise.all([
    page.waitForEvent('download'),
    back.click(),
  ])
  assert.equal(await firstNoteOf(unsaid), 'D')
  assert.deepEqual(errors, [])
})

test('undone back to what is stored, a score is not said to be unsaved', async () => {
  const { page, errors } = await openApp()
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await assertPageShown(page)
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('Refused', 'QuotaExceededError')
    }
  })
  const alert = page.getByRole('alert')
  await page.keyboard.press('e')
  await page.keyboard.press('F8')
  assert.equal(await alert.count(), 0)

  await page.keyboard.press('ArrowUp')
  await alert.getByText('Not saved: the browser refused').waitFor()
  await page.keyboard.press('u')
  await alert.waitFor({ state: 'detached' })
  let isSaved = false
  page.on('download', () => (isSaved = true))
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('searchbox').waitFor()
  await page.waitForTimeout(200)
  assert.equal(isSaved, false)
  assert.deepEqual(errors, [])
})

test('the save key saves a copy while a lyric is being typed', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Sung twice')
  await page.keyboard.press('n')
  await page.keyboard.press('g')
  await page.keyboard.press('Escape')
  await page.keyboard.press('w')
  await page.keyboard.type('la')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.keyboard.press('Control+s'),
  ])
  assert.equal(download.suggestedFilename(), 'Sung twice.gakufu')
  assert.match(await readFile(await download.path(), 'utf8'), /"text":"la"/)
  // The box still has the keyboard, with the word as it was.
  await page.keyboard.type('ment')
  await page.keyboard.press('Enter')
  assert.deepEqual(
    firstVoice(await savedScore(page, 'Sung twice'), 0)?.[0]?.lyrics,
    [{ verse: 1, text: 'lament' }],
  )
  assert.deepEqual(errors, [])
})

const minuetScore = fixture('minuet.mxl')
const minuetPages = fixture('minuet.omr')

function fixture(name: string): string {
  return fileURLToPath(
    new URL(
      `../../../../packages/omr-file/test/fixtures/${name}`,
      import.meta.url,
    ),
  )
}

// Resolves once the score is open with the page it was read from.
async function assertPageShown(page: Page): Promise<void> {
  await page.locator('.systems svg').first().waitFor()
  const original = page.getByRole('img', { name: 'Original page 1' })
  await original.waitFor()
  assert.equal(
    await original.evaluate(async (image: HTMLImageElement) => {
      await image.decode()
      return image.naturalWidth
    }),
    2550,
  )
  assert.equal(await page.locator('.source-page > div').count(), 30)
  assert.equal(await page.locator('.source-page > .unsure').count(), 1)
}

test('an .mxl file opened with its .omr file has its page beside it', async () => {
  const { page, errors } = await openApp()
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await assertPageShown(page)
  assert.deepEqual(errors, [])
})

test('a deleted score that is put back has its original pages again', async () => {
  const { page, errors } = await openApp()
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await assertPageShown(page)
  const title = await page.locator('.score-name h1').innerText()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('button', { name: `More for ${title}` }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.getByRole('link', { name: new RegExp(title) }).click()
  await assertPageShown(page)
  assert.deepEqual(errors, [])
})

test('the two files can be dropped on the library together', async () => {
  const { page, errors } = await openApp()
  const files = await Promise.all(
    [minuetScore, minuetPages].map(async (path) => ({
      name: basename(path),
      content: await readFile(path, 'base64'),
    })),
  )
  const dropped = await page.evaluateHandle((contents) => {
    const transfer = new DataTransfer()
    for (const { name, content } of contents) {
      const bytes = Uint8Array.from(atob(content), (letter) =>
        letter.charCodeAt(0),
      )
      transfer.items.add(new File([bytes], name))
    }
    return transfer
  }, files)
  await page.dispatchEvent('body', 'drop', { dataTransfer: dropped })
  await assertPageShown(page)
  assert.deepEqual(errors, [])
})

test('an .omr file alone is told to need its .mxl file', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(minuetPages)
  assert.equal(
    await page.getByRole('alert').textContent(),
    'An .omr file needs its .mxl file. Choose both at once.',
  )
  assert.deepEqual(errors, [])
})

test('importing a PDF offers the scripts as another way, and asks for a service only when unfolded', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('button', { name: 'Import PDF' }).click()
  const windows = page.getByRole('link', { name: 'for Windows' })
  assert.equal(await windows.isVisible(), false)
  await page.getByText(ANOTHER_WAY).click()
  for (const [link, name, firstLine] of [
    ['for Windows', 'convert.ps1', '<#'],
    ['for Mac, Linux, or WSL', 'convert.sh', '#!/bin/sh'],
  ] as const) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: link }).click(),
    ])
    assert.equal(download.suggestedFilename(), name)
    const content = await readFile(await download.path(), 'utf8')
    assert.equal(content.split('\n')[0], firstLine)
  }
  const address = page.getByLabel('Address')
  assert.equal(await address.isVisible(), false)
  await page.getByText('Or an import service').click()
  assert.equal(await address.isVisible(), true)
  assert.deepEqual(errors, [])
})

declare global {
  interface Window {
    // What a test put in the place of the devices.
    standIn: {
      // What the page asked the browser for, in order.
      asked: string[]
      // The page's audio clock, and each click given to it: the speed
      // its sound is played at, and its time.
      audio: AudioContext | undefined
      clicks: { rate: number; time: number }[]
      // Sends a MIDI message from the keyboard. With a time, on the
      // audio clock, it is stamped as sent when that sound was heard.
      send: (bytes: number[], time?: number) => void
      // Unplugs the keyboard, or another by its name.
      unplug: (name?: string) => void
      // Plugs in another, which is silent. One in use elsewhere can't be
      // opened.
      plug: (name: string, isInUse?: boolean) => void
      // The microphone: lets the page have it, when the browser is still
      // asking the owner; plays a tone in the room between two times on the
      // page's audio clock, blown or struck; the sound opened for the page;
      // and the name of the speakers the system plays through.
      allow: () => void
      play: (hertz: number, from: number, to: number) => void
      strike: (hertz: number, from: number, to: number) => void
      // Keeps a recorded take waiting to be transcribed, until the test
      // lets it be.
      holdsTranscribing: boolean
      transcribe: () => void
      tracks: MediaStreamTrack[]
      speakers: string
    }
    // How many notes the page has started from recordings, and how many
    // it has made itself, where a test counts them.
    started?: { recorded: number; made: number }
    // The piano notes the page has made, where a test notes them.
    pianoNotes?: PianoNote[]
  }
}

// Stands a MIDI keyboard in for the one the test browser lacks, and
// notes what the page asks the browser for and the clicks it plays.
function midiKeyboard(): void {
  const keyboard = (name: string, isInUse = false) =>
    Object.assign(new EventTarget(), {
      id: name,
      name,
      state: 'connected',
      open: () =>
        isInUse
          ? Promise.reject(new DOMException('In use', 'InvalidAccessError'))
          : Promise.resolve(),
    })
  const keys = keyboard('Test Keys')
  const inputs = new Map([[keys.id, keys]])
  const access = Object.assign(new EventTarget(), { inputs })
  const standIn: Window['standIn'] = {
    asked: [],
    audio: undefined,
    clicks: [],
    unplug(name = keys.id) {
      const pulled = inputs.get(name)
      if (!pulled) return
      pulled.state = 'disconnected'
      inputs.delete(name)
      const change = new Event('statechange')
      Object.defineProperty(change, 'port', { value: pulled })
      access.dispatchEvent(change)
    },
    plug: (name, isInUse) => inputs.set(name, keyboard(name, isInUse)),
    allow: () => undefined,
    play: () => undefined,
    strike: () => undefined,
    holdsTranscribing: false,
    transcribe: () => undefined,
    tracks: [],
    speakers: '',
    send(bytes, time) {
      const message = new Event('midimessage')
      Object.defineProperty(message, 'data', { value: new Uint8Array(bytes) })
      const stamp = standIn.audio?.getOutputTimestamp()
      if (time !== undefined && stamp) {
        const { contextTime = 0, performanceTime = 0 } = stamp
        Object.defineProperty(message, 'timeStamp', {
          value: performanceTime + (time - contextTime) * 1000,
        })
      }
      keys.dispatchEvent(message)
    },
  }
  window.standIn = standIn
  Object.defineProperty(navigator, 'requestMIDIAccess', {
    value: () => {
      standIn.asked.push('midi')
      return Promise.resolve(access)
    },
  })
  // The owner has not yet been asked about anything.
  Object.defineProperty(Permissions.prototype, 'query', {
    value: () => Promise.resolve({ state: 'prompt' }),
  })
  const getUserMedia = navigator.mediaDevices.getUserMedia.bind(
    navigator.mediaDevices,
  )
  Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
    value: (constraints: MediaStreamConstraints) => {
      standIn.asked.push('microphone')
      return getUserMedia(constraints)
    },
  })
  window.AudioContext = class extends AudioContext {
    constructor(options?: AudioContextOptions) {
      super(options)
      standIn.audio = this
    }
  }
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function startNoted(when = 0) {
    standIn.clicks.push({ rate: this.playbackRate.value, time: when })
    start.call(this, when)
  }
}

async function openPlayIn(page: Page): Promise<void> {
  await page.keyboard.press('e')
  await page.getByRole('button', { name: 'Play in' }).click()
  await page.getByRole('heading', { name: 'Play in' }).waitFor()
}

// The MIDI messages for a key going down and coming up, and the keys
// the tests play.
const KEYS = { on: 0x90, off: 0x80, g5: 79, a5: 81, b5: 83, c6: 84 }

function namesAndLengths(score: Score, measure: number) {
  return firstVoice(score, measure)?.map((event) => [
    event.notes.map((note) => `${note.step}${note.octave}`).join('+'),
    event.duration.base,
  ])
}

test('playing in asks the browser for nothing until Start is pressed', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Asked')
  await openPlayIn(page)
  await page.getByLabel('From').selectOption('microphone')
  await page.getByLabel('From').selectOption('')
  await page.getByText('In steps, one by one').click()
  assert.deepEqual(await page.evaluate(() => window.standIn.asked), [])

  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('button', { name: 'Stop' }).waitFor()
  assert.deepEqual(await page.evaluate(() => window.standIn.asked), ['midi'])
  assert.deepEqual(errors, [])
})

test('closing the panel ends what was started from it', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Closed')
  await openPlayIn(page)
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Counting in').waitFor()
  await page.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Play in' }).click()
  await page.getByRole('button', { name: 'Start' }).waitFor()
  await page.getByRole('button', { name: 'Close' }).click()
  // The score is its own again: a typed note is written.
  await page.keyboard.press('n')
  await page.keyboard.press('g')
  assert.deepEqual(namesAndLengths(await savedScore(page, 'Closed'), 0), [
    ['G5', 'quarter'],
    ['', 'quarter'],
    ['', 'half'],
  ])
  assert.deepEqual(errors, [])
})

test('in steps, each key of a MIDI instrument writes a note at the cursor, and keys held together a chord', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Steps')
  await openPlayIn(page)
  await page.getByText('In steps, one by one').click()
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Each key writes a note.').waitFor()
  await page.evaluate(({ on, off, g5, a5, c6 }) => {
    const { send } = window.standIn
    send([on, g5, 90])
    // A key let go is also sent as one pressed with no force.
    send([on, g5, 0])
    // The sustain pedal going down.
    send([0xb0, 64, 127])
    send([on, a5, 90])
    send([on, c6, 90])
    send([off, a5, 0])
    send([off, c6, 0])
  }, KEYS)
  // The length is changed as it is for typed notes, and Escape ends it.
  await page.keyboard.press('6')
  await page.evaluate(({ on, b5 }) => window.standIn.send([on, b5, 90]), KEYS)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Start' }).waitFor()
  await page.evaluate(({ on, g5 }) => window.standIn.send([on, g5, 90]), KEYS)

  const score = await savedScore(page, 'Steps')
  assert.deepEqual(namesAndLengths(score, 0), [
    ['G5', 'quarter'],
    ['A5+C6', 'quarter'],
    ['B5', 'half'],
  ])
  assert.deepEqual(errors, [])
})

test('a take played to the click on a MIDI instrument is written into its measure, and undone in one step', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Take')
  await openPlayIn(page)
  await page.getByLabel('Tempo, in beats a minute').fill('120')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Counting in').waitFor()
  await page.waitForFunction(() => window.standIn.clicks.length >= 4)
  const clicks = await page.evaluate(() => window.standIn.clicks.slice(0, 4))
  const [first = { rate: 0, time: 0 }] = clicks
  // One measure of four quarters at 120 is counted in, its first click
  // at full speed and the others at half, which sounds lower.
  assert.deepEqual(
    clicks.map(({ rate, time }) => [
      rate,
      Math.round((time - first.time) * 1000),
    ]),
    [
      [1, 0],
      [0.5, 500],
      [0.5, 1000],
      [0.5, 1500],
    ],
  )
  await page.locator('.playhead').waitFor()
  // A typed note is refused while the take runs.
  await page.keyboard.press('n')
  await page.getByText('Playing in. Stop or Esc').waitFor()

  // G a little late, A a little early, and B held for two beats.
  await page.evaluate(
    ({ downbeat, on, off, g5, a5, b5 }) => {
      const { send } = window.standIn
      send([on, g5, 90], downbeat + 0.04)
      send([off, g5, 0], downbeat + 0.45)
      send([on, a5, 90], downbeat + 0.46)
      send([off, a5, 0], downbeat + 0.97)
      send([on, b5, 90], downbeat + 1.01)
      send([off, b5, 0], downbeat + 1.98)
    },
    { downbeat: first.time + 2, ...KEYS },
  )
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.getByRole('button', { name: 'Start' }).waitFor()
  assert.deepEqual(namesAndLengths(await savedScore(page, 'Take'), 0), [
    ['G5', 'quarter'],
    ['A5', 'quarter'],
    ['B5', 'half'],
  ])

  await page.keyboard.press('Control+z')
  assert.deepEqual(namesAndLengths(await savedScore(page, 'Take'), 0), [
    ['', 'whole'],
  ])
  assert.deepEqual(errors, [])
})

test('a MIDI instrument that is unplugged ends the take, with what was played kept', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Pulled')
  await openPlayIn(page)
  await page.getByLabel('Tempo, in beats a minute').fill('240')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('dialog').getByText('Playing in. Stop').waitFor()
  // The first beat's key is still down when the cable is pulled.
  await page.evaluate(({ on, g5 }) => {
    const { clicks, send, unplug } = window.standIn
    send([on, g5, 90], (clicks[0]?.time ?? 0) + 1)
    unplug()
  }, KEYS)
  await page.getByText('MIDI instrument disconnected').waitFor()
  await page.getByRole('button', { name: 'Start' }).waitFor()
  const [first] = namesAndLengths(await savedScore(page, 'Pulled'), 0) ?? []
  assert.equal(first?.[0], 'G5')
  assert.deepEqual(errors, [])
})

test('of several MIDI instruments, only the one played or the last one ends the take when unplugged', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Several')
  await openPlayIn(page)
  await page.evaluate(() => {
    window.standIn.plug('Spare One')
    window.standIn.plug('Spare Two')
  })
  await page.getByLabel('Tempo, in beats a minute').fill('240')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('dialog').getByText('Playing in. Stop').waitFor()
  await page.evaluate(({ on, off, g5, a5 }) => {
    const { clicks, send, unplug } = window.standIn
    const downbeat = (clicks[0]?.time ?? 0) + 1
    send([on, g5, 90], downbeat)
    unplug('Spare One')
    send([off, g5, 0], downbeat + 0.25)
    send([on, a5, 90], downbeat + 0.25)
    send([off, a5, 0], downbeat + 0.5)
  }, KEYS)
  // The notes played so far are written four times a second.
  await page.waitForTimeout(400)
  assert.equal(
    await page.getByRole('dialog').getByText('Playing in. Stop').isVisible(),
    true,
  )
  await page.evaluate(() => window.standIn.unplug())
  await page.getByText('MIDI instrument disconnected').waitFor()
  await page.getByRole('button', { name: 'Start' }).waitFor()
  const notes = namesAndLengths(await savedScore(page, 'Several'), 0)
  assert.deepEqual(notes?.slice(0, 2), [
    ['G5', 'quarter'],
    ['A5', 'quarter'],
  ])
  assert.deepEqual(errors, [])
})

test('a MIDI instrument another program holds is told of, and the others are heard', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'In use')
  await openPlayIn(page)
  await page.evaluate(() => window.standIn.plug('Taken Keys', true))
  await page.getByText('In steps, one by one').click()
  await page.getByRole('button', { name: 'Start' }).click()
  await page
    .getByText('Not heard, maybe in use elsewhere: Taken Keys.')
    .waitFor()
  await page.evaluate(({ on, g5 }) => window.standIn.send([on, g5, 90]), KEYS)
  await page.getByRole('button', { name: 'Stop' }).click()
  const notes = namesAndLengths(await savedScore(page, 'In use'), 0)
  assert.deepEqual(notes?.[0], ['G5', 'quarter'])

  // Chosen by itself, there is nothing to hear.
  await page.getByLabel('From').selectOption('Taken Keys')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('MIDI instrument busy').waitFor()
  await page.getByRole('button', { name: 'Start' }).waitFor()
  assert.deepEqual(errors, [])
})

test('with the chosen MIDI instrument gone and another connected, Start says so', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Another')
  await openPlayIn(page)
  // The first Start is when the browser tells the page their names.
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.getByLabel('From').selectOption('Test Keys')
  await page.evaluate(() => {
    window.standIn.unplug()
    window.standIn.plug('Other Keys')
  })
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('That MIDI instrument is gone').waitFor()
  assert.equal(await page.getByLabel('From').inputValue(), '')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Counting in').waitFor()
  assert.deepEqual(errors, [])
})

test('in steps, a key whose release is never heard does not hold the next notes to its chord', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Stuck')
  await openPlayIn(page)
  await page.getByText('In steps, one by one').click()
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Each key writes a note.').waitFor()
  await page.evaluate(({ on, g5 }) => window.standIn.send([on, g5, 90]), KEYS)
  await page.waitForTimeout(2100)
  await page.evaluate(({ on, off, a5, b5 }) => {
    const { send } = window.standIn
    send([on, a5, 90])
    send([off, a5, 0])
    send([on, b5, 90])
  }, KEYS)
  assert.deepEqual(namesAndLengths(await savedScore(page, 'Stuck'), 0), [
    ['G5', 'quarter'],
    ['A5', 'quarter'],
    ['B5', 'quarter'],
    ['', 'quarter'],
  ])
  assert.deepEqual(errors, [])
})

test('during a take nothing else changes the score, and the reason stays in sight', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Held')
  await openPlayIn(page)
  await page.getByRole('button', { name: 'Fingering' }).click()
  await page.getByLabel('Look up a chord').fill('C')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('dialog').getByText('Playing in. Stop').waitFor()
  await page
    .getByRole('button', { name: /^Insert C/ })
    .first()
    .click()
  const reason = page.locator('.status').getByText('Playing in. Stop or Esc')
  await reason.waitFor()
  // The notes played so far are written again four times a second.
  await page.waitForTimeout(900)
  assert.equal(await reason.isVisible(), true)
  await page.getByRole('button', { name: 'Stop' }).click()
  await reason.waitFor({ state: 'hidden' })
  assert.deepEqual(namesAndLengths(await savedScore(page, 'Held'), 0), [
    ['', 'whole'],
  ])
  assert.deepEqual(errors, [])
})

test('opening another popover does not end a take, and Escape then does', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await page.setViewportSize({ width: 1440, height: 900 })
  await newRecorderScore(page, 'Kept on')
  await openPlayIn(page)
  await page.getByRole('button', { name: 'Start' }).click()
  const stop = page.getByRole('button', { name: 'Stop' })
  await stop.waitFor()
  for (const name of ['Transpose', 'Options']) {
    await openFrom(page, name)
    assert.equal(await stop.isVisible(), true)
  }
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Start' }).waitFor()
  assert.deepEqual(errors, [])
})

test('a take leaves the playback at the speed its slider shows', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Slow')
  await page.keyboard.press('n')
  for (const key of ['g', 'a', 'b', 'a']) await page.keyboard.press(key)
  await page.keyboard.press('Escape')
  await page.getByRole('slider', { name: 'Playback speed' }).fill('0.5')
  await openPlayIn(page)
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Counting in').waitFor()
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.getByRole('button', { name: 'Close' }).click()
  await page.evaluate(() => {
    const { standIn } = window
    standIn.clicks = []
    const { start } = AudioScheduledSourceNode.prototype
    AudioScheduledSourceNode.prototype.start = function noted(when = 0) {
      standIn.clicks.push({ rate: 1, time: when })
      start.call(this, when)
    }
  })
  for (let note = 0; note < 3; note += 1) await page.keyboard.press('ArrowLeft')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.waitForTimeout(1200)
  const starts = await page.evaluate(() => [
    ...new Set(
      window.standIn.clicks.map(({ time }) => Math.round(time * 100) / 100),
    ),
  ])
  const [first = 0, second = 0] = starts.toSorted((a, b) => a - b)
  // A quarter at 120 lasts half a second, and twice that at half speed.
  assert.equal(Math.round((second - first) * 10) / 10, 1)
  assert.deepEqual(errors, [])
})

test('the tempo box can be emptied and typed in, and left empty takes the score’s tempo', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Tempo')
  await openPlayIn(page)
  const box = page.getByLabel('Tempo, in beats a minute')
  assert.equal(await box.inputValue(), '120')
  await box.focus()
  for (let key = 0; key < 3; key += 1) await page.keyboard.press('Delete')
  await page.keyboard.press('End')
  for (let key = 0; key < 3; key += 1) await page.keyboard.press('Backspace')
  assert.equal(await box.inputValue(), '')
  await page.keyboard.type('90')
  assert.equal(await box.inputValue(), '90')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Tab')
  assert.equal(await box.inputValue(), '120')

  // In 6/8 the same tempo is fewer beats, each a dotted quarter.
  await page.getByRole('button', { name: 'Close' }).click()
  await page.keyboard.press(':')
  await page.keyboard.type('time 6/8')
  await page.keyboard.press('Enter')
  await openPlayIn(page)
  assert.equal(await box.inputValue(), '80')
  assert.deepEqual(errors, [])
})

test('a MIDI take on a piano part goes to the selected staff, or to both when asked', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await page.getByRole('button', { name: 'New score' }).click()
  await page.getByLabel('Title').fill('Hands')
  await page.getByLabel('Instrument').selectOption('piano')
  await page.getByRole('button', { name: 'Make a score' }).click()
  await page.locator('.systems svg').first().waitFor()
  await openPlayIn(page)
  await page.getByLabel('Tempo, in beats a minute').fill('240')
  const oneStaff = page.getByLabel('This staff only')
  assert.equal(await oneStaff.isChecked(), true)
  // C3 and C5 together on the first beat, and what each staff then has.
  const take = async () => {
    await page.evaluate(() => {
      window.standIn.clicks = []
    })
    await page.getByRole('button', { name: 'Start' }).click()
    await page.getByRole('dialog').getByText('Playing in. Stop').waitFor()
    await page.evaluate(({ on, off }) => {
      const { clicks, send } = window.standIn
      const downbeat = (clicks[0]?.time ?? 0) + 1
      for (const key of [48, 72]) {
        send([on, key, 90], downbeat)
        send([off, key, 0], downbeat + 0.24)
      }
    }, KEYS)
    await page.getByRole('button', { name: 'Stop' }).click()
    const score = await savedScore(page, 'Hands')
    return score.parts[0]?.staves.map((staff) =>
      staff.measures[0]?.voices[0]?.events[0]?.notes.map(
        ({ step, octave }) => step + octave,
      ),
    )
  }
  assert.deepEqual(await take(), [['C3', 'C5'], []])
  await page.keyboard.press('Control+z')
  await page.getByText('Both, split at middle C').click()
  assert.deepEqual(await take(), [['C5'], ['C3']])
  assert.deepEqual(errors, [])
})

test('with measures selected on both staves, a take goes to both unless told otherwise', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await openSample(page, 'Ode to Joy')
  await openPlayIn(page)
  const both = page.getByLabel('Both, split at middle C')
  assert.equal(await both.isChecked(), false)
  await page.getByRole('button', { name: 'Close' }).click()
  await page.keyboard.press('m')
  await page.keyboard.press('m')
  await page.getByRole('button', { name: 'Play in' }).click()
  assert.equal(await both.isChecked(), true)
  await page.getByText('This staff only').click()
  assert.equal(await both.isChecked(), false)
  assert.deepEqual(errors, [])
})

test('where a piano take goes is kept for the next score', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await openSample(page, 'Ode to Joy')
  await openPlayIn(page)
  await page.getByText('Both, split at middle C').click()
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  await openPlayIn(page)
  const both = page.getByLabel('Both, split at middle C')
  assert.equal(await both.isChecked(), true)
  assert.deepEqual(errors, [])
})

test('a browser with no Web MIDI says so in words, and the score is still edited', async () => {
  const { page, errors } = await openApp(() => {
    Reflect.deleteProperty(Navigator.prototype, 'requestMIDIAccess')
  })
  await newRecorderScore(page, 'No MIDI')
  await openPlayIn(page)
  await page.getByRole('button', { name: 'Start' }).click()
  await page
    .getByText('No Web MIDI here. Use Chrome or Edge, or the microphone.')
    .waitFor()
  await page.getByRole('button', { name: 'Close' }).click()
  await page.keyboard.press('n')
  await page.keyboard.press('g')
  assert.deepEqual(namesAndLengths(await savedScore(page, 'No MIDI'), 0), [
    ['G5', 'quarter'],
    ['', 'quarter'],
    ['', 'half'],
  ])
  assert.deepEqual(errors, [])
})

test('with no MIDI instrument connected, Start says so and can be pressed again', async () => {
  const { page, errors } = await openApp(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      value: () => Promise.resolve({ inputs: new Map() }),
    })
  })
  await newRecorderScore(page, 'Unplugged')
  await openPlayIn(page)
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('No MIDI instrument is connected.').waitFor()
  assert.equal(
    await page.getByRole('button', { name: 'Start' }).isEnabled(),
    true,
  )
  assert.deepEqual(errors, [])
})

test('a take whose sound never starts says so, and Start can be pressed again', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await page.evaluate(() => {
    AudioContext.prototype.resume = () => new Promise(() => undefined)
  })
  await newRecorderScore(page, 'Silent')
  await openPlayIn(page)
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('the browser couldn’t start it').waitFor()
  assert.equal(
    await page.getByRole('button', { name: 'Start' }).isEnabled(),
    true,
  )
  assert.deepEqual(errors, [])
})

test('sound the browser refuses is no fault of a take that has no instrument', async () => {
  const { page, errors } = await openApp(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      value: () => Promise.resolve({ inputs: new Map() }),
    })
    AudioContext.prototype.resume = () =>
      Promise.reject(new DOMException('No device', 'InvalidStateError'))
  })
  await newRecorderScore(page, 'Refused')
  await openPlayIn(page)
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('No MIDI instrument is connected.').waitFor()
  assert.deepEqual(errors, [])
})

test('playing in is found, started, and stopped with the keys alone', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Keys')
  await page.keyboard.press('e')
  await page.keyboard.press('Control+k')
  await page.keyboard.type('play in')
  await page.keyboard.press('Enter')
  await page.getByRole('heading', { name: 'Play in' }).waitFor()
  const focused = () =>
    page.evaluate(() => document.activeElement?.textContent ?? '')
  assert.match(await focused(), /Every MIDI instrument/)
  // Tab goes through the panel's choices to its Start.
  for (let tabs = 0; tabs < 10 && (await focused()) !== 'Start'; tabs += 1) {
    await page.keyboard.press('Tab')
  }
  assert.equal(await focused(), 'Start')
  await page.keyboard.press('Enter')
  await page.getByText('Counting in').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Start' }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('heading', { name: 'Play in' }).waitFor({
    state: 'hidden',
  })
  assert.deepEqual(errors, [])
})

// Stands a tone in for the microphone: an A, with the harmonics a real
// instrument has, sounding from the moment the microphone is opened.
function tonePlayingA5(): void {
  Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
    value: async () => {
      const room = new AudioContext()
      await room.resume()
      const tone = new OscillatorNode(room, {
        type: 'sawtooth',
        frequency: 880,
      })
      const quiet = new GainNode(room, { gain: 0.2 })
      const heard = new MediaStreamAudioDestinationNode(room)
      tone.connect(quiet).connect(heard)
      tone.start()
      return heard.stream
    },
  })
}

// Leaves the first asking for the microphone open until the page hears that
// the user refuses it, and every later one open for good.
function microphoneAskedTwice(): void {
  Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' } })
  let isFirst = true
  Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
    value: () =>
      new Promise((_, reject) => {
        if (!isFirst) return
        isFirst = false
        window.addEventListener('owner-refuses', () =>
          reject(new DOMException('Refused', 'NotAllowedError')),
        )
      }),
  })
}

test('a microphone refused after another start asked for it leaves the page recording for that one', async () => {
  const { page, errors } = await openApp(microphoneAskedTwice)
  await newRecorderScore(page, 'Asked twice')
  await openPlayIn(page)
  await page.getByLabel('From').selectOption('microphone')
  const start = page.getByRole('button', { name: 'Start', exact: true })
  const stop = page.getByRole('button', { name: 'Stop', exact: true })
  const session = () => page.evaluate(() => navigator.audioSession?.type)
  await start.click()
  await page.waitForFunction(
    () => navigator.audioSession?.type === 'play-and-record',
  )
  await stop.click()
  await start.click()
  await stop.waitFor()
  await page.evaluate(() => window.dispatchEvent(new Event('owner-refuses')))
  await page.waitForTimeout(100)
  assert.equal(await session(), 'play-and-record')
  assert.deepEqual(errors, [])
})

// Stands in for what reads music, which has read one measure once the page
// is told that it is finished.
function readerThatFinishes(): void {
  window.Worker = class extends Worker {
    constructor() {
      super(URL.createObjectURL(new Blob([''])))
    }

    override postMessage() {
      const tell = (data: unknown) =>
        this.dispatchEvent(new MessageEvent('message', { data }))
      tell({ kind: 'reading', page: 1, of: 1, staves: 0 })
      const musicXml =
        '<score-partwise><part-list><score-part id="P1">' +
        '<part-name>Piano</part-name></score-part></part-list><part id="P1">' +
        '<measure><attributes><divisions>1</divisions></attributes><note>' +
        '<rest/><duration>4</duration></note></measure></part>' +
        '</score-partwise>'
      window.addEventListener('finished', () =>
        tell({ kind: 'read', read: { musicXml, pages: [] } }),
      )
    }
  }
}

test('a reading cancelled while its score is being saved leaves none in the library', async () => {
  const { page, errors } = await openApp(readerThatFinishes)
  await page.getByRole('button', { name: 'Import PDF' }).click()
  await page.getByLabel('PDF or photos').setInputFiles({
    name: 'Unwanted.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF'),
  })
  await page.getByRole('button', { name: 'Read', exact: true }).click()
  const cancel = page.getByRole('button', { name: 'Cancel' })
  // The page is told, and Cancel pressed, before the browser has stored
  // anything.
  await cancel.evaluate(async (button) => {
    window.dispatchEvent(new Event('finished'))
    for (let turn = 0; turn < 20; turn += 1) await Promise.resolve()
    if (button instanceof HTMLElement) button.click()
  })
  await assert.rejects(savedScore(page, 'Unwanted'))
  assert.deepEqual(errors, [])
})

// Stands in for a microphone in a quiet room, beside the speakers: it hears
// what the app plays. The browser asks the owner first, until the test
// lets the page have it.
function microphoneByTheSpeakers(): void {
  let ownerAllows = (): void => undefined
  const isAllowed = new Promise<void>((resolve) => {
    ownerAllows = resolve
  })
  const rooms = new Map<BaseAudioContext, MediaStreamAudioDestinationNode>()
  const standIn: Window['standIn'] = {
    asked: [],
    audio: undefined,
    clicks: [],
    send: () => undefined,
    unplug: () => undefined,
    plug: () => undefined,
    allow: () => ownerAllows(),
    play(hertz, from, to) {
      const { audio } = standIn
      const room = audio && rooms.get(audio)
      if (!room) return
      const tone = new OscillatorNode(audio, {
        type: 'sawtooth',
        frequency: hertz,
      })
      // Blown in and let go over a hundredth of a second.
      const breath = new GainNode(audio, { gain: 0 })
      breath.gain.setValueAtTime(0, from)
      breath.gain.linearRampToValueAtTime(0.2, from + 0.01)
      breath.gain.setValueAtTime(0.2, to - 0.01)
      breath.gain.linearRampToValueAtTime(0, to)
      tone.connect(breath).connect(room)
      tone.start(from)
      tone.stop(to)
    },
    strike(hertz, from, to) {
      const { audio } = standIn
      const room = audio && rooms.get(audio)
      if (!room) return
      // A struck string: three harmonics, the higher ones weaker and
      // sooner gone.
      for (const [harmonic, level] of [
        [1, 0.2],
        [2, 0.035],
        [3, 0.013],
      ] as const) {
        const tone = new OscillatorNode(audio, { frequency: hertz * harmonic })
        const string = new GainNode(audio, { gain: 0 })
        string.gain.setValueAtTime(0, from)
        string.gain.linearRampToValueAtTime(level, from + 0.005)
        string.gain.setTargetAtTime(0, from + 0.005, 1 / harmonic)
        string.gain.setValueAtTime(
          level * Math.exp(-(to - from) * harmonic),
          to - 0.02,
        )
        string.gain.linearRampToValueAtTime(0, to)
        tone.connect(string).connect(room)
        tone.start(from)
        tone.stop(to)
      }
    },
    tracks: [],
    speakers: 'Desk speakers',
    holdsTranscribing: false,
    transcribe: () => undefined,
  }
  window.standIn = standIn
  const post: (
    this: Worker,
    message: unknown,
    transfer: Transferable[],
  ) => void = Worker.prototype.postMessage
  Object.defineProperty(Worker.prototype, 'postMessage', {
    value(this: Worker, message: { kind?: string }, transfer: Transferable[]) {
      const send = () => post.call(this, message, transfer)
      if (standIn.holdsTranscribing && message.kind === 'transcribe') {
        standIn.transcribe = send
      } else {
        send()
      }
    },
  })
  window.AudioContext = class extends AudioContext {
    constructor(options?: AudioContextOptions) {
      super(options)
      standIn.audio = this
      rooms.set(this, new MediaStreamAudioDestinationNode(this))
    }
  }
  const connect: (this: AudioNode, to: AudioNode) => AudioNode =
    AudioNode.prototype.connect
  Object.defineProperty(AudioNode.prototype, 'connect', {
    value(this: AudioNode, to: AudioNode) {
      const room = rooms.get(this.context)
      if (to instanceof AudioDestinationNode && room) connect.call(this, room)
      return connect.call(this, to)
    },
  })
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function startNoted(when = 0) {
    standIn.clicks.push({ rate: this.playbackRate.value, time: when })
    start.call(this, when)
  }
  Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
    value: async () => {
      standIn.asked.push('microphone')
      await isAllowed
      const [heard] = standIn.audio
        ? (rooms.get(standIn.audio)?.stream.getAudioTracks() ?? [])
        : []
      if (!heard) throw new Error('The page has no sound to hear')
      const track = heard.clone()
      track.getSettings = () => ({ deviceId: 'desk-microphone' })
      // Firefox hands an event a script makes on a track to no listener,
      // so this one listens, and is told, through a target that does.
      const told = new EventTarget()
      Object.defineProperties(track, {
        addEventListener: { value: told.addEventListener.bind(told) },
        dispatchEvent: { value: told.dispatchEvent.bind(told) },
      })
      standIn.tracks.push(track)
      return new MediaStream([track])
    },
  })
  Object.defineProperty(MediaDevices.prototype, 'enumerateDevices', {
    value: () =>
      Promise.resolve(
        [
          ['default', `Default - ${standIn.speakers}`],
          ['speakers', 'Desk speakers'],
          ['headphones', 'Headphones'],
        ].map(([deviceId, label]) => ({
          kind: 'audiooutput',
          deviceId,
          label,
        })),
      ),
  })
}

async function startFromMicrophone(page: Page): Promise<void> {
  await openPlayIn(page)
  await page.getByLabel('From').selectOption('microphone')
  await page.getByRole('button', { name: 'Start' }).click()
}

// The ways out of a take, each leaving the page where a take that went on
// would be seen.
const WAYS_OUT: [string, (page: Page) => Promise<void>][] = [
  ['Stop', (page) => page.getByRole('button', { name: 'Stop' }).click()],
  ['Escape', (page) => page.keyboard.press('Escape')],
  ['Close', (page) => page.getByRole('button', { name: 'Close' }).click()],
  [
    'leaving the score',
    async (page) => {
      await page.getByRole('link', { name: 'Back to the library' }).click()
      await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
    },
  ],
]

for (const [way, leave] of WAYS_OUT) {
  test(`${way} while the browser asks for the microphone keeps the take from starting`, async () => {
    const { page, errors } = await openApp(microphoneByTheSpeakers)
    await newRecorderScore(page, 'Asked')
    await startFromMicrophone(page)
    await page.waitForFunction(() => window.standIn.asked.length === 1)
    await leave(page)
    await page.evaluate(() => window.standIn.allow())
    await page.waitForFunction(() => window.standIn.tracks.length === 1)
    await page.waitForTimeout(600)
    const { state, clicks } = await page.evaluate(() => ({
      state: window.standIn.tracks[0]?.readyState,
      clicks: window.standIn.clicks.length,
    }))
    assert.equal(state, 'ended')
    assert.equal(clicks, 0)
    assert.equal(await page.locator('.playhead').isVisible(), false)
    assert.deepEqual(errors, [])
  })

  test(`${way} while the delay is measured keeps the take from starting`, async () => {
    const { page, errors } = await openApp(microphoneByTheSpeakers)
    await newRecorderScore(page, 'Measured')
    await startFromMicrophone(page)
    await page.evaluate(() => window.standIn.allow())
    await page.getByText('Measuring the microphone’s delay').waitFor()
    await leave(page)
    const clicks = () => page.evaluate(() => window.standIn.clicks.length)
    const before = await clicks()
    // The measuring would have ended by now, and the count begun.
    await page.waitForTimeout(3200)
    assert.equal(await clicks(), before)
    assert.equal(
      await page.evaluate(() => window.standIn.tracks[0]?.readyState),
      'ended',
    )
    assert.equal(await page.locator('.playhead').isVisible(), false)
    assert.deepEqual(errors, [])
  })
}

test('the delay is measured once for the speakers in use, and again for others', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newRecorderScore(page, 'Delay')
  await page.evaluate(() => window.standIn.allow())
  await startFromMicrophone(page)
  const measuring = page.getByText('Measuring the microphone’s delay')
  await measuring.waitFor()
  await page.getByText('Counting in').waitFor()
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.getByText('Delay measured').waitFor()

  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Counting in').or(measuring).waitFor()
  assert.equal(await measuring.isVisible(), false)
  await page.getByRole('button', { name: 'Stop' }).click()

  await page.evaluate(() => {
    window.standIn.speakers = 'Headphones'
  })
  await page.getByRole('button', { name: 'Start' }).click()
  await measuring.waitFor()
  assert.deepEqual(errors, [])
})

test('a browser with an audio session is told the page records as well as plays while the microphone is open, and only then', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await page.addInitScript(audioSession)
  await page.reload()
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
  await newRecorderScore(page, 'Session')
  await page.evaluate(() => window.standIn.allow())
  const session = () => page.evaluate(() => navigator.audioSession?.type)
  await startFromMicrophone(page)
  await page.getByText('Measuring the microphone’s delay').waitFor()
  assert.equal(await session(), 'play-and-record')
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.getByRole('button', { name: 'Start' }).waitFor()
  assert.equal(await session(), 'playback')
  assert.deepEqual(errors, [])
})

test('a microphone that is unplugged ends the take and says so', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newRecorderScore(page, 'Unplugged microphone')
  await page.evaluate(() => window.standIn.allow())
  await startFromMicrophone(page)
  await page.getByText('Counting in').waitFor()
  await page.evaluate(() =>
    window.standIn.tracks[0]?.dispatchEvent(new Event('ended')),
  )
  await page.getByText('Microphone disconnected').waitFor()
  await page.getByRole('button', { name: 'Start' }).waitFor()
  assert.deepEqual(errors, [])
})

for (const [name, message] of [
  ['NotAllowedError', 'The browser didn’t allow it.'],
  ['NotReadableError', 'Microphone busy'],
  ['NotFoundError', 'No microphone was found.'],
] as const) {
  test(`a microphone refused with ${name} is told in its own words`, async () => {
    const { page, errors } = await openApp()
    await page.evaluate((refusal) => {
      Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
        value: () => Promise.reject(new DOMException('', refusal)),
      })
    }, name)
    await newRecorderScore(page, 'Refused')
    await startFromMicrophone(page)
    await page.getByText(message).waitFor()
    await page.getByRole('button', { name: 'Start' }).waitFor()
    assert.deepEqual(errors, [])
  })
}

test('a part of the app that fails to load is told as that, and the microphone is let go', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newRecorderScore(page, 'Not loaded')
  await page.evaluate(() => {
    AudioWorklet.prototype.addModule = () =>
      Promise.reject(new DOMException('', 'AbortError'))
    window.standIn.allow()
  })
  await startFromMicrophone(page)
  await page.getByText('The listener didn’t load').waitFor()
  assert.equal(
    await page.evaluate(() => window.standIn.tracks[0]?.readyState),
    'ended',
  )
  assert.deepEqual(errors, [])
})

test('a line played into the microphone is written at its pitches, a note tongued again as another', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newRecorderScore(page, 'Played')
  await page.evaluate(() => window.standIn.allow())
  await openPlayIn(page)
  await page.getByLabel('From').selectOption('microphone')
  await page.getByLabel('Tempo, in beats a minute').fill('120')
  await page.getByRole('button', { name: 'Start' }).click()
  // Four clicks measure the delay, and the fifth starts the count.
  await page.waitForFunction(() => window.standIn.clicks.length >= 5)
  await page.evaluate(() => {
    const { clicks, play } = window.standIn
    const downbeat = (clicks[4]?.time ?? 0) + 2
    // G5, then A5 twice with no gap between.
    play(784, downbeat, downbeat + 0.5)
    play(880, downbeat + 0.5, downbeat + 1)
    play(880, downbeat + 1, downbeat + 1.9)
  })
  await page.locator('.playhead').waitFor()
  await page.waitForTimeout(4300)
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.getByRole('button', { name: 'Start' }).waitFor()
  assert.deepEqual(namesAndLengths(await savedScore(page, 'Played'), 0), [
    ['G5', 'quarter'],
    ['A5', 'quarter'],
    ['A5', 'half'],
  ])
  assert.deepEqual(errors, [])
})

// The notes of each staff's measures, with their lengths.
function staffMeasures(score: Score) {
  return score.parts[0]?.staves.map((staff) =>
    staff.measures.map((measure) =>
      measure.voices[0]?.events.map((event) => [
        event.notes.map((note) => `${note.step}${note.octave}`).join('+'),
        event.duration.base,
      ]),
    ),
  )
}

async function newPianoScore(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'New score' }).click()
  await page.getByLabel('Title').fill(title)
  await page.getByLabel('Instrument').selectOption('piano')
  await page.getByLabel('Measures').fill('2')
  await page.getByRole('button', { name: 'Make a score' }).click()
  await page.locator('.systems svg').first().waitFor()
}

// Starts a recorded take at 120 on both staves of a piano, with the click
// silent after the count, and plays two measures into the microphone:
// C4 and E4 together, G4, A4, then D4 and F4 together, and B3.
async function recordTwoMeasures(page: Page): Promise<void> {
  await page.evaluate(() => window.standIn.allow())
  await openPlayIn(page)
  await page.getByLabel('From').selectOption('recording')
  await page.getByLabel('Tempo, in beats a minute').fill('120')
  await page.getByText('Click after the count').click()
  await page.getByText('Both, split at middle C').click()
  await page.getByRole('button', { name: 'Start' }).click()
  // Four clicks measure the delay, and the fifth starts the count.
  await page.waitForFunction(() => window.standIn.clicks.length >= 5)
  await page.evaluate(() => {
    const { clicks, strike } = window.standIn
    const downbeat = (clicks[4]?.time ?? 0) + 2
    const notes = [
      [261.63, 0, 1],
      [329.63, 0, 1],
      [392, 1, 1.5],
      [440, 1.5, 2],
      [293.66, 2, 3],
      [349.23, 2, 3],
      [246.94, 3, 4],
    ] as const
    for (const [hertz, from, to] of notes) {
      strike(hertz, downbeat + from, downbeat + to - 0.04)
    }
  })
  await page.getByText('Recording. Stop').waitFor()
}

const EMPTY_MEASURE = [['', 'whole']]

// The two measures it plays, as they are written.
const TWO_MEASURES = [
  [
    [
      ['C4+E4', 'half'],
      ['G4', 'quarter'],
      ['A4', 'quarter'],
    ],
    [
      ['D4+F4', 'half'],
      ['', 'half'],
    ],
  ],
  [
    EMPTY_MEASURE,
    [
      ['', 'half'],
      ['B3', 'half'],
    ],
  ],
]

test('a passage recorded from the microphone is written with its chords on both staves, as one step for Undo', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newPianoScore(page, 'Recorded')
  await recordTwoMeasures(page)
  await page.waitForTimeout(4500)
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.getByRole('button', { name: 'Start' }).waitFor()
  assert.deepEqual(
    staffMeasures(await savedScore(page, 'Recorded')),
    TWO_MEASURES,
  )
  assert.equal(
    await page.evaluate(() => window.standIn.tracks[0]?.readyState),
    'ended',
  )
  await page.keyboard.press('Control+z')
  assert.deepEqual(staffMeasures(await savedScore(page, 'Recorded')), [
    [EMPTY_MEASURE, EMPTY_MEASURE],
    [EMPTY_MEASURE, EMPTY_MEASURE],
  ])
  assert.deepEqual(errors, [])
})

const EMPTY_STAVES = [
  [EMPTY_MEASURE, EMPTY_MEASURE],
  [EMPTY_MEASURE, EMPTY_MEASURE],
]

// Waits until a take is over, whether the panel is open or not.
async function takeIsOver(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: 'Start', includeHidden: true })
    .waitFor({ state: 'attached' })
}

test('opening Options and Transpose while a take is recorded leaves it going, and Escape then ends and writes it', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await page.setViewportSize({ width: 1440, height: 900 })
  await newPianoScore(page, 'Kept on')
  await recordTwoMeasures(page)
  for (const name of ['Transpose', 'Options']) {
    await openFrom(page, name)
    assert.equal(await page.getByText('Recording. Stop').isVisible(), true)
  }
  await page.waitForTimeout(4500)
  await page.keyboard.press('Escape')
  await takeIsOver(page)
  assert.deepEqual(
    staffMeasures(await savedScore(page, 'Kept on')),
    TWO_MEASURES,
  )
  assert.deepEqual(errors, [])
})

test('closing the panel while a take is recorded ends it and writes it', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newPianoScore(page, 'Closed')
  await recordTwoMeasures(page)
  await page.waitForTimeout(4500)
  await page.getByRole('button', { name: 'Close' }).click()
  await takeIsOver(page)
  assert.deepEqual(
    staffMeasures(await savedScore(page, 'Closed')),
    TWO_MEASURES,
  )
  assert.equal(
    await page.evaluate(() => window.standIn.tracks[0]?.readyState),
    'ended',
  )
  assert.deepEqual(errors, [])
})

test('while a recorded take is written down, only Cancel is there to drop it: Escape, other popovers, and closing the panel let it finish', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await page.setViewportSize({ width: 1440, height: 900 })
  await newPianoScore(page, 'Finished')
  await recordTwoMeasures(page)
  await page.evaluate(() => {
    window.standIn.holdsTranscribing = true
  })
  await page.waitForTimeout(4500)
  // The first Escape ends the recording.
  await page.keyboard.press('Escape')
  const writing = page.getByText('Writing it down. Cancel drops it.')
  await writing.waitFor()
  await page.getByRole('progressbar').waitFor()
  assert.equal(await page.getByRole('button', { name: 'Stop' }).count(), 0)
  for (const name of ['Transpose', 'Options']) {
    await openFrom(page, name)
    assert.equal(await writing.isVisible(), true)
  }
  // The next closes Options, and one more has nothing to do.
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  assert.equal(await writing.isVisible(), true)
  await page
    .getByRole('dialog', { name: 'Play in' })
    .getByRole('button', { name: 'Close' })
    .click()

  // The score waits for it, and an edit is told what for.
  await page.getByRole('button', { name: 'Add a measure after' }).click()
  const reason = page
    .locator('.status')
    .getByText('Cancel in “Play in” drops it.')
  await reason.waitFor()
  await page.evaluate(() => window.standIn.transcribe())
  await takeIsOver(page)
  await reason.waitFor({ state: 'hidden' })
  assert.deepEqual(
    staffMeasures(await savedScore(page, 'Finished')),
    TWO_MEASURES,
  )
  assert.deepEqual(errors, [])
})

test('a recording in which nothing is heard is told of on the status line when the panel is closed', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newPianoScore(page, 'Silent')
  await page.evaluate(() => window.standIn.allow())
  await openPlayIn(page)
  await page.getByLabel('From').selectOption('recording')
  await page.getByText('Click after the count').click()
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Recording. Stop').waitFor()
  await page.getByRole('button', { name: 'Close' }).click()
  await page.locator('.status').getByText('No notes heard').waitFor()
  assert.deepEqual(errors, [])
})

test('a microphone unplugged while its delay is measured for a recorded take is told of as that', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newPianoScore(page, 'Unplugged')
  await page.evaluate(() => window.standIn.allow())
  await openPlayIn(page)
  await page.getByLabel('From').selectOption('recording')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Measuring the microphone’s delay').waitFor()
  await page.evaluate(() =>
    window.standIn.tracks[0]?.dispatchEvent(new Event('ended')),
  )
  await page.getByRole('button', { name: 'Start' }).waitFor()
  await page.getByText('Microphone disconnected').waitFor()
  assert.deepEqual(errors, [])
})

// The ways to drop a recorded take, each leaving the page where a take
// that went on would be seen.
const WAYS_TO_DROP = WAYS_OUT.filter(
  ([way]) => way === 'leaving the score',
).concat([
  ['Cancel', (page) => page.getByRole('button', { name: 'Cancel' }).click()],
])

for (const [way, leave] of WAYS_TO_DROP) {
  test(`${way} while a take is recorded drops it: nothing is written, and the microphone is let go`, async () => {
    const { page, errors } = await openApp(microphoneByTheSpeakers)
    await newPianoScore(page, 'Dropped')
    await recordTwoMeasures(page)
    await page.waitForTimeout(1500)
    await leave(page)
    // The recording would have been written by now.
    await page.waitForTimeout(1500)
    assert.equal(
      await page.evaluate(() => window.standIn.tracks[0]?.readyState),
      'ended',
    )
    assert.equal(await page.locator('.playhead').isVisible(), false)
    assert.deepEqual(
      staffMeasures(await savedScore(page, 'Dropped')),
      EMPTY_STAVES,
    )
    assert.deepEqual(errors, [])
  })

  test(`${way} while a recorded take is written down drops it and ends the worker that heard it`, async () => {
    const { page, errors } = await openApp(microphoneByTheSpeakers)
    await newPianoScore(page, 'Dropped')
    await recordTwoMeasures(page)
    await page.evaluate(() => {
      window.standIn.holdsTranscribing = true
    })
    await page.waitForTimeout(1500)
    await page.getByRole('button', { name: 'Stop' }).click()
    await page.getByText('Writing it down').waitFor()
    assert.equal(
      await page.evaluate(() => window.standIn.tracks[0]?.readyState),
      'ended',
    )
    const [worker] = page.workers()
    assert.ok(worker)
    await Promise.all([worker.waitForEvent('close'), leave(page)])
    assert.deepEqual(
      staffMeasures(await savedScore(page, 'Dropped')),
      EMPTY_STAVES,
    )
    assert.deepEqual(errors, [])
  })
}

test('the panel says what a recorded take is for, what to expect of it, and where the recording goes', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newPianoScore(page, 'Words')
  await openPlayIn(page)
  await page.getByLabel('From').selectOption({
    label: 'Microphone, chords (slower)',
  })
  for (const words of [
    'Play to the click, with headphones on. Expect mistakes.',
    'Nothing recorded leaves this page.',
  ]) {
    await page.locator('#play-in').getByText(words).waitFor()
  }
  await page.getByRole('button', { name: 'Help: Playing in' }).click()
  for (const words of [
    'Chords: for chords and two hands, on a piano or a guitar.',
    'about one note in ten is missing, and one in thirteen was never played',
    'A measure with a note it was unsure of is listed to check until you change it or pass it as right.',
    'Slow, steady playing to the click reads best.',
    'Wear headphones for the click, or turn it off after the count',
    'The first time, about 1 MB is fetched for chords, then kept for use with no network.',
    'Nothing recorded leaves this page, and the recording is dropped once its notes are written.',
  ]) {
    await page.locator('#help').getByText(words).waitFor()
  }
  // Escape closes Help, and leaves the panel it stands over.
  await page.keyboard.press('Escape')
  await page.locator('#help').waitFor({ state: 'hidden' })
  assert.equal(await page.locator('#play-in').isVisible(), true)
  // Choosing it asks the browser for nothing, and starts no transcriber.
  assert.deepEqual(await page.evaluate(() => window.standIn.asked), [])
  assert.deepEqual(errors, [])
})

test('a measure a take was unsure of is tinted until it is changed, or passed as right', async () => {
  const take = {
    notes: [
      { midi: 72, start: 0, end: 2 },
      { midi: 74, start: 2, end: 4, isUnsure: true },
      { midi: 76, start: 4, end: 6, isUnsure: true },
    ],
    tempo: 120,
    grid: 'eighth' as const,
  }
  const blank = newScore({
    id: 'unsure',
    title: 'Unsure',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 3,
  })
  const first = { part: 0, staff: 0, measure: 0, voice: 0 }
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles({
    name: 'Unsure.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(writeTake(blank, take, first))),
  })
  await page.locator('.systems svg').first().waitFor()
  const tinted = page.locator('.overlay .unsure')
  assert.equal(await tinted.count(), 2)

  // The next problem is the second measure, whose note is moved up a step.
  await page.keyboard.press('e')
  await page.keyboard.press('F8')
  await page.keyboard.press('ArrowUp')
  assert.equal(await tinted.count(), 1)
  await page.keyboard.press('Control+z')
  assert.equal(await tinted.count(), 2)

  // Passed as right, it is the third measure's turn, and then none's.
  await page.keyboard.press('Enter')
  assert.equal(await tinted.count(), 1)
  await page.keyboard.press('Enter')
  assert.equal(await tinted.count(), 0)
  assert.deepEqual(errors, [])
})

test("with a sound that drowns the delay's clicks, the take says so and goes on", async () => {
  const { page, errors } = await openApp(tonePlayingA5)
  await newRecorderScore(page, 'Drowned')
  await startFromMicrophone(page)
  await page.getByText('Measuring the microphone’s delay').waitFor()
  // A steady tone drowns the test's clicks, as headphones would.
  await page.getByText('Clicks not heard').waitFor()
  await page.locator('.playhead').waitFor()
  assert.deepEqual(errors, [])
})

// Opens the accompaniment from a file, ready to edit, with the first rest
// of its right hand selected.
async function openAccompaniment(page: Page): Promise<void> {
  await page.locator('input[type=file]').setInputFiles({
    name: 'Accompaniment.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(accompaniment())),
  })
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('e')
}

// Each voice of a measure of a staff of the saved accompaniment, as
// 'r:quarter C3+E3+G3:half', with a rest that is not printed in
// parentheses.
async function savedVoices(
  page: Page,
  staff: number,
  measure: number,
): Promise<string[]> {
  const score = await savedScore(page, 'Accompaniment')
  const voices = score.parts[0]?.staves[staff]?.measures[measure]?.voices ?? []
  return voices.map(({ events }) =>
    events
      .map((event) => {
        const names =
          event.notes.map((n) => `${n.step}${n.octave}`).join('+') || 'r'
        const { base, dots } = event.duration
        const one = `${names}:${base}${'.'.repeat(dots)}`
        return event.hidden ? `(${one})` : one
      })
      .join(' '),
  )
}

// How many rests of the saved accompaniment are printed.
async function savedRests(page: Page): Promise<number> {
  const score = await savedScore(page, 'Accompaniment')
  return (score.parts[0]?.staves ?? [])
    .flatMap(({ measures }) => measures)
    .flatMap(({ voices }) => voices)
    .flatMap(({ events }) => events)
    .filter(({ notes, hidden }) => notes.length === 0 && !hidden).length
}

test('Delete on a rest holds the note before it through it, or says why the rest stays', async () => {
  const { page, errors } = await openApp()
  await openAccompaniment(page)
  for (const key of ['j', 'l', 'Delete']) await page.keyboard.press(key)
  assert.deepEqual(await savedVoices(page, 1, 0), [
    'C1:half G1:quarter r:quarter',
  ])
  await page.keyboard.press('u')
  assert.deepEqual(await savedVoices(page, 1, 0), [
    'C1:quarter r:quarter G1:quarter r:quarter',
  ])
  // The rest that starts the right hand's second measure has no note
  // before it.
  for (const key of ['k', ']', 'Backspace']) await page.keyboard.press(key)
  assert.equal(
    await page.locator('.status .notice').textContent(),
    'No note before it to hold. Type a note over it in Notes.',
  )
  assert.deepEqual(errors, [])
})

test('Delete held down takes the selected rest out and nothing after it', async () => {
  const { page, errors } = await openApp()
  await openAccompaniment(page)
  for (const key of ['j', 'l']) await page.keyboard.press(key)
  // Pressed again without being let go, a key repeats.
  for (let press = 0; press < 5; press += 1) await page.keyboard.down('Delete')
  await page.keyboard.up('Delete')
  assert.deepEqual(await savedVoices(page, 1, 0), [
    'C1:half G1:quarter r:quarter',
  ])
  assert.equal(
    await page.locator('.status .notice').textContent(),
    'The note lasts through the rest now.',
  )
  assert.deepEqual(errors, [])
})

test('Ctrl+A selects the whole score, and Shift+R and Shift+X change every selected note in one undo step', async () => {
  const { page, errors } = await openApp()
  await openAccompaniment(page)
  assert.equal(await savedRests(page), 122)
  await page.keyboard.press('Control+a')
  assert.equal(
    await page.locator('.status .mode-detail').textContent(),
    'measures 1 to 37 of 37 · both staves',
  )
  await page.keyboard.press('Shift+R')
  assert.equal(await savedRests(page), 35)
  assert.deepEqual(await savedVoices(page, 0, 1), [
    'r:quarter C3+E3+A3:half E3+A3+C4:quarter',
  ])
  await page.keyboard.press('u')
  assert.equal(await savedRests(page), 122)

  // The same from the command list, on the first three measures of the
  // left hand.
  for (const key of ['Escape', 'Home', 'j', 'm', '}', '}', 'Control+k']) {
    await page.keyboard.press(key)
  }
  await page
    .getByRole('combobox', { name: 'Search commands' })
    .fill('hold notes through')
  await page.keyboard.press('Enter')
  assert.deepEqual(await savedVoices(page, 1, 2), ['F1:half C2:half'])
  assert.deepEqual(await savedVoices(page, 1, 3), [
    'G1:quarter r:quarter D2:quarter r:quarter',
  ])
  await page.keyboard.press('Shift+X')
  assert.deepEqual(await savedVoices(page, 1, 2), [
    'F1:quarter r:quarter C2:quarter r:quarter',
  ])
  assert.equal(await savedRests(page), 122)
  assert.deepEqual(errors, [])
})

test('Shift+M makes one voice of two, from the command list too, and a deleted rest of a second voice is no longer drawn', async () => {
  const { page, errors } = await openApp()
  await openAccompaniment(page)
  await page.keyboard.press('Control+k')
  await page
    .getByRole('combobox', { name: 'Search commands' })
    .fill('make this staff one voice')
  await page.keyboard.press('Enter')
  assert.deepEqual(await savedVoices(page, 0, 0), [
    'r:quarter C3+E3+G3:quarter r:quarter E3+G3+C4:quarter',
  ])
  await page.keyboard.press('Shift+M')
  assert.equal(
    await page.locator('.status .notice').textContent(),
    'The staff has one voice here already.',
  )

  await page.keyboard.press('$')
  for (let back = 0; back < 5; back += 1) await page.keyboard.press('[')
  await page.keyboard.press('Control+Alt+2')
  const quarterRests = () =>
    page
      .locator('.systems svg text')
      .evaluateAll(
        (all) =>
          all.filter((text) => text.textContent?.includes('\uE4E5')).length,
      )
  const drawn = await quarterRests()
  await page.keyboard.press('Backspace')
  assert.deepEqual(await savedVoices(page, 0, 31), [
    'r:half r:quarter D3+G3+B3:quarter',
    '(r:quarter) B2+D3+G3:quarter r:half',
  ])
  assert.equal(await quarterRests(), drawn - 1)
  await page.keyboard.press('Shift+M')
  assert.deepEqual(await savedVoices(page, 0, 31), [
    'r:quarter B2+D3+G3:quarter r:quarter D3+G3+B3:quarter',
  ])
  assert.deepEqual(errors, [])
})

test('a length key gives its length to every selected note, and the measure keys select to the ends of the score', async () => {
  const { page, errors } = await openApp()
  await openAccompaniment(page)
  for (const key of ['j', 'v', 'l', 'l', 'l', '6', 'Escape']) {
    await page.keyboard.press(key)
  }
  assert.deepEqual(await savedVoices(page, 1, 0), ['C1:half G1:half'])
  const detail = page.locator('.status .mode-detail')
  for (const key of [']', ']', 'm', '}', '}']) await page.keyboard.press(key)
  assert.equal(await detail.textContent(), 'measures 3 to 5 of 37')
  await page.keyboard.press('{')
  assert.equal(await detail.textContent(), 'measures 3 to 4 of 37')
  await page.keyboard.press('Shift+End')
  assert.equal(await detail.textContent(), 'measures 3 to 37 of 37')
  await page.keyboard.press('Shift+Home')
  assert.equal(await detail.textContent(), 'measures 1 to 3 of 37')
  assert.deepEqual(errors, [])
})

test('the piano keys are shown for a mouse when they are asked for, and a click writes a note', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Clicked')
  await page.keyboard.press('n')
  const piano = page.getByRole('group', { name: 'Piano keys' })
  assert.equal(await piano.count(), 0)
  const button = page.getByRole('button', { name: /^Piano keys/ })
  await button.click()
  assert.equal(await button.getAttribute('aria-pressed'), 'true')
  await piano.getByRole('button', { name: 'G5', exact: true }).click()
  await piano
    .getByRole('button', { name: 'F♯5' })
    .click({ position: { x: 9, y: 9 } })
  const events = firstVoice(await savedScore(page, 'Clicked'), 0)
  assert.deepEqual(
    events?.slice(0, 2).map(({ notes }) => notes.map((n) => n.step + n.alter)),
    [['G0'], ['F1']],
  )
  await button.click()
  assert.equal(await piano.count(), 0)
  assert.deepEqual(errors, [])
})

test('the piano keys are shown in every mode, View too, light what is selected or sounds, and write a note only in Notes', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const piano = page.getByRole('group', { name: 'Piano keys' })
  const button = page.getByRole('button', { name: /^Piano keys/ })
  const key = (name: string) => piano.getByRole('button', { name, exact: true })
  const lit = () =>
    piano
      .locator('[data-lit]')
      .evaluateAll((keys) => keys.map((one) => one.getAttribute('aria-label')))
  assert.equal(await button.getAttribute('aria-disabled'), null)
  await button.click()
  assert.equal(await button.getAttribute('aria-pressed'), 'true')
  for (const pressed of ['Home', 'm']) await page.keyboard.press(pressed)
  assert.deepEqual(await lit(), ['E4', 'F4', 'G4'])

  // While the score plays, the left hand's chord is lit with the melody.
  await page.keyboard.press('Space')
  await piano.locator('[data-lit][data-midi="48"]').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Play' }).waitFor()

  // A key sounds and writes nothing while viewing, and in Normal. In Notes
  // it writes over the note the cursor is on, the last that was selected.
  await key('A4').click()
  await page.keyboard.press('e')
  await piano.waitFor()
  await key('A4').click()
  const melody = (score: Score) =>
    firstVoice(score, 0)?.map(({ notes }) => notes.map((n) => n.step).join())
  assert.deepEqual(melody(await savedScore(page, 'Ode to Joy')), [
    ...['E', 'E', 'F', 'G'],
  ])
  await page.keyboard.press('n')
  await key('A4').click()
  assert.deepEqual(melody(await savedScore(page, 'Ode to Joy')), [
    ...['E', 'E', 'F', 'A'],
  ])
  await page.keyboard.press('z')
  await piano.waitFor()
  await button.click()
  assert.equal(await piano.count(), 0)
  assert.deepEqual(errors, [])
})

test('a piano key sounds and changes nothing in any mode but Notes, whatever is selected, nor in a score from a link', async () => {
  const { page, errors } = await openApp(pianoNoted)
  await openSample(page, 'Ode to Joy')
  await page.getByRole('button', { name: /^Piano keys/ }).click()
  const mode = page.locator('.status .mode')
  const assertOnlySounds = async (on: Page, where: string) => {
    const before = (await pianoNotes(on)).length
    await on
      .getByRole('group', { name: 'Piano keys' })
      .getByRole('button', { name: 'A4', exact: true })
      .click()
    const made = (await pianoNotes(on)).slice(before)
    assert.deepEqual(
      made.map(({ hertz }) => hertz),
      [440],
      where,
    )
    assert.equal(await on.locator('.status .notice').count(), 0, where)
  }
  await assertOnlySounds(page, 'View')
  for (const [name, keys] of [
    ['Normal', ['e']],
    ['Fingers', ['#']],
    ['Lyrics', ['Escape', 'w']],
    ['Chords', ['Escape', 'q']],
    ['Measures', ['Escape', 'm']],
    ['Select', ['Escape', 'v', 'l']],
  ] as const) {
    for (const key of keys) await page.keyboard.press(key)
    assert.equal(await mode.textContent(), name)
    await assertOnlySounds(page, name)
  }
  await page.keyboard.press('Escape')
  const { leftHand } = await firstLine(page)
  const [low] = leftHand
  assert.ok(low)
  await page.mouse.click(low.x, low.y)
  await page.locator('.overlay .picked').first().waitFor()
  await assertOnlySounds(page, 'one note of a chord')

  // The words as text have the room under the score to themselves.
  await openVersesAsText(page)
  await versesBox(page).waitFor()
  assert.equal(await page.getByRole('group', { name: 'Piano keys' }).count(), 0)
  assert.deepEqual(
    (await savedScore(page, 'Ode to Joy')).parts,
    odeToJoy().parts,
  )

  const linked = await openLink(linkTo(odeToJoy()))
  await linked.page.evaluate(pianoNoted)
  await linked.page.locator('.systems svg').first().waitFor()
  await linked.page.getByRole('button', { name: /^Piano keys/ }).click()
  await assertOnlySounds(linked.page, 'a score from a link')
  await linked.page.getByRole('button', { name: 'Keep in my library' }).click()
  await linked.page
    .getByRole('region', { name: 'From a link' })
    .waitFor({ state: 'detached' })
  assert.deepEqual(
    (await savedScore(linked.page, 'Ode to Joy')).parts,
    odeToJoy().parts,
  )
  assert.deepEqual([...errors, ...linked.errors], [])
})

test('a piano key sounds as it goes down, and keys pressed one after another sound together', async () => {
  const { page, errors } = await openApp(pianoNoted)
  await openSample(page, 'Ode to Joy')
  await page.getByRole('button', { name: /^Piano keys/ }).click()
  const piano = page.getByRole('group', { name: 'Piano keys' })
  await piano.getByRole('button', { name: 'C4', exact: true }).hover()
  await page.mouse.down()
  assert.equal((await pianoNotes(page)).length, 1)
  await page.mouse.up()
  for (const name of ['E4', 'G4']) {
    await piano.getByRole('button', { name, exact: true }).click()
  }
  const notes = await pianoNotes(page)
  assert.deepEqual(
    notes.map(({ hertz }) => Math.round(hertz)),
    [262, 330, 392],
  )
  // Each has its second and a half, whatever is pressed after it.
  for (const { start, end } of notes) assert.ok(end - start >= 1.5)
  assert.deepEqual(errors, [])
})

test('while a take is played in, a piano key makes no sound a microphone could hear, and says why', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.evaluate(pianoNoted)
  await newPianoScore(page, 'Quiet')
  await page.getByRole('button', { name: /^Piano keys/ }).click()
  const key = page
    .getByRole('group', { name: 'Piano keys' })
    .getByRole('button', { name: 'A4', exact: true })
  await page.evaluate(() => window.standIn.allow())
  await startFromMicrophone(page)
  const reason = page
    .locator('.status')
    .getByText('Playing in. Stop or Esc ends the take.')
  for (const phase of ['Measuring the microphone’s delay', 'Counting in']) {
    await page.getByText(phase).waitFor()
    await key.click()
    await reason.waitFor()
  }
  await page.locator('.playhead').waitFor()
  await key.click()
  assert.deepEqual(await pianoNotes(page), [])
  await page.getByRole('button', { name: 'Stop' }).click()
  await takeIsOver(page)
  assert.deepEqual(staffMeasures(await savedScore(page, 'Quiet')), EMPTY_STAVES)
  await key.click()
  assert.equal((await pianoNotes(page)).length, 1)
  assert.deepEqual(errors, [])
})

// The middle of each notehead of the first line of Ode to Joy, from left to
// right and top to bottom: the melody's, and the left hand's under them.
function firstLine(page: Page) {
  return page.evaluate(() => {
    const [upper, lower] = [
      ...document.querySelectorAll('.systems .vf-stave'),
    ].map((staff) => staff.getBoundingClientRect())
    const heads = [...document.querySelectorAll('.systems .vf-notehead')]
      .map((head) => {
        const box = head.getBoundingClientRect()
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      })
      .toSorted((a, b) => a.x - b.x || a.y - b.y)
    const on = (staff?: DOMRect) =>
      heads.filter(
        ({ y }) => staff && y > staff.top - 10 && y < staff.bottom + 10,
      )
    return { melody: on(upper), leftHand: on(lower) }
  })
}

// How far apart on the page two notes a step apart are drawn.
function staffStep(page: Page): Promise<number> {
  return page.evaluate(() => {
    const [top, second] = [
      ...document.querySelectorAll('.systems .vf-stave path'),
    ].map((line) => line.getBoundingClientRect().y)
    return ((second ?? 0) - (top ?? 0)) / 2
  })
}

// The notes of the first chord of the left hand of Ode to Joy, as saved.
async function firstChord(page: Page): Promise<string | undefined> {
  const score = await savedScore(page, 'Ode to Joy')
  return score.parts[0]?.staves[1]?.measures[0]?.voices[0]?.events[0]?.notes
    .map((note) => `${note.step}${note.octave}`)
    .join(' ')
}

test('a note dragged up with the mouse goes up a step for each step dragged, and one Undo takes the drag back', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const second = (await firstLine(page)).melody[1]
  assert.ok(second)
  const step = await staffStep(page)
  // The press selects the note, so nothing is selected first.
  await page.mouse.move(second.x, second.y)
  await page.mouse.down()
  await page.mouse.move(second.x, second.y - 2 * step - 1, { steps: 4 })
  await page.mouse.up()
  const names = (score: Score) =>
    firstVoice(score, 0)?.map(({ notes }) =>
      notes.map((note) => `${note.step}${note.octave}`).join(),
    )
  assert.deepEqual(names(await savedScore(page, 'Ode to Joy')), [
    'E4',
    'G4',
    'F4',
    'G4',
  ])
  await page.keyboard.press('u')
  assert.deepEqual(names(await savedScore(page, 'Ode to Joy')), [
    'E4',
    'E4',
    'F4',
    'G4',
  ])
  assert.deepEqual(errors, [])
})

// The first voice's notes of a measure of Ode to Joy, as saved.
async function melodyIn(page: Page, measure: number): Promise<string[]> {
  const score = await savedScore(page, 'Ode to Joy')
  return (firstVoice(score, measure) ?? []).map(({ notes }) =>
    notes.map((note) => `${note.step}${note.octave}`).join(),
  )
}

test('notes dragged across are all given the length a button names, and copied by a button into another score', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const paste = page.getByRole('button', { name: 'Paste', exact: true })
  assert.equal(await paste.getAttribute('aria-disabled'), 'true')
  assert.match(
    (await paste.getAttribute('title')) ?? '',
    /Nothing copied\. Select notes/,
  )
  const { melody } = await firstLine(page)
  const [first, fourth] = [melody[0], melody[3]]
  assert.ok(first && fourth)
  await page.mouse.move(first.x, first.y)
  await page.mouse.down()
  await page.mouse.move(fourth.x, fourth.y, { steps: 8 })
  await page.mouse.up()
  const status = page.locator('.status')
  assert.equal(await status.locator('.mode').textContent(), 'Select')
  assert.equal(await status.locator('.mode-detail').textContent(), '4 notes')
  const dragged = await status.locator('.said').textContent()
  assert.equal(
    dragged,
    'To all: length, hold, pitch, Copy, Delete. Esc or a move ends.',
  )
  await page.getByRole('button', { name: 'Length: eighth note' }).click()
  const eighths = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    firstVoice(eighths, 0)
      ?.filter(({ notes }) => notes.length > 0)
      .map(({ duration }) => duration.base),
    ['eighth', 'eighth', 'eighth', 'eighth'],
  )
  await page.getByRole('button', { name: 'Copy', exact: true }).click()
  await page.getByText(/^Copied 4 notes and 3 rests\. /).waitFor()

  await page.getByRole('link', { name: 'Back to the library' }).click()
  await openSample(page, 'Study in A minor')
  await page.keyboard.press('e')
  await paste.click()
  const pasted = await savedScore(page, 'Study in A minor')
  assert.deepEqual(
    firstVoice(pasted, 0)
      ?.slice(0, 3)
      .map(({ notes }) => notes.map(({ step }) => step).join()),
    ['E', '', 'E'],
  )
  assert.deepEqual(errors, [])
})

test('a drag let go outside the score is over: a later press drawn over the music leaves what was done since', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const second = (await firstLine(page)).melody[1]
  const heading = await page.locator('.sheet .heading').boundingBox()
  assert.ok(second && heading)
  const step = await staffStep(page)
  await page.mouse.move(second.x, second.y)
  await page.mouse.down()
  await page.mouse.move(second.x, second.y - 2 * step - 1, { steps: 4 })
  // Outside the music the note still follows, and there the drag ends.
  await page.mouse.move(second.x, heading.y + 5, { steps: 4 })
  await page.mouse.up()
  const dragged = await melodyIn(page, 0)
  assert.notEqual(dragged[1], 'G4')
  await page.getByRole('button', { name: 'Add a measure after' }).click()
  const measures = async () =>
    (await savedScore(page, 'Ode to Joy')).measures.length
  assert.equal(await measures(), 17)
  // Pressed on the heading, and drawn over the music.
  await page.mouse.move(second.x, heading.y + 5)
  await page.mouse.down()
  await page.mouse.move(second.x, second.y + 3 * step, { steps: 6 })
  await page.mouse.up()
  assert.equal(await measures(), 17)
  assert.deepEqual(await melodyIn(page, 0), dragged)
  assert.deepEqual(errors, [])
})

test('a key pressed during a drag is not undone by the rest of it, and Escape puts the note back and ends it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const second = (await firstLine(page)).melody[1]
  assert.ok(second)
  const step = await staffStep(page)
  const drawUp = async () => {
    await page.mouse.move(second.x, second.y)
    await page.mouse.down()
    await page.mouse.move(second.x, second.y - 2 * step - 1, { steps: 4 })
  }
  await drawUp()
  assert.deepEqual(await melodyIn(page, 0), ['E4', 'G4', 'F4', 'G4'])
  await page.keyboard.press('Escape')
  assert.deepEqual(await melodyIn(page, 0), ['E4', 'E4', 'F4', 'G4'])
  await page.mouse.move(second.x, second.y - 5 * step, { steps: 4 })
  await page.mouse.up()
  assert.deepEqual(await melodyIn(page, 0), ['E4', 'E4', 'F4', 'G4'])

  await drawUp()
  await page.keyboard.press('Control+b')
  await page.mouse.move(second.x, second.y - 5 * step, { steps: 4 })
  await page.mouse.up()
  assert.deepEqual(await melodyIn(page, 0), ['E4', 'G4', 'F4', 'G4'])
  const { measures } = await savedScore(page, 'Ode to Joy')
  assert.equal(measures.length, 17)
  assert.deepEqual(errors, [])
})

test('a click that wobbles, and a drag from blank staff beside a note, move no note', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const [, second, third] = (await firstLine(page)).melody
  assert.ok(second && third)
  const step = await staffStep(page)
  const between = (second.x + third.x) / 2
  for (const [x, y, by] of [
    [second.x, second.y, 6],
    [between, second.y, 8 * step],
    [second.x, second.y - 6 * step, 5 * step],
  ] as const) {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y + by, { steps: 4 })
    await page.mouse.up()
    assert.deepEqual(await melodyIn(page, 0), ['E4', 'E4', 'F4', 'G4'])
  }
  assert.equal(
    await page.getByRole('button', { name: 'Undo' }).isDisabled(),
    true,
  )
  assert.deepEqual(errors, [])
})

test('a note dragged far past the staff stops at the piano’s last key, and the score opens again', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const second = (await firstLine(page)).melody[1]
  assert.ok(second)
  const step = await staffStep(page)
  await page.mouse.move(second.x, second.y)
  await page.mouse.down()
  await page.mouse.move(second.x, second.y - 45 * step, { steps: 9 })
  await page.mouse.up()
  assert.deepEqual(await melodyIn(page, 0), ['E4', 'C8', 'F4', 'G4'])
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  assert.deepEqual(errors, [])
})

test('a note added to a chord goes down through it by the arrow key and leaves its other notes', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const [top] = (await firstLine(page)).leftHand
  assert.ok(top)
  await page.mouse.click(top.x, top.y)
  await page.getByRole('button', { name: 'Add note' }).click()
  assert.equal(await firstChord(page), 'C3 E3 G3 B3')
  for (let press = 0; press < 6; press += 1) {
    await page.keyboard.press('ArrowDown')
  }
  assert.equal(await firstChord(page), 'G2 C3 E3 G3')
  assert.equal(await page.locator('.overlay .picked').count(), 1)
  // Delete takes it, and pressed again nothing more.
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  assert.equal(await firstChord(page), 'C3 E3 G3')
  assert.deepEqual(errors, [])
})

test('of one pitch on two strings of a guitar, the note picked is the one deleted', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Study in A minor')
  await page.keyboard.press('e')
  const neck = page.getByRole('img', { name: /^Fretboard/ })
  // The note is on the fifth string. The same pitch is put on the sixth.
  await neck.locator('rect.pick:has(title:text-is("String 6, fret 5"))').click()
  const strings = async () =>
    firstVoice(await savedScore(page, 'Study in A minor'), 0)?.[0]?.notes.map(
      ({ step, string }) => `${step} on ${string}`,
    )
  const both = await strings()
  assert.equal(both?.length, 2)
  await page.keyboard.press(';')
  await page.keyboard.press(';')
  await page.keyboard.press('Backspace')
  assert.deepEqual(await strings(), both?.slice(0, 1))
  assert.deepEqual(errors, [])
})

test('the switch in Options has J and K go through a chord’s notes before the next staff, and off they go straight to it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const shown = () =>
    page.locator('.status :is(.mode, .mode-detail)').allTextContents()
  // Off, J goes to the left hand's chord and K straight back.
  for (const key of ['j', 'k', 'j']) await page.keyboard.press(key)
  assert.deepEqual(await shown(), ['Normal'])
  await openFrom(page, 'Options')
  const through = page.getByRole('checkbox', {
    name: /^J K through a chord/,
  })
  await through.check()
  await page.keyboard.press('Escape')
  await page.keyboard.press('k')
  assert.deepEqual(await shown(), ['Normal · One note', 'C3, lowest of 3'])
  for (const key of ['k', 'k']) await page.keyboard.press(key)
  assert.deepEqual(await shown(), ['Normal · One note', 'G3, highest of 3'])
  await page.keyboard.press('k')
  assert.deepEqual(await shown(), ['Normal'])
  assert.equal(await page.locator('.overlay .picked').count(), 0)
  assert.deepEqual(errors, [])
})

test('the switch in Options has the arrows do what H, J, K, and L do, and off Down changes the pitch', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press('ArrowDown')
  assert.equal((await melodyIn(page, 0))[0], 'D4')
  await openFrom(page, 'Options')
  await page
    .getByRole('checkbox', {
      name: /^Arrows as H J K L/,
    })
    .check()
  await page.keyboard.press('Escape')
  // Down goes to the left hand's chord, and with Shift moves it a step.
  await page.keyboard.press('ArrowDown')
  assert.equal((await melodyIn(page, 0))[0], 'D4')
  assert.equal(await firstChord(page), 'C3 E3 G3')
  await page.keyboard.press('Shift+ArrowDown')
  assert.equal(await firstChord(page), 'B2 D3 F3')
  // A button's tooltip and Help name the arrows by what they do now.
  assert.equal(
    await page
      .getByRole('button', { name: 'Up a step', exact: true })
      .getAttribute('title'),
    'Up a step (Shift+↑ or Shift+K)',
  )
  await openFrom(page, 'Help')
  assert.equal(
    await page
      .getByRole('listitem')
      .filter({ hasText: 'Change its pitch' })
      .locator('kbd')
      .textContent(),
    'Shift+↑ Shift+↓',
  )
  assert.deepEqual(errors, [])
})

test('a click on one head of a chord picks that note, and the bar under the score moves and deletes it alone', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  assert.equal(await firstChord(page), 'C3 E3 G3')
  // The first chord's heads are the left hand's first three, from the top.
  const [top] = (await firstLine(page)).leftHand
  assert.ok(top)
  await page.mouse.click(top.x, top.y)
  assert.deepEqual(
    await page.locator('.status :is(.mode, .mode-detail)').allTextContents(),
    ['Normal · One note', 'G3, highest of 3'],
  )
  assert.equal(await page.locator('.overlay .picked').count(), 1)
  const under = page.getByRole('toolbar', { name: 'Notes' })
  await under.getByRole('button', { name: 'Up a step' }).click()
  assert.equal(await firstChord(page), 'C3 E3 A3')
  await under.getByRole('button', { name: 'Delete' }).click()
  assert.equal(await firstChord(page), 'C3 E3')
  assert.deepEqual(errors, [])
})

test('a key that does nothing where it is pressed says so with the button that makes it work', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const mode = page.locator('.status .mode')
  const offer = page.locator('.status .offer').getByRole('button')
  await page.keyboard.press('c')
  await page.getByText('Viewing. E to edit.').waitFor()
  assert.equal(await offer.textContent(), 'Edit')
  await offer.click()
  assert.equal(await mode.textContent(), 'Normal')
  assert.equal(await offer.count(), 0)

  await page.keyboard.press('c')
  assert.equal(await offer.textContent(), 'Notes')
  await offer.click()
  assert.equal(await mode.textContent(), 'Notes')
  const untouched = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(firstVoice(untouched, 0)?.[0]?.notes, [
    { step: 'E', alter: 0, octave: 4 },
  ])
  assert.deepEqual(errors, [])
})

test('the + adds a measure, and the Measure menu sets the key from the selected measure and deletes it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const saved = async () => {
    const { measures } = await savedScore(page, 'Ode to Joy')
    return { count: measures.length, sharps: measures[0]?.key.fifths }
  }
  assert.deepEqual(await saved(), { count: 16, sharps: 0 })
  await page.getByRole('button', { name: 'Add a measure after' }).click()
  assert.deepEqual(await saved(), { count: 17, sharps: 0 })

  const menu = page.getByRole('dialog', { name: 'Measure' })
  await openFrom(page, 'Measure')
  await menu
    .getByRole('combobox', { name: 'Key from here' })
    .selectOption({ label: 'G major, E minor' })
  // A choice is only one passed by an arrow key until it is set.
  assert.deepEqual(await saved(), { count: 17, sharps: 0 })
  await menu.getByRole('button', { name: 'Set Key from here' }).click()
  await menu.waitFor({ state: 'hidden' })
  assert.deepEqual(await saved(), { count: 17, sharps: 1 })

  await openFrom(page, 'Measure')
  await menu
    .getByRole('button', { name: 'Delete the selected measures' })
    .click()
  assert.deepEqual(await saved(), { count: 16, sharps: 1 })
  assert.deepEqual(errors, [])
})

test('a menu opened from the foot of the page stands whole over its button', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await openFrom(page, 'Rests')
  const menu = await page.getByRole('dialog', { name: 'Rests' }).boundingBox()
  const opener = await page
    .getByRole('button', { name: 'Rests', exact: true })
    .boundingBox()
  const last = await page
    .getByRole('button', { name: 'Make this staff one voice' })
    .boundingBox()
  assert.ok(menu && opener && last)
  assert.ok(menu.y >= 0 && menu.y + menu.height <= opener.y)
  assert.ok(last.y + last.height <= menu.y + menu.height)
  assert.deepEqual(errors, [])
})

test('“This score” is there while viewing, and what changes the score there waits for Edit', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const menu = page.getByRole('dialog', { name: 'This score' })
  await openFrom(page, 'This score')
  const download = page.waitForEvent('download')
  await menu.getByRole('button', { name: 'Export MusicXML' }).click()
  assert.equal((await download).suggestedFilename(), 'Ode to Joy.musicxml')

  // The menu is still open after an export, for what is done next.
  assert.equal(
    await menu.getByRole('textbox', { name: 'Title' }).inputValue(),
    'Ode to Joy',
  )
  await menu.getByRole('textbox', { name: 'Title' }).fill('Ode')
  await menu.getByRole('textbox', { name: 'Title' }).press('Enter')
  // Enter closes the menu, so why nothing changed is read in the status line.
  await menu.waitFor({ state: 'hidden' })
  await page.locator('.status').getByText('Viewing. E to edit.').waitFor()
  await page.locator('.status .offer').getByRole('button').click()
  // What was typed waits there, and is taken once editing is on.
  await openFrom(page, 'This score')
  assert.equal(
    await menu.getByRole('textbox', { name: 'Title' }).inputValue(),
    'Ode',
  )
  await menu.getByRole('textbox', { name: 'Title' }).press('Enter')
  await page
    .getByRole('heading', { name: 'Ode', exact: true })
    .first()
    .waitFor()
  // The composer goes by a button that says so, and not by an empty field.
  await openFrom(page, 'This score')
  await menu.getByRole('textbox', { name: 'Composer' }).fill('')
  await menu.getByRole('textbox', { name: 'Composer' }).press('Enter')
  assert.ok((await savedScore(page, 'Ode')).composer)
  await menu.getByRole('button', { name: 'Remove the composer’s name' }).click()
  assert.equal((await savedScore(page, 'Ode')).composer, undefined)
  assert.deepEqual(errors, [])
})

test('Help opens from the library and from a score, starts with the first things, and its search finds a thing with its key, its button, and its typed word side by side', async () => {
  const { page, errors } = await openApp()
  const help = page.getByRole('dialog', { name: 'Help' })
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  await help.getByRole('heading', { name: 'First things' }).waitFor()
  assert.equal(await help.locator('ol.help-rows > li').count(), 22)
  await help.getByText('Change its pitch, or drag it up or down').waitFor()
  await help
    .getByText('Mouse: drag across them, or click the last one with Shift')
    .waitFor()
  await help.getByRole('button', { name: 'Close' }).click()

  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('F1')
  await help.getByRole('heading', { name: 'Modes' }).waitFor()
  const found = help.getByRole('list', { name: 'Found' }).getByRole('listitem')
  const told = () =>
    found.evaluateAll((rows) =>
      rows.map((row) =>
        [...row.querySelectorAll(':scope > span, kbd, .where, code')].map(
          (part) => part.textContent,
        ),
      ),
    )
  const search = help.getByRole('searchbox', { name: 'Search Help' })
  await search.fill('fermata')
  assert.deepEqual(await told(), [
    ['Fermata', 'Shift+Y', '“Marks” on the editing bar'],
  ])
  await search.fill('key from')
  assert.deepEqual(await told(), [
    ['Key from here', '“Measure” on the editing bar', ':key …'],
  ])
  // What is called by the word comes before the rest of its kind.
  await search.fill('copy')
  assert.deepEqual(await told(), [
    ['Copy', 'Ctrl+C', 'bar under the score'],
    ['Save a copy', 'Ctrl+S', '“This score” on the top bar'],
  ])
  // Any name a newcomer has for a thing finds it, whole words first.
  await search.fill('bar')
  assert.ok((await told()).length > 10)
  assert.equal((await told()).at(-1)?.[0], 'Recorder fingering')
  await search.fill('xyzzy')
  assert.equal(await found.textContent(), 'Nothing here has those words.')
  await search.fill('')
  await help.getByRole('button', { name: 'Every key of this mode' }).click()
  await help.waitFor({ state: 'hidden' })
  await page.locator('.palette').waitFor()
  assert.deepEqual(errors, [])
})

test('Shift and a click on the other staff selects to there on the first staff, and offers both staves', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const { melody, leftHand } = await firstLine(page)
  // The left hand's chord of the second measure, after the three notes of
  // its first.
  const [first, under] = [melody[0], leftHand[3]]
  assert.ok(first && under)
  await page.mouse.click(first.x, first.y)
  await page.keyboard.down('Shift')
  await page.mouse.click(under.x, under.y)
  await page.keyboard.up('Shift')
  await page
    .getByText('A selection stays on one staff: press M twice for both.')
    .waitFor()
  assert.equal(await page.locator('.overlay .selected').count(), 5)
  await page.locator('.status .offer').getByRole('button').click()
  // The two measures on both staves are a selection of Measures.
  assert.equal(await page.locator('.status .mode').textContent(), 'Select')
  assert.equal(
    await page.locator('.status .mode-detail').textContent(),
    'measures 1 to 2 of 16 · both staves',
  )
  assert.deepEqual(errors, [])
})

// What the bars have to press: the hint and the name of each button and
// link that is in sight, and the words on each that opens a menu.
function onTheBars(page: Page) {
  return page.evaluate(() => {
    const tools = [
      ...document.querySelectorAll<HTMLElement>('.bar :is(button, a)'),
    ].filter((tool) => tool.checkVisibility())
    return {
      hints: tools.flatMap((tool) => [
        tool.title,
        tool.getAttribute('aria-label') ?? '',
      ]),
      openers: tools
        .filter((tool) => tool.hasAttribute('popovertarget'))
        .map((tool) => tool.getAttribute('aria-label') ?? tool.textContent),
    }
  })
}

// What a menu has to press, once its button has opened it: the hint of
// each button, and the words of each choice.
async function inTheMenu(page: Page, name: string): Promise<string[]> {
  await openFrom(page, name)
  const held = await page
    .locator('[popover]:popover-open :is(button, option, label)')
    .evaluateAll((all) =>
      all.map((one) => (one as HTMLElement).title || (one.textContent ?? '')),
    )
  await page.getByRole('button', { name, exact: true }).click()
  return held
}

// Whether a mode gives a command's keys to another command of its own, as
// Measures gives H and L to its measures.
function isTakenOver(command: Command, where: Where): boolean {
  const others = keysOf(command).map((key) => commandOn(key, where))
  return (
    others.length > 0 &&
    others.every((other) => other !== undefined && other !== command)
  )
}

test('every command the table gives a button has it on the screen: on the top and editing bars and in the menus in every mode that offers it, and under the score in one that does', async () => {
  const { page, errors } = await openApp()
  // The menu that holds the commands of each place that has one.
  const menuOf: Partial<Record<Place, string>> = {
    measure: 'Measure',
    score: 'This score',
    marks: 'Marks',
    octaves: 'Octave lines',
    rests: 'Rests',
    transpose: 'Transpose',
    help: 'Help',
  }
  const menus = [...Object.values(menuOf), 'Options']
  const editing: [ModeName, string[]][] = [
    ['normal', ['e']],
    ['notes', ['n']],
    ['fingers', ['Escape', '#']],
    ['lyrics', ['Escape', 'w']],
    ['chords', ['Escape', 'q']],
    ['measures', ['Escape', 'm']],
  ]
  const missing: string[] = []
  for (const instrument of ['piano', 'guitar', 'recorder'] as const) {
    if (instrument === 'piano') await openSample(page, 'Ode to Joy')
    if (instrument === 'guitar') await openSample(page, 'Study in A minor')
    if (instrument === 'recorder') {
      await newRecorderScore(page, 'Whistled')
      await page.keyboard.press('z')
    }
    // While viewing, the screen keeps to the top bar and “This score”.
    const viewing = await onTheBars(page)
    assert.deepEqual(viewing.openers, ['This score', 'Options', 'Help'])
    const held = new Map<string, string[]>()
    const underTheScore = new Set<string>()
    for (const [mode, keys] of editing) {
      for (const key of keys) await page.keyboard.press(key)
      assert.equal(
        await page.locator('.status .mode').textContent(),
        MODE_WORD[mode],
      )
      const where = { mode, instrument }
      const { hints, openers } = await onTheBars(page)
      // A menu holds the same whatever the mode, so each is read once, and
      // its button looked for in every mode.
      if (mode === 'normal') {
        for (const menu of menus) held.set(menu, await inTheMenu(page, menu))
      }
      for (const command of COMMANDS) {
        const { button, title, oneOf, name } = command
        if (!button || !isOffered(command, where)) continue
        if (isTakenOver(command, where)) continue
        // A part is changed to the instruments that it is not for.
        if (command.id === `instrument-${instrument}`) continue
        const onBar = hints.some((hint) => hint.startsWith(title))
        if (button === 'under' && onBar) underTheScore.add(title)
        if (button === 'top' || button === 'edit') {
          if (!onBar) missing.push(`${title}, in ${mode} on a ${instrument}`)
        }
        const menu = menuOf[button]
        if (!menu) continue
        // A choice is listed by its name, or by what its title says after
        // the name of what is chosen.
        const words = name ?? (oneOf ? title.slice(oneOf.length + 2) : title)
        const isHeld = held
          .get(menu)
          ?.some((hint) => hint.startsWith(title) || hint === words)
        if (!openers.includes(menu) || !isHeld) {
          missing.push(`${title}, in ${mode} on a ${instrument}`)
        }
      }
    }
    for (const command of COMMANDS) {
      const isHere = editing.some(([mode]) =>
        isOffered(command, { mode, instrument }),
      )
      if (command.button !== 'under' || !isHere) continue
      if (!underTheScore.has(command.title)) {
        missing.push(`${command.title}, under the score on a ${instrument}`)
      }
    }
    await page.getByRole('link', { name: 'Back to the library' }).click()
  }
  assert.deepEqual(missing, [])
  assert.deepEqual(errors, [])
})

// What the list of things to check says, line by line.
function checkLines(page: Page): Promise<string[]> {
  return page
    .locator('.check-list .check-line')
    .evaluateAll((lines) =>
      lines.map((line) => line.lastChild?.textContent ?? ''),
    )
}

test('a score with four things to check is walked down to none by its keys, each said in a sentence and counted', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(FOUR_TO_CHECK)
  await page.locator('.systems svg').first().waitFor()
  // The way in says how many there are, and each has a tag on the page that
  // says its kind, and the whole of it to whoever points at it.
  const wayIn = page.locator('.bar.top').getByRole('button', {
    name: '4 to check',
  })
  await wayIn.waitFor()
  const tags = page.locator('.overlay .check-tag')
  assert.deepEqual(await tags.allTextContents(), [
    'short',
    'long',
    'low',
    'jump',
  ])
  assert.deepEqual(
    await page
      .locator('.overlay .check-mark')
      .evaluateAll((marks) => marks.map((mark) => (mark as HTMLElement).title)),
    FOUR_LINES,
  )
  await page.keyboard.press('!')
  assert.deepEqual(await checkLines(page), FOUR_LINES)

  const said = page.locator('.status .notice')
  const place = page.locator('.status .checking')
  await page.keyboard.press('F8')
  assert.equal(await said.textContent(), '1 of 4 to check.')
  assert.equal(await place.textContent(), FOUR_LINES[0])
  await page.keyboard.press('e')
  await page.keyboard.press('F8')
  assert.equal(await said.textContent(), '2 of 4 to check. Enter passes it.')
  await page.keyboard.press('Shift+F8')
  await page.keyboard.press('Enter')
  assert.equal(await said.textContent(), 'Passed as right. 3 left to check.')
  assert.equal(await place.textContent(), FOUR_LINES[1])
  assert.deepEqual(await checkLines(page), FOUR_LINES.slice(1))
  await page
    .locator('.bar.top')
    .getByRole('button', { name: '3 to check' })
    .waitFor()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  assert.equal(await said.textContent(), 'Passed as right. 1 left to check.')
  await page.keyboard.press('Enter')
  assert.equal(
    await said.textContent(),
    'Passed as right. Nothing left to check.',
  )
  assert.equal(await tags.count(), 0)
  assert.equal(await page.locator('.bar.top .to-check').count(), 0)
  await page
    .getByLabel('To check')
    .getByText('Nothing left to check.')
    .waitFor()
  await page.keyboard.press('F8')
  assert.equal(await said.textContent(), 'Nothing left to check.')

  // Each was one step, which Undo takes back with its mark.
  await page.keyboard.press('u')
  assert.deepEqual(await checkLines(page), FOUR_LINES.slice(3))
  assert.deepEqual(await tags.allTextContents(), ['jump'])
  assert.deepEqual(errors, [])
})

test('the import report is a way in to the list, and a press on a line goes to its measure with what can be done', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(FOUR_TO_CHECK)
  await page.locator('.systems svg').first().waitFor()
  const report = page.getByLabel('Import report')
  // The count is said once, in the top bar.
  assert.equal(await page.getByText('4 to check').count(), 1)
  await report.getByRole('button', { name: 'Show what to check' }).click()
  const list = page.getByLabel('To check')
  await list.getByRole('button', { name: /Measure 4: 5 beats where/ }).click()
  assert.equal(
    await page.locator('.status .checking').textContent(),
    FOUR_LINES[1],
  )
  // While viewing, what can be done is shown and says why it does nothing.
  const right = list.getByRole('button', { name: 'Right as written' })
  assert.equal(await right.isDisabled(), true)
  await list.getByText('Viewing. E to edit.').waitFor()
  await page.keyboard.press('e')
  await list.getByRole('button', { name: /Measure 2: 3 beats where/ }).click()
  await list.getByRole('button', { name: 'Fill with rests' }).click()
  assert.deepEqual(await checkLines(page), FOUR_LINES.slice(1))
  assert.equal(
    await page.locator('.status .notice').textContent(),
    '3 left to check.',
  )
  await page.keyboard.press('u')
  assert.deepEqual(await checkLines(page), FOUR_LINES)
  assert.deepEqual(errors, [])
})

test('while the words are typed as text the list stands clear of them, Enter there passes nothing, and what the list does keeps the words', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(FOUR_TO_CHECK)
  await page.locator('.systems svg').first().waitFor()
  for (const key of ['!', 'e', 'w']) await page.keyboard.press(key)
  await page.getByRole('button', { name: 'As text' }).click()
  const words = versesBox(page)
  await words.fill('one')
  await page.keyboard.press('Enter')
  await page.keyboard.insertText('two')
  assert.equal((await checkLines(page)).length, 4)
  const list = page.getByLabel('To check', { exact: true })
  const [panel, form] = await Promise.all([
    list.boundingBox(),
    page.locator('.verse-text').boundingBox(),
  ])
  assert.ok(panel && form && panel.y + panel.height <= form.y + 0.5)

  // With the focus outside the text, Enter keeps the words and that is all.
  await list.getByRole('heading', { name: 'To check' }).click()
  await page.keyboard.press('Enter')
  assert.equal(await words.count(), 0)
  assert.equal((await checkLines(page)).length, 4)
  assert.equal(await page.locator('.status .notice').count(), 0)
  await page.keyboard.press('w')
  await page.getByRole('button', { name: 'As text' }).click()

  await list.getByRole('button', { name: /Measure 2: 3 beats where/ }).click()
  await page.getByText('1 of 4 to check.').waitFor()
  assert.equal(await words.count(), 0)
  assert.deepEqual(
    await page
      .locator('.systems')
      .getByText(/^(one|two)$/)
      .allTextContents(),
    ['one', 'two'],
  )
  assert.deepEqual(errors, [])
})

// A piano score read from a page, with where its first three measures are
// on that page. The engine was unsure of the first two.
function readFromAPage() {
  const score = odeToJoy()
  const read = {
    ...score,
    measures: score.measures.map((meta, recognized) => ({
      ...meta,
      recognized,
    })),
  }
  const boxes = [0.5, 0.5, 0.9].map((confidence, measure) => ({
    measure,
    left: measure * 100,
    top: 0,
    right: measure * 100 + 100,
    bottom: 100,
    confidence,
  }))
  const layout = { pages: [{ width: 300, height: 100, measures: boxes }] }
  return { read, layout }
}

test('a score read from pages before its measures to check were kept in it has them marked when the library is next opened, but for those already passed', async () => {
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const { read, layout } = readFromAPage()
  // The library as the version before stored it: the second measure was
  // passed as right, in a store of its own.
  await page.addInitScript(
    ({ read, layout }) => {
      const request = indexedDB.open('gakufu', 2)
      request.onupgradeneeded = () => {
        for (const name of ['scores', 'sources', 'checked']) {
          request.result.createObjectStore(name, { keyPath: 'id' })
        }
        const { transaction } = request
        const { id, title } = read
        transaction
          ?.objectStore('scores')
          .put({ id, title, updated: 1, score: read })
        transaction
          ?.objectStore('sources')
          .put({ id, pages: [new Blob(['page'])], layout })
        transaction?.objectStore('checked').put({ id, measures: [1] })
      }
      request.onsuccess = () => request.result.close()
    },
    { read, layout },
  )
  await page.goto(server.resolvedUrls?.local[0] ?? '')
  await page.getByRole('link', { name: new RegExp(read.title) }).click()
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('!')
  assert.deepEqual(await checkLines(page), [
    'Measure 1: the import was unsure of these notes.',
  ])
  assert.equal(await page.locator('.source-page > .unsure').count(), 1)
  const stores = await page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          resolve([...request.result.objectStoreNames])
          request.result.close()
        }
      }),
  )
  assert.deepEqual(stores, ['listed', 'reports', 'scores', 'sources'])
  assert.deepEqual(errors, [])
})

// What each store of the library holds, by the name of the store.
type Library = Record<string, { id: string; [field: string]: unknown }[]>

// A page at the app's address with the library an earlier version of the app
// left: its stores and what each holds, each record of `sources` with one
// page of three bytes. The app has not started in it.
async function pageWithLibrary(
  version: number,
  library: Library,
): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const app = server.resolvedUrls?.local[0] ?? ''
  await page.goto(new URL('icon.svg', app).href)
  await page.evaluate(
    ({ version, library }) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('gakufu', version)
        request.onupgradeneeded = () => {
          for (const [name, records] of Object.entries(library)) {
            const store = request.result.createObjectStore(name, {
              keyPath: 'id',
            })
            for (const record of records) {
              const bytes = new Uint8Array([1, 2, 3]).buffer
              const pages = [{ type: 'image/png', bytes }]
              store.put(name === 'sources' ? { ...record, pages } : record)
            }
          }
        }
        request.onsuccess = () => {
          request.result.close()
          resolve()
        }
        request.onerror = () => reject(request.error)
      }),
    { version, library },
  )
  return { page, errors }
}

// What the library holds now, with each page of `sources` as how many bytes
// it has.
function libraryNow(page: Page): Promise<Library> {
  return page.evaluate(
    () =>
      new Promise<Library>((resolve, reject) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const database = request.result
          const names = [...database.objectStoreNames]
          const reading = database.transaction(names)
          const all = names.map((name) => reading.objectStore(name).getAll())
          reading.oncomplete = () => {
            const sized = (source: { pages: { bytes: ArrayBuffer }[] }) => ({
              ...source,
              pages: source.pages.map(({ bytes }) => bytes.byteLength),
            })
            const held = names.map((name, index) => {
              const records = all[index]?.result ?? []
              return [name, name === 'sources' ? records.map(sized) : records]
            })
            database.close()
            resolve(Object.fromEntries(held))
          }
          reading.onerror = () => reject(reading.error)
        }
        request.onerror = () => reject(request.error)
      }),
  )
}

test('a library that kept what an import left out, and no list of its scores, is listed, and its scores, its pages, and what was left out are as they were', async () => {
  const { read, layout } = readFromAPage()
  const { id, title } = read
  const deleted = Date.now()
  // In the order of their ids, as the library hands them over.
  const scores = [
    {
      id: 'gone',
      title: 'Gone',
      updated: 0,
      score: { ...read, id: 'gone', title: 'Gone' },
      deleted,
    },
    { id, title, updated: 1, score: read },
  ]
  const numbers = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]
  const credits = {
    what: 'Credits other than the composer',
    outcome: 'dropped',
    count: 1,
    firstMeasure: 0,
  }
  const reports = [{ id, numbers, items: [credits] }]
  const { page, errors } = await pageWithLibrary(3, {
    scores,
    sources: [{ id, layout }],
    reports,
  })
  await page.goto(server.resolvedUrls?.local[0] ?? '')
  const row = page.getByRole('listitem').filter({ hasText: title })
  await row.getByText('piano · 16 measures').waitFor()
  await page
    .getByRole('region', { name: 'Deleted' })
    .getByText('Deleted “Gone”.')
    .waitFor()
  assert.deepEqual(await libraryNow(page), {
    listed: [
      {
        id: 'gone',
        title: 'Gone',
        updated: 0,
        instruments: ['piano'],
        measures: 16,
        deleted,
      },
      { id, title, updated: 1, instruments: ['piano'], measures: 16 },
    ],
    reports,
    scores,
    sources: [{ id, layout, pages: [3] }],
  })

  await row.getByRole('link').click()
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('!')
  const list = page.getByLabel('To check', { exact: true })
  await list.getByText('Import report').click()
  await list.getByText('Credits other than the composer').waitFor()
  assert.equal(await page.locator('.source-page').count(), 1)
  assert.deepEqual(errors, [])
})

test('a library that kept a list of its scores, and the measures passed as right apart from them, has those marked in its scores, and its list and its pages are as they were', async () => {
  const { read, layout } = readFromAPage()
  const { id, title } = read
  const listed = [
    { id, title, updated: 1, instruments: ['piano'], measures: 16 },
  ]
  const { page, errors } = await pageWithLibrary(3, {
    scores: [{ id, title, updated: 1, score: read }],
    listed,
    sources: [{ id, layout }],
    checked: [{ id, measures: [1] }],
  })
  await page.goto(server.resolvedUrls?.local[0] ?? '')
  const row = page.getByRole('listitem').filter({ hasText: title })
  await row.getByText('piano · 16 measures').waitFor()
  const { scores, ...others } = await libraryNow(page)
  assert.deepEqual(others, {
    listed,
    reports: [],
    sources: [{ id, layout, pages: [3] }],
  })
  assert.deepEqual(
    scores?.map((stored) => stored.id),
    [id],
  )

  await row.getByRole('link').click()
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('!')
  assert.deepEqual(await checkLines(page), [
    'Measure 1: the import was unsure of these notes.',
  ])
  assert.equal(await page.locator('.source-page > .unsure').count(), 1)
  assert.deepEqual(errors, [])
})

// Measures of quarter notes for a piano's right hand, which a page 700 wide
// breaks over several lines.
function quarters(title: string, count: number): Score {
  const empty = newScore({
    id: title.toLowerCase(),
    title,
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: count,
  })
  const [piano] = empty.parts
  const [right, left] = piano?.staves ?? []
  assert.ok(piano && right && left)
  const quarter = (): Event => ({
    duration: { base: 'quarter', dots: 0 },
    notes: [{ step: 'C', alter: 0, octave: 5 }],
  })
  const measures = right.measures.map((measure) => ({
    ...measure,
    voices: [{ events: [quarter(), quarter(), quarter(), quarter()] }],
  }))
  return { ...empty, parts: [{ ...piano, staves: [{ measures }, left] }] }
}

async function openQuarters(page: Page, score: Score): Promise<void> {
  await page.setViewportSize({ width: 700, height: 1000 })
  await page.locator('input[type=file]').setInputFiles({
    name: `${score.id}.gakufu`,
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(score)),
  })
  await page.locator('.systems .system').last().locator('svg').waitFor()
}

test('a hairpin taken off, and put back, is taken off and put back on every line it runs along', async () => {
  // Nine measures, with a crescendo from the first note to the last.
  const at = (measure: number, event: number) => ({
    part: 0,
    staff: 0,
    voice: 0,
    measure,
    event,
  })
  const score = toggleHairpin(
    quarters('Swell', 9),
    at(0, 0),
    at(8, 3),
    'crescendo',
  )

  const { page, errors } = await openApp()
  await openQuarters(page, score)
  const lines = page.locator('.systems .system')
  const hairpins = () =>
    lines.evaluateAll((systems) =>
      systems.map((system) => system.querySelectorAll('.vf-hairpin').length),
    )
  // The lines between the first and the last hold neither of its ends.
  const drawn = await hairpins()
  assert.ok(drawn.length >= 3, `${drawn.length} lines`)
  assert.deepEqual(new Set(drawn), new Set([1]))

  await page.keyboard.press('e')
  await lines.first().locator('.vf-notehead').first().click({ force: true })
  // The last head on a line is the left hand's rest, and the one before it
  // the right hand's last note.
  const heads = lines.last().locator('.vf-notehead')
  await heads
    .nth((await heads.count()) - 2)
    .click({ force: true, modifiers: ['Shift'] })
  await page.keyboard.press('<')
  assert.deepEqual(new Set(await hairpins()), new Set([0]))
  await page.keyboard.press('u')
  assert.deepEqual(await hairpins(), drawn)
  assert.deepEqual(errors, [])
})

// What each line of the open score shows, as it is in the page. VexFlow
// numbers what it draws as it goes, so those numbers are left out.
function drawings(page: Page): Promise<string[]> {
  return page
    .locator('.systems .system')
    .evaluateAll((systems) =>
      systems.map((system) =>
        (system.querySelector('svg')?.outerHTML ?? '').replace(
          / id="[^"]*"/g,
          '',
        ),
      ),
    )
}

// What the open score shows once it is left for the library and opened
// again, when no drawing of it is there to be kept.
async function drawnAnew(page: Page, title: string): Promise<string[]> {
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await openSample(page, title)
  await laidOut(page)
  return drawings(page)
}

async function typeLine(page: Page, line: string): Promise<void> {
  await page.keyboard.press(':')
  await page.getByRole('textbox', { name: 'Typed line' }).waitFor()
  await page.keyboard.type(line)
  await page.keyboard.press('Enter')
}

test('a clef changed in the middle of a measure leaves every line as the score opened anew shows it', async () => {
  const { page, errors } = await openApp()
  await openQuarters(page, quarters('Clefs', 12))
  const lines = page.locator('.systems .system')
  assert.ok((await lines.count()) >= 3, `${await lines.count()} lines`)
  const opened = await drawings(page)

  // From the third note of the second line's first measure, so the measures
  // after it, on that line and the ones under it, are in the bass clef too.
  await page.keyboard.press('e')
  await lines.nth(1).locator('.vf-notehead').nth(2).click({ force: true })
  await typeLine(page, 'clef bass')
  const changed = await drawings(page)
  assert.equal(changed[0], opened[0])
  assert.notEqual(changed[1], opened[1])
  assert.notEqual(changed.at(-1), opened.at(-1))
  assert.deepEqual(await drawnAnew(page, 'Clefs'), changed)
  assert.deepEqual(errors, [])
})

test('an octave line put over notes on three lines, taken off, and put back leaves every line as the score opened anew shows it', async () => {
  const { page, errors } = await openApp()
  await openQuarters(page, quarters('Octaves', 12))
  const lines = page.locator('.systems .system')
  assert.ok((await lines.count()) >= 3, `${await lines.count()} lines`)
  const opened = await drawings(page)

  // From the first line's third note to the third line's second.
  await page.keyboard.press('e')
  await lines.first().locator('.vf-notehead').nth(2).click({ force: true })
  await lines
    .nth(2)
    .locator('.vf-notehead')
    .nth(1)
    .click({ force: true, modifiers: ['Shift'] })
  await typeLine(page, '8va')
  const under = await drawings(page)
  for (const line of [0, 1, 2]) assert.notEqual(under[line], opened[line])

  await typeLine(page, '8va')
  assert.deepEqual(await drawings(page), opened)
  await typeLine(page, '8va')
  assert.deepEqual(await drawings(page), under)
  assert.deepEqual(await drawnAnew(page, 'Octaves'), under)
  assert.deepEqual(errors, [])
})

test('words typed as a verse’s text are drawn on their line and no other while they are typed, and cancelled leave every line as the score opened anew shows it', async () => {
  const { page, errors } = await openApp()
  await openQuarters(page, quarters('Words', 12))
  // Wider than four measures need, so words under them move none to the
  // next line.
  await page.setViewportSize({ width: 780, height: 1000 })
  await laidOut(page)
  const lines = page.locator('.systems .system')
  assert.equal(await lines.count(), 3)
  const opened = await drawings(page)

  await page.keyboard.press('e')
  await lines.first().locator('.vf-notehead').first().click({ force: true })
  await openVersesAsText(page)
  await page.keyboard.type('la la mi')
  await lines.first().getByText('mi').waitFor()
  const typed = await drawings(page)
  assert.notEqual(typed[0], opened[0])
  assert.deepEqual(typed.slice(1), opened.slice(1))

  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.verse-text').count(), 0)
  assert.deepEqual(await drawings(page), opened)
  assert.deepEqual(await drawnAnew(page, 'Words'), opened)
  assert.deepEqual(errors, [])
})

test('a measure passed as right loses its tag, comes by it again when that is undone, and every line is as the score opened anew shows it', async () => {
  const score = quarters('Passed', 12)
  const [piano] = score.parts
  const [right, left] = piano?.staves ?? []
  assert.ok(piano && right && left)
  // The tenth measure is a beat short.
  const measures = right.measures.map((measure, index) => {
    const [voice] = measure.voices
    return index === 9 && voice
      ? { ...measure, voices: [{ events: voice.events.slice(1) }] }
      : measure
  })
  const short = {
    ...score,
    parts: [{ ...piano, staves: [{ measures }, left] }],
  }
  const { page, errors } = await openApp()
  await openQuarters(page, short)
  const lines = page.locator('.systems .system')
  assert.ok((await lines.count()) >= 3, `${await lines.count()} lines`)
  const opened = await drawings(page)
  const tags = page.locator('.overlay .check-tag')
  assert.deepEqual(await tags.allTextContents(), ['short'])

  await page.keyboard.press('e')
  await page.keyboard.press('F8')
  await page.keyboard.press('Enter')
  assert.equal(
    await page.locator('.status .notice').textContent(),
    'Passed as right. Nothing left to check.',
  )
  assert.equal(await tags.count(), 0)
  assert.deepEqual(await drawings(page), opened)
  await page.keyboard.press('u')
  assert.deepEqual(await tags.allTextContents(), ['short'])
  assert.deepEqual(await drawings(page), opened)
  await page.keyboard.press('Shift+U')
  assert.equal(await tags.count(), 0)
  assert.deepEqual(await drawnAnew(page, 'Passed'), opened)
  assert.equal(await tags.count(), 0)
  assert.deepEqual(errors, [])
})

test('a dark theme, and a score left on its light paper under it, change how the lines look and nothing of what is drawn, which is as the score opened anew shows it', async () => {
  const { page, errors } = await openApp()
  await openQuarters(page, quarters('Paper', 12))
  const opened = await drawings(page)
  const filters = () =>
    page
      .locator('.systems svg')
      .evaluateAll((all) => all.map((svg) => getComputedStyle(svg).filter))
  const count = opened.length
  assert.ok(count >= 3, `${count} lines`)
  assert.deepEqual(await filters(), Array(count).fill('none'))

  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByRole('radio', { name: 'Dark', exact: true }).check()
  assert.deepEqual(
    await filters(),
    Array(count).fill('invert(1) hue-rotate(180deg)'),
  )
  assert.deepEqual(await drawings(page), opened)
  const choice = page.getByRole('group', { name: 'Score when dark' })
  await choice.getByLabel('On its paper').check()
  assert.deepEqual(await filters(), Array(count).fill('none'))
  assert.deepEqual(await drawings(page), opened)
  await choice.getByLabel('As the app').check()
  assert.deepEqual(
    await filters(),
    Array(count).fill('invert(1) hue-rotate(180deg)'),
  )
  assert.deepEqual(await drawings(page), opened)

  await page.keyboard.press('Escape')
  assert.deepEqual(await drawnAnew(page, 'Paper'), opened)
  assert.deepEqual(errors, [])
})

test('the music made larger, and smaller again, leaves every line as the score opened anew at that size shows it', async () => {
  const { page, errors } = await openApp()
  await openQuarters(page, quarters('Sizes', 12))
  const opened = await drawings(page)

  await page.getByRole('button', { name: 'Options' }).click()
  const size = page.getByRole('group', { name: 'Music size' })
  await size.getByLabel('Large').check()
  await laidOut(page)
  const large = await drawings(page)
  assert.notEqual(large[0], opened[0])
  await page.keyboard.press('Escape')
  assert.deepEqual(await drawnAnew(page, 'Sizes'), large)

  await page.getByRole('button', { name: 'Options' }).click()
  await size.getByLabel('Medium').check()
  await laidOut(page)
  assert.deepEqual(await drawings(page), opened)
  await page.keyboard.press('Escape')
  assert.deepEqual(await drawnAnew(page, 'Sizes'), opened)
  assert.deepEqual(errors, [])
})
