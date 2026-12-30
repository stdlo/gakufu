import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  countsOf,
  stepsInQuarter,
  strumFor,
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

test('triplets of eighths are three steps in a quarter note', () => {
  assert.equal(stepsInQuarter({ division: 8, triplets: true }), 3)
  assert.equal(stepsInQuarter({ division: 16 }), 4)
})

test('the steps of a pattern are counted by the beats of the song’s time', () => {
  const counted = (
    division: StrumPattern['division'],
    steps: number,
    [beats, beatType]: [number, number],
    triplets = false,
  ) =>
    countsOf(
      { ...pattern('', steps), division, triplets },
      { beats, beatType },
    ).join(' ')
  assert.equal(counted(4, 4, [4, 4]), '1 2 3 4')
  assert.equal(counted(8, 8, [4, 4]), '1 & 2 & 3 & 4 &')
  assert.equal(counted(16, 8, [4, 4]), '1 e & a 2 e & a')
  assert.equal(counted(8, 6, [4, 4], true), '1 & a 2 & a')
  assert.equal(counted(8, 6, [6, 8]), '1 2 3 4 5 6')
  assert.equal(counted(16, 6, [3, 8]), '1 & 2 & 3 &')
  assert.equal(counted(8, 8, [3, 4]), '1 & 2 & 3 & 1 &')
})

test('a step where nothing is counted has no count', () => {
  const steps = { ...pattern('', 6), triplets: true }
  assert.deepEqual(
    countsOf({ ...steps, division: 16 }, { beats: 4, beatType: 4 }),
    ['1', '', '&', '', 'a', ''],
  )
})
