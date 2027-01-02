// On a phone: the bars, the keys under the score, and typing words.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newScore as emptyScore, scoreToFile, writeEvents } from '@gakufu/core'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Locator, Page } from 'playwright'
import type { Command } from '../../src/command.ts'
import { COMMANDS } from '../../src/commands.ts'
import { asTool, isOffered } from '../../src/lookup.ts'
import { address, newContext } from './app.ts'
import { FOUR_ISSUES } from './fourIssues.ts'
import { openSample as openByClick, unfold } from './editorPage.ts'
import { savedScore } from './savedScore.ts'
import {
  UPRIGHT,
  assertUsable,
  fingerOn,
  notehead,
  openApp,
  openSample,
  change,
  keepCircle,
  modeNow,
  press,
  selectedCount,
  slides,
  sliding,
  stored,
  troubles,
} from './phonePage.ts'

// The names of a kit's buttons, in their places.
function namesIn(bar: Locator): Promise<(string | null)[]> {
  return bar
    .getByRole('button')
    .evaluateAll((all) =>
      all.map((one) => one.getAttribute('aria-label') ?? one.textContent),
    )
}

const LENGTHS = [
  ...['Length: half note', 'Length: quarter note'],
  ...['Length: eighth note', 'Length: 16th note', 'Dot'],
]

