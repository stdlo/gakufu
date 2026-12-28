import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resampled, SAMPLE_RATE } from '../src/index.ts'

function sine(hertz: number, rate: number, seconds: number): Float32Array {
  return Float32Array.from({ length: rate * seconds }, (_, index) =>
    Math.sin((2 * Math.PI * hertz * index) / rate),
  )
}

// The loudest sample away from the ends, where the filter has no sound
// on one side.
function peak(samples: Float32Array): number {
  return samples
    .subarray(100, samples.length - 100)
    .reduce((most, sample) => Math.max(most, Math.abs(sample)), 0)
}

for (const rate of [44100, 48000]) {
  test(`a tone recorded at ${rate} samples a second is the same tone at the model's rate`, () => {
    const heard = resampled(sine(440, rate, 1), rate, () => {})
    assert.equal(heard.length, SAMPLE_RATE)
    const wanted = sine(440, SAMPLE_RATE, 1)
    const furthest = heard
      .subarray(100, heard.length - 100)
      .reduce(
        (most, sample, index) =>
          Math.max(most, Math.abs(sample - (wanted[index + 100] ?? 0))),
        0,
      )
    assert.ok(furthest < 0.005, `${furthest} from the tone`)
  })

  test(`a tone too high for the model's rate, recorded at ${rate}, is all but gone`, () => {
    const heard = resampled(sine(15000, rate, 1), rate, () => {})
    assert.ok(peak(heard) < 0.005, `${peak(heard)} is left`)
  })
}

test("sound already at the model's rate is left as it is", () => {
  const samples = sine(440, SAMPLE_RATE, 1)
  assert.equal(
    resampled(samples, SAMPLE_RATE, () => {}),
    samples,
  )
})
