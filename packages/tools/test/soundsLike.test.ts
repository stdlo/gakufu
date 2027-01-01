import assert from 'node:assert/strict'
import { test } from 'node:test'
import { soundsLike } from '../src/index.ts'
import { mixed, noise, plucked, RATE } from './tones.ts'

const HALF_A_SECOND = RATE / 2
const SCALE = [261.63, 293.66, 329.63, 349.23, 392, 440, 493.88, 523.25]

// Sounds one after another, each for half a second.
function inTurn(sounds: Float32Array[]): Float32Array {
  const all = new Float32Array(sounds.length * HALF_A_SECOND)
  for (const [index, sound] of sounds.entries()) {
    all.set(sound.subarray(0, HALF_A_SECOND), index * HALF_A_SECOND)
  }
  return all
}

// A string that rings for a third of a second.
function string(hertz: number): Float32Array {
  return plucked({
    hertz,
    strengths: [0.1, 0.05, 0.02],
    rings: [0.3, 0.3, 0.3],
    seconds: 0.5,
  })
}

// A note that swells to its middle, as one that is sung or blown does.
function swelling(hertz: number): Float32Array {
  return Float32Array.from({ length: HALF_A_SECOND }, (_, index) => {
    const swell = Math.sin((Math.PI * index) / HALF_A_SECOND)
    return 0.2 * swell * Math.sin((2 * Math.PI * hertz * index) / RATE)
  })
}

test('chords sound like strings, and so does one string after another', () => {
  const chord = [110, 138.59, 164.81, 220, 277.18]
    .map(string)
    .reduce((chord, note) => mixed(chord, note))
  const strums = inTurn(Array.from({ length: 6 }, () => chord))
  assert.equal(soundsLike(strums, RATE), 'strings')
  assert.equal(soundsLike(inTurn(SCALE.map(string)), RATE), 'strings')
})

test('notes that swell sound like breath', () => {
  assert.equal(soundsLike(inTurn(SCALE.map(swelling)), RATE), 'breath')
})

test('a silence, a steady noise, and a note or two sound like nothing that is plain', () => {
  assert.equal(soundsLike(new Float32Array(4 * RATE), RATE), 'unclear')
  assert.equal(soundsLike(noise(0.05, 4), RATE), 'unclear')
  const twoNotes = inTurn(SCALE.slice(0, 2).map(string))
  assert.equal(soundsLike(twoNotes, RATE), 'unclear')
})
