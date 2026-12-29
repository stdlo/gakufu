// The app on a phone: a narrow touch screen, tapped and never clicked or
// typed on but for text.

import assert from 'node:assert/strict'
import { after, afterEach, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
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

afterEach(async () => {
  await Promise.all(browser.contexts().map((context) => context.close()))
})

type Density = 'roomy' | 'compact'

// The app on a phone, in pixels as wide as most iPhones unless said, with
// the buttons as a phone has them unless others are chosen.
async function openApp(
  width = 390,
  density?: Density,
): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext({
    viewport: { width, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  const page = await context.newPage()
  if (density) {
    await page.addInitScript(
      (chosen) => localStorage.setItem('gakufu.settings', chosen),
      JSON.stringify({ density }),
    )
  }
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(server.resolvedUrls?.local[0] ?? '')
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  return { page, errors }
}

// A narrow phone's View and Edit say too which of them is on.
const SWITCH: Record<string, RegExp> = {
  View: /^View(, now editing)?$/,
  Edit: /^Edit(, now viewing)?$/,
}

async function press(page: Page, ...names: string[]): Promise<void> {
  for (const name of names) {
    await page
      .getByRole('button', { name: SWITCH[name] ?? name, exact: true })
      .tap()
  }
}

async function openSample(page: Page, title: string): Promise<void> {
  await page.getByRole('link', { name: new RegExp(title) }).tap()
  await page.locator('.systems svg').first().waitFor()
}

async function newScore(page: Page, title: string): Promise<void> {
  await press(page, 'New score')
  await page.getByLabel('Title').fill(title)
  await page.getByLabel('Measures').fill('2')
  await press(page, 'Make a score')
  await page.locator('.systems svg').first().waitFor()
}

// The first staff's notes in a measure, as the library has them saved:
// 'G4 quarter', or 'rest half'.
async function stored(page: Page, title: string, measure = 0) {
  const score = await savedScore(page, title)
  const events =
    score.parts[0]?.staves[0]?.measures[measure]?.voices[0]?.events ?? []
  return events.map(({ notes, duration }) => {
    const names = notes.map(({ step, octave }) => `${step}${octave}`).join(' ')
    return `${names || 'rest'} ${duration.base}`
  })
}

// How many notes, rests, or chords are selected.
function selectedCount(page: Page): Promise<number> {
  return page.locator('.overlay .selected').count()
}

// Where the selection is laid over the music, which a zoom does not move.
function selectionPlaces(page: Page): Promise<(string | null)[]> {
  return page
    .locator('.overlay .selected')
    .evaluateAll((marks) => marks.map((mark) => mark.getAttribute('style')))
}

// The middle of the nth notehead of the page.
async function notehead(page: Page, index: number) {
  const box = await page
    .locator('.systems .vf-notehead')
    .nth(index)
    .boundingBox()
  assert.ok(box)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

type Point = { x: number; y: number }

// Draws a finger, or each of two, from one place to another, as a touch
// screen reports it. The second comes down after the first.
async function swipe(
  page: Page,
  ...fingers: { from: Point; to: Point }[]
): Promise<void> {
  const session = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at: Point[]) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: at.map((point, id) => ({ ...point, id })),
    })
  const starts = fingers.map(({ from }) => from)
  for (const [index] of fingers.entries()) {
    await send('touchStart', starts.slice(0, index + 1))
  }
  for (let step = 1; step <= 10; step += 1) {
    await send(
      'touchMove',
      fingers.map(({ from, to }) => ({
        x: from.x + ((to.x - from.x) * step) / 10,
        y: from.y + ((to.y - from.y) * step) / 10,
      })),
    )
  }
  await send('touchEnd', [])
}

test('a note is written and changed with taps alone', async () => {
  const { page, errors } = await openApp()
  await newScore(page, 'Tapped')
  await press(page, 'Notes', 'Note C', 'Note E')
  await press(page, 'Length: half note', 'Note G')
  assert.deepEqual(await stored(page, 'Tapped'), [
    'C5 quarter',
    'E5 quarter',
    'G5 half',
  ])

  await press(page, 'Notes', 'Previous note', 'Up a step')
  await press(page, 'Previous note', 'Down an octave', 'Down a step')
  await press(page, 'Next note', 'Next note', 'Delete')
  assert.deepEqual(await stored(page, 'Tapped'), [
    'B3 quarter',
    'F5 quarter',
    'rest half',
  ])

  await press(page, 'Undo', 'Up an octave')
  assert.deepEqual(await stored(page, 'Tapped'), [
    'B3 quarter',
    'F5 quarter',
    'G6 half',
  ])
  await press(page, 'Undo', 'Redo')
  assert.equal((await stored(page, 'Tapped'))[2], 'G6 half')
  assert.deepEqual(errors, [])
})

test('while writing, a tap on the staff writes a note there and a scroll writes nothing', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Notes')
  const [first, third] = [await notehead(page, 0), await notehead(page, 2)]
  // From another note's line, so that writing where the finger comes down
  // would show.
  const from = { x: third.x, y: first.y }
  await swipe(page, { from, to: { x: from.x, y: from.y - 150 } })
  assert.notEqual(
    await page.locator('.sheet').evaluate((sheet) => sheet.scrollTop),
    0,
  )
  assert.deepEqual(await stored(page, 'Ode to Joy'), [
    'E4 quarter',
    'E4 quarter',
    'F4 quarter',
    'G4 quarter',
  ])

  // On the first note's line, where the third note is.
  await page.locator('.sheet').evaluate((sheet) => sheet.scrollTo(0, 0))
  await page.touchscreen.tap(third.x, first.y)
  assert.deepEqual(await stored(page, 'Ode to Joy'), [
    'E4 quarter',
    'E4 quarter',
    'E4 quarter',
    'G4 quarter',
  ])
  assert.deepEqual(errors, [])
})