for (const [width, height] of [...UPRIGHT, [320, 568]] as const) {
  test(`a note tapped offers “From here”, “Repeat”, “Copy”, and “Change”, which puts the fourteen that change it in their place, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await openSample(page, 'Ode to Joy')
    const { x, y } = await notehead(page, 2)
    await page.touchscreen.tap(x, y)
    const touched = page.getByRole('toolbar', { name: 'What was touched' })
    assert.deepEqual(await namesIn(touched), [
      ...['From here', 'Repeat', 'Copy', 'Change'],
    ])
    await assertUsable(page, 'A note tapped')
    await press(page, 'From here')
    await page.getByRole('button', { name: 'Pause' }).tap()

    await press(page, 'Change')
    const kit = page.getByRole('toolbar', { name: 'Changing the score' })
    assert.deepEqual(await namesIn(kit), [
      ...LENGTHS,
      ...['From here', 'More to put on or do'],
      ...['Up a step', 'Down a step', 'Sharpen', 'Flatten'],
      ...['Delete', 'Copy', 'Done'],
    ])
    // Besides those there are the way back, Undo, Redo, Full screen, and
    // Options.
    assert.equal(
      await page.locator(':is(button, a, input):visible').count(),
      19,
    )
    await assertUsable(page, 'The kit for a note')
    await press(page, 'Up a step')
    assert.deepEqual((await stored(page, 'Ode to Joy'))[2], 'G4 quarter')
    await press(page, 'Done')
    assert.equal(await modeNow(page), 'view')
    assert.equal(await touched.count(), 0)
    await page.getByRole('toolbar', { name: 'Score' }).waitFor()
    assert.deepEqual(errors, [])
  })
}

test('“+” says what it is, has only what the kit’s mode offers under plain names, does it and closes, and searches every command for the rest', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await change(page)
  const sheet = page.getByRole('dialog', { name: 'More' })
  const more = page.getByRole('button', { name: 'More to put on or do' })
  await more.tap()
  // It comes clear at its full size, so that it is measured as it opens.
  const opening = await sheet.evaluate((element) =>
    element.getAnimations().map((motion) => ({
      name: motion instanceof CSSAnimation && motion.animationName,
      takes: motion.effect?.getComputedTiming().endTime,
    })),
  )
  assert.deepEqual(opening, [{ name: 'come-clear', takes: 110 }])
  await assertUsable(page, 'What “+” has')
  assert.deepEqual(await sheet.getByRole('heading').allTextContents(), [
    'More',
    'Add',
    'Change',
    'The whole score',
  ])
  // What few use is left to the search.
  assert.equal(await sheet.getByRole('button', { name: 'Voice 2' }).count(), 0)
  // “Close”, a finger that draws it down, and a tap beside it each close it
  // and do nothing to the music.
  await sheet.getByRole('button', { name: 'Close' }).tap()
  assert.equal(await sheet.count(), 0)
  await more.tap()
  const top = await sheet.boundingBox()
  assert.ok(top)
  const finger = await fingerOn(page)
  await finger.down({ x: 195, y: top.y + 24 })
  await finger.by(0, 40)
  await finger.up()
  // Let go too soon, it is where it was.
  assert.deepEqual(await sheet.boundingBox(), top)
  await finger.down({ x: 195, y: top.y + 24 })
  await finger.by(0, 90)
  await finger.up()
  assert.equal(await sheet.count(), 0)
  await more.tap()
  await page.locator('.heading').tap()
  assert.equal(await sheet.count(), 0)
  await press(page, 'Down a step')
  assert.deepEqual((await stored(page, 'Ode to Joy'))[0], 'D4 quarter')

  await more.tap()
  await sheet.getByRole('button', { name: 'Marks' }).tap()
  await page.getByRole('dialog', { name: 'Marks' }).waitFor()
  assert.equal(await sheet.count(), 0)
  await press(page, 'Close')

  await change(page, 'Word')
  await more.tap()
  assert.equal(await sheet.getByRole('button', { name: 'Tie' }).count(), 0)
  await press(page, 'Search')
  await page.getByRole('combobox', { name: 'Find' }).fill('later')
  await page.getByRole('option', { name: /note later/ }).waitFor()
  assert.deepEqual(errors, [])
})

for (const letters of ['usual', 'large']) {
  test(`on a phone on its side “More” is in the room there is, and its “Close” stays there and in reach as the rest is scrolled, with ${letters} letters`, async () => {
    const { page, errors } = await openApp(844, 390, 'on')
    await openSample(page, 'Ode to Joy')
    if (letters === 'large') {
      await page.addStyleTag({
        content: ':root:root { font-size: 175% !important }',
      })
    }
    const { x, y } = await notehead(page, 1)
    await page.touchscreen.tap(x, y)
    await press(page, 'Change')
    await page.getByRole('menu').getByLabel('More', { exact: true }).tap()
    const sheet = page.getByRole('dialog', { name: 'More' })
    const close = sheet.getByRole('button', { name: 'Close' })
    const stood = await close.boundingBox()
    assert.ok(stood)
    assert.ok(((await sheet.boundingBox())?.y ?? 0) >= 6)
    await sheet.getByRole('button', { name: 'Search' }).scrollIntoViewIfNeeded()
    assert.deepEqual(await close.boundingBox(), stood)
    // All of it, out to the edge where the round buttons are.
    await page.touchscreen.tap(
      stood.x + stood.width - 3,
      stood.y + stood.height / 2,
    )
    await sheet.waitFor({ state: 'detached' })
    assert.equal(await page.locator('.popover:popover-open').count(), 0)
    assert.deepEqual(errors, [])
  })
}

for (const [width, height] of UPRIGHT) {
  test(`what opens from “+” takes its place, and its first tap does what it says, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await openSample(page, 'Ode to Joy')
    await change(page, 'Transpose')
    await page
      .getByRole('dialog', { name: 'More' })
      .waitFor({ state: 'detached' })
    await press(page, 'Up a tone')
    assert.equal((await stored(page, 'Ode to Joy'))[0], 'F4 quarter')
    await press(page, 'Close')
    await change(page, 'Play in')
    await page.getByText('Only to count in').tap()
    assert.equal(await page.getByLabel('Only to count in').isChecked(), true)
    assert.deepEqual(errors, [])
  })
}

test('a passage is fingered from the keys under the score, as notes are written from them', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await change(page, 'Finger')
  await press(page, 'Finger 3', 'Finger 3', 'Finger 4', 'Finger 5')
  await press(page, 'Previous note')
  await change(page, 'Remove fingers')
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events.map(
      ({ notes }) => notes[0]?.finger,
    ),
    [3, 3, 4, undefined],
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
    await change(page, 'Finger')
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

test('what a finger is told lies over the foot of the page, which does not move for it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await change(page)
  const at = await musicTop(page)
  const room = await page.locator('.sheet').boundingBox()
  await press(page, 'Length: half note')
  await page.locator('.saying').getByRole('status').waitFor()
  assert.equal(await musicTop(page), at)
  assert.deepEqual(await page.locator('.sheet').boundingBox(), room)
  await assertUsable(page, 'A notice')
  assert.deepEqual(errors, [])
})

