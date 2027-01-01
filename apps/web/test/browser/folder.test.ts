// A folder of pieces that were read from a book, brought in at once.

import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { odeToJoy, setMeasureMeta } from '@gakufu/core'
import { tiedToPages, withUnsureOfPages } from '@gakufu/reader/pages'
import { pieceToFile } from '@gakufu/reader/pieceFile'
import { launchIn } from '@gakufu/test-browser'
import type { Page } from 'playwright'
import { address } from './app.ts'
import { photosOf } from './bookPages.ts'
import { openApp, openFrom } from './editorPage.ts'
import { storedScore } from './savedScore.ts'
import { trashOf } from './trash.ts'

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

// Writes a piece whose second measure is in doubt, and gives where it is. Its
// page has `padding` bytes after its picture, which nothing reads.
async function writePiece(
  folder: string,
  number: number,
  padding = 0,
  written = odeToJoy(),
): Promise<string> {
  const [photo] = await photosOf([[]])
  assert.ok(photo)
  const page = new Uint8Array(photo.buffer.length + padding)
  page.set(photo.buffer)
  const title = `Book, No. ${number}`
  const score = { ...written, id: `piece ${number}`, title }
  const file = pieceToFile(withUnsureOfPages(tiedToPages(score), LAYOUT), {
    pages: [page],
    layout: LAYOUT,
  })
  const path = join(folder, `${number} ${title}.gakufu`)
  await writeFile(path, file)
  return path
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
  await page.getByRole('button', { name: 'open a folder' }).click()
  await (await choosing).setFiles(folder)
}

const rowOf = (page: Page, title: string) =>
  page.getByRole('link', { name: title })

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
    .getByText(
      '12.gakufu could not be opened. This is not a Gakufu file. ' +
        '2 pieces are the same as ones already there.',
      { exact: true },
    )
    .waitFor()
  await page.keyboard.press('Escape')
  await book(page).filter({ hasText: '3 pieces' }).click()
  assert.deepEqual(
    await page.locator('.book .in-book .title').allTextContents(),
    ['No. 2', 'No. 10', 'No. 11'],
  )
  assert.deepEqual(errors, [])
})

test('two pieces with the same pages come in once where their notes are the same, and both where they are not', async (context) => {
  const folder = await bookFolder(context)
  const other = join(folder, 'Another Copy')
  await mkdir(other)
  await writePiece(folder, 1)
  await writePiece(other, 1)
  const { page, errors } = await openApp()
  await bringIn(page, folder)
  const same = page.getByText('1 piece is the same as one already there.')
  await same.waitFor()
  await page.keyboard.press('Escape')
  await rowOf(page, 'Book, No. 1').waitFor()
  assert.equal(await rowOf(page, 'Book, No. 1').count(), 1)

  const mended = setMeasureMeta(odeToJoy(), 0, { rehearsal: 'A' })
  await writePiece(folder, 2)
  await writePiece(other, 2, 0, mended)
  await bringIn(page, folder)
  await page.getByText('2 pieces are the same').waitFor()
  await page.keyboard.press('Escape')
  await book(page).filter({ hasText: '3 pieces' }).click()
  assert.deepEqual(
    await page.locator('.book .in-book .title').allTextContents(),
    ['No. 1', 'No. 2', 'No. 2'],
  )
  assert.deepEqual(errors, [])
})

// Settles the one issue of a piece, and goes back to the library.
async function settle(page: Page, title: string): Promise<void> {
  await rowOf(page, title).filter({ hasText: '1 issue' }).click()
  await page.getByRole('complementary', { name: 'Original pages' }).waitFor()
  await page.keyboard.press('e')
  await page.keyboard.press('F8')
  await page.keyboard.press('Enter')
  await page
    .getByRole('button', { name: '1 issue' })
    .waitFor({ state: 'detached' })
  await page.getByRole('link', { name: 'Back to the library' }).click()
}

test('a piece says how many issues it has until each is settled, and then that none is left', async (context) => {
  const folder = await bookFolder(context)
  await writePiece(folder, 1)
  const { page, errors } = await openApp()
  await bringIn(page, folder)
  await settle(page, 'Book, No. 1')
  await rowOf(page, 'Book, No. 1')
    .filter({ hasText: 'No issues left' })
    .waitFor()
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
  await rowOf(page, 'No. 1').waitFor()
  assert.equal(await page.getByText(/issue/).count(), 0)
  assert.deepEqual(errors, [])
})

test('a piece in the trash is put back as it was left when its folder is brought in again', async (context) => {
  const folder = await bookFolder(context)
  await writePiece(folder, 1)
  const { page, errors } = await openApp()
  await bringIn(page, folder)
  await settle(page, 'Book, No. 1')
  await page.getByRole('button', { name: 'More for Book, No. 1' }).click()
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()
  await page.getByText('Deleted “Book, No. 1”').waitFor()
  await bringIn(page, folder)
  await rowOf(page, 'Book, No. 1')
    .filter({ hasText: 'No issues left' })
    .waitFor()
  assert.equal(await trashOf(page).count(), 0)
  assert.deepEqual(errors, [])
})

test('a piece that was deleted for good comes in as a score of its own while another device may still put back the first', async (context) => {
  const folder = await bookFolder(context)
  await writePiece(folder, 1)
  const { page, errors } = await openApp()
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const transaction = request.result.transaction('noted', 'readwrite')
          transaction.objectStore('noted').put({
            id: 'piece 1',
            rev: 1,
            gone: { written: 'its last', deleted: Date.now() },
          })
          transaction.oncomplete = () => resolve()
        }
      }),
  )
  await bringIn(page, folder)
  await rowOf(page, 'Book, No. 1').waitFor()
  const { id } = await storedScore(page, 'Book, No. 1')
  assert.notEqual(id, 'piece 1')
  assert.deepEqual(errors, [])
})

test('a piece with so many pages that its file is over 20 MB opens by itself too', async (context) => {
  const folder = await bookFolder(context)
  const piece = await writePiece(folder, 1, 20 * 1024 * 1024)
  const { page, errors } = await openApp()
  await openFrom(page, 'Import')
  const choosing = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Choose files' }).click()
  await (await choosing).setFiles(piece)
  await page.getByRole('complementary', { name: 'Original pages' }).waitFor()
  assert.deepEqual(errors, [])
})

test('a piece with large pages opens again in a browser whose profile is on the disk', async (context) => {
  const folder = await bookFolder(context)
  const piece = await writePiece(folder, 1, 3 * 1024 * 1024)
  const profile = await mkdtemp(join(tmpdir(), 'gakufu-profile-'))
  const browser = await launchIn(profile)
  context.after(async () => {
    await browser.close()
    await rm(profile, { recursive: true })
  })
  const page = await browser.newPage()
  await page.goto(address)
  await openFrom(page, 'Import')
  const choosing = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Choose files' }).click()
  await (await choosing).setFiles(piece)
  const pages = page.getByRole('complementary', { name: 'Original pages' })
  await pages.waitFor()
  await page.reload()
  await pages.waitFor()
})
