// The fingering window, and how it shares the screen with everything else that
// stands beside the score, over it, and under it.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Locator, Page } from 'playwright'
import {
  assertPageShown,
  chooseInWindow,
  minuetPages,
  minuetScore,
  openApp,
  openFrom,
  openPanel,
  openSample,
  showAlso,
  switchPiano,
} from './editorPage.ts'
import {
  change,
  openApp as openByTouch,
  press,
  swipe,
  troubles,
} from './phonePage.ts'

type Size = [width: number, height: number]
type Point = [x: number, y: number]
type At = 'float' | 'left' | 'right' | 'bottom'
type Box = { x: number; y: number; width: number; height: number }

const LAPTOP: Size = [1280, 720]
const WIDE_DESK: Size = [1920, 1080]

const WORKED_ON = '.overlay :is(.measure, .selected, .cursor)'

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

async function openDots(page: Page): Promise<Locator> {
  await fingering(page).getByRole('button', { name: 'Settings' }).click()
  const menu = page.getByRole('menu', { name: 'Settings' })
  await menu.waitFor()
  return menu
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

type Handle = 'n' | 'e' | 's' | 'w' | 'ne' | 'se' | 'sw' | 'nw'

// A point on an edge or a corner of the window, so many pixels outside it.
async function onEdge(page: Page, edge: Handle, out = 0): Promise<Point> {
  const { x, y, width, height } = await boxOf(fingering(page))
  const across = { w: -out, e: width + out }
  const down = { n: -out, s: height + out }
  const isWest = edge.includes('w')
  const isNorth = edge.includes('n')
  const isAcross = isWest || edge.includes('e')
  const isDown = isNorth || edge.includes('s')
  return [
    x + (isAcross ? across[isWest ? 'w' : 'e'] : width / 2),
    y + (isDown ? down[isNorth ? 'n' : 's'] : height / 2),
  ]
}

// Draws an edge or a corner of the window along by so much.
async function pull(page: Page, edge: Handle, [x, y]: Point): Promise<void> {
  const at = await onEdge(page, edge)
  await page.mouse.move(...at)
  await page.mouse.down()
  await page.mouse.move(at[0] + x, at[1] + y, { steps: 4 })
  await page.mouse.up()
}

// Whether a window lies over the mark on what is worked on, or while the
// score plays over the line at what sounds, or the mark is off the page.
function isHidden(page: Page, mark: string): Promise<boolean> {
  return page.evaluate((mark) => {
    const sheet = document.querySelector('.sheet')?.getBoundingClientRect()
    const windows = [...document.querySelectorAll('.window')].map((one) =>
      one.getBoundingClientRect(),
    )
    const at = [...document.querySelectorAll(mark)]
      .find((one) => one.checkVisibility())
      ?.getBoundingClientRect()
    if (!sheet || windows.length === 0 || !at) throw new Error(`No ${mark}`)
    const isUnder = windows.some(
      (over) =>
        at.left < over.right &&
        at.right > over.left &&
        at.top < over.bottom &&
        at.bottom > over.top,
    )
    return isUnder || at.bottom < sheet.top || at.top > sheet.bottom
  }, mark)
}

// Has the window show another instrument besides the score's own.
// The pairs of things on the screen that lie one over the other, but for a
// popover, whose edge is on the bar that has its opener.
async function overlapping(page: Page): Promise<string[]> {
  await drawn(page)
  return page.evaluate(() => {
    const things = {
      'top bar': '.bar.top',
      'editing bar': '.bar.edit',
      fingering: '.window[data-name=fingering]',
      tuner: '.window[data-name=tuner]',
      metronome: '.window[data-name=metronome]',
      issues: '.issues',
      pages: '.source',
      piano: '.window[data-name=piano]',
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
      await openPanel(page, 'Transpose')
      await isClear('with Transpose')
      await page.keyboard.press('Escape')
      await switchPiano(page)
      await page.locator('.entry-piano').waitFor()
      await isClear('with the piano')

      await switchPiano(page)
      await page
        .locator('.issues')
        .getByRole('button', { name: 'Close' })
        .click()
      await page.getByRole('button', { name: 'Edit', exact: true }).click()
    }
    assert.deepEqual(errors, [])
  })
}

async function openTool(page: Page, tool: string): Promise<void> {
  await openFrom(page, 'Options')
  await page.getByRole('button', { name: 'Tools' }).click()
  await page.getByRole('menu', { name: 'Tools' }).getByText(tool).click()
  await page.getByRole('complementary', { name: tool }).waitFor()
}

// The names of the windows that are open, as they are on the page.
function windowsOpen(page: Page): Promise<string[]> {
  return page.locator('.window > header h2').allInnerTexts()
}

test('the tuner and the metronome open over the score clear of one another, of the fingering and the piano, and of the note worked on', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Ode to Joy')
  await page.keyboard.press('e')
  await openTool(page, 'Tuner')
  assert.deepEqual(await overlapping(page), [])
  await openTool(page, 'Metronome')
  assert.deepEqual(await overlapping(page), [])
  // The score has its arrow keys with a tool open.
  for (let step = 0; step < 45; step += 1) {
    await page.keyboard.press('ArrowRight')
    // One window goes out of the way of the note, and another then of that one.
    for (const _ of ['page', 'one', 'other']) await drawn(page)
    assert.equal(await isHidden(page, WORKED_ON), false, `step ${step}`)
  }
  await switchPiano(page)
  await page.locator('.entry-piano').waitFor()
  assert.deepEqual(await overlapping(page), [])
  assert.deepEqual(errors, [])
})