test('a string at a fret is pressed on the neck with a finger, and what is selected is in sight there', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Study in A minor')
  await press(page, 'Fingering')
  await change(page)
  // The panel ends where the keys start, so all of it can be scrolled to.
  const edgeOf = (selector: string, edge: 'top' | 'bottom') =>
    page
      .locator(selector)
      .evaluate((box, side) => box.getBoundingClientRect()[side], edge)
  assert.equal(
    await edgeOf('.side', 'bottom'),
    await edgeOf('.under-score', 'top'),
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
  const [first, second] = [await notehead(page, 0), await notehead(page, 2)]
  await page.touchscreen.tap(second.x, second.y)
  const farUp = place('String 4, fret 12')
  await farUp.scrollIntoViewIfNeeded()
  await farUp.tap()
  const moved = page.getByRole('img', { name: 'string 4 fret 12' })
  await moved.waitFor()
  await page.touchscreen.tap(first.x, first.y)
  await moved.waitFor({ state: 'detached' })
  await page.locator('.neck-slide').evaluate((neck) => {
    neck.scrollLeft = 0
  })
  await page.touchscreen.tap(second.x, second.y)
  await moved.waitFor()
  const held = page.locator('.fretboard .mark.now circle:not(.ring)')
  const dot = await held.boundingBox()
  assert.ok(dot && dot.x >= 0 && dot.x + dot.width <= 390)
  assert.deepEqual(errors, [])
})

for (const [width, height] of UPRIGHT) {
  test(`a measure tapped twice is changed whole, with its own kit, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await openSample(page, 'Ode to Joy')
    const { x, y } = await notehead(page, 0)
    await page.touchscreen.tap(x, y)
    await page.touchscreen.tap(x, y)
    await press(page, 'Change the measure')
    const kit = page.getByRole('toolbar', { name: 'Changing the score' })
    assert.deepEqual(await namesIn(kit), [
      ...['Add', 'Delete', 'Copy', 'Paste', 'Repeat signs'],
      ...['Measure', 'Both staves', 'More to put on or do', 'Done'],
    ])
    await assertUsable(page, 'The kit for a measure')
    await press(page, 'Repeat signs', 'Both staves', 'Copy')
    await page.getByText('Copied 1 measure').waitFor()
    const { measures } = await savedScore(page, 'Ode to Joy')
    assert.deepEqual(
      [measures[0]?.repeatStart, measures[0]?.repeatEnd],
      [true, true],
    )
    assert.deepEqual(errors, [])
  })
}
test('while words are typed, the keys under the score move the box and change no note', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await change(page, 'Word')
  const kit = page.getByRole('toolbar', { name: 'Changing the score' })
  assert.deepEqual(await namesIn(kit), [
    ...['Previous note', 'Next note', 'Carry word on with a hyphen'],
    ...['Space', 'More to put on or do', 'Done'],
  ])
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

test('on the narrowest phones nothing slides sideways, and the keys are as wide as a finger', async () => {
  const { page, errors } = await openApp(320)
  assert.deepEqual(await sliding(page), [])
  await openSample(page, 'Study in A minor')
  assert.deepEqual(await sliding(page), [])
  await change(page)
  await assertUsable(page, 'A note')
  for (const what of ['Piano keys', 'Finger', 'Whole measure', 'Word']) {
    await change(page, what)
    await assertUsable(page, what)
  }
  assert.deepEqual(errors, [])
})

test('on a tablet what is said of copying has the button to tap beside it', async () => {
  const { page, errors } = await openApp(768, 1024)
  await openSample(page, 'Ode to Joy')
  await change(page)
  await press(page, 'Copy')
  const said = page.locator('.saying', { hasText: 'Copied 1 note.' })
  await said.getByRole('button', { name: 'Paste', exact: true }).waitFor()
  assert.deepEqual(errors, [])
})

// Opens a piano score whose first notes have a word, a chord symbol, and a
// finger, one each.
async function openWritten(page: Page): Promise<void> {
  const quarter = (octave: number, finger?: 3) => ({
    duration: { base: 'quarter' as const, dots: 0 as const },
    notes: [
      {
        step: 'C' as const,
        alter: 0 as const,
        octave,
        ...(finger && { finger }),
      },
    ],
  })
  const { score } = writeEvents(
    emptyScore({
      id: 'written',
      title: 'Written',
      instrument: 'piano',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 2,
    }),
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    [
      { ...quarter(5), lyrics: [{ verse: 1, text: 'Joy' }] },
      { ...quarter(5), chordSymbol: 'Am7' },
      quarter(5, 3),
      quarter(4),
    ],
  )
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'Written.gakufu',
      mimeType: 'application/json',
      buffer: Buffer.from(scoreToFile(score)),
    })
  await page.locator('.systems svg').first().waitFor()
}

for (const [width, height] of UPRIGHT) {
  test(`a word, a chord name, and a finger are each touched and changed where they stand, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await openWritten(page)
    const music = page.locator('.systems')
    const tapOn = (text: string) =>
      music.getByText(text, { exact: true }).tap({ force: true })
    for (const [text, what, mode] of [
      ['Joy', 'Change the word', 'lyrics'],
      ['Am7', 'Change the chord', 'chords'],
      ['3', 'Change the finger', 'fingers'],
    ] as const) {
      await tapOn(text)
      await press(page, what)
      assert.equal(await modeNow(page), mode)
      await assertUsable(page, what)
      await press(page, 'Done')
    }
    // While one is changed, a tap on another goes on to that one.
    await tapOn('3')
    await press(page, 'Change the finger', 'Finger 4')
    await tapOn('Joy')
    await page.getByRole('textbox', { name: 'Lyric, verse 1' }).fill('Sing')
    await tapOn('Am7')
    await page.getByRole('textbox', { name: 'Chord symbol' }).fill('Dm')
    await press(page, 'Done')
    const events = (await savedScore(page, 'Written')).parts[0]?.staves[0]
      ?.measures[0]?.voices[0]?.events
    assert.equal(events?.[0]?.lyrics?.[0]?.text, 'Sing')
    assert.equal(events?.[1]?.chordSymbol, 'Dm')
    assert.equal(events?.[2]?.notes[0]?.finger, 4)
    assert.deepEqual(errors, [])
  })
}

