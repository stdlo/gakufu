// The fingering window, and how it shares the screen with everything else that
// stands beside the score, over it, and under it.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Locator, Page } from 'playwright'
import {
  assertPageShown,
  minuetPages,
  minuetScore,
  openApp,
  openFrom,
  openInMore,
  openSample,
  switchPiano,
} from './editorPage.ts'
import { openApp as openByTouch, press, swipe, troubles } from './phonePage.ts'

type Size = [width: number, height: number]
type Point = [x: number, y: number]
type At = 'float' | 'left' | 'right' | 'bottom'
type Box = { x: number; y: number; width: number; height: number }

const LAPTOP: Size = [1280, 720]
const WIDE_DESK: Size = [1920, 1080]

function fingering(page: Page): Locator {
  return page.getByRole('complementary', { name: 'Fingering' })
}

function title(page: Page): Locator {
  return fingering(page).getByRole('heading', { name: 'Fingering' })
}

// Resolves once the screen shows what was last done. The window is measured as
// a frame is drawn.
function drawn(page: Page): Promise<void> {
  return page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      }),
  )
}

async function boxOf(shown: Locator): Promise<Box> {
  await drawn(shown.page())
  const box = await shown.boundingBox()
  assert.ok(box)
  return box
}

async function openAt(size: Size) {
  const opened = await openApp()
  const [width, height] = size
  await opened.page.setViewportSize({ width, height })
  return opened
}

// Opens a sample with the fingering window, which a guitar's may have already.
async function openWith(size: Size, sample: string) {
  const opened = await openAt(size)
  await openSample(opened.page, sample)
  await showFingering(opened.page)
  return opened
}

async function showFingering(page: Page): Promise<void> {
  if ((await fingering(page).count()) === 0) await page.keyboard.press('p')
  await fingering(page).locator('.hand svg').first().waitFor()
}

async function isAt(page: Page, at: At): Promise<void> {
  await page.locator(`.window[data-at="${at}"]`).waitFor()
}

// Takes the window by its title and carries it to a point of the screen, still
// holding it there.
async function carry(page: Page, [x, y]: Point): Promise<void> {
  const from = await boxOf(title(page))
  await page.mouse.move(from.x + 20, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(x, y, { steps: 5 })
}

async function dragTo(page: Page, to: Point): Promise<void> {
  await carry(page, to)
  await page.mouse.up()
}

// Where on the screen the window docks at each edge, and where it floats.
async function putAt(page: Page, at: At): Promise<void> {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 }
  const points: Record<At, Point> = {
    left: [4, height / 2],
    right: [width - 4, height / 2],
    bottom: [width / 2, height - 30],
    float: [width / 2, height / 2],
  }
  await dragTo(page, points[at])
  await isAt(page, at)
}

// Has the window show another instrument besides the score's own.
async function showAlso(page: Page, instruments: string): Promise<void> {
  await fingering(page)
    .getByRole('combobox', { name: 'Instruments' })
    .selectOption(instruments)
}

// The pairs of things on the screen that lie one over the other, but for a
// popover, whose edge is on the bar that has its opener.
async function overlapping(page: Page): Promise<string[]> {
  await drawn(page)
  return page.evaluate(() => {
    const things = {
      'top bar': '.bar.top',
      'editing bar': '.bar.edit',
      'click bar': '.bar.under',
      fingering: '.window',
      issues: '.issues',
      pages: '.source',
      piano: '.entry-piano',
      status: '.status',
      popover: '.popover:popover-open',
    }
    const shown = Object.entries(things).flatMap(([name, selector]) => {
      const box = document.querySelector(selector)?.getBoundingClientRect()
      return box ? [{ name, box }] : []
    })
    return shown.flatMap((one, index) =>
      shown.slice(index + 1).flatMap((other) => {
        const width =
          Math.min(one.box.right, other.box.right) -
          Math.max(one.box.left, other.box.left)
        const height =
          Math.min(one.box.bottom, other.box.bottom) -
          Math.max(one.box.top, other.box.top)
        const isOnItsBar =
          other.name === 'popover' && one.name.endsWith(' bar') && height < 6
        return width > 1 && height > 1 && !isOnItsBar
          ? [`${one.name} and ${other.name}`]
          : []
      }),
    )
  })
}

// How much of what is in the window is out of sight in it.
async function outOfSight(page: Page): Promise<number> {
  await drawn(page)
  return page
    .locator('.window-body')
    .evaluate((body) => body.scrollHeight - body.clientHeight)
}

