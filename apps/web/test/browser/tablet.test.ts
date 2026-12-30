// The app on a tablet on a music stand: at an iPad's sizes, upright and on
// its side, where a list of scores is read through by touch, with the keys a
// page-turning pedal sends.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  newScore,
  scoreToFile,
  setMeasureMeta,
  setScoreText,
  writeEvents,
  type Score,
} from '@gakufu/core'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Locator, Page } from 'playwright'
import { address, newContext } from './app.ts'
import { drawings, laidOut } from './laidOut.ts'

const UPRIGHT = { width: 1024, height: 1366 }
const ON_ITS_SIDE = { width: 1366, height: 1024 }
type Screen = typeof UPRIGHT

// Each lock on the screen the page was given, in the order it asked. The
// browser's own are counted where it has them, and a stand-in's where it has
// none.
type Lock = { released: boolean }
type Counted = typeof globalThis & { screenLocks: Lock[] }

function countScreenLocks(): void {
  const locks: Lock[] = []
  Object.assign(globalThis, { screenLocks: locks })
  const own: WakeLock | undefined = navigator.wakeLock
  const standIn = async (): Promise<Lock> => {
    const lock = {
      released: false,
      release: async () => {
        lock.released = true
      },
    }
    return lock
  }
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: {
      request: async (type: 'screen') => {
        const lock = own ? await own.request(type) : await standIn()
        locks.push(lock)
        return lock
      },
    },
  })
}

// How many locks on the screen the page holds, and how many it has let go.
function screenLocks(page: Page): Promise<{ held: number; letGo: number }> {
  return page.evaluate(() => {
    const locks = (globalThis as Counted).screenLocks
    const held = locks.filter(({ released }) => !released).length
    return { held, letGo: locks.length - held }
  })
}

// Resolves once the page holds so many locks on the screen.
async function holds(page: Page, count: number): Promise<void> {
  await page.waitForFunction(
    (wanted) =>
      (globalThis as Counted).screenLocks.filter(({ released }) => !released)
        .length === wanted,
    count,
  )
}

// A test that says the page is looked at again has the app's service worker,
// which the app then asks for a newer build.
async function openApp(
  screen: Screen,
  serviceWorkers: 'allow' | 'block' = 'block',
): Promise<{ page: Page; errors: string[] }> {
  const context = await newContext({
    viewport: screen,
    hasTouch: true,
    isMobile: true,
    serviceWorkers,
  })
  const page = await context.newPage()
  await page.addInitScript(countScreenLocks)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(address)
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  return { page, errors }
}

// Puts a piano score of quarter notes in the library, long enough for
// several screens, and leaves the library open. `changed` is what is done to it
// before.
async function addPiece(
  page: Page,
  title: string,
  measures = 160,
  changed: (score: Score) => Score = (score) => score,
): Promise<void> {
  const quarter = {
    duration: { base: 'quarter' as const, dots: 0 as const },
    notes: [{ step: 'G' as const, alter: 0 as const, octave: 4 }],
  }
  const { score } = writeEvents(
    newScore({
      id: title.toLowerCase(),
      title,
      instrument: 'piano',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures,
    }),
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    Array.from({ length: measures * 4 }, () => quarter),
  )
  await page.locator('input[type=file]').setInputFiles({
    name: `${title}.gakufu`,
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(changed(score))),
  })
  await page.locator('.systems svg').first().waitFor()
  await page.getByRole('link', { name: 'Back to the library' }).tap()
  await page.getByRole('link', { name: new RegExp(title) }).waitFor()
}

async function tap(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name, exact: true }).tap()
}

// Makes a list of scores that are in the library, and leaves its page open.
async function makeList(
  page: Page,
  name: string,
  titles: string[],
): Promise<void> {
  await tap(page, 'New list')
  await page.getByLabel('Name of a new list').fill(name)
  await tap(page, 'Make')
  for (const title of titles) await tap(page, `Add ${title}`)
}

// A list of three long scores, opened at its first.
async function readLesson(page: Page): Promise<void> {
  for (const title of ['First', 'Second', 'Third']) await addPiece(page, title)
  await makeList(page, 'Lesson', ['First', 'Second', 'Third'])
  await tap(page, 'Read')
  await numbered(page, '1 of 3')
  await page.locator('.systems svg').first().waitFor()
}

// Resolves once the bar under a score read in a list has the score's number
// in the list, as '2 of 3'.
async function numbered(page: Page, number: string): Promise<void> {
  await page.locator('.list-bar').getByText(number).waitFor()
}

