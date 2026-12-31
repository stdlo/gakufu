// The library: its one list and the order it is in, a book in it as one row,
// what is looked for in it, and the search on a phone.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { BrowserContextOptions, Page } from 'playwright'
import { address, newContext } from './app.ts'

const PHONE = {
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
}

// The app at its library, which has three sample scores.
async function openLibrary(
  options: BrowserContextOptions = {},
): Promise<{ page: Page; errors: string[] }> {
  const context = await newContext(options)
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(address)
  await page.getByRole('link', { name: /^Ode to Joy/ }).waitFor()
  return { page, errors }
}

// Puts a book in the library: a list of scores that were read of its pages, each
// named after it. One from before the app showed a book as a row says of none of
// them that it is the book's.
async function putBook(
  page: Page,
  name: string,
  count: number,
  isFromBefore = false,
): Promise<void> {
  await page.evaluate(
    async ({ name, count, isFromBefore }) => {
      const database = await new Promise<IDBDatabase>((resolve) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => resolve(request.result)
      })
      const stores = ['scores', 'listed', 'sources', 'lists']
      const transaction = database.transaction(stores, 'readwrite')
      const store = (of: string) => transaction.objectStore(of)
      const [samples, rows] = [store('scores'), store('listed')].map((of) =>
        of.getAll(),
      )
      const ids = Array.from({ length: count }, (_, at) => `piece-${at + 1}`)
      if (rows) {
        rows.onsuccess = () => {
          const [sample] = samples?.result ?? []
          const [row] = rows.result
          for (const [at, id] of ids.entries()) {
            const as = { id, title: `${name}, No. ${at + 1}`, updated: 1 }
            const score = { ...sample.score, id, title: as.title }
            store('scores').put({ ...sample, ...as, score })
            store('listed').put({ ...row, ...as })
            store('sources').put({ id, pages: [], layout: { pages: [] } })
          }
          const book = isFromBefore ? {} : { book: { pieces: ids } }
          store('lists').put({ id: 'book', name, scores: ids, ...book })
        }
      }
      await new Promise((resolve) => {
        transaction.oncomplete = resolve
      })
      database.close()
    },
    { name, count, isFromBefore },
  )
  await page.reload()
  await page.getByText(name, { exact: true }).waitFor()
}

// The names of the rows that stand in the library, in their order.
function rows(page: Page): Promise<string[]> {
  return page
    .locator('main > .rows > li')
    .locator(':scope > a > .title, summary > .title, .row-note')
    .allTextContents()
}

// The names in the book that is open, in their order.
function inBook(page: Page): Promise<string[]> {
  return page.locator('.in-book .title').allTextContents()
}

// Opens a score from its row, and goes back once it is shown.
async function openAndLeave(page: Page, name: RegExp): Promise<void> {
  await page.getByRole('link', { name }).click()
  await page.locator('.systems svg').first().waitFor()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
  await page.locator('main > .rows > li').first().waitFor()
}

test('a score that is opened comes first, though nothing of it changed, and the order that is chosen stays', async () => {
  const { page, errors } = await openLibrary()
  const [, , last = ''] = await rows(page)
  await openAndLeave(page, new RegExp(`^${last}`))
  assert.equal((await rows(page))[0], last)

  const order = page.getByRole('combobox', { name: 'Order' })
  await order.selectOption('A to Z')
  const inOrder = ['Jingle Bells', 'Ode to Joy', 'Study in A minor']
  assert.deepEqual(await rows(page), inOrder)
  await page.reload()
  await order.waitFor()
  assert.deepEqual(await rows(page), inOrder)
  await order.selectOption('Last added')
  assert.equal((await rows(page))[2], last)
  assert.deepEqual(errors, [])
})

test('a book from before is one row, opens in place in its order, goes on where it was left, and stays open', async () => {
  const { page, errors } = await openLibrary()
  await putBook(page, 'Studies', 11, true)
  assert.equal((await rows(page)).length, 4)
  const book = page.getByText('Studies', { exact: true })
  await page.getByText('11 pieces').waitFor()
  assert.deepEqual(await inBook(page), [])

  await book.click()
  const names = Array.from({ length: 11 }, (_, at) => `No. ${at + 1}`)
  assert.deepEqual(await inBook(page), names)
  await openAndLeave(page, /^No. 10/)
  // The book was opened last, with that piece, and is as it was left.
  assert.equal((await rows(page))[0], 'Studies')
  assert.deepEqual(await inBook(page), names)
  await book.click()
  assert.deepEqual(await inBook(page), [])
  await page.getByText('11 pieces · at No. 10').waitFor()
  await book.click()
  await page.getByRole('link', { name: 'Continue at No. 10' }).click()
  await page.locator('.systems svg').first().waitFor()
  // The next piece of the book is one press away.
  await page.getByRole('button', { name: 'Next score' }).click()
  await page.locator('.heading h2').getByText('Studies, No. 11').waitFor()
  assert.deepEqual(errors, [])
})

