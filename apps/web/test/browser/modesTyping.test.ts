// What is typed in a mode: the words under the notes, chord symbols,
// fingers, and the typed line.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { address, newContext } from './app.ts'
import { laidOut } from './laidOut.ts'
import { savedScore } from './savedScore.ts'
import {
  chooseInWindow,
  clickAfter,
  firstLine,
  firstVoice,
  focusedName,
  newRecorderScore,
  openApp,
  openFrom,
  openSample,
  openVersesAsText,
  pressInNote,
  versesBox,
} from './editorPage.ts'
import {
  LONG_SCORE,
  NO_WORDS,
  openTuneToSing,
  placesOnScreen,
  tuneToSing,
  wordsSaved,
} from './modesPage.ts'

test('the verses open as one text at the selected note, with the page where it was', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(LONG_SCORE)
  await page.locator('.systems svg').first().waitFor()
  await laidOut(page)
  await page.locator('.sheet').evaluate((sheet) => {
    sheet.scrollTop = sheet.scrollHeight / 2
  })
  await laidOut(page)
  for (const key of ['e', 'w']) await page.keyboard.press(key)
  const before = await placesOnScreen(page)
  await page.keyboard.press('Shift+Enter')
  await versesBox(page).waitFor()
  assert.deepEqual(await placesOnScreen(page), before)
  assert.deepEqual(errors, [])
})

test('a mode begins at the first whole line on the screen where the selected note was scrolled off it', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(LONG_SCORE)
  await page.locator('.systems svg').first().waitFor()
  await laidOut(page)
  await page.locator('.sheet').evaluate((sheet) => {
    sheet.scrollTop = sheet.scrollHeight / 2
  })
  await laidOut(page)
  await page.keyboard.press('e')
  const mark = await page.locator('.overlay .selected').boundingBox()
  const sheet = await page.locator('.sheet').boundingBox()
  assert.ok(mark && sheet)
  assert.ok(mark.y >= sheet.y)
  assert.ok(mark.y + mark.height <= sheet.y + sheet.height)
  assert.deepEqual(errors, [])
})

test('while viewing, the selected note has a band over its whole staff, a key that changes it says how to edit, and a mode’s key turns editing on', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const band = await page.locator('.overlay .selected').boundingBox()
  const lines = await page.locator('.systems .vf-stave').first().boundingBox()
  assert.ok(band && lines)
  assert.ok(band.y < lines.y)
  assert.ok(band.y + band.height > lines.y + lines.height)
  await page.keyboard.press('Backspace')
  await page.getByText('Viewing. E to edit.').waitFor()
  await page.keyboard.press('n')
  assert.equal(await page.locator('.status .mode').textContent(), 'Notes')
  assert.deepEqual(errors, [])
})

