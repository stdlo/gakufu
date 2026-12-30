// The importer and exporter against real scores, from the files in
// fixtures/musicxml.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, test } from 'node:test'
import {
  exportMusicXml,
  importMusicXml,
  readMxl,
  staffMeasureAt,
  type Event,
  type Score,
} from '../src/index.ts'

const FIXTURES = new URL('../../../fixtures/musicxml/', import.meta.url)

function importFixture(name: string) {
  const file = readFileSync(new URL(`${name}.mxl`, FIXTURES))
  return importMusicXml(readMxl(file), name)
}

// An export says nothing of a file's beams, which are kept only where a measure
// does not add up.
function withoutBeams(score: Score): Score {
  const copy = structuredClone(score)
  for (const staff of copy.parts.flatMap(({ staves }) => staves)) {
    for (const voice of staff.measures.flatMap(({ voices }) => voices)) {
      delete voice.beams
    }
  }
  return copy
}

function eventsAt(score: Score, part: number, staff: number, measure: number) {
  const { voices } = staffMeasureAt(score, { part, staff, measure })
  return voices.map((voice) => voice.events)
}

// 'E4 quarter' or 'Bb3+D4 eighth.', and 'rest half'.
function spelled(event: Event): string {
  const accidentals = { '-2': 'bb', '-1': 'b', '0': '', '1': '#', '2': '##' }
  const notes = event.notes.map(
    (note) => note.step + accidentals[note.alter] + note.octave,
  )
  const { base, dots } = event.duration
  return `${notes.join('+') || 'rest'} ${base}${'.'.repeat(dots)}`
}

// What the report says of a score each time it is imported, as it says
// something of the score and not of what the import lost.
const SAID_AGAIN: Record<string, string[]> = {
  // Its "più mosso".
  'kralik-einleitung': [
    'Tempo words that give no speed, kept with no change of speed',
  ],
}

describe('every fixture is the same score after export and import', () => {
  for (const name of [
    'arne-family-quarrel',
    'arne-weeders',
    'auld-lang-syne',
    'brahms-scheiden-und-meiden',
    'foster-jeanie',
    'hensel-bitte',
    'joplin-entertainer',
    'kralik-einleitung',
    'puget-adieu-cousine',
    'quilter-interlude',
    'quilter-prelude',
    'zumsteeg-sehnsucht',
  ]) {
    test(name, () => {
      const { score } = importFixture(name)
      const again = importMusicXml(exportMusicXml(score), name)
      assert.deepEqual(again.score, withoutBeams(score))
      assert.deepEqual(
        again.report.items.map(({ what }) => what),
        SAID_AGAIN[name] ?? [],
      )
    })
  }
})

test('a song keeps its pickup, notes, and syllables', () => {
  const { score } = importFixture('arne-family-quarrel')
  assert.equal(score.title, 'The Family Quarrel')
  assert.equal(score.composer, 'Thomas Arne')
  assert.deepEqual(score.measures[0], {
    time: { beats: 2, beatType: 2 },
    key: { fifths: 0, mode: 'major' },
    tempo: 240,
    pickup: true,
  })
  assert.deepEqual(eventsAt(score, 0, 0, 0), [
    [
      {
        duration: { base: 'half', dots: 0 },
        notes: [{ step: 'G', alter: 0, octave: 4 }],
        lyrics: [{ verse: 1, text: 'Good' }],
        words: 'Voice 1',
      },
    ],
  ])
  const [second = []] = eventsAt(score, 0, 0, 1)
  assert.deepEqual(second.map(spelled), [
    'E4 quarter',
    'C4 quarter',
    'rest quarter',
    'G4 quarter',
  ])
  assert.deepEqual(
    second.map((event) => event.lyrics),
    [
      [{ verse: 1, text: 'neigh', hyphenAfter: true }],
      [{ verse: 1, text: 'bours' }],
      undefined,
      [{ verse: 1, text: 'be' }],
    ],
  )
})

test('verses under one note stay apart', () => {
  const { score } = importFixture('brahms-scheiden-und-meiden')
  const [voice = []] = eventsAt(score, 0, 0, 3)
  assert.deepEqual(
    voice.map((event) => event.lyrics),
    [
      [
        { verse: 1, text: 'mei', hyphenAfter: true },
        { verse: 2, text: 'meui', hyphenAfter: true },
      ],
      [
        { verse: 1, text: 'den,' },
        { verse: 2, text: 'den,' },
      ],
    ],
  )
})

test('key, time, and tempo changes land on their measures', () => {
  const { score } = importFixture('quilter-interlude')
  const before = {
    time: { beats: 4, beatType: 4 },
    key: { fifths: -1, mode: 'major' },
  }
  const after = {
    time: { beats: 3, beatType: 4 },
    key: { fifths: 2, mode: 'major' },
  }
  assert.deepEqual(score.measures, [
    { ...before, tempo: 69, tempoWords: 'Andante con moto' },
    before,
    before,
    before,
    { ...before, tempoWords: 'poco rit.' },
    { ...before, fine: true },
    { ...after, tempo: 96, tempoWords: 'Allegro' },
    after,
  ])
})

