// The library: the top of it, and the search on a phone.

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

// The names of the rows that stand in the library, in their order.
function rows(page: Page): Promise<string[]> {
  return page.locator('main > .rows > li > a > .title').allTextContents()
}

test('on a phone the search opens under the buttons with the keyboard in it, and each way to close it clears it', async () => {
  const { page, errors } = await openLibrary(PHONE)
  const box = page.getByRole('searchbox', { name: 'Search scores' })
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

test('“/” goes to the search from anywhere in the library, but not from where something is typed', async () => {
  const { page, errors } = await openLibrary()
  const box = page.getByRole('searchbox', { name: 'Search scores' })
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