test('what was said of a key goes as the next one opens a panel', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', '&']) await page.keyboard.press(key)
  const said = page.getByText('& does nothing in Edit.')
  await said.waitFor()
  await page.keyboard.press('p')
  await page.locator('.window').waitFor()
  await said.waitFor({ state: 'detached' })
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

test('a line typed in Find says what Enter will do, does it, and Escape cancels one, each leaving the mode as it was', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Typed line')
  const mode = page.locator('.status .mode')
  await page.keyboard.press(':')
  const line = page.getByRole('combobox', { name: 'Find' })
  await line.waitFor()
  const says = page.locator('.find-line output')
  await page.keyboard.type('time 7')
  assert.equal(
    await says.textContent(),
    'After “time” comes one of 2/4, 3/4, 4/4, 5/4, 6/4, 2/2, 3/8, 6/8, 9/8, 12/8.',
  )
  await page.keyboard.press('Backspace')
  await page.keyboard.type('3/4')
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

test('the Find line completes as a shell does: Tab takes what fits best, the arrows choose, and Enter does it with no note moving', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const places = () =>
    page
      .locator('.systems .vf-notehead')
      .evaluateAll((heads) =>
        heads.map((head) => head.getBoundingClientRect().top),
      )
  const before = await places()
  await page.keyboard.press(':')
  const line = page.getByRole('combobox', { name: 'Find' })
  const offers = page.locator('.find-line [role=option]')
  const chosen = page.locator('.find-line [aria-selected=true] .title')
  // With nothing typed it shows a few things that it takes.
  assert.equal(await offers.first().locator('.title').textContent(), 'Staccato')

  await page.keyboard.type('stac')
  assert.equal(await chosen.textContent(), 'Staccato')
  await page.keyboard.press('Tab')
  assert.equal(await line.inputValue(), 'staccato')
  assert.deepEqual(await places(), before)
  await page.keyboard.press('Enter')
  const first = async () =>
    firstVoice(await savedScore(page, 'Ode to Joy'), 0)?.[0]
  assert.deepEqual((await first())?.articulations, ['staccato'])
  assert.deepEqual(await places(), before)

  // What was used is first now, and what asks takes its answer after its name.
  await page.keyboard.press(':')
  assert.equal(await offers.first().locator('.title').textContent(), 'Staccato')
  await page.keyboard.type('fing')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Tab')
  assert.equal(await line.inputValue(), 'finger ')
  await page.keyboard.type('3')
  await page.keyboard.press('Enter')
  assert.equal((await first())?.notes[0]?.finger, 3)
  assert.equal(await line.count(), 0)

  // Where the note is low on the page the line stands over the page's head.
  await page.keyboard.press('End')
  const low = await places()
  await page.keyboard.press(':')
  await page.keyboard.type('stac')
  const mark = await page.locator('.overlay .selected').boundingBox()
  const box = await page.locator('.find-line').boundingBox()
  assert.ok(mark && box && box.y + box.height <= mark.y)
  assert.deepEqual(await places(), low)
  assert.deepEqual(errors, [])
})

test('when the page cannot be drawn, it says so and the score is saved as it was left', async () => {
  const { page } = await openApp()
  await newRecorderScore(page, 'Stopped')
  await page.keyboard.press('g')
  // The browser itself fails while the Find line is drawn.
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
  // A plain arrow ends a selection that Shift made, and moves.
  await page.keyboard.press('ArrowRight')
  assert.deepEqual(await shown(), ['Edit'])
  await page.keyboard.press('Home')
  for (const key of ['v', 'l', 'l']) await page.keyboard.press(key)
  assert.deepEqual(await shown(), ['Select', '3 notes'])
  await page.mouse.click(fifth.x, fifth.y)
  assert.deepEqual(await shown(), ['Select', '5 notes'])
  await pressInNote(page, 'Select')
  assert.deepEqual(await shown(), ['Edit'])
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
  assert.equal(await mode.textContent(), 'Words')
  await page.keyboard.type('de')
  await page.keyboard.press('Escape')
  assert.equal(await mode.textContent(), 'Edit')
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

test('a syllable held in the verses’ text under no slur has its line drawn, and is held when the text is opened again', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await openVersesAsText(page)
  await page.keyboard.type('Oh my love_ is')
  await page.keyboard.press('Control+Enter')
  assert.equal(await page.locator('.systems .vf-extender').count(), 1)
  assert.equal(await page.locator('.systems .vf-slur').count(), 1)
  await page.keyboard.press('Shift+Enter')
  assert.equal(await versesBox(page).inputValue(), 'Oh my love_ is')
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

test('over the verses’ text Help opens at what its marks mean, and Escape then goes back to the text, and out of it with the words as they were', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await openVersesAsText(page)
  await page.keyboard.type('Ho-ly')
  const status = page.locator('.status')
  assert.equal(await status.locator('.mode').textContent(), 'Words · As text')
  assert.equal(
    await status.locator('.said').textContent(),
    'Ctrl+Enter keeps. Esc cancels.',
  )
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  const entry = page.locator('#help-words')
  await entry.waitFor()
  assert.match((await entry.textContent()) ?? '', /_ holds a word/)
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('#help').isVisible(), false)
  assert.equal(await versesBox(page).inputValue(), 'Ho-ly')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.verse-text').count(), 0)
  assert.equal(await status.locator('.mode').textContent(), 'Words')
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
  // A key of the box is done from Find too.
  await page.getByRole('button', { name: 'Find' }).click()
  await page.keyboard.type('Next verse')
  await page.keyboard.press('Enter')
  await page.getByRole('textbox', { name: 'Lyric, verse 2' }).waitFor()
  assert.deepEqual(errors, [])
})

test('under a lyric’s box a mouse has the hyphen, a space, the verses, and the words a note earlier or later, and a press leaves the box open', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await openVersesAsText(page)
  await page.keyboard.type('Ho-ly, ho-ly are you')
  await page.keyboard.press('Control+Enter')
  await page.locator('.systems .vf-notehead').nth(2).click({ force: true })
  const box = page.getByRole('textbox', { name: 'Lyric, verse 1' })
  const tools = page.getByRole('toolbar', { name: 'Words' })
  const tool = (name: string) => tools.getByRole('button', { name })
  assert.equal(await box.inputValue(), 'ho-')

  await tool('Words one note later').click()
  assert.equal(await box.inputValue(), '')
  assert.equal(await wordsSaved(page), 'Ho- ly, . | ho- ly are | . . you | .')
  await tool('Words one note earlier').click()
  assert.equal(await box.inputValue(), 'ho-')
  assert.equal(await wordsSaved(page), 'Ho- ly, ho- | ly are you | . . . | .')
  assert.equal(await focusedName(page), 'Lyric, verse 1')

  // A new verse is begun at its first note.
  await tool('Next verse').click()
  const second = page.getByRole('textbox', { name: 'Lyric, verse 2' })
  await second.waitFor()
  await page.keyboard.type('Glo')
  // The hyphen carries the word on, and the box goes to the next note.
  await tool('Carry word on with a hyphen').click()
  assert.equal(await second.inputValue(), '')
  assert.equal(await wordsSaved(page, 2), 'Glo- . . | . . . | . . . | .')
  // The space stays in the word, and the box at its note.
  await page.keyboard.type('ry')
  await tool('Space').click()
  await page.keyboard.type('to')
  assert.equal(await second.inputValue(), 'ry to')
  // The hyphen's button carries several words on as it does one, where its
  // key would be typed in them.
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  await tool('Carry word on with a hyphen').click()
  assert.equal(await second.inputValue(), '')
  await page.keyboard.press('Shift+Tab')
  assert.equal(await second.inputValue(), 'ry to-')
  await tool('Previous verse').click()
  await box.waitFor()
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
  await page.locator('.systems .vf-notehead').nth(1).click({ force: true })
  await page.keyboard.press('-')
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

test('Shift and Space put a space in the words of one note, in its box and in the verses’ text, and Space goes on, over several words that are there too', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await page.locator('.systems .vf-notehead').first().click({ force: true })
  await page.keyboard.press('w')
  const box = page.getByRole('textbox', { name: 'Lyric, verse 1' })
  await page.keyboard.type('of')
  await page.keyboard.press('Shift+Space')
  await page.keyboard.type('the deep')
  assert.equal(await box.inputValue(), 'deep')
  await page.keyboard.press('Shift+Tab')
  assert.equal(await box.inputValue(), 'of the')
  await page.keyboard.press('Space')
  assert.equal(await box.inputValue(), 'deep')
  // Over a word that was there a space goes after it.
  await page.keyboard.press('Shift+Space')
  await page.keyboard.type('blue ')
  assert.equal(await box.inputValue(), '')

  await page.keyboard.press('Shift+Enter')
  assert.equal(await versesBox(page).inputValue(), 'of~the deep~blue')
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' sea')
  await page.keyboard.press('Shift+Space')
  await page.keyboard.type('is')
  assert.equal(await versesBox(page).inputValue(), 'of~the deep~blue sea~is')
  await page.keyboard.press('Control+Enter')
  const score = await savedScore(page, 'Sung')
  assert.deepEqual(
    firstVoice(score, 0)?.map(({ lyrics }) => lyrics?.[0]?.text),
    ['of the', 'deep blue', 'sea is'],
  )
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
  await openFrom(page, 'Options')
  await page.getByRole('button', { name: 'Export…' }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save a copy' }).click(),
  ])
  assert.match(await readFile(await download.path(), 'utf8'), /"text":"Ho"/)
  // The first leaves the box of the note, and the second Options.
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.verse-text').count(), 0)

  await openVersesAsText(page)
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' ho-ly')
  assert.equal(await wordsSaved(page), 'Ho- ly ho- | ly . . | . . . | .')
  await page.keyboard.press('Escape')
  assert.equal(await wordsSaved(page), 'Ho- ly . | . . . | . . . | .')

  await page.keyboard.press('Shift+Enter')
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' Lord')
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