// What the bar under a score read in a list says: 'First · 1 of 3'.
async function placeInList(page: Page): Promise<string> {
  const bar = page.locator('.list-bar')
  const title = await bar.locator('strong').textContent()
  return `${title} · ${await bar.locator('span').textContent()}`
}

// The lines of the score that are whole on the screen, each by its number
// from the first, in order.
function wholeLines(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const screen = document.querySelector('.sheet')?.getBoundingClientRect()
    if (!screen) return []
    return [...document.querySelectorAll('.system')].flatMap((line, index) => {
      const { top, bottom } = line.getBoundingClientRect()
      return top >= screen.top - 2 && bottom <= screen.bottom + 2 ? [index] : []
    })
  })
}

// The number written at the start of a line, which is its first measure's.
async function firstMeasureOf(page: Page, line: number): Promise<number> {
  const number = await page.evaluate((index) => {
    const drawn = document.querySelectorAll('.system')[index]
    return [...(drawn?.querySelectorAll('text') ?? [])]
      .map((text) => text.textContent ?? '')
      .find((text) => /^\d+$/.test(text))
  }, line)
  assert.ok(number)
  return Number(number)
}

// A tap on the page's left, middle, or right, at half its height.
async function tapPage(
  page: Page,
  side: 'left' | 'middle' | 'right',
): Promise<void> {
  const size = page.viewportSize()
  assert.ok(size)
  const across = { left: 0.1, middle: 0.5, right: 0.9 }[side]
  await page.touchscreen.tap(size.width * across, size.height / 2)
}

// Goes back to reading, by a tap on the page where it has no music.
async function readAgain(page: Page): Promise<void> {
  await page.locator('.heading').tap()
}

function isReading(page: Page): Promise<boolean> {
  return page.locator('.editor[data-reading]').isVisible()
}

for (const screen of [UPRIGHT, ON_ITS_SIDE]) {
  const size = `${screen.width} by ${screen.height}`

  test(`at ${size}, a turn brings up the next screen with the last line of the one before at its top`, async () => {
    const { page, errors } = await openApp(screen)
    await readLesson(page)
    const first = await wholeLines(page)
    assert.ok(first.length >= 2, `${first.length} whole lines on a screen`)
    assert.equal(first[0], 0)

    await tapPage(page, 'right')
    const second = await wholeLines(page)
    assert.equal(second[0], first.at(-1))
    assert.ok(second.length >= 2)

    // The keys a pedal sends turn it as a tap does.
    await page.keyboard.press('ArrowDown')
    const third = await wholeLines(page)
    assert.equal(third[0], second.at(-1))
    await page.keyboard.press('PageDown')
    assert.equal((await wholeLines(page))[0], third.at(-1))

    // Back, each line that was at the top is the last whole one.
    await page.keyboard.press('PageUp')
    assert.deepEqual(await wholeLines(page), third)
    await page.keyboard.press('ArrowUp')
    assert.deepEqual(await wholeLines(page), second)
    await tapPage(page, 'left')
    assert.deepEqual(await wholeLines(page), first)
    // The page never slides sideways.
    assert.equal(
      await page.evaluate(() => document.querySelector('.sheet')?.scrollLeft),
      0,
    )
    assert.deepEqual(errors, [])
  })
}

