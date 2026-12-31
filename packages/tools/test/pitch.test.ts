import assert from 'node:assert/strict'
import { test } from 'node:test'
import { centsBetween } from '../src/cents.ts'
import { PitchReader, type Heard } from '../src/pitch.ts'
import { mixed, noise, plucked, RATE } from './tones.ts'

// A pitch and when it was heard, in seconds from the start of the sound.
type HeardAt = Heard & { time: number }

function pitchesOf(samples: Float32Array, rate = RATE): HeardAt[] {
  const pitches: HeardAt[] = []
  let given = 0
  const reader = new PitchReader(rate, (heard) => {
    if (heard) pitches.push({ ...heard, time: given / rate })
  })
  // In pieces as small as a browser hands them over.
  for (let at = 0; at < samples.length; at += 128) {
    given = at + 128
    reader.hear(samples.subarray(at, given))
  }
  return pitches
}

// How far the worst of the pitches is from a frequency, once the note has had
// `after` seconds to settle.
function worstCents(pitches: HeardAt[], hertz: number, after: number): number {
  const settled = pitches.filter(({ time }) => time >= after)
  assert.ok(settled.length > 5, `only ${settled.length} pitches`)
  return Math.max(
    ...settled.map((heard) => Math.abs(centsBetween(hertz, heard.hertz))),
  )
}

const STRING = [1, 0.7, 0.5, 0.35, 0.2, 0.15, 0.1, 0.05]

test('the keys of a piano are read to a third of a cent, from the lowest to the highest', () => {
  // Low strings hardly sound their fundamental, and high ones little else.
  // Each is a little off its note, and its overtones are too high by more
  // than itself.
  const keys = [
    { hertz: 27.6, strengths: [0.02, 0.5, ...STRING], stiffness: 0.0003 },
    { hertz: 41.3, strengths: [0.1, 0.6, ...STRING], stiffness: 0.0002 },
    { hertz: 110.4, strengths: STRING, stiffness: 0.0002 },
    { hertz: 261.9, strengths: STRING, stiffness: 0.0006 },
    { hertz: 441.2, strengths: [1, 0.4, 0.1], stiffness: 0.0015 },
    { hertz: 1762, strengths: [1, 0.2, 0.05], stiffness: 0.008 },
    { hertz: 4180, strengths: [1, 0.1], stiffness: 0.015 },
  ]
  for (const key of keys) {
    const pitches = pitchesOf(plucked({ ...key, seconds: 1 }))
    const worst = worstCents(pitches, key.hertz, 0.35)
    assert.ok(worst < 0.33, `${key.hertz} Hz: ${worst} cents off`)
  }
})

test('a guitar string is read to a cent as it dies away over the hiss of a phone’s microphone', () => {
  // The low E as a phone hears it, with next to nothing of its fundamental.
  const lowE = plucked({
    hertz: 82.1,
    strengths: [0.003, 0.03, 0.08, 0.05, 0.035, 0.02, 0.015],
    stiffness: 0.00006,
    rings: [2.2, 1.3, 0.9, 0.7, 0.6, 0.5, 0.5],
    seconds: 4,
  })
  const pitches = pitchesOf(mixed(lowE, noise(0.0006, 4)))
  const worst = worstCents(pitches, 82.1, 0.2)
  assert.ok(worst < 1, `${worst} cents off`)
  assert.ok((pitches.at(-1)?.time ?? 0) > 3, 'it was lost before 3 seconds')
})

test('a string of which one overtone is left is still that string', () => {
  for (const lasting of [2, 3]) {
    const strengths = [0.1, 0.1, 0.1, 0.05]
    const rings = strengths.map((_, index) =>
      index + 1 === lasting ? 3 : 0.25,
    )
    const pitches = pitchesOf(
      plucked({ hertz: 82.4, strengths, rings, seconds: 3 }),
    )
    const worst = worstCents(pitches, 82.4, 0.2)
    assert.ok(worst < 5, `overtone ${lasting}: ${worst} cents off`)
  }
})

test('a note an octave over the last one, struck while that rings, is a note of its own', () => {
  const low = plucked({
    hertz: 110,
    strengths: STRING.map((strength) => strength * 0.1),
    rings: STRING.map(() => 0.6),
    seconds: 2,
  })
  const high = plucked({
    hertz: 220,
    strengths: STRING.map((strength) => strength * 0.1),
    seconds: 1,
  })
  const samples = low.map((sample, index) => sample + (high[index - RATE] ?? 0))
  const pitches = pitchesOf(samples)
  const early = pitches.filter(({ time }) => time > 0.2 && time < 1)
  assert.ok(early.every(({ hertz }) => Math.round(hertz) === 110))
  const late = pitches.filter(({ time }) => time > 1.3)
  assert.ok(late.length > 5)
  assert.ok(late.every(({ hertz }) => Math.round(hertz) === 220))
})

test('a note struck again is new, and one that goes on is not', () => {
  const strike = plucked({
    hertz: 196,
    strengths: [0.1, 0.05],
    rings: [0.3, 0.3],
    seconds: 1,
  })
  const samples = new Float32Array(2 * RATE)
  samples.set(strike)
  samples.set(strike, RATE)
  const struck = pitchesOf(samples).filter(({ isNew }) => isNew)
  const first = struck.filter(({ time }) => time < 1)
  const second = struck.filter(({ time }) => time > 1)
  assert.ok(first.every(({ time }) => time < 0.2))
  assert.ok(second.length > 0 && second.every(({ time }) => time < 1.2))
})

test('noise and silence have no pitch', () => {
  assert.deepEqual(pitchesOf(noise(0.05, 2)), [])
  assert.deepEqual(pitchesOf(noise(0.0004, 2)), [])
  assert.deepEqual(pitchesOf(new Float32Array(2 * RATE)), [])
})

test('a microphone at twice the rate reads the same', () => {
  // Made at 48 kHz and heard as 96, it sounds an octave higher.
  const tone = plucked({ hertz: 110, strengths: STRING, seconds: 2 })
  const worst = worstCents(pitchesOf(tone, 2 * RATE), 220, 0.35)
  assert.ok(worst < 0.33, `${worst} cents off`)
})
