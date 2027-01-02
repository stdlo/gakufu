// The library: its one list and the order it is in, a book in it as one row,
// what is looked for in it, the trash, and the search on a phone.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { BrowserContextOptions, Page } from 'playwright'
import { address, libraryListed, newContext } from './app.ts'
import { minuetScore } from './editorPage.ts'
import { showKeyboard } from './phonePage.ts'
import { putBook } from './savedScore.ts'
import { emptyTrash, inTrash, openTrash, trashOf } from './trash.ts'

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

// The names of the rows that stand in the library, in their order.
function rows(page: Page): Promise<string[]> {
  return page
    .locator('.column > .rows > li')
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
  await libraryListed(page)
  await page.locator('.column > .rows > li').first().waitFor()
}

test('a score that is opened comes first, though nothing of it changed, and the order that is chosen stays', async () => {
  const { page, errors } = await openLibrary()
  const [, , last = ''] = await rows(page)
  await openAndLeave(page, new RegExp(`^${last}`))
  assert.equal((await rows(page))[0], last)

  const order = page.getByRole('button', { name: /^Order: / })
  const choose = async (name: string) => {
    await order.click()
    await page.getByRole('menuitemradio', { name }).click()
  }
  await choose('A to Z')
  const inOrder = ['Jingle Bells', 'Ode to Joy', 'Study in A minor']
  assert.deepEqual(await rows(page), inOrder)
  await page.reload()
  await order.waitFor()
  assert.deepEqual(await rows(page), inOrder)
  await choose('Last added')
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
  await openTrash(page)
  await inTrash(page, 'Copy of Studies')
    .getByText(/^3 pieces/)
    .waitFor()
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

// Chooses an item from the menu of a row.
async function choose(page: Page, row: string, item: string): Promise<void> {
  await page.getByRole('button', { name: `More for ${row}` }).click()
  await page.getByRole('menuitem', { name: item }).click()
}

async function makeList(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.locator('#new-score').getByText('List', { exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByRole('button', { name: 'Make a list', exact: true }).click()
  await page.getByRole('button', { name: 'Add Ode to Joy' }).click()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('link', { name: new RegExp(`^${name}`) }).waitFor()
}

test('a score, a book, and a list that were deleted are in the trash, each as one thing that says what it is, and nowhere else, and each is put back whole', async () => {
  const { page, errors } = await openLibrary()
  await putBook(page, 'Studies', 3)
  await makeList(page, 'Evening')
  assert.equal(await trashOf(page).count(), 0)
  await choose(page, 'Jingle Bells', 'Delete')
  await choose(page, 'Evening', 'Delete')
  await choose(page, 'Studies', 'Delete 3 pieces')
  await trashOf(page).getByText('3 things').waitFor()
  await page.reload()

  await openTrash(page)
  assert.deepEqual(await rows(page), ['Study in A minor', 'Ode to Joy'])
  const details = inTrash(page).locator('.detail')
  assert.deepEqual(await details.allTextContents(), [
    '3 pieces · goes in 14 days',
    'List · goes in 14 days',
    'Recorder · 16 measures · goes in 14 days',
  ])
  for (const title of ['Studies', 'Evening', 'Jingle Bells']) {
    await inTrash(page, title).getByRole('button', { name: 'Put back' }).click()
    await inTrash(page, title).waitFor({ state: 'detached' })
  }
  await page.locator('.book').getByText('3 pieces').waitFor()
  await page
    .getByRole('link', { name: /^Evening/ })
    .getByText('1 score')
    .waitFor()
  assert.equal(await trashOf(page).count(), 0)
  assert.equal((await rows(page)).length, 5)
  assert.deepEqual(errors, [])
})

test('Undo goes by itself after ten seconds, but not from under the keyboard, nor while a menu or the trash is open, and what was deleted is then in the trash alone', async () => {
  const { page, errors } = await openLibrary()
  await page.clock.install()
  await choose(page, 'Ode to Joy', 'Delete')
  const undo = page.getByRole('button', { name: 'Undo' })
  await undo.waitFor()
  await page.getByRole('button', { name: 'More for Jingle Bells' }).click()
  await page.clock.runFor(15_000)
  assert.equal(await undo.count(), 1)
  await page.keyboard.press('Escape')
  await openTrash(page)
  await page.clock.runFor(10_000)
  assert.equal(await undo.count(), 1)
  await trashOf(page).locator('summary').click()
  await page.clock.runFor(10_000)
  assert.equal(await undo.count(), 0)
  assert.deepEqual((await rows(page)).toSorted(), [
    'Jingle Bells',
    'Study in A minor',
  ])
  await openTrash(page)
  await inTrash(page, 'Ode to Joy').waitFor()
  await trashOf(page).locator('summary').click()

  // “Delete” is the last of the menu, one press up from the first.
  await page.getByRole('button', { name: 'More for Jingle Bells' }).focus()
  for (const key of ['Enter', 'ArrowUp', 'Enter']) {
    await page.keyboard.press(key)
  }
  await undo.waitFor()
  await page.clock.runFor(30_000)
  assert.equal(
    await undo.evaluate((button) => button === document.activeElement),
    true,
  )
  await page.keyboard.press('Tab')
  await page.clock.runFor(10_000)
  assert.equal(await undo.count(), 0)
  assert.deepEqual(errors, [])
})

test('a deleted list can be put back for 14 days, and nothing of it is kept once the trash is emptied or the days are over', async () => {
  const { page, errors } = await openLibrary()
  const kept = () =>
    page.evaluate(() => localStorage.getItem('gakufu.deletedLists'))
  await makeList(page, 'Evening')
  await choose(page, 'Evening', 'Delete')
  await emptyTrash(page)
  await trashOf(page).waitFor({ state: 'detached' })
  assert.equal(await kept(), null)

  await makeList(page, 'Morning')
  await choose(page, 'Morning', 'Delete')
  await trashOf(page).waitFor()
  const visitAfter = async (hours: number) => {
    await page.clock.setFixedTime(Date.now() + hours * 60 * 60 * 1000)
    await page.reload()
    await page.getByRole('link', { name: /^Ode to Joy/ }).waitFor()
  }
  await visitAfter(14 * 24 - 1)
  await openTrash(page)
  await inTrash(page, 'Morning').waitFor()
  await visitAfter(14 * 24 + 1)
  assert.equal(await trashOf(page).count(), 0)
  assert.equal(await kept(), null)
  assert.deepEqual(errors, [])
})

test('by touch several rows are chosen from the menu of one and deleted at once, a book as one thing, and one Undo puts them all back', async () => {
  const { page, errors } = await openLibrary(PHONE)
  await putBook(page, 'Studies', 3)
  const before = await rows(page)
  await page.getByRole('button', { name: 'More for Ode to Joy' }).tap()
  await page.getByRole('menuitem', { name: 'Select' }).tap()
  const box = (name: string) =>
    page.getByRole('checkbox', { name: new RegExp(`^${name}`) })
  assert.equal(await box('Ode to Joy').isChecked(), true)
  await page.getByText('Jingle Bells').tap()
  await page.getByText('Studies', { exact: true }).tap()
  await page.getByRole('button', { name: 'Delete 3', exact: true }).tap()

  await page.getByText('Deleted 3 things.').waitFor()
  assert.deepEqual(await rows(page), ['Study in A minor'])
  await trashOf(page).getByText('3 things').waitFor()
  await page.getByRole('button', { name: 'Undo' }).tap()
  await trashOf(page).waitFor({ state: 'detached' })
  assert.deepEqual(await rows(page), before)
  assert.deepEqual(errors, [])
})

test('some pieces of a book are chosen and deleted each by itself, “All” is all that the search shows, what it hides is counted on the button, and Escape chooses nothing', async () => {
  const { page, errors } = await openLibrary()
  await putBook(page, 'Studies', 4)
  await page.getByText('Studies', { exact: true }).click()
  await choose(page, 'No. 1', 'Select')
  const box = (name: string) => page.getByRole('checkbox', { name })
  await box('No. 3').check()
  const isPartly = () =>
    box('Studies').evaluate(
      (input) => input instanceof HTMLInputElement && input.indeterminate,
    )
  assert.equal(await isPartly(), true)
  await page.getByRole('button', { name: 'Delete 2', exact: true }).click()
  await openTrash(page)
  assert.deepEqual(await inTrash(page).locator('.title').allTextContents(), [
    'Studies, No. 1',
    'Studies, No. 3',
  ])
  assert.deepEqual(await inBook(page), ['No. 2', 'No. 4'])

  await page.getByRole('searchbox').fill('joy')
  await choose(page, 'Ode to Joy', 'Select')
  await box('Ode to Joy').uncheck()
  await box('All').check()
  await page.getByRole('searchbox').fill('')
  await page.getByRole('button', { name: 'Delete 1', exact: true }).waitFor()
  await box('Jingle Bells').check()
  await page.getByRole('searchbox').fill('joy')
  await page
    .getByRole('button', { name: 'Delete 2, 1 not shown', exact: true })
    .waitFor()
  await box('Ode to Joy').press('Escape')
  await page.getByRole('searchbox').fill('')
  assert.equal(await page.getByRole('checkbox').count(), 0)
  assert.equal(await inTrash(page).count(), 0)
  await openTrash(page)
  assert.equal(await inTrash(page).count(), 2)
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
  await page.getByRole('button', { name: 'New', exact: true }).click()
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

  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.locator('#new-score').getByText('List', { exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('Evening')
  await page.getByRole('button', { name: 'Make a list', exact: true }).click()
  await add.click()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  const list = page.getByRole('link', { name: /^Evening/ })
  await list.getByText(/^1 song/).waitFor()
  await song.waitFor()
  assert.deepEqual(errors, [])
})

test('on a phone the search opens where its button is: the bar at the foot turns into its box, which has the keyboard and stands on it once it is up, and each way out clears it and brings the row back', async () => {
  const { page, errors } = await openLibrary(PHONE)
  const box = page.getByRole('searchbox', { name: 'Search the library' })
  const search = page.getByRole('button', { name: 'Search', exact: true })
  const close = page.getByRole('button', { name: 'Close search' })
  const row = page.locator('.library .cells')
  const isInBox = () =>
    box.evaluate((input) => input === document.activeElement)
  assert.equal(await box.isVisible(), false)
  const rowAtFoot = await row.boundingBox()
  assert.ok(rowAtFoot)
  const ways = [() => page.keyboard.press('Escape'), () => close.tap()]
  for (const way of ways) {
    await search.tap()
    assert.equal(await isInBox(), true)
    // In the row's own place, with the row's buttons gone from under it.
    const field = await box.boundingBox()
    assert.ok(field)
    assert.ok(field.y > rowAtFoot.y, `${field.y}`)
    assert.ok(field.y + field.height < rowAtFoot.y + rowAtFoot.height)
    await search.waitFor({ state: 'hidden' })
    await page.keyboard.type('ode')
    assert.deepEqual(await rows(page), ['Ode to Joy'])
    // It stays while something is typed in it, wherever else is pressed.
    await page.getByRole('button', { name: 'Options' }).tap()
    await page.keyboard.press('Escape')
    assert.equal(await box.inputValue(), 'ode')
    await box.tap()
    await way()
    assert.equal(await box.isVisible(), false)
    await search.waitFor()
    assert.equal(
      await search.evaluate((button) => button === document.activeElement),
      true,
    )
    assert.equal((await rows(page)).length, 3)
  }
  await search.tap()
  assert.equal(await box.inputValue(), '')
  // A keyboard 300 pixels high leaves 544, and the row stands on it.
  await showKeyboard(page, 544, 0)
  const onKeyboard = await row.boundingBox()
  assert.ok(onKeyboard)
  assert.equal(onKeyboard.y + onKeyboard.height, 535)
  await showKeyboard(page, 844, 0)
  assert.deepEqual(await row.boundingBox(), rowAtFoot)
  // The order is chosen over the box, on the screen.
  await page.getByRole('button', { name: /^Order/ }).tap()
  const orders = await page.getByRole('menu').boundingBox()
  assert.ok(orders)
  assert.ok(orders.y > 0 && orders.y + orders.height < rowAtFoot.y)
  assert.deepEqual(errors, [])
})

// What moves on the page now: each motion's name, how long it takes, and what
// of the element it changes. A row that slides has no name.
function motions(page: Page) {
  return page.evaluate(() =>
    document.getAnimations().map((motion) => {
      const effect = motion.effect as KeyframeEffect
      const moved = effect.getKeyframes().flatMap((frame) => Object.keys(frame))
      const isPart = (name: string) =>
        !['offset', 'computedOffset', 'easing', 'composite'].includes(name)
      return {
        name: motion instanceof CSSAnimation ? motion.animationName : '',
        takes: effect.getComputedTiming().endTime,
        moves: [...new Set(moved.filter(isPart))].toSorted(),
      }
    }),
  )
}

// Opens something with what then moves held at its start, where it can be read
// however long the browser takes, and gives what moves. It is let go after, and
// has come to rest before anything else is opened.
async function motionsOf(page: Page, open: () => Promise<void>) {
  const held = await page.addStyleTag({
    content: '*, ::before, ::after { animation-play-state: paused !important }',
  })
  await open()
  const all = await motions(page)
  await held.evaluate((style) => style.parentNode?.removeChild(style))
  await page.waitForFunction(() => document.getAnimations().length === 0)
  return all
}

// Whether nothing on the page moves or is left part of the way.
function isAtRest(page: Page): Promise<boolean> {
  return page.evaluate(() => document.getAnimations().length === 0)
}

test('on a phone the search grows out of its button, and a menu and Options come clear at their full size, in under a fifth of a second, moving what the browser moves by itself, and not at all where less motion is asked for', async () => {
  const { page, errors } = await openLibrary(PHONE)
  const search = page.getByRole('button', { name: 'Search', exact: true })
  const clear = { name: 'come-clear', takes: 110, moves: ['opacity'] }
  const opens = [
    {
      open: () => search.tap(),
      name: 'come',
      takes: 140,
      moves: ['opacity', 'scale'],
    },
    {
      open: () => page.getByRole('button', { name: /^Order/ }).tap(),
      ...clear,
    },
    {
      open: () => page.getByRole('button', { name: 'Options' }).tap(),
      ...clear,
    },
  ]
  for (const { open, ...motion } of opens) {
    const all = await motionsOf(page, open)
    assert.deepEqual(
      all.find(({ name }) => name === motion.name),
      motion,
    )
    // A look's own opening apart, nothing else moves: the row's buttons
    // only come clear or go, and are out of reach once they are gone.
    const others = all.filter(
      ({ name }) => name !== motion.name && name !== 'open-over',
    )
    for (const { takes, moves } of others) {
      assert.ok(Number(takes) <= 200)
      assert.ok(['opacity', 'visibility'].includes(moves.join()), `${moves}`)
    }
  }
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Close search' }).tap()
  await page.waitForFunction(() => document.getAnimations().length === 0)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const { open } of opens) {
    await open()
    assert.equal(await isAtRest(page), true)
  }
  assert.deepEqual(errors, [])
})

test('a motion keeps no press waiting, and two that follow fast leave nothing part of the way: the search is typed in as it opens and closed and opened again, and a menu is chosen from as it opens', async () => {
  const { page, errors } = await openLibrary(PHONE)
  const search = page.getByRole('button', { name: 'Search', exact: true })
  const box = page.getByRole('searchbox', { name: 'Search the library' })
  // Each press is made with no wait for what moves to stand still.
  const now = { force: true, noWaitAfter: true }
  await search.tap(now)
  await page.keyboard.type('ode')
  await page.keyboard.press('Escape')
  await search.tap(now)
  await page.keyboard.press('Escape')
  await search.tap(now)
  await page.keyboard.type('jin')
  assert.equal((await motions(page)).length > 0, true)
  assert.deepEqual(await rows(page), ['Jingle Bells'])
  await page.getByRole('button', { name: /^Order/ }).tap(now)
  await page.getByRole('menuitemradio', { name: 'A to Z' }).tap(now)
  await page.getByRole('button', { name: 'Close search' }).tap(now)
  await page.waitForTimeout(250)
  assert.equal(await isAtRest(page), true)
  assert.equal(await box.isVisible(), false)
  assert.equal(
    await search.evaluate((button) => getComputedStyle(button).opacity),
    '1',
  )
  assert.deepEqual(await rows(page), [
    'Jingle Bells',
    'Ode to Joy',
    'Study in A minor',
  ])
  assert.deepEqual(errors, [])
})

test('the rows slide to where another order puts them, from where they were, a row is opened by a press while it slides, and rows that are searched stand at once', async () => {
  const { page, errors } = await openLibrary()
  const [, , last = ''] = await rows(page)
  await openAndLeave(page, new RegExp(`^${last}`))
  const order = page.getByRole('button', { name: /^Order: / })
  const list = page.locator('.column > .rows > li')
  // Where each row is drawn, by its name.
  const drawn = () =>
    list.evaluateAll((all) =>
      all.map((row) => ({
        name: row.querySelector('.title')?.textContent,
        top: Math.round(row.getBoundingClientRect().top),
      })),
    )
  await page.waitForTimeout(250)
  const before = await drawn()
  await order.click()
  // The slides are held at their start, for however long it takes to look.
  await page
    .getByRole('menuitemradio', { name: 'A to Z' })
    .evaluate(async (item: HTMLElement) => {
      item.click()
      await new Promise(requestAnimationFrame)
      for (const slide of document.getAnimations()) {
        slide.pause()
        slide.currentTime = 0
      }
    })
  // In its first frame every row is still drawn where it was.
  const [sliding, slides] = await Promise.all([drawn(), motions(page)])
  await page.evaluate(() => {
    for (const slide of document.getAnimations()) slide.play()
  })
  const byName = (rowsDrawn: typeof before) =>
    Object.fromEntries(rowsDrawn.map(({ name, top }) => [name, top]))
  assert.deepEqual(byName(sliding), byName(before))
  const moved = slides.filter(({ name }) => name === '')
  assert.ok(moved.length > 0)
  for (const slide of moved) {
    assert.deepEqual(slide, { name: '', takes: 140, moves: ['translate'] })
  }
  // The rows are in their new order at once, whatever is drawn.
  assert.deepEqual(await rows(page), [
    'Jingle Bells',
    'Ode to Joy',
    'Study in A minor',
  ])
  await page.waitForTimeout(250)
  assert.equal(await isAtRest(page), true)
  const tops = (await drawn()).map(({ top }) => top)
  assert.deepEqual(
    tops,
    tops.toSorted((a, b) => a - b),
  )

  // Another order, and a row is pressed while it is on its way.
  await order.click()
  await page.getByRole('menuitemradio', { name: 'Last added' }).click()
  await page
    .getByRole('link', { name: /^Ode to Joy/ })
    .click({ force: true, noWaitAfter: true })
  await page.locator('.systems svg').first().waitFor()
  assert.match(page.url(), /#\/score\//)
  await page.getByRole('link', { name: 'Back to the library' }).click()

  // Rows that are found by a word are there at once.
  await page.getByRole('searchbox', { name: 'Search the library' }).fill('o')
  assert.equal(await isAtRest(page), true)
  assert.deepEqual(errors, [])
})

test('a phone that is turned upright keeps the search that its rows are found by', async () => {
  const { page, errors } = await openLibrary({
    ...PHONE,
    viewport: { width: 844, height: 390 },
  })
  const box = page.getByRole('searchbox', { name: 'Search the library' })
  await page.getByRole('button', { name: 'Search', exact: true }).tap()
  await page.keyboard.type('ode')
  await page.setViewportSize(PHONE.viewport)
  assert.deepEqual(await rows(page), ['Ode to Joy'])
  assert.equal(await box.isVisible(), true)
  await page.getByRole('button', { name: 'Close search' }).tap()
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

  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.keyboard.type('1/2')
  const title = page.getByRole('textbox', { name: 'Title' })
  assert.equal(await title.inputValue(), '1/2')
  assert.equal(await box.inputValue(), '')
  assert.deepEqual(errors, [])
})

// Checks that the app's name is a heading at the left of the top with nothing
// to press, in letters larger than a row's, on one line with Options at the
// right, and that the list starts under both.
async function assertHeads(page: Page, worn: string): Promise<void> {
  const name = page.getByRole('heading', { name: 'Gakufu', level: 1 })
  assert.equal(await name.getByRole('button').count(), 0, worn)
  const { left, right, middle, size } = await name.evaluate((heading) => {
    const letters = document.createRange()
    letters.selectNodeContents(heading)
    const { left, right, top, bottom } = letters.getBoundingClientRect()
    const size = Number.parseFloat(getComputedStyle(heading).fontSize)
    return { left, right, middle: (top + bottom) / 2, size }
  })
  const options = await page
    .getByRole('button', { name: 'Options', exact: true })
    .boundingBox()
  const first = await page.locator('.library .rows > li').first().boundingBox()
  assert.ok(options && first, worn)
  assert.ok(left >= 8 && left <= 16, `${worn}: the name is ${left} in`)
  assert.ok(right < options.x, worn)
  const off = Math.abs(middle - options.y - options.height / 2)
  assert.ok(off <= 2, `${worn}: the name is ${off} off the line of Options`)
  assert.ok(size >= 24, `${worn}: letters of ${size}`)
  assert.ok(first.y >= options.y + options.height, worn)
}

test('a tablet’s library has the app’s name at the left of Options and the list under both, held either way, in every look', async () => {
  for (const look of ['label', 'material', 'riso', 'sheer']) {
    const { page, errors } = await openLibrary({
      ...PHONE,
      viewport: { width: 820, height: 1180 },
    })
    await page.evaluate((chosen) => {
      localStorage.setItem('gakufu.settings', JSON.stringify({ look: chosen }))
    }, look)
    await page.reload()
    await page.locator(`:root[data-look=${look}]`).waitFor()
    await page.locator('.library .rows > li').first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    await assertHeads(page, `${look}, upright`)
    await page.setViewportSize({ width: 1180, height: 820 })
    await assertHeads(page, `${look}, on its side`)
    assert.deepEqual(errors, [])
  }
})

test('a phone’s library has its buttons in one line at the foot and Options at the top, each as large as a fingertip and named, each with its word, and the app’s name at the left of Options, on the narrowest too, in every look', async () => {
  for (const [look, width] of [
    ['label', 320],
    ['material', 320],
    ['riso', 320],
    ['sheer', 320],
    ['sheer', 390],
  ] as const) {
    const { page, errors } = await openLibrary({
      ...PHONE,
      viewport: { width, height: 568 },
    })
    await page.evaluate((chosen) => {
      localStorage.setItem('gakufu.settings', JSON.stringify({ look: chosen }))
    }, look)
    await page.reload()
    await page.locator(`:root[data-look=${look}]`).waitFor()
    await page.evaluate(() => document.fonts.ready)
    const worn = `${look}, ${width} wide`
    const names = ['New', 'Import', 'Search', 'Tools', 'Options']
    const boxes = await Promise.all(
      names.map((name) =>
        page.getByRole('button', { name, exact: true }).boundingBox(),
      ),
    )
    for (const [index, box] of boxes.entries()) {
      const shown = `${names[index]}, ${worn}`
      assert.ok(box, shown)
      assert.ok(box.width >= 44 && box.height >= 44, shown)
      assert.ok(box.x >= 0 && box.x + box.width <= width, shown)
    }
    assert.deepEqual(
      boxes.map((box) => box?.y),
      [495, 495, 495, 495, 6],
      worn,
    )
    // A word that is not drawn is cut to one dot.
    const worded = await page
      .locator('.library .cells > button > span')
      .evaluateAll((words) =>
        words
          .filter((word) => word.getBoundingClientRect().width > 1)
          .map((word) => word.textContent),
      )
    assert.deepEqual(worded, ['Search', 'Import', 'Tools', 'New'], worn)
    await assertHeads(page, worn)
    // The last row is clear of the line at the foot.
    await page.keyboard.press('End')
    const last = await page.getByRole('link').last().boundingBox()
    assert.ok(last && last.y + last.height <= 492, `the last row, ${worn}`)
    assert.deepEqual(errors, [])
  }
})

// A computer with a touch screen, whose window is lower than any list here.
const LOW = { viewport: { width: 1024, height: 200 }, hasTouch: true }

// Presses the key that turns a page down, and waits until the page has gone
// down.
async function pageDown(page: Page): Promise<void> {
  const down = () => document.querySelector('.scroll-box')?.scrollTop ?? 0
  assert.equal(await page.evaluate(down), 0)
  await page.keyboard.press('PageDown')
  await page.waitForFunction(
    () => (document.querySelector('.scroll-box')?.scrollTop ?? 0) > 0,
  )
}

test('on a computer with a touch screen the keys scroll the library and a list as each opens, with no line round what scrolls', async () => {
  const { page, errors } = await openLibrary(LOW)
  await pageDown(page)
  for (const forcedColors of ['none', 'active'] as const) {
    await page.emulateMedia({ forcedColors })
    assert.equal(
      await page
        .locator('.scroll-box')
        .evaluate((box) => getComputedStyle(box).outlineStyle),
      'none',
      `forced colours ${forcedColors}`,
    )
  }
  await putBook(page, 'Studies', 11)
  await page.goto(`${address}#/list/book`)
  await page.reload()
  await page.getByRole('button', { name: 'Read', exact: true }).waitFor()
  await pageDown(page)
  assert.deepEqual(errors, [])
})

test('on a computer with a touch screen the keys scroll the library again once a panel that no button opened is closed', async () => {
  const { page, errors } = await openLibrary(LOW)
  // As a tab that is pasted on the page opens it.
  await page.evaluate(() => document.getElementById('paste-tab')?.showPopover())
  await page.getByRole('textbox', { name: 'Tab or chord sheet' }).waitFor()
  await page.keyboard.press('Escape')
  await pageDown(page)
  assert.deepEqual(errors, [])
})

test('a row is not dragged off the window as a link', async () => {
  const { page, errors } = await openLibrary()
  // Whether a drag began, and whether it was left to the browser.
  await page.evaluate(() => {
    window.addEventListener('dragstart', ({ defaultPrevented }) => {
      document.body.dataset.drag = defaultPrevented ? 'refused' : 'begun'
    })
  })
  const box = await page
    .getByRole('link', { name: /^Ode to Joy/ })
    .boundingBox()
  assert.ok(box)
  await page.mouse.move(box.x + 40, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + 140, box.y + box.height / 2 + 60, { steps: 6 })
  assert.equal(await page.evaluate(() => document.body.dataset.drag), 'refused')
  await page.mouse.up()
  assert.deepEqual(errors, [])
})

// The row the keyboard is on, by its name.
function rowFocused(page: Page): Promise<string | null | undefined> {
  return page.evaluate(
    () =>
      document.activeElement?.closest('.rows li')?.querySelector('.title')
        ?.textContent,
  )
}

test('the down arrow goes to the first row and on from row to row, the up arrow back, from the search box down goes to the first that is found, and Enter opens the row the keyboard is on', async () => {
  const { page, errors } = await openLibrary()
  await page.getByRole('button', { name: /^Order: / }).click()
  await page.getByRole('menuitemradio', { name: 'A to Z' }).click()
  // The keyboard is on nothing, as when the library has just opened.
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
  })
  await page.keyboard.press('ArrowDown')
  assert.equal(await rowFocused(page), 'Jingle Bells')
  await page.keyboard.press('ArrowDown')
  assert.equal(await rowFocused(page), 'Ode to Joy')
  await page.keyboard.press('ArrowDown')
  assert.equal(await rowFocused(page), 'Study in A minor')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  assert.equal(await rowFocused(page), 'Jingle Bells')
  // The first row is the end of the way up.
  await page.keyboard.press('ArrowUp')
  assert.equal(await rowFocused(page), 'Jingle Bells')

  await page.keyboard.press('/')
  await page.keyboard.type('ode')
  await page.keyboard.press('ArrowDown')
  assert.equal(await rowFocused(page), 'Ode to Joy')
  await page.keyboard.press('Enter')
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await page.title(), 'Ode to Joy · Gakufu')
  assert.deepEqual(errors, [])
})

test('Ctrl with O, F, the comma, and S is never left to the browser: in the library, over a score, while something is typed there, in a song, and in the tools', async () => {
  const { page, errors } = await openLibrary()
  // Each of the keys that the page did not answer itself.
  await page.evaluate(() => {
    window.addEventListener('keydown', ({ key, defaultPrevented }) => {
      const left = document.documentElement.dataset.left ?? ''
      if (!defaultPrevented && 'ofs,'.includes(key)) {
        document.documentElement.dataset.left = left + key
      }
    })
  })
  const pressAll = async (where: string) => {
    for (const key of ['o', 'f', ',', 's']) {
      await page.keyboard.press(`Control+${key}`)
      // What a key opened is closed before the next.
      await page.keyboard.press('Escape')
    }
    assert.equal(
      await page.evaluate(() => document.documentElement.dataset.left),
      undefined,
      where,
    )
  }
  await pressAll('in the library')
  await page.getByRole('link', { name: /^Ode to Joy/ }).click()
  await page.locator('.systems svg').first().waitFor()
  await pressAll('over a score')
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByRole('textbox', { name: 'Title' }).focus()
  await pressAll('in a field of a score')
  await page.goto(`${address}#/tools/metronome`)
  await page.locator('.tools-over').waitFor()
  await pressAll('in the tools')
  await page.goto(`${address}#/`)
  await page.getByRole('button', { name: 'New' }).click()
  await page.getByLabel('Title').fill('Paper Kites')
  await page.getByText('Song', { exact: true }).click()
  await page.getByRole('button', { name: 'Make a song' }).click()
  await page.locator('.song').waitFor()
  await pressAll('in a song, while its text is typed')
  assert.deepEqual(errors, [])
})

test('in the library Ctrl with O opens the file chooser of Import, whose file is opened, Ctrl with F goes to the search, and Ctrl with the comma opens Options', async () => {
  const { page, errors } = await openLibrary()
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.keyboard.press('Control+o'),
  ])
  assert.equal(chooser.isMultiple(), true)
  await chooser.setFiles(minuetScore)
  await page.locator('.systems svg').first().waitFor()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await libraryListed(page)

  await page.keyboard.press('Control+f')
  await page.keyboard.type('ode')
  const box = page.getByRole('searchbox', { name: 'Search the library' })
  assert.equal(await box.inputValue(), 'ode')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+,')
  await page.getByRole('dialog', { name: 'Options' }).waitFor()
  assert.deepEqual(errors, [])
})

test('“New list…” under “Add to a list…” makes a list that holds the score, before any list is made, and opens it to be named', async () => {
  const { page, errors } = await openLibrary()
  await page.getByRole('button', { name: 'More for Ode to Joy' }).click()
  await page.getByRole('menuitem', { name: 'Add to a list…' }).click()
  assert.deepEqual(await page.getByRole('menuitem').allTextContents(), [
    'New list…',
    'Back',
  ])
  await page.getByRole('menuitem', { name: 'New list…' }).click()
  const name = page.getByLabel('Name', { exact: true })
  assert.equal(await name.inputValue(), 'New list')
  assert.deepEqual(await page.locator('ol.rows .title').allTextContents(), [
    'Ode to Joy',
  ])
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('button', { name: 'More for Ode to Joy' }).click()
  await page.getByRole('menuitem', { name: 'Add to a list…' }).click()
  assert.deepEqual(await page.getByRole('menuitem').allTextContents(), [
    'New list',
    'New list…',
    'Back',
  ])
  assert.deepEqual(errors, [])
})

test('with a mouse a button of the library’s row says its name and its key under itself, once the pointer has rested on it, and no more once it is pressed', async () => {
  const { page, errors } = await openLibrary()
  const options = page.getByRole('button', { name: 'Options' })
  const said = page.locator('.pointed-at')
  await options.hover()
  const waits = await said.evaluate((words) => {
    const { animationDelay, visibility } = getComputedStyle(words)
    return { animationDelay, visibility }
  })
  assert.deepEqual(waits, { animationDelay: '0.6s', visibility: 'hidden' })
  await said.getByText('Options (Ctrl+,)').waitFor()
  const [button, words] = [
    await options.boundingBox(),
    await said.boundingBox(),
  ]
  assert.ok(button && words && words.y > button.y + button.height)
  // What it opens says its name itself.
  await options.click()
  assert.equal(await said.count(), 0)
  assert.deepEqual(errors, [])
})
