// On a phone: what fits the screen, the piano keys, and selecting with a finger.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { newScore as emptyScore, scoreToFile, writeEvents } from '@gakufu/core'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Locator, Page } from 'playwright'
import { address, newContext } from './app.ts'
import { minuetPages, minuetScore } from './editorPage.ts'
import { FOUR_TO_CHECK } from './fourToCheck.ts'
import { drawnAtWidth } from './laidOut.ts'
import { savedScore } from './savedScore.ts'
import {
  type Point,
  SWITCH,
  UPRIGHT,
  assertUsable,
  moved,
  newScore,
  notehead,
  openApp,
  openSample,
  places,
  press,
  selectedCount,
  stored,
  swipe,
  swipeToRest,
  troubles,
} from './phonePage.ts'

// Goes to a mode of editing: by its button on the editing bar, or on a short
// phone, whose bar has no row of modes, from the list that “More” opens.
async function toMode(page: Page, mode: string): Promise<void> {
  const row = page.locator('.bar.edit .modes')
  if (!(await row.isVisible())) {
    // “More” is tapped where it stands, as a finger taps it: the test
    // browser, asked to bring it into sight first, slides the bar under it.
    const more = page.getByRole('button', { name: 'More', exact: true })
    const box = await more.boundingBox()
    if (!box) throw new Error('The editing bar has no “More”')
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  }
  await press(page, mode)
}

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
  const { page: roomyPhone } = await openApp(390, 844, 'roomy')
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

const TONES = fileURLToPath(
  new URL(
    '../../../../packages/soundfont/test/fixtures/tones.sf2',
    import.meta.url,
  ),
)

test("a part's sounds, an imported soundfont's among them, fit a phone: each on a row of its own, as high as a finger, with nothing to slide sideways", async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'This score')
  await page.locator('input[accept=".sf2,.sf3"]').setInputFiles(TONES)
  const imported = page.getByRole('region', { name: 'Test tones' })
  await imported.waitFor()
  const rows = await page.locator('.sound').evaluateAll((all) =>
    all.map((row) => {
      const [choose, hear] = [...row.querySelectorAll('button')].map((button) =>
        button.getBoundingClientRect(),
      )
      return {
        height: Math.min(choose?.height ?? 0, hear?.height ?? 0),
        left: choose?.left ?? -1,
        right: hear?.right ?? Infinity,
        isOneRow: choose?.top === hear?.top,
      }
    }),
  )
  // The app's own eight, and the fourteen of the soundfont.
  assert.equal(rows.length, 22)
  for (const row of rows) {
    assert.ok(row.height >= 44)
    assert.ok(row.left >= 0 && row.right <= 390)
    assert.equal(row.isOneRow, true)
  }
  const body = page.locator('#this-score .popover-body')
  assert.equal(
    await body.evaluate((box) => box.scrollWidth <= box.clientWidth),
    true,
  )
  await page
    .getByRole('button', { name: 'Steel-string guitar, Loads 0.8 MB' })
    .tap()
  assert.equal(
    (await savedScore(page, 'Ode to Joy')).parts[0]?.sound,
    'steel-guitar',
  )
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

// Draws a finger from the middle of something, or of what the bars leave in
// sight of something on the score's page, and lets the page settle.
async function swipeOn(
  page: Page,
  selector: string,
  { across = 0, down = 0 }: { across?: number; down?: number },
): Promise<void> {
  const from = await page
    .locator(selector)
    .first()
    .evaluate((element) => {
      const { left, width, top, bottom } = element.getBoundingClientRect()
      const sheet = element.closest('.sheet')?.getBoundingClientRect()
      const highest = Math.max(top, sheet?.top ?? top)
      const lowest = Math.min(bottom, sheet?.bottom ?? bottom)
      return { x: left + width / 2, y: (highest + lowest) / 2 }
    })
  await swipeToRest(page, {
    from,
    to: { x: from.x + across, y: from.y + down },
  })
}

const UP = { down: -100 }

const DOWN = { down: 100 }

const LEFT = { across: -100 }

for (const [width, height] of [
  [390, 844],
  [320, 568],
] as const) {
  test(
    `a swipe moves the tools sideways, the score up, and nothing else, on a screen ${width} wide`,
    chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
    async () => {
      const { page, errors } = await openApp(width, height)
      await openSample(page, 'Ode to Joy')
      await press(page, 'Edit')
      await toMode(page, 'Notes')
      const start = await places(page)
      const undo = '.bar.edit [aria-label="Undo"]'
      // A short phone has no row of modes.
      const modes = height > 600 ? ['.bar.edit .modes'] : []
      for (const [box, way] of [
        ...[undo, ...modes, '.bar.top', '.bar.under', '.status'].map(
          (bar) => [bar, UP] as const,
        ),
        ...[...modes, '.bar.top', '.bar.under', '.heading'].map(
          (bar) => [bar, LEFT] as const,
        ),
        ['.entry-piano', UP] as const,
      ]) {
        await swipeOn(page, box, way)
        assert.deepEqual(moved(start, await places(page)), [], `${box}`)
      }
      await swipeOn(page, '.overlay .cursor', UP)
      const read = await places(page)
      assert.deepEqual(moved(start, read), ['sheet down'])
      await swipeOn(page, '.bar.edit [aria-label="Length: half note"]', LEFT)
      const slid = await places(page)
      assert.deepEqual(moved(read, slid), ['bar edit across'])
      await swipeOn(page, '.entry-piano', LEFT)
      assert.deepEqual(moved(slid, await places(page)), ['entry-piano across'])
      assert.deepEqual(errors, [])
    },
  )
}

