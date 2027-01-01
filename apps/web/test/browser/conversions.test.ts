// A score made of a song or of a riff in it, and a song made of a score.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  button,
  chords,
  openApp,
  paste,
  row,
  sheet,
  toLibrary,
} from './songPage.ts'

test('a song makes a lead sheet with slashes for its strum, which says what it has not, and stays as it was', async () => {
  const { page, errors } = await openApp()
  await paste(page, 'Paper Kites\n\n[Verse]\nG      D\nPaper kites\n# softly')
  await button(page, 'Options').click()
  await page.getByText('Strum pattern', { exact: true }).click()
  await page.locator('.strum-choices > button').first().click()
  await button(page, 'Make sheet music').click()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await page.title(), 'Paper Kites · Gakufu')
  await page.getByText('left out or changed.').click()
  for (const told of ['Remarks', 'Which way each strum goes, down or up']) {
    await page.getByText(told).waitFor()
  }

  await page.getByRole('link', { name: 'Back to the library' }).click()
  for (const kind of ['Guitar · 2 measures', 'Song by The Attic']) {
    await page
      .getByRole('link', { name: /^Paper Kites/ })
      .getByText(kind)
      .waitFor()
  }
  assert.deepEqual(errors, [])
})

test('a riff makes a guitar score of its own', async () => {
  const { page, errors } = await openApp()
  await paste(page)
  await button(page, 'Options').click()
  await page.getByText('Make a score of a riff').click()
  await button(page, 'Intro').click()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await page.title(), 'Paper Kites: Intro · Gakufu')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await row(page, 'Paper Kites: Intro')
    .getByText('Guitar · 4 measures')
    .waitFor()
  assert.deepEqual(errors, [])
})

test('the words and the chord names of a score make a song, from its row and from its menu, and a score with neither is refused', async () => {
  const { page, errors } = await openApp()
  await paste(page, 'Paper Kites\n\n[Verse]\nG      D\nPaper kites')
  await toLibrary(page)
  const more = (title: string) =>
    page.getByRole('button', { name: `More for ${title}`, exact: true }).first()
  const choose = (name: string) => page.getByRole('menuitem', { name }).click()
  await more('Paper Kites').click()
  await choose('Make sheet music')
  await page.locator('.systems svg').first().waitFor()
  await button(page, 'Options').click()
  await button(page, 'Turn into…').click()
  await button(page, 'Make a song').click()
  await sheet(page).waitFor()
  assert.deepEqual(await chords(page), ['G', 'D'])
  assert.equal(await sheet(page).locator('.words').count(), 1)

  await toLibrary(page)
  await more('Ode to Joy').click()
  await choose('Turn into…')
  await choose('Make a song')
  await page.getByText('This score has no words and no chord names.').waitFor()
  assert.deepEqual(errors, [])
})
