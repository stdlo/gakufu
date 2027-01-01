// On a phone: what fits the screen, the piano keys, and selecting with a finger.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { newScore as emptyScore, scoreToFile, writeEvents } from '@gakufu/core'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Locator, Page } from 'playwright'
import { address, newContext } from './app.ts'
import { minuetPages, minuetScore } from './editorPage.ts'
import { FOUR_ISSUES } from './fourIssues.ts'
import { keepPages, toLibrary } from './keptBook.ts'
import { drawnAtWidth } from './laidOut.ts'
import { printedPdf } from './madeBook.ts'
import { putBook, savedScore } from './savedScore.ts'
import {
  type Point,
  UPRIGHT,
  assertUsable,
  barsNoted,
  coverEdges,
  fingerOn,
  moved,
  newScore,
  newSong,
  notehead,
  noteBars,
  openApp,
  openSample,
  places,
  change,
  modeNow,
  press,
  selectedCount,
  showKeyboard,
  stored,
  swipe,
  swipeToRest,
  troubles,
} from './phonePage.ts'

// How large the letters are, and how high the search box.
function sizes(page: Page) {
  return page.evaluate(() => {
    const button = document.querySelector('.library > header > .primary')
    return {
      letters: Number.parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      ),
      control: button?.getBoundingClientRect().height,
    }
  })
}

test('a phone has small letters, and controls as high as a finger needs', async () => {
  const { page, errors } = await openApp()
  assert.deepEqual(await sizes(page), { letters: 14, control: 44 })
  assert.deepEqual(errors, [])
})

