import assert from 'node:assert/strict'
import { inflateSync } from 'node:zlib'
import { test } from 'node:test'
import { pngOf, sixteenGrays } from '../src/files.ts'
import { pdfOf } from '../src/pdf.ts'

function rowsOf(png: Uint8Array<ArrayBuffer>): number[] {
  const length = new DataView(png.buffer).getUint32(33)
  return [...inflateSync(png.subarray(41, 41 + length))]
}

test('a page is written as a PNG of sixteen grays, of which only white is white', async () => {
  const png = pngOf(
    await sixteenGrays({
      width: 3,
      height: 2,
      data: Uint8Array.from([0, 255, 128, 0, 17, 254]),
    }),
  )
  const view = new DataView(png.buffer)
  assert.deepEqual([view.getUint32(16), view.getUint32(20)], [3, 2])
  assert.deepEqual([...png.subarray(24, 26)], [4, 0])
  // The first row starts with 1, for what differs from the byte to the left,
  // and the second with 0, as it is.
  assert.deepEqual(rowsOf(png), [1, 0x0f, 0x80 - 0x0f, 0, 0x01, 0xe0])
})

test('each row of a page is given in the way that says the least', async () => {
  const [white, black] = [255, 0]
  const line = Array<number>(8).fill(black)
  const stem = [white, black, white, white, white, white, white, white]
  const paper = Array<number>(8).fill(white)
  const png = pngOf(
    await sixteenGrays({
      width: 8,
      height: 4,
      data: Uint8Array.from([line, stem, stem, paper].flat()),
    }),
  )
  assert.deepEqual(
    rowsOf(png),
    [
      [2, 0, 0, 0, 0],
      [2, 0xf0, 0xff, 0xff, 0xff],
      // A stem is told from the stem above, and white paper from its left.
      [2, 0, 0, 0, 0],
      [1, 0xff, 0, 0, 0],
    ].flat(),
  )
})

test('a PDF has each picture where it is put, and says where its objects are', async () => {
  const picture = await sixteenGrays({
    width: 2,
    height: 1,
    data: Uint8Array.from([0, 255]),
  })
  const jpeg = { width: 9, height: 7, jpeg: Uint8Array.from([0xff, 0xd8]) }
  const pdf = pdfOf('Étude', [
    {
      width: 600,
      height: 800,
      pictures: [
        { picture, left: 0, top: 0, width: 600, height: 300 },
        { picture: jpeg, left: 10, top: 300, width: 580, height: 400 },
      ],
      lines: [],
    },
  ])
  const text = Buffer.from(pdf).toString('latin1')
  assert.match(
    text,
    /q 600\.000 0\.000 0\.000 300\.000 0\.000 500\.000 cm \/P0 Do Q/,
  )
  assert.match(
    text,
    /q 580\.000 0\.000 0\.000 400\.000 10\.000 100\.000 cm \/P1 Do Q/,
  )
  assert.match(text, /\/Title <feff00c90074007500640065>/)
  const starts = [...text.matchAll(/^(\d{10}) 00000 n $/gm)].map(([, at]) =>
    text.slice(Number(at), Number(at) + 7),
  )
  assert.deepEqual(starts, [
    '1 0 obj',
    '2 0 obj',
    '3 0 obj',
    '4 0 obj',
    '5 0 obj',
    '6 0 obj',
    '7 0 obj',
  ])
  const table = Number(/startxref\n(\d+)/.exec(text)?.[1])
  assert.equal(text.slice(table, table + 4), 'xref')
})