test('a library stored before syllables said how long they are held has each held along its slur when it is next opened', async () => {
  const context = await newContext()
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const tune = tuneToSing()
  const [part] = tune.parts
  const [staff] = part?.staves ?? []
  const [first, ...others] = staff?.measures ?? []
  const [start, slurred, last] = first?.voices[0]?.events ?? []
  assert.ok(part && first && start && slurred && last)
  const sung = { ...slurred, lyrics: [{ verse: 1, text: 'oh' }] }
  const measures = [{ ...first, voices: [{ events: [start, sung, last] }] }]
  const stored = {
    ...tune,
    schemaVersion: 2,
    parts: [{ ...part, staves: [{ measures: [...measures, ...others] }] }],
  }
  await page.addInitScript((score) => {
    const request = indexedDB.open('gakufu', 3)
    request.onupgradeneeded = () => {
      for (const name of ['scores', 'sources', 'reports']) {
        request.result.createObjectStore(name, { keyPath: 'id' })
      }
      const { id, title } = score
      request.transaction
        ?.objectStore('scores')
        .put({ id, title, updated: 1, score })
    }
    request.onsuccess = () => request.result.close()
  }, stored)
  await page.goto(address)
  await page.getByRole('link', { name: /Sung/ }).click()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await page.locator('.systems .vf-extender').count(), 1)
  const kept = await savedScore(page, 'Sung')
  assert.equal(kept.schemaVersion, 8)
  assert.deepEqual(firstVoice(kept, 0)?.[1]?.lyrics, [
    { verse: 1, text: 'oh', heldOver: 1 },
  ])
  assert.deepEqual(errors, [])
})

test('a chord looked up and put in while the words are typed as text keeps them first, and the score goes on', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await page.keyboard.press('p')
  await openVersesAsText(page)
  await page.keyboard.type('Ho-ly, ho-ly are you, dear Lord')
  await chooseInWindow(page, 'Look up a chord')
  await page.getByLabel('Name of the chord').fill('G')
  await page
    .locator('#look-up')
    .getByRole('combobox', { name: 'Instruments' })
    .selectOption('Recorder + Piano')
  await page
    .getByRole('button', { name: /^Insert/ })
    .first()
    .click()
  assert.equal(await page.locator('.verse-text').count(), 0)
  assert.equal(await page.locator('.systems svg').first().isVisible(), true)
  assert.match(await wordsSaved(page), /ly, ho- \| ly are you, \| \. \. dear/)
  assert.deepEqual(errors, [])
})
