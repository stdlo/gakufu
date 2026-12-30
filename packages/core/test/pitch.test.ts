import assert from 'node:assert/strict'
import { movedChordName } from '../src/chordText.ts'
import { test } from 'node:test'
import {
  intervalFittingKeys,
  intervalForSemitones,
  keyAlter,
  midiNumber,
  nearestOctave,
  pitchFromMidi,
  stepInKey,
  transposeChordSymbol,
  transposeKey,
  transposePitch,
  type KeySignature,
  type Pitch,
} from '../src/index.ts'

const C_MAJOR: KeySignature = { fifths: 0, mode: 'major' }
const D_MAJOR: KeySignature = { fifths: 2, mode: 'major' }
const E_FLAT_MAJOR: KeySignature = { fifths: -3, mode: 'major' }

function pitch(step: Pitch['step'], alter: Pitch['alter'], octave: number) {
  return { step, alter, octave }
}

test('middle C is MIDI note 60, and spelling does not change the sound', () => {
  assert.equal(midiNumber(pitch('C', 0, 4)), 60)
  assert.equal(midiNumber(pitch('F', 1, 4)), 66)
  assert.equal(midiNumber(pitch('G', -1, 4)), 66)
  assert.equal(midiNumber(pitch('B', 1, 3)), 60)
})

test('a key signature sharpens or flattens its own steps only', () => {
  assert.equal(keyAlter(D_MAJOR, 'F'), 1)
  assert.equal(keyAlter(D_MAJOR, 'C'), 1)
  assert.equal(keyAlter(D_MAJOR, 'G'), 0)
  assert.equal(keyAlter(E_FLAT_MAJOR, 'A'), -1)
  assert.equal(keyAlter(E_FLAT_MAJOR, 'D'), 0)
})

test('a step up or down lands on the note the key has there', () => {
  assert.deepEqual(stepInKey(pitch('E', 0, 4), 1, D_MAJOR), pitch('F', 1, 4))
  assert.deepEqual(stepInKey(pitch('C', 1, 5), -1, D_MAJOR), pitch('B', 0, 4))
  assert.deepEqual(stepInKey(pitch('B', 0, 4), 1, C_MAJOR), pitch('C', 0, 5))
})

test('a typed note name takes the octave nearest the note before it', () => {
  const g4 = pitch('G', 0, 4)
  assert.deepEqual(nearestOctave('C', 0, g4), pitch('C', 0, 5))
  assert.deepEqual(nearestOctave('D', 0, g4), pitch('D', 0, 4))
  assert.deepEqual(nearestOctave('B', -1, pitch('C', 0, 4)), pitch('B', -1, 3))
  assert.deepEqual(nearestOctave('G', 0, g4), g4)
})

test('transposing keeps the spelling the interval asks for', () => {
  const majorThird = { steps: 2, semitones: 4 }
  assert.deepEqual(
    transposePitch(pitch('E', 0, 4), majorThird),
    pitch('G', 1, 4),
  )
  assert.deepEqual(
    transposePitch(pitch('B', -1, 3), majorThird),
    pitch('D', 0, 4),
  )
  const minorSecondDown = { steps: -1, semitones: -1 }
  assert.deepEqual(
    transposePitch(pitch('C', 0, 4), minorSecondDown),
    pitch('B', 0, 3),
  )
})

test('a note that would need four sharps moves to the next staff step', () => {
  const augmentedSecond = { steps: 1, semitones: 3 }
  assert.deepEqual(
    transposePitch(pitch('E', 2, 4), augmentedSecond),
    pitch('G', 2, 4),
  )
})

test('a semitone count picks the interval with the simplest new key', () => {
  assert.deepEqual(intervalForSemitones(1, C_MAJOR), {
    steps: 1,
    semitones: 1,
  })
  assert.deepEqual(intervalForSemitones(2, C_MAJOR), {
    steps: 1,
    semitones: 2,
  })
  assert.deepEqual(intervalForSemitones(-3, C_MAJOR), {
    steps: -2,
    semitones: -3,
  })
  // From five flats, one semitone up is D major, not E double flat.
  assert.deepEqual(intervalForSemitones(1, { fifths: -5, mode: 'major' }), {
    steps: 0,
    semitones: 1,
  })
})

test('a tritone goes to sharps on the way up and flats on the way down', () => {
  assert.deepEqual(intervalForSemitones(6, C_MAJOR), {
    steps: 3,
    semitones: 6,
  })
  assert.deepEqual(intervalForSemitones(-6, C_MAJOR), {
    steps: -3,
    semitones: -6,
  })
})

