// The app on an Android phone and tablet: the size of what a finger presses.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Page } from 'playwright'
import { address, libraryListed, newContext } from './app.ts'
import { change, openSample } from './phonePage.ts'

// What Chrome calls itself on an Android phone.
const ON_A_PHONE =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36'

async function openAndroid(): Promise<{ page: Page; errors: string[] }> {
  const context = await newContext({
    userAgent: ON_A_PHONE,
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    isMobile: true,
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
  for (const look of ['label', 'riso', 'sheer']) {
    const { page, errors } = await openAndroid()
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
