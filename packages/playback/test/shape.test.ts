import assert from 'node:assert/strict'
import { test } from 'node:test'
import { held, struck } from '../src/shape.ts'

const RATE = 8000

// A tone of 100 Hz, which is 80 samples a period at this rate, that
// starts at its loudest after some silence.
function tone(seconds: number, silence: number, level: number): Float32Array {
  const samples = new Float32Array((silence + seconds) * RATE)
  for (let index = silence * RATE; index < samples.length; index += 1) {
    samples[index] = level * Math.cos((2 * Math.PI * 100 * index) / RATE)
  }
  return samples
}

function peakOf(samples: Float32Array): number {
  return samples.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0)
}

test('a struck note starts where its sound does, and fades out at its end', () => {
  const samples = struck(tone(1, 0.5, 0.5), RATE)
  // The half second of silence is gone, but for the two milliseconds
  // kept before the sound.
  assert.equal(samples.length, 8016)
  assert.ok(peakOf(samples.subarray(0, 60)) > 0.4)
  assert.equal(samples.at(-1), 0)
  assert.ok(peakOf(samples.subarray(-200)) < 0.06)
  assert.ok(peakOf(samples.subarray(-2400, -2000)) > 0.49)
})

test('a struck note is kept for eight seconds and no longer', () => {
  assert.equal(struck(tone(20, 0, 0.5), RATE).length, 64000)
})

test('a held note goes round a whole number of its periods, with no step where it comes round', () => {
  const { samples, roundFrom } = held(tone(3, 0.25, 0.3), RATE)
  // It is held from the start of the tone to 80 ms before its end, and
  // the last second and a half of that goes round.
  assert.equal(samples.length, 23360)
  const round = samples.length - roundFrom
  assert.ok(round >= 12000 && round <= 12064)
  assert.equal(round % 80, 0)
  // The step from the last sample back to the first of the round is no
  // larger than the largest from one sample to the next within a period.
  const period = samples.subarray(4000, 4081)
  const steps = period.map(
    (value, index) => value - (period[index - 1] ?? value),
  )
  const across = Math.abs((samples[roundFrom] ?? 0) - (samples.at(-1) ?? 0))
  assert.ok(across <= peakOf(steps) * 1.01)
})

test('a held note is as loud as any other, however softly it was recorded', () => {
  for (const level of [0.01, 0.9]) {
    const { samples } = held(tone(3, 0.25, level), RATE)
    // A sine as loud as 0.12 peaks at 0.12 times the square root of two.
    assert.ok(Math.abs(peakOf(samples) - 0.1697) < 0.001)
  }
})

test('a recording too short to go round is refused', () => {
  assert.throws(() => held(tone(0.3, 0, 0.3), RATE), RangeError)
})