test('turned back to its start, a score shows its title again at any size of screen', async () => {
  const { page, errors } = await openApp(UPRIGHT)
  await addPiece(page, 'Long')
  const link = page.getByRole('link', { name: /Long/ })
  await link.tap()
  await page.locator('.systems svg').first().waitFor()
  const scrolled = () =>
    page.evaluate(() => document.querySelector('.sheet')?.scrollTop ?? NaN)
  for (const [width, height] of [
    [1024, 1366],
    [1024, 600],
    [667, 375],
    [320, 568],
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.keyboard.press('r')
    await page.locator('.editor[data-reading]').waitFor()
    for (let turn = 0; turn < 3; turn += 1) {
      await page.keyboard.press('PageDown')
    }
    assert.ok((await scrolled()) > height, `${width} by ${height}`)
    // Back until a turn moves nothing.
    let before = NaN
    let at = await scrolled()
    while (at !== before) {
      await page.keyboard.press('PageUp')
      before = at
      at = await scrolled()
    }
    assert.equal(at, 0, `${width} by ${height}`)
    const title = page.locator('.heading h2')
    const box = await title.boundingBox()
    assert.ok(box && box.y >= 0 && box.y + box.height <= height)
    await page.keyboard.press('Escape')
    await page.getByRole('toolbar', { name: 'Score' }).waitFor()
  }
  assert.deepEqual(errors, [])
})

test('while reading, the text under the music is turned to its end, and back to the title', async () => {
  const { page, errors } = await openApp({ width: 1024, height: 700 })
  const text = Array.from({ length: 60 }, (_, line) => `Exercise ${line + 1}.`)
  await addPiece(page, 'Explained', 64, (score) =>
    setScoreText(score, 'below', text.join('\n')),
  )
  await page.getByRole('link', { name: /Explained/ }).tap()
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('r')
  await page.locator('.editor[data-reading]').waitFor()
  const seen = () =>
    page.evaluate(() => {
      const sheet = document.querySelector('.sheet')
      const under = document.querySelector('.page-text')
      if (!sheet || !under) throw new Error('No page')
      const { top, bottom } = under.getBoundingClientRect()
      const screen = sheet.getBoundingClientRect()
      return {
        at: sheet.scrollTop,
        isTextEnd: bottom <= screen.bottom + 2 && bottom > screen.top,
        // What of the text is still under the screen.
        left: Math.max(0, bottom - Math.max(top, screen.bottom)),
      }
    })
  // The text is higher than two screens, and none of it is passed over.
  let before = await seen()
  for (let turn = 0; !before.isTextEnd; turn += 1) {
    assert.ok(turn < 40)
    await page.keyboard.press('PageDown')
    const now = await seen()
    assert.ok(now.at > before.at && now.at - before.at <= 700)
    before = now
  }
  await page.keyboard.press('PageDown')
  assert.equal((await seen()).at, before.at)
  for (let at = NaN; at !== before.at;) {
    ;({ at } = before)
    await page.keyboard.press('PageUp')
    before = await seen()
    assert.ok(!(at - before.at > 700))
  }
  assert.equal(before.at, 0)
  assert.deepEqual(errors, [])
})

test('a list of three scores is read through forward and back, each where it was left', async () => {
  const { page, errors } = await openApp(UPRIGHT)
  await readLesson(page)
  assert.equal(await placeInList(page), 'First · 1 of 3')
  assert.ok(await isReading(page))
  await tapPage(page, 'right')
  const inFirst = await wholeLines(page)
  assert.notEqual(inFirst[0], 0)

  await tap(page, 'Next score')
  await numbered(page, '2 of 3')
  assert.equal(await placeInList(page), 'Second · 2 of 3')
  assert.ok(await isReading(page))
  assert.equal((await wholeLines(page))[0], 0)
  await tapPage(page, 'right')
  await tapPage(page, 'right')
  const inSecond = await wholeLines(page)

  await tap(page, 'Next score')
  await numbered(page, '3 of 3')
  assert.equal(await placeInList(page), 'Third · 3 of 3')
  assert.ok(await page.getByRole('button', { name: 'Next score' }).isDisabled())

  await tap(page, 'Previous score')
  await numbered(page, '2 of 3')
  assert.deepEqual(await wholeLines(page), inSecond)
  await tap(page, 'Previous score')
  await numbered(page, '1 of 3')
  assert.deepEqual(await wholeLines(page), inFirst)
  assert.ok(
    await page.getByRole('button', { name: 'Previous score' }).isDisabled(),
  )

  // A reload, as of a tab that was put away, loses no place either.
  await page.reload()
  await numbered(page, '1 of 3')
  await page.locator('.systems svg').first().waitFor()
  assert.deepEqual(await wholeLines(page), inFirst)
  assert.deepEqual(errors, [])
})

test('the bars go while a score is read, and a tap in the middle brings them back at the same line', async () => {
  const { page, errors } = await openApp(ON_ITS_SIDE)
  await readLesson(page)
  const bar = page.getByRole('toolbar', { name: 'Score' })
  assert.equal(await bar.isVisible(), false)
  assert.ok(await page.locator('.list-bar').isVisible())
  await tapPage(page, 'right')
  await tapPage(page, 'right')
  const [atTop] = await wholeLines(page)
  assert.ok(atTop)
  const firstMeasure = await firstMeasureOf(page, atTop)

  await tapPage(page, 'middle')
  await bar.waitFor()
  assert.equal(await isReading(page), false)
  // The line that was read is the one selected, in sight: Play and Change go
  // on from there.
  const selected = page.locator('.overlay .selected')
  await selected.waitFor()
  const mark = await selected.boundingBox()
  const sheet = await page.locator('.sheet').boundingBox()
  assert.ok(mark && sheet)
  assert.ok(mark.y >= sheet.y && mark.y + mark.height <= sheet.y + sheet.height)
  assert.equal(
    await page
      .locator('.system', {
        has: page.getByText(String(firstMeasure), { exact: true }),
      })
      .first()
      .evaluate(
        (line, y) => {
          const { top, bottom } = line.getBoundingClientRect()
          return top <= y && y <= bottom
        },
        mark.y + mark.height / 2,
      ),
    true,
  )

  await readAgain(page)
  assert.ok(await isReading(page))
  await tapPage(page, 'middle')
  await page.getByRole('link', { name: 'Back to the list' }).tap()
  await page.getByRole('button', { name: 'Move First', exact: true }).waitFor()
  assert.equal(
    await page.getByLabel('Name', { exact: true }).inputValue(),
    'Lesson',
  )
  assert.deepEqual(errors, [])
})

test('the screen is kept on while a list is read, and let go when the page is hidden or the list is left', async () => {
  const { page, errors } = await openApp(UPRIGHT, 'allow')
  for (const title of ['First', 'Second']) await addPiece(page, title)
  // A score opened from the library for viewing holds nothing.
  assert.deepEqual(await screenLocks(page), { held: 0, letGo: 0 })
  await makeList(page, 'Lesson', ['First', 'Second'])
  await tap(page, 'Read')
  await holds(page, 1)

  // The browser lets go of the screen when the page is hidden, which the
  // page here only says it is, and is asked again when it is back.
  const say = (state: 'hidden' | 'visible') =>
    page.evaluate((said) => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => said,
      })
      document.dispatchEvent(new Event('visibilitychange'))
    }, state)
  await say('hidden')
  await holds(page, 0)
  await say('visible')
  await holds(page, 1)

  // From score to score it is held, and with the bars back, since a list
  // is still being read. In the list's own page nothing is.
  await tap(page, 'Next score')
  await numbered(page, '2 of 2')
  await holds(page, 1)
  await tapPage(page, 'middle')
  await page.getByRole('toolbar', { name: 'Score' }).waitFor()
  assert.equal((await screenLocks(page)).held, 1)
  await page.getByRole('link', { name: 'Back to the list' }).tap()
  await page.getByRole('button', { name: 'Move First', exact: true }).waitFor()
  await holds(page, 0)

  // Any score is read, in a list or not, and held while it is.
  await page.getByRole('link', { name: 'Back to the library' }).tap()
  await page.getByRole('link', { name: /Ode to Joy/ }).tap()
  await page.locator('.systems svg').first().waitFor()
  assert.equal((await screenLocks(page)).held, 0)
  await readAgain(page)
  await holds(page, 1)
  await tapPage(page, 'middle')
  await holds(page, 0)
  assert.deepEqual(errors, [])
})

