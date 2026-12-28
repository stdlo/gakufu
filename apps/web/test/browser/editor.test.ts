import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { after, afterEach, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { guitarStudy, odeToJoy, type Score } from '@gakufu/core'
import { chromium, type Browser, type Page } from 'playwright'
import { createServer, type ViteDevServer } from 'vite'
import { savedScore } from './savedScore.ts'

let server: ViteDevServer
let browser: Browser

before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    logLevel: 'warn',
  })
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  })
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
async function openApp(): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext()
  const page = await context.newPage()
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
  await page.getByRole('button', { name: 'Create' }).click()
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
    .fill('transpose up 2')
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
  await page.getByLabel('Import report').waitFor()
  await page
    .getByRole('heading', { name: 'Auld Lang Syne', level: 1 })
    .waitFor()
  assert.deepEqual(errors, [])
})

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

// Opens one of the two sample scores an empty library starts with.
async function openSample(page: Page, title: string): Promise<void> {
  await page.getByRole('link', { name: new RegExp(title) }).click()
  await page.locator('.systems svg').first().waitFor()
}

test('a score opens for viewing, where typing changes nothing until Edit', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Backspace')
  await page
    .getByText('Viewing only: press Edit, or E, to change it.')
    .waitFor()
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
  const stack = page.getByRole('option', { name: /^Stacking/ })
  assert.equal(
    await stack.innerText().then((text) => text.replace(/\s+/g, ' ')),
    'Stacking, where notes go into one chord: on or off in Notes O',
  )
  await page.getByRole('combobox', { name: 'Search commands' }).fill('note g')
  const letter = page.getByRole('option', { name: /^Note G/ })
  assert.equal(
    await letter.innerText().then((text) => text.replace(/\s+/g, ' ')),
    'Note G in Notes G',
  )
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
  assert.equal(viewing.includes('DeleteBackspace'), false)
  await page.keyboard.press('Escape')

  await page.keyboard.press('e')
  await page.keyboard.press('n')
  await page.keyboard.press('?')
  await page.getByRole('combobox', { name: 'Keys in Notes' }).waitFor()
  const writing = await listed(page)
  assert.deepEqual(writing.slice(0, 3), ['Note AA', 'Note BB', 'Note CC'])
  assert.equal(writing.includes('DeleteBackspace'), true)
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
  await page.getByText('Teal').click()
  await page.getByText('Dark', { exact: true }).click()
  await page.getByText('Plain', { exact: true }).click()
  const applied = () =>
    page.evaluate(() => ({
      look: document.documentElement.dataset.look,
      accent: document.documentElement.dataset.accent,
      dark: document.documentElement.hasAttribute('data-dark'),
    }))
  const chosen = { look: 'plain', accent: 'teal', dark: true }
  assert.deepEqual(await applied(), chosen)
  await page.reload()
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
  assert.deepEqual(await applied(), chosen)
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
  await page.getByRole('button', { name: 'Write notes' }).click()
  // The quarter is on too, and the pointer is not over it.
  assert.equal(
    await ground('Write notes'),
    await ground('Length: quarter note'),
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
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByLabel('Guitar tablature under the staff').uncheck()
  await page.waitForTimeout(200)
  const stavesWithout = await page.locator('.systems svg').first().innerHTML()
  // The first system is drawn again without its tablature staff.
  assert.ok(stavesWithout.length < stavesWithTab.length * 0.8)
  // Its key brings the tablature back.
  await page.keyboard.press('Escape')
  await page.keyboard.press('Shift+T')
  await page.waitForTimeout(200)
  const stavesAgain = await page.locator('.systems svg').first().innerHTML()
  assert.equal(stavesAgain.length, stavesWithTab.length)
  assert.deepEqual(errors, [])
})

test('each row under the staff is switched on from Options and kept after a reload', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const rows = [
    ['Guitar tablature under the staff', '.vf-tabnote'],
    ['Recorder fingerings under the notes', '.vf-fingering'],
    ['Note names under the notes', '.vf-note-name'],
  ] as const
  const drawn = (kind: string) =>
    page.locator(`.systems svg >> nth=0 >> ${kind}`).first()
  await page.getByRole('button', { name: 'Options' }).click()
  for (const [label, kind] of rows) {
    assert.equal(await page.locator(kind).count(), 0)
    await page.getByLabel(label).check()
    await drawn(kind).waitFor({ state: 'attached' })
  }
  await savedScore(page, 'Ode to Joy')
  await page.reload()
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
    const numbers = [...system.querySelectorAll('.vf-finger text')]
    const heads = [...system.querySelectorAll('.vf-notehead text')]
    const [line] = system.querySelectorAll('.vf-stave path')
    const top = Number(line?.getAttribute('d')?.split(/[ L]/)[1])
    const middle = (text: Element) => {
      const { left, width } = text.getBoundingClientRect()
      return left + width / 2
    }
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
    'After "time" comes one of 2/4, 3/4, 4/4, 5/4, 6/4, 2/2, 3/8, 6/8, 9/8, 12/8.',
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
  await page.keyboard.press('Enter')
  await page
    .getByRole('status')
    .getByText(
      'Dynamics are not typed here yet: the command list, on Ctrl+K, has pp to ff.',
    )
    .waitFor()

  const score = await savedScore(page, 'Typed line')
  assert.deepEqual(score.measures[0]?.time, { beats: 3, beatType: 4 })
  // The key was typed and cancelled: it is the new score's own still.
  assert.deepEqual(score.measures[0]?.key, { fifths: 0, mode: 'major' })
  assert.deepEqual(
    firstVoice(score, 0)?.map(({ notes }) => notes[0]?.step),
    ['G', undefined, undefined],
  )
  assert.deepEqual(errors, [])
})

