// What the MuseScore importer takes and refuses. That it reads notes and
// marks as MuseScore does is tested in musescore-fixtures.test.ts.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, test } from 'node:test'
import { strToU8, zipSync } from 'fflate'
import {
  importMuseScore,
  isMscz,
  readMscz,
  writeMxl,
  type ImportReport,
} from '../src/index.ts'

const FIXTURES = new URL('../../../fixtures/musescore/', import.meta.url)

function mscx(version: string, inside = '', page = ''): string {
  return `<museScore version="${version}"><Score>${inside}
    <Part><Staff/><trackName>Recorder</trackName><Instrument/></Part>
    <Staff id="1">${page}<Measure><voice>
      <Chord><durationType>whole</durationType>
        <Note><pitch>72</pitch><tpc>14</tpc></Note></Chord>
    </voice></Measure></Staff></Score></museScore>`
}

function lines(report: ImportReport): string[] {
  return report.items.map(
    ({ outcome, count, firstMeasure, what }) =>
      `${outcome} ${count} from measure ${firstMeasure}: ${what}`,
  )
}

describe('an .mscz file', () => {
  test('is told from an .mxl file by what it holds', () => {
    assert.equal(isMscz(zipSync({ 'song.mscx': strToU8('') })), true)
    assert.equal(isMscz(writeMxl('<score-partwise/>')), false)
    assert.equal(isMscz(strToU8('PK, but no archive')), false)
  })

  test('gives its score and style, and not a part taken out of it', () => {
    const archive = zipSync({
      'Excerpts/Flute/Flute.mscx': strToU8('<part/>'),
      'score_style.mss': strToU8('<style/>'),
      'song.mscx': strToU8('<楽譜/>'),
    })
    assert.deepEqual(readMscz(archive), { mscx: '<楽譜/>', style: '<style/>' })
  })

  test('that would unzip to more than memory holds is refused', () => {
    const archive = zipSync({ 'song.mscx': strToU8('<a/>') }, { level: 0 })
    // The record of the archive's directory starts with these four bytes, and
    // has the size of the file unzipped at byte 24.
    const directory = new DataView(archive.buffer, archive.byteOffset)
    for (let at = 0; at < archive.length - 28; at += 1) {
      if (directory.getUint32(at) === 0x504b0102) {
        directory.setUint32(at + 24, 4_000_000_000, true)
      }
    }
    assert.throws(() => readMscz(archive), {
      message: 'The score in the .mscz file is too large.',
    })
  })
})

describe('a file that can’t be read is refused with what to do', () => {
  for (const [what, text, message] of [
    [
      'saved by MuseScore 2',
      mscx('2.06'),
      'It was saved by MuseScore 2, which is too old to read here. Open it ' +
        'in MuseScore 3 or 4, save it there, and open the saved file.',
    ],
    [
      'saved by a MuseScore still to come',
      mscx('5.00'),
      'It was saved by MuseScore 5, which is too new to read here. Export it ' +
        'from MuseScore as MusicXML, and open that.',
    ],
    ['that is no score', '<museScore/>', 'The file is not a MuseScore score.'],
    [
      'with no measures',
      '<museScore version="4.70"><Score/></museScore>',
      'The MuseScore file has no measures.',
    ],
  ] as const) {
    test(what, () => {
      assert.throws(() => importMuseScore({ mscx: text }, 'test'), { message })
    })
  }
})

test('a score with no properties has the title and composer on its page', () => {
  const page = `<VBox>
    <Text><style>title</style><text>The <i>Old</i> Song</text></Text>
    <Text><style>composer</style><text>Anon.</text></Text></VBox>`
  const { score } = importMuseScore(
    { mscx: mscx('4.70', '<metaTag name="workTitle"></metaTag>', page) },
    'test',
  )
  assert.equal(score.title, 'The Old Song')
  assert.equal(score.composer, 'Anon.')
})

test('the report lists every kind of mark that was left out', () => {
  const importReport = (name: string) =>
    importMuseScore(
      readMscz(readFileSync(new URL(`version-4/${name}.mscz`, FIXTURES))),
      'test',
    ).report
  assert.deepEqual(lines(importReport('signs')), [
    'dropped 1 from measure 10: Chord diagrams',
    'changed 1 from measure 0: The part Piano, now a piano part with ' +
      'an empty lower staff',
    'dropped 1 from measure 0: Rehearsal marks',
    'dropped 1 from measure 0: Breath marks',
    'dropped 1 from measure 0: Segno signs',
    'dropped 1 from measure 1: Pedal marks',
    'dropped 1 from measure 1: Crescendo and diminuendo hairpins',
    'dropped 3 from measure 1: Jumps such as da capo, dal segno, and fine',
    'dropped 1 from measure 2: Arpeggio signs',
    'dropped 1 from measure 2: Tremolos',
    'dropped 1 from measure 2: Falls, scoops, and other slides off a note',
    'changed 3 from measure 3: Notes in 9:4 tuplets, now plain notes',
    'changed 3 from measure 3: Notes whose value and length disagree, now ' +
      'as long as their value',
    'changed 4 from measure 4: Note values longer than a whole, shorter ' +
      'than a 64th, or with three dots, now written another way',
    'dropped 1 from measure 7: Barlines inside a measure',
    'dropped 1 from measure 7: Double, dashed, and other special barlines',
    'dropped 1 from measure 8: Coda signs',
    'dropped 1 from measure 8: Clef changes inside a measure',
    'dropped 1 from measure 9: Text directions',
  ])
  assert.deepEqual(lines(importReport('newer-marks')), [
    'changed 1 from measure 0: The part Piano, now a piano part with ' +
      'an empty lower staff',
    'dropped 1 from measure 0: Text directions',
    'dropped 1 from measure 1: Ties that let a note ring on',
    'dropped 2 from measure 1: Tremolos',
  ])
  assert.deepEqual(lines(importReport('capo')), [
    'dropped 1 from measure 0: Capos (the notes keep their pitch)',
  ])
})

