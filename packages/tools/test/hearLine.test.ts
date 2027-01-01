import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hearLine, peaksOf, Thinner } from '../src/index.ts'

const RATE = 24000
const RANGE = { lowest: 60, highest: 100 }

// A whistled tone for a second, a share as loud for a moment in its middle.
function whistled(share: number): Float32Array {
  return Float32Array.from({ length: RATE }, (_, index) => {
    const time = index / RATE
    const isInDip = Math.abs(time - 0.5) < 0.02
    const level = 0.3 * (isInDip ? share : 1)
    return level * Math.sin(2 * Math.PI * 1046.5 * time)
  })
}

test('a note tongued again at one pitch is two notes, and one that swells is one', () => {
  const again = hearLine(whistled(0.1), RATE, RANGE)
  assert.deepEqual(
    again.map(({ midi }) => midi),
    [84, 84],
  )
  assert.ok(Math.abs((again[1]?.start ?? 0) - 0.5) < 0.03)
  assert.equal(hearLine(whistled(0.6), RATE, RANGE).length, 1)
})

test('a note tongued again late in a recording is cut where it was, at a rate with no whole number of samples in a hundredth of a second', () => {
  const rate = 22050
  const again = 40.5
  const samples = Float32Array.from({ length: 41 * rate }, (_, index) => {
    const time = index / rate
    if (time < 40) return 0
    const level = Math.abs(time - again) < 0.02 ? 0.03 : 0.3
    return level * Math.sin(2 * Math.PI * 1046.5 * time)
  })
  const heard = hearLine(samples, rate, RANGE)
  assert.deepEqual(
    heard.map(({ midi }) => midi),
    [84, 84],
  )
  assert.ok(Math.abs((heard[1]?.start ?? 0) - again) < 0.03)
})

test('a note too short to be sure of is marked', () => {
  const blip = whistled(1).subarray(0, 0.1 * RATE)
  const silence = new Float32Array(RATE / 2)
  const [note] = hearLine(Float32Array.of(...blip, ...silence), RATE, RANGE)
  assert.equal(note?.isUnsure, true)
})

test('a recording is kept at half the samples of a sound card, a second at a time', () => {
  const lots: Int16Array[] = []
  const thinner = new Thinner(48000, (lot) => lots.push(lot))
  thinner.hear(new Float32Array(48000).fill(0.5))
  thinner.hear(Float32Array.of(1, 0, 2, 2, -1, -1))
  thinner.end()
  assert.equal(thinner.rate, 24000)
  assert.deepEqual(
    lots.map((lot) => lot.length),
    [24000, 3],
  )
  assert.deepEqual([...(lots[1] ?? [])], [16384, 32767, -32767])
})

test('a recording that is ended as it is given a lot has that lot once', () => {
  const lots: number[] = []
  const thinner = new Thinner(22050, (lot) => {
    lots.push(lot.length)
    if (lots.length === 2) thinner.end()
  })
  thinner.hear(new Float32Array(2 * 22050 + 100))
  assert.deepEqual(lots, [22050, 22050])
})

test('a wave is drawn as high as its loudest moment is loud', () => {
  const samples = new Float32Array(400)
  samples[150] = -0.5
  samples[350] = 0.25
  assert.deepEqual([...peaksOf(samples, 10000)], [0, 1, 0, 0.5])
})
