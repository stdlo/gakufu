// What the tests of the app on a phone's screen share: what fits the
// screen, the piano keys, and selecting with a finger.

import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { newScore as emptyScore, scoreToFile, writeEvents } from '@gakufu/core'
import type { Locator, Page } from 'playwright'
import { address } from './app.ts'
import { minuetPages, minuetScore } from './editorPage.ts'
import {
  type Point,
  barsNoted,
  noteBars,
  places,
  press,
  swipeToRest,
} from './phonePage.ts'

// How large the letters are, and how high the search box.
export function sizes(page: Page) {
  return page.evaluate(() => {
    const button = document.querySelector('.library > header > .primary')
    return {
      letters: Number.parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      ),
      control: button?.getBoundingClientRect().height,
    }
  })
}

export const TONES = fileURLToPath(
  new URL(
    '../../../../packages/soundfont/test/fixtures/tones.sf2',
    import.meta.url,
  ),
)

// Draws a finger from the middle of something, or of what the bars leave in
// sight of something on the score's page, and lets the page settle.
export async function swipeOn(
  page: Page,
  selector: string,
  { across = 0, down = 0 }: { across?: number; down?: number },
): Promise<void> {
  const from = await page
    .locator(selector)
    .first()
    .evaluate((element) => {
      const { left, width, top, bottom } = element.getBoundingClientRect()
      const sheet = element.closest('.sheet')?.getBoundingClientRect()
      const highest = Math.max(top, sheet?.top ?? top)
      const lowest = Math.min(bottom, sheet?.bottom ?? bottom)
      return { x: left + width / 2, y: (highest + lowest) / 2 }
    })
  await swipeToRest(page, {
    from,
    to: { x: from.x + across, y: from.y + down },
  })
}

export const UP = { down: -100 }

export const DOWN = { down: 100 }

export const LEFT = { across: -100 }

// The middle of the part of a piano key that is its own: the lower part of a
// white one, and the upper part of a black one.
export async function pianoKey(page: Page, name: string): Promise<Point> {
  const key = page.getByRole('button', { name, exact: true })
  await key.scrollIntoViewIfNeeded()
  const box = await key.boundingBox()
  assert.ok(box, name)
  return { x: box.x + box.width / 2, y: box.y + box.height - 20 }
}

// The names of the piano keys that are whole on the screen, from the left.
export function keysInSight(page: Page): Promise<(string | null)[]> {
  return page.locator('.entry-piano button').evaluateAll((keys) =>
    keys
      .filter((key) => {
        const { left, right } = key.getBoundingClientRect()
        return left >= -0.5 && right <= window.innerWidth + 0.5
      })
      .map((key) => key.getAttribute('aria-label')),
  )
}

// Opens a piano score of two half notes, C4 and C6, with the piano keys shown
// while viewing. The two are further apart than a phone is wide.
export async function openTwoOctaves(page: Page): Promise<void> {
  const half = (octave: number) => ({
    duration: { base: 'half' as const, dots: 0 as const },
    notes: [{ step: 'C' as const, alter: 0 as const, octave }],
  })
  const { score } = writeEvents(
    emptyScore({
      id: 'apart',
      title: 'Apart',
      instrument: 'piano',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 2,
    }),
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    [half(4), half(6)],
  )
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'Apart.gakufu',
      mimeType: 'application/json',
      buffer: Buffer.from(scoreToFile(score)),
    })
  await page.locator('.systems svg').first().waitFor()
  await press(page, 'Options', 'Find')
  await page.getByRole('combobox', { name: 'Find' }).fill('piano')
  await page.getByRole('option', { name: 'Piano', exact: true }).tap()
  await page.locator('.entry-piano').waitFor()
}

// How high the score's room is, and the piano's black and white keys.
export function roomInNotes(page: Page) {
  return page.evaluate(() => {
    const heightOf = (selector: string) =>
      document.querySelector(selector)?.getBoundingClientRect().height
    return {
      score: heightOf('.sheet'),
      black: heightOf('.entry-piano .black'),
      white: heightOf('.entry-piano .white'),
    }
  })
}

// Opens the score of a minuet with the page it was read from.
export async function openMinuet(page: Page): Promise<void> {
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await page.locator('.systems svg').first().waitFor()
  await page.locator('.source-page img').waitFor()
}

// Opens the list of the issues of a score, from “This score”.
export async function openIssues(page: Page): Promise<void> {
  await press(page, 'Options')
  await page.getByRole('button', { name: /^Issues \d+$/ }).tap()
}

// Opens it with the list of its issues.
export async function checkMinuet(page: Page): Promise<Locator> {
  await openMinuet(page)
  await openIssues(page)
  return page.getByLabel('Issues', { exact: true })
}

// Whether a finger in the middle of a thing would touch it.
export function isInReach(thing: Locator): Promise<boolean> {
  return thing.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect()
    const touched = document.elementFromPoint(
      left + width / 2,
      top + height / 2,
    )
    return element.contains(touched)
  })
}

// Where everything is once a tap has been drawn. The browser says that a box has
// another size as it draws, and the list of issues brings its line into sight
// then, which a test can be ahead of.
export async function drawnPlaces(page: Page): Promise<Record<string, number>> {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      }),
  )
  return places(page)
}

export const namedBar = (bar: string) => bar.replace(/:.*/, '')

// Opens what a row names with what shows it held back until the page that
// stands in for it is there, and says where the bars stood on the way.
export async function barsOnTheWay(
  page: Page,
  name: RegExp,
  from = address,
): Promise<string[][]> {
  let letGo = () => {}
  const held = new Promise<void>((resolve) => {
    letGo = resolve
  })
  await page.route(/assets\/(editing|showing)-.*\.js$/, async (route) => {
    await held
    await route.continue()
  })
  await page.goto(from)
  await page.reload()
  const row = page.getByRole('link', { name })
  await row.waitFor()
  await noteBars(page)
  await row.tap()
  await page.getByText(/^Opening the/).waitFor()
  letGo()
  await page
    .locator('.systems svg, .song section, canvas[data-drawn]')
    .first()
    .waitFor()
  await page.unroute(/assets\/(editing|showing)-.*\.js$/)
  return await barsNoted(page)
}
