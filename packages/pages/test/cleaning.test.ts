import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inflateSync } from 'node:zlib'
import { cleanedPage, placeAsItCame, type Turn } from '../src/clean.ts'
import { sixteenGrays } from '../src/files.ts'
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

// A cleaned page with its picture as it is stored, in sixteen grays.
async function stored<Cleaned extends { picture: Gray }>(
  cleaned: Cleaned,
): Promise<Cleaned> {
  const { width, height, data } = await sixteenGrays(cleaned.picture)
  const rows = inflateSync(data)
  const long = Math.ceil(width / 2)
  const picture = { width, height, data: new Uint8Array(width * height) }
  const row = new Uint8Array(long)
  for (let y = 0; y < height; y += 1) {
    // Each row says first whether it is as it is, or what differs from the byte
    // before, 1, or from the row above, 2.
    const start = y * (long + 1)
    const way = rows[start]
    for (let at = 0; at < long; at += 1) {
      const before = [0, row[at - 1] ?? 0, row[at] ?? 0][way ?? 0] ?? 0
      row[at] = before + (rows[start + 1 + at] ?? 0)
    }
    for (let x = 0; x < width; x += 1) {
      const two = row[Math.floor(x / 2)] ?? 0
      picture.data[y * width + x] = (x % 2 === 0 ? two >> 4 : two & 15) * 17
    }
  }
  return { ...cleaned, picture }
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

test('every dot of a slanting scan is there and dark once it is cleaned', async () => {
  const page = madePage({ space: SPACE })
  assert.equal(page.marks.length, 116)
  assert.deepEqual(lost(page, await stored(cleanedFrom(page, SCAN))), [])
})

test('every dot of a photo of a curled page in a shadow is there and dark', async () => {
  const page = madePage({ space: SPACE })
  assert.deepEqual(lost(page, await stored(cleanedFrom(page, PHOTO))), [])
})

test('a speck of one pixel stays, and is not taken for dirt', async () => {
  const page = madePage({ space: SPACE })
  page.line([500, 100.5], [501, 100.5], 1)
  const { picture } = await stored(cleanedFrom(page, {}))
  assert.equal(picture.data[100 * picture.width + 500], 0)
})

test('a beam as thin as a staff line is dark along all of it', async () => {
  const page = madePage({ space: SPACE })
  const [from, to] = [
    [200, 100],
    [400, 112],
  ] as const
  page.line([...from], [...to], SPACE * 0.15)
  const cleaned = await stored(cleanedFrom(page, PHOTO))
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

test('a pencil’s faint line is still seen, on paper that is white', async () => {
  const page = madePage({ space: SPACE })
  page.line([300, 80], [360, 100], SPACE * 0.25, 0.3)
  // And one hardly darker than the grain of the paper.
  page.line([500, 80], [560, 80], SPACE * 0.25, 0.04)
  const { picture, placeOf } = await stored(cleanedFrom(page, SCAN))
  assert.ok(darkestAt(picture, placeOf(330, 90)) < 215)
  const faintest = Array.from({ length: 50 }, (_, at) =>
    darkestAt(picture, placeOf(505 + at, 80)),
  )
  assert.ok(faintest.filter((light) => light < 255).length > 45)
  const white = picture.data.filter((light) => light === 255).length
  assert.ok(white > picture.data.length * 0.85)
})

// Lays a colour over a box of a page, as a marker's ink or print does: what
// was dark there is darker still.
function laid(
  { width, data }: Colours,
  colour: readonly [number, number, number],
  box: { left: number; top: number; right: number; bottom: number },
): void {
  for (let y = box.top; y < box.bottom; y += 1) {
    for (let x = box.left; x < box.right; x += 1) {
      const at = (y * width + x) * 4
      for (const [index, share] of colour.entries()) {
        data[at + index] = ((data[at + index] ?? 0) * share) / 255
      }
    }
  }
}

function storedFrom(page: Colours) {
  const cleaned = cleanedPage(page)
  assert.ok(cleaned)
  return stored(cleaned)
}

// The page as a scanner that has no colour gives it.
function inGrays({ width, height, data }: Colours): Colours {
  const grays = data.slice()
  for (let at = 0; at < data.length; at += 4) {
    const [red = 0, green = 0, blue = 0] = data.subarray(at, at + 3)
    grays.fill(red * 0.299 + green * 0.587 + blue * 0.114, at, at + 3)
  }
  return { width, height, data: grays }
}

function middle(numbers: number[]): number {
  return numbers.toSorted((a, b) => a - b)[Math.floor(numbers.length / 2)] ?? 0
}

function lightIn(
  { width, data }: Gray,
  box: { left: number; top: number; right: number; bottom: number },
): number {
  const light: number[] = []
  for (let y = box.top; y < box.bottom; y += 1) {
    light.push(...data.subarray(y * width + box.left, y * width + box.right))
  }
  return middle(light)
}

test('lines of a red pen, a blue pencil, and a yellow one are darker than the paper', async () => {
  const page = seen(madePage({ space: SPACE }), {})
  const colours = [
    [230, 40, 40],
    [70, 90, 230],
    [255, 240, 90],
  ] as const
  for (const [index, colour] of colours.entries()) {
    const left = 100 + index * 100
    laid(page, colour, { left, top: 60, right: left + 30, bottom: 63 })
  }
  const { picture } = await storedFrom(page)
  const [red = 255, blue = 255, yellow = 255] = [115, 215, 315].map(
    (x) => picture.data[61 * picture.width + x],
  )
  assert.ok(red < 120 && blue < 120, `${red} and ${blue}`)
  assert.ok(yellow < 200, `${yellow}`)
})

test('notes under a marker of any colour are read through it, in a scan, in one of grays, and in a photo', async () => {
  const markers = {
    yellow: [255, 240, 90],
    pink: [255, 150, 200],
    'bright pink': [255, 110, 160],
    green: [150, 240, 140],
    orange: [255, 180, 80],
    blue: [120, 200, 255],
    purple: [200, 160, 255],
    'a pure yellow': [255, 255, 0],
  } as const
  const made = madePage({ space: SPACE })
  const boxes = Object.values(markers).map((_, staff) => {
    const top = SPACE * (16 + staff * 18) - 6
    return { left: 200, top, right: 600, bottom: top + 44 }
  })
  for (const { how, isGray, least } of [
    { how: SCAN, isGray: false, least: 150 },
    { how: PHOTO, isGray: false, least: 150 },
    { how: SCAN, isGray: true, least: 80 },
  ]) {
    // Held straight and flat, so that each place stays where it is.
    const page = seen(made, { ...how, slant: 0, curl: 0 })
    for (const [staff, colour] of Object.values(markers).entries()) {
      const box = boxes[staff]
      assert.ok(box)
      laid(page, colour, box)
    }
    const { picture } = await storedFrom(isGray ? inGrays(page) : page)
    const lightWhere = (staff: number, isWanted: (dark: number) => boolean) => {
      const { left = 0, top = 0, right = 0, bottom = 0 } = boxes[staff] ?? {}
      const light: number[] = []
      for (let y = top; y < bottom; y += 1) {
        for (let x = left; x < right; x += 1) {
          const at = y * made.width + x
          if (isWanted(made.dark[at] ?? 0)) light.push(picture.data[at] ?? 0)
        }
      }
      return middle(light)
    }
    for (const [staff, name] of Object.keys(markers).entries()) {
      const marked = lightWhere(staff, (dark) => dark === 0)
      const notes = lightWhere(staff, (dark) => dark > 0.9)
      assert.ok(marked > least, `${name} is ${marked}`)
      assert.ok(marked < 255, `${name} is not seen`)
      assert.ok(notes < 20, `the notes under ${name} are ${notes}`)
    }
  }
})

test('a black banner stays black, and one in a dark colour gray, with what is white on them', async () => {
  const page = seen(madePage({ space: SPACE, staves: 3 }), {
    ...PHOTO,
    slant: 0,
    curl: 0,
  })
  const banners = [
    [25, 22, 28],
    [30, 65, 165],
    [215, 40, 40],
  ] as const
  const tops = banners.map((colour, index) => {
    const top = 540 + index * 260
    // Two bands with a white line between them, which joins them at its ends.
    for (const box of [
      { left: 100, top, right: 850, bottom: top + 150 },
      { left: 100, top: top + 150, right: 120, bottom: top + 158 },
      { left: 830, top: top + 150, right: 850, bottom: top + 158 },
      { left: 100, top: top + 158, right: 850, bottom: top + 200 },
    ]) {
      laid(page, colour, box)
    }
    return top
  })
  const { picture } = await storedFrom(page)
  const found = tops.map((top) => ({
    ground: lightIn(picture, {
      left: 110,
      top: top + 10,
      right: 840,
      bottom: top + 140,
    }),
    line: lightIn(picture, {
      left: 130,
      top: top + 151,
      right: 820,
      bottom: top + 157,
    }),
  }))
  const [black, ...coloured] = found
  assert.ok(black && black.ground < 20, `black is ${black?.ground}`)
  for (const { ground } of coloured) assert.ok(ground < 210, `${ground}`)
  assert.deepEqual(
    found.map(({ line }) => line),
    [255, 255, 255],
  )
})

test('one red dot on a scan of grays is dark, wherever on the page it is', async () => {
  const page = seen(madePage({ space: 7, staves: 6 }), {})
  laid(page, [215, 30, 30], { left: 422, top: 60, right: 426, bottom: 64 })
  const { picture } = await storedFrom(page)
  assert.ok((picture.data[62 * picture.width + 424] ?? 255) < 120)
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

test('two pages scanned at once with a dark fold between them stay upright', () => {
  const [left, right] = [3, 9].map((seed) =>
    seen(madePage({ space: SPACE, seed }), { ...SCAN, slant: 0 }),
  )
  assert.ok(left && right)
  const { width, height } = left
  const page: Colours = {
    width: width * 2,
    height,
    data: new Uint8ClampedArray(width * 2 * height * 4),
  }
  for (let y = 0; y < height; y += 1) {
    const row = [y * width * 4, (y + 1) * width * 4] as const
    page.data.set(left.data.subarray(...row), y * width * 8)
    page.data.set(right.data.subarray(...row), y * width * 8 + width * 4)
  }
  const fold = { left: width - 40, top: 0, right: width + 40, bottom: height }
  laid(page, [102, 102, 102], fold)
  assert.equal(cleanedPage(page)?.cleaning.turn, 0)
})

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

test('a number and a finger at the very edge of a scan are on the page', () => {
  const page = madePage({ space: SPACE })
  page.mark('page number', 948, 1350, 10)
  page.mark('finger', 6, 700, 8)
  const straight = cleanedFrom(page, { ...SCAN, slant: 0 })
  assert.deepEqual(straight.cleaning.content, {
    left: 0,
    top: 96,
    right: 960,
    bottom: 1360,
  })
  const { cleaning, placeOf } = cleanedFrom(page, SCAN)
  assert.ok(cleaning.content)
  const { left, right, bottom } = cleaning.content
  const [numberX, numberY] = placeOf(948, 1350)
  assert.ok(left <= placeOf(6, 700)[0])
  assert.ok(right >= numberX && bottom >= numberY)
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

test('a picture in colour, as a cover is, is left as it is until it is turned', () => {
  const [width, height] = [400, 600]
  const data = new Uint8ClampedArray(width * height * 4)
  for (let at = 0; at < width * height; at += 1) {
    const [x, y] = [at % width, Math.floor(at / width)]
    const colour = [
      128 + 90 * Math.sin(x / 40),
      128 + 80 * Math.cos(y / 50),
      100 + 60 * Math.sin((x + y) / 70),
    ]
    data.set([...colour, 255], at * 4)
  }
  const picture = { width, height, data }
  assert.ok(!cleanedPage(picture))
  // It can be turned all the same.
  const result = cleanedPage(picture, 1)
  assert.ok(result)
  assert.equal(result.cleaning.turn, 1)
  // What was written on it before is then where it was.
  const frame = { left: 0, top: 0, right: width, bottom: height }
  const came = { number: 1, width, height, frame, lines: [], cuts: [] }
  const { x, y } = placesOn(came, false).taken(100, 60)
  const place = placesOn(pageOf(result), true).shown(x, y)
  const [a, b, c, d, e, f] = placeAsItCame(result.cleaning)
  const [atX, atY] = [
    a * place.x + c * place.y + e,
    b * place.x + d * place.y + f,
  ]
  assert.ok(Math.hypot(atX - 100, atY - 60) < 0.01, `${atX}, ${atY}`)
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

function pageOf({
  picture,
  cleaning,
}: Pick<ReturnType<typeof cleanedFrom>, 'picture' | 'cleaning'>) {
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
