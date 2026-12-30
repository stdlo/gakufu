import assert from 'node:assert/strict'
import { inflateSync } from 'node:zlib'
import { test } from 'node:test'
import { pngOf, sixteenGrays } from '../src/files.ts'
import { pdfOf } from '../src/pdf.ts'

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
  const data = png.subarray(41, 41 + view.getUint32(33))
  // Each row starts with 2, for what differs from the row above.
  assert.deepEqual(
    [...inflateSync(data)],
    [2, 0x0f, 0x80, 2, 0x01 - 0x0f + 256, 0xe0 - 0x80],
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
