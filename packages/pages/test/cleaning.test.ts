import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cleanedPage, placeAsItCame, type Turn } from '../src/clean.ts'
import type { Colours, Gray } from '../src/picture.ts'
import { addedTurns, turned, turnedTo, unturned } from '../src/picture.ts'
import { placesOn, pointsOf, type Stroke } from '../src/marks.ts'
import { placesBefore } from '../src/straighten.ts'
import { madePage, placeSeen, seen, type Page, type Seen } from './madePage.ts'

const SPACE = 8
const SCAN: Seen = { slant: 1.3, paper: [235, 230, 215], ink: 40, grain: 0.02 }
// A page that curls and lies aslant under a lamp, on yellow paper.
const PHOTO: Seen = {
  slant: -2.4,
  curl: 12,
  shadow: 0.45,
  paper: [225, 215, 195],
  ink: 50,
  grain: 0.03,
}

// The page as it is when it is held turned to the right.
function held(page: Colours, turn: Turn): Colours {
  const { width, height } = page
  const colours = [0, 1, 2].map((colour) => {
    const data = new Uint8Array(width * height)
    for (const at of data.keys()) data[at] = page.data[at * 4 + colour] ?? 0
    return turned({ width, height, data }, turn)
  })
  const [first] = colours
  assert.ok(first)
  const data = new Uint8ClampedArray(page.data.length).fill(255)
  for (const [colour, one] of colours.entries()) {
    for (const [at, value] of one.data.entries()) data[at * 4 + colour] = value
  }
  return { width: first.width, height: first.height, data }
}

// Cleans a page that was seen so, and tells where each place on the page as it
// was made has come to on the cleaned one.
function cleanedFrom(page: Page, how: Seen, turn: Turn = 0) {
  const raw = held(seen(page, how), turn)
  const result = cleanedPage(raw)
  assert.ok(result)
  const { picture, cleaning } = result
  const before = placesBefore(cleaning)
  const cameFrom = (x: number, y: number) =>
    unturned(before(x, y), cleaning.turn, raw.width, raw.height)
  const placeOf = (x: number, y: number): [number, number] => {
    const [seenX, seenY] = placeSeen(page, how, x, y)
    const back = ((4 - turn) % 4) as Turn
    const [wantedX, wantedY] = unturned(
      { x: seenX, y: seenY },
      back,
      raw.width,
      raw.height,
    )
    // Closer at each step, by how the places move from one pixel to the next.
    let [x1, y1] = [picture.width / 2, picture.height / 2]
    for (let step = 0; step < 30; step += 1) {
      const [atX, atY] = cameFrom(x1, y1)
      const [rightX, rightY] = cameFrom(x1 + 1, y1)
      const [downX, downY] = cameFrom(x1, y1 + 1)
      const [a, b, c, d] = [
        rightX - atX,
        downX - atX,
        rightY - atY,
        downY - atY,
      ]
      const [offX, offY] = [wantedX - atX, wantedY - atY]
      const whole = a * d - b * c
      x1 += (d * offX - b * offY) / whole
      y1 += (a * offY - c * offX) / whole
    }
    return [x1, y1]
  }
  return { picture, cleaning, placeOf }
}

// The darkest pixel on or beside a place.
function darkestAt(picture: Gray, [x, y]: [number, number]): number {
  const near = [-1, 0, 1].flatMap((down) =>
    [-1, 0, 1].map(
      (across) =>
        picture.data[
          Math.floor(y + down) * picture.width + Math.floor(x + across)
        ] ?? 255,
    ),
  )
  return Math.min(...near)
}

function lost(
  page: Page,
  { picture, placeOf }: ReturnType<typeof cleanedFrom>,
): string[] {
  return page.marks
    .filter(({ x, y }) => darkestAt(picture, placeOf(x, y)) > 90)
    .map(({ name }) => name)
}

test('every dot of a slanting scan is there and dark once it is cleaned', () => {
  const page = madePage({ space: SPACE })
  assert.equal(page.marks.length, 116)
  assert.deepEqual(lost(page, cleanedFrom(page, SCAN)), [])
})

test('every dot of a photo of a curled page in a shadow is there and dark', () => {
  const page = madePage({ space: SPACE })
  assert.deepEqual(lost(page, cleanedFrom(page, PHOTO)), [])
})