test('a choice is stored beside those made before, and one that only an older version offered changes nothing', async () => {
  const { page, errors } = await openApp()
  await page.evaluate(() =>
    localStorage.setItem(
      'gakufu.settings',
      JSON.stringify({ samples: 'given', density: 'roomy' }),
    ),
  )
  await page.reload()
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  assert.deepEqual(await sizes(page), { letters: 14, control: 44 })
  await press(page, 'Options')
  await page.getByRole('radio', { name: 'Teal' }).check()
  assert.deepEqual(
    await page.evaluate(() => localStorage.getItem('gakufu.settings')),
    JSON.stringify({ samples: 'given', density: 'roomy', accent: 'teal' }),
  )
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
  await press(page, 'Options')
  await page.locator('.sounds > summary').tap()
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
  const body = page.locator('#options .part:not([data-off])')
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
  for (const look of ['Label', 'Riso']) {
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
    await changes.getByText('This is build dev').waitFor()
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
    `a swipe moves the piano’s keys sideways, the score up, and nothing else, on a screen ${width} wide`,
    chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
    async () => {
      const { page, errors } = await openApp(width, height)
      await openSample(page, 'Ode to Joy')
      await change(page, 'Piano keys')
      const start = await places(page)
      for (const [box, way] of [
        ['.cells', UP],
        ['.cells', LEFT],
        ['.heading', LEFT],
        ['.entry-piano', UP],
      ] as const) {
        await swipeOn(page, box, way)
        assert.deepEqual(moved(start, await places(page)), [], `${box}`)
      }
      await swipeOn(page, '.overlay .cursor', UP)
      const read = await places(page)
      assert.deepEqual(moved(start, read), ['sheet full down'])
      await swipeOn(page, '.entry-piano', LEFT)
      assert.deepEqual(moved(read, await places(page)), [
        'entry-piano drawing across',
      ])
      assert.deepEqual(errors, [])
    },
  )
}

test(
  'what is open over the page scrolls up and down alone, and the page behind it stays put',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp(320, 320)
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
    // On a screen that the list is longer than, it scrolls again, under the row
    // that stands over it.
    await page.setViewportSize({ width: 320, height: 240 })
    const listed = await places(page)
    await swipeOn(page, '.library > header', UP)
    assert.deepEqual(moved(listed, await places(page)), [])
    await swipeOn(page, '.library .rows', UP)
    assert.deepEqual(moved(listed, await places(page)), ['page down'])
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
              '.cells, .neck-slide, .shapes, .entry-piano',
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
    for (const names of [
      ...[['New score'], ['Import', 'Import PDF']],
      ...[['Import', 'Paste a tab'], ['Options']],
    ]) {
      await press(page, ...names)
      assert.deepEqual(await wrong(), [], names.join(', '))
      await press(page, 'Close')
    }
    await openSample(page, 'Study in A minor')
    assert.deepEqual(await wrong(), [], 'View')
    await press(page, 'Fingering')
    for (const what of [
      ...['Finger', 'Word', 'Chord name', 'Whole measure', 'Piano keys'],
      ...['Transpose', 'Play in', 'Search'],
    ]) {
      await change(page, what)
      assert.deepEqual(await wrong(), [], what)
      const close = page.getByRole('button', { name: 'Close', exact: true })
      if (await close.isVisible()) await close.tap()
    }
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

test("the kit and the box for words stay over a phone's keyboard", async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await change(page, 'Word')
  const edgesOf = async (selector: string) => {
    const box = await page.locator(selector).boundingBox()
    assert.ok(box)
    return { top: box.y, bottom: box.y + box.height }
  }
  await showKeyboard(page, 460, 30)
  assert.equal((await edgesOf('.editor')).top, 30)
  assert.equal((await edgesOf('.cells')).bottom, 490)
  const [words, keys] = [await edgesOf('.text-entry'), await edgesOf('.cells')]
  assert.ok(words.bottom <= keys.top)
  await showKeyboard(page, 844, 0)
  assert.equal((await edgesOf('.editor')).top, 0)
  assert.equal((await edgesOf('.cells')).bottom, 844)
  assert.deepEqual(errors, [])
})

test("a field that a phone's keyboard would cover is in sight over it, in what is open over the page, and the row at the top stays", async () => {
  const { page, errors } = await openApp()
  await press(page, 'Import', 'Paste a tab')
  const composer = page.getByLabel('Composer')
  await composer.focus()
  const covered = await composer.boundingBox()
  assert.ok(covered && covered.y > 460)
  const row = page.locator('.library > header')
  const before = await row.boundingBox()
  await showKeyboard(page, 460, 0)
  const field = await composer.boundingBox()
  assert.ok(field && field.y > 0 && field.y + field.height <= 460)
  assert.deepEqual(await row.boundingBox(), before)
  // The next field is over the keyboard too.
  await page.locator('[name=tab]').focus()
  await composer.focus()
  const again = await composer.boundingBox()
  assert.ok(again && again.y > 0 && again.y + again.height <= 460)
  assert.deepEqual(errors, [])
})

for (const [held, width, height, insets] of [
  ['upright', 390, 844, { left: 0, right: 0, bottom: 34 }],
  ['on its side', 844, 390, { left: 59, right: 59, bottom: 21 }],
] as const) {
  test(
    `on a phone ${held} no button is under a round corner or the system's bar, and the bar at the foot goes on to the edge`,
    chromiumOnly('Only Chromium can be told of round corners'),
    async () => {
      const { page, errors } = await openApp(width, height)
      await coverEdges(page, insets)
      // The controls that are nearer to an edge than they may be. What slides
      // under an edge is brought out from under it by sliding on.
      const covered = () =>
        page.evaluate(
          ({ left, right, bottom }) =>
            [...document.querySelectorAll('button, a, input, select')]
              .filter((control) => {
                const box = control.getBoundingClientRect()
                if (!control.checkVisibility() || box.height === 0) return false
                const slides = control.closest(
                  '.entry-piano, .shapes, .neck-slide, .chord-shapes',
                )
                const climbs = control.closest(
                  '.library > :not(header), .popover-body, .plus-sheet, .sheet, .each-hand, .song > .page',
                )
                const isAtSide =
                  box.left < left || box.right > window.innerWidth - right
                const isAtFoot = box.bottom > window.innerHeight - bottom
                return (isAtSide && !slides) || (isAtFoot && !climbs)
              })
              .map((control) => control.outerHTML.slice(0, 80)),
          insets,
        )
      const footOf = (selector: string) =>
        page.locator(selector).evaluate((bar) => {
          const buttons = [
            ...bar.querySelectorAll('.tool, .segmented, .entry-piano'),
          ].map((one) => one.getBoundingClientRect().bottom)
          const { left, right, bottom } = bar.getBoundingClientRect()
          return {
            edges: [
              left,
              window.innerWidth - right,
              window.innerHeight - bottom,
            ],
            under: window.innerHeight - Math.max(...buttons),
          }
        })
      const toTheEdge = { edges: [0, 0, 0], under: insets.bottom }

      assert.deepEqual(await covered(), [], 'the library')
      await press(page, 'Options')
      assert.deepEqual(await covered(), [], 'Options')
      await press(page, 'Close')
      await openSample(page, 'Study in A minor')
      assert.deepEqual(await covered(), [], 'viewing')
      await press(page, 'Fingering')
      assert.deepEqual(await covered(), [], 'the fingering panel')
      await press(page, 'Fingering')
      await change(page)
      assert.deepEqual(await covered(), [], 'changing')
      assert.deepEqual(await footOf('.foot'), toTheEdge)
      await page.getByRole('button', { name: 'More to put on or do' }).tap()
      assert.deepEqual(await covered(), [], 'the rest of the kit')
      await page.getByRole('button', { name: 'Piano keys' }).tap()
      assert.deepEqual(await covered(), [], 'the piano')
      assert.deepEqual(await footOf('.foot'), toTheEdge)

      await page.goto(address)
      await newSong(page)
      assert.deepEqual(await covered(), [], 'a song')
      assert.deepEqual(await footOf('.song-foot'), toTheEdge)
      await press(page, 'Edit')
      assert.deepEqual(await covered(), [], 'the text of a song')
      assert.deepEqual(errors, [])
    },
  )
}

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
    await change(page, 'Piano keys')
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
  await change(page, 'Piano keys')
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
  await press(page, 'Done')
  // The first four heads are the right hand's, and then come the chord's.
  const chord = await notehead(page, 4)
  await page.touchscreen.tap(chord.x, chord.y)
  // The tap has put Change on the bar, which goes on from the chord.
  await press(page, 'Change')
  await change(page, 'Piano keys')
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
  await page.locator('.systems svg').first().waitFor()
  await change(page, 'Piano keys')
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
  await page.locator('.systems svg').first().waitFor()
  await press(page, 'Options', 'Commands')
  await page.getByRole('combobox', { name: 'Search commands' }).fill('piano')
  await page.getByRole('option', { name: 'Piano', exact: true }).tap()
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
  await change(page, 'Piano keys')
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
  'a finger that slides the piano keys writes nothing, two held together write a chord, and two that overlap for a moment write two notes',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    await newScore(page, 'Fingers')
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
    await page.waitForTimeout(200)
    await send('touchEnd', [{ ...c, id: 0 }])
    await send('touchEnd', [])
    await send('touchStart', [{ ...c, id: 0 }])
    await page.waitForTimeout(100)
    await send('touchStart', [
      { ...c, id: 0 },
      { ...e, id: 1 },
    ])
    await send('touchEnd', [{ ...c, id: 0 }])
    await send('touchEnd', [])
    assert.deepEqual(await stored(page, 'Fingers'), [
      'rest quarter',
      'C5 E5 quarter',
      'C5 quarter',
      'E5 quarter',
    ])
    assert.deepEqual(errors, [])
  },
)