test('a tap selects a note, a double tap its measure, and a finger drawn sideways a run', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const second = await notehead(page, 1)
  const fourth = await notehead(page, 3)
  // A score opens with its first note selected.
  const opened = await selectionPlaces(page)
  await page.touchscreen.tap(fourth.x, fourth.y)
  assert.equal(await selectedCount(page), 1)
  assert.notDeepEqual(await selectionPlaces(page), opened)
  // Nothing is asked of the page between the two, which have to be close
  // together in time.
  await page.touchscreen.tap(second.x, second.y)
  await page.touchscreen.tap(second.x, second.y)
  assert.equal(await selectedCount(page), 4)
  await swipe(page, { from: second, to: fourth })
  assert.equal(await selectedCount(page), 3)
  assert.deepEqual(errors, [])
})

test('two fingers spread on the music zoom it and select nothing', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const third = await notehead(page, 2)
  const opened = await selectionPlaces(page)
  await swipe(
    page,
    { from: third, to: { x: third.x - 80, y: third.y } },
    {
      from: { x: third.x + 40, y: third.y },
      to: { x: third.x + 120, y: third.y },
    },
  )
  const scale = await page.evaluate(() => window.visualViewport?.scale ?? 1)
  assert.ok(scale > 1.5, `zoomed ${scale} times`)
  assert.deepEqual(await selectionPlaces(page), opened)
  assert.deepEqual(errors, [])
})

test('a pen that scrolls the music selects nothing, and one that taps selects', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const { x, y } = await notehead(page, 2)
  const music = page.locator('.music')
  const opened = await selectionPlaces(page)
  const pen = {
    pointerType: 'pen',
    pointerId: 7,
    isPrimary: true,
    clientX: x,
    clientY: y,
  }
  await music.dispatchEvent('pointerdown', { ...pen, buttons: 1 })
  await music.dispatchEvent('pointercancel', pen)
  assert.deepEqual(await selectionPlaces(page), opened)

  await music.dispatchEvent('pointerdown', { ...pen, buttons: 1 })
  await music.dispatchEvent('pointerup', pen)
  await music.dispatchEvent('click', { clientX: x, clientY: y })
  assert.notDeepEqual(await selectionPlaces(page), opened)
  assert.deepEqual(errors, [])
})

test('a menu stays open through a tap that gives its item no focus, as in Safari', async () => {
  const { page, errors } = await openApp()
  await press(page, 'More for Study in A minor')
  const item = page.getByRole('menuitem', { name: 'Change to piano' })
  // Safari takes the focus from what had it and gives it to nothing.
  await item.evaluate((button) => {
    button.addEventListener('mousedown', (event) => event.preventDefault())
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
  })
  await item.tap({ timeout: 2000 })
  await page.getByText('piano · 8 measures').waitFor()

  await press(page, 'More for Ode to Joy')
  await page.getByRole('searchbox', { name: 'Search scores' }).tap()
  assert.equal(await page.getByRole('menu').count(), 0)
  assert.deepEqual(errors, [])
})

test("every export in a score's menu saves its file within the tap, and the file outlasts the next two", async () => {
  const { page, errors } = await openApp()
  // Safari may refuse a file saved after the tap, and reads one only once
  // its question is answered.
  await page.evaluate(() => {
    const saved: string[] = []
    const click = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function save() {
      saved.push(`${window.event?.type} ${this.href}`)
      document.body.dataset.saved = saved.join('\n')
      click.call(this)
    }
  })
  for (const [item, name] of [
    ['Save a copy', 'Ode to Joy.gakufu'],
    ['Export MusicXML', 'Ode to Joy.musicxml'],
    ['Export MIDI', 'Ode to Joy.mid'],
  ] as const) {
    await press(page, 'More for Ode to Joy')
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('menuitem', { name: item }).tap(),
    ])
    assert.equal(download.suggestedFilename(), name)
  }
  const saved = await page.evaluate(() =>
    Promise.all(
      (document.body.dataset.saved ?? '').split('\n').map(async (line) => {
        const [during, address = ''] = line.split(' ')
        const text = await (await fetch(address)).text()
        return { during, starts: text.trimStart().slice(0, 5) }
      }),
    ),
  )
  assert.deepEqual(saved, [
    { during: 'click', starts: '{"for' },
    { during: 'click', starts: '<?xml' },
    { during: 'click', starts: 'MThd\0' },
  ])
  // With one more, the oldest is no longer held in memory.
  await press(page, 'More for Ode to Joy')
  await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Save a copy' }).tap(),
  ])
  const held = await page.evaluate(() =>
    Promise.all(
      (document.body.dataset.saved ?? '').split('\n').map((line) =>
        fetch(line.split(' ')[1] ?? '').then(
          () => true,
          () => false,
        ),
      ),
    ),
  )
  assert.deepEqual(held, [false, true, true, true])
  assert.deepEqual(errors, [])
})

