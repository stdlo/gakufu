// A folder of pieces that were read from a book, brought in at once.

import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { odeToJoy } from '@gakufu/core'
import { tiedToPages, withUnsureOfPages } from '@gakufu/reader/pages'
import { pieceToFile } from '@gakufu/reader/pieceFile'
import type { Page } from 'playwright'
import { photosOf } from './bookPages.ts'
import { openApp, openFrom } from './editorPage.ts'

const LAYOUT = {
  pages: [
    {
      width: 100,
      height: 100,
      measures: [
        { measure: 0, left: 0, top: 0, right: 50, bottom: 50, confidence: 1 },
        { measure: 1, left: 50, top: 0, right: 99, bottom: 50, confidence: 0 },
      ],
    },
  ],
}

// Writes a piece whose second measure is in doubt.
async function writePiece(folder: string, number: number): Promise<void> {
  const [photo] = await photosOf([[]])
  assert.ok(photo)
  const title = `Book, No. ${number}`
  const score = { ...odeToJoy(), id: `piece ${number}`, title }
  const file = pieceToFile(withUnsureOfPages(tiedToPages(score), LAYOUT), {
    pages: [new Uint8Array(photo.buffer)],
    layout: LAYOUT,
  })
  await writeFile(join(folder, `${number} ${title}.gakufu`), file)
}

async function bookFolder(context: TestContext): Promise<string> {
  const made = await mkdtemp(join(tmpdir(), 'gakufu-folder-'))
  context.after(() => rm(made, { recursive: true }))
  const folder = join(made, 'Book')
  await mkdir(folder)
  return folder
}

async function bringIn(page: Page, folder: string): Promise<void> {
  await openFrom(page, 'Import')
  const choosing = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open a folder' }).click()
  await (await choosing).setFiles(folder)
}

const book = (page: Page) => page.locator('.book > details > summary')

test('a folder’s pieces come in as a book named for it, in their order, and once each when it is brought in again', async (context) => {
  const folder = await bookFolder(context)
  await writePiece(folder, 2)
  await writePiece(folder, 10)
  await writeFile(join(folder, 'notes.txt'), 'No piece.')
  const { page, errors } = await openApp()
  await bringIn(page, folder)
  await book(page).filter({ hasText: '2 pieces' }).waitFor()
  await writePiece(folder, 11)
  await writeFile(join(folder, '12.gakufu'), 'No piece either.')
  await bringIn(page, folder)
  await page
    .getByText('12.gakufu could not be opened. This is not a Gakufu file.')
    .waitFor()
  await page.keyboard.press('Escape')
  await book(page).filter({ hasText: '3 pieces' }).click()
  assert.deepEqual(
    await page.locator('.book .in-book .title').allTextContents(),
    ['No. 2', 'No. 10', 'No. 11'],
  )
  assert.deepEqual(errors, [])
})

test('a piece says how many issues it has until each is settled, and then that none is left', async (context) => {
  const folder = await bookFolder(context)
  await writePiece(folder, 1)
  const { page, errors } = await openApp()
  await bringIn(page, folder)
  const row = page.getByRole('link', { name: 'Book, No. 1' })
  await row.filter({ hasText: '1 issue' }).click()
  await page.getByRole('complementary', { name: 'Original pages' }).waitFor()
  await page.keyboard.press('e')
  await page.keyboard.press('F8')
  await page.keyboard.press('Enter')
  await page
    .getByRole('button', { name: '1 issue' })
    .waitFor({ state: 'detached' })
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await row.filter({ hasText: 'No issues left' }).waitFor()
  assert.deepEqual(errors, [])
})

test('a count of issues that the browser won’t keep leaves the piece’s row without one', async (context) => {
  const folder = await bookFolder(context)
  await writePiece(folder, 1)
  const { page, errors } = await openApp()
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'listed' && typeof value.issues === 'number') {
        document.documentElement.dataset.refused = value.id
        throw new DOMException('Refused', 'QuotaExceededError')
      }
      return put.call(this, value, key)
    }
  })
  await bringIn(page, folder)
  await page.locator('[data-refused="piece 1"]').waitFor()
  await page.getByRole('link', { name: 'Book, No. 1' }).waitFor()
  assert.equal(await page.getByText(/issue/).count(), 0)
  assert.deepEqual(errors, [])
})