test('a window that finds no free place has the one opened longest ago give way, which the status line says, and none lies over another', async () => {
  const { page, errors } = await openAt([1024, 640])
  await openSample(page, 'Ode to Joy')
  const status = page.locator('.status')
  await openTool(page, 'Tuner')
  await openTool(page, 'Metronome')
  assert.deepEqual(await overlapping(page), [])
  await page.keyboard.press('p')
  await status.getByText('Tuner closed to make room.').waitFor()
  assert.deepEqual(await windowsOpen(page), ['Fingering', 'Metronome'])
  assert.deepEqual(await overlapping(page), [])
  await switchPiano(page)
  assert.deepEqual(await windowsOpen(page), ['Fingering', 'Piano', 'Metronome'])
  assert.deepEqual(await overlapping(page), [])
  await openTool(page, 'Tuner')
  await status.getByText('Metronome closed to make room.').waitFor()
  assert.deepEqual(await windowsOpen(page), ['Fingering', 'Piano', 'Tuner'])
  assert.deepEqual(await overlapping(page), [])

  // A window of the browser that is made smaller has room for fewer.
  await page.setViewportSize({ width: 820, height: 600 })
  await status.getByText('Fingering closed to make room.').waitFor()
  assert.deepEqual(await windowsOpen(page), ['Piano', 'Tuner'])
  assert.deepEqual(await overlapping(page), [])
  assert.deepEqual(errors, [])
})

test('a window that is put where it leaves another no place stays there, and the other gives way once it is let go', async () => {
  const { page, errors } = await openAt([900, 640])
  await openSample(page, 'Ode to Joy')
  await openTool(page, 'Tuner')
  await openTool(page, 'Metronome')
  const heading = page.getByRole('heading', { name: 'Tuner' })
  const { x, y } = await boxOf(heading)
  await page.mouse.move(x + 20, y + 8)
  await page.mouse.down()
  await page.mouse.move(x - 257, y + 8, { steps: 4 })
  await drawn(page)
  assert.deepEqual(await windowsOpen(page), ['Tuner', 'Metronome'])
  await page.mouse.up()
  await page
    .locator('.status')
    .getByText('Metronome closed to make room.')
    .waitFor()
  assert.deepEqual(await windowsOpen(page), ['Tuner'])
  assert.ok(Math.abs((await boxOf(heading)).x - (x - 277)) < 2)
  assert.deepEqual(errors, [])
})

