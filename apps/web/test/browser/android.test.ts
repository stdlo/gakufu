// The app on an Android phone and tablet: the look it starts in, and the size of
// what a finger presses.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Page } from 'playwright'
import { address, libraryListed, newContext } from './app.ts'
import { change, openSample, press } from './phonePage.ts'

// What Chrome calls itself on an Android phone, and on a large Android tablet,
// where it asks for the page a computer gets.
const ON_A_PHONE =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36'
const ON_A_LARGE_TABLET =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'

async function openAndroid({
  userAgent = ON_A_PHONE,
  width = 412,
  height = 915,
  hasTouch = true,
} = {}): Promise<{ page: Page; errors: string[] }> {
  const context = await newContext({
    userAgent,
    viewport: { width, height },
    hasTouch,
    isMobile: hasTouch,
  })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(address)
  await libraryListed(page)
  return { page, errors }
}

function lookWorn(page: Page) {
  return page.evaluate(() => document.documentElement.dataset.look)
}

test('an Android phone, and a large Android tablet that calls itself a computer, start in Material, and a Linux computer in Label', async () => {
  for (const [userAgent, hasTouch, look] of [
    [ON_A_PHONE, true, 'material'],
    [ON_A_LARGE_TABLET, true, 'material'],
    [ON_A_LARGE_TABLET, false, 'label'],
  ] as const) {
    const { page, errors } = await openAndroid({ userAgent, hasTouch })
    assert.equal(await lookWorn(page), look, userAgent)
    assert.deepEqual(errors, [])
  }
})

test('a look chosen on an Android phone stays, and Material is not fetched for it', async () => {
  const { page, errors } = await openAndroid()
  await press(page, 'Options')
  await page.getByRole('radio', { name: 'Riso' }).check()
  await page.locator(':root[data-look=riso]').waitFor()
  const fetched: string[] = []
  page.on('response', (response) => fetched.push(response.url()))
  await page.reload()
  await libraryListed(page)
  assert.equal(await lookWorn(page), 'riso')
  assert.deepEqual(
    fetched.filter((url) => /material[^/]*\.css$/.test(url)),
    [],
  )
  assert.deepEqual(errors, [])
})

// The buttons in sight that are lower than a finger needs on Android, which
// is 48 pixels.
function tooLow(page: Page, within: string): Promise<string[]> {
  return page.locator(within).evaluateAll((buttons) =>
    buttons
      .filter((button) => button.checkVisibility({ visibilityProperty: true }))
      .map((button) => ({
        name: button.getAttribute('aria-label') ?? button.textContent,
        height: button.getBoundingClientRect().height,
      }))
      .filter(({ height }) => height < 48)
      .map(({ name, height }) => `${name}: ${height}`),
  )
}

test('the buttons of the library, a score, and its tools are 48 pixels high on Android in every look', async () => {
  for (const look of ['label', 'material', 'riso', 'sheer']) {
    const { page, errors } = await openAndroid({ width: 360, height: 740 })
    await page.evaluate(
      (settings) => localStorage.setItem('gakufu.settings', settings),
      JSON.stringify({ look, circle: 'off' }),
    )
    await page.reload()
    await libraryListed(page)
    assert.equal(await lookWorn(page), look)
    assert.deepEqual(await tooLow(page, '.library > header button'), [], look)
    await openSample(page, 'Ode to Joy')
    assert.deepEqual(await tooLow(page, '.editor .bar button'), [], look)
    await change(page)
    assert.deepEqual(await tooLow(page, '.editor .tool'), [], look)
    assert.deepEqual(errors, [])
    await page.close()
  }
})