// The scores of the open list's page, in its order.
function listed(page: Page): Promise<string[]> {
  return page.locator('.list-page ol .title').allTextContents()
}

// The list as the browser has it stored, by the ids of its scores.
function storedList(page: Page, name: string): Promise<string[]> {
  return page.evaluate(
    (wanted) =>
      new Promise<string[]>((resolve, reject) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const all = request.result
            .transaction('lists')
            .objectStore('lists')
            .getAll()
          all.onsuccess = () => {
            const found = all.result.find((list) => list.name === wanted)
            if (found) resolve(found.scores)
            else reject(new Error(`No list is named ${wanted}`))
          }
        }
      }),
    name,
  )
}

test('lists take a button’s room in the library until there is one, and stand over the scores then', async () => {
  const { page, errors } = await openApp(UPRIGHT)
  const make = page.getByRole('button', { name: 'New list' })
  const lists = page.getByRole('region', { name: 'Lists' })
  const topOf = async (locator: Locator) =>
    (await locator.boundingBox())?.y ?? Number.NaN
  const score = page.getByRole('link', { name: /^Ode to Joy/ })
  await score.waitFor()
  assert.equal(await lists.count(), 0)
  assert.equal(await make.count(), 1)
  assert.ok((await topOf(make)) > (await topOf(score)))

  await makeList(page, 'Lesson', ['Ode to Joy'])
  await page.getByRole('link', { name: 'Back to the library' }).tap()
  await lists.getByRole('link', { name: /^Lesson/ }).waitFor()
  assert.equal(await make.count(), 1)
  assert.ok((await topOf(make)) < (await topOf(score)))
  assert.deepEqual(errors, [])
})