test('“Word” opens the box for one word at a note that has one, and its verse as text at one that has none', async () => {
  const { page, errors } = await openApp()
  await openWritten(page)
  const box = page.getByRole('textbox', { name: 'Lyric, verse 1' })
  await change(page)
  await press(page, 'More to put on or do', 'Word')
  assert.equal(await box.inputValue(), 'Joy')
  const { x, y } = await notehead(page, 1)
  await page.touchscreen.tap(x, y)
  await press(page, 'More to put on or do', 'Word')
  const text = page.getByRole('textbox', { name: 'Words as text' })
  assert.equal(await text.inputValue(), 'Joy')
  assert.deepEqual(errors, [])
})

for (const [width, height] of UPRIGHT) {
  test(`from the kit of a word, a chord name, a finger, or a measure a tap on a note’s head goes to the note’s, and from the piano’s it does not, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await openWritten(page)
    const third = await notehead(page, 2)
    for (const [what, mode] of [
      ['Word', 'lyrics'],
      ['Chord name', 'chords'],
      ['Finger', 'fingers'],
      ['Whole measure', 'measures'],
    ] as const) {
      await change(page, what)
      assert.equal(await modeNow(page), mode)
      await page.touchscreen.tap(third.x, third.y)
      assert.equal(await modeNow(page), 'normal')
      assert.equal(await selectedCount(page), 1)
    }
    // A tap on the staff clear of a head stays, to go on to another note.
    await change(page, 'Finger')
    const first = await notehead(page, 0)
    await page.touchscreen.tap(first.x, first.y + 40)
    assert.equal(await modeNow(page), 'fingers')
    await change(page, 'Piano keys')
    await page.touchscreen.tap(third.x, third.y)
    assert.equal(await modeNow(page), 'notes')
    assert.deepEqual(errors, [])
  })
}

test('what was changed is heard from the note’s kit in one tap and stopped there, and a kit opens with nothing playing', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const kit = page.getByRole('toolbar', { name: 'Changing the score' })
  const pause = kit.getByRole('button', { name: 'Pause' })
  const line = page.locator('.playhead')
  const { x, y } = await notehead(page, 2)
  await page.touchscreen.tap(x, y)
  await press(page, 'From here')
  await line.waitFor()
  await press(page, 'Change')
  await line.waitFor({ state: 'hidden' })
  await press(page, 'Up a step', 'From here')
  await pause.waitFor()
  await line.waitFor()
  const at = await line.boundingBox()
  assert.ok(at && at.x > x - 20, 'from the note, not from the start')
  await pause.tap()
  await line.waitFor({ state: 'hidden' })
  await press(page, 'From here')
  await line.waitFor()
  await change(page, 'Finger')
  await line.waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
})

// The commands on some buttons, by what each says of itself, which begins
// with what its command is called. Why one is dimmed, which it says after
// that, is left out.
function commandsOn(buttons: Locator): Promise<string[]> {
  return buttons.evaluateAll((all) =>
    all.map(
      (one) =>
        (one.getAttribute('aria-description') ?? '').split('. ')[0] ?? '',
    ),
  )
}

for (const [instrument, title] of [
  ['piano', 'Ode to Joy'],
  ['guitar', 'Study in A minor'],
] as const) {
  test(`each kit and its “+” have the buttons the table of commands places there, on a ${instrument}`, async () => {
    const { page, errors } = await openApp()
    await openSample(page, title)
    const plus = page.getByRole('dialog', { name: 'More' })
    // What opens something else is no command, but Play in.
    const own = 'button:not([popovertarget]):not([aria-expanded])'
    const inPlus =
      'button:not([popovertarget], header > *), [popovertarget=play-in]'
    for (const [mode, what] of [
      ['normal', undefined],
      ['notes', 'Piano keys'],
      ['fingers', 'Finger'],
      ['lyrics', 'Word'],
      ['chords', 'Chord name'],
      ['measures', 'Whole measure'],
    ] as const) {
      await change(page, what)
      const offered = COMMANDS.filter((command) =>
        isOffered(asTool(command), { mode, instrument }),
      )
      const inKit = offered.filter(
        ({ id, kits }) => kits?.includes(mode) && !id?.startsWith('note-'),
      )
      const rest = offered.filter(
        (command) =>
          ['first', 'putOn', 'around', 'whole'].includes(command.touch ?? '') &&
          !command.kits?.includes(mode) &&
          command.id !== mode,
      )
      const named = (commands: Command[]) =>
        commands
          .filter(({ id }) => instrument === 'piano' || id !== 'staves')
          .map(({ title }) => title)
          .toSorted()
      // It goes on with the command's keys.
      const pressed = async (buttons: Locator) =>
        (await commandsOn(buttons))
          .map((hint) => hint.replace(/ \((?=[^(]*\)$).*$/, ''))
          .toSorted()
      // While notes are written, the piano's title has the kit's lengths.
      const inBar = page.locator(
        `[aria-label='Changing the score'] .cells ${own}, .window .lengths ${own}`,
      )
      assert.deepEqual(await pressed(inBar), named(inKit), mode)
      await press(page, 'More to put on or do')
      assert.deepEqual(
        (await pressed(plus.locator(inPlus))).filter((name) => name !== 'Find'),
        named(rest),
        `“+” in ${mode}`,
      )
      await assertUsable(page, `“+” in ${mode}`)
      await page.keyboard.press('Escape')
      await plus.waitFor({ state: 'detached' })
    }
    assert.deepEqual(errors, [])
  })
}

// Does what only the search in “+” has, by its name.
async function search(page: Page, title: string): Promise<void> {
  await change(page, 'Search')
  await page.getByRole('combobox', { name: 'Find' }).fill(title)
  await page.getByRole('option', { name: title, exact: true }).tap()
}

test('a second voice is written from the search in “+”, and a finger on the other side and no finger from “+”', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await search(page, 'Voice 2')
  await page.locator('.saying .offer').getByRole('button').tap()
  await search(page, 'Voice 2')
  await press(page, 'C4')
  await press(page, 'Done')
  const voices = (await savedScore(page, 'Ode to Joy')).parts[0]?.staves[0]
    ?.measures[0]?.voices
  assert.equal(voices?.[0]?.events[0]?.notes[0]?.step, 'E')
  assert.equal(voices?.[1]?.events[0]?.notes[0]?.step, 'C')

  const second = await notehead(page, 1)
  await page.touchscreen.tap(second.x, second.y)
  await press(page, 'Change')
  await change(page, 'Finger')
  await change(page, 'Other side')
  await press(page, 'Finger 2')
  // The next note is passed, and the one after it fingered.
  await change(page, 'No finger')
  await press(page, 'Finger 4')
  const { parts } = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    parts[0]?.staves[0]?.measures[0]?.voices[0]?.events.map(({ notes }) => [
      notes[0]?.finger,
      notes[0]?.fingerSide,
    ]),
    [
      [undefined, undefined],
      [2, 'below'],
      [undefined, undefined],
      [4, undefined],
    ],
  )
  assert.deepEqual(errors, [])
})

// Where the music is on the screen, from its top.
function musicTop(page: Page): Promise<number> {
  return page
    .locator('.systems')
    .evaluate((music) => music.getBoundingClientRect().top)
}

for (const [width, height] of [...UPRIGHT, [320, 568]] as const) {
  test(`while viewing a finger has its controls in one row, and a tap on the page puts them away, but for the way back and the button that brings the rest again, with the music where it was, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await openSample(page, 'Ode to Joy')
    const bar = page.getByRole('toolbar', { name: 'Score' })
    const controls = page.locator(':is(button, a, input):visible')
    const places = () =>
      controls.evaluateAll((all) =>
        all.map((one) => {
          const { left, top } = one.getBoundingClientRect()
          return [left, top]
        }),
      )
    const shown = await places()
    assert.deepEqual(await namesIn(page.locator('.bar.top')), [
      ...['Play', 'Fingering', 'Piano', 'Edit'],
      ...['Full screen', 'Options'],
    ])
    assert.equal(shown.length, 7)
    assert.equal(new Set(shown.map(([, top]) => top)).size, 1)
    await assertUsable(page, 'Viewing')

    const at = await musicTop(page)
    const line = await page.locator('.systems svg').first().elementHandle()
    // The title is on the page and is no music.
    await page.locator('.heading').tap()
    await bar.waitFor({ state: 'hidden' })
    const [back, , , , , toggle] = shown
    assert.deepEqual(await places(), [back, toggle])
    await page.getByRole('link', { name: 'Back to the library' }).waitFor()
    await page.getByRole('button', { name: 'Show the bars' }).waitFor()
    await assertUsable(page, 'The full screen')
    assert.equal(await musicTop(page), at)
    await page.touchscreen.tap(width / 2, height / 2)
    await bar.waitFor()
    assert.equal(await musicTop(page), at)
    // Nothing of the music was drawn anew for it.
    assert.ok(await line?.evaluate((drawing) => drawing.isConnected))
    assert.deepEqual(errors, [])
  })
}

