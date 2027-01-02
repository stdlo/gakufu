// What the tests of the circle share: a finger that holds, the circle it
// opens, and what is looked for in it.

import assert from 'node:assert/strict'
import type { Page } from 'playwright'
import { address, newContext } from './app.ts'
import {
  fingerOn,
  notehead,
  openApp as openPhone,
  openSample,
  press,
  type Point,
} from './phonePage.ts'
import { savedScore } from './savedScore.ts'

export const ODE = 'Ode to Joy'

// Clear of the music, on a phone held upright.
export const ASIDE = { x: 330, y: 600 }

// The app with a score open.
export async function openApp(width?: number, height?: number) {
  const opened = await openPhone(width, height)
  await openSample(opened.page, ODE)
  return { ...opened, finger: await holderOn(opened.page) }
}

// A finger that holds what it is on, and chooses from the circle that opens.
export async function holderOn(page: Page) {
  const finger = await fingerOn(page)
  // Comes down and rests until the circle is open, and for as long as it takes
  // to read it, so that a slide goes by where it is on the circle.
  const hold = async (point: Point) => {
    await finger.down(point)
    await opened(page)
    await page.waitForTimeout(600)
  }
  return {
    ...finger,
    hold,
    // Comes down and rests only until the circle is open, for a finger that
    // comes up where it is, which the time it rested makes no difference to.
    rest: async (point: Point) => {
      await finger.down(point)
      await opened(page)
    },
    choose: async (point: Point, name: string) => {
      await hold(point)
      await finger.goTo(await placeOf(page, name))
      // What takes music away is lit once the finger has rested on it.
      await isLit(page, name)
      await finger.up()
      await circleOn(page).waitFor({ state: 'detached' })
    },
  }
}

export function circleOn(page: Page) {
  return page.getByRole('menu')
}

// Waits for a circle, and for it to be as large as it gets.
export async function opened(page: Page): Promise<void> {
  await circleOn(page).waitFor()
  await circleOn(page).evaluate((circle) =>
    Promise.all(
      circle.getAnimations({ subtree: true }).map(({ finished }) => finished),
    ),
  )
}

export function choice(page: Page, name: string) {
  return circleOn(page).getByLabel(name, { exact: true })
}

export async function isLit(page: Page, name: string): Promise<void> {
  await choice(page, name).and(page.locator('[data-lit]')).waitFor()
}

