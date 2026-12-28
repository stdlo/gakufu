import assert from 'node:assert/strict'
import { test } from 'node:test'
import { midiNumber, STANDARD_GUITAR_TUNING } from '@gakufu/core'
import {
  barres,
  guitarPlaces,
  guitarVoicings,
  parseChord,
  type Guitar,
  type Shape,
  type Voicing,
} from '../src/index.ts'

const STANDARD: Guitar = { tuning: STANDARD_GUITAR_TUNING, capo: 0 }
const DROP_D: Guitar = { tuning: [38, 45, 50, 55, 59, 64], capo: 0 }
const DADGAD: Guitar = { tuning: [38, 45, 50, 55, 57, 62], capo: 0 }

// Semitones above C, the lowest note first.
const NOTES_OF = {
  C: [0, 4, 7],
  'C/G': [7, 0, 4],
  D: [2, 6, 9],
  Em: [4, 7, 11],
  'F#m7': [6, 9, 1, 4],
  Bb: [10, 2, 5],
  G7: [7, 11, 2, 5],
  Bdim: [11, 2, 5],
  'A/B': [11, 9, 1, 4],
}
// The fifth a chord of four notes may go without.
const FIFTHS_TO_SPARE: Record<string, number> = {
  'F#m7': 1,
  G7: 2,
  'A/B': 4,
}

function voicings(symbol: string, guitar: Guitar): Voicing[] {
  const chord = parseChord(symbol)
  assert.ok(chord)
  return guitarVoicings(chord, guitar)
}

function shape({ frets }: Shape): string {
  return frets.map((fret) => fret ?? 'x').join(' ')
}

// What the strings sound, worked out from the frets alone.
function sounding({ frets }: Shape, { tuning, capo }: Guitar): number[] {
  return tuning.flatMap((open, string) => {
    const fret = frets[string]
    return fret === undefined ? [] : [open + capo + fret]
  })
}

test('C has its open shape first, then the others up the neck', () => {
  assert.deepEqual(voicings('C', STANDARD).map(shape), [
    'x 3 2 0 1 0',
    'x 3 2 0 1 3',
    'x 3 5 5 5 3',
    '8 10 10 9 8 8',
  ])
})

test('the shape a guitarist holds first comes first', () => {
  const usual = {
    E: '0 2 2 1 0 0',
    A: 'x 0 2 2 2 0',
    G: '3 2 0 0 0 3',
    D: 'x x 0 2 3 2',
    Am: 'x 0 2 2 1 0',
    B7: 'x 2 1 2 0 2',
    'G/B': 'x 2 0 0 0 3',
    'C#m': 'x 4 6 6 5 4',
    B: 'x 2 4 4 4 2',
    Bm: 'x 2 4 4 3 2',
    'F#m': '2 4 4 2 2 2',
    Cm: 'x 3 5 5 4 3',
    Gm: '3 5 5 3 3 3',
    Ab: '4 6 6 5 4 4',
    A5: 'x 0 2 2 x x',
    E5: '0 2 2 x x x',
    G5: '3 5 5 x x x',
    Gsus2: '3 0 0 0 3 3',
    Gsus4: '3 3 0 0 1 3',
    Dadd9: 'x 5 4 2 5 2',
  }
  for (const [symbol, frets] of Object.entries(usual)) {
    const [first] = voicings(symbol, STANDARD)
    assert.ok(first)
    assert.equal(shape(first), frets, symbol)
  }
})

test('a barre is one finger, with the strings it covers', () => {
  const [barred] = voicings('F', STANDARD)
  assert.ok(barred)
  assert.deepEqual(barred.fingers, [1, 3, 4, 2, 1, 1])
  assert.deepEqual(barres(barred), [{ finger: 1, fret: 1, from: 0, to: 5 }])
})

for (const [name, guitar] of [
  ['standard tuning', STANDARD],
  ['drop D', DROP_D],
  ['DADGAD', DADGAD],
  ['standard tuning with a capo at 3', { ...STANDARD, capo: 3 }],
] as const) {
  test(`in ${name}, every voicing sounds the chord over its bass`, () => {
    for (const [symbol, tones] of Object.entries(NOTES_OF)) {
      const found = voicings(symbol, guitar)
      assert.ok(found.length > 0, `${symbol} has a voicing`)
      for (const voicing of found) {
        const about = `${symbol} as ${shape(voicing)}`
        const midis = sounding(voicing, guitar)
        const heard = new Set(midis.map((midi) => midi % 12))
        assert.equal(Math.min(...midis) % 12, tones[0], about)
        const wrong = [...heard].filter((note) => !tones.includes(note))
        const missing = tones.filter((note) => !heard.has(note))
        assert.deepEqual(wrong, [], about)
        assert.ok(
          missing.every((note) => FIFTHS_TO_SPARE[symbol] === note),
          about,
        )
        assert.deepEqual(voicing.notes.map(midiNumber), midis, about)
      }
    }
  })
}

test('drop D gives the full open D that its low string is for', () => {
  const [first] = voicings('D', DROP_D)
  assert.ok(first)
  assert.equal(shape(first), '0 0 0 2 3 2')
})

test('a capo at 2 plays A with the shape of G', () => {
  const [first] = voicings('A', { ...STANDARD, capo: 2 })
  assert.ok(first)
  assert.equal(shape(first), '3 2 0 0 0 3')
})

test('a shape chords-db has wrong is left out', () => {
  // It lists x 13 11 11 10 x for Bb6, whose F# is not in the chord.
  const shapes = voicings('Bb6', STANDARD).map(shape)
  assert.ok(shapes.length > 0)
  assert.ok(!shapes.includes('x 13 11 11 10 x'))
})

test('a voicing says which note it leaves out', () => {
  const open = voicings('C7', STANDARD).find(
    (voicing) => shape(voicing) === 'x 3 2 3 1 0',
  )
  assert.deepEqual(open?.omits, [{ step: 'G', alter: 0 }])
})

test('a tuning with no recorded shapes may go without the fifth too', () => {
  const found = voicings('C7b9', DADGAD)
  const [first] = found
  assert.equal(first && shape(first), 'x 3 2 3 4 2')
  assert.deepEqual(first?.omits, [{ step: 'G', alter: 0 }])
})

test('each note of a voicing has its spelling, string, and fret', () => {
  const [first] = voicings('Bb', DROP_D)
  assert.ok(first)
  assert.deepEqual(first.notes[0], {
    step: 'B',
    alter: -1,
    octave: 2,
    string: 5,
    fret: 1,
  })
})

test('one note is found at each place on the neck, lowest fret first', () => {
  const a4 = { step: 'A', alter: 0, octave: 4 } as const
  assert.deepEqual(guitarPlaces(a4, STANDARD).map(shape), [
    'x x x x x 5',
    'x x x x 10 x',
    'x x x 14 x x',
    'x x 19 x x x',
  ])
  assert.deepEqual(guitarPlaces({ ...a4, octave: 1 }, STANDARD), [])
})