test('with issues the bar for a finger has their count, which has the room of Fingering on a phone', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(FOUR_ISSUES)
  const bar = page.locator('.bar.top')
  await bar.getByRole('button', { name: '4 issues' }).waitFor()
  assert.equal(
    await bar.getByRole('button', { name: 'Fingering' }).isVisible(),
    false,
  )
  await assertUsable(page, 'With issues')
  await press(page, '4 issues')
  await page.getByRole('complementary', { name: 'Issues' }).waitFor()
  assert.deepEqual(errors, [])
})

test('a laptop with a touch screen has the bars of whichever was used last, with the music where it was', async () => {
  const context = await newContext({
    viewport: { width: 1440, height: 900 },
    hasTouch: true,
  })
  await keepCircle(context, 'off')
  const page = await context.newPage()
  await page.goto(address)
  await openByClick(page, 'Ode to Joy')
  const mouseTools = page.getByRole('group', { name: 'Edit and play' })
  const touchTools = page.getByRole('toolbar', { name: 'Score' })
  const by = async (pointer: 'touch' | 'mouse', y: number) => {
    const { x } = await notehead(page, 1)
    if (pointer === 'touch') await page.touchscreen.tap(x, y)
    else await page.mouse.click(x, y)
    await (pointer === 'touch' ? touchTools : mouseTools).waitFor()
    await (pointer === 'touch' ? mouseTools : touchTools).waitFor({
      state: 'hidden',
    })
  }
  const at = await musicTop(page)
  const { y } = await notehead(page, 1)
  for (const pointer of ['touch', 'mouse', 'touch', 'mouse'] as const) {
    await by(pointer, y)
    assert.ok(Math.abs((await musicTop(page)) - at) < 1, pointer)
  }
  // Scrolled down, it is held by scrolling back or on.
  await page.locator('.sheet').evaluate((sheet) => sheet.scrollTo(0, 120))
  const down = await musicTop(page)
  for (const pointer of ['touch', 'mouse'] as const) {
    await by(pointer, y - 120)
    assert.ok(Math.abs((await musicTop(page)) - down) < 1, pointer)
  }
})