test('Escape closes a menu and the command list when nothing has the focus', async () => {
  const { page, errors } = await openApp()
  await press(page, 'More for Ode to Joy')
  // Safari leaves it so after a tap on a button.
  const loseFocus = () =>
    page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur()
      }
    })
  await loseFocus()
  await page.keyboard.press('Escape')
  assert.equal(await page.getByRole('menu').count(), 0)

  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Commands')
  await loseFocus()
  await page.keyboard.press('Escape')
  assert.equal(await page.getByRole('dialog', { name: 'Commands' }).count(), 0)
  // It closes the list and no more: the score is still being edited.
  await page.getByRole('toolbar', { name: 'Editing' }).waitFor()
  assert.deepEqual(errors, [])
})

test('the command list outlives the keyboard being put away, and closes at a tap outside it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Commands')
  const search = page.getByRole('combobox', { name: 'Search commands' })
  await search.fill('add a measure before')
  await search.blur()
  await page.getByRole('option', { name: 'Add a measure before' }).tap()
  assert.deepEqual(await stored(page, 'Ode to Joy'), ['rest whole'])

  await press(page, 'Commands')
  await page.touchscreen.tap(195, 800)
  assert.equal(await page.getByRole('dialog', { name: 'Commands' }).count(), 0)
  assert.deepEqual(errors, [])
})

test('“This score”, Options, and Transpose have a button that closes them', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit')
  for (const name of ['This score', 'Options', 'Transpose']) {
    // The app's options open from the foot of the score's menu.
    if (name === 'Options') await press(page, 'This score')
    await press(page, name)
    await page.getByRole('heading', { name, exact: true }).waitFor()
    await press(page, 'Close')
    await page
      .getByRole('heading', { name, exact: true })
      .waitFor({ state: 'hidden' })
  }
  assert.deepEqual(errors, [])
})

test('a button turned on looks turned on right after the tap', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit')
  const write = page.getByRole('button', { name: 'Notes', exact: true })
  await write.tap()
  const ground = (button: typeof write) =>
    button.evaluate((element) => getComputedStyle(element).backgroundColor)
  // It has the mode's colour, as the mode's block on the status line has.
  assert.equal(await ground(write), await ground(page.locator('.status .mode')))
  assert.deepEqual(errors, [])
})

test('an option is applied where the browser refuses to store it', async () => {
  const { page, errors } = await openApp()
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Refused', 'QuotaExceededError')
    }
  })
  await press(page, 'Options')
  await page.getByRole('radio', { name: 'Dark' }).check()
  await page.getByRole('radio', { name: 'Teal' }).check()
  assert.deepEqual(
    await page.evaluate(() => ({
      accent: document.documentElement.dataset.accent,
      dark: document.documentElement.hasAttribute('data-dark'),
    })),
    { accent: 'teal', dark: true },
  )
  assert.equal(
    await page.getByRole('radio', { name: 'Dark' }).isChecked(),
    true,
  )
  assert.deepEqual(errors, [])
})

// What on the page a finger or a screen reader would have trouble with:
// a control with no name, one smaller than a fingertip, and a text box that
// Safari would zoom into.
function troubles(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = []
    const controls = document.querySelectorAll<HTMLElement>(
      'button, input, select, textarea, summary, a:not(.import-pdf a), ' +
        '.fretboard .pick',
    )
    for (const control of controls) {
      if (!control.checkVisibility()) continue
      const label = control.closest('label')
      const name =
        control.getAttribute('aria-label') ??
        (label ?? control).textContent?.trim() ??
        ''
      if (name === '') found.push(`no name: ${control.outerHTML}`)
      const target = (label ?? control).getBoundingClientRect()
      if (target.width < 44 || target.height < 44) {
        found.push(`${name} is ${target.width} by ${target.height}`)
      }
      const isText = control.matches('input, select, textarea')
      if (
        isText &&
        Number.parseFloat(getComputedStyle(control).fontSize) < 16
      ) {
        found.push(`${name} has letters under 16 pixels`)
      }
    }
    return found
  })
}

// What is wider than the screen, and so slides sideways.
function sliding(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    ['html', '.sheet', '.bar.top', '.bar.touch'].filter((selector) => {
      const box = document.querySelector(selector)
      return box && box.scrollWidth > box.clientWidth
    }),
  )
}

async function assertUsable(page: Page, shown: string): Promise<void> {
  assert.deepEqual(await troubles(page), [], shown)
  assert.deepEqual(await sliding(page), [], shown)
}

// Each width that is tried, with the buttons of each kind.
const PHONES = [390, 360].flatMap((width) =>
  (['roomy', 'compact'] as const).map((density) => ({ width, density })),
)