for (const size of [LAPTOP, [1440, 900], WIDE_DESK, [2560, 1440]] as Size[]) {
  test(`no two things on the screen lie one over the other, wherever the fingering is put, on a screen ${size.join(' by ')}`, async () => {
    const { page, errors } = await openAt(size)
    await page
      .locator('input[type=file]')
      .setInputFiles([minuetPages, minuetScore])
    await assertPageShown(page)
    await page.locator('.report').getByRole('button', { name: 'Close' }).click()
    await showFingering(page)
    for (const at of ['float', 'left', 'bottom', 'right'] as const) {
      const isClear = async (what: string) =>
        assert.deepEqual(await overlapping(page), [], `${what}, ${at}`)
      await putAt(page, at)
      await isClear('viewing')
      for (const menu of ['Options', 'Help']) {
        await openFrom(page, menu)
        // It stands under its button, which is on the bar over the other.
        assert.deepEqual(
          await overlapping(page),
          ['editing bar and popover'],
          `${menu}, ${at}`,
        )
        await page.keyboard.press('Escape')
      }
      await page.keyboard.press('!')
      await page.locator('.issues').waitFor()
      await isClear('with the issues')

      await page.keyboard.press('e')
      await page.locator('.systems .vf-notehead').first().click({ force: true })
      await page.locator('.bar.under').waitFor()
      await isClear('with the bar that a click opens')
      assert.equal(
        await page
          .locator('.bar.under')
          .evaluate((bar) => bar.scrollWidth - bar.clientWidth),
        0,
        `all of the bar that a click opens is in sight, ${at}`,
      )
      await openInMore(page, 'Transpose')
      await isClear('with Transpose')
      await page.keyboard.press('Escape')
      await switchPiano(page)
      await page.locator('.entry-piano').waitFor()
      await isClear('with the piano keys')

      await switchPiano(page)
      await page
        .locator('.issues')
        .getByRole('button', { name: 'Close' })
        .click()
      await page.getByRole('button', { name: 'View', exact: true }).click()
    }
    assert.deepEqual(errors, [])
  })
}

test('a box that stays open makes way for a window that is docked where it is, and one that floats keeps clear of the box', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Ode to Joy')
  await page.keyboard.press('e')
  await openInMore(page, 'Transpose')
  for (const at of ['right', 'float', 'left', 'bottom'] as const) {
    await putAt(page, at)
    assert.deepEqual(await overlapping(page), [], at)
  }
  assert.deepEqual(errors, [])
})

test('the look-up of a chord opens beside the fingering window that it is opened from', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Ode to Joy')
  for (const at of ['right', 'float'] as const) {
    await putAt(page, at)
    const lookUp = fingering(page).getByRole('button', {
      name: 'Look up a chord',
    })
    await lookUp.click()
    await page.getByLabel('Name of the chord').fill('Am7')
    assert.deepEqual(await overlapping(page), [], at)
    await page.keyboard.press('Escape')
  }
  assert.deepEqual(errors, [])
})

for (const sample of ['Ode to Joy', 'Study in A minor', 'Jingle Bells']) {
  test(`the fingering window has all of ${sample} in sight on a laptop, wherever it is, with nothing to scroll to`, async () => {
    const { page, errors } = await openWith(LAPTOP, sample)
    for (const at of ['float', 'right', 'bottom'] as const) {
      await putAt(page, at)
      assert.equal(await outOfSight(page), 0, at)
    }
    assert.deepEqual(errors, [])
  })
}

test('a fingering window that floats by the edge of the screen leaves the page no wider than the screen', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Study in A minor')
  await isAt(page, 'float')
  await page.evaluate(() => window.scrollTo(100, 0))
  assert.equal(await page.evaluate(() => window.scrollX), 0)
  assert.deepEqual(errors, [])
})

test('the fingering window grows and shrinks with what is in it, up to the room there is, and then scrolls', async () => {
  const { page, errors } = await openWith(WIDE_DESK, 'Ode to Joy')
  const height = async () => (await boxOf(fingering(page))).height
  const ofKeys = await height()
  await showAlso(page, 'Piano + Guitar')
  await page.locator('.fretboard').waitFor()
  const ofBoth = await height()
  assert.ok(ofBoth > ofKeys + 150, `${ofBoth} after ${ofKeys}`)
  assert.equal(await outOfSight(page), 0)
  await showAlso(page, 'Piano')
  await page.locator('.fretboard').waitFor({ state: 'detached' })
  assert.equal(await height(), ofKeys)

  await showAlso(page, 'Piano + Guitar')
  await page.locator('.fretboard').waitFor()
  await page.setViewportSize({ width: 1280, height: 520 })
  assert.ok((await outOfSight(page)) > 0)
  assert.deepEqual(await overlapping(page), [])
  assert.deepEqual(errors, [])
})