test('a box that stays open makes way for a window that is docked where it is, and one that floats keeps clear of the box', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Ode to Joy')
  await page.keyboard.press('e')
  await openPanel(page, 'Transpose')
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
    await chooseInWindow(page, 'Look up a chord')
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
  await showAlso(page, 'guitar')
  await page.locator('.fretboard').waitFor()
  const ofBoth = await height()
  assert.ok(ofBoth > ofKeys + 150, `${ofBoth} after ${ofKeys}`)
  assert.equal(await outOfSight(page), 0)
  await showAlso(page)
  await page.locator('.fretboard').waitFor({ state: 'detached' })
  assert.equal(await height(), ofKeys)

  await showAlso(page, 'guitar', 'piano', 'recorder')
  await page.locator('.now-and-next').waitFor()
  await page.setViewportSize({ width: 1280, height: 520 })
  assert.ok((await outOfSight(page)) > 0)
  assert.deepEqual(await overlapping(page), [])
  assert.deepEqual(errors, [])
})

// Goes through the notes of the first measures, some of which are too low for a
// recorder, which says so in a line more, and has what `look` finds at each.
async function throughNotes<Found>(
  page: Page,
  look: () => Promise<Found>,
): Promise<Found[]> {
  await page.keyboard.press('Home')
  const found: Found[] = []
  const tooLow = new Set<boolean>()
  for (let note = 0; note < 20; note += 1) {
    await drawn(page)
    found.push(await look())
    tooLow.add((await fingering(page).getByText('is too low').count()) > 0)
    await page.keyboard.press('ArrowRight')
  }
  assert.equal(tooLow.size, 2, 'some notes are too low and others not')
  return found
}

test('nothing in the fingering window moves as the notes go by', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Study in A minor')
  await showAlso(page, 'guitar', 'piano', 'recorder')
  await page.locator('.now-and-next').waitFor()
  for (const at of ['float', 'right', 'bottom'] as const) {
    await putAt(page, at)
    const places = await throughNotes(page, () =>
      fingering(page).evaluate((shown) => {
        const { left, top } = shown.getBoundingClientRect()
        const kept =
          'h2, button:not(.shapes *, [role=menu] *), .shapes, .drawing, .drawing svg'
        const boxes = [...shown.querySelectorAll(kept)]
          .map((one) => one.getBoundingClientRect())
          .map(({ x, y, width, height }) =>
            [x - left, y - top, width, height].map(Math.round).join(),
          )
        const keys = [...shown.querySelectorAll('.hand-keys text')]
          .map(({ textContent }) => textContent)
          .filter((name) => /^C\d$/.test(name))
        return [...boxes, ...keys].join(' ')
      }),
    )
    assert.equal(new Set(places).size, 1, at)
  }
  assert.deepEqual(errors, [])
})

test('the buttons over a neck stay where they are, however long the name of what is played', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Study in A minor')
  const hear = fingering(page).getByRole('button', { name: 'Play this' })
  const { x } = await boxOf(hear)
  // The last measure has a chord in place of single notes.
  await page.keyboard.press('End')
  await fingering(page).locator('.played', { hasText: 'Am' }).waitFor()
  assert.equal((await boxOf(hear)).x, x)
  assert.deepEqual(errors, [])
})