export async function placeOf(page: Page, name: string): Promise<Point> {
  const box = await choice(page, name).boundingBox()
  assert.ok(box)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

// What is on the open circle, each choice after its place.
export function choicesOn(page: Page): Promise<string> {
  return circleOn(page)
    .locator('.circle > button')
    .evaluateAll((all) =>
      all
        .map(
          (one) =>
            `${one.getAttribute('data-way')} ${one.getAttribute('aria-label')}`,
        )
        .join(', '),
    )
}

// Has a note picked and its circle open at its usual place, as Change opens it.
export async function openAt(page: Page, index: number): Promise<void> {
  const { x, y } = await notehead(page, index)
  await page.touchscreen.tap(x, y)
  await press(page, 'Change')
  await opened(page)
}

// The middle of a word, a chord name, or a finger's number on the page.
export async function written(page: Page, text: string): Promise<Point> {
  const box = await page
    .locator('.systems text')
    .getByText(text, { exact: true })
    .first()
    .boundingBox()
  assert.ok(box)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

// How many steps the first staff's notes in the first measure, which were E, E,
// F, and G, stand over where they were.
export async function raised(page: Page): Promise<number[]> {
  const { parts } = await savedScore(page, ODE)
  const events = parts[0]?.staves[0]?.measures[0]?.voices[0]?.events ?? []
  const were = ['E', 'E', 'F', 'G']
  return events.map(({ notes: [note] }, index) => {
    assert.ok(note)
    const steps = 'CDEFGAB'
    const from = steps.indexOf(were[index] ?? '')
    return steps.indexOf(note.step) + 7 * (note.octave - 4) - from
  })
}

// A pencil that is down on a place, as the browser's own input.
export async function pencilOn(page: Page, { x, y }: Point) {
  const session = await page.context().newCDPSession(page)
  const send = (type: 'mousePressed' | 'mouseReleased', buttons: number) =>
    session.send('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button: 'left',
      buttons,
      clickCount: 1,
      pointerType: 'pen',
    })
  await send('mousePressed', 1)
  return { up: () => send('mouseReleased', 0) }
}

// Has every motion stand still at its start, as on a phone too busy to draw.
export async function stopMotion(page: Page): Promise<void> {
  const session = await page.context().newCDPSession(page)
  await session.send('Animation.enable')
  await session.send('Animation.setPlaybackRate', { playbackRate: 0 })
}

// What of the open circle is not where it belongs: a sign or a word that comes
// within `ROOM` pixels of the rim of its own round place or lies past it, a
// place that is not whole on the plate or touches another, and a plate that is
// not whole on the screen. A sign in letters or in the music font is measured
// as it is inked, not as the line it stands on, and no sign runs into the word
// under it.
export function straysOn(page: Page): Promise<string[]> {
  return circleOn(page).evaluate((layer) => {
    const ROOM = 3
    type Box = { left: number; top: number; right: number; bottom: number }
    const canvas = document.createElement('canvas').getContext('2d')
    if (!canvas) throw new Error('The browser has no canvas')
    const inked = (sign: HTMLElement): Box => {
      const { fontStyle, fontWeight, fontSize, fontFamily } =
        getComputedStyle(sign)
      canvas.font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`
      const ink = canvas.measureText(sign.textContent ?? '')
      const range = document.createRange()
      range.selectNodeContents(sign)
      const { left } = range.getBoundingClientRect()
      // Where the line the sign stands on is: the foot of something with no
      // height put after it.
      const mark = sign.appendChild(document.createElement('i'))
      mark.style.cssText = 'display:inline-block;width:0;height:0'
      const line = mark.getBoundingClientRect().bottom
      mark.remove()
      return {
        left: left - ink.actualBoundingBoxLeft,
        right: left + ink.actualBoundingBoxRight,
        top: line - ink.actualBoundingBoxAscent,
        bottom: line + ink.actualBoundingBoxDescent,
      }
    }
    // The lines of the words that stand in something itself, beside any sign.
    const linesOf = (word: Element): Box[] =>
      [...word.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .flatMap((text) => {
          const range = document.createRange()
          range.selectNodeContents(text)
          return [...range.getClientRects()]
        })
    const round = (box: DOMRect) => ({
      x: box.left + box.width / 2,
      y: box.top + box.height / 2,
      reach: box.width / 2,
    })
    const found: string[] = []
    const plate = layer.querySelector('.circle-plate')
    if (!plate) return ['no plate']
    const whole = round(plate.getBoundingClientRect())
    if (
      whole.x - whole.reach < 0 ||
      whole.y - whole.reach < 0 ||
      whole.x + whole.reach > innerWidth ||
      whole.y + whole.reach > innerHeight
    ) {
      found.push('the plate is not whole on the screen')
    }
    const places = [
      ...layer.querySelectorAll<HTMLElement>(
        '.circle > button, .circle-middle',
      ),
    ].map((place) => ({
      place,
      name: place.getAttribute('aria-label') ?? 'the middle',
      ...round(place.getBoundingClientRect()),
    }))
    for (const [index, one] of places.entries()) {
      const fromMiddle = Math.hypot(one.x - whole.x, one.y - whole.y)
      if (fromMiddle + one.reach > whole.reach - ROOM) {
        found.push(`${one.name} is not whole on the plate`)
      }
      for (const other of places.slice(index + 1)) {
        const apart = Math.hypot(one.x - other.x, one.y - other.y)
        if (apart < one.reach + other.reach) {
          found.push(`${one.name} touches ${other.name}`)
        }
      }
      const parts: [string, Box][] = [
        ...[...one.place.querySelectorAll<HTMLElement>('.glyph, .symbol')].map(
          (sign): [string, Box] => ['sign', inked(sign)],
        ),
        ...[...one.place.querySelectorAll('svg')].map((sign): [string, Box] => [
          'sign',
          sign.getBoundingClientRect(),
        ]),
        ...[...one.place.querySelectorAll('.word')]
          .flatMap(linesOf)
          .map((line): [string, Box] => ['word', line]),
        ...(one.place.matches('.circle-middle')
          ? linesOf(one.place).map((line): [string, Box] => ['word', line])
          : []),
      ]
      const foot = (what: string) =>
        parts.filter(([part]) => part === what).map(([, box]) => box.bottom)
      const head = parts
        .filter(([part]) => part === 'word')
        .map(([, box]) => box.top)
      if (Math.max(...foot('sign')) > Math.min(...head)) {
        found.push(`the sign of ${one.name} runs into its word`)
      }
      for (const [what, { left, top, right, bottom }] of parts) {
        const out = Math.max(
          ...[left, right].flatMap((x) =>
            [top, bottom].map((y) => Math.hypot(x - one.x, y - one.y)),
          ),
        )
        if (out > one.reach - ROOM) {
          found.push(
            `the ${what} of ${one.name} reaches ${out.toFixed(1)} of ${one.reach}`,
          )
        }
      }
    }
    return found
  })
}

// The names of what can be pressed over a score, and whether each is round.
export function pressedOverScore(page: Page): Promise<string[]> {
  return page
    .locator('.editor')
    .locator('button:visible, a:visible')
    .evaluateAll((all) =>
      all
        .filter((one) => !one.closest('.systems'))
        .map((one) => {
          const { width, height } = one.getBoundingClientRect()
          const isRound =
            width === height && getComputedStyle(one).borderRadius === '50%'
          return `${one.getAttribute('aria-label') ?? one.textContent}${isRound ? ', round' : ''}`
        }),
    )
}

// A phone, and a tablet upright and on its side, each with what covers its top
// and its foot.
export const COVERED = [
  { width: 390, height: 844, top: 59, bottom: 34 },
  { width: 820, height: 1180, top: 24, bottom: 20 },
  { width: 1180, height: 820, top: 24, bottom: 20 },
]

// Where things of the page and over it stand, from the top of the screen: the
// foot of the lower of the two round buttons at the top, the top of the title,
// of the composer’s name, and of the music, the top and the foot of the bar, how
// far down the paper under it is whole, and whether that paper is shown.
export function roomOnPage(page: Page) {
  return page.evaluate(() => {
    const box = (selector: string) => {
      const found = document.querySelector(`.editor ${selector}`)
      if (!found) throw new Error(`Nothing is ${selector}`)
      return found.getBoundingClientRect()
    }
    const margin = box('.foot-margin')
    const shown = document
      .querySelector('.foot-margin')
      ?.checkVisibility({ opacityProperty: true })
    return {
      buttons: Math.max(box('.way-back').bottom, box('.options-opener').bottom),
      title: box('.heading h2').top,
      composer: box('.heading p').top,
      music: box('.systems svg').top,
      bar: box('.score-bar .tool').top,
      barFoot: box('.score-bar .tool').bottom,
      paper: margin.top + 24,
      isPaperShown: shown,
    }
  })
}

// On a small phone, a phone, and a tablet, each also with the browser's letters
// as large as they are set.
export const SCREENS = [
  [320, 568],
  [390, 844],
  [820, 1180],
] as const

export const LOOKS = ['label', 'material', 'riso', 'sheer', 'sheer as glass']

// The app in a look, with a score open.
export async function openIn(look: string, width = 390, height = 844) {
  const context = await newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
  })
  const [name, , kind] = look.split(' ')
  await context.addInitScript(
    (settings) => {
      localStorage['gakufu.settings'] ??= JSON.stringify(settings)
    },
    { look: name, ...(kind && { sheer: kind }) },
  )
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(address)
  await openSample(page, ODE)
  return { context, page, errors }
}

// What of the circle moves now, with every motion held at its start: the name
// of each motion, how long it takes, and for a circle the place on the screen
// that it grows out of or goes into. Anything but a motion of `opacity` or a
// transform is named too. All of it is then ended, and the picture of a circle
// that went is gone before the next one is looked for.
export async function motionsOf(page: Page): Promise<string[]> {
  const motions = await page.evaluate(() => {
    const FREE = ['opacity', 'scale', 'rotate', 'translate', 'transform']
    const found = document.getAnimations().flatMap((motion) => {
      const { effect } = motion
      if (!(motion instanceof CSSAnimation)) return []
      if (!(effect instanceof KeyframeEffect)) return []
      const moved = effect.target
      if (!moved?.matches('.circle-layer :is(.circle, .is-chosen > button)')) {
        return []
      }
      const { left, top, transformOrigin } = getComputedStyle(moved)
      const [x = 0, y = 0] = [left, top].map(Number.parseFloat)
      const [byX = 0, byY = 0] = transformOrigin
        .split(' ')
        .map(Number.parseFloat)
      const place = moved.matches('.circle')
        ? `, at ${Math.round(x + byX)} ${Math.round(y + byY)}`
        : ''
      const others = effect
        .getKeyframes()
        .flatMap((frame) => Object.keys(frame))
        .filter((name) => !FREE.includes(name))
        .filter(
          (name) => !/^(offset|computedOffset|easing|composite)$/.test(name),
        )
      const costly = others.length > 0 ? `, moving ${others.join(' ')}` : ''
      const { duration } = effect.getComputedTiming()
      return [`${motion.animationName}, ${duration} ms${place}${costly}`]
    })
    for (const motion of document.getAnimations()) motion.finish()
    return found.toSorted()
  })
  await page.locator('.circle-parting').waitFor({ state: 'detached' })
  return motions
}

// What names what is chosen in the open circle, and takes its measure.
export function middleOn(page: Page) {
  return circleOn(page).locator('.circle-middle')
}

export const placed = ({ x, y }: Point) => `${Math.round(x)} ${Math.round(y)}`

// Where the middle of the open circle is.
export async function middleOf(page: Page): Promise<Point> {
  const plate = await page.locator('.circle-plate').boundingBox()
  assert.ok(plate)
  return { x: plate.x + plate.width / 2, y: plate.y + plate.height / 2 }
}