// Adds a score to the book that is called Studies, on its page.
async function addToBook(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'More for Studies' }).click()
  await page.getByRole('menuitem', { name: 'Edit' }).click()
  await page.getByRole('button', { name: `Add ${title}` }).click()
  await page.getByRole('button', { name: `Remove ${title}` }).waitFor()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.locator('.book').waitFor()
}

test('a book is duplicated and deleted whole, and each comes undone with one press', async () => {
  const { page, errors } = await openLibrary()
  await putBook(page, 'Studies', 3)
  await addToBook(page, 'Ode to Joy')
  const book = page.locator('.book')
  const choose = async (item: string) => {
    await page.getByRole('button', { name: 'More for Studies' }).click()
    await page.getByRole('menuitem', { name: item }).click()
  }
  await choose('Duplicate')
  await page.getByText('Copy of Studies', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.getByText('Deleted “Copy of Studies”, 3 pieces.').waitFor()
  assert.equal(await book.count(), 1)
  assert.equal((await rows(page)).includes('Copy of Studies'), false)

  await choose('Delete 3 pieces')
  const deleted = page
    .getByRole('listitem')
    .filter({ hasText: 'Deleted “Studies”, 3 pieces.' })
  await deleted.waitFor()
  assert.equal(await book.count(), 0)
  await deleted.getByRole('button', { name: 'Undo' }).click()
  await deleted.waitFor({ state: 'detached' })
  assert.equal(await book.count(), 1)
  assert.deepEqual(errors, [])
})

test('a list that may be a person’s own is deleted without its scores, though it is shown as a book', async () => {
  const { page, errors } = await openLibrary()
  await putBook(page, 'Studies', 2, true)
  await page.locator('.book').waitFor()
  await page.getByRole('button', { name: 'More for Studies' }).click()
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()
  await page.getByRole('link', { name: /^Studies, No. 1/ }).waitFor()
  await page.getByRole('link', { name: /^Studies, No. 2/ }).waitFor()
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Deleted “Studies”.' })
    .getByRole('button', { name: 'Undo' })
    .click()
  await page.locator('.book').waitFor()
  assert.equal((await rows(page)).length, 4)
  assert.deepEqual(errors, [])
})

test('a duplicate of a piece stands after it in its book, and a piece deleted there can be put back there', async () => {
  const { page, errors } = await openLibrary()
  await putBook(page, 'Studies', 2)
  await page.getByText('Studies', { exact: true }).click()
  const choose = async (item: string) => {
    await page
      .getByRole('button', { name: 'More for No. 1', exact: true })
      .click()
    await page.getByRole('menuitem', { name: item, exact: true }).click()
  }
  await choose('Duplicate')
  await page.getByText('3 pieces').waitFor()
  assert.deepEqual(await inBook(page), ['No. 1', 'Copy of No. 1', 'No. 2'])
  await choose('Delete')
  await page.getByText('Deleted “Studies, No. 1”.').waitFor()
  await page.getByText('2 pieces').waitFor()
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.getByText('3 pieces').waitFor()
  assert.deepEqual(await inBook(page), ['No. 1', 'Copy of No. 1', 'No. 2'])
  assert.deepEqual(errors, [])
})

test('a piece in a closed book is found, and shown with the name of its book', async () => {
  const { page, errors } = await openLibrary()
  await putBook(page, 'Études', 12)
  await page.getByRole('searchbox').fill('etudes 12')
  await page.getByRole('link', { name: /^No. 12\s*Études · / }).waitFor()
  assert.deepEqual(await rows(page), ['No. 12'])
  await page.getByRole('searchbox').fill('etudes')
  assert.deepEqual(await rows(page), ['Études'])
  await page.getByRole('searchbox').fill('no such score')
  await page.getByText('Nothing matches.').waitFor()

  // One that is deleted there is put back there.
  await page.getByRole('searchbox').fill('etudes 12')
  await page.getByRole('button', { name: 'More for No. 12' }).click()
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()
  await page.getByText('Deleted “Études, No. 12”.').waitFor()
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.getByRole('link', { name: /^No. 12\s*Études · / }).waitFor()
  assert.deepEqual(errors, [])
})

test('a song comes first once it is opened, and goes in a list but not in a book', async () => {
  const { page, errors } = await openLibrary()
  await putBook(page, 'Studies', 2)
  await page.getByRole('button', { name: 'New score' }).click()
  await page.getByLabel('Title').fill('Paper Kites')
  await page.getByText('Song', { exact: true }).click()
  await page.getByRole('button', { name: 'Make a song' }).click()
  await page.locator('.song').waitFor()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  const song = page.getByRole('link', { name: /^Paper Kites\s*Song · Today/ })
  await song.waitFor()
  assert.equal((await rows(page))[0], 'Paper Kites')

  const add = page.getByRole('button', { name: 'Add Paper Kites' })
  await page.getByRole('button', { name: 'More for Studies' }).click()
  await page.getByRole('menuitem', { name: 'Edit' }).click()
  await page.getByRole('button', { name: 'Add Ode to Joy' }).waitFor()
  assert.equal(await add.count(), 0)
  await page.getByRole('link', { name: 'Back to the library' }).click()

  await page.getByRole('button', { name: 'New list' }).click()
  await page.getByLabel('Name of a new list').fill('Evening')
  await page.getByRole('button', { name: 'Make', exact: true }).click()
  await add.click()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  const list = page.getByRole('link', { name: /^Evening/ })
  await list.getByText(/^1 song/).waitFor()
  await song.waitFor()
  assert.deepEqual(errors, [])
})

test('on a phone the search opens under the buttons with the keyboard in it, and each way to close it clears it', async () => {
  const { page, errors } = await openLibrary(PHONE)
  const box = page.getByRole('searchbox', { name: 'Search the library' })
  const search = page.getByRole('button', { name: 'Search', exact: true })
  const close = page.getByRole('button', { name: 'Close search' })
  const isInBox = () =>
    box.evaluate((input) => input === document.activeElement)
  assert.equal(await box.isVisible(), false)
  const ways = [
    () => search.tap(),
    () => page.keyboard.press('Escape'),
    () => close.tap(),
  ]
  for (const way of ways) {
    await search.tap()
    assert.equal(await isInBox(), true)
    await page.keyboard.type('ode')
    assert.deepEqual(await rows(page), ['Ode to Joy'])
    // It stays while something is typed in it, wherever else is pressed.
    await page.getByRole('button', { name: 'Options' }).tap()
    await page.keyboard.press('Escape')
    assert.equal(await box.inputValue(), 'ode')
    await box.tap()
    await way()
    assert.equal(await box.isVisible(), false)
    assert.equal((await rows(page)).length, 3)
  }
  await search.tap()
  assert.equal(await box.inputValue(), '')
  assert.deepEqual(errors, [])
})

test('a phone that is turned upright shows the search that its rows are found by', async () => {
  const { page, errors } = await openLibrary({
    ...PHONE,
    viewport: { width: 844, height: 390 },
  })
  const box = page.getByRole('searchbox', { name: 'Search the library' })
  await box.tap()
  await page.keyboard.type('ode')
  await page.setViewportSize(PHONE.viewport)
  assert.deepEqual(await rows(page), ['Ode to Joy'])
  assert.equal(await box.isVisible(), true)
  await page.getByRole('button', { name: 'Search', exact: true }).tap()
  assert.equal(await box.isVisible(), false)
  assert.equal((await rows(page)).length, 3)
  assert.deepEqual(errors, [])
})

test('“/” goes to the search from anywhere in the library, but not from where something is typed', async () => {
  const { page, errors } = await openLibrary()
  const box = page.getByRole('searchbox', { name: 'Search the library' })
  await page.keyboard.press('/')
  await page.keyboard.type('ode/')
  assert.equal(await box.inputValue(), 'ode/')
  await page.keyboard.press('Escape')
  assert.equal(await box.inputValue(), '')

  await page.getByRole('button', { name: 'New score' }).click()
  await page.keyboard.type('1/2')
  const title = page.getByRole('textbox', { name: 'Title' })
  assert.equal(await title.inputValue(), '1/2')
  assert.equal(await box.inputValue(), '')
  assert.deepEqual(errors, [])
})

test('every button of the phone’s one line is as large as a fingertip and has its name, on the narrowest too', async () => {
  for (const width of [320, 390]) {
    const { page } = await openLibrary({
      ...PHONE,
      viewport: { width, height: 568 },
    })
    const names = ['New score', 'Import', 'Search', 'Options', 'Help']
    const boxes = await Promise.all(
      names.map((name) =>
        page.getByRole('button', { name, exact: true }).boundingBox(),
      ),
    )
    for (const [index, box] of boxes.entries()) {
      assert.ok(box, names[index])
      assert.ok(box.width >= 44 && box.height >= 44, names[index])
      assert.ok(box.x + box.width <= width, names[index])
      assert.equal(box.y, boxes[0]?.y, names[index])
    }
  }
})