test('on a phone the fingering holds the height of the highest it has been as the notes go by', async () => {
  const { page, errors } = await openWith([390, 844], 'Study in A minor')
  await showAlso(page, 'guitar', 'piano', 'recorder')
  await page.locator('.now-and-next').waitFor()
  const height = () =>
    page.locator('.window-body').evaluate((body) => body.scrollHeight)
  await throughNotes(page, height)
  assert.equal(new Set(await throughNotes(page, height)).size, 1)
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

test('whichever edge or corner of the fingering window is drawn along follows the pointer up to the room there is, and what is in it grows with it', async () => {
  const { page, errors } = await openWith([1440, 900], 'Study in A minor')
  const shown = fingering(page)
  const neck = page.locator('.fretboard')
  await putAt(page, 'float')
  await dragTo(page, [500, 220])
  // It fits what is in it, to less than a pixel, until it is drawn along.
  await pull(page, 'n', [0, -1])
  const before = await boxOf(shown)
  const neckBefore = await boxOf(neck)
  await pull(page, 'w', [-80, 0])
  const wider = await boxOf(shown)
  assert.deepEqual(
    [wider.x, wider.width, wider.height],
    [before.x - 80, before.width + 80, before.height],
  )
  await pull(page, 'n', [0, -100])
  const higher = await boxOf(shown)
  assert.deepEqual(
    [higher.y, higher.height],
    [wider.y - 100, wider.height + 100],
  )
  await pull(page, 'se', [100, 100])
  const larger = await boxOf(shown)
  assert.deepEqual(larger, {
    ...higher,
    width: higher.width + 100,
    height: higher.height + 100,
  })
  const neckAfter = await boxOf(neck)
  assert.ok(neckAfter.width > 1.3 * neckBefore.width)
  assert.ok(neckAfter.height > 1.3 * neckBefore.height)
  assert.equal(await outOfSight(page), 0)

  // It is drawn back the same way, and nothing in it is cut off.
  await pull(page, 'se', [-100, -100])
  assert.deepEqual(await boxOf(shown), higher)
  assert.equal(await outOfSight(page), 0)
  assert.deepEqual(errors, [])
})

test('an edge of the fingering window answers a mouse 8 pixels inside it and outside, and its corners further in and in sight', async () => {
  const { page, errors } = await openWith([1440, 900], 'Study in A minor')
  await putAt(page, 'float')
  await dragTo(page, [500, 300])
  const edgeAt = async (edge: Handle, out: number) =>
    page.evaluate(
      ([x, y]) =>
        document
          .elementFromPoint(x, y)
          ?.closest('.window-edge')
          ?.getAttribute('data-edge'),
      await onEdge(page, edge, out),
    )
  for (const edge of ['n', 'e', 's', 'w'] as const) {
    assert.equal(await edgeAt(edge, 8), edge)
    assert.equal(await edgeAt(edge, -8), edge)
  }
  for (const corner of ['ne', 'se', 'sw', 'nw'] as const) {
    assert.equal(await edgeAt(corner, 7), corner)
    assert.equal(await edgeAt(corner, -11), corner)
    const line = await page
      .locator(`.window-edge[data-edge="${corner}"]`)
      .evaluate((shown) => getComputedStyle(shown, '::after').borderColor)
    assert.doesNotMatch(line, /, 0\)|transparent/)
  }
  assert.deepEqual(errors, [])
})

test('while an edge of the fingering window is drawn along, what is in it keeps its arrangement, its lines, its keys, and its frets, but for one change', async () => {
  const { page, errors } = await openWith([1440, 900], 'Study in A minor')
  await showAlso(page, 'guitar', 'piano', 'recorder')
  await page.locator('.hand-keys').waitFor()
  // What is in the window, but for its drawings: how high each is, and how far
  // from the nearer sides of the window.
  const look = () =>
    page.evaluate(() => {
      const shown = document.querySelector<HTMLElement>('.window')
      const body = shown?.querySelector<HTMLElement>('.window-body')
      if (!shown || !body) throw new Error('No window')
      const frame = shown.getBoundingClientRect()
      const words = shown.querySelectorAll('button, select, h2, .played')
      return {
        shape: shown.dataset.shape,
        width: frame.width,
        height: frame.height,
        scrollBar: body.offsetWidth - body.clientWidth,
        octaves: shown.querySelectorAll('.hand-keys text').length,
        frets: shown
          .querySelector('.fretboard .fret')
          ?.getAttribute('d')
          ?.split('M').length,
        lines: [...words].map((one) =>
          Math.round(one.getBoundingClientRect().height),
        ),
      }
    })
  await pull(page, 'n', [0, 240])
  const [x, y] = await onEdge(page, 'w')
  await page.mouse.move(x, y)
  await page.mouse.down()
  const seen: Awaited<ReturnType<typeof look>>[] = []
  for (let step = 0; step <= 60; step += 1) {
    await page.mouse.move(x - (step * (x - 14)) / 60, y)
    await drawn(page)
    seen.push(await look())
  }
  await page.mouse.up()
  const [first] = seen
  assert.ok(first)
  const { lines, scrollBar, octaves, frets } = first
  assert.ok((seen.at(-1)?.width ?? 0) > first.width + 800)
  const changes = seen.filter((one, at) => one.shape !== seen[at - 1]?.shape)
  assert.deepEqual(
    changes.map(({ shape }) => shape),
    ['tall', 'wide'],
  )
  for (const { shape, width, height, ...same } of seen) {
    assert.deepEqual(
      same,
      { lines, scrollBar, octaves, frets },
      `${shape} at ${width} by ${height}`,
    )
  }
  assert.deepEqual(errors, [])
})

test('the size that the fingering window is given by hand is kept for the next time, until a double press on an edge or docking it has it fit what is in it', async () => {
  const { page, errors } = await openWith([1440, 900], 'Study in A minor')
  const shown = fingering(page)
  await putAt(page, 'float')
  const { width, height } = await boxOf(shown)
  await pull(page, 'nw', [-100, -90])
  const larger = await boxOf(shown)
  assert.equal(larger.width, width + 100)
  assert.ok(Math.abs(larger.height - (height + 90)) < 1)
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  await showFingering(page)
  assert.deepEqual(await boxOf(shown), larger)

  await page.mouse.dblclick(...(await onEdge(page, 'e')))
  const fitting = await boxOf(shown)
  assert.deepEqual([fitting.width, fitting.height], [width, height])

  await pull(page, 'nw', [-100, -90])
  await putAt(page, 'right')
  await putAt(page, 'float')
  const undocked = await boxOf(shown)
  assert.deepEqual([undocked.width, undocked.height], [width, height])
  assert.deepEqual(errors, [])
})

test('a fingering window that only its width was changed of has all its height again once the screen has room for it', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Ode to Joy')
  await showAlso(page, 'guitar', 'piano', 'recorder')
  await page.locator('.now-and-next').waitFor()
  await page.setViewportSize({ width: 1920, height: 1080 })
  const { height } = await boxOf(fingering(page))
  await page.setViewportSize({ width: 1280, height: 720 })
  const low = await boxOf(fingering(page))
  assert.ok(low.height < height)
  await title(page).focus()
  await page.keyboard.press('Shift+ArrowLeft')
  assert.equal((await boxOf(fingering(page))).width, low.width - 16)
  await page.setViewportSize({ width: 1920, height: 1080 })
  assert.ok((await boxOf(fingering(page))).height > low.height + 40)
  assert.equal(await outOfSight(page), 0)
  assert.deepEqual(errors, [])
})