test('the fingering window keeps its height as the notes go by', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Study in A minor')
  const heights = new Set<number>()
  for (let note = 0; note < 12; note += 1) {
    heights.add((await boxOf(fingering(page))).height)
    await page.keyboard.press('ArrowRight')
  }
  assert.equal(heights.size, 1)
  assert.deepEqual(errors, [])
})

test('the fingering window docks where it is dragged to an edge, shows that before it is let go, and floats when it is dragged off', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Ode to Joy')
  const sheet = page.locator('.sheet')
  const docksHere = page.locator('.docks-here')
  await isAt(page, 'float')
  assert.equal((await boxOf(sheet)).width, 1280)

  await carry(page, [1276, 300])
  const shownFirst = await boxOf(docksHere)
  await page.mouse.up()
  await isAt(page, 'right')
  const docked = await boxOf(fingering(page))
  assert.deepEqual(
    [shownFirst.x, shownFirst.y, shownFirst.width],
    [docked.x, docked.y, docked.width],
  )
  assert.equal(await docksHere.count(), 0)
  assert.equal((await boxOf(sheet)).width, 1280 - docked.width)

  await putAt(page, 'bottom')
  assert.equal((await boxOf(fingering(page))).width, 1280)
  await putAt(page, 'float')
  assert.equal((await boxOf(sheet)).width, 1280)
  assert.deepEqual(errors, [])
})

test('Escape puts the fingering window back where it was dragged from', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Ode to Joy')
  await putAt(page, 'right')
  const before = await boxOf(fingering(page))
  await carry(page, [600, 300])
  await isAt(page, 'float')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await isAt(page, 'right')
  assert.deepEqual(await boxOf(fingering(page)), before)
  assert.deepEqual(errors, [])
})

test('the fingering window stays where it was put for the next time, and on the screen when that gets smaller', async () => {
  const { page, errors } = await openWith([1440, 900], 'Ode to Joy')
  await putAt(page, 'float')
  const put = await boxOf(fingering(page))
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  await showFingering(page)
  assert.deepEqual(await boxOf(fingering(page)), put)

  await page.setViewportSize({ width: 900, height: 600 })
  await page.waitForFunction(() => {
    const box = document.querySelector('.window')?.getBoundingClientRect()
    return box && box.right <= 900 && box.bottom <= 600
  })
  assert.deepEqual(await overlapping(page), [])

  // A screen that is turned has a place of its own for it.
  await page.setViewportSize({ width: 1440, height: 900 })
  await putAt(page, 'left')
  await page.setViewportSize({ width: 900, height: 1440 })
  await isAt(page, 'float')
  await page.setViewportSize({ width: 1440, height: 900 })
  await isAt(page, 'left')
  assert.deepEqual(errors, [])
})

test('the fingering window is resized from its edges and corners, and beside the score from the edge next to it', async () => {
  const { page, errors } = await openWith([1440, 900], 'Study in A minor')
  const shown = fingering(page)
  const pull = async (edge: string, [x, y]: Point) => {
    const from = await boxOf(page.locator(`.window-edge[data-edge="${edge}"]`))
    const at = { x: from.x + from.width / 2, y: from.y + from.height / 2 }
    await page.mouse.move(at.x, at.y)
    await page.mouse.down()
    await page.mouse.move(at.x + x, at.y + y, { steps: 4 })
    await page.mouse.up()
  }
  await putAt(page, 'float')
  const before = await boxOf(shown)
  await pull('w', [-80, 0])
  const wider = await boxOf(shown)
  assert.deepEqual([wider.x, wider.width], [before.x - 80, before.width + 80])
  await pull('se', [40, -100])
  const lower = await boxOf(shown)
  assert.equal(lower.width, wider.width + 40)
  assert.ok(Math.abs(lower.height - (wider.height - 100)) <= 1)
  assert.deepEqual([lower.x, lower.y], [wider.x, wider.y])

  await putAt(page, 'right')
  const docked = await boxOf(shown)
  await pull('w', [-60, 0])
  assert.equal((await boxOf(shown)).width, docked.width + 60)
  assert.deepEqual(await overlapping(page), [])
  assert.deepEqual(errors, [])
})