test('a speck of one pixel stays, and is not taken for dirt', () => {
  const page = madePage({ space: SPACE })
  page.line([500, 100.5], [501, 100.5], 1)
  const { picture } = cleanedFrom(page, {})
  assert.equal(picture.data[100 * picture.width + 500], 0)
})

test('a beam as thin as a staff line is dark along all of it', () => {
  const page = madePage({ space: SPACE })
  const [from, to] = [
    [200, 100],
    [400, 112],
  ] as const
  page.line([...from], [...to], SPACE * 0.15)
  const cleaned = cleanedFrom(page, PHOTO)
  const along = Array.from({ length: 51 }, (_, step) => {
    const share = 0.01 + (step / 50) * 0.98
    return darkestAt(
      cleaned.picture,
      cleaned.placeOf(
        from[0] + (to[0] - from[0]) * share,
        from[1] + (to[1] - from[1]) * share,
      ),
    )
  })
  assert.ok(Math.max(...along) < 160, `as light as ${Math.max(...along)}`)
})

test('a pencil’s faint line is still seen, on paper that is white', () => {
  const page = madePage({ space: SPACE })
  page.line([300, 80], [360, 100], SPACE * 0.25, 0.3)
  const { picture, placeOf } = cleanedFrom(page, SCAN)
  assert.ok(darkestAt(picture, placeOf(330, 90)) < 215)
  const white = picture.data.filter((light) => light === 255).length
  assert.ok(white > picture.data.length * 0.85)
})

test('red, blue, and yellow marks are darker than the paper', () => {
  const page = seen(madePage({ space: SPACE }), {})
  const colours = [
    [230, 40, 40],
    [70, 90, 230],
    [255, 240, 90],
  ]
  for (const [index, colour] of colours.entries()) {
    for (let y = 60; y < 70; y += 1) {
      for (let x = 100 + index * 100; x < 130 + index * 100; x += 1) {
        page.data.set(colour, (y * page.width + x) * 4)
      }
    }
  }
  const { picture } = cleanedPage(page) ?? {}
  assert.ok(picture)
  for (const x of [115, 215, 315]) {
    assert.ok((picture.data[65 * picture.width + x] ?? 255) < 120)
  }
})

test('the lines of a slanting, curled photo are level once it is cleaned', () => {
  const page = madePage({ space: SPACE })
  const { placeOf } = cleanedFrom(page, PHOTO)
  // The top line of the fourth staff, from its start to its end.
  const y = SPACE * (16 + 3 * 18)
  const heights = [100, 300, 480, 660, 860].map((x) => placeOf(x, y)[1])
  const drop = Math.max(...heights) - Math.min(...heights)
  assert.ok(drop < 2, `${drop} pixels from level`)
})

for (const turn of [1, 2, 3] as const) {
  test(`a page held turned ${turn * 90} degrees is put the right way up`, () => {
    const page = madePage({ space: SPACE })
    const { cleaning } = cleanedFrom(page, SCAN, turn)
    assert.equal(cleaning.turn, 4 - turn)
  })
}

test('the page as it was has its marks where the cleaned one has them', () => {
  const page = madePage({ space: SPACE })
  const how: Seen = { slant: 178.5 }
  const { cleaning, placeOf } = cleanedFrom(page, how)
  assert.equal(cleaning.turn, 2)
  const [a, b, c, d, e, f] = placeAsItCame(cleaning)
  for (const { name, x, y } of page.marks) {
    const [atX, atY] = placeOf(x, y)
    const [wantedX, wantedY] = placeSeen(page, how, x, y)
    const off = Math.hypot(
      a * atX + c * atY + e - wantedX,
      b * atX + d * atY + f - wantedY,
    )
    assert.ok(off < 2, `${name} is ${off.toFixed(1)} off`)
  }
})

test('a page is turned as it is asked to be, whatever its music says', () => {
  const page = seen(madePage({ space: SPACE }), SCAN)
  assert.equal(cleanedPage(page, 2)?.cleaning.turn, 2)
  assert.equal(cleanedPage(page, 1)?.cleaning.turn, 1)
})

test('a page that is straight and clean keeps its size and its pixels in place', () => {
  const page = madePage({ space: SPACE })
  const { picture, cleaning } = cleanedFrom(page, {})
  assert.equal(cleaning.slant, 0)
  assert.deepEqual(cleaning.bend, [])
  assert.deepEqual([picture.width, picture.height], [960, 1360])
})

