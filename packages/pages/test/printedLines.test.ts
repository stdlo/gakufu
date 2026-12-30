import assert from 'node:assert/strict'
import { test } from 'node:test'
import { linesThatBegin } from '../src/linesThatBegin.ts'
import { Drawing, LEFT, pageOf, RIGHT, UNIT } from './drawnPage.ts'

test('the lines of a page are found with how many staves each has, where they are, and how each ends', () => {
  const { lines } = pageOf([
    { top: 200, staves: 2 },
    { top: 500, staves: 2, end: 'repeat' },
    { top: 800, end: 'final' },
  ])
  assert.deepEqual(
    lines.map(({ staves, end, top }) => ({ staves, end, top })),
    [
      { staves: 2, end: 'other', top: 201 },
      { staves: 2, end: 'repeat', top: 501 },
      { staves: 1, end: 'final', top: 801 },
    ],
  )
  for (const line of lines) {
    assert.ok(Math.abs(line.left - LEFT) <= 2, `left at ${line.left}`)
    assert.ok(Math.abs(line.right - RIGHT) <= 2, `right at ${line.right}`)
    assert.equal(line.unit, UNIT)
  }
})

test('a page that was scanned a little turned has the same lines and ends', () => {
  const drawing = new Drawing()
  drawing.line({ top: 300, staves: 2, end: 'repeat' })
  drawing.line({ top: 700, staves: 2, end: 'final' })
  assert.deepEqual(
    drawing.printed(0.02).lines.map(({ staves, end }) => ({ staves, end })),
    [
      { staves: 2, end: 'repeat' },
      { staves: 2, end: 'final' },
    ],
  )
})

test('two lines of one staff each stay two lines, however close they stand', () => {
  const { lines } = pageOf([{ top: 200 }, { top: 200 + 7 * UNIT }])
  assert.deepEqual(
    lines.map(({ staves }) => staves),
    [1, 1],
  )
})

test('rows of words and of the lines of a table are not taken for staves', () => {
  const drawing = new Drawing()
  // Five rows of letters as far apart as a staff's lines.
  for (let row = 0; row < 5; row += 1) {
    for (let x = LEFT; x < RIGHT; x += 11) {
      drawing.box(x, 200 + row * UNIT, 3 + ((x * 7 + row * 5) % 6), 5)
    }
  }
  // A table's lines, with writing between them.
  for (let row = 0; row < 5; row += 1) {
    drawing.box(LEFT, 400 + row * 30, 700, 2)
    for (let x = LEFT + row * 2; row < 4 && x < LEFT + 700; x += 9) {
      drawing.box(x, 408 + row * 30, 5, 14)
    }
  }
  drawing.line({ top: 800 })
  assert.deepEqual(
    drawing.printed().lines.map(({ top }) => top),
    [801],
  )
})

test('a page covered in fine level lines is one with no staves', () => {
  const drawing = new Drawing()
  for (let y = 0; y < 1600; y += 5) drawing.box(0, y, 1200, 1)
  assert.deepEqual(drawing.printed().lines, [])
})

test('a number over a line’s start is found where it is as high as a piece’s, and a measure’s is not taken for one', () => {
  const { lines } = pageOf([
    { top: 200, over: 'name' },
    { top: 500, over: 'measure number' },
    { top: 800 },
  ])
  assert.deepEqual(
    lines.map(({ isNamed }) => isNamed),
    [true, false, false],
  )
})

test('a line is cut from the one before over its number, and with none in the middle of the space between their notes', () => {
  const { lines } = pageOf([
    { top: 200 },
    { top: 500, over: 'name' },
    { top: 800 },
  ])
  const [first, named, unnamed] = lines.map(({ cut }) => cut)
  assert.equal(first, 0)
  // Its number begins 4 units over it, at 452.
  assert.ok(named && named > 250 && named < 452, `cut at ${named}`)
  // The notes over it begin 1 unit over it, at 788, and the staff before ends
  // at 550.
  assert.ok(unnamed && unnamed >= 660 && unnamed <= 680, `cut at ${unnamed}`)
})

test('a page can be cut over each line, and over and under words where no line is', () => {
  const drawing = new Drawing()
  drawing.line({ top: 300 })
  drawing.line({ top: 500 })
  // Two paragraphs, at 900 to 960 and at 1100 to 1160.
  for (const top of [900, 1100]) drawing.box(LEFT, top, 600, 60)
  const [first, second, ...round] = drawing.printed().cuts
  assert.equal(first, 0)
  // Between the first staff's end at 350 and the notes over the second.
  assert.ok(second && second > 350 && second < 488, `cut at ${second}`)
  assert.deepEqual(
    round.map((cut) => [cut > 550, cut > 960, cut > 1160]),
    [
      [true, false, false],
      [true, true, false],
    ],
  )
})

// The numbers of the lines that begin a piece, from 0 on the first page.
function beginningsOf(...pages: ReturnType<typeof pageOf>[]): number[] {
  return linesThatBegin(pages).flatMap((isFirst, line) =>
    isFirst ? [line] : [],
  )
}

test('a piece begins after a final bar line at a line with a number over it', () => {
  const page = pageOf([
    { top: 200, over: 'name' },
    { top: 400, end: 'final' },
    { top: 600, over: 'name' },
    { top: 800, end: 'final' },
    { top: 1000, over: 'name' },
  ])
  assert.deepEqual(beginningsOf(page), [0, 2, 4])
})

test('a final bar line alone, and a number alone, begin no piece', () => {
  const page = pageOf([
    { top: 200, end: 'final' },
    { top: 400 },
    { top: 600, over: 'name' },
    { top: 800 },
  ])
  assert.deepEqual(beginningsOf(page), [0])
})

test('a piece begins after a final bar line where the space is wider, the line is indented, or it has more or fewer staves', () => {
  const page = pageOf([
    { top: 100, end: 'final' },
    // Wider than the rest.
    { top: 400, end: 'final' },
    { top: 550, end: 'final', left: LEFT + 5 * UNIT },
    { top: 700, end: 'final', staves: 2 },
    { top: 950, end: 'final' },
    { top: 1100 },
  ])
  assert.deepEqual(beginningsOf(page), [0, 1, 2, 3, 4])
})

test('a piece goes on over the end of a page, and one that has ended does not', () => {
  const goesOn = pageOf([{ top: 200 }, { top: 400 }])
  const ends = pageOf([{ top: 200 }, { top: 400, end: 'final' }])
  assert.deepEqual(beginningsOf(goesOn, ends, goesOn), [0, 4])
})

test('after the end of a repeat a piece begins only at a line that has both a number and more space', () => {
  const page = pageOf([
    { top: 200, end: 'repeat' },
    { top: 350, over: 'name', end: 'repeat' },
    { top: 500, end: 'repeat' },
    { top: 800, end: 'repeat' },
    { top: 1100, over: 'name' },
    { top: 1250 },
  ])
  assert.deepEqual(beginningsOf(page), [0, 4])
})