for (const { width, density } of PHONES) {
  test(`on the library every control is named, large enough, and on a screen ${width} wide, ${density}`, async () => {
    const { page, errors } = await openApp(width, density)
    await assertUsable(page, 'The library')
    for (const panel of ['New score', 'Import PDF', 'Paste a tab', 'Options']) {
      await press(page, panel)
      await assertUsable(page, panel)
      await press(page, panel === 'Options' ? 'Close' : panel)
    }
    await press(page, 'More for Ode to Joy')
    await assertUsable(page, 'The menu')
    assert.deepEqual(errors, [])
  })

  test(`in the editor every control is named, large enough, and on a screen ${width} wide, ${density}`, async () => {
    const { page, errors } = await openApp(width, density)
    await openSample(page, 'Study in A minor')
    await assertUsable(page, 'Viewing')
    await press(page, 'Speed, 100%')
    await assertUsable(page, 'Speed')
    await press(page, 'Close', 'Edit', 'Fingering', 'Notes')
    await assertUsable(page, 'Writing notes')
    await press(page, 'Fingering', 'Transpose')
    await assertUsable(page, 'Transpose')
    await press(page, 'Close', 'Play in')
    await assertUsable(page, 'Play in')
    await page.getByLabel('From').selectOption('microphone')
    await assertUsable(page, 'Play in from the microphone')
    await press(page, 'Close', 'This score')
    await assertUsable(page, 'This score')
    await press(page, 'Options')
    await assertUsable(page, 'Options')
    await press(page, 'Pressing dev')
    await page.getByRole('heading', { name: 'On a phone' }).waitFor()
    await assertUsable(page, 'What changed')
    assert.deepEqual(errors, [])
  })
}

// The mode's word on the status line, whether its button shows it on, and
// whether the word's block is whole on the screen.
async function modeOn(page: Page, button: string) {
  const block = page.locator('.status .mode')
  const box = await block.boundingBox()
  const width = page.viewportSize()?.width ?? 0
  return {
    word: await block.textContent(),
    pressed: await page
      .getByRole('button', { name: button, exact: true })
      .getAttribute('aria-pressed'),
    onScreen: box !== null && box.x >= 0 && box.x + box.width <= width,
  }
}

for (const { width, density } of PHONES) {
  test(`every mode is entered and left by its button, and its word is read, on a screen ${width} wide, ${density}`, async () => {
    const { page, errors } = await openApp(width, density)
    await openSample(page, 'Ode to Joy')
    assert.equal(await page.locator('.status .mode').textContent(), 'View')
    await press(page, 'Edit')
    const on = { pressed: 'true', onScreen: true }
    assert.deepEqual(await modeOn(page, 'Normal'), { word: 'Normal', ...on })
    for (const mode of ['Notes', 'Fingers', 'Lyrics', 'Chords', 'Measures']) {
      await press(page, mode)
      assert.deepEqual(await modeOn(page, mode), { word: mode, ...on })
      await assertUsable(page, mode)
      await press(page, 'Normal')
      assert.deepEqual(await modeOn(page, 'Normal'), { word: 'Normal', ...on })
      assert.equal(
        await page
          .getByRole('button', { name: mode, exact: true })
          .getAttribute('aria-pressed'),
        'false',
      )
    }
    // The Measures button pressed again is the M key: both staves.
    await press(page, 'Measures', 'Measures')
    assert.equal(
      await page.locator('.status .mode-detail').textContent(),
      '1 of 16 · both staves',
    )
    await press(page, 'View')
    assert.equal(await page.locator('.status .mode').textContent(), 'View')
    assert.deepEqual(errors, [])
  })
}

test('the tools that work in a mode come first in the editing bar, in one order in every mode', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit')
  const spans = [
    ...['Crescendo: on or off', 'Diminuendo: on or off', 'Pedal: on or off'],
  ]
  const whole = [
    ...['Undo', 'Redo', 'Length: whole note', 'Length: half note'],
    ...['Length: quarter note', 'Length: eighth note', 'Length: 16th note'],
    ...['Length: 32nd note', 'Length: 64th note'],
    ...['Dot: on or off', 'Triplet: on or off', 'Stack'],
    ...['Sharpen', 'Flatten', 'Tie', 'Slur', ...spans, 'Voice 1', 'Voice 2'],
    ...['Measure', 'Line', 'Transpose', 'Play in'],
  ]
  const marks = ['Slur', 'Voice 1', 'Voice 2']
  const always = ['Measure', 'Line', 'Transpose', 'Play in']
  const working = {
    Normal: whole.filter((name) => name !== 'Stack'),
    Notes: whole.filter((name) => !spans.includes(name)),
    Fingers: ['Undo', 'Redo', 'Tie', ...marks, ...always],
    Lyrics: ['Undo', 'Redo', ...marks, ...always],
    Chords: ['Undo', 'Redo', ...marks, ...always],
    Measures: [
      ...whole.slice(0, whole.indexOf('Length: 32nd note')),
      ...['Sharpen', 'Flatten', 'Slur', ...spans],
      ...['Voice 1', 'Voice 2', ...always],
    ],
  }
  for (const [mode, expected] of Object.entries(working)) {
    await press(page, mode)
    const tools = await page
      .locator('.bar.edit > :not(.modes) button')
      .evaluateAll((all) =>
        all
          .filter((tool) => tool.checkVisibility())
          .toSorted(
            (a, b) =>
              a.getBoundingClientRect().left - b.getBoundingClientRect().left,
          )
          .map((tool) => ({
            name: tool.getAttribute('aria-label') ?? tool.textContent ?? '',
            isDimmed: tool.getAttribute('aria-disabled') === 'true',
          })),
      )
    const first = tools.slice(0, expected.length)
    assert.deepEqual(
      first.map(({ name }) => name),
      expected,
      mode,
    )
    assert.equal(
      tools.every(({ isDimmed }, at) => isDimmed === at >= expected.length),
      true,
      mode,
    )
  }
  assert.deepEqual(errors, [])
})