test('a piano staff keeps two voices, slurs, and dynamics', () => {
  const { score } = importFixture('quilter-interlude')
  const voices = eventsAt(score, 0, 0, 2)
  assert.deepEqual(
    voices.map((events) => events.map(spelled)),
    [
      ['Bb4 half', 'F4 half'],
      ['F4 quarter.', 'D4 eighth', 'C4 quarter', 'Bb3 quarter'],
    ],
  )
  assert.equal(voices[0]?.[0]?.dynamic, 'p')
  assert.deepEqual(
    voices[1]?.map((event) => [event.slurStart, event.slurEnd]),
    [
      [true, undefined],
      [undefined, undefined],
      [undefined, undefined],
      [undefined, true],
    ],
  )
})

test('endings written in the voice part alone apply to the score', () => {
  const { score } = importFixture('brahms-scheiden-und-meiden')
  const marked = score.measures.flatMap(
    ({ repeatStart, repeatEnd, ending }, measure) =>
      repeatStart || repeatEnd || ending
        ? [{ measure, repeatStart, repeatEnd, ending }]
        : [],
  )
  assert.deepEqual(marked, [
    { measure: 1, repeatStart: true, repeatEnd: undefined, ending: undefined },
    { measure: 20, repeatStart: undefined, repeatEnd: true, ending: [1] },
    { measure: 21, repeatStart: undefined, repeatEnd: undefined, ending: [2] },
    { measure: 22, repeatStart: undefined, repeatEnd: undefined, ending: [2] },
  ])
})

test('chord symbols stand over the notes they were written over', () => {
  const { score } = importFixture('auld-lang-syne')
  const chords = score.measures.slice(0, 9).map((_, measure) =>
    eventsAt(score, 0, 0, measure)
      .flat()
      .map((event) => event.chordSymbol),
  )
  assert.deepEqual(chords, [
    [undefined],
    ['F', undefined, undefined, undefined],
    ['C7', undefined, undefined, undefined],
    ['F', undefined, undefined, undefined],
    ['Bb', undefined],
    ['F', undefined, undefined, undefined],
    ['C7', undefined, 'A7', undefined],
    ['Bb', undefined, 'C7', undefined],
    ['F', undefined],
  ])
})

test('a guitar part under an octave clef keeps its pitches and tuplets', () => {
  const { score } = importFixture('zumsteeg-sehnsucht')
  assert.deepEqual(
    score.parts.map((part) => part.instrument),
    ['recorder', 'guitar'],
  )
  assert.equal(score.parts[1]?.staves[0]?.measures[1]?.clef, 'treble8vb')
  assert.deepEqual(eventsAt(score, 1, 0, 1)[0]?.slice(0, 2), [
    {
      duration: {
        base: 'eighth',
        dots: 0,
        tuplet: { actual: 6, normal: 4 },
      },
      notes: [{ step: 'A', alter: 0, octave: 2 }],
      slurStart: true,
    },
    {
      duration: {
        base: 'eighth',
        dots: 0,
        tuplet: { actual: 6, normal: 4 },
      },
      notes: [{ step: 'E', alter: 0, octave: 3 }],
    },
  ])
})

test('the report lists what a score lost, how often, and where first', () => {
  const { report } = importFixture('quilter-prelude')
  assert.deepEqual(
    report.items.map(
      ({ outcome, count, firstMeasure, what }) =>
        `${outcome} ${count} from measure ${firstMeasure}: ${what}`,
    ),
    [
      'changed 1 from measure 8: Tempo changes inside a measure, now at ' +
        'its start',
      'dropped 1 from measure 9: Double, dashed, and other special barlines',
      'dropped 2 from measure 3: Notes in a third or later voice of a staff',
      'tidied 1 from measure 8: Voices whose lower one came first, changed ' +
        'round',
      'changed 1 from measure 3: Words between notes, now on the next note',
      'changed 1 from measure 8: Dynamics between notes, now on the next note',
      'dropped 1 from measure 8: Slurs that overlap another, cross voices, ' +
        'or miss an end',
      'dropped 2 from measure 6: Crescendo and diminuendo hairpins that ' +
        'miss an end',
      'changed 3 from measure 8: Empty time in a voice, now rests',
      'dropped 1 from measure 0: The title of the whole work, To Julia, Op.8',
      'dropped 1 from measure 0: Credits other than the composer',
      'dropped 1 from measure 0: The copyright line',
      'dropped 2 from measure 0: Text printed on the page, such as a subtitle',
    ],
  )
})
