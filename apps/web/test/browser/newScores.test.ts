// The two ways to make another score of one: the whole of it again, and a
// part of it for an instrument.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  guitarStudy,
  odeToJoy,
  scoreToFile,
  setBend,
  setSlideIn,
  setSlideOut,
  setSound,
  type Score,
} from '@gakufu/core'
import type { Page } from 'playwright'
import {
  assertPageShown,
  linkTo,
  listed,
  minuetPages,
  minuetScore,
  openApp,
  openFrom,
  openLink,
} from './editorPage.ts'
import { openApp as openPhone, press } from './phonePage.ts'
import { savedScore, scoreDeleted, storedScore } from './savedScore.ts'

// All of a score but what tells it from its copy.
function unnamed({ id: _, title: __, ...music }: Score) {
  return music
}

function form(page: Page) {
  return page.getByRole('dialog', { name: 'Part as a new score' })
}

// What a list to choose from offers.
function choices(page: Page, field: string): Promise<string[]> {
  return form(page).getByLabel(field).getByRole('option').allTextContents()
}

// The pitches of a measure of a score's staff, as the library has it.
async function pitches(
  page: Page,
  title: string,
  measure: number,
): Promise<string[]> {
  const score = await savedScore(page, title)
  const events =
    score.parts[0]?.staves[0]?.measures[measure]?.voices[0]?.events ?? []
  return events.map(({ notes }) =>
    notes.map(({ step, octave }) => `${step}${octave}`).join(' '),
  )
}

// Resolves once the score of that title is open.
function titled(page: Page, title: string): Promise<void> {
  return page.locator('.heading h2').getByText(title).waitFor()
}

// Chooses a line of a score's menu in the library, after the line that holds
// it where one does.
async function chooseFor(page: Page, title: string, ...lines: string[]) {
  await page.getByRole('button', { name: `More for ${title}` }).click()
  for (const line of lines) {
    await page.getByRole('menuitem', { name: line }).click()
  }
}

test('a score duplicated in the library stands beside it, equal and apart, until Undo', async () => {
  const { page, errors } = await openApp()
  await chooseFor(page, 'Ode to Joy', 'Duplicate')
  const copy = page.getByRole('link', { name: /^Copy of Ode to Joy/ })
  await copy.waitFor()
  assert.equal(
    await page.locator('.library .rows .title').first().textContent(),
    'Copy of Ode to Joy',
  )
  const original = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    unnamed(await savedScore(page, 'Copy of Ode to Joy')),
    unnamed(original),
  )

  // A change to the copy leaves the score it is of.
  await copy.click()
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('e')
  await page.keyboard.press('Shift+K')
  const changed = await savedScore(page, 'Copy of Ode to Joy')
  assert.notDeepEqual(unnamed(changed), unnamed(original))
  assert.deepEqual(await savedScore(page, 'Ode to Joy'), original)

  await page.getByRole('link', { name: 'Back to the library' }).click()
  await chooseFor(page, 'Jingle Bells', 'Duplicate')
  const row = page.getByRole('listitem').filter({ hasText: 'Duplicated.' })
  await row.getByRole('button', { name: 'Undo' }).click()
  await scoreDeleted(page, 'Copy of Jingle Bells')
  await savedScore(page, 'Jingle Bells')
  assert.deepEqual(errors, [])
})

test('a duplicate keeps an imported sound by its name, and a guitar’s slides and bends', async () => {
  const { page, errors } = await openApp()
  const at = (event: number) => ({
    part: 0,
    staff: 0,
    measure: 0,
    voice: 0,
    event,
  })
  const bent = setBend(guitarStudy(), at(1), 0, { by: 2, released: true })
  const marked = setSlideOut(setSlideIn(bent, at(2), 0, 'up'), at(2), 0, 'down')
  const score = setSound(marked, 0, {
    font: 'abc-1',
    fontName: 'Tones',
    bank: 0,
    program: 24,
    name: 'Pluck',
  })
  await page.locator('input[type=file]').setInputFiles({
    name: 'study.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(score)),
  })
  // The library has an Options of its own until the score is open.
  await titled(page, 'Study in A minor')
  await openFrom(page, 'Options')
  await page.getByRole('button', { name: 'Duplicate' }).click()
  await titled(page, 'Copy of Study in A minor')
  const copy = await savedScore(page, 'Copy of Study in A minor')
  assert.deepEqual(unnamed(copy), unnamed(score))
  assert.deepEqual(errors, [])
})

test('a copy made from the open score opens, with the pages the score was read from', async () => {
  const { page, errors } = await openApp()
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await assertPageShown(page)
  const title = await page.locator('.score-name h1').innerText()
  await openFrom(page, 'Options')
  await page.getByRole('button', { name: 'Duplicate' }).click()
  await titled(page, `Copy of ${title}`)
  await assertPageShown(page)
  assert.deepEqual(
    unnamed(await savedScore(page, `Copy of ${title}`)),
    unnamed(await savedScore(page, title)),
  )
  assert.deepEqual(errors, [])
})

test('a new score whose place in the library’s list the browser refuses to store leaves nothing behind', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...record) {
      const request = put.apply(this, record)
      if (this.name === 'listed') this.transaction.abort()
      return request
    }
  })
  const refusal = page.getByText('The browser refused to store the score.')
  await chooseFor(page, 'Ode to Joy', 'Duplicate')
  await refusal.waitFor()
  await chooseFor(page, 'Ode to Joy', 'Turn into…', 'Part as a new score')
  await form(page).getByLabel('Instrument').selectOption('Recorder')
  await form(page).getByRole('button', { name: 'Make a score' }).click()
  await form(page).getByText('The browser refused').waitFor()
  for (const title of ['Copy of Ode to Joy', 'Ode to Joy (recorder)']) {
    await assert.rejects(storedScore(page, title), /No saved score/)
  }
  assert.deepEqual(errors, [])
})