test('the arrow keys on its title move, dock, undock, and resize the fingering window', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Ode to Joy')
  const shown = fingering(page)
  await putAt(page, 'float')
  const before = await boxOf(shown)
  await title(page).focus()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowUp')
  const moved = await boxOf(shown)
  assert.deepEqual([moved.x, moved.y], [before.x - 16, before.y - 16])
  await page.keyboard.press('Shift+ArrowRight')
  assert.equal((await boxOf(shown)).width, before.width + 16)

  for (let step = 0; step < 80; step += 1) {
    if ((await shown.getAttribute('data-at')) !== 'float') break
    await page.keyboard.press('ArrowRight')
  }
  await isAt(page, 'right')
  await page.keyboard.press('ArrowLeft')
  await isAt(page, 'float')
  assert.equal(
    await title(page).evaluate((shown) => shown === document.activeElement),
    true,
  )
  assert.deepEqual(errors, [])
})

test('the fingering window has one switch for the names, however many instruments it shows, and nothing that chooses a side', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Ode to Joy')
  await showAlso(page, 'Piano + Guitar')
  await page.locator('.fretboard').waitFor()
  assert.deepEqual(
    await fingering(page)
      .locator('header:not(.hand *)')
      .getByRole('button')
      .evaluateAll((buttons) =>
        buttons.map(
          (button) => button.getAttribute('aria-label') ?? button.textContent,
        ),
      ),
    ['Names', 'Look up a chord', 'Hide'],
  )
  assert.equal(await page.getByRole('button', { name: 'Names' }).count(), 1)
  assert.deepEqual(errors, [])
})

test(
  'a finger drags the fingering window off the bottom of a tablet and docks it at a side, and every button in it is a fingertip large',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen.'),
  async () => {
    const { page, errors } = await openByTouch(1180, 820)
    await openSample(page, 'Study in A minor')
    await press(page, 'Fingering')
    await isAt(page, 'bottom')
    const drawTo = async (x: number, y: number) => {
      const from = await boxOf(title(page))
      const at = { x: from.x + 20, y: from.y + from.height / 2 }
      await swipe(page, { from: at, to: { x, y } })
    }
    await drawTo(600, 300)
    await isAt(page, 'float')
    assert.deepEqual(await troubles(page), [])
    await drawTo(1176, 300)
    await isAt(page, 'right')
    assert.equal((await boxOf(page.locator('.sheet'))).width, 1180 - 360)
    assert.deepEqual(errors, [])
  },
)

test('a phone has the fingering at the bottom, by turns with the issues, with nothing to take hold of', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Ode to Joy')
  await putAt(page, 'left')
  await page.setViewportSize({ width: 390, height: 844 })
  await isAt(page, 'bottom')
  assert.equal(await page.locator('.window-edge').count(), 0)
  assert.equal(await title(page).getAttribute('tabindex'), null)
  await page.keyboard.press('!')
  await page.locator('.issues').waitFor()
  assert.equal(await fingering(page).count(), 0)
  assert.deepEqual(errors, [])
})

test('once the browser is too narrow for the fingering beside the issues, its button is off, and P shows it', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Ode to Joy')
  await page.keyboard.press('!')
  await page.locator('.issues').waitFor()
  await page.setViewportSize({ width: 780, height: 720 })
  await fingering(page).waitFor({ state: 'detached' })
  const button = page.getByRole('button', { name: 'Fingering', exact: true })
  assert.equal(await button.getAttribute('aria-pressed'), 'false')
  await page.keyboard.press('p')
  await fingering(page).waitFor()
  assert.equal(await page.locator('.issues').count(), 0)
  assert.equal(await button.getAttribute('aria-pressed'), 'true')
  assert.deepEqual(errors, [])
})

test('a menu on a phone has the whole screen, with the original pages open too', async () => {
  const { page, errors } = await openByTouch(390, 844)
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await assertPageShown(page)
  await press(page, 'Options')
  const menu = await boxOf(page.getByRole('dialog', { name: 'Options' }))
  assert.ok(menu.y < 60, `from ${menu.y}`)
  assert.ok(menu.height > 700, `${menu.height} high`)
  assert.deepEqual(errors, [])
})

test('a score is printed without the fingering window', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Study in A minor')
  for (const at of ['float', 'bottom'] as const) {
    await putAt(page, at)
    await page.emulateMedia({ media: 'print' })
    assert.equal(await fingering(page).isVisible(), false, at)
    assert.equal(await page.locator('.page').isVisible(), true, at)
    await page.emulateMedia({ media: 'screen' })
  }
  assert.deepEqual(errors, [])
})
