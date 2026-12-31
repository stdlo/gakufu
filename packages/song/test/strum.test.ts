import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  beatsOf,
  stepsInQuarter,
  strumFor,
  tempoOf,
  timeOf,
  type Stroke,
  type StrumPattern,
} from '../src/index.ts'

function pattern(part: string, steps = 8): StrumPattern {
  const strokes = Array.from({ length: steps }, (): Stroke => 'down')
  return { part, division: 8, strokes }
}

test('a section is strummed in the pattern whose part names it, or else in the one for the whole song', () => {
  const verse = pattern('Intro, Verse')
  const second = pattern('Verse 2')
  const whole = pattern('Whole song')
  const strums = [verse, second, whole]
  assert.equal(strumFor({ strums }, { name: 'Verse 1' }), verse)
  assert.equal(strumFor({ strums }, { name: 'verse 2' }), second)
  assert.equal(strumFor({ strums }, { name: 'Repeat verse' }), verse)
  assert.equal(strumFor({ strums }, { name: 'Bridge' }), whole)
  assert.equal(strumFor({ strums: [verse] }, {}), verse)
  assert.equal(strumFor({}, { name: 'Verse' }), undefined)
})

test('a pattern for the pre-chorus is not one for the chorus', () => {
  const before = pattern('Pre-Chorus')
  const whole = pattern('Whole song')
  const chorus = pattern('Chorus')
  assert.equal(strumFor({ strums: [before, whole] }, { name: 'Chorus' }), whole)
  assert.equal(
    strumFor({ strums: [chorus, whole, before] }, { name: 'Pre-Chorus' }),
    before,
  )
})

test('a song is in the time its first pattern fills, unless it says another', () => {
  assert.deepEqual(timeOf({}), { beats: 4, beatType: 4 })
  assert.deepEqual(timeOf({ strums: [pattern('', 6)] }), {
    beats: 3,
    beatType: 4,
  })
  const time = { beats: 6, beatType: 8 }
  assert.deepEqual(timeOf({ time, strums: [pattern('', 6)] }), time)
})

test('the tempo to know first is the song’s own, or else one that all its patterns have', () => {
  const slow = { ...pattern('Verse'), tempo: 72 }
  const fast = { ...pattern('Chorus'), tempo: 96 }
  assert.equal(tempoOf({ tempo: 80, strums: [slow] }), 80)
  assert.equal(tempoOf({ strums: [slow, slow] }), 72)
  assert.equal(tempoOf({ strums: [slow, fast] }), undefined)
  assert.equal(tempoOf({ strums: [slow, pattern('Chorus')] }), undefined)
  assert.equal(tempoOf({}), undefined)
})

test('triplets of eighths are three steps in a quarter note', () => {
  assert.equal(stepsInQuarter({ division: 8, triplets: true }), 3)
  assert.equal(stepsInQuarter({ division: 16 }), 4)
})

// A pattern of so many steps as it is counted, with a bar between two beats.
function counted(
  division: StrumPattern['division'],
  steps: number,
  [beats, beatType]: [number, number],
  triplets = false,
): string {
  return beatsOf(
    { ...pattern('', steps), division, triplets },
    { beats, beatType },
  )
    .map((beat) => beat.map(({ count }) => count).join(' '))
    .join(' | ')
}

test('the steps of a pattern are counted and grouped by the beats of the song’s time', () => {
  assert.equal(counted(4, 4, [4, 4]), '1 | 2 | 3 | 4')
  assert.equal(counted(8, 8, [4, 4]), '1 & | 2 & | 3 & | 4 &')
  assert.equal(counted(16, 8, [4, 4]), '1 e & a | 2 e & a')
  assert.equal(counted(8, 8, [3, 4]), '1 & | 2 & | 3 & | 1 &')
})

test('triplets are counted in words that sixteenths are not', () => {
  assert.equal(
    counted(8, 9, [3, 4], true),
    '1 trip let | 2 trip let | 3 trip let',
  )
  // A step where nothing is said has no count.
  assert.equal(counted(16, 6, [4, 4], true), '1  trip  let ')
  // Three quarters in the time of two are in no beat alone.
  assert.equal(counted(4, 6, [4, 4], true), '1 let trip | 3 let trip')
})

test('in 6/8 three eighths are felt together', () => {
  assert.equal(counted(8, 6, [6, 8]), '1 2 3 | 4 5 6')
  assert.equal(counted(16, 6, [3, 8]), '1 & 2 & 3 &')
})