test('Escape goes to Normal and stops there, and V goes on to View', async () => {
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
  assert.equal(await mode.textContent(), 'View')
  await page.keyboard.press('Escape')
  assert.equal(await mode.textContent(), 'View')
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

test('U undoes and Y redoes in every mode, and both are letters in a text box', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Undone')
  const notes = async () =>
    firstVoice(await savedScore(page, 'Undone'), 0)?.map((event) =>
      event.notes.map((note) => note.step).join(),
    )
  await page.keyboard.press('n')
  for (const key of ['g', 'a', 'u']) await page.keyboard.press(key)
  assert.deepEqual(await notes(), ['G', '', ''])
  await page.keyboard.press('y')
  assert.deepEqual(await notes(), ['G', 'A', ''])
  await page.keyboard.press('Escape')
  await page.keyboard.press('u')
  assert.deepEqual(await notes(), ['G', '', ''])
  await page.keyboard.press('y')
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

test('the command list while viewing finds an editing command and says what it needs', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('Control+k')
  await page
    .getByRole('combobox', { name: 'Search commands' })
    .fill('transpose up 2')
  const option = page.getByRole('option', { name: /Transpose up 2 semitones/ })
  assert.match((await option.textContent()) ?? '', /while editing$/)
  await page.keyboard.press('Enter')
  await page
    .getByText('Viewing only: press Edit, or E, to change it.')
    .waitFor()
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(score.measures[0]?.key, { fifths: 0, mode: 'major' })
  assert.deepEqual(errors, [])
})

test('stored settings that are not choices fall back to the defaults', async () => {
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

test("a score's menu in the library changes its instrument, and deletes it when asked twice", async () => {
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
  await ode
    .getByRole('alert')
    .getByText('The lower staff has notes or markings')
    .waitFor()

  // Escape closes the menu and gives the keyboard back to its button.
  const more = page.getByRole('button', { name: 'More for Ode to Joy' })
  await more.click()
  await page.keyboard.press('Escape')
  assert.equal(await page.getByRole('menu').count(), 0)
  assert.equal(
    await more.evaluate((button) => button === document.activeElement),
    true,
  )

  await page.getByRole('button', { name: 'More for Ode to Joy' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByRole('menuitem', { name: 'Really delete?' }).click()
  await page
    .getByRole('link', { name: /Ode to Joy/ })
    .waitFor({ state: 'detached' })
  assert.equal(
    await page.getByRole('link', { name: /Study in A minor/ }).count(),
    1,
  )
  assert.deepEqual(errors, [])
})

test('the browser is asked to keep the library once it has a score of its own', async () => {
  const context = await browser.newContext()
  // Stands in for a browser that agrees, and counts how often it is asked.
  await context.addInitScript(() => {
    navigator.storage.persist = async () => {
      const asked = Number(localStorage.getItem('asked') ?? 0) + 1
      localStorage.setItem('asked', String(asked))
      return true
    }
    navigator.storage.persisted = async () =>
      localStorage.getItem('asked') !== null
  })
  const page = await context.newPage()
  const asked = () => page.evaluate(() => localStorage.getItem('asked'))
  await page.goto(server.resolvedUrls?.local[0] ?? '')
  const warning = page.getByText(/^These scores are only in this browser/)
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
  await page.keyboard.press('p')
  // The selection's overlay lies over the notes, so the click is made at
  // the note's place whatever is on top.
  await page.locator('.systems .vf-notehead').nth(2).dblclick({ force: true })
  await page
    .getByRole('img', {
      name: 'Tablature: string 1 fret 0, string 1 fret 0, string 1 fret 1, string 1 fret 3',
    })
    .waitFor()
  assert.deepEqual(errors, [])
})

test('the speed slider says how fast the score will play', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const speed = page.getByRole('slider', { name: 'Playback speed' })
  assert.equal(await speed.inputValue(), '1')
  await speed.fill('0.6')
  await page.getByText('60%', { exact: true }).waitFor()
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
  await page.getByText(/^The browser did not print\./).waitFor()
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
  await page.getByRole('menuitem', { name: 'Really delete?' }).click()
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
    'half.mid could not be opened: The MIDI file stops too early. It may have been cut off.',
  )
  assert.deepEqual(errors, [])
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
  await page.getByText('There are no chords in this text').waitFor()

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
  await report.getByText('Rhythm: a text tab does not say').waitFor()
  assert.deepEqual(errors, [])
})

// Pastes a text on the page itself, outside any text box.
function pasteOnPage(page: Page, text: string): Promise<void> {
  return page.evaluate((pasted) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', pasted)
    document.body.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true }),
    )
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
  '',
  'G                    C       G',
  'Amazing grace, how sweet the sound',
].join('\n')

test('a chord sheet pasted on the library page opens as a score with its chord symbols, its words, and its report', async () => {
  const { page, errors } = await openApp()
  await pasteOnPage(page, CHORD_SHEET)
  await page.getByText('Paste a tab, or words with chords over them.').waitFor()
  const box = page.getByRole('textbox', { name: 'Tab or chord sheet' })
  assert.equal(await box.inputValue(), CHORD_SHEET)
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
  assert.match(
    (await report.locator('li').first().textContent()) ?? '',
    /^Measures and rhythm: a chord sheet has no bar lines and no note lengths, so both are a guess/,
  )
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
    'An .omr file holds only the pages. Its .mxl file, which holds the music, is needed too: choose both at once.',
  )
  assert.deepEqual(errors, [])
})

test('importing a PDF offers the scripts, and asks for a service only when unfolded', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('button', { name: 'Import PDF' }).click()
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
  await page.getByText('Use an import service instead').click()
  assert.equal(await address.isVisible(), true)
  assert.deepEqual(errors, [])
})
