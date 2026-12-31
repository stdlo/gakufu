// Going through a score beside the page it was read from, and ticking each
// measure as the same.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { BrowserContextOptions, Page } from 'playwright'
import { address, newContext } from './app.ts'
import { assertPageShown, minuetPages, minuetScore } from './editorPage.ts'
import { savedScore } from './savedScore.ts'

const TITLE = 'Minuet in A minor'

// The minuet of 30 measures, open with the page it was read from. It is offered
// to be compared by what a server said last, as with no network: what syncs is
// not there to say otherwise.
async function openMinuet(
  isOffered: boolean,
  options: BrowserContextOptions = {},
): Promise<Page> {
  const page = await (await newContext(options)).newPage()
  if (isOffered) {
    await page.addInitScript(() => {
      const server = 'https://server.invalid'
      const on = { compareMeasures: true }
      localStorage.setItem('gakufu.place', server)
      localStorage.setItem(
        'gakufu.features',
        JSON.stringify({ address: server, on }),
      )
    })
    await page.route('**/later/place/**', (route) => route.abort())
  }
  await page.goto(address)
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await assertPageShown(page)
  return page
}

const compareButton = (page: Page) =>
  page.getByRole('button', { name: /^Compare with the page/ })

const pane = (page: Page) =>
  page.getByRole('complementary', { name: 'Compare with the page' })

// The first of the minuet's measures is a pickup, which has no number.
const named = (page: Page, name: string) =>
  pane(page).getByRole('heading', { name, exact: true })

// The measures ticked in the score as it is stored, counted from 0.
async function ticked(page: Page): Promise<number[]> {
  const { measures } = await savedScore(page, TITLE)
  return [...measures.keys()].filter(
    (measure) => measures[measure]?.compared !== undefined,
  )
}

// Whether all of what is marked is seen in the box that shows it.
function isInSight(page: Page, mark: string, box: string): Promise<boolean> {
  return page.evaluate(
    ([mark, box]) => {
      const [inner, outer] = [mark, box].map((one) =>
        document.querySelector(one ?? '')?.getBoundingClientRect(),
      )
      return (
        inner !== undefined &&
        outer !== undefined &&
        inner.left >= outer.left &&
        inner.right <= outer.right &&
        inner.top >= outer.top &&
        inner.bottom <= outer.bottom
      )
    },
    [mark, box],
  )
}

const TOUCH = { hasTouch: true, isMobile: true }
const SCREENS: [string, BrowserContextOptions][] = [
  ['a computer', { viewport: { width: 1440, height: 900 } }],
  ['a tablet', { viewport: { width: 820, height: 1180 }, ...TOUCH }],
  ['a phone', { viewport: { width: 390, height: 844 }, ...TOUCH }],
]

for (const [screen, options] of SCREENS) {
  test(`on ${screen} one press ticks a measure and goes to the next, which is whole on the page and in the score`, async () => {
    const page = await openMinuet(true, options)
    await page.getByRole('button', { name: 'Options' }).click()
    await compareButton(page).click()
    for (const next of [1, 2, 3, 4, 5]) {
      await page.getByRole('button', { name: 'Same as page' }).click()
      await named(page, `Measure ${next}`).waitFor()
      assert.equal(
        await isInSight(page, '.close-up .current', '.close-up'),
        true,
      )
      assert.equal(await isInSight(page, '.overlay .comparing', '.sheet'), true)
    }
    assert.deepEqual(await ticked(page), [0, 1, 2, 3, 4])
    await pane(page).getByText('5 of 30 compared').waitFor()
  })
}

test('keys go through the measures, take a tick back, and tick several at once, and the library says how many are compared until all are', async () => {
  const page = await openMinuet(true)
  for (const key of ['=', '=', '=']) await page.keyboard.press(key)
  await named(page, 'Measure 2').waitFor()
  await page.keyboard.press('ArrowLeft')
  await pane(page).getByText('✓ Compared').waitFor()
  await page.keyboard.press('Backspace')
  await pane(page).getByText('1 of 30 compared').waitFor()
  await page.keyboard.press('Shift+ArrowRight')
  await named(page, 'Measures 1–2').waitFor()
  await page.keyboard.press('=')
  await named(page, 'Measure 3').waitFor()
  assert.deepEqual(await ticked(page), [0, 1, 2])

  const row = page.getByRole('link', { name: /^Minuet/ })
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await row.getByText('3 of 30 compared').waitFor()
  await row.click()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await page.locator('.overlay .tick').count(), 0)
  await page.keyboard.press('=')
  await named(page, 'Measure 3').waitFor()
  for (let left = 27; left > 0; left -= 1) await page.keyboard.press('=')
  await pane(page).getByText('True copy').waitFor()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await row.getByText('True copy · 30 measures').waitFor()
})

test('a pointer drawn over measures of the page has all of them compared at once', async () => {
  const page = await openMinuet(true)
  await page.keyboard.press('=')
  await named(page, 'Pickup measure').waitFor()
  const middle = async (measure: number) => {
    const at = await page.locator(`[data-measure="${measure}"]`).boundingBox()
    assert.ok(at)
    return [at.x + at.width / 2, at.y + at.height / 2] as const
  }
  await page.mouse.move(...(await middle(1)))
  await page.mouse.down()
  await page.mouse.move(...(await middle(2)))
  await page.mouse.up()
  await named(page, 'Measures 1–2').waitFor()
  await page.keyboard.press('=')
  await named(page, 'Measure 3').waitFor()
  assert.deepEqual(await ticked(page), [1, 2])
})

test('an issue of the measure that is compared is told and settled there, which ticks nothing, and a tick settles no issue', async () => {
  const page = await openMinuet(true)
  const left = (count: number) =>
    page.getByRole('button', { name: `${count} issues`, exact: true })
  await page.keyboard.press('=')
  await named(page, 'Pickup measure').waitFor()
  const doubt = pane(page).getByText('Pickup measure: notes may be misread.')
  await doubt.waitFor()
  await left(4).waitFor()
  await page.keyboard.press('=')
  await doubt.waitFor({ state: 'detached' })
  await left(4).waitFor()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Backspace')
  await pane(page).getByRole('button', { name: 'Fine as written' }).click()
  await doubt.waitFor({ state: 'detached' })
  await left(3).waitFor()
  assert.deepEqual(await ticked(page), [])
})

test('nothing of comparing is printed, and whoever is not offered it sees none of it in a score that keeps its ticks', async () => {
  const page = await openMinuet(true)
  for (const key of ['=', '=', '=']) await page.keyboard.press(key)
  await named(page, 'Measure 2').waitFor()
  assert.equal(await page.locator('.overlay .tick').count(), 2)
  const seen = (what: string) =>
    page
      .locator(what)
      .evaluateAll((all) => all.filter((one) => one.checkVisibility()).length)
  const marks = '.compare, .cells.comparing, .comparing, .tick'
  assert.notEqual(await seen(marks), 0)
  await page.emulateMedia({ media: 'print' })
  assert.equal(await seen(marks), 0)
  await page.emulateMedia({ media: 'screen' })

  await page.addInitScript(() => localStorage.removeItem('gakufu.features'))
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('=')
  assert.equal(await page.locator(marks).count(), 0)
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByRole('button', { name: 'Save a copy' }).waitFor()
  assert.equal(await compareButton(page).count(), 0)
  assert.deepEqual(await ticked(page), [0, 1])
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  const row = page.getByRole('link', { name: /^Minuet/ })
  await row.getByText('30 measures').waitFor()
  assert.equal(await row.getByText('compared').count(), 0)
})