test(
  'a finger that leaves the piano before it is lifted writes nothing, and one still on it writes the key it pressed',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    await newScore(page, 'Slid')
    const { x, y } = await pianoKey(page, 'C5')
    const session = await page.context().newCDPSession(page)
    const slide = async (to: Point) => {
      for (const [type, touchPoints] of [
        ['touchStart', [{ x, y }]],
        ['touchMove', [to]],
        ['touchEnd', []],
      ] as const) {
        await session.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: [...touchPoints],
        })
      }
    }
    const sheet = await page.locator('.sheet').boundingBox()
    assert.ok(sheet)
    await slide({ x, y: sheet.y + sheet.height / 2 })
    await slide({ x, y: y - 10 })
    assert.deepEqual((await stored(page, 'Slid')).slice(0, 2), [
      'C5 quarter',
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
    await change(page, 'Piano keys')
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
    for (const look of ['label', 'riso']) {
      const context = await newContext({
        viewport: { width, height: 844 },
        hasTouch: true,
        isMobile: true,
      })
      const page = await context.newPage()
      await page.addInitScript(
        (chosen) => localStorage.setItem('gakufu.settings', chosen),
        JSON.stringify({ look, circle: 'off' }),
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
          .locator(`${popover} .part:not([data-off])`)
          .evaluate((body) => body.scrollWidth <= body.clientWidth)
      await press(page, 'Options')
      assert.equal(await isWhole('#options'), true, `Options in ${look}`)
      await assertUsable(page, `Options in ${look}`)
      await press(page, 'Close')
      await openSample(page, 'Ode to Joy')
      await assertUsable(page, `View in ${look}`)
      await press(page, 'Options')
      assert.equal(await isWhole('#options'), true, `This score in ${look}`)
      await assertUsable(page, `This score in ${look}`)
      await page.getByRole('tab', { name: 'Gakufu' }).tap()
      assert.equal(await isWhole('#options'), true, `Gakufu in ${look}`)
      await press(page, 'Close')
      await change(page)
      await assertUsable(page, `A note in ${look}`)
      for (const what of [
        ...['Piano keys', 'Finger', 'Word'],
        ...['Chord name', 'Whole measure'],
      ]) {
        await change(page, what)
        await assertUsable(page, `${what} in ${look}`)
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

test('while writing, the score has at least half of a phone 390 by 664, and the keys a finger’s height on one 320 by 568', async () => {
  for (const [width, height, least] of [
    [390, 664, 332],
    [320, 568, 280],
  ] as const) {
    const { page, errors } = await openApp(width, height)
    await openSample(page, 'Ode to Joy')
    await change(page, 'Piano keys')
    await assertUsable(page, 'The piano keys')
    const { score, black, white } = await roomInNotes(page)
    assert.ok(score && score >= least, `${score} high at ${width}`)
    assert.ok(black && black >= 44 && white && white >= 44)
    assert.deepEqual(errors, [])
  }
})
test('on a phone the piano keys are asked for from the command list, are there while notes are written, and end that as they are closed', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const keys = page.locator('.entry-piano button')
  const ask = async () => {
    await page.getByRole('combobox', { name: 'Search commands' }).fill('piano')
    await page.getByRole('option', { name: 'Piano', exact: true }).tap()
  }
  await press(page, 'Options', 'Commands')
  await ask()
  await keys.first().waitFor()
  await page.locator('.entry-piano [data-midi="69"]').tap()
  await change(page, 'Search')
  await ask()
  assert.equal(await keys.count(), 0)
  assert.deepEqual(await stored(page, 'Ode to Joy'), [
    ...['E4 quarter', 'E4 quarter', 'F4 quarter', 'G4 quarter'],
  ])

  await change(page, 'Piano keys')
  assert.notEqual(await keys.count(), 0)
  await page
    .getByRole('complementary', { name: 'Piano' })
    .getByRole('button', { name: 'Hide', exact: true })
    .tap()
  assert.equal(await keys.count(), 0)
  assert.equal(await modeNow(page), 'view')
  assert.deepEqual(errors, [])
})

test("a recorder's piano keys are its own notes, and a guitar's give way to its neck", async () => {
  const { page, errors } = await openApp()
  await press(page, 'New score')
  await page.getByLabel('Title').fill('Whistle')
  await page.getByLabel('Instrument').selectOption('recorder')
  await press(page, 'Make a score')
  await page.locator('.systems svg').first().waitFor()
  await change(page, 'Piano keys')
  const keys = page.locator('.entry-piano button')
  assert.equal(await keys.first().getAttribute('aria-label'), 'C5')
  assert.equal(await keys.last().getAttribute('aria-label'), 'D7')
  await press(page, 'Done')
  await page.getByRole('link', { name: 'Back to the library' }).tap()

  await openSample(page, 'Study in A minor')
  await change(page, 'Piano keys')
  assert.equal(await keys.first().getAttribute('aria-label'), 'E2')
  await press(page, 'Done', 'Fingering')
  await change(page, 'Piano keys')
  assert.equal(await keys.count(), 0)
  await page.locator('.pick', { hasText: 'String 4, fret 2' }).waitFor()
  assert.deepEqual(errors, [])
})

test("no look's kit is higher than another's on a phone, nor its controls smaller than a finger", async () => {
  for (const width of [390, 320]) {
    const { page, errors } = await openApp(width)
    await openSample(page, 'Ode to Joy')
    await change(page, 'Whole measure')
    const heights: (number | undefined)[] = []
    for (const look of ['label', 'riso']) {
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
      heights.push((await page.locator('.cells').boundingBox())?.height)
    }
    assert.equal(new Set(heights).size, 1, heights.join())
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('on the narrowest phone Options stands at the top and New score at the foot, in one row with the other buttons, in every look', async () => {
  const { page, errors } = await openApp(320)
  for (const look of ['Label', 'Riso', 'Sheer']) {
    await press(page, 'Options')
    await page.getByRole('radio', { name: look }).check()
    await page.locator(`:root[data-look=${look.toLowerCase()}]`).waitFor()
    // Letters that come late would move what is pressed next.
    await page.evaluate(() => document.fonts.ready)
    await page.keyboard.press('Escape')
    const [options, first, ...rest] = await Promise.all(
      ['Options', 'New score', 'Import', 'Search', 'Tools'].map((name) =>
        page.getByRole('button', { name, exact: true }).boundingBox(),
      ),
    )
    assert.deepEqual([options?.y, first?.y], [6, 785], look)
    assert.deepEqual(
      rest.map((button) => button?.y),
      [785, 785, 785],
      look,
    )
  }
  assert.deepEqual(errors, [])
})

test('after “Select”, a tap on a second note takes every note from the first to it, and “Stop” ends it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await change(page)
  const [first, fourth] = [await notehead(page, 0), await notehead(page, 3)]
  await page.touchscreen.tap(first.x, first.y)
  await change(page, 'Select')
  await page.getByText('Tap a note: all up to it.').waitFor()
  await assertUsable(page, 'Selecting')
  await page.touchscreen.tap(fourth.x, fourth.y)
  assert.equal(await selectedCount(page), 4)
  await press(page, 'Stop')
  assert.equal(await selectedCount(page), 1)
  assert.equal(await modeNow(page), 'normal')
  assert.deepEqual(errors, [])
})

test(
  'after “Select”, a finger drawn sideways goes on from what is selected, and two quick taps take the rest of the measure',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    await change(page, 'Select')
    const third = await notehead(page, 2)
    await page.touchscreen.tap(third.x, third.y)
    await page.touchscreen.tap(third.x, third.y)
    assert.equal(await selectedCount(page), 4)
    await swipe(page, { from: await notehead(page, 3), to: third })
    assert.equal(await selectedCount(page), 3)
    assert.deepEqual(errors, [])
  },
)

test(
  'a finger that rests on a note selects from the selected note on to it, and the browser’s long press opens no menu',
  chromiumOnly('Only Chromium lets a test rest a finger on the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    await change(page)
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

    await change(page)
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
  await press(page, 'Options', 'Help')
  await page.getByText('Change its pitch', { exact: true }).waitFor()
  await page
    .getByText('Touch: draw across them, or “+”, “Select”, then tap')
    .waitFor()
  assert.equal(await page.getByText('drag it up or down').count(), 0)
})

test('Help tells a finger the kit, “+”, or the search that has each thing, and no mode', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Options', 'Help')
  const help = page.getByRole('dialog', { name: 'Help' })
  assert.equal(await help.getByText('Modes', { exact: true }).count(), 0)
  const search = help.getByRole('searchbox', { name: 'Search Help' })
  for (const [words, title, where] of [
    ['sharpen', 'Sharpen', 'after “Change” on a note'],
    ['tie', 'Tie', '“+” while changing'],
    ['no finger', 'No finger for this note', '“+”, after “Finger” in “+”'],
    ['first ending', 'First ending', '“+”, after “Whole measure” in “+”'],
    ['halve', 'Halve, rest after each', '“Search” in “+”'],
    ['fermata', 'Fermata', '“Marks” in “+”'],
    ['write notes', 'Piano keys', '“+” while changing'],
  ] as const) {
    await search.fill(words)
    const row = help
      .getByRole('listitem')
      .filter({ has: page.getByText(title, { exact: true }) })
      .first()
    assert.equal(await row.locator('.where').textContent(), where, title)
  }
  assert.deepEqual(errors, [])
})

test('“+” copies the selected note and pastes it over the next', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await change(page)
  const third = await notehead(page, 2)
  await page.touchscreen.tap(third.x, third.y)
  await change(page, 'Copy')
  const fourth = await notehead(page, 3)
  await page.touchscreen.tap(fourth.x, fourth.y)
  await change(page, 'Paste')
  assert.deepEqual(await stored(page, 'Ode to Joy'), [
    'E4 quarter',
    'E4 quarter',
    'F4 quarter',
    'F4 quarter',
  ])
  assert.deepEqual(errors, [])
})

test('a change “This score” refuses while viewing has the Change button beside it in the menu, which stays open for the change', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Jingle Bells')
  await press(page, 'Options')
  const menu = page.getByRole('dialog', { name: 'Options' })
  const change = menu.getByRole('button', { name: 'Piano', exact: true })
  // A dimmed tool is still pressed, to be told why.
  await change.tap({ force: true })
  await menu
    .getByRole('status')
    .getByText('Viewing. “Change” starts editing.')
    .waitFor()
  const offer = menu.locator('.offer').getByRole('button')
  assert.equal(await offer.textContent(), 'Change')
  await assertUsable(page, 'This score, with what it refused')
  await offer.tap()
  assert.equal(await modeNow(page), 'normal')
  assert.equal(await menu.isVisible(), true)
  assert.equal(await menu.getByRole('status').count(), 0)
  await change.tap()
  const { parts } = await savedScore(page, 'Jingle Bells')
  assert.equal(parts[0]?.instrument, 'piano')
  assert.deepEqual(errors, [])
})

test('a title, a composer, and a recorder’s size refused while viewing are said so in Options, and set there after Change', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Jingle Bells')
  const menu = page.getByRole('dialog', { name: 'Options' })
  const refusal = menu.getByRole('status').getByText('Viewing.')
  const title = menu.getByRole('textbox', { name: 'Title' })
  const alto = menu.getByRole('button', { name: 'Alto' })
  await press(page, 'Options')
  // A dimmed answer is still pressed, to be told why.
  await alto.tap({ force: true })
  await refusal.waitFor()
  await press(page, 'Close', 'Options')
  await refusal.waitFor({ state: 'detached' })
  // Nor does the field look as if it could be typed in.
  const edge = () =>
    title.evaluate((field) => getComputedStyle(field).borderBottomColor)
  assert.equal(await edge(), 'rgba(0, 0, 0, 0)')
  await title.tap()
  await refusal.waitFor()
  await menu.locator('.offer').getByRole('button').tap()
  assert.notEqual(await edge(), 'rgba(0, 0, 0, 0)')
  await title.fill('Bells')
  await menu.getByRole('textbox', { name: 'Composer' }).fill('Pierpont')
  await alto.tap()
  const { composer, parts } = await savedScore(page, 'Bells')
  assert.equal(composer, 'Pierpont')
  assert.equal(parts[0]?.recorder?.size, 'alto')
  assert.deepEqual(errors, [])
})

for (const [width, height] of UPRIGHT) {
  test(`“This score” has the speed and the tempo at the start, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await openSample(page, 'Ode to Joy')
    await press(page, 'Options')
    const menu = page.getByRole('dialog', { name: 'Options' })
    await menu.getByRole('slider', { name: 'Speed' }).fill('0.7')
    await menu.getByText('Speed 70%').waitFor()
    await assertUsable(page, 'This score')
    const tempo = menu.getByRole('textbox', { name: 'Tempo' })
    await tempo.tap()
    await menu.locator('.offer').getByRole('button').tap()
    await tempo.fill('84')
    await tempo.press('Enter')
    const { measures } = await savedScore(page, 'Ode to Joy')
    assert.equal(measures[0]?.tempo, 84)
    assert.deepEqual(errors, [])
  })

  test(`a tap near a note's head in Notes selects it, for a key of the piano to write over, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await openSample(page, 'Ode to Joy')
    await change(page, 'Piano keys')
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

test(
  'a finger anywhere on the row of the speed moves it by as far as the finger goes and never to where it came down, and a tap beside the knob is one step towards the tap',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    await press(page, 'Options')
    const menu = page.getByRole('dialog', { name: 'Options' })
    const slider = menu.getByRole('slider', { name: 'Speed' })
    const box = await slider.boundingBox()
    assert.ok(box)
    // How wide the slider is goes by the font's letters, so a way along it is
    // given for one of 184 pixels.
    const scale = box.width / 184
    const finger = await fingerOn(page)
    // On the name over the slider, far to the left of the knob at 100%.
    await finger.down({ x: box.x + 20, y: box.y - 12 })
    await finger.by(40 * scale, 0)
    await menu.getByText('Speed 120%').waitFor()
    // A finger that slips up or down goes on.
    await finger.by(-80 * scale, 3)
    await menu.getByText('Speed 70%').waitFor()
    await finger.up()
    const middle = box.y + box.height / 2
    await page.touchscreen.tap(box.x + box.width - 10, middle)
    await menu.getByText('Speed 75%').waitFor()
    await page.touchscreen.tap(box.x + 10, middle)
    await menu.getByText('Speed 70%').waitFor()
    // A tap on the knob, and one on the name, leave it.
    await page.touchscreen.tap(box.x + 50 * scale, middle)
    await page.touchscreen.tap(box.x + box.width - 10, box.y - 12)
    await page.touchscreen.tap(box.x + box.width - 10, middle)
    await menu.getByText('Speed 75%').waitFor()
    assert.deepEqual(errors, [])
  },
)

test('under a finger a press selects no words and flashes nothing grey, but where words are typed', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Options')
  const pressed = (shown: Locator) =>
    shown.first().evaluate((element) => {
      const style = getComputedStyle(element)
      return [
        style.userSelect,
        style.getPropertyValue('-webkit-tap-highlight-color'),
      ]
    })
  const none = ['none', 'rgba(0, 0, 0, 0)']
  for (const selector of ['.heading', '.speed', '#options button', 'a']) {
    assert.deepEqual(await pressed(page.locator(selector)), none, selector)
  }
  const tempo = page.getByRole('textbox', { name: 'Tempo' })
  assert.deepEqual(await pressed(tempo), ['text', 'rgba(0, 0, 0, 0)'])
  assert.deepEqual(errors, [])
})

test('Help, the menus, and the button a notice offers are named and large enough on a screen 360 wide', async () => {
  const { page, errors } = await openApp(360)
  await press(page, 'Options', 'Help')
  await assertUsable(page, 'Help on the library')
  await press(page, 'Close')
  await openSample(page, 'Ode to Joy')
  await press(page, 'Options')
  await assertUsable(page, 'This score')
  await press(page, 'Help')
  await page.getByRole('searchbox', { name: 'Search Help' }).fill('rest')
  await assertUsable(page, 'Help, searched')
  await press(page, 'Close')
  await change(page)
  for (const menu of ['Measure', 'Marks']) {
    await change(page, menu)
    await assertUsable(page, menu)
    await press(page, 'Close')
  }
  // A tap on a rest says how a note is written there, and offers the piano's keys.
  // Another note is tapped between, so the tap on the rest is no second tap.
  const [first, second] = [await notehead(page, 0), await notehead(page, 1)]
  await page.touchscreen.tap(second.x, second.y)
  await press(page, 'Delete')
  await page.touchscreen.tap(first.x, first.y)
  await page.touchscreen.tap(second.x, second.y)
  const offer = page.locator('.saying .offer').getByRole('button')
  assert.equal(await offer.textContent(), 'Piano keys')
  await assertUsable(page, 'A notice with its button')
  await offer.tap()
  assert.equal(await modeNow(page), 'notes')
  assert.deepEqual(errors, [])
})

test('on a phone a score with four issues is walked down to none by taps', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(FOUR_ISSUES)
  await page.locator('.systems svg').first().waitFor()
  const wayIn = page.locator('.bar.top .issue-count')
  assert.equal(await wayIn.textContent(), '4 issues')
  assert.deepEqual(await troubles(page), [])
  await wayIn.tap()
  const list = page.getByLabel('Issues', { exact: true })
  const lines = list.locator('.issue-line')
  assert.equal(await lines.count(), 4)

  // A tap on a mark on the page goes to it, and its line has the buttons.
  await page.locator('.overlay .issue-mark', { hasText: 'short' }).tap()
  assert.equal(await modeNow(page), 'view')
  await list.getByRole('button', { name: 'Fill with rests' }).tap()
  assert.equal(await lines.count(), 3)
  // That turned editing on, and Undo is in sight for it.
  assert.equal(await modeNow(page), 'normal')
  await press(page, 'Undo')
  assert.equal(await lines.count(), 4)
  await list.getByRole('button', { name: 'Fill with rests' }).tap()
  assert.equal(await lines.count(), 3)
  await lines.first().tap()
  await list.getByRole('button', { name: 'Fine as written' }).tap()
  await list.getByRole('button', { name: 'Fine as written' }).tap()
  assert.equal(await lines.count(), 1)
  await list.getByRole('button', { name: 'Fine as written' }).tap()
  await list.getByText('No issues.').waitFor()
  await press(page, 'Done')
  assert.equal(await wayIn.count(), 0)
  assert.equal(await page.locator('.overlay .issue-tag').count(), 0)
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

// Opens it with the list of its issues.
async function checkMinuet(page: Page): Promise<Locator> {
  await openMinuet(page)
  await page.locator('.issue-count').tap()
  return page.getByLabel('Issues', { exact: true })
}

for (const [width, height, hasRoom] of [
  [390, 844, false],
  [820, 1180, true],
] as const) {
  test(`“Issues” in “This score” says how many there are and opens the list, ${hasRoom ? 'with the original page beside it' : 'over the score alone'}, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await openMinuet(page)
    const count = await page.locator('.bar.top .issue-count').textContent()
    const pages = page.getByRole('complementary', { name: 'Original pages' })
    await press(page, 'Options')
    await page.getByRole('checkbox', { name: 'Original pages' }).tap()
    await pages.waitFor({ state: 'detached' })
    await press(page, `Issues ${Number.parseInt(count ?? '')}`)
    await page.getByLabel('Issues', { exact: true }).waitFor()
    assert.equal(await page.locator('#options').isVisible(), false)
    assert.equal(await page.locator('.sheet').isVisible(), true)
    assert.equal(await pages.count(), hasRoom ? 1 : 0)
    await assertUsable(page, 'The list of issues')
    assert.deepEqual(errors, [])
  })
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
    const line = list.locator('.issue-line', { hasText: 'Measure 13,' })
    const inScore = page.locator('.overlay .issue-tag.current')
    const onPage = page.locator('.source-page .current')
    const original = list.getByRole('button', { name: 'Original' })
    await line.tap()
    await press(page, 'Change')
    // The piano keys leave the least room.
    for (const mode of ['normal', 'notes']) {
      if (mode === 'notes') await change(page, 'Piano keys')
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
  await page.locator('.issue-count').tap()
  await change(page, 'Piano keys')
  await drawnAtWidth(page)
  assert.equal(await isInReach(page.locator('.source-page .current')), true)
  const line = page.locator('.issues [aria-current] .issue-line')
  assert.equal(await isInReach(line), true)
  assert.deepEqual(errors, [])
})

// Where everything is once a tap has been drawn. The browser says that a box has
// another size as it draws, and the list of issues brings its line into sight
// then, which a test can be ahead of.
async function drawnPlaces(page: Page): Promise<Record<string, number>> {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      }),
  )
  return places(page)
}

test('on a phone “Original” puts the page in the score’s place and the score back where it was, and a tap on a measure of the page goes to it in the score', async () => {
  const { page, errors } = await openApp()
  const list = await checkMinuet(page)
  const original = list.getByRole('button', { name: 'Original' })
  const score = page.locator('.sheet')
  const pages = page.getByRole('complementary', { name: 'Original pages' })
  await list.locator('.issue-line', { hasText: 'Measure 13,' }).tap()
  assert.deepEqual(
    [await score.isVisible(), await pages.isVisible()],
    [true, false],
  )
  const before = await drawnPlaces(page)
  await original.tap()
  assert.equal(await original.getAttribute('aria-pressed'), 'true')
  assert.deepEqual(
    [await score.isVisible(), await pages.isVisible()],
    [false, true],
  )
  await original.tap()
  assert.equal(await original.getAttribute('aria-pressed'), 'false')
  assert.equal(await score.isVisible(), true)
  assert.deepEqual(moved(before, await drawnPlaces(page)), [])

  await original.tap()
  await page.locator('.source-page > div').nth(3).tap()
  assert.deepEqual(
    [await score.isVisible(), await pages.isVisible()],
    [true, false],
  )
  assert.equal(
    await page
      .locator('.source-page > div')
      .nth(3)
      .evaluate((measure) => measure.matches('.current')),
    true,
  )

  // Without the list both are in sight, and it opens with the score.
  await original.tap()
  await list.getByRole('button', { name: 'Close' }).tap()
  assert.deepEqual(
    [await score.isVisible(), await pages.isVisible()],
    [true, true],
  )
  await page.locator('.issue-count').tap()
  assert.deepEqual(
    [await score.isVisible(), await pages.isVisible()],
    [true, false],
  )
  assert.deepEqual(errors, [])
})

for (const [width, height] of UPRIGHT) {
  test(`the fingering panel opens on its diagram, and a chord is looked up over it, ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await openSample(page, 'Jingle Bells')
    await press(page, 'Fingering')
    const [diagram, panel] = await Promise.all(
      ['.side svg >> nth=0', '.side'].map((part) =>
        page.locator(part).boundingBox(),
      ),
    )
    assert.ok(diagram && panel)
    assert.ok(diagram.y >= panel.y)
    assert.ok(diagram.y + diagram.height <= panel.y + panel.height + 1)
    await press(page, 'Dock and settings')
    await page.getByRole('menuitem', { name: 'Look up a chord' }).tap()
    await page.getByLabel('Name of the chord').fill('Am7')
    await page.getByRole('heading', { name: 'Am7', exact: true }).waitFor()
    await assertUsable(page, 'Look up a chord')
    assert.deepEqual(errors, [])
  })

  test(`all of a guitar’s neck and its shapes are in sight in the fingering panel, ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await openSample(page, 'Study in A minor')
    await press(page, 'Fingering')
    await page.locator('.shapes [aria-current]').waitFor()
    const cutOff = await page
      .locator('.each-hand')
      .evaluate((box) => box.scrollHeight - box.clientHeight)
    assert.equal(cutOff, 0)
    assert.deepEqual(errors, [])
  })

  test(`a finger is offered no typed line, no option about keys, and no MIDI its browser can’t hear, until a key is pressed, ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await page.evaluate(() =>
      Reflect.deleteProperty(Navigator.prototype, 'requestMIDIAccess'),
    )
    await openSample(page, 'Ode to Joy')
    const aboutKeys = async () => {
      await press(page, 'Options')
      await page.getByRole('tab', { name: 'Gakufu' }).tap()
      const shown = await page.getByText('Keys', { exact: true }).isVisible()
      await press(page, 'Close')
      await press(page, 'Options', 'Commands')
      const line = await page.getByText('Type a line').isVisible()
      await page.keyboard.press('Escape')
      return { shown, line }
    }
    assert.deepEqual(await aboutKeys(), { shown: false, line: false })
    await change(page, 'Play in')
    assert.deepEqual(
      await page.getByLabel('From').locator('option').allTextContents(),
      ['Microphone: Piano', 'Microphone: Whistle or sing'],
    )
    await press(page, 'Close', 'Done')
    await page.keyboard.press('ArrowRight')
    assert.deepEqual(await aboutKeys(), { shown: true, line: true })
    assert.deepEqual(errors, [])
  })
}