test('a passage is fingered from the keys under the score, as notes are written from them', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Fingers')
  await press(page, 'Finger 3', 'Finger 3', 'Finger 4', 'Finger 5')
  await press(page, 'Previous note', 'No finger for this note')
  await press(page, 'Previous note', 'Previous note', 'Previous note')
  await press(page, 'Remove the note’s fingers')
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events.map(
      ({ notes }) => notes[0]?.finger,
    ),
    [3, undefined, 4, undefined],
  )
  // No note was touched.
  assert.deepEqual(await stored(page, 'Ode to Joy'), [
    'E4 quarter',
    'E4 quarter',
    'F4 quarter',
    'G4 quarter',
  ])
  assert.deepEqual(errors, [])
})

for (const width of [390, 360]) {
  test(`a guitar's fretting and plucking fingers have their keys under the score on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width)
    await openSample(page, 'Study in A minor')
    await press(page, 'Edit', 'Fingers')
    await assertUsable(page, 'Fingers on a guitar')
    await press(page, 'Open string', 'Plucking finger i', 'Fretting finger 2')
    await press(page, 'Previous note', 'Previous note', 'Plucking finger m')
    const score = await savedScore(page, 'Study in A minor')
    assert.deepEqual(
      score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events
        .slice(0, 3)
        .map(({ notes }) => [notes[0]?.finger, notes[0]?.pluck]),
      [
        [0, undefined],
        [undefined, 'm'],
        [2, undefined],
      ],
    )
    assert.deepEqual(errors, [])
  })
}

for (const width of [390, 360]) {
  test(`the status line keeps the mode's word clear of what it says on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width)
    // What of the line's text the mode's block lies over.
    const covered = () =>
      page.evaluate(() => {
        const block = document.querySelector('.status .mode')
        if (!block) throw new Error('The page has no status line')
        const { right, bottom } = block.getBoundingClientRect()
        return [...document.querySelectorAll('.status > :not(.mode)')]
          .filter((text) => {
            const box = text.getBoundingClientRect()
            return box.width > 0 && box.left < right && box.top < bottom - 1
          })
          .map((text) => text.textContent)
      })
    const line = page.locator('.status')
    await openSample(page, 'Ode to Joy')
    await press(page, 'Edit', 'Measures', 'Measures')
    assert.deepEqual(await covered(), [])
    // The measure is said once.
    assert.equal(await line.getByText('Measure 1 of 16').count(), 0)
    await page.getByRole('link', { name: 'Back to the library' }).tap()
    await openSample(page, 'Study in A minor')
    await press(page, 'Edit', 'Fingers')
    assert.deepEqual(await covered(), [])
    // A notice has a row of its own.
    await press(page, 'Open string', 'Undo', 'Measures', 'Measures')
    await line.getByText('This part has one staff.').waitFor()
    assert.deepEqual(await covered(), [])
    assert.deepEqual(errors, [])
  })
}

test("every mode's status line is one line with nothing cut short on a screen 360 wide", async () => {
  const { page, errors } = await openApp(360)
  const lineOf = () =>
    page.evaluate(() => {
      const line = document.querySelector('.status')
      const detail = line?.querySelector('.mode-detail')
      return {
        height: line?.getBoundingClientRect().height,
        isCut: detail ? detail.scrollWidth > detail.clientWidth : false,
      }
    })
  for (const instrument of ['piano', 'guitar']) {
    await press(page, 'New score')
    await page.getByLabel('Title').fill(instrument)
    await page.getByLabel('Instrument').selectOption(instrument)
    await page.getByLabel('Measures').fill('120')
    await press(page, 'Make a score')
    await page.locator('.systems svg').first().waitFor()
    // A line that says nothing of its mode is one line high.
    const oneLine = { height: (await lineOf()).height, isCut: false }
    await press(page, 'Notes', 'Stack', 'Note C', 'Note E', 'Note G')
    for (const mode of ['Notes', 'Fingers', 'Lyrics', 'Chords', 'Measures']) {
      await press(page, mode)
      assert.deepEqual(await lineOf(), oneLine, `${mode} on a ${instrument}`)
    }
    if (instrument === 'piano') {
      await press(page, 'Measures')
      assert.deepEqual(await lineOf(), oneLine, 'both staves')
    }
    await page.getByRole('link', { name: 'Back to the library' }).tap()
  }
  assert.deepEqual(errors, [])
})

test('a string at a fret is pressed on the neck with a finger, and what is selected is in sight there', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Study in A minor')
  await press(page, 'Edit', 'Fingering')
  // The panel ends where the keys start, so all of it can be scrolled to.
  const edgeOf = (selector: string, edge: 'top' | 'bottom') =>
    page
      .locator(selector)
      .evaluate((box, side) => box.getBoundingClientRect()[side], edge)
  assert.equal(
    await edgeOf('.side', 'bottom'),
    await edgeOf('.bar.touch', 'top'),
  )
  const place = (name: string) => page.locator('.pick', { hasText: name })
  // The sample starts on the open A string. A finger's middle is up to 21
  // pixels from the place it is meant for.
  const box = await place('String 4, fret 2').boundingBox()
  assert.ok(box)
  await page.touchscreen.tap(
    box.x + box.width / 2 + 21,
    box.y + box.height / 2 - 21,
  )
  await page.getByRole('img', { name: 'string 4 fret 2' }).waitFor()
  // The next note is on that string alone. Moved far up the neck, it is slid
  // into sight when it is come back to.
  await press(page, 'Next note')
  const farUp = place('String 4, fret 12')
  await farUp.scrollIntoViewIfNeeded()
  await farUp.tap()
  const moved = page.getByRole('img', { name: 'string 4 fret 12' })
  await moved.waitFor()
  await press(page, 'Next note')
  await moved.waitFor({ state: 'detached' })
  await page.locator('.neck-slide').evaluate((neck) => {
    neck.scrollLeft = 0
  })
  await press(page, 'Previous note')
  await moved.waitFor()
  const held = page.locator('.fretboard .held circle')
  const dot = await held.boundingBox()
  assert.ok(dot && dot.x >= 0 && dot.x + dot.width <= 390)
  assert.deepEqual(errors, [])
})

