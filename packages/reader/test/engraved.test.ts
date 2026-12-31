import assert from 'node:assert/strict'
import { test } from 'node:test'
import { importMusicXml } from '@gakufu/core'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { measuresUnlike } from '../src/unlike.ts'
import { engravedMeasures } from '../src/engravedNotes.ts'
import { signsOn } from '../src/signs.ts'

// The signs of SMuFL that the pages here have, each by the letter that stands
// for it in their font.
const SIGNS = {
  G: 0xe050,
  F: 0xe062,
  w: 0xe0a2,
  h: 0xe0a3,
  q: 0xe0a4,
  '#': 0xe262,
  n: 0xe261,
  '.': 0xe1e7,
}
type Name = keyof typeof SIGNS

// A sign on a staff, whose lines are 5 apart: how far along it stands, and how
// many places over the lowest line.
type Placed = [name: Name, x: number, height: number]

const LEFT = 50
const RIGHT = 350
const TREBLE = 700
const BASS = 640

const line = (x: number, y: number, toX: number, toY: number) =>
  `${x} ${y} m ${toX} ${toY} l S`

function staff(bottom: number, signs: Placed[]): string[] {
  return [
    ...[0, 5, 10, 15, 20].map((up) =>
      line(LEFT, bottom + up, RIGHT, bottom + up),
    ),
    ...signs.map(
      ([name, x, height]) =>
        `BT /Music 20 Tf 1 0 0 1 ${x} ${bottom + height * 2.5} Tm (${name}) Tj ET`,
    ),
  ]
}

const barLine = (x: number) => line(x, BASS, x, TREBLE + 20)

// What a notation program writes: its lines, and its signs as characters of a
// font that says which sign of SMuFL each is.
function pdfOf(drawing: string[]): Uint8Array {
  const letters = Object.entries(SIGNS).map(([letter, code]) => ({
    letter: letter.charCodeAt(0),
    hex: letter.charCodeAt(0).toString(16),
    code: code.toString(16),
  }))
  const map = [
    'begincmap 1 begincodespacerange <00> <ff> endcodespacerange',
    `${letters.length} beginbfchar`,
    ...letters.map(({ hex, code }) => `<${hex}> <${code}>`),
    'endbfchar endcmap',
  ].join('\n')
  const streamOf = (text: string) =>
    `<< /Length ${text.length} >> stream\n${text}\nendstream`
  const names = letters.map(({ letter, hex }) => `${letter} /s${hex}`)
  const glyphs = letters.map(({ hex }) => `/s${hex} 6 0 R`)
  const widths = Array.from({ length: 256 }, () => 300)
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 800] /Contents 4 0 R ' +
      '/Resources << /Font << /Music 5 0 R >> >> >>',
    streamOf(drawing.join('\n')),
    '<< /Type /Font /Subtype /Type3 /FontBBox [0 0 300 300] ' +
      `/FontMatrix [0.001 0 0 0.001 0 0] /CharProcs << ${glyphs.join(' ')} >> ` +
      `/Encoding << /Type /Encoding /Differences [${names.join(' ')}] >> ` +
      `/FirstChar 0 /LastChar 255 /Widths [${widths.join(' ')}] ` +
      '/Resources << >> /ToUnicode 7 0 R >>',
    streamOf('300 0 d0 0 0 300 300 re f'),
    streamOf(map),
  ]
  const body = objects.map((object, at) => `${at + 1} 0 obj ${object} endobj`)
  return new TextEncoder().encode(
    ['%PDF-1.7', ...body, 'trailer << /Root 1 0 R >>'].join('\n'),
  )
}

async function measuresOf(drawing: string[]) {
  const { promise } = getDocument({ data: pdfOf(drawing), verbosity: 0 })
  const page = await (await promise).getPage(1)
  return engravedMeasures([await signsOn(page)]).map(({ staves }) => staves)
}

// Two measures in G on a piano's two staves.
const PAGE = [
  barLine(LEFT),
  ...staff(TREBLE, [
    ['G', 55, 2],
    ['#', 75, 8],
    // Two beamed eighths, a quarter that is sharp, and the same note again.
    ['q', 100, 1],
    ['q', 120, 2],
    ['#', 135, 5],
    ['q', 145, 5],
    ['q', 170, 5],
    // The measure after.
    ['q', 220, 5],
    ['h', 260, 4],
    ['.', 270, 5],
  ]),
  line(106, TREBLE + 2.5, 106, TREBLE + 20),
  line(126, TREBLE + 5, 126, TREBLE + 20),
  `106 ${TREBLE + 18} m 126 ${TREBLE + 18} l 126 ${TREBLE + 20} l 106 ${TREBLE + 20} l f`,
  barLine(200),
  ...staff(BASS, [
    ['F', 55, 6],
    ['#', 75, 6],
    ['w', 100, 6],
    ['w', 220, -1],
  ]),
  barLine(RIGHT),
]

const NOTES = [
  [['f#4 8', 'g4 8', 'c#5 4', 'c#5 4'], ['f#3 1']],
  [['c5 4', 'b4 2.'], ['f#2 1']],
]