test('a key moves with the interval and says when no signature fits', () => {
  assert.deepEqual(transposeKey(C_MAJOR, { steps: 1, semitones: 2 }), {
    key: D_MAJOR,
    fits: true,
  })
  const sixSharps: KeySignature = { fifths: 6, mode: 'major' }
  assert.equal(transposeKey(sixSharps, { steps: 1, semitones: 2 }).fits, false)
  assert.deepEqual(
    intervalFittingKeys({ steps: 1, semitones: 2 }, [sixSharps]),
    { steps: 2, semitones: 2 },
  )
})

test('a chord symbol moves its root and its bass, and keeps the rest', () => {
  const majorSecond = { steps: 1, semitones: 2 }
  assert.equal(transposeChordSymbol('Am7', majorSecond), 'Bm7')
  assert.equal(transposeChordSymbol('F#m7/C#', majorSecond), 'G#m7/D#')
  assert.equal(transposeChordSymbol('Bbmaj7', majorSecond), 'Cmaj7')
  assert.equal(transposeChordSymbol('C6/9/E', majorSecond), 'D6/9/F#')
  assert.equal(transposeChordSymbol('C6/9', majorSecond), 'D6/9')
  assert.equal(transposeChordSymbol('B♭7', majorSecond), 'C7')
  assert.equal(transposeChordSymbol('CMaj7', majorSecond), 'DMaj7')
  assert.equal(transposeChordSymbol('Cmi7', majorSecond), 'Dmi7')
  assert.equal(transposeChordSymbol('CmMaj7', majorSecond), 'DmMaj7')
})

test('a chord’s name moved into a key is spelled as players write it there', () => {
  const up3 = (name: string) => movedChordName(name, 3, E_FLAT_MAJOR)
  // A root the key does not have is a flat, whichever way it was written.
  assert.deepEqual(['C#', 'Db', 'Bb7', 'F#m7b5'].map(up3), [
    'E',
    'E',
    'Db7',
    'Am7b5',
  ])
  // Ab is a Cb of theory in E flat, and Bb a Db.
  assert.deepEqual(['Ab', 'Fm', 'Bb'].map(up3), ['B', 'Abm', 'Db'])
  // A bass goes by its root, or, a tritone from it, by the key.
  assert.deepEqual(['E/G#', 'Ab/C', 'Dm/C#', 'Bb/E'].map(up3), [
    'G/B',
    'B/D#',
    'Fm/E',
    'Db/G',
  ])
  assert.deepEqual(['G△7/B', 'N.C.'].map(up3), ['Bb△7/D', 'N.C.'])
  const A_MINOR: KeySignature = { fifths: 0, mode: 'minor' }
  const F_SHARP_MAJOR: KeySignature = { fifths: 6, mode: 'major' }
  assert.equal(movedChordName('Ebdim', -7, A_MINOR), 'G#dim')
  assert.equal(movedChordName('Edim', 1, F_SHARP_MAJOR), 'E#dim')
})

test('text that names no chord is not transposed', () => {
  const majorSecond = { steps: 1, semitones: 2 }
  assert.equal(transposeChordSymbol('N.C.', majorSecond), 'N.C.')
  assert.equal(transposeChordSymbol('Fine', majorSecond), 'Fine')
  assert.equal(
    transposeChordSymbol('D.C. al Fine', majorSecond),
    'D.C. al Fine',
  )
})

test('a key with sharps moved down a semitone stays in sharps', () => {
  const gMajor: KeySignature = { fifths: 1, mode: 'major' }
  assert.deepEqual(intervalForSemitones(-1, gMajor), {
    steps: -1,
    semitones: -1,
  })
})

test('a MIDI note is spelled as its key has it, or else sharp, or flat in flat keys', () => {
  assert.deepEqual(pitchFromMidi(60, C_MAJOR), pitch('C', 0, 4))
  assert.deepEqual(pitchFromMidi(68, C_MAJOR), pitch('G', 1, 4))
  assert.deepEqual(pitchFromMidi(66, D_MAJOR), pitch('F', 1, 4))
  assert.deepEqual(pitchFromMidi(66, E_FLAT_MAJOR), pitch('G', -1, 4))
  assert.deepEqual(pitchFromMidi(63, E_FLAT_MAJOR), pitch('E', -1, 4))
  assert.deepEqual(pitchFromMidi(40, C_MAJOR), pitch('E', 0, 2))
})

test('a key with E sharp or C flat spells those notes its own way', () => {
  const fSharpMajor: KeySignature = { fifths: 6, mode: 'major' }
  const gFlatMajor: KeySignature = { fifths: -6, mode: 'major' }
  assert.deepEqual(pitchFromMidi(65, fSharpMajor), pitch('E', 1, 4))
  assert.deepEqual(pitchFromMidi(71, gFlatMajor), pitch('C', -1, 5))
})