test('in Measures the All key under the score selects every measure on both staves', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Measures', 'All')
  assert.equal(
    await page.locator('.status .mode-detail').textContent(),
    '1 to 16 of 16 · both staves',
  )
  assert.deepEqual(errors, [])
})

test('in Measures the repeat signs and the endings have their keys under the score', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Measures')
  await press(page, 'Repeat signs around the selected measures: on or off')
  await press(page, 'Next measure')
  await press(page, 'Next measure', 'Next measure')
  await page.getByRole('button', { name: /^First ending/ }).tap()
  await press(page, 'Next measure', 'Next measure')
  await page.getByRole('button', { name: /^Second ending/ }).tap()
  const { measures } = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    measures
      .slice(0, 7)
      .map(({ repeatStart, ending, repeatEnd }) => [
        repeatStart,
        ending?.join(),
        repeatEnd,
      ]),
    [
      [true, undefined, true],
      [undefined, undefined, undefined],
      [undefined, undefined, undefined],
      [undefined, '1', true],
      [undefined, '2', undefined],
      [undefined, '2', undefined],
      [undefined, undefined, undefined],
    ],
  )
  assert.deepEqual(errors, [])
})

test('while words are typed, the keys under the score move the box and change no note', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Lyrics')
  const bar = page.getByRole('toolbar', { name: 'Notes' })
  assert.deepEqual(
    await bar
      .getByRole('button')
      .evaluateAll((keys) => keys.map((key) => key.ariaLabel)),
    ['Previous note', 'Next note'],
  )
  await page.keyboard.insertText('Freu')
  await press(page, 'Next note')
  await page.keyboard.insertText('de')
  await page.keyboard.press('Enter')
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events.map(
      ({ lyrics }) => lyrics?.[0]?.text,
    ),
    ['Freu', 'de', undefined, undefined],
  )
  assert.deepEqual(await stored(page, 'Ode to Joy'), [
    'E4 quarter',
    'E4 quarter',
    'F4 quarter',
    'G4 quarter',
  ])
  assert.deepEqual(errors, [])
})

for (const density of ['roomy', 'compact'] as const) {
  test(`on the narrowest phones nothing slides sideways, and the keys are as wide as a finger, ${density}`, async () => {
    const { page, errors } = await openApp(320, density)
    assert.deepEqual(await sliding(page), [])
    await openSample(page, 'Study in A minor')
    assert.deepEqual(await sliding(page), [])
    await press(page, 'Edit')
    for (const mode of ['Notes', 'Fingers', 'Measures', 'Normal']) {
      await press(page, mode)
      await assertUsable(page, mode)
    }
    await press(page, 'Notes')
    assert.equal(await page.getByRole('button', { name: 'Rest' }).count(), 1)
    assert.deepEqual(errors, [])
  })
}

// Where the controls of the top bar start and end, View and Edit as one.
function topBar(page: Page): Promise<{ left: number; right: number }[]> {
  return page
    .locator('.bar.top > :not(.score-name):visible')
    .evaluateAll((controls) =>
      controls.map((control) => {
        const { left, right } = control.getBoundingClientRect()
        return { left, right }
      }),
    )
}