test('the fingering window opens low at the bottom, with what is in it side by side, and is made higher there and at a side wider by the edge next to the score, for the next time too', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Study in A minor')
  const shown = fingering(page)
  const neck = page.locator('.fretboard')
  await putAt(page, 'bottom')
  const low = await boxOf(shown)
  assert.ok(low.height <= 720 / 4, `${low.height}`)
  const neckLow = await boxOf(neck)
  const shapes = await boxOf(page.locator('.shapes'))
  assert.ok(neckLow.width < 1280 / 2)
  assert.ok(shapes.x > neckLow.x + neckLow.width)

  await pull(page, 'n', [0, -100])
  const higher = await boxOf(shown)
  assert.equal(higher.height, low.height + 100)
  assert.equal(higher.y + higher.height, low.y + low.height)
  assert.ok((await boxOf(neck)).height > neckLow.height + 50)
  await title(page).focus()
  await page.keyboard.press('Shift+ArrowDown')
  assert.equal((await boxOf(shown)).height, higher.height - 16)
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  await showFingering(page)
  assert.equal((await boxOf(shown)).height, higher.height - 16)

  await putAt(page, 'right')
  const docked = await boxOf(shown)
  await pull(page, 'w', [-60, 0])
  assert.equal((await boxOf(shown)).width, docked.width + 60)
  assert.equal((await boxOf(page.locator('.sheet'))).width, 860)
  assert.deepEqual(await overlapping(page), [])
  await page.keyboard.press('Shift+ArrowRight')
  await title(page).focus()
  await page.keyboard.press('Shift+ArrowRight')
  assert.equal((await boxOf(shown)).width, docked.width + 44)
  assert.deepEqual(errors, [])
})