test('both are in Find, and a score from a link is to be kept before either', async () => {
  const { page, errors } = await openLink(linkTo(odeToJoy()))
  await page.locator('.systems svg').first().waitFor()
  for (const command of ['Duplicate', 'Part as a new score']) {
    await page.keyboard.press('Control+k')
    await page.getByRole('combobox').fill(command)
    assert.equal((await listed(page))[0]?.startsWith(command), true)
    await page.keyboard.press('Enter')
    await page.getByText('Viewing. Keep the score to edit.').waitFor()
    await page.keyboard.press('Escape')
  }
  assert.equal(await form(page).isVisible(), false)
  assert.deepEqual(errors, [])
})

test('a piano score that can’t be changed whole is asked what a recorder takes of it, and is left as it was', async () => {
  const { page, errors } = await openApp()
  await chooseFor(page, 'Ode to Joy', 'Turn into…', 'Change to recorder')
  const before = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(await choices(page, 'Take'), ['Right hand', 'Left hand'])
  assert.deepEqual(await choices(page, 'Pitch'), [
    'Octave up',
    'As written, 1 out of range',
    'In F major',
  ])
  await form(page).getByText('Left out: left hand.').waitFor()
  await form(page).getByLabel('Pitch').selectOption('As written')
  await form(page).getByRole('button', { name: 'Make a score' }).click()
  await titled(page, 'Ode to Joy (recorder)')
  assert.deepEqual(await pitches(page, 'Ode to Joy (recorder)', 0), [
    'E5',
    'E5',
    'F5',
    'G5',
  ])
  // The note that still doesn't fit is an issue.
  await page.getByRole('button', { name: '1 issue' }).click()
  await page.getByText('1 note too low for the recorder.').waitFor()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  assert.deepEqual(await savedScore(page, 'Ode to Joy'), before)
  assert.deepEqual(errors, [])
})

test('a pitch chosen in the form goes back to the best once another answer is changed', async () => {
  const { page, errors } = await openApp()
  await chooseFor(page, 'Ode to Joy', 'Turn into…', 'Change to recorder')
  const pitch = form(page).getByLabel('Pitch')
  const best = await pitch.inputValue()
  for (const [field, answer, bestThen] of [
    ['Take', 'Left hand', '2 octaves up'],
    ['Of a chord', 'Lowest note', '3 octaves up'],
  ] as const) {
    await pitch.selectOption('As written')
    await form(page).getByLabel(field).selectOption(answer)
    assert.equal(await pitch.inputValue(), bestThen)
  }
  await form(page).getByLabel('Take').selectOption('Right hand')
  await pitch.selectOption('As written')
  await form(page).getByLabel('Instrument').selectOption('Guitar')
  await form(page).getByLabel('Instrument').selectOption('Recorder')
  assert.equal(await pitch.inputValue(), best)
  assert.deepEqual(errors, [])
})

test('the form opened from a row by the keyboard stands at the row, and Escape goes back to its button', async () => {
  const { page, errors } = await openApp()
  const more = page.getByRole('button', { name: 'More for Ode to Joy' })
  await more.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Turn into…' }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Part as a new score' }).focus()
  await page.keyboard.press('Enter')
  await form(page).waitFor()
  const [button, box] = await Promise.all([
    more.boundingBox(),
    form(page).boundingBox(),
  ])
  assert.ok(button && box)
  const gap = Math.min(
    Math.abs(box.y - button.y - button.height),
    Math.abs(button.y - box.y - box.height),
  )
  assert.ok(gap < 10, `The form is ${gap} pixels from its row`)
  await page.keyboard.press('Escape')
  assert.equal(
    await more.evaluate((element) => element === document.activeElement),
    true,
  )
  assert.deepEqual(errors, [])
})

test('by touch, on a phone, the left hand of an open piano score becomes a recorder’s, with the lowest note of each chord', async () => {
  const { page, errors } = await openPhone()
  await page.getByRole('link', { name: /Ode to Joy/ }).tap()
  await page.locator('.systems svg').first().waitFor()
  await press(page, 'Options', 'Turn into…', 'Part as a new score')
  await form(page).getByLabel('Take').selectOption('Left hand')
  await form(page).getByLabel('Of a chord').selectOption('Lowest note')
  await form(page).getByText('Left out: right hand, chord notes.').waitFor()
  assert.deepEqual((await choices(page, 'Pitch'))[0], '3 octaves up')
  // All of the form is on the screen, and each control as high as a finger.
  const box = await form(page).boundingBox()
  assert.ok(box && box.x >= 0 && box.x + box.width <= 390)
  assert.ok(box.y >= 0 && box.y + box.height <= 844)
  for (const control of await form(page).locator('select, button').all()) {
    const size = await control.boundingBox()
    assert.ok(size && size.height >= 44)
  }
  await press(page, 'Make a score')
  await titled(page, 'Ode to Joy (recorder)')
  assert.deepEqual(await pitches(page, 'Ode to Joy (recorder)', 0), ['C6'])
  assert.deepEqual(errors, [])
})