for (const [width, gap] of [
  [390, 4],
  [360, 4],
  [340, 4],
  [320, 2],
] as const) {
  test(`the top bar is one row with every control in one place and none touching, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width)
    await openSample(page, 'Ode to Joy')
    const viewing = await topBar(page)
    assert.equal(viewing.length, 7)
    for (const [index, { right }] of viewing.slice(0, -1).entries()) {
      const next = viewing[index + 1]?.left ?? 0
      // Half a pixel forgives where the browser rounds.
      assert.ok(next - right >= gap - 0.5, `${next - right} after ${index}`)
    }
    await press(page, 'This score', 'Close')
    await assertUsable(page, 'Viewing')
    await press(page, 'Edit')
    assert.deepEqual(await topBar(page), viewing)
    await assertUsable(page, 'Editing')
    await press(page, 'View')
    assert.equal(await page.locator('.status .mode').textContent(), 'View')
    assert.deepEqual(errors, [])
  })
}

test('a narrow phone shows the half of View and Edit that is not on, whose name says both', async () => {
  const { page, errors } = await openApp(320)
  await openSample(page, 'Ode to Joy')
  const half = page
    .getByRole('group', { name: 'Viewing or editing' })
    .getByRole('button')
  assert.equal(await half.count(), 1)
  await page
    .getByRole('button', { name: 'Edit, now viewing', exact: true })
    .tap()
  assert.equal(await half.count(), 1)
  await page
    .getByRole('button', { name: 'View, now editing', exact: true })
    .waitFor()
  assert.deepEqual(errors, [])
})

test("the speed's button opens its slider, and says the speed as the heading there does", async () => {
  const { page, errors } = await openApp(360)
  await openSample(page, 'Ode to Joy')
  const slider = page.getByRole('slider', { name: 'Playback speed' })
  assert.equal(await slider.count(), 0)
  await press(page, 'Speed, 100%')
  await slider.fill('0.7')
  await assertUsable(page, 'Speed')
  await page.getByRole('heading', { name: 'Speed, 70%' }).waitFor()
  await press(page, 'Close')
  await slider.waitFor({ state: 'hidden' })
  const opener = page.getByRole('button', { name: 'Speed, 70%', exact: true })
  assert.equal(await opener.textContent(), '70%')
  // What is read is as large as the page's own letters.
  const [value, own] = await opener.evaluate((tool) =>
    [tool, document.documentElement].map(
      (one) => getComputedStyle(one).fontSize,
    ),
  )
  assert.equal(value, own)
  assert.deepEqual(errors, [])
})

test('words are typed under the last note of a line without the page sliding', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const last = await notehead(page, 3)
  await page.touchscreen.tap(last.x, last.y)
  await press(page, 'Edit', 'Lyrics')
  const box = page.getByRole('textbox', { name: 'Lyric, verse 1' })
  await box.fill('joy')
  await assertUsable(page, 'The box for words')
  await box.press('Enter')
  await page.getByText('joy', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
})

test('lyrics move from note to note with a keyboard that names no key', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Lyrics')
  // An Android keyboard puts text in without saying which key was pressed:
  // a letter or a sign at a time, or the word being made with what ends it.
  await page.keyboard.insertText('Joy')
  await page.keyboard.insertText('-')
  await page.keyboard.insertText('ful')
  await page.keyboard.insertText(' ')
  const session = await page.context().newCDPSession(page)
  for (const text of ['jo', 'joy', 'joy ']) {
    await session.send('Input.imeSetComposition', {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    })
  }
  await page.keyboard.insertText('ful')
  await page.keyboard.press('Enter')
  const score = await savedScore(page, 'Ode to Joy')
  const events = score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events
  assert.deepEqual(
    events?.map(({ lyrics }) => lyrics),
    [
      [{ verse: 1, text: 'Joy', hyphenAfter: true }],
      [{ verse: 1, text: 'ful' }],
      [{ verse: 1, text: 'joy' }],
      [{ verse: 1, text: 'ful' }],
    ],
  )
  assert.deepEqual(errors, [])
})

test('keys are named in the command list on a tablet, and not on a phone', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Commands')
  const key = page
    .getByRole('option', { name: 'Undo' })
    .getByText('Ctrl+Z', { exact: false })
  assert.equal(await key.isVisible(), false)
  await page.setViewportSize({ width: 820, height: 1180 })
  assert.equal(await key.isVisible(), true)
  assert.deepEqual(errors, [])
})

// What can be slid in what is open over the page: sideways never, and up
// and down only when it is taller than the screen leaves it.
function slides(page: Page, id: string) {
  return page.locator(`#${id} .popover-body`).evaluate((body) => ({
    sideways: body.scrollWidth > body.clientWidth,
    upAndDown: body.scrollHeight > body.clientHeight,
  }))
}

test('the colours stand in one row on the narrowest phone, each large enough for a finger', async () => {
  const { page, errors } = await openApp(320)
  await press(page, 'Options')
  const swatches = await page
    .getByRole('group', { name: 'Colour' })
    .locator('label')
    .evaluateAll((labels) =>
      labels.map((label) => {
        const { top, width, height } = label.getBoundingClientRect()
        return { top, isLarge: width >= 44 && height >= 44 }
      }),
    )
  assert.equal(swatches.length, 6)
  assert.deepEqual(
    swatches.map(({ isLarge }) => isLarge),
    [true, true, true, true, true, true],
  )
  assert.equal(new Set(swatches.map(({ top }) => top)).size, 1)
  assert.equal((await slides(page, 'options')).sideways, false)
  assert.deepEqual(await sliding(page), [])
  assert.deepEqual(errors, [])
})

test('Options and “This score” are whole on a phone’s screen, with nothing to slide', async () => {
  const { page, errors } = await openApp()
  await press(page, 'Options')
  assert.deepEqual(await slides(page, 'options'), {
    sideways: false,
    upAndDown: false,
  })
  await press(page, 'Close')
  await openSample(page, 'Ode to Joy')
  await press(page, 'This score')
  assert.deepEqual(await slides(page, 'this-score'), {
    sideways: false,
    upAndDown: false,
  })
  assert.deepEqual(errors, [])
})

