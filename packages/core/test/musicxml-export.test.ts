// Exporting a score, checked in the text written and by importing it
// again.

import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { strToU8, zipSync } from 'fflate'
import {
  eventAt,
  exportMusicXml,
  guitarStudy,
  importMusicXml,
  newScore,
  readMxl,
  setChordSymbol,
  setClef,
  setLyric,
  setMeasureMeta,
  writeEvents,
  writeMxl,
  type Part,
  type Score,
} from '../src/index.ts'

const FIRST = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }

describe('chord symbols survive export and import', () => {
  const score = newScore({
    id: 'id',
    title: 'Chords',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  for (const symbol of [
    'F#m7b5/C',
    'CM7',
    'Bb7b9#11',
    'Cadd9',
    'C6/9',
    'G7sus4',
    'N.C.',
    'x & <y>',
  ]) {
    test(symbol, () => {
      const xml = exportMusicXml(setChordSymbol(score, FIRST, symbol))
      const again = importMusicXml(xml, 'id').score
      assert.equal(eventAt(again, FIRST).chordSymbol, symbol)
    })
  }
})

test('a chord symbol is exported as the chord it names', () => {
  const score = setChordSymbol(guitarStudy(), FIRST, 'Bb7b9/D')
  const compact = exportMusicXml(score).replace(/>\s+</g, '><')
  const harmony = /<harmony>.*?<\/harmony>/.exec(compact)?.[0]
  assert.equal(
    harmony,
    '<harmony><root><root-step>B</root-step><root-alter>-1</root-alter></root>' +
      '<kind text="7">dominant</kind><bass><bass-step>D</bass-step></bass>' +
      '<degree><degree-value>9</degree-value><degree-alter>-1</degree-alter>' +
      '<degree-type>add</degree-type></degree><staff>1</staff></harmony>',
  )
})

test('a title and a lyric with markup characters survive', () => {
  const score = {
    ...setLyric(guitarStudy(), FIRST, 1, 'rock&<roll>'),
    title: 'Salt & "Pepper" <live>',
  }
  const again = importMusicXml(exportMusicXml(score), score.id).score
  assert.equal(again.title, 'Salt & "Pepper" <live>')
  assert.deepEqual(eventAt(again, FIRST).lyrics, [
    { verse: 1, text: 'rock&<roll>' },
  ])
})

test('a guitar part under a plain treble clef is not moved', () => {
  const score = setClef(
    guitarStudy(),
    { part: 0, staff: 0, measure: 0 },
    'treble',
  )
  const again = importMusicXml(exportMusicXml(score), score.id).score
  assert.deepEqual(again.parts[0]?.staves, score.parts[0]?.staves)
})

describe('a guitar part survives export and import', () => {
  const study = guitarStudy()
  const setGuitar = (settings: Partial<Part>): Score => ({
    ...study,
    parts: study.parts.map((part) => ({ ...part, ...settings })),
  })
  const bareNotes = guitarStudy()
  for (const { staves } of bareNotes.parts) {
    for (const { measures } of staves) {
      for (const event of measures.flatMap((m) => m.voices[0]?.events ?? [])) {
        event.notes = event.notes.map(({ step, alter, octave }) => ({
          step,
          alter,
          octave,
        }))
      }
    }
  }
  const DROP_D = [38, 45, 50, 55, 59, 64]
  for (const [name, score] of [
    ['with tablature', study],
    ['with tablature and no places on the neck of its own', bareNotes],
    ['with a capo', setGuitar({ capo: 3 })],
    ['in drop D', setGuitar({ tuning: DROP_D })],
    ['with four strings', setGuitar({ tuning: [28, 33, 38, 43] })],
  ] as const) {
    test(name, () => {
      const again = importMusicXml(exportMusicXml(score), score.id)
      assert.deepEqual(again.score, score)
      assert.deepEqual(again.report.items, [])
    })
  }
})

test('tablature is exported as a staff with its strings and frets', () => {
  const compact = exportMusicXml(guitarStudy()).replace(/>\s+</g, '><')
  assert.match(compact, /<staves>2<\/staves>/)
  assert.match(
    compact,
    /<clef number="2"><sign>TAB<\/sign><line>5<\/line><\/clef>/,
  )
  assert.match(
    compact,
    /<staff-details number="2"><staff-lines>6<\/staff-lines><staff-tuning/,
  )
  assert.match(
    compact,
    new RegExp(
      '<voice>3</voice><type>eighth</type><staff>2</staff><notations>' +
        '<technical><string>5</string><fret>0</fret></technical></notations>',
    ),
  )
})

test('a recorder keeps its size, and its fingering system is left out', () => {
  const score = newScore({
    id: 'id',
    title: 'Recorder',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  const german: Score = {
    ...score,
    parts: score.parts.map((part) => ({
      ...part,
      recorder: { size: 'alto', system: 'german' },
    })),
  }
  const xml = exportMusicXml(german)
  assert.doesNotMatch(xml, /german/i)
  assert.deepEqual(importMusicXml(xml, 'id').score.parts[0]?.recorder, {
    size: 'alto',
    system: 'baroque',
  })
})

test("a soprano recorder's octave clef survives export and import", () => {
  const score = writeEvents(
    newScore({
      id: 'id',
      title: 'Recorder',
      instrument: 'recorder',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 1,
    }),
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    [
      {
        duration: { base: 'whole', dots: 0 },
        notes: [{ step: 'C', alter: 0, octave: 5 }],
      },
    ],
  ).score
  const xml = exportMusicXml(score)
  assert.match(
    xml,
    /<sign>G<\/sign>\s*<line>2<\/line>\s*<clef-octave-change>1</,
  )
  assert.match(xml, /<step>C<\/step>\s*<octave>5<\/octave>/)
  const again = importMusicXml(xml, score.id).score
  assert.deepEqual(again.parts[0]?.staves, score.parts[0]?.staves)
})

test('syllables are exported by their place in the word', () => {
  let score = newScore({
    id: 'id',
    title: 'Word',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 4,
  })
  for (const [measure, typed] of ['glo-', 'ri-', 'a', 'sing'].entries()) {
    const at = { part: 0, staff: 0, measure, voice: 0, event: 0 }
    score = setLyric(score, at, 1, typed)
  }
  assert.deepEqual(exportMusicXml(score).match(/<syllabic>\w+/g), [
    '<syllabic>begin',
    '<syllabic>middle',
    '<syllabic>end',
    '<syllabic>single',
  ])
})

test('a tempo keeps the note it is counted in through export and import', () => {
  const jig = newScore({
    id: 'id',
    title: 'Jig',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 6, beatType: 8 },
    measures: 1,
  })
  const inBeats = setMeasureMeta(jig, 0, { tempo: 90 })
  const xml = exportMusicXml(inBeats).replace(/>\s+</g, '><')
  assert.match(
    xml,
    /<beat-unit>quarter<\/beat-unit><beat-unit-dot\/><per-minute>60</,
  )
  assert.match(xml, /<sound tempo="90"\/>/)
  assert.deepEqual(importMusicXml(xml, 'id').score.measures, inBeats.measures)

  const inEighths = {
    ...inBeats,
    measures: inBeats.measures.map((meta) => ({
      ...meta,
      tempoBeat: { base: 'eighth' as const, dots: 0 as const },
    })),
  }
  assert.deepEqual(
    importMusicXml(exportMusicXml(inEighths), 'id').score.measures,
    inEighths.measures,
  )
})

describe('.mxl files', () => {
  test('hold the text they were written with', () => {
    assert.equal(readMxl(writeMxl('<a>楽譜</a>')), '<a>楽譜</a>')
  })

  test('that would unzip to more than memory holds are refused', () => {
    const archive = writeMxl('<a/>')
    // Each record of the archive's directory starts with these four bytes.
    // It has how the entry is packed at byte 10, where 0 is not at all, and
    // its size unzipped at byte 24.
    const directory = new DataView(archive.buffer, archive.byteOffset)
    for (let at = 0; at < archive.length - 28; at += 1) {
      if (directory.getUint32(at) === 0x504b0102) {
        directory.setUint16(at + 10, 0)
        directory.setUint32(at + 24, 4_000_000_000, true)
      }
    }
    assert.throws(() => readMxl(archive), {
      name: 'MusicXmlError',
      message: 'The score in the .mxl archive is too large',
    })
  })

  test('that are no archive, or name no score, are refused', () => {
    assert.throws(() => readMxl(strToU8('not a zip')), {
      name: 'MusicXmlError',
      message: 'The file is not a readable .mxl archive',
    })
    assert.throws(
      () => readMxl(zipSync({ 'score.xml': strToU8('<score-partwise/>') })),
      {
        name: 'MusicXmlError',
        message: 'The .mxl archive has no META-INF/container.xml',
      },
    )
  })
})
