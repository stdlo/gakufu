import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  beatAt,
  paced,
  Taps,
  ticksIn,
  type Counting,
  type Tick,
} from '../src/beats.ts'

const WALTZ: Counting = { tempo: 120, beats: 3, between: 1, from: 0, first: 0 }

// Ticks as times, with ! on a downbeat and . on one between two beats.
function written(ticks: Tick[]): string {
  return ticks
    .map(({ time, isDownbeat, isBetween }) => {
      const mark = isDownbeat ? '!' : isBetween ? '.' : ''
      return `${Number(time.toFixed(3))}${mark}`
    })
    .join(' ')
}

test('a beat falls every so often, and the first of each measure is the downbeat', () => {
  assert.equal(written(ticksIn(WALTZ, 0, 3)), '0! 0.5 1 1.5! 2 2.5')
})

test('a measure of one beat has nothing but downbeats', () => {
  assert.equal(written(ticksIn({ ...WALTZ, beats: 1 }, 0, 1.5)), '0! 0.5! 1!')
})

test('eighths, triplets, and sixteenths fall between the beats', () => {
  const between = (parts: 2 | 3 | 4) =>
    written(ticksIn({ ...WALTZ, tempo: 60, between: parts }, 0, 2))
  assert.equal(between(2), '0! 0.5. 1 1.5.')
  assert.equal(between(3), '0! 0.333. 0.667. 1 1.333. 1.667.')
  assert.equal(between(4), '0! 0.25. 0.5. 0.75. 1 1.25. 1.5. 1.75.')
})

test('windows side by side take every tick of an hour once, each where it belongs', () => {
  const counting: Counting = { ...WALTZ, tempo: 137, between: 3 }
  const ticks: Tick[] = []
  for (let from = 0; from < 3600; from += 0.7) {
    ticks.push(...ticksIn(counting, from, Math.min(3600, from + 0.7)))
  }
  // 137 beats a minute in three parts, for sixty minutes.
  assert.equal(ticks.length, 24_660)
  assert.equal(ticks.at(-1)?.time.toFixed(6), '3599.854015')
})

test('the light is on the beat that sounds, and knows how much of it is over', () => {
  assert.equal(beatAt(WALTZ, -0.1), undefined)
  assert.deepEqual(beatAt(WALTZ, 0), { beat: 0, share: 0 })
  assert.deepEqual(beatAt(WALTZ, 0.75), { beat: 1, share: 0.5 })
  assert.deepEqual(beatAt(WALTZ, 1.5), { beat: 0, share: 0 })
})

test('another tempo goes on from the beat that sounds', () => {
  const slower = paced(WALTZ, { tempo: 60, beats: 3, between: 1 }, 0.75)
  assert.equal(written(ticksIn(slower, 0.75, 4)), '1.5 2.5! 3.5')
})

test('fewer beats in a measure begin it anew where the beat is past its end', () => {
  const two = paced(WALTZ, { ...WALTZ, beats: 2 }, 1.1)
  assert.equal(written(ticksIn(two, 1.1, 3)), '1.5 2! 2.5')
})

test('a tempo is tapped, and taps after a rest begin anew', () => {
  const taps = new Taps()
  assert.equal(taps.tap(10), undefined)
  assert.equal(taps.tap(10.5), 120)
  assert.equal(taps.tap(11.02), 118)
  assert.equal(taps.tap(20), undefined)
  assert.equal(taps.tap(21), 60)
})

test('a tempo goes by the last taps alone', () => {
  const taps = new Taps()
  for (const time of [0, 1, 2, 3]) taps.tap(time)
  let tempo
  for (const time of [3.5, 4, 4.5, 5, 5.5]) tempo = taps.tap(time)
  assert.equal(tempo, 120)
})

test('taps faster than any beat say the fastest tempo', () => {
  const taps = new Taps()
  taps.tap(0)
  assert.equal(taps.tap(0.1), 300)
  assert.equal(new Taps().tap(0), undefined)
})