function wholeNote(pitch: number, tpc: number, marks: string): string {
  return `<Chord><durationType>whole</durationType>
    <Note>${marks}<pitch>${pitch}</pitch><tpc>${tpc}</tpc></Note></Chord>`
}

function fingering(text: string, more = ''): string {
  return `<Fingering>${more}<text>${text}</text></Fingering>`
}

test("a piano's fingerings are kept, with the side one is given", () => {
  const upper = wholeNote(
    72,
    14,
    fingering('3', '<placement>below</placement>'),
  )
  const lower = wholeNote(48, 14, fingering('5'))
  const { score, report } = importMuseScore(
    {
      mscx: `<museScore version="4.70"><Score>
        <Part><Staff/><Staff/><trackName>Piano</trackName><Instrument/></Part>
        <Staff id="1"><Measure><voice>${upper}</voice></Measure></Staff>
        <Staff id="2"><Measure><voice>${lower}</voice></Measure></Staff>
        </Score></museScore>`,
    },
    'test',
  )
  const notes = score.parts[0]?.staves.map(
    (staff) => staff.measures[0]?.voices[0]?.events[0]?.notes,
  )
  assert.deepEqual(notes, [
    [{ step: 'C', octave: 5, alter: 0, finger: 3, fingerSide: 'below' }],
    [{ step: 'C', octave: 3, alter: 0, finger: 5 }],
  ])
  assert.deepEqual(lines(report), [])
})

test('a part with one staff and a keyboard for its instrument is a piano part', () => {
  const importPart = (instrument: string) =>
    importMuseScore(
      {
        mscx: `<museScore version="4.70"><Score>
          <Part><Staff/><trackName>Study</trackName>
            <Instrument><instrumentId>${instrument}</instrumentId></Instrument>
          </Part>
          <Staff id="1"><Measure><voice>${wholeNote(72, 14, fingering('3'))}
          </voice></Measure></Staff></Score></museScore>`,
      },
      'test',
    )
  const piano = importPart('keyboard.piano')
  const [part] = piano.score.parts
  assert.equal(part?.instrument, 'piano')
  assert.deepEqual(
    part.staves.map(({ measures }) => measures[0]?.voices[0]?.events[0]?.notes),
    [[{ step: 'C', octave: 5, alter: 0, finger: 3 }], []],
  )
  assert.deepEqual(lines(piano.report), [
    'changed 1 from measure 0: The part Study, now a piano part with an ' +
      'empty lower staff',
  ])

  const flute = importPart('wind.flutes.flute')
  assert.equal(flute.score.parts[0]?.instrument, 'recorder')
  assert.equal(flute.score.parts[0].staves.length, 1)
})

test("a guitar's fretting and plucking fingers are kept, and its string numbers reported", () => {
  const marks =
    fingering('1') +
    fingering('i', '<style>guitar_fingering_rh</style>') +
    fingering('2', '<style>string_number</style>')
  const { score, report } = importMuseScore(
    {
      mscx: `<museScore version="4.70"><Score>
        <Part><Staff/><trackName>Guitar</trackName><Instrument>
          <instrumentId>pluck.guitar.acoustic</instrumentId></Instrument></Part>
        <Staff id="1"><Measure><voice>${wholeNote(64, 18, marks)}</voice>
        </Measure></Staff></Score></museScore>`,
    },
    'test',
  )
  const [note] =
    score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events[0]?.notes ?? []
  assert.equal(note?.finger, 1)
  assert.equal(note?.pluck, 'i')
  assert.deepEqual(lines(report), ['dropped 1 from measure 0: String numbers'])
})

test('a fermata goes on the note after it, and one with no note after it is reported', () => {
  const fermata = '<Fermata><subtype>fermataAbove</subtype></Fermata>'
  const held = fermata + wholeNote(72, 14, '') + fermata
  const { score, report } = importMuseScore(
    {
      mscx: `<museScore version="4.70"><Score>
        <Part><Staff/><trackName>Recorder</trackName><Instrument/></Part>
        <Staff id="1"><Measure><voice>${held}</voice></Measure></Staff>
        </Score></museScore>`,
    },
    'test',
  )
  const [event] =
    score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events ?? []
  assert.equal(event?.fermata, true)
  assert.deepEqual(lines(report), [
    'dropped 1 from measure 0: Fermatas on a barline',
  ])
})
