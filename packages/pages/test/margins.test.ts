import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { BookPage, Box } from '../src/book.ts'
import { framed } from '../src/margins.ts'

const SHEET = { width: 1200, height: 1600 }

// A cleaned page with so much on it.
function pageOf(content: Box | undefined, size = SHEET): BookPage {
  const { width, height } = size
  const cleaned = { ...size, turn: 0 as const, slant: 0, bend: [], bytes: 9 }
  return {
    ...size,
    number: 1,
    frame: { left: 0, top: 0, right: width, bottom: height },
    lines: [],
    cuts: [0],
    cleaned: { ...cleaned, ...(content && { content }) },
  }
}

function framesOf(pages: BookPage[], from: 'pdf' | 'photos' = 'pdf'): Box[] {
  return framed(pages, from).map(({ frame }) => frame)
}

const FULL = { left: 100, top: 80, right: 1100, bottom: 1480 }

test('every page of a scan is shown as large, with its music at the same place', () => {
  const frames = framesOf([
    pageOf(FULL),
    pageOf({ left: 180, top: 60, right: 1160, bottom: 1400 }),
    // The last page of a piece, half empty.
    pageOf({ left: 120, top: 90, right: 1120, bottom: 700 }),
  ])
  assert.deepEqual(frames, [
    { left: 75, top: 55, right: 1125, bottom: 1505 },
    { left: 155, top: 35, right: 1205, bottom: 1485 },
    { left: 95, top: 65, right: 1145, bottom: 1515 },
  ])
})

test('a page with more on it than the others is shown whole, and they stay as large', () => {
  const larger = { left: 10, top: 5, right: 1190, bottom: 1600 }
  const frames = framesOf([pageOf(FULL), pageOf(FULL), pageOf(larger)])
  assert.deepEqual(frames[0], { left: 75, top: 55, right: 1125, bottom: 1505 })
  assert.deepEqual(frames[2], {
    left: -15,
    top: -20,
    right: 1215,
    bottom: 1625,
  })
})

test('a title alone stands in the middle, and an empty page is as large as the rest', () => {
  const frames = framesOf([
    pageOf(FULL),
    pageOf({ left: 500, top: 600, right: 700, bottom: 650 }),
    pageOf(undefined),
  ])
  assert.deepEqual(frames[1], { left: 75, top: 575, right: 1125, bottom: 2025 })
  assert.deepEqual(frames[2], {
    left: -25,
    top: -25,
    right: 1025,
    bottom: 1425,
  })
})

test('a photo is shown by what is on it alone, however far away it was taken', () => {
  const near = { left: 100, top: 80, right: 1100, bottom: 1480 }
  const far = { left: 300, top: 400, right: 1050, bottom: 1450 }
  const title = { left: 500, top: 600, right: 700, bottom: 650 }
  assert.deepEqual(
    framesOf([pageOf(near), pageOf(far), pageOf(title)], 'photos'),
    [
      { left: 75, top: 55, right: 1125, bottom: 1505 },
      { left: 281, top: 381, right: 1069, bottom: 1469 },
      { left: 222, top: 582, right: 978, bottom: 668 },
    ],
  )
})

test('a scan is as large as those of its own size, and not as a finer one or one on its side', () => {
  const small = { width: 800, height: 1067 }
  const content = { left: 70, top: 50, right: 730, bottom: 990 }
  const frames = framesOf([
    pageOf(FULL),
    pageOf(content, small),
    // A sheet that was cut by hand is a little larger.
    pageOf({ ...content, bottom: 400 }, { width: 806, height: 1070 }),
    pageOf(
      { left: 80, top: 70, right: 1500, bottom: 1100 },
      { width: 1600, height: 1200 },
    ),
  ])
  assert.deepEqual(frames.slice(1), [
    { left: 53, top: 33, right: 747, bottom: 1007 },
    { left: 53, top: 33, right: 747, bottom: 1007 },
    { left: 44, top: 34, right: 1536, bottom: 1136 },
  ])
})

test('a page with nothing on it, alone in its book, and one shown as it was are shown whole', () => {
  const whole = { left: 0, top: 0, right: 1200, bottom: 1600 }
  assert.deepEqual(framesOf([pageOf(undefined)]), [whole])
  assert.deepEqual(framesOf([{ ...pageOf(FULL), asItWas: true }]), [whole])
})

test('print among the scans of a book keeps all of its page, and a scan is framed', () => {
  const { cleaned: _, ...print } = pageOf(undefined)
  assert.deepEqual(framesOf([print, pageOf(FULL)]), [
    { left: 0, top: 0, right: 1200, bottom: 1600 },
    { left: 75, top: 55, right: 1125, bottom: 1505 },
  ])
})