test('beside the original pages the fingering window is made no wider than leaves it at its side, and under them it is made higher and not wider', async () => {
  const { page, errors } = await openAt(LAPTOP)
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await assertPageShown(page)
  await showFingering(page)
  const shown = fingering(page)
  const edges = () =>
    page
      .locator('.window-edge')
      .evaluateAll((all) => all.map((one) => one.getAttribute('data-edge')))
  await putAt(page, 'right')
  assert.deepEqual(await edges(), ['w'])
  await pull(page, 'w', [-150, 0])
  await isAt(page, 'right')
  assert.equal((await boxOf(shown)).width, 400)
  await title(page).focus()
  await page.keyboard.press('Shift+ArrowRight')
  assert.equal((await boxOf(shown)).width, 384)

  // This narrow a screen has it under the pages at the left.
  await page.setViewportSize({ width: 1024, height: 720 })
  await isAt(page, 'left')
  assert.deepEqual(await edges(), ['n'])
  const under = await boxOf(shown)
  await pull(page, 'n', [0, -40])
  const higher = await boxOf(shown)
  assert.deepEqual(
    [higher.width, higher.height],
    [under.width, under.height + 40],
  )
  await title(page).focus()
  await page.keyboard.press('Shift+ArrowRight')
  assert.deepEqual(await boxOf(shown), higher)
  await page.keyboard.press('ArrowRight')
  await isAt(page, 'float')
  assert.deepEqual(errors, [])
})

test('the dots on its title dock the fingering window at any edge, have it float where it was, and mark where it is', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Ode to Joy')
  await putAt(page, 'float')
  const before = await boxOf(fingering(page))
  for (const [name, at] of [
    ['Left', 'left'],
    ['Bottom', 'bottom'],
    ['Right', 'right'],
    ['Float', 'float'],
  ] as const) {
    await chooseInWindow(page, name)
    await isAt(page, at)
    await openDots(page)
    assert.deepEqual(
      await page
        .getByRole('menuitemradio', { checked: true })
        .allTextContents(),
      [name],
    )
    await page.keyboard.press('Escape')
  }
  assert.deepEqual(await boxOf(fingering(page)), before)
  assert.deepEqual(errors, [])
})

test('the menu of the fingering window fits it to what is in it, is worked by the keys, and stays on the screen at every edge', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Ode to Joy')
  await putAt(page, 'float')
  const { width, height } = await boxOf(fingering(page))
  await pull(page, 'nw', [-100, -90])
  await chooseInWindow(page, 'Fit to what is in it')
  const fitting = await boxOf(fingering(page))
  assert.deepEqual([fitting.width, fitting.height], [width, height])

  for (const [key, at] of [
    ['ArrowLeft', 'right'],
    ['ArrowLeft', 'bottom'],
    ['ArrowLeft', 'left'],
  ] as const) {
    const menu = await openDots(page)
    const { x, y, width: wide, height: high } = await boxOf(menu)
    assert.ok(x >= 0 && y >= 0 && x + wide <= 1280 && y + high <= 720, at)
    await page.keyboard.press(key)
    await page.keyboard.press('Enter')
    await isAt(page, at)
  }
  // The keys are the score's again.
  await page.keyboard.press('e')
  assert.equal(await page.locator('.status .mode').textContent(), 'Edit')
  assert.deepEqual(errors, [])
})

test('the fingering window opens about 520 pixels wide where it floats, clear of the note worked on', async () => {
  for (const sample of ['Ode to Joy', 'Study in A minor', 'Jingle Bells']) {
    const { page, errors } = await openWith([1440, 900], sample)
    await isAt(page, 'float')
    assert.equal((await boxOf(fingering(page))).width, 520)
    assert.equal(await isHidden(page, WORKED_ON), false)
    assert.deepEqual(errors, [])
  }
})