test('a list is ordered from the keyboard, and a score taken out of it stays in the library', async () => {
  const { page, errors } = await openApp(UPRIGHT)
  await makeList(page, 'Evening', [
    'Ode to Joy',
    'Study in A minor',
    'Jingle Bells',
  ])
  assert.deepEqual(await listed(page), [
    'Ode to Joy',
    'Study in A minor',
    'Jingle Bells',
  ])
  // The handle keeps the keyboard, so one score goes down the list and up.
  const handle = page.getByRole('button', {
    name: 'Move Ode to Joy',
    exact: true,
  })
  await handle.focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  assert.deepEqual(await listed(page), [
    'Study in A minor',
    'Jingle Bells',
    'Ode to Joy',
  ])
  await page.keyboard.press('ArrowUp')
  assert.deepEqual(await listed(page), [
    'Study in A minor',
    'Ode to Joy',
    'Jingle Bells',
  ])

  await tap(page, 'Remove Ode to Joy')
  assert.deepEqual(await listed(page), ['Study in A minor', 'Jingle Bells'])
  await page.getByRole('button', { name: 'Add Ode to Joy' }).waitFor()
  assert.equal((await storedList(page, 'Evening')).length, 2)

  // A score can be in several lists, and the library lists both.
  await page.getByRole('link', { name: 'Back to the library' }).tap()
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  await makeList(page, 'Morning', ['Jingle Bells'])
  await page.getByRole('link', { name: 'Back to the library' }).tap()
  await page.getByRole('link', { name: /Morning/ }).waitFor()
  const rows = page.locator('.lists .rows a')
  assert.deepEqual(await rows.allTextContents(), [
    'Evening2 scores',
    'Morning1 score',
  ])
  assert.deepEqual(errors, [])
})

test('a score deleted from the library is left out of its list, and a deleted list can be put back', async () => {
  const { page, errors } = await openApp(UPRIGHT)
  await makeList(page, 'Evening', ['Ode to Joy', 'Jingle Bells'])
  await page.getByRole('link', { name: 'Back to the library' }).tap()
  await tap(page, 'More for Ode to Joy')
  await page.getByRole('menuitem', { name: 'Delete' }).tap()
  await page.getByText('Deleted “Ode to Joy”.').waitFor()

  // The list opens at what is left of it.
  await page.getByRole('link', { name: /Evening/ }).tap()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await placeInList(page), 'Jingle Bells · 1 of 1')
  await tapPage(page, 'middle')
  await page.getByRole('link', { name: 'Back to the list' }).tap()
  await page
    .getByRole('button', { name: 'Move Jingle Bells', exact: true })
    .waitFor()
  assert.deepEqual(await listed(page), ['Jingle Bells'])

  await page.getByRole('link', { name: 'Back to the library' }).tap()
  await tap(page, 'More for Evening')
  await page.getByRole('menuitem', { name: 'Delete' }).tap()
  await page.getByText('Deleted “Evening”.').waitFor()
  assert.equal(await page.getByRole('link', { name: /Evening/ }).count(), 0)
  await page.getByRole('link', { name: /Jingle Bells/ }).waitFor()
  await page.locator('.lists').getByRole('button', { name: 'Undo' }).tap()
  await page.getByRole('link', { name: /Evening/ }).waitFor()
  assert.deepEqual(errors, [])
})

test('a list opened at a score that was deleted, or with no score left, shows its own page', async () => {
  const { page, errors } = await openApp(UPRIGHT)
  await makeList(page, 'Evening', ['Ode to Joy'])
  await tap(page, 'Read')
  await numbered(page, '1 of 1')
  const inList = page.url()
  await tapPage(page, 'middle')
  await page.getByRole('link', { name: 'Back to the list' }).tap()
  await page.getByRole('link', { name: 'Back to the library' }).tap()
  await tap(page, 'More for Ode to Joy')
  await page.getByRole('menuitem', { name: 'Delete' }).tap()
  await page.getByText('Deleted “Ode to Joy”.').waitFor()

  const isEmpty = async () => {
    await page.getByText('No scores yet.').waitFor()
    assert.equal(
      await page.getByLabel('Name', { exact: true }).inputValue(),
      'Evening',
    )
    assert.equal(await page.getByRole('button', { name: 'Read' }).count(), 0)
  }
  // The score's address in the list, as a bookmark keeps it.
  await page.goto(inList)
  await page.reload()
  await isEmpty()
  await page.getByRole('link', { name: 'Back to the library' }).tap()
  await page.getByRole('link', { name: /Evening/ }).tap()
  await isEmpty()
  assert.deepEqual(errors, [])
})

type Point = { x: number; y: number }