test('an open score is saved and exported from its own menu, each file within the tap', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  // Safari may refuse a file saved after the tap. The print window can't
  // be driven, so the page notes that it was asked for, and when.
  await page.evaluate(() => {
    const saved: string[] = []
    const click = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function save() {
      saved.push(`${window.event?.type} ${this.href}`)
      document.body.dataset.saved = saved.join('\n')
      click.call(this)
    }
    window.print = () => {
      document.body.dataset.printed = window.event?.type
    }
  })
  await press(page, 'This score')
  for (const [item, name] of [
    ['Save a copy', 'Ode to Joy.gakufu'],
    ['Export MusicXML', 'Ode to Joy.musicxml'],
    ['Export MIDI', 'Ode to Joy.mid'],
  ] as const) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      press(page, item),
    ])
    assert.equal(download.suggestedFilename(), name)
  }
  await press(page, 'Export PDF')
  assert.deepEqual(
    await page.evaluate(async () => ({
      printed: document.body.dataset.printed,
      saved: await Promise.all(
        (document.body.dataset.saved ?? '').split('\n').map(async (line) => {
          const [during, address = ''] = line.split(' ')
          const text = await (await fetch(address)).text()
          return { during, starts: text.trimStart().slice(0, 5) }
        }),
      ),
    })),
    {
      printed: 'click',
      saved: [
        { during: 'click', starts: '{"for' },
        { during: 'click', starts: '<?xml' },
        { during: 'click', starts: 'MThd\0' },
      ],
    },
  )
  // The menu is still open, for the next thing done with the score.
  await page.getByRole('heading', { name: 'This score' }).waitFor()
  assert.deepEqual(errors, [])
})

// How large the letters and the search box are, and how high the bar of a
// score with its two rows of keys leaves the music.
function sizes(page: Page) {
  return page.evaluate(() => {
    const search = document.querySelector('input[type=search]')
    const row = document.querySelector('.library .rows > li')
    return {
      density: document.documentElement.dataset.density,
      letters: Number.parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      ),
      control: search?.getBoundingClientRect().height,
      row: row?.getBoundingClientRect().height ?? 0,
    }
  })
}

test('a phone starts compact, with smaller letters and closer rows than roomy and controls as high for a finger', async () => {
  const { page: phone, errors } = await openApp()
  const { page: roomyPhone } = await openApp(390, 'roomy')
  const compact = await sizes(phone)
  const roomy = await sizes(roomyPhone)
  assert.deepEqual(
    [compact.density, compact.letters, compact.control],
    ['compact', 14, 44],
  )
  assert.deepEqual(
    [roomy.density, roomy.letters, roomy.control],
    ['roomy', 15, 44],
  )
  assert.ok(compact.row < roomy.row - 4)
  assert.deepEqual(errors, [])
})

test('what is chosen besides leaves the buttons as the device has them, and roomy is kept once chosen', async () => {
  const { page, errors } = await openApp()
  await press(page, 'Options')
  await page.getByRole('radio', { name: 'Teal' }).check()
  assert.deepEqual(
    await page.evaluate(() => localStorage.getItem('gakufu.settings')),
    JSON.stringify({ samples: 'given', accent: 'teal' }),
  )
  await page.getByRole('radio', { name: 'Roomy' }).check()
  await page.reload()
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  assert.equal((await sizes(page)).density, 'roomy')
  assert.deepEqual(errors, [])
})

test('Options on a phone has the round label, in the form each look gives it, which opens what changed', async () => {
  const { page, errors } = await openApp()
  for (const look of ['Label', 'Plain', 'Treatise', 'Riso']) {
    await press(page, 'Options')
    await page.getByRole('radio', { name: look }).check()
    await page.locator(`:root[data-look=${look.toLowerCase()}]`).waitFor()
    const label = page.locator('#options .sticker')
    // Its own size, since a look may turn it a little.
    const size = await label.evaluate((disc) =>
      disc instanceof HTMLElement ? [disc.offsetWidth, disc.offsetHeight] : [],
    )
    assert.deepEqual(size, [92, 92], look)
    await label.getByRole('button', { name: 'Pressing dev' }).tap()
    const changes = page.getByRole('dialog', { name: 'What changed' })
    await changes.getByText('This is build dev.').waitFor()
    await press(page, 'Close')
  }
  assert.deepEqual(errors, [])
})

test("no look's status line is higher than another's on a phone, nor its controls smaller than a finger", async () => {
  for (const width of [390, 320]) {
    const { page, errors } = await openApp(width)
    await openSample(page, 'Ode to Joy')
    await press(page, 'Edit', 'Measures')
    const heights: (number | undefined)[] = []
    for (const look of ['label', 'plain', 'treatise', 'riso']) {
      await page.evaluate((chosen) => {
        localStorage.setItem(
          'gakufu.settings',
          JSON.stringify({ look: chosen }),
        )
        // As a choice made in another tab is heard.
        window.dispatchEvent(
          new StorageEvent('storage', { key: 'gakufu.settings' }),
        )
      }, look)
      await page.locator(`:root[data-look=${look}]`).waitFor()
      await assertUsable(page, `${look} at ${width}`)
      heights.push((await page.locator('.status').boundingBox())?.height)
    }
    assert.equal(new Set(heights).size, 1, heights.join())
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('on the narrowest phone Options stands beside New score in every look, roomy and compact', async () => {
  for (const density of ['roomy', 'compact'] as const) {
    const { page, errors } = await openApp(320, density)
    for (const look of ['Label', 'Plain', 'Treatise', 'Riso']) {
      await press(page, 'Options')
      await page.getByRole('radio', { name: look }).check()
      await page.locator(`:root[data-look=${look.toLowerCase()}]`).waitFor()
      await press(page, 'Close')
      const [first, options] = await Promise.all(
        ['New score', 'Options'].map((name) =>
          page.getByRole('button', { name, exact: true }).boundingBox(),
        ),
      )
      assert.equal(options?.y, first?.y, `${look}, ${density}`)
    }
    assert.deepEqual(errors, [])
  }
})