test('a high fingering window hides neither the note worked on nor the line at what sounds', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Ode to Joy')
  await showAlso(page, 'guitar', 'piano', 'recorder')
  await page.locator('.now-and-next').waitFor()
  await page.keyboard.press('e')
  for (let step = 0; step < 45; step += 1) {
    await page.keyboard.press('l')
    await drawn(page)
    assert.equal(await isHidden(page, WORKED_ON), false, `step ${step}`)
  }
  await page.keyboard.press('Home')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Space')
  await page.locator('.playhead:visible').waitFor()
  for (let look = 0; look < 40; look += 1) {
    await page.waitForTimeout(200)
    assert.equal(await isHidden(page, '.playhead'), false, `look ${look}`)
  }
  assert.deepEqual(errors, [])
})

test('a fingering window made too large to leave a line of music beside it is lower once it is let go, and hides no note', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Ode to Joy')
  await pull(page, 'nw', [-600, -380])
  assert.ok((await boxOf(fingering(page))).width > 1000)
  await page.keyboard.press('e')
  for (let step = 0; step < 45; step += 1) {
    await page.keyboard.press('l')
    await drawn(page)
    assert.equal(await isHidden(page, WORKED_ON), false, `step ${step}`)
  }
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

test('the title of the fingering window has two buttons, and its settings, one switch for the names among them, are under the dots', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Ode to Joy')
  await showAlso(page, 'guitar')
  await page.locator('.fretboard').waitFor()
  assert.deepEqual(
    await fingering(page)
      .locator(':scope > header button')
      .evaluateAll((buttons) =>
        buttons.map((button) => button.getAttribute('aria-label')),
      ),
    ['Settings', 'Hide'],
  )
  const menu = await openDots(page)
  assert.deepEqual(await menu.locator('[role^=menuitem]').allTextContents(), [
    'Left',
    'Bottom',
    'Right',
    'Float',
    'Fit to what is in it',
    'On recorder too',
    'On guitar too',
    'Names of the notes',
    'Look up a chord',
  ])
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

test(
  'a finger makes the fingering window higher at the bottom of a tablet, and while the score is edited all the strings to press are in sight there',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen.'),
  async () => {
    const { page, errors } = await openByTouch(1180, 820)
    await openSample(page, 'Study in A minor')
    await press(page, 'Fingering')
    await isAt(page, 'bottom')
    await change(page)
    await page.locator('.for-fingers').waitFor()
    assert.equal(await outOfSight(page), 0)
    await press(page, 'Done')
    await page.locator('.for-fingers').waitFor({ state: 'detached' })

    const low = await boxOf(fingering(page))
    // A finger may come down this far from the edge.
    const from = { x: 590, y: low.y - 12 }
    await swipe(page, { from, to: { x: 590, y: from.y - 80 } })
    assert.equal((await boxOf(fingering(page))).height, low.height + 80)
    assert.deepEqual(errors, [])
  },
)

test('at the bottom every drawing stays in sight beside the other ways to play a note', async () => {
  const { page, errors } = await openWith([1440, 900], 'Study in A minor')
  await showAlso(page, 'guitar', 'piano', 'recorder')
  await putAt(page, 'bottom')
  for (const ways of ['Other shapes', 'Inversions', 'Other fingerings']) {
    const button = fingering(page).getByRole('button', { name: ways })
    await button.click()
    await page.locator('.other-ways').waitFor()
    await drawn(page)
    const widths = await page
      .locator('.drawing svg')
      .evaluateAll((all) => all.map((one) => one.getBoundingClientRect().width))
    assert.equal(widths.length, 4)
    assert.ok(Math.min(...widths) >= 24, `${ways}: ${widths.join()}`)
    await button.click()
  }
  assert.deepEqual(errors, [])
})

test('the box that a word is typed in lies under a window that is carried over it', async () => {
  const { page, errors } = await openWith(LAPTOP, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press('w')
  const { x, y, width, height } = await boxOf(page.locator('.text-entry'))
  await carry(page, [x, y - 10])
  assert.equal(
    await page.evaluate(
      ([x, y]) =>
        document.elementFromPoint(x, y)?.closest('.window, .text-entry')
          ?.className,
      [x + width / 2, y + height / 2] as const,
    ),
    'side window',
  )
  await page.mouse.up()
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