test('the black round a scan is not taken for music, and what is is', () => {
  const page = madePage({ space: SPACE })
  // Black along the left edge and the top, and a mark near the right one.
  page.line([15, 0], [25, 1360], 50)
  page.line([0, 4], [960, 4], 8)
  page.mark('near the edge', 940, 900, 6)
  const { cleaning } = cleanedFrom(page, {})
  assert.equal(cleaning.turn, 0)
  assert.deepEqual(cleaning.content, {
    left: 72,
    top: 96,
    right: 944,
    bottom: 1192,
  })
})

test('a picture in colour, as a cover is, is left as it is', () => {
  const [width, height] = [400, 600]
  const data = new Uint8ClampedArray(width * height * 4)
  for (let at = 0; at < width * height; at += 1) {
    const x = at % width
    data.set([90 + (x % 97), 60 + (at % 83), 130 + (x % 41), 255], at * 4)
  }
  assert.equal(cleanedPage({ width, height, data }), undefined)
})

// The page's small marks as lines written on it as it came, each a dot.
function writtenOver(page: Page, how: Seen, turn: Turn): Stroke[] {
  const { width, height } = held(seen(page, how), turn)
  return page.marks.map(({ x, y }, id) => {
    const [seenX, seenY] = placeSeen(page, how, x, y)
    const [heldX, heldY] = turnedTo(seenX, seenY, turn, page.width, page.height)
    assert.ok(heldX < width && heldY < height)
    return { id, ink: 'red', width: 0, points: [heldX / width, heldY / width] }
  })
}

function pageOf({ picture, cleaning }: ReturnType<typeof cleanedFrom>) {
  const { width, height } = picture
  return {
    number: 1,
    width,
    height,
    frame: cleaning.content ?? {
      left: 0,
      top: 0,
      right: width,
      bottom: height,
    },
    cleaned: { ...cleaning, bytes: 0 },
    lines: [],
    cuts: [],
  }
}

for (const [name, how, turn] of [
  ['a slanting scan', SCAN, 0],
  ['a photo of a curled page', PHOTO, 0],
  ['a photo of a curled page on its side', PHOTO, 1],
  ['a scan that is upside down', SCAN, 2],
] as const) {
  test(`what is written on a dot of ${name} is on it once it is cleaned, turned again, and as it was`, () => {
    const page = madePage({ space: SPACE })
    const strokes = writtenOver(page, how, turn)
    const cleaned = cleanedFrom(page, how, turn)
    const shownOn = ({ picture, cleaning }: typeof cleaned) => {
      const places = placesOn(pageOf({ ...cleaned, picture, cleaning }), false)
      return strokes.flatMap((stroke) => pointsOf(stroke, places))
    }
    const offIts = (result: typeof cleaned) =>
      shownOn(result).filter(
        ({ x, y }) => darkestAt(result.picture, [x, y]) > 90,
      )
    assert.equal(strokes.length, 116)
    assert.deepEqual(offIts(cleaned), [])

    const again = cleanedPage(
      held(seen(page, how), turn),
      addedTurns(cleaned.cleaning.turn, 1),
    )
    assert.ok(again)
    assert.deepEqual(offIts({ ...cleaned, ...again }), [])

    // The page as it was is drawn by `placeAsItCame`, and so is held straight
    // and is still bent.
    const [a, b, c, d, e, f] = placeAsItCame(cleaned.cleaning)
    const asItWas = placesOn(pageOf(cleaned), true)
    for (const stroke of strokes) {
      const [{ x, y } = { x: 0, y: 0 }] = pointsOf(stroke, asItWas)
      const [cameX = 0, cameY = 0] = stroke.points
      const { width } = asItWas
      assert.ok(Math.abs(a * x + c * y + e - cameX * width) < 0.01)
      assert.ok(Math.abs(b * x + d * y + f - cameY * width) < 0.01)
    }
  })
}

test('what is written on a page that was cleaned is shown where it was written', () => {
  const page = pageOf(cleanedFrom(madePage({ space: SPACE }), PHOTO, 3))
  for (const asItWas of [false, true]) {
    const { taken, shown } = placesOn(page, asItWas)
    for (const [x, y] of [
      [0, 0],
      [317, 640],
      [page.width, page.height],
    ] as const) {
      const { x: atX, y: atY } = taken(x, y)
      const back = shown(atX, atY)
      assert.ok(Math.hypot(back.x - x, back.y - y) < 0.01)
    }
  }
})
