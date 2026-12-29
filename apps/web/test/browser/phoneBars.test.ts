// On a phone: the bars, the keys under the score, and typing words.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Page } from 'playwright'
import { address, newContext } from './app.ts'
import { FOUR_TO_CHECK } from './fourToCheck.ts'
import { savedScore } from './savedScore.ts'
import {
  assertUsable,
  notehead,
  openApp,
  openSample,
  press,
  slides,
  sliding,
  stored,
  troubles,
} from './phonePage.ts'

test('the tools that work in a mode come first in the editing bar, in one order in every mode', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit')
  const spans = ['Crescendo', 'Diminuendo', 'Pedal', 'Octave lines']
  const whole = [
    ...['Undo', 'Redo', 'Length: whole note', 'Length: half note'],
    ...['Length: quarter note', 'Length: eighth note', 'Length: 16th note'],
    ...['Length: 32nd note', 'Length: 64th note'],
    ...['Dot', 'Triplet'],
    ...['Sharpen', 'Flatten', 'Tie', 'Slur', ...spans, 'Marks'],
    ...['Voice 1', 'Voice 2', 'Add a measure after'],
    ...['Measure', 'Line', 'Transpose', 'Play in'],
  ]
  const marks = ['Slur', 'Marks', 'Voice 1', 'Voice 2']
  const always = [
    ...['Add a measure after', 'Measure', 'Line'],
    ...['Transpose', 'Play in'],
  ]
  const working = {
    Normal: whole,
    Notes: whole.filter((name) => !spans.includes(name)),
    Fingers: ['Undo', 'Redo', 'Tie', ...marks, ...always],
    Lyrics: ['Undo', 'Redo', ...marks, ...always],
    Chords: ['Undo', 'Redo', ...marks, ...always],
    Measures: [
      ...whole.slice(0, whole.indexOf('Length: 32nd note')),
      ...['Sharpen', 'Flatten', 'Slur', ...spans, 'Marks'],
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
    await press(page, 'Notes', 'Stack', 'C4', 'E4', 'G4')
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
    await edgeOf('.bar.under', 'top'),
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
  const held = page.locator('.fretboard .mark.now circle:not(.ring)')
  const dot = await held.boundingBox()
  assert.ok(dot && dot.x >= 0 && dot.x + dot.width <= 390)
  assert.deepEqual(errors, [])
})

test('“More” stays at the end of the editing bar, and lists what stands furthest along it, one tap away', async () => {
  const { page, errors } = await openApp(320)
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit')
  const more = page.getByRole('button', { name: 'More', exact: true })
  const list = page.getByRole('dialog', { name: 'More', exact: true })
  const before = await more.boundingBox()
  assert.ok(before && before.x + before.width <= 320)
  await page.locator('.bar.edit').evaluate((bar) => {
    bar.scrollLeft = 200
  })
  assert.deepEqual(await more.boundingBox(), before)
  for (const name of [
    ...['Measure', 'Marks', 'Octave lines'],
    ...['Transpose', 'Play in'],
  ]) {
    await more.tap()
    await assertUsable(page, 'More')
    await list.getByRole('button', { name, exact: true }).tap()
    await page.getByRole('dialog', { name, exact: true }).waitFor()
    assert.equal(await list.isVisible(), false)
    await press(page, 'Close')
  }
  await more.tap()
  await list.getByRole('button', { name: 'Add a measure' }).tap()
  assert.equal(await list.isVisible(), false)
  await page.getByText('Measure 1 of 17').waitFor()
  assert.deepEqual(errors, [])
})

test('in Measures the All key under the score selects every measure on both staves', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Measures', 'All')
  assert.equal(
    await page.locator('.status .mode-detail').textContent(),
    'measures 1 to 16 of 16 · both staves',
  )
  assert.deepEqual(errors, [])
})