test(
  'what is open over the page scrolls up and down alone, and the page behind it stays put',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp(320, 480)
    await press(page, 'Options')
    const start = await places(page)
    const body = '#options .popover-body'
    await swipeOn(page, '#options .popover-heading', UP)
    assert.deepEqual(moved(start, await places(page)), [])
    await swipeOn(page, body, LEFT)
    assert.deepEqual(moved(start, await places(page)), [])
    for (let count = 0; count < 8; count += 1) await swipeOn(page, body, UP)
    assert.deepEqual(moved(start, await places(page)), ['popover-body down'])
    for (let count = 0; count < 9; count += 1) await swipeOn(page, body, DOWN)
    assert.deepEqual(moved(start, await places(page)), [])
    await press(page, 'Close')
    // The page is longer than the screen, and scrolls again.
    await swipeOn(page, '.library .rows', UP)
    assert.deepEqual(moved(start, await places(page)), ['page down'])
    assert.deepEqual(errors, [])
  },
)

for (const [width, height] of [
  [320, 568],
  [844, 390],
] as const) {
  test(`no box has room to scroll the wrong way on a screen ${width} by ${height}`, async () => {
    const { page, errors } = await openApp(width, height)
    // What scrolls sideways, and is not a row of tools, keys, or shapes, the
    // neck, or lines that are typed or copied; and a row that scrolls up and down.
    const wrong = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('*')]
          .filter((box) => {
            const { overflowX, overflowY } = getComputedStyle(box)
            const isRow = box.matches(
              '.bar, .neck-slide, .shapes, .entry-piano',
            )
            const slides =
              overflowX === 'auto' && box.scrollWidth > box.clientWidth
            const climbs =
              overflowY !== 'visible' && box.scrollHeight > box.clientHeight
            return (
              (slides && !isRow && !box.matches('textarea, dd')) ||
              (climbs && isRow)
            )
          })
          .map((box) => box.className),
      )
    for (const name of ['New score', 'Import PDF', 'Paste a tab', 'Options']) {
      await press(page, name)
      assert.deepEqual(await wrong(), [], name)
      await press(page, 'Close')
    }
    await openSample(page, 'Study in A minor')
    assert.deepEqual(await wrong(), [], 'View')
    await press(page, 'Edit', 'Fingering')
    const modes = ['Notes', 'Fingers', 'Lyrics', 'Chords', 'Measures', 'Normal']
    for (const mode of modes) {
      await toMode(page, mode)
      assert.deepEqual(await wrong(), [], mode)
    }
    for (const name of ['Transpose', 'Play in']) {
      await press(page, name)
      assert.deepEqual(await wrong(), [], name)
      await press(page, 'Close')
    }
    await press(page, 'Commands')
    assert.deepEqual(await wrong(), [], 'Commands')
    assert.deepEqual(errors, [])
  })
}

test("a score's menu that opens at the foot of the screen is scrolled into sight whole", async () => {
  const { page, errors } = await openApp(390, 480)
  await page.getByRole('button', { name: 'More for Ode to Joy' }).tap()
  await page.getByRole('button', { name: 'More for Ode to Joy' }).tap()
  await page
    .getByRole('button', { name: /^More for/ })
    .last()
    .tap()
  const box = await page.getByRole('menu').boundingBox()
  assert.ok(box && box.y >= 0 && box.y + box.height <= 480)
  assert.deepEqual(errors, [])
})

test("the keys, the status line, and the box for words stay over a phone's keyboard", async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Lyrics')
  // A keyboard leaves the page its height and makes less of it seen.
  const keyboard = (height: number, offsetTop: number) =>
    page.evaluate(
      (seen) => {
        const viewport = window.visualViewport
        if (!viewport) throw new Error('The browser has no visual viewport')
        for (const [name, value] of Object.entries(seen)) {
          Object.defineProperty(viewport, name, { value, configurable: true })
        }
        viewport.dispatchEvent(new Event('resize'))
      },
      { height, offsetTop },
    )
  const edgesOf = async (selector: string) => {
    const box = await page.locator(selector).boundingBox()
    assert.ok(box)
    return { top: box.y, bottom: box.y + box.height }
  }
  await keyboard(460, 30)
  assert.equal((await edgesOf('.bar.top')).top, 30)
  assert.equal((await edgesOf('.status')).bottom, 490)
  const [words, keys] = [
    await edgesOf('.text-entry'),
    await edgesOf('.bar.under'),
  ]
  assert.ok(words.bottom <= keys.top)
  await keyboard(844, 0)
  assert.equal((await edgesOf('.bar.top')).top, 0)
  assert.equal((await edgesOf('.status')).bottom, 844)
  assert.deepEqual(errors, [])
})

// The middle of the part of a piano key that is its own: the lower part of a
// white one, and the upper part of a black one.
async function pianoKey(page: Page, name: string): Promise<Point> {
  const key = page.getByRole('button', { name, exact: true })
  await key.scrollIntoViewIfNeeded()
  const box = await key.boundingBox()
  assert.ok(box, name)
  return { x: box.x + box.width / 2, y: box.y + box.height - 20 }
}

