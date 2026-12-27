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
  writeMxl,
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

describe('.mxl files', () => {
  test('hold the text they were written with', () => {
    assert.equal(readMxl(writeMxl('<a>楽譜</a>')), '<a>楽譜</a>')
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