test('with issues the top bar holds every control, and no tag covers the number of a line’s first measure, at every width from 320 up', async () => {
  const context = await newContext({ viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  await page.goto(address)
  await page.locator('input[type=file]').setInputFiles(FOUR_ISSUES)
  await page.locator('.bar.top .issue-count').waitFor()
  await page.locator('.overlay .issue-mark').first().waitFor()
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
  assert.deepEqual(overflowing, [])

  // Its second line starts with a measure that has an issue here, the fourth.
  await page.setViewportSize({ width: 540, height: 800 })
  const number = page.locator('.systems text').getByText('4', { exact: true })
  const tag = page.locator('.overlay .issue-tag', { hasText: 'long' })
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
})

test('words are typed under the last note of a line without the page sliding', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const last = await notehead(page, 3)
  await page.touchscreen.tap(last.x, last.y)
  await change(page, 'Word')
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
    await change(page, 'Word')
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

test('the keys under the score carry a word on and change the verse, and the lyric box keeps the keyboard', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await change(page, 'Word')
  await page.keyboard.insertText('Joy')
  await press(page, 'Carry word on with a hyphen')
  assert.equal(await focused(page), 'Lyric, verse 1')
  await page.keyboard.insertText('ful')
  // A new verse starts under the first word of the one over it.
  await change(page, 'Next verse')
  assert.equal(await focused(page), 'Lyric, verse 2')
  await page.keyboard.insertText('Sing')
  await change(page, 'Verse before')
  assert.equal(await focused(page), 'Lyric, verse 1')
  await page.keyboard.press('Enter')
  const score = await savedScore(page, 'Ode to Joy')
  const events = score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events
  assert.deepEqual(
    events?.map(({ lyrics }) => lyrics),
    [
      [
        { verse: 1, text: 'Joy', hyphenAfter: true },
        { verse: 2, text: 'Sing' },
      ],
      [{ verse: 1, text: 'ful' }],
      undefined,
      undefined,
    ],
  )
  assert.deepEqual(errors, [])
})

test('the verses are typed as text with a button for each mark, which leaves the keyboard up, and Keep puts them under the notes', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await change(page)
  // Two taps from the kit, and Keep.
  await press(page, 'More to put on or do', 'Word')
  assert.equal(await focused(page), 'Words as text')
  await page.keyboard.insertText('Joy')
  await press(page, 'Hyphen: next syllable')
  await page.keyboard.insertText('ful')
  await press(page, 'Underscore: hold a note')
  assert.equal(await focused(page), 'Words as text')
  await page.keyboard.insertText(' sing')
  await press(page, 'Space, same note')
  await page.keyboard.insertText('it')
  // A tap on a note, on a word that is drawn there too, finds its place in the
  // text and leaves what is typed.
  const { x, y } = await notehead(page, 1)
  await page.touchscreen.tap(x, y)
  await page
    .locator('.systems')
    .getByText('ful', { exact: true })
    .tap({ force: true })
  assert.equal(await page.getByRole('textbox').inputValue(), 'Joy-ful_ sing~it')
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
      [{ verse: 1, text: 'sing it' }],
    ],
  )
  assert.deepEqual(errors, [])
})

