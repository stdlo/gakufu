import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parsePitchClass, type Pitch } from '@gakufu/core'
import {
  nameChords,
  parseChord,
  pitchClassName,
  transposeChord,
  type Chord,
} from '../src/index.ts'

// Pitches written as "C4 Eb4 F#5".
function pitches(text: string): Pitch[] {
  return text.split(' ').map((name) => {
    const parsed = parsePitchClass(name)
    assert.ok(parsed, `${name} is a note`)
    return { ...parsed.pitch, octave: Number(name.slice(parsed.length)) }
  })
}

function names(text: string): string[] {
  return nameChords(pitches(text)).map(({ name }) => name)
}

function parsed(symbol: string): Chord {
  const chord = parseChord(symbol)
  assert.ok(chord, `${symbol} is a chord`)
  return chord
}

test('each kind of chord is read into its notes, spelled for its root', () => {
  const chords = [
    ['C', 'C E G'],
    ['Ebm', 'Eb Gb Bb'],
    ['Bdim', 'B D F'],
    ['Abaug', 'Ab C E'],
    ['Dsus2', 'D E A'],
    ['Asus4', 'A D E'],
    ['G7', 'G B D F'],
    ['Bbmaj7', 'Bb D F A'],
    ['Am7', 'A C E G'],
    ['F#m7b5', 'F# A C E'],
    ['C#dim7', 'C# E G Bb'],
    ['Cm(maj7)', 'C Eb G B'],
    ['F6', 'F A C D'],
    ['Gm6', 'G Bb D E'],
    ['E7sus4', 'E A B D'],
    ['Caug7', 'C E G# Bb'],
    ['Dadd9', 'D F# A E'],
    ['C9', 'C E G Bb D'],
    ['E7#9', 'E G# B D F##'],
    ['Db6/9', 'Db F Ab Bb Eb'],
    ['A5', 'A E'],
    ['C11', 'C E G Bb D F'],
    ['Cm11', 'C Eb G Bb D F'],
    ['Cmaj11', 'C E G B D F'],
    ['C13', 'C E G Bb D A'],
    ['Cm13', 'C Eb G Bb D A'],
    ['Cmaj13', 'C E G B D A'],
  ] as const
  for (const [symbol, notes] of chords) {
    const { tones } = parsed(symbol)
    assert.equal(tones.map(pitchClassName).join(' '), notes, symbol)
  }
})

test('other ways to write a chord read as the same chord', () => {
  const sameChord = [
    ['C-7', 'Cm7'],
    ['CM7', 'Cmaj7'],
    ['Bø', 'Bm7b5'],
    ['Bm7(b5)', 'Bm7b5'],
    ['G+', 'Gaug'],
    ['F♯°7', 'F#dim7'],
    ['Co7', 'Cdim7'],
    ['CΔ7', 'Cmaj7'],
    ['B♭sus', 'Bbsus4'],
    [' Am ', 'Am'],
  ] as const
  for (const [written, name] of sameChord) {
    assert.equal(parsed(written).name, name)
  }
})

test('a slash chord keeps its root and gets its own bass', () => {
  const chord = parsed('F#m7b5/C')
  assert.equal(pitchClassName(chord.root), 'F#')
  assert.equal(pitchClassName(chord.bass), 'C')
  assert.equal(pitchClassName(parsed('F#m7b5').bass), 'F#')
  assert.equal(parsed('C/C').name, 'C')
})

test('text that names no chord is not guessed at', () => {
  for (const text of ['', 'N.C.', 'H7', 'am', 'Cmaj8', 'C/', 'C/x', 'Coda']) {
    assert.equal(parseChord(text), undefined, text)
  }
})

test('a set of notes is named by the chord it makes', () => {
  const chords = [
    ['C4 E4 G4', 'C'],
    ['A3 C4 E4', 'Am'],
    ['B3 D4 F4', 'Bdim'],
    ['D4 F#4 A4 C5', 'D7'],
    ['Eb4 G4 Bb4 D5', 'Ebmaj7'],
    ['B3 D4 F4 A4', 'Bm7b5'],
    ['C4 Eb4 G4 B4', 'Cm(maj7)'],
    ['G3 D4 F4 B4 G5', 'G7'],
  ] as const
  for (const [notes, name] of chords) assert.equal(names(notes)[0], name, notes)
})

test('a chord over another of its notes is named with its bass', () => {
  assert.deepEqual(names('E4 G4 C5'), ['C/E'])
  assert.deepEqual(names('C#4 F#4 A4 E5'), ['F#m7/C#', 'A6/C#'])
})

test('a chord over a bass outside it is named as a slash chord', () => {
  assert.deepEqual(names('A2 G3 B3 D4'), ['G/A'])
})

test('every name that fits is given, the one over its root first', () => {
  assert.deepEqual(names('C4 E4 G4 A4'), ['C6', 'Am7/C'])
  assert.deepEqual(names('A3 C4 E4 G4'), ['Am7', 'C6/A'])
  assert.deepEqual(names('C4 F4 G4'), ['Csus4', 'Fsus2/C'])
})

test('the spelling of the notes decides the name', () => {
  assert.deepEqual(names('F#4 A#4 C#5'), ['F#'])
  assert.deepEqual(names('Gb4 Bb4 Db5'), ['Gb'])
  assert.deepEqual(names('C4 E4 G#4'), ['Caug', 'Eaug/C', 'G#aug/C'])
})

test('a seventh is named without its fifth', () => {
  assert.deepEqual(names('D4 F#4 C5'), ['D7'])
  assert.deepEqual(names('C4 E4 Bb4'), ['C7'])
  assert.deepEqual(names('C4 Eb4 Bb4'), ['Cm7'])
  assert.deepEqual(names('B3 C4 E4'), ['Cmaj7/B'])
  assert.deepEqual(names('C4 D4 E4 F4'), [])
})

test('an eleventh is named, but not with its eleventh in the bass', () => {
  assert.equal(names('C4 E4 G4 Bb4 D5 F5')[0], 'C11')
  assert.ok(!names('F3 C4 E4 G4 Bb4 D5').includes('C11/F'))
})

test('one note, a cluster, or nothing has no name', () => {
  assert.deepEqual(names('C4 C5'), [])
  assert.deepEqual(names('C4 C#4 D4'), [])
  assert.deepEqual(nameChords([]), [])
})

test('a chord moves to the root with the simplest spelling', () => {
  const moved = [
    ['C', 1, 'Db'],
    ['Cm', 1, 'C#m'],
    ['Am7', 2, 'Bm7'],
    ['Bbmaj7', -1, 'Amaj7'],
    ['F#m7b5/C', 3, 'Am7b5/Eb'],
    ['C6/9', 2, 'D6/9'],
  ] as const
  for (const [symbol, semitones, name] of moved) {
    assert.equal(transposeChord(parsed(symbol), semitones).name, name)
  }
})

test('a chord that moves nowhere keeps its spelling', () => {
  for (const symbol of ['G#', 'C#maj7', 'G#dim7/B', 'Eaug/C']) {
    assert.equal(transposeChord(parsed(symbol), 0).name, symbol)
  }
})

test('a bass is spelled as the tone it is, and never with two accidentals', () => {
  const moved = [
    ['Abdim7/B', 5, 'C#dim7/E'],
    ['G#aug/C', 5, 'Dbaug/F'],
    ['Fdim7/B', 3, 'G#dim7/D'],
    ['G#/F', 5, 'Db/Bb'],
  ] as const
  for (const [symbol, semitones, name] of moved) {
    assert.equal(transposeChord(parsed(symbol), semitones).name, name)
  }
})