// Draws a finger from one place to another, as a touch screen reports it.
async function draw(page: Page, from: Point, to: Point): Promise<void> {
  const session = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at: Point[]) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: at.map((point, id) => ({ ...point, id })),
    })
  await send('touchStart', [from])
  for (let step = 1; step <= 10; step += 1) {
    await send('touchMove', [
      {
        x: from.x + ((to.x - from.x) * step) / 10,
        y: from.y + ((to.y - from.y) * step) / 10,
      },
    ])
  }
  await send('touchEnd', [])
}

test(
  'a finger drags a score of a list to another place by its handle',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen.'),
  async () => {
    const { page, errors } = await openApp(UPRIGHT)
    await makeList(page, 'Evening', [
      'Ode to Joy',
      'Study in A minor',
      'Jingle Bells',
    ])
    const middle = async (name: string) => {
      const box = await page
        .getByRole('button', { name, exact: true })
        .boundingBox()
      assert.ok(box)
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    }
    await draw(
      page,
      await middle('Move Ode to Joy'),
      await middle('Move Jingle Bells'),
    )
    assert.deepEqual(await listed(page), [
      'Study in A minor',
      'Jingle Bells',
      'Ode to Joy',
    ])
    assert.deepEqual(await storedList(page, 'Evening'), [
      'sample-guitar-study',
      'sample-jingle-bells',
      'sample-ode-to-joy',
    ])
    assert.deepEqual(errors, [])
  },
)

test(
  'a finger drawn sideways goes to the next score of a list or back, and one drawn up scrolls',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen.'),
  async () => {
    const { page, errors } = await openApp(ON_ITS_SIDE)
    await readLesson(page)
    const { width, height } = ON_ITS_SIDE
    const y = height / 2
    await draw(page, { x: width * 0.7, y }, { x: width * 0.3, y: y + 20 })
    await numbered(page, '2 of 3')
    assert.equal(await placeInList(page), 'Second · 2 of 3')
    assert.ok(await isReading(page))
    await draw(page, { x: width * 0.3, y }, { x: width * 0.7, y: y - 20 })
    await numbered(page, '1 of 3')
    // Up the page it scrolls the music, and the score stays.
    await draw(
      page,
      { x: width / 2, y: height * 0.8 },
      { x: width / 2 + 40, y: height * 0.3 },
    )
    await page.waitForFunction(
      () => (document.querySelector('.sheet')?.scrollTop ?? 0) > 100,
    )
    assert.equal(await placeInList(page), 'First · 1 of 3')
    assert.deepEqual(errors, [])
  },
)

test('a turn past a score’s last line opens the next score of the list, one back from its top the score before, and neither leaves a score being edited', async () => {
  const { page, errors } = await openApp(ON_ITS_SIDE)
  for (const title of ['First', 'Second']) await addPiece(page, title, 4)
  await makeList(page, 'Short', ['First', 'Second'])
  await tap(page, 'Read')
  await numbered(page, '1 of 2')
  // Four measures are one line, so the first turn is past the end.
  await page.keyboard.press('PageDown')
  await numbered(page, '2 of 2')
  assert.equal(await placeInList(page), 'Second · 2 of 2')
  // The last score's end is the list's, and a turn there goes nowhere.
  await tapPage(page, 'right')
  assert.equal(await placeInList(page), 'Second · 2 of 2')
  await tapPage(page, 'left')
  await numbered(page, '1 of 2')
  // Shift with the page keys goes from score to score wherever the page is.
  await page.keyboard.press('Shift+PageDown')
  await numbered(page, '2 of 2')
  await page.keyboard.press('Shift+PageUp')
  await numbered(page, '1 of 2')
  // A score that is being edited is not left by a turn past its end.
  await page.keyboard.press('Escape')
  await page.keyboard.press('e')
  await page.locator('.status .mode', { hasText: 'Normal' }).waitFor()
  const address = page.url()
  await page.keyboard.press('PageDown')
  assert.equal(page.url(), address)
  await page.keyboard.press('z')
  assert.equal(await placeInList(page), 'First · 1 of 2')
  assert.deepEqual(errors, [])
})

// Taps a side of the page, and gives how many lines on the screen have
// nothing drawn within the tap itself, before the browser shows a frame.
function blankWithinTurn(page: Page, side: 'left' | 'right'): Promise<number> {
  return page.evaluate((side) => {
    const sheet = document.querySelector('.sheet')
    if (!sheet) throw new Error('No score is open')
    const screen = sheet.getBoundingClientRect()
    const from = sheet.scrollTop
    sheet.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        clientX: side === 'right' ? screen.right - 50 : screen.left + 50,
        clientY: screen.top + screen.height / 2,
      }),
    )
    if (sheet.scrollTop === from) throw new Error('The page did not turn')
    return [...document.querySelectorAll('.system')].filter((line) => {
      const { top, bottom } = line.getBoundingClientRect()
      const isOnScreen = bottom > screen.top && top < screen.bottom
      return isOnScreen && line.childElementCount === 0
    }).length
  }, side)
}