const namedBar = (bar: string) => bar.replace(/:.*/, '')

// Opens what a row names with what shows it held back until the page that
// stands in for it is there, and says where the bars stood on the way.
async function barsOnTheWay(
  page: Page,
  name: RegExp,
  from = address,
): Promise<string[][]> {
  let letGo = () => {}
  const held = new Promise<void>((resolve) => {
    letGo = resolve
  })
  await page.route(/assets\/(editing|showing)-.*\.js$/, async (route) => {
    await held
    await route.continue()
  })
  await page.goto(from)
  await page.reload()
  const row = page.getByRole('link', { name })
  await row.waitFor()
  await noteBars(page)
  await row.tap()
  await page.getByText(/^Opening the/).waitFor()
  letGo()
  await page
    .locator('.systems svg, .song section, canvas[data-drawn]')
    .first()
    .waitFor()
  await page.unroute(/assets\/(editing|showing)-.*\.js$/)
  return await barsNoted(page)
}

for (const [width, height] of UPRIGHT) {
  test(`whatever is opened, its bars stand from the first frame where they stay, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await toLibrary(page)
    await putBook(page, 'Studies', 2)
    await page.getByText('Studies', { exact: true }).tap()
    await newScore(page, 'No notes yet')
    await toLibrary(page)
    await newSong(page)
    await toLibrary(page)
    await page.locator('input[type=file]').setInputFiles(FOUR_ISSUES)
    await page.locator('.systems svg').first().waitFor()
    await page.getByRole('button', { name: 'Close' }).tap()
    await toLibrary(page)
    await keepPages(page, printedPdf(1), 'Etude')
    await toLibrary(page)
    await press(page, 'New list')
    await page.getByLabel('Name of a new list').fill('Evening')
    await press(page, 'Make', 'Add Ode to Joy')
    const list = page.url()
    // It is read as it is stored.
    await press(page, 'Read')
    await page.locator('.list-bar').getByText('1 of 1').waitFor()

    // Notes are written on a phone with the music in the bar's room.
    const overWriting = width === 390 ? [] : ['bar top', 'tool way-back']
    for (const [name, bars] of [
      [/^Ode to Joy/, ['bar top', 'tool way-back']],
      [/^Four issues/, ['bar top', 'tool way-back']],
      [/^No. 1/, ['bar top', 'tool way-back', 'list-bar']],
      [/^No notes yet/, [...overWriting, 'side window', 'cells']],
      [/^Paper Kites/, ['bar top', 'tool way-back', 'bar song-tools']],
      [/^Etude/, ['bar top', 'tool way-back']],
    ] as const) {
      const [first, ...others] = await barsOnTheWay(page, name)
      assert.deepEqual(first?.map(namedBar), bars, String(name))
      assert.deepEqual(others, [], String(name))
    }
    const [first, ...others] = await barsOnTheWay(page, /^Ode to Joy/, list)
    assert.deepEqual(first?.map(namedBar), [
      'bar top',
      'tool way-back',
      'list-bar',
    ])
    assert.deepEqual(others, [])
    assert.deepEqual(errors, [])
  })
}
