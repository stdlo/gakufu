// The app on an Android phone and tablet: the look it starts in, the size of
// what a finger presses, and the system's own way back.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Page } from 'playwright'
import { address, libraryListed, newContext } from './app.ts'
import { opened } from './circlePage.ts'
import { change, keepCircle, openSample, press } from './phonePage.ts'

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
  circle = 'off' as 'on' | 'off',
} = {}): Promise<{ page: Page; errors: string[] }> {
  const context = await newContext({
    userAgent,
    viewport: { width, height },
    hasTouch,
    isMobile: hasTouch,
  })
  await keepCircle(context, circle)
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

const hearsBack = chromiumOnly(
  'Only Chromium says when the system’s way back is taken',
)

// The system's way back. The browser takes an Escape for the same, and asks
// what is open to close, and the page is kept from hearing of the key itself.
// The browser says a moment after a popover opens that it has, which a test is
// quick enough to come before and a hand is not.
async function goBack(page: Page): Promise<void> {
  await page.evaluate(async () => {
    window.addEventListener(
      'keydown',
      (event) => event.stopImmediatePropagation(),
      { capture: true, once: true },
    )
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    await frame()
    await frame()
  })
  await page.keyboard.press('Escape')
}

test(
  'the way back on Android closes what is open over a score and stays on the score',
  hearsBack,
  async () => {
    const { page, errors } = await openAndroid()
    await openSample(page, 'Ode to Joy')
    const score = page.url()
    await press(page, 'Options')
    const options = page.getByRole('dialog', { name: 'Options' })
    await options.waitFor()
    await goBack(page)
    await options.waitFor({ state: 'hidden' })
    await change(page)
    await press(page, 'More to put on or do')
    const more = page.locator('.plus-sheet')
    await more.waitFor()
    await goBack(page)
    await more.waitFor({ state: 'detached' })
    await change(page, 'Transpose')
    const transpose = page.getByRole('dialog', { name: 'Transpose' })
    await transpose.waitFor()
    await goBack(page)
    await transpose.waitFor({ state: 'hidden' })
    assert.equal(page.url(), score)
    assert.deepEqual(errors, [])
  },
)

test(
  'the way back on Android goes from an inner circle to the outer one and then closes it',
  hearsBack,
  async () => {
    const { page, errors } = await openAndroid({ circle: 'on' })
    await openSample(page, 'Ode to Joy')
    await press(page, 'What to do')
    await opened(page)
    const circle = page.getByRole('menu')
    const outer = await circle.getAttribute('aria-label')
    await circle.locator('[aria-haspopup=menu]').first().tap()
    await page.waitForFunction(
      (name) =>
        document.querySelector('[role=menu]')?.getAttribute('aria-label') !==
        name,
      outer,
    )
    await goBack(page)
    await page.getByRole('menu', { name: outer ?? '', exact: true }).waitFor()
    await goBack(page)
    await circle.waitFor({ state: 'detached' })
    assert.deepEqual(errors, [])
  },
)

test(
  'the way back on Android closes a song’s menu and the search of the library',
  hearsBack,
  async () => {
    const { page, errors } = await openAndroid()
    await page.getByRole('button', { name: 'More for Ode to Joy' }).tap()
    const menu = page.getByRole('menu')
    await menu.waitFor()
    await goBack(page)
    await menu.waitFor({ state: 'hidden' })
    await press(page, 'Search')
    const search = page.getByRole('searchbox')
    await search.waitFor()
    await goBack(page)
    await search.waitFor({ state: 'hidden' })
    assert.equal(
      await page.getByRole('link', { name: /Ode to Joy/ }).count(),
      1,
    )
    assert.deepEqual(errors, [])
  },
)