test('a long score whose lines are not all laid out yet opens where it was left and is turned on and back as one that is, with no line blank', async () => {
  const { page, errors } = await openApp(UPRIGHT)
  await addPiece(page, 'Long', 400)
  await makeList(page, 'One', ['Long'])
  await tap(page, 'Read')
  await laidOut(page)
  const lines = page.locator('.systems .system')
  const count = await lines.count()
  // Each screen from the top on, and the page left at the last of them.
  const screens = [await wholeLines(page)]
  for (let turn = 0; turn < 6; turn += 1) {
    await tapPage(page, 'right')
    screens.push(await wholeLines(page))
  }

  // The page is never idle now, so only what is asked for is laid out.
  await page.addInitScript(() => {
    window.requestIdleCallback = () => 0
  })
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  assert.deepEqual(await wholeLines(page), screens.at(-1))
  assert.ok((await lines.count()) < count, `${await lines.count()} lines`)
  for (const screen of screens.slice(0, -1).toReversed()) {
    assert.equal(await blankWithinTurn(page, 'left'), 0)
    assert.deepEqual(await wholeLines(page), screen)
  }

  // Opened at its top, it has only the lines near the screen, and each turn
  // brings up some that were not laid out.
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  const atFirst = await lines.count()
  for (const screen of screens.slice(1)) {
    assert.equal(await blankWithinTurn(page, 'right'), 0)
    assert.deepEqual(await wholeLines(page), screen)
  }
  const { length: asked } = await lines.all()
  assert.ok(asked > atFirst && asked < count, `${atFirst}, ${asked}, ${count}`)
  assert.deepEqual(errors, [])
})

test('the music is as large while viewing as while reading, so nothing is drawn anew as the bar comes and goes', async () => {
  const { page, errors } = await openApp(ON_ITS_SIDE)
  await addPiece(page, 'Sizes', 24)
  await page.getByRole('link', { name: /Sizes/ }).tap()
  await laidOut(page)
  const viewed = await drawings(page)
  assert.ok(viewed.every((line) => line !== ''))
  await readAgain(page)
  assert.ok(await isReading(page))
  await laidOut(page)
  assert.deepEqual(await drawings(page), viewed)

  // It opens so from a list.
  await tapPage(page, 'middle')
  await page.getByRole('link', { name: 'Back to the library' }).tap()
  await page.getByRole('link', { name: /Sizes/ }).waitFor()
  await makeList(page, 'One', ['Sizes'])
  await tap(page, 'Read')
  await laidOut(page)
  assert.deepEqual(await drawings(page), viewed)
  assert.deepEqual(errors, [])
})

test('a long score’s page is turned from what is laid out, and draws only the lines that come into sight', async () => {
  const { page, errors } = await openApp(UPRIGHT)
  await addPiece(page, 'Long', 400)
  await makeList(page, 'One', ['Long'])
  await tap(page, 'Read')
  await laidOut(page)
  // Each line is a box the layout made and a drawing put in it when it
  // nears the screen. A turn makes no box anew, and leaves each drawing
  // there as it is.
  const mark = () =>
    page.evaluate(() => {
      const lines = [...document.querySelectorAll('.system')]
      for (const line of lines) line.setAttribute('data-laid-out', '')
      for (const drawing of document.querySelectorAll('.system svg')) {
        drawing.setAttribute('data-drawn', '')
      }
      return lines.length
    })
  const count = await mark()
  assert.ok(count > 60, `${count} lines`)
  for (let turn = 0; turn < 3; turn += 1) await tapPage(page, 'right')
  const after = await page.evaluate(() => ({
    lines: document.querySelectorAll('.system').length,
    laidOutBefore: document.querySelectorAll('.system[data-laid-out]').length,
    drawn: document.querySelectorAll('.system svg').length,
    drawnBefore: document.querySelectorAll('.system svg[data-drawn]').length,
  }))
  assert.equal(after.lines, count)
  assert.equal(after.laidOutBefore, count)
  assert.ok(after.drawnBefore >= 2)
  assert.ok(after.drawn < count / 2, `${after.drawn} of ${count} lines drawn`)
  // A turn draws what it shows before it is over, so that no frame of the
  // page is blank: within the tap itself, every line on the screen is drawn.
  assert.equal(await blankWithinTurn(page, 'right'), 0)
  assert.deepEqual(errors, [])
})