test(
  'Space under the score puts a space in the note’s words, with the keyboard left up, and the keyboard’s own goes on to the next note',
  chromiumOnly(
    'Only Chromium lets a test type as a keyboard that composes a word',
  ),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    await change(page, 'Word')
    const box = page.getByRole('textbox', { name: 'Lyric, verse 1' })
    // The word is still being made when the button is pressed, as an Android
    // keyboard has it.
    const session = await page.context().newCDPSession(page)
    await session.send('Input.imeSetComposition', {
      text: 'of',
      selectionStart: 2,
      selectionEnd: 2,
    })
    await press(page, 'Space')
    assert.equal(await focused(page), 'Lyric, verse 1')
    await page.keyboard.insertText('the')
    assert.equal(await box.inputValue(), 'of the')
    await page.keyboard.insertText(' ')
    assert.equal(await box.inputValue(), '')
    await page.keyboard.insertText('sea')
    await page.keyboard.press('Enter')
    const score = await savedScore(page, 'Ode to Joy')
    const events = score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events
    assert.deepEqual(
      events?.map(({ lyrics }) => lyrics?.[0]?.text),
      ['of the', 'sea', undefined, undefined],
    )
    assert.deepEqual(errors, [])
  },
)

for (const [width, height] of [
  [820, 1180],
  [1180, 820],
] as const) {
  test(`the status line has key hints once a key is pressed, and none for what is typed on the screen, on a tablet ${width} by ${height}`, async () => {
    const { page, errors } = await openApp(width, height)
    const hints = page.locator('.status .hint:visible')
    // The keys on the screen come up for a text box.
    await press(page, 'Search')
    await page.getByRole('searchbox').pressSequentially('Ode')
    await openSample(page, 'Ode to Joy')
    assert.equal(await hints.count(), 0)
    await change(page, 'Piano keys')
    assert.equal(await hints.count(), 0)
    await page.keyboard.press('ArrowRight')
    await hints.first().waitFor()
    assert.equal(await hints.first().innerText(), 'A to G a note')
    assert.deepEqual(errors, [])
  })
}