// The names of the piano keys that are whole on the screen, from the left.
function keysInSight(page: Page): Promise<(string | null)[]> {
  return page.locator('.entry-piano button').evaluateAll((keys) =>
    keys
      .filter((key) => {
        const { left, right } = key.getBoundingClientRect()
        return left >= -0.5 && right <= window.innerWidth + 0.5
      })
      .map((key) => key.getAttribute('aria-label')),
  )
}

for (const width of [390, 360, 320]) {
  test(`a piano key writes its pitch in its octave, spelled in the key signature, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width, 664)
    await press(page, 'New score')
    await page.getByLabel('Title').fill('Keys')
    await page.getByLabel('Key').selectOption('E♭ major')
    await press(page, 'Make a score')
    await page.locator('.systems svg').first().waitFor()
    await press(page, 'Notes')
    await assertUsable(page, 'Notes with the piano keys')
    // An empty staff opens at the octave in its middle, from C to B.
    const opened = await keysInSight(page)
    assert.equal(opened.includes('C4') && opened.includes('B4'), true)
    for (const name of ['D4', 'E♭4', 'D5', 'G♭2']) {
      const { x, y } = await pianoKey(page, name)
      await page.touchscreen.tap(x, y)
    }
    const score = await savedScore(page, 'Keys')
    assert.deepEqual(
      score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events.map(
        ({ notes }) => notes.map((n) => [n.step, n.alter, n.octave]),
      ),
      [[['D', 0, 4]], [['E', -1, 4]], [['D', 0, 5]], [['G', -1, 2]]],
    )
    assert.deepEqual(errors, [])
  })
}

test('the piano keys open at the octave of the note at the cursor, follow it, and show it lit', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Notes')
  const lit = () =>
    page
      .locator('.entry-piano [data-lit]')
      .evaluateAll((keys) => keys.map((key) => key.getAttribute('aria-label')))
  const has = async (...names: string[]) => {
    const seen = await keysInSight(page)
    return names.every((name) => seen.includes(name))
  }
  assert.deepEqual(await lit(), ['E4'])
  assert.equal(await has('C4', 'B4'), true)
  // The left hand's first chord, whose staff is the lower one.
  await press(page, 'Normal')
  // The first four heads are the right hand's, and then come the chord's.
  const chord = await notehead(page, 4)
  await page.touchscreen.tap(chord.x, chord.y)
  await press(page, 'Notes')
  assert.deepEqual(await lit(), ['C3', 'E3', 'G3'])
  assert.equal(await has('C3', 'B3'), true)
  assert.deepEqual(errors, [])
})

test('the piano keys go to the octave of a clef that changes inside a measure', async () => {
  const { page, errors } = await openApp()
  const score = emptyScore({
    id: 'turned',
    title: 'Turned',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  // Two half rests, the second in the bass clef.
  const measure = score.parts[0]?.staves[0]?.measures[0]
  assert.ok(measure)
  measure.clefChanges = [{ at: 13440, clef: 'bass' }]
  measure.voices = [
    {
      events: [0, 1].map(() => ({
        duration: { base: 'half', dots: 0 },
        notes: [],
      })),
    },
  ]
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'Turned.gakufu',
      mimeType: 'application/json',
      buffer: Buffer.from(scoreToFile(score)),
    })
  await page
    .getByRole('heading', { name: 'Turned', level: 1 })
    .waitFor({ state: 'attached' })
  await press(page, 'Edit', 'Notes')
  const opened = await keysInSight(page)
  assert.equal(opened.includes('C4') && opened.includes('B4'), true)
  await press(page, 'Next note')
  const after = await keysInSight(page)
  assert.equal(after.includes('C3') && after.includes('B3'), true)
  assert.deepEqual(errors, [])
})

// Opens a piano score of two half notes, C4 and C6, with the piano keys shown
// while viewing. The two are further apart than a phone is wide.
async function openTwoOctaves(page: Page): Promise<void> {
  const half = (octave: number) => ({
    duration: { base: 'half' as const, dots: 0 as const },
    notes: [{ step: 'C' as const, alter: 0 as const, octave }],
  })
  const { score } = writeEvents(
    emptyScore({
      id: 'apart',
      title: 'Apart',
      instrument: 'piano',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 2,
    }),
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    [half(4), half(6)],
  )
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'Apart.gakufu',
      mimeType: 'application/json',
      buffer: Buffer.from(scoreToFile(score)),
    })
  await page
    .getByRole('heading', { name: 'Apart', level: 1 })
    .waitFor({ state: 'attached' })
  await press(page, 'Commands')
  await page
    .getByRole('combobox', { name: 'Search commands' })
    .fill('piano keys')
  await page.getByRole('option', { name: 'Piano keys' }).tap()
  await page.locator('.entry-piano').waitFor()
}

test('the piano keys slide to the notes that sound while the score plays, and to the note at the cursor when it moves', async () => {
  const { page, errors } = await openApp()
  await openTwoOctaves(page)
  assert.equal((await keysInSight(page)).includes('C6'), false)
  await press(page, 'Play')
  await page.locator('.entry-piano [data-lit][data-midi="84"]').waitFor()
  assert.equal((await keysInSight(page)).includes('C6'), true)
  await page.getByRole('link', { name: 'Back to the library' }).tap()

  // Slid away by hand, they come back for a next note of the same pitch.
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Notes')
  await page.locator('.entry-piano').evaluate((keys) => {
    keys.scrollLeft = 0
  })
  assert.equal((await keysInSight(page)).includes('E4'), false)
  await press(page, 'Next note')
  assert.equal((await keysInSight(page)).includes('E4'), true)
  assert.deepEqual(errors, [])
})

test(
  'the piano keys do not slide from under a finger while the score plays',
  chromiumOnly('Only Chromium lets a test hold a finger on the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openTwoOctaves(page)
    const { x, y } = await pianoKey(page, 'E4')
    const start = await places(page)
    await press(page, 'Play')
    const session = await page.context().newCDPSession(page)
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y }],
    })
    await page.locator('.entry-piano [data-lit][data-midi="84"]').waitFor()
    assert.deepEqual(moved(start, await places(page)), [])
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    })
    assert.deepEqual(errors, [])
  },
)

test('the piano keys stay put under a finger that presses the one at their edge', async () => {
  const { page, errors } = await openApp()
  await newScore(page, 'Edge')
  await press(page, 'Notes')
  // C5 is cut by the edge of the screen.
  assert.equal((await keysInSight(page)).includes('C5'), false)
  const start = await places(page)
  const key = page.getByRole('button', { name: 'C5', exact: true })
  const box = await key.boundingBox()
  assert.ok(box)
  await page.touchscreen.tap(box.x + 15, box.y + 20)
  await page.touchscreen.tap(box.x + 15, box.y + 20)
  assert.deepEqual((await stored(page, 'Edge')).slice(0, 2), [
    'C5 quarter',
    'C5 quarter',
  ])
  assert.deepEqual(moved(start, await places(page)), [])
  assert.deepEqual(errors, [])
})

test(
  'a finger that slides the piano keys writes nothing, and two that overlap write two notes',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    await newScore(page, 'Fingers')
    await press(page, 'Notes')
    await swipeOn(page, '.entry-piano', { across: -150 })
    assert.equal((await keysInSight(page)).includes('C4'), false)
    assert.equal((await keysInSight(page)).includes('C5'), true)
    await press(page, 'Rest')
    const [c, e] = [await pianoKey(page, 'C5'), await pianoKey(page, 'E5')]
    const session = await page.context().newCDPSession(page)
    const send = (
      type: 'touchStart' | 'touchEnd',
      at: (Point & { id: number })[],
    ) => session.send('Input.dispatchTouchEvent', { type, touchPoints: at })
    await send('touchStart', [{ ...c, id: 0 }])
    await send('touchStart', [
      { ...c, id: 0 },
      { ...e, id: 1 },
    ])
    await send('touchEnd', [{ ...c, id: 0 }])
    await send('touchEnd', [])
    assert.deepEqual(await stored(page, 'Fingers'), [
      'rest quarter',
      'C5 quarter',
      'E5 quarter',
      'rest quarter',
    ])
    assert.deepEqual(errors, [])
  },
)

for (const [width, height] of [
  [390, 664],
  [320, 568],
  [844, 390],
] as const) {
  test(`the note at the cursor is never behind the piano keys on a screen ${width} by ${height}`, async () => {
    const { page, errors } = await openApp(width, height)
    await openSample(page, 'Ode to Joy')
    await press(page, 'Edit')
    await toMode(page, 'Notes')
    for (let count = 0; count < 24; count += 1) {
      await press(page, 'G4')
      const { cursor, room } = await page.evaluate(() => {
        const edges = (selector: string) => {
          const box = document.querySelector(selector)
          if (!box) throw new Error(`The page has no ${selector}`)
          const { top, bottom } = box.getBoundingClientRect()
          return { top, bottom }
        }
        return { cursor: edges('.overlay .cursor'), room: edges('.sheet') }
      })
      assert.ok(
        cursor.top >= room.top && cursor.bottom <= room.bottom,
        `note ${count}: ${JSON.stringify({ cursor, room })}`,
      )
    }
    assert.deepEqual(errors, [])
  })
}

for (const width of [390, 320]) {
  test(`at twice the browser’s text size nothing slides sideways on a phone ${width} wide, in any look or mode, and every button is still a finger wide`, async () => {
    for (const look of ['label', 'plain', 'treatise', 'riso']) {
      const context = await newContext({
        viewport: { width, height: 844 },
        hasTouch: true,
        isMobile: true,
      })
      const page = await context.newPage()
      await page.addInitScript(
        (chosen) => localStorage.setItem('gakufu.settings', chosen),
        JSON.stringify({ look }),
      )
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto(address)
      await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
      // The setting is the browser's own, and what it gives the page is
      // letters of twice the size at its root, which a phone has at 87.5%.
      await page.addStyleTag({
        content: ':root:root { font-size: 175% !important }',
      })
      const isWhole = (popover: string) =>
        page
          .locator(`${popover} .popover-body`)
          .evaluate((body) => body.scrollWidth <= body.clientWidth)
      await press(page, 'Options')
      assert.equal(await isWhole('#options'), true, `Options in ${look}`)
      await assertUsable(page, `Options in ${look}`)
      await press(page, 'Close')
      await openSample(page, 'Ode to Joy')
      await assertUsable(page, `View in ${look}`)
      await press(page, 'This score')
      assert.equal(await isWhole('#this-score'), true, `This score in ${look}`)
      await assertUsable(page, `This score in ${look}`)
      await press(page, 'Close', 'Edit')
      for (const mode of [
        ...['Normal', 'Notes', 'Fingers'],
        ...['Lyrics', 'Chords', 'Measures'],
      ]) {
        await toMode(page, mode)
        await assertUsable(page, `${mode} in ${look}`)
      }
      assert.deepEqual(errors, [], look)
      await context.close()
    }
  })
}

// How high the score's room is, and the piano's black and white keys.
function roomInNotes(page: Page) {
  return page.evaluate(() => {
    const heightOf = (selector: string) =>
      document.querySelector(selector)?.getBoundingClientRect().height
    return {
      score: heightOf('.sheet'),
      black: heightOf('.entry-piano .black'),
      white: heightOf('.entry-piano .white'),
    }
  })
}

test('on a phone 320 by 568 the modes are in “More” and the piano keys a finger high, which leaves the score 223 pixels in Notes', async () => {
  const { page, errors } = await openApp(320, 568)
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit')
  assert.equal(await page.locator('.bar.edit .modes').isVisible(), false)
  await press(page, 'More')
  const list = page.getByRole('dialog', { name: 'More', exact: true })
  assert.deepEqual(
    await list
      .getByRole('group', { name: 'Mode' })
      .getByRole('button')
      .allTextContents(),
    ['Normal', 'Notes', 'Fingers', 'Lyrics', 'Chords', 'Measures'],
  )
  await assertUsable(page, 'More, with the modes')
  await press(page, 'Notes')
  assert.equal(await list.isVisible(), false)
  assert.equal(await page.locator('.status .mode').textContent(), 'Notes')
  await assertUsable(page, 'Notes')
  assert.deepEqual(await roomInNotes(page), {
    score: 223,
    black: 44,
    white: 44,
  })
  assert.deepEqual(errors, [])
})

test('on a phone 390 by 664 the modes keep their row over the tools, and the score has 245 pixels in Notes', async () => {
  const { page, errors } = await openApp(390, 664)
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Notes')
  await press(page, 'More')
  const list = page.getByRole('dialog', { name: 'More', exact: true })
  assert.equal(await list.getByRole('group', { name: 'Mode' }).count(), 0)
  await press(page, 'Close')
  assert.deepEqual(await roomInNotes(page), {
    score: 245,
    black: 64,
    white: 48,
  })
  assert.deepEqual(errors, [])
})

test('on a phone the piano keys are asked for from the command list in any mode, and stay in Notes', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const keys = page.locator('.entry-piano button')
  const ask = async () => {
    await press(page, 'Commands')
    await page
      .getByRole('combobox', { name: 'Search commands' })
      .fill('piano keys')
    await page.getByRole('option', { name: 'Piano keys' }).tap()
  }
  await ask()
  await keys.first().waitFor()
  await page.locator('.entry-piano [data-midi="69"]').tap()
  await press(page, 'Edit')
  await keys.first().waitFor()
  await ask()
  assert.equal(await keys.count(), 0)
  assert.deepEqual(await stored(page, 'Ode to Joy'), [
    ...['E4 quarter', 'E4 quarter', 'F4 quarter', 'G4 quarter'],
  ])

  await press(page, 'Notes')
  await keys.first().waitFor()
  await ask()
  await page
    .getByText('In Notes a touch screen keeps the piano keys.')
    .waitFor()
  assert.notEqual(await keys.count(), 0)
  assert.deepEqual(errors, [])
})

test("a recorder's piano keys are its own notes, and a guitar's give way to its neck", async () => {
  const { page, errors } = await openApp()
  await press(page, 'New score')
  await page.getByLabel('Title').fill('Whistle')
  await page.getByLabel('Instrument').selectOption('recorder')
  await press(page, 'Make a score', 'Notes')
  const keys = page.locator('.entry-piano button')
  assert.equal(await keys.first().getAttribute('aria-label'), 'C5')
  assert.equal(await keys.last().getAttribute('aria-label'), 'D7')
  await page.getByRole('link', { name: 'Back to the library' }).tap()

  await openSample(page, 'Study in A minor')
  await press(page, 'Edit', 'Notes')
  assert.equal(await keys.first().getAttribute('aria-label'), 'E2')
  await press(page, 'Fingering')
  assert.equal(await keys.count(), 0)
  await page.locator('.pick', { hasText: 'String 4, fret 2' }).waitFor()
  await press(page, 'Fingering')
  assert.notEqual(await keys.count(), 0)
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
    const { page, errors } = await openApp(320, 844, density)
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

test('with “Select” on, a tap on a second note takes every note from the first to it, and “Select” again ends it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit')
  const [first, fourth] = [await notehead(page, 0), await notehead(page, 3)]
  await page.touchscreen.tap(first.x, first.y)
  const select = page.getByRole('button', { name: 'Select', exact: true })
  assert.equal(await select.getAttribute('aria-pressed'), 'false')
  await press(page, 'Select')
  assert.equal(await select.getAttribute('aria-pressed'), 'true')
  await page.touchscreen.tap(fourth.x, fourth.y)
  assert.equal(await selectedCount(page), 4)
  assert.deepEqual(
    await page.locator('.status :is(.mode, .mode-detail)').allTextContents(),
    ['Select', '4 notes'],
  )
  await page.getByText('Tap a note: all up to it. “Select” ends.').waitFor()
  // The button is within the screen, where a thumb reaches it.
  const box = await select.boundingBox()
  assert.ok(box && box.x >= 0 && box.x + box.width <= 390)
  await press(page, 'Select')
  assert.equal(await selectedCount(page), 1)
  assert.equal(await page.locator('.status .mode').textContent(), 'Normal')
  assert.deepEqual(errors, [])
})

test(
  'with “Select” on, a finger drawn sideways goes on from what is selected, and two quick taps take the rest of the measure',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    await press(page, 'Edit', 'Select')
    const third = await notehead(page, 2)
    await page.touchscreen.tap(third.x, third.y)
    await page.touchscreen.tap(third.x, third.y)
    assert.equal(await selectedCount(page), 4)
    await swipe(page, { from: await notehead(page, 3), to: third })
    assert.equal(await selectedCount(page), 3)
    assert.deepEqual(errors, [])
  },
)

test('“One note” goes down a chord a note at a time, and the arrows under the score then move that note alone', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit')
  const shown = () =>
    page.locator('.status :is(.mode, .mode-detail)').allTextContents()
  const oneNote = page.getByRole('button', { name: 'One note', exact: true })
  // On the melody's note it waits for a chord, and says so.
  assert.equal(await oneNote.getAttribute('aria-disabled'), 'true')
  // The first four heads are the right hand's, and then come the chord's,
  // from the lowest. A tap on a head picks that note.
  const lowest = await notehead(page, 4)
  await page.touchscreen.tap(lowest.x, lowest.y)
  assert.deepEqual(await shown(), ['Normal · One note', 'C3, lowest of 3'])
  assert.equal(await oneNote.getAttribute('aria-pressed'), 'true')
  // Past the lowest it takes the whole chord, and then goes from the top.
  await press(page, 'One note')
  assert.deepEqual(await shown(), ['Normal'])
  await press(page, 'One note', 'One note')
  assert.deepEqual(await shown(), [
    'Normal · One note',
    'E3, 2 of 3 from the lowest',
  ])
  await press(page, 'Up a step')
  assert.deepEqual(await shown(), [
    'Normal · One note',
    'F3, 2 of 3 from the lowest',
  ])
  assert.deepEqual(errors, [])
})

test(
  'a finger that rests on a note selects from the selected note on to it, and the browser’s long press opens no menu',
  chromiumOnly('Only Chromium lets a test rest a finger on the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    await press(page, 'Edit')
    const [first, fourth] = [await notehead(page, 0), await notehead(page, 3)]
    await page.touchscreen.tap(first.x, first.y)
    assert.equal(await selectedCount(page), 1)
    const session = await page.context().newCDPSession(page)
    // The page notes when the browser asks for its menu, once the app has
    // had the event.
    const longPress = await page.evaluateHandle(() => {
      const seen: { menuKept?: boolean } = {}
      window.addEventListener('contextmenu', (event) => {
        seen.menuKept = event.defaultPrevented
      })
      return seen
    })
    // Chromium finds no long press in a touch that a test sends, only in one
    // it makes of the mouse, as its developer tools do on a phone's screen.
    await session.send('Emulation.setEmitTouchEventsForMouse', {
      enabled: true,
      configuration: 'mobile',
    })
    // It takes whole pixels alone.
    const finger = {
      x: Math.round(fourth.x),
      y: Math.round(fourth.y),
      button: 'left',
      clickCount: 1,
    } as const
    const down = session.send('Input.emulateTouchFromMouseEvent', {
      ...finger,
      type: 'mousePressed',
    })
    // The finger stays down for as long as the browser takes to call it a
    // long press, by its own timer.
    await page.waitForFunction((seen) => seen.menuKept !== undefined, longPress)
    await session.send('Input.emulateTouchFromMouseEvent', {
      ...finger,
      type: 'mouseReleased',
    })
    await down
    assert.equal(await longPress.evaluate((seen) => seen.menuKept), true)
    // The lift is on its way to the page still, and selects once it is there.
    await page.locator('.overlay .selected').nth(3).waitFor()
    assert.equal(await selectedCount(page), 4)
    assert.deepEqual(
      await page.locator('.status :is(.mode, .mode-detail)').allTextContents(),
      ['Select', '4 notes'],
    )
    // Lifting the finger is no tap: the four stay selected and unchanged.
    assert.deepEqual(await stored(page, 'Ode to Joy'), [
      'E4 quarter',
      'E4 quarter',
      'F4 quarter',
      'G4 quarter',
    ])
    assert.deepEqual(errors, [])
  },
)

test(
  'a finger that rests on a note and then scrolls selects nothing, and neither does one resting while viewing',
  chromiumOnly('Only Chromium lets a test rest a finger on the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    const [first, fourth] = [await notehead(page, 0), await notehead(page, 3)]
    const session = await page.context().newCDPSession(page)
    // A touch at a time the touch screen gives, in seconds after the finger
    // came down.
    const down = Date.now() / 1000
    const touch = (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      after: number,
      by?: number,
    ) =>
      session.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: by === undefined ? [] : [{ ...fourth, y: fourth.y + by }],
        timestamp: down + after,
      })
    await page.touchscreen.tap(first.x, first.y)
    await touch('touchStart', 0, 0)
    await touch('touchEnd', 0.7)
    assert.equal(await selectedCount(page), 1)

    await press(page, 'Edit')
    await page.touchscreen.tap(first.x, first.y)
    await touch('touchStart', 1, 0)
    for (const by of [-20, -60, -100]) await touch('touchMove', 1.7, by)
    await touch('touchEnd', 1.7)
    assert.equal(await selectedCount(page), 1)
    assert.deepEqual(errors, [])
  },
)

test('Help says to drag a note only where a mouse can', async () => {
  const { page } = await openApp()
  await press(page, 'Help')
  await page.getByText('Change its pitch').waitFor()
  await page
    .getByText('Touch: “Select”, bar under the score, then tap')
    .waitFor()
  assert.equal(await page.getByText('drag it up or down').count(), 0)
})

test('the keys under the score copy the selected note and paste it over the next', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit')
  const third = await notehead(page, 2)
  await page.touchscreen.tap(third.x, third.y)
  await press(page, 'Copy', 'Next note', 'Paste')
  assert.deepEqual(await stored(page, 'Ode to Joy'), [
    'E4 quarter',
    'E4 quarter',
    'F4 quarter',
    'F4 quarter',
  ])
  assert.deepEqual(errors, [])
})

test('a change “This score” refuses while viewing has the Edit button beside it in the menu, which stays open for the change', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Jingle Bells')
  await press(page, 'This score')
  const menu = page.getByRole('dialog', { name: 'This score' })
  const change = menu.getByRole('button', { name: 'Change to piano' })
  // A dimmed tool is still pressed, to be told why.
  await change.tap({ force: true })
  await menu.getByRole('status').getByText('Viewing. “Edit” to edit.').waitFor()
  const offer = menu.locator('.offer').getByRole('button')
  assert.equal(await offer.textContent(), 'Edit')
  await assertUsable(page, 'This score, with what it refused')
  await offer.tap()
  assert.equal(await page.locator('.status .mode').textContent(), 'Normal')
  assert.equal(await menu.isVisible(), true)
  assert.equal(await menu.getByRole('status').count(), 0)
  await change.tap()
  const { parts } = await savedScore(page, 'Jingle Bells')
  assert.equal(parts[0]?.instrument, 'piano')
  assert.deepEqual(errors, [])
})

for (const [width, height] of UPRIGHT) {
  test(`“This score” has the speed and the tempo at the start, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await openSample(page, 'Ode to Joy')
    await press(page, 'Edit', 'This score')
    const menu = page.getByRole('dialog', { name: 'This score' })
    await menu.getByRole('slider', { name: 'Speed' }).fill('0.7')
    await menu.getByText('Speed 70%').waitFor()
    await assertUsable(page, 'This score')
    await menu.getByRole('textbox', { name: 'Tempo' }).fill('84')
    await menu.getByRole('button', { name: 'Set Tempo' }).tap()
    const { measures } = await savedScore(page, 'Ode to Joy')
    assert.equal(measures[0]?.tempo, 84)
    assert.deepEqual(errors, [])
  })

  test(`a tap near a note's head in Notes selects it, for a key of the piano to write over, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await openSample(page, 'Ode to Joy')
    await press(page, 'Edit', 'Notes')
    const { x, y } = await notehead(page, 1)
    await page.touchscreen.tap(x + 7, y + 7)
    assert.equal(await selectedCount(page), 1)
    const quarter = (note: string) => `${note} quarter`
    assert.deepEqual(
      await stored(page, 'Ode to Joy'),
      ['E4', 'E4', 'F4', 'G4'].map(quarter),
    )
    const { x: across, y: down } = await pianoKey(page, 'C5')
    await page.touchscreen.tap(across, down)
    assert.deepEqual(
      await stored(page, 'Ode to Joy'),
      ['E4', 'C5', 'F4', 'G4'].map(quarter),
    )
    assert.deepEqual(errors, [])
  })
}

test('Help, the menus, and the button a notice offers are named and large enough on a screen 360 wide', async () => {
  const { page, errors } = await openApp(360)
  await press(page, 'Help')
  await assertUsable(page, 'Help on the library')
  await press(page, 'Close')
  await openSample(page, 'Ode to Joy')
  await press(page, 'Help')
  await page.getByRole('searchbox', { name: 'Search Help' }).fill('rest')
  await assertUsable(page, 'Help, searched')
  await press(page, 'Close', 'Edit')
  for (const menu of [
    ...['Measure', 'This score', 'Marks'],
    ...['Octave lines', 'Rests'],
  ]) {
    await press(page, menu)
    await assertUsable(page, menu)
    await press(page, 'Close')
  }
  // A tap on a rest says how a note is written there, and offers Notes.
  // Another note is tapped between, so the tap on the rest is no second tap.
  const [first, second] = [await notehead(page, 0), await notehead(page, 1)]
  await page.touchscreen.tap(second.x, second.y)
  await press(page, 'Delete')
  await page.touchscreen.tap(first.x, first.y)
  await page.touchscreen.tap(second.x, second.y)
  const offer = page.locator('.status .offer').getByRole('button')
  assert.equal(await offer.textContent(), 'Notes')
  await assertUsable(page, 'A notice with its button')
  await offer.tap()
  assert.equal(await page.locator('.status .mode').textContent(), 'Notes')
  assert.deepEqual(errors, [])
})

test('on a phone a score with four things to check is walked down to none by taps', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(FOUR_TO_CHECK)
  await page.locator('.systems svg').first().waitFor()
  const wayIn = page.locator('.bar.top .to-check')
  assert.equal(await wayIn.textContent(), '4 to check')
  assert.deepEqual(await troubles(page), [])
  await wayIn.tap()
  const list = page.getByLabel('To check')
  const lines = list.locator('.check-line')
  assert.equal(await lines.count(), 4)
  await page.getByRole('button', { name: SWITCH.Edit }).tap()

  // A tap on a mark on the page goes to it, and its line has the buttons.
  await page.locator('.overlay .check-mark', { hasText: 'short' }).tap()
  await list.getByRole('button', { name: 'Fill with rests' }).tap()
  assert.equal(await lines.count(), 3)
  await lines.first().tap()
  await list.getByRole('button', { name: 'Right as written' }).tap()
  await list.getByRole('button', { name: 'Right as written' }).tap()
  assert.equal(await wayIn.textContent(), '1 to check')
  await list.getByRole('button', { name: 'Leave as written' }).tap()
  await list.getByText('Nothing left to check.').waitFor()
  assert.equal(await wayIn.count(), 0)
  assert.equal(await page.locator('.overlay .check-tag').count(), 0)
  assert.deepEqual(errors, [])
})

// Opens the score of a minuet with the page it was read from.
async function openMinuet(page: Page): Promise<void> {
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await page.locator('.systems svg').first().waitFor()
  await page.locator('.source-page img').waitFor()
}

// Opens it for editing, with the list of what is to check in it.
async function checkMinuet(page: Page): Promise<Locator> {
  await openMinuet(page)
  await page.locator('.bar.top .to-check').tap()
  await page.getByRole('button', { name: SWITCH.Edit }).tap()
  return page.getByLabel('To check', { exact: true })
}

// Whether a finger in the middle of a thing would touch it.
function isInReach(thing: Locator): Promise<boolean> {
  return thing.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect()
    const touched = document.elementFromPoint(
      left + width / 2,
      top + height / 2,
    )
    return element.contains(touched)
  })
}

for (const [width, height, music] of [
  [390, 844, 370],
  [820, 1180, 390],
  [1180, 820, 560],
] as const) {
  test(`while a score read from a page is checked, its music is at least ${music} pixels wide with a whole line in sight, and the line being checked and its measure in the score and on the page are in reach, on a screen ${width} by ${height}`, async () => {
    const { page, errors } = await openApp(width, height)
    const list = await checkMinuet(page)
    const line = list.locator('.check-line', { hasText: 'Measure 13:' })
    const inScore = page.locator('.overlay .check-tag.current')
    const onPage = page.locator('.source-page .current')
    const original = list.getByRole('button', { name: 'Original' })
    await line.tap()
    // Notes has the piano keys, which leave the least room.
    for (const mode of ['Normal', 'Notes']) {
      await press(page, mode)
      await drawnAtWidth(page)
      const drawn = await page.locator('.systems').boundingBox()
      assert.ok(drawn && drawn.width >= music, `${drawn?.width} in ${mode}`)
      // A line of a piano's music is 170 pixels high with its two staves.
      const room = await page.locator('.sheet').boundingBox()
      assert.ok(room && room.height >= 200, `${room?.height} high in ${mode}`)
      assert.equal(await isInReach(line), true, `the line in ${mode}`)
      assert.equal(await isInReach(inScore), true, `the score in ${mode}`)
      // Where the page is not in sight, one tap brings it.
      const isTurned = await original.isVisible()
      assert.equal(isTurned, width === 390)
      if (isTurned) await original.tap()
      assert.equal(await isInReach(onPage), true, `the page in ${mode}`)
      assert.equal(await isInReach(line), true, `the line by the page`)
      if (isTurned) await original.tap()
    }
    assert.deepEqual(await troubles(page), [])
    assert.deepEqual(errors, [])
  })
}

test('the measure on the page and the line being checked stay in reach when the list and the piano keys take room from them', async () => {
  const { page, errors } = await openApp(1180, 820)
  await openMinuet(page)
  // Measure 28 is low on the page, and in the last line of the list.
  await page.locator('.source-page > div').nth(28).tap()
  await page.locator('.bar.top .to-check').tap()
  await press(page, 'Edit', 'Notes')
  await drawnAtWidth(page)
  assert.equal(await isInReach(page.locator('.source-page .current')), true)
  const line = page.locator('.check-list [aria-current] .check-line')
  assert.equal(await isInReach(line), true)
  assert.deepEqual(errors, [])
})

test('on a phone “Original” puts the page in the score’s place and the score back where it was, and a tap on a measure of the page goes to it in the score', async () => {
  const { page, errors } = await openApp()
  const list = await checkMinuet(page)
  const original = list.getByRole('button', { name: 'Original' })
  const score = page.locator('.sheet')
  const pages = page.getByLabel('Original pages')
  await list.locator('.check-line', { hasText: 'Measure 13:' }).tap()
  assert.deepEqual(
    [await score.isVisible(), await pages.isVisible()],
    [true, false],
  )
  const before = await places(page)
  await original.tap()
  assert.equal(await original.getAttribute('aria-pressed'), 'true')
  assert.deepEqual(
    [await score.isVisible(), await pages.isVisible()],
    [false, true],
  )
  await original.tap()
  assert.equal(await original.getAttribute('aria-pressed'), 'false')
  assert.equal(await score.isVisible(), true)
  assert.deepEqual(moved(before, await places(page)), [])

  await original.tap()
  await page.locator('.source-page > div').nth(3).tap()
  assert.deepEqual(
    [await score.isVisible(), await pages.isVisible()],
    [true, false],
  )
  assert.equal(
    await page.locator('.status .place').textContent(),
    'Measure 3 of 29',
  )

  // Without the list both are in sight, and it opens with the score.
  await original.tap()
  await list.getByRole('button', { name: 'Close' }).tap()
  assert.deepEqual(
    [await score.isVisible(), await pages.isVisible()],
    [true, true],
  )
  await page.locator('.bar.top .to-check').tap()
  assert.deepEqual(
    [await score.isVisible(), await pages.isVisible()],
    [true, false],
  )
  assert.deepEqual(errors, [])
})