// Four quarter notes take half a second at this tempo.
const FAST = 480

// Opens a fast piece, selects the last measure of the last line that is whole
// on the screen and the first of the next, and starts to read it from the
// top. Gives that line.
async function readWithTwoLinesSelected(page: Page): Promise<number> {
  await addPiece(page, 'Fast', 160, (score) =>
    setMeasureMeta(score, 0, { tempo: FAST }),
  )
  await page.getByRole('link', { name: /Fast/ }).tap()
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('r')
  await laidOut(page)
  const line = (await wholeLines(page)).at(-1)
  assert.ok(line)
  const next = await firstMeasureOf(page, line + 1)
  await page.keyboard.press('Escape')
  for (let note = 0; note < (next - 2) * 4; note += 1) {
    await page.keyboard.press('ArrowRight')
  }
  for (let note = 0; note < 7; note += 1) {
    await page.keyboard.press('Shift+ArrowRight')
  }
  await page.keyboard.press('r')
  await page.evaluate(() => document.querySelector('.sheet')?.scrollTo(0, 0))
  return line
}

// Each height the page is scrolled to, one after another, in so many seconds.
function heightsWithin(page: Page, seconds: number): Promise<number[]> {
  return page.evaluate(
    (milliseconds) =>
      new Promise<number[]>((resolve) => {
        const heights: number[] = []
        const until = performance.now() + milliseconds
        requestAnimationFrame(function look(now) {
          const at = document.querySelector('.sheet')?.scrollTop ?? NaN
          if (at !== heights.at(-1)) heights.push(at)
          if (now < until) requestAnimationFrame(look)
          else resolve(heights)
        })
      }),
    seconds * 1000,
  )
}

test('while reading, a passage on two lines that fit the screen is brought up whole as it starts to repeat, and the page then stays', async () => {
  const { page, errors } = await openApp(UPRIGHT)
  const line = await readWithTwoLinesSelected(page)
  await page.keyboard.press('%')
  await page.locator('.passage').nth(1).waitFor()
  assert.deepEqual((await wholeLines(page)).slice(0, 2), [line, line + 1])
  // Three rounds and more.
  assert.equal((await heightsWithin(page, 3.5)).length, 1)
  assert.ok(await isReading(page))

  await page.keyboard.press('%')
  assert.equal(await page.locator('.passage').count(), 0)
  assert.ok(await isReading(page))
  assert.deepEqual(errors, [])
})

test('while reading, the page turns with a passage that does not fit the screen, and back to its start with each round', async () => {
  const { page, errors } = await openApp(UPRIGHT)
  const first = await readWithTwoLinesSelected(page)
  const line = await page.locator('.system').nth(first).boundingBox()
  assert.ok(line)
  // Room for one line and a part of the next.
  const height = Math.round(line.height * 1.2)
  await page.setViewportSize({ width: UPRIGHT.width, height })
  await page.keyboard.press('%')
  await page.locator('.passage').first().waitFor()
  const [start, on, ...rest] = await heightsWithin(page, 3.5)
  assert.ok(start !== undefined && on !== undefined && on > start)
  // A round is a second, so three at least turn on and back.
  assert.ok(rest.length >= 4, `${rest.length} turns after the first`)
  assert.deepEqual(
    rest,
    rest.map((_, turn) => (turn % 2 === 0 ? start : on)),
  )
  assert.deepEqual(errors, [])
})

test('a passage repeated while a list is read ends as the next score opens, and selects nothing', async () => {
  const { page, errors } = await openApp(ON_ITS_SIDE)
  for (const title of ['First', 'Second']) await addPiece(page, title, 4)
  await makeList(page, 'Short', ['First', 'Second'])
  // In the list's own page no score is open to repeat.
  await page.keyboard.press('%')
  await tap(page, 'Read')
  await numbered(page, '1 of 2')
  await page.keyboard.press('%')
  await page.locator('.passage').waitFor()
  // One note, as when the score was opened, and not its measure.
  assert.equal(await page.locator('.overlay .selected').count(), 1)

  await tap(page, 'Next score')
  await numbered(page, '2 of 2')
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await page.locator('.passage').count(), 0)
  await tapPage(page, 'middle')
  await page.getByRole('button', { name: 'Play', exact: true }).waitFor()
  assert.deepEqual(errors, [])
})