test('keys are named in Find once a key has been pressed, and not before', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Options', 'Find')
  const key = page
    .getByRole('option', { name: 'Undo' })
    .getByText('Ctrl+Z', { exact: false })
  assert.equal(await key.isVisible(), false)
  await page.keyboard.press('Escape')
  await page.keyboard.press('ArrowRight')
  await press(page, 'Options', 'Find')
  assert.equal(await key.isVisible(), true)
  assert.deepEqual(errors, [])
})

test('the colours stand in one row on the narrowest phone, each large enough for a finger', async () => {
  const { page, errors } = await openApp(320)
  await press(page, 'Options')
  await unfold(page, 'Colour and paper')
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

test('Options and “This score” are whole on a phone’s screen, with nothing to slide, and with the layout or the sounds unfolded “This score” slides up and down alone', async () => {
  const { page, errors } = await openApp()
  await press(page, 'Options')
  assert.deepEqual(await slides(page, 'options'), {
    sideways: false,
    upAndDown: false,
  })
  await press(page, 'Close')
  await openSample(page, 'Ode to Joy')
  await press(page, 'Options')
  assert.deepEqual(await slides(page, 'options'), {
    sideways: false,
    upAndDown: false,
  })
  for (const fold of ['Layout', 'Sound']) {
    const line = page.locator('#options summary').filter({ hasText: fold })
    await line.tap()
    assert.deepEqual(await slides(page, 'options'), {
      sideways: false,
      upAndDown: true,
    })
    await line.tap()
  }
  await page.getByRole('tab', { name: 'Gakufu' }).tap()
  assert.deepEqual(await slides(page, 'options'), {
    sideways: false,
    upAndDown: false,
  })
  assert.deepEqual(errors, [])
})

for (const [width, height] of [
  [844, 390],
  [667, 375],
  [568, 320],
] as const) {
  test(`on a screen ${width} by ${height} “This score” opens with all that is done with the score in sight, Export too, and the foot slides with it`, async () => {
    const { page, errors } = await openApp(width, height)
    await openSample(page, 'Ode to Joy')
    await press(page, 'Options')
    const last = page.getByRole('button', { name: 'Turn into…' })
    // How far its lower edge is from the panel's.
    const room = async () => {
      const [button, panel] = await Promise.all([
        last.boundingBox(),
        page.locator('#options').boundingBox(),
      ])
      assert.ok(button && panel)
      return panel.y + panel.height - (button.y + button.height)
    }
    assert.ok((await room()) >= 0, `${await room()} left`)
    await page
      .locator('#options footer button')
      .first()
      .scrollIntoViewIfNeeded()
    // The other part starts at its top, and this one does again.
    const top = () =>
      page
        .locator('#options > .popover-body')
        .evaluate((body) => body.scrollTop)
    assert.ok((await top()) > 0)
    await page.getByRole('tab', { name: 'Gakufu' }).tap()
    assert.equal(await top(), 0)
    await page.getByRole('tab', { name: 'This score' }).tap()
    assert.ok((await room()) >= 0)
    assert.deepEqual(errors, [])
  })
}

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
  await press(page, 'Options', 'Export…')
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
  // The panel is still open, for the next thing done with the score.
  await page.getByRole('tab', { name: 'This score' }).waitFor()
  assert.deepEqual(errors, [])
})