test('the signs of a music font give each note its pitch, by the clef, the key, and the sharps before it in its measure, and its length', async () => {
  assert.deepEqual(await measuresOf(PAGE), NOTES)
})

test('a tie takes a sharp over the bar line, and a slur to another note takes none', async () => {
  const curveTo = (height: number) =>
    `177 ${TREBLE + 12} m 190 ${TREBLE + 6} 205 ${TREBLE + 6} 219 ${TREBLE + height} c ` +
    `205 ${TREBLE + 5} 190 ${TREBLE + 5} 177 ${TREBLE + 12} c f`
  const [, tied] = await measuresOf([...PAGE, curveTo(12)])
  assert.deepEqual(tied, [['c#5 4', 'b4 2.'], ['f#2 1']])
  const [, slurred] = await measuresOf([...PAGE, curveTo(4)])
  assert.deepEqual(slurred, NOTES[1])
})

test('a page whose signs are in no font that says which they are gives no measures', async () => {
  const lines = PAGE.filter((drawn) => !drawn.startsWith('BT'))
  assert.deepEqual((await measuresOf(lines)).flat(2), [])
})

const pitched = (name: string) =>
  `<pitch><step>${name}</step><octave>4</octave></pitch>`
const QUARTER = '<duration>1</duration><type>quarter</type>'
const note = (name: string) => `<note>${pitched(name)}${QUARTER}</note>`

// A score of one staff with what is in each measure, in MusicXML.
function scoreIn(measures: string[]) {
  const { score } = importMusicXml(
    '<score-partwise version="4.0"><part-list><score-part id="P1"/></part-list>' +
      `<part id="P1">${measures
        .map(
          (inside, index) =>
            `<measure number="${index + 1}"><attributes><divisions>1</divisions>` +
            '<time><beats>2</beats><beat-type>4</beat-type></time></attributes>' +
            `${inside}</measure>`,
        )
        .join('')}</part></score-partwise>`,
    'read',
  )
  return score
}

// The same with these notes, a quarter each, in each measure.
const scoreOf = (measures: string[]) =>
  scoreIn(measures.map((names) => [...names].map(note).join('')))

const engraved = (measures: string[]) =>
  measures.map((names) => ({
    staves: [[...names].map((name) => `${name.toLowerCase()}4 4`)],
  }))

test('a measure is doubted where its notes are not those of the engraving, and on either side of one that was not read', () => {
  const page = { engraved: engraved(['CD', 'EF', 'GA', 'CC', 'DD']) }
  const doubted = (read: string[]) => [...measuresUnlike(scoreOf(read), page)]
  assert.deepEqual(doubted(['CD', 'EF', 'GA', 'CC', 'DD']), [])
  assert.deepEqual(doubted(['CD', 'EF', 'GB', 'CC', 'DD']), [2])
  assert.deepEqual(doubted(['CD', 'EF', 'CC', 'DD']), [1, 2])
  assert.deepEqual(doubted(['CD', 'EF', 'GA', 'EE', 'CC', 'DD']), [3])
})

const REST = `<note><rest/>${QUARTER}</note>`
const small = (name: string) =>
  `<note><grace/>${pitched(name)}<type>eighth</type></note>`
const atBarLine = (inside: string) => `<barline>${inside}</barline>`
const [C, D] = [note('C'), note('D')]
const TIED_C =
  `<note>${pitched('C')}<duration>1</duration><tie type="start"/>` +
  '<type>quarter</type></note>'
const BACK = '<backup><duration>2</duration></backup>'
const inSecondVoice = (inside: string) =>
  inside.replaceAll('<type>', '<voice>2</voice><type>')
const FIRST_TIME = atBarLine('<ending number="1" type="start"/>')
const THEN_BACK = atBarLine('<ending number="1" type="stop"/>')

// What one reading has in a measure, and another in its place.
const READ_OTHERWISE: [what: string, one: string, other: string][] = [
  ['a small note', small('B') + C + D, C + D],
  ['the pitch of a small note', small('B') + C + D, small('A') + C + D],
  ['the order of two notes', C + D, D + C],
  ['the order of a note and a rest', C + REST, REST + C],
  ['a tie', TIED_C + C, C + C],
  ['a repeat', C + D + atBarLine('<repeat direction="backward"/>'), C + D],
  ['an ending', FIRST_TIME + C + D + THEN_BACK, C + D],
  [
    'which voice has a note',
    C + D + BACK + inSecondVoice(note('A') + note('B')),
    C + note('B') + BACK + inSecondVoice(note('A') + D),
  ],
]

for (const [what, one, other] of READ_OTHERWISE) {
  test(`a measure is doubted where a second reading differs in ${what}`, () => {
    const readings = [one, other].map((second) =>
      scoreIn([C + D, second, D + D]),
    )
    const [first, again] = readings
    assert.ok(first && again)
    assert.deepEqual([...measuresUnlike(first, { again })], [1])
    assert.deepEqual([...measuresUnlike(first, { again: first })], [])
  })
}

test('every measure is doubted where a second reading found nothing', () => {
  const read = scoreOf(['CD', 'EF'])
  assert.deepEqual([...measuresUnlike(read, { again: undefined })], [0, 1])
})