test('in Measures the repeat signs and the endings have their keys under the score', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Measures')
  await press(page, 'Repeat signs')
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
      .evaluateAll((keys) =>
        keys.map((key) => key.ariaLabel ?? key.textContent),
      ),
    [
      'Previous verse',
      'Next verse',
      'Earlier',
      'Later',
      'As text',
      'Carry word on with a hyphen',
      'Previous note',
      'Next note',
    ],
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
    const { page, errors } = await openApp(320, 844, density)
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

test('on a phone the words on the keys under the score are each on one line', async () => {
  for (const width of [390, 360, 340]) {
    const { page, errors } = await openApp(width)
    await openSample(page, 'Ode to Joy')
    await press(page, 'Edit')
    for (const mode of ['Notes', 'Measures', 'Normal']) {
      await press(page, mode)
      const wrapped = await page
        .locator('.bar.under .tool > span')
        .evaluateAll((words) =>
          words.flatMap((word) => {
            const range = document.createRange()
            range.selectNodeContents(word)
            const tops = [...range.getClientRects()].map(({ top }) => top)
            return new Set(tops).size > 1 ? [word.textContent] : []
          }),
        )
      assert.deepEqual(wrapped, [], `${mode} at ${width}`)
      await assertUsable(page, `${mode} at ${width}`)
    }
    assert.deepEqual(errors, [])
  }
})

test('on a tablet what is said of copying and of playing names the button to tap', async () => {
  const { page, errors } = await openApp(768, 1024)
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Copy')
  await page.getByText('Copied 1 note. Next: “Paste”.').waitFor()
  await press(page, 'Play')
  await page.getByText('Playing. “Pause” stops it.').waitFor()
  assert.deepEqual(errors, [])
})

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

for (const [width, gap] of [
  [390, 4],
  [360, 4],
  [320, 2],
] as const) {
  test(`the count of what is left to check stands in the top bar's one row in Fingering's place, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width)
    await openSample(page, 'Ode to Joy')
    const without = await topBar(page)
    await page.goBack()
    await page.locator('input[type=file]').setInputFiles(FOUR_TO_CHECK)
    const count = page.locator('.bar.top .to-check')
    await count.waitFor()
    await page.locator('.systems svg').first().waitFor()
    const places = await topBar(page)
    assert.deepEqual(
      places.toSorted((one, other) => one.left - other.left),
      without,
    )
    for (const [index, { right }] of without.slice(0, -1).entries()) {
      const next = without[index + 1]?.left ?? 0
      assert.ok(next - right >= gap - 0.5, `${next - right} after ${index}`)
    }
    assert.equal(
      await page.locator('.bar.top').getByText('Fingering').isVisible(),
      false,
    )
    await assertUsable(page, 'To check')
    assert.deepEqual(errors, [])
  })
}

test('with something to check the top bar holds every control, and no tag covers the number of a line’s first measure, at every width from 320 up', async () => {
  for (const isTouch of [true, false]) {
    const context = await newContext({
      viewport: { width: 1280, height: 800 },
      hasTouch: isTouch,
      isMobile: isTouch,
    })
    const page = await context.newPage()
    await page.goto(address)
    await page.locator('input[type=file]').setInputFiles(FOUR_TO_CHECK)
    await page.locator('.bar.top .to-check').waitFor()
    await page.locator('.overlay .check-mark').first().waitFor()
    const overflowing: number[] = []
    // Every 20 pixels, and right past each width where the bar changes.
    const widths = Array.from({ length: 49 }, (_, step) => 320 + 20 * step)
    for (const width of [...widths, 336, 382, 521, 661, 801, 1271]) {
      await page.setViewportSize({ width, height: 800 })
      // The bar is fitted in the frame after its new width is seen.
      const isWhole = await page.locator('.bar.top').evaluate(async (bar) => {
        for (let frame = 0; frame < 3; frame += 1) {
          await new Promise(requestAnimationFrame)
        }
        return bar.scrollWidth <= bar.clientWidth
      })
      if (!isWhole) overflowing.push(width)
    }
    assert.deepEqual(overflowing, [], isTouch ? 'a finger' : 'a mouse')

    // Its second line starts with a measure to check here, the fourth.
    await page.setViewportSize({ width: 540, height: 800 })
    const number = page.locator('.systems text').getByText('4', { exact: true })
    const tag = page.locator('.overlay .check-tag', { hasText: 'long' })
    await number.waitFor()
    await page.waitForFunction(
      () => document.querySelectorAll('.systems svg').length === 2,
    )
    const [printed, over] = await Promise.all([
      number.boundingBox(),
      tag.boundingBox(),
    ])
    assert.ok(printed && over)
    assert.ok(over.x >= printed.x + printed.width, 'the tag is past the number')
  }
})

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

test(
  'lyrics move from note to note with a keyboard that names no key',
  chromiumOnly(
    'Only Chromium lets a test type as a keyboard that composes a word',
  ),
  async () => {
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
  },
)

// What has the keyboard: a text box by its name, or the tag of anything
// else.
function focused(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const active = document.activeElement
    return active?.getAttribute('aria-label') ?? active?.tagName ?? null
  })
}

test('the keys under the score carry a word on, change the verse, and move a verse’s words, and the lyric box keeps the keyboard', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Lyrics')
  await page.keyboard.insertText('Joy')
  await press(page, 'Carry word on with a hyphen')
  assert.equal(await focused(page), 'Lyric, verse 1')
  await page.keyboard.insertText('ful')
  // A new verse starts under the first word of the one over it.
  await press(page, 'Next verse')
  assert.equal(await focused(page), 'Lyric, verse 2')
  await page.keyboard.insertText('Sing')
  await press(page, 'Previous verse', 'Later')
  assert.equal(await focused(page), 'Lyric, verse 1')
  await page.keyboard.press('Enter')
  const score = await savedScore(page, 'Ode to Joy')
  const events = score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events
  assert.deepEqual(
    events?.map(({ lyrics }) => lyrics),
    [
      [{ verse: 2, text: 'Sing' }],
      [{ verse: 1, text: 'Joy', hyphenAfter: true }],
      [{ verse: 1, text: 'ful' }],
      undefined,
    ],
  )
  assert.deepEqual(errors, [])
})

test('the verses are typed as text with a button for each mark, which leaves the keyboard up, and Keep puts them under the notes', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Lyrics', 'As text')
  assert.equal(await focused(page), 'Words as text')
  await page.keyboard.insertText('Joy')
  await press(page, 'Hyphen: next syllable')
  await page.keyboard.insertText('ful')
  await press(page, 'Underscore: hold a note')
  assert.equal(await focused(page), 'Words as text')
  await page.keyboard.insertText(' sing')
  assert.equal(await page.getByRole('textbox').inputValue(), 'Joy-ful_ sing')
  assert.deepEqual(await troubles(page), [])
  assert.deepEqual(await sliding(page), [])
  await press(page, 'Keep')
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events.map(
      ({ lyrics }) => lyrics,
    ),
    [
      [{ verse: 1, text: 'Joy', hyphenAfter: true }],
      [{ verse: 1, text: 'ful', heldOver: 1 }],
      undefined,
      [{ verse: 1, text: 'sing' }],
    ],
  )
  assert.deepEqual(errors, [])
})

test('on a tablet held upright every length is in sight on the editing bar in Notes, and the bar is not slid to choose one', async () => {
  const { page, errors } = await openApp(820, 1180)
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Notes')
  const bar = page.getByRole('toolbar', { name: 'Editing' })
  const lengths = bar.getByRole('button', { name: /^Length: / })
  assert.equal(await lengths.count(), 7)
  // The end of the row is under “More”.
  const more = await bar.getByRole('button', { name: 'More' }).boundingBox()
  assert.ok(more)
  for (const length of await lengths.all()) {
    const box = await length.boundingBox()
    assert.ok(box && box.x >= 0 && box.x + box.width <= more.x)
  }
  const whole = bar.getByRole('button', { name: 'Length: whole note' })
  await whole.tap()
  assert.equal(await whole.getAttribute('aria-pressed'), 'true')
  assert.equal(await bar.evaluate((row) => row.scrollLeft), 0)
  assert.deepEqual(errors, [])
})

for (const [width, height] of [
  [820, 1180],
  [1180, 820],
] as const) {
  test(`the status line has key hints once a key is pressed, and none for what is typed on the screen, on a tablet ${width} by ${height}`, async () => {
    const { page, errors } = await openApp(width, height)
    const hints = page.locator('.status .hint:visible')
    // The keys on the screen come up for a text box.
    await page.getByRole('searchbox').pressSequentially('Ode')
    await openSample(page, 'Ode to Joy')
    assert.equal(await hints.count(), 0)
    await press(page, 'Edit', 'Notes')
    assert.equal(await hints.count(), 0)
    await page.keyboard.press('ArrowRight')
    await hints.first().waitFor()
    assert.equal(await hints.first().innerText(), 'A to G a note')
    assert.deepEqual(errors, [])
  })
}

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

test('Options is whole on a phone’s screen, with nothing to slide, and “This score”, which has the sounds too, slides up and down alone', async () => {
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
    upAndDown: true,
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
