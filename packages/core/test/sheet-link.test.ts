import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deflateRawSync } from 'node:zlib'
import {
  isSheetLink,
  odeToJoy,
  scoreFromFile,
  scoreToFile,
  sheetFragment,
  sheetFromLink,
  LinkError,
} from '../src/index.ts'

const SHEET = {
  text: 'G     C\nLa la ♪',
  title: 'Kettle',
  artist: 'The Tea Towels',
  capo: 2,
  tuning: 'E A D G B E',
  key: 'A',
  shapes: [
    { name: 'C', frets: [null, 3, 2, 0, 1, 0] },
    { name: 'G', frets: [10, 12, 12, 11, 10, 10] },
  ],
}

function linkTo(text: string): string {
  return sheetFragment(deflateRawSync(text))
}

function refusalOf(fragment: string): string {
  try {
    sheetFromLink(fragment)
  } catch (error) {
    if (error instanceof LinkError) return error.message
    throw error
  }
  return 'none'
}

const NOT_WHOLE =
  'The tab did not arrive whole. Send it again, or paste its text.'

test('compressed bytes are written with a version and a check, in characters an address keeps', () => {
  assert.equal(
    sheetFragment(Uint8Array.of(0xfb, 0xff, 0xbf, 0x01)),
    '#/sheet/1/-_-_AQ/99a502a7',
  )
})

test('a sheet’s fragment gives back its text, its facts, and its shapes', () => {
  const fragment =
    '#/sheet/1/TYyxDoJADIZfpencAXC7DZEw6MimDBdThXgehCtRQ3gQX8HH8knsORibDn' +
    '_-72tnFL4LGqwgTnHwOwvOwvv5QkLpxLHCLUsMhHaULkS9bhlqtlD3N3ZBydEOPZpMby' +
    'bf-bMqJeSwgQrWUCq_8EO7XFNo7cABzX5Gb6_xfaHtaWSJpZ-coxVllFBKSbPQz6r-rF' +
    'Rp9t2UYlaxWT4/c607553e'
  assert.ok(isSheetLink(fragment))
  assert.deepEqual(sheetFromLink(fragment), {
    text: 'G     C\nLa la ♪',
    title: 'Kettle',
    artist: 'The Tea Towels',
    capo: 2,
    tuning: 'E A D G B E',
    key: 'A',
    shapes: [
      {
        name: 'C',
        written: 'x32010',
        frets: [undefined, 3, 2, 0, 1, 0],
      },
      {
        name: 'G',
        written: '10-12-12-11-10-10',
        frets: [10, 12, 12, 11, 10, 10],
      },
    ],
    // This one is from a script that knew of no strum patterns.
    strums: [],
  })
})

test('a sheet’s strum patterns arrive with it, each that can’t be read as none', () => {
  const strum = {
    part: 'Verse',
    tempo: 92,
    division: 8,
    triplets: false,
    codes: [1, 202, 1, 101],
  }
  const { strums } = sheetFromLink(
    linkTo(
      JSON.stringify({
        ...SHEET,
        strums: [
          strum,
          { ...strum, division: 7 },
          { ...strum, codes: [] },
          { ...strum, codes: ['1'] },
          { ...strum, tempo: -1 },
          'down',
          null,
        ],
      }),
    ),
  )
  assert.deepEqual(strums, [strum, null, null, null, null, null, null])
})

test('a fragment that is no sheet’s is told from one that is', () => {
  assert.ok(!isSheetLink(''))
  assert.ok(!isSheetLink('#/score/sheet'))
  assert.ok(!isSheetLink('#/shared/1/a/b/c'))
})

test('a fragment that was cut short or changed says that the tab did not arrive whole', () => {
  const whole = linkTo(JSON.stringify(SHEET))
  assert.equal(refusalOf(whole), 'none')
  assert.equal(refusalOf(whole.slice(0, -1)), NOT_WHOLE)
  assert.equal(refusalOf(whole.slice(0, 40)), NOT_WHOLE)
  assert.equal(refusalOf('#/sheet/'), NOT_WHOLE)
  assert.equal(refusalOf(whole.replace('/1/', '/1/A')), NOT_WHOLE)
})

test('a fragment of a later version asks for the newest Gakufu', () => {
  assert.equal(
    refusalOf('#/sheet/2/anything'),
    'Sent by a newer script. Reload, then send the tab again.',
  )
})

test('a small fragment that expands without end is refused', () => {
  const bomb = linkTo(' '.repeat(50 * 1024 * 1024))
  assert.equal(
    refusalOf(bomb),
    'The tab that was sent is too long to be one song.',
  )
})

test('a title and an artist too long for a file of the score are cut to what one holds', () => {
  const long = { ...SHEET, title: 'a'.repeat(1001), artist: 'b'.repeat(1001) }
  const { title, artist } = sheetFromLink(linkTo(JSON.stringify(long)))
  const score = scoreFromFile(
    scoreToFile({ ...odeToJoy(), title, composer: artist }),
    'sent',
  )
  assert.equal(score.title, 'a'.repeat(1000))
  assert.equal(score.composer, 'b'.repeat(1000))
})

test('a fragment longer than any sheet is refused by its length alone', () => {
  assert.equal(
    refusalOf(`#/sheet/1/${'A'.repeat(1_500_000)}/00000000`),
    'The tab that was sent is too long to be one song.',
  )
})

test('a shape that is none, or is past the frets or the strings there are, is left out alone', () => {
  const shapes = [
    null,
    { name: 'none', frets: [] },
    { name: 'half a fret', frets: [1.5] },
    { name: 'under the nut', frets: [-1] },
    { name: 'too high', frets: [3, 0, 0, 0, 2, 37] },
    { name: 'nine strings', frets: [0, 0, 0, 0, 0, 0, 0, 0, 0] },
    { name: 'Em', frets: [0, 2, 2, 0, 0, 0] },
  ]
  const sheet = sheetFromLink(linkTo(JSON.stringify({ ...SHEET, shapes })))
  assert.equal(sheet.text, 'G     C\nLa la ♪')
  assert.deepEqual(sheet.shapes, [
    { name: 'Em', written: '022000', frets: [0, 2, 2, 0, 0, 0] },
  ])
})

test('a whole fragment that holds something else than a sheet is refused', () => {
  const others = [
    'no JSON',
    'null',
    '[]',
    JSON.stringify({ text: 'G' }),
    JSON.stringify({ ...SHEET, text: 1 }),
    JSON.stringify({ ...SHEET, capo: 40 }),
    JSON.stringify({ ...SHEET, capo: '2' }),
    JSON.stringify({ ...SHEET, shapes: {} }),
  ]
  for (const other of others) {
    assert.equal(refusalOf(linkTo(other)), NOT_WHOLE, other)
  }
  assert.equal(refusalOf(sheetFragment(Uint8Array.of(1, 2, 3))), NOT_WHOLE)
})
