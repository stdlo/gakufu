// A second score made of one.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { odeToJoy, type Score } from '@gakufu/core'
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
import { savedScore, scoreDeleted } from './savedScore.ts'

// All of a score but what tells it from its copy.
function unnamed({ id: _, title: __, ...music }: Score) {
  return music
}

// Resolves once the score of that title is open.
function titled(page: Page, title: string): Promise<void> {
  return page.locator('.score-name h1').getByText(title).waitFor()
}

async function chooseFor(page: Page, title: string, item: string) {
  await page.getByRole('button', { name: `More for ${title}` }).click()
  await page.getByRole('menuitem', { name: item }).click()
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

test('a copy made from the open score opens, with the pages the score was read from', async () => {
  const { page, errors } = await openApp()
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await assertPageShown(page)
  const title = await page.locator('.score-name h1').innerText()
  await openFrom(page, 'This score')
  await page.getByRole('button', { name: 'Duplicate' }).click()
  await titled(page, `Copy of ${title}`)
  await assertPageShown(page)
  assert.deepEqual(
    unnamed(await savedScore(page, `Copy of ${title}`)),
    unnamed(await savedScore(page, title)),
  )
  assert.deepEqual(errors, [])
})

test('a score from a link is to be kept before it is duplicated from the command list', async () => {
  const { page, errors } = await openLink(linkTo(odeToJoy()))
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox').fill('Duplicate')
  assert.equal((await listed(page))[0]?.startsWith('Duplicate'), true)
  await page.keyboard.press('Enter')
  await page.getByText('Viewing. Keep the score to edit.').waitFor()
  assert.deepEqual(errors, [])
})
