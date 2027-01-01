// A take written into a score that is there, and what is said of it.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  newScore,
  setPickup,
  voiceAt,
  writeEvents,
  writeLine,
  type Event,
  type Score,
  type VoiceRef,
} from '@gakufu/core'
import { named, steadyBeats } from '@gakufu/tools'
import {
  excerpt,
  intoScore,
  type ToWrite,
} from '../src/tools/record/intoScore.ts'

const START: VoiceRef = { part: 0, staff: 0, measure: 0, voice: 0 }

function blank(
  instrument: 'recorder' | 'guitar' | 'piano' = 'recorder',
  measures = 4,
): Score {
  return newScore({
    id: 'test',
    title: 'Test',
    instrument,
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures,
  })
}

// Quarters of a take one after the other from a time on, at 120 a minute.
function quarters(from: number, ...midis: number[]) {
  return midis.map((midi, index) => ({
    midi,
    start: from + index * 0.5,
    end: from + index * 0.5 + 0.45,
  }))
}

// A take whose first beat is a second into it.
function toWrite(
  notes: { midi: number; start: number; end: number }[],
  change: Partial<ToWrite> = {},
): ToWrite {
  return {
    score: blank(),
    at: START,
    hands: 'staff',
    played: 'recorder',
    isFree: false,
    worked: {
      title: 'Test',
      notes: named(notes),
      beats: steadyBeats(1, 120),
      time: { beats: 4, beatType: 4 },
      grid: 'eighth',
      instrument: 'recorder',
    },
    ...change,
  }
}

// The first voice of a staff, measure by measure, as "G5 quarter".
function written(score: Score | undefined, staff = 0) {
  return score?.parts[0]?.staves[staff]?.measures.map(({ voices }) =>
    voices[0]?.events.map(({ notes, duration }) => {
      const names = notes.map(({ step, octave }) => `${step}${octave}`)
      return `${names.join('+') || 'rest'} ${duration.base}`
    }),
  )
}

test('a take goes into the measures it was played in, and says what it writes over and adds', () => {
  const old = writeLine(
    blank('recorder', 3),
    { notes: quarters(0, 72, 72, 72, 72), tempo: 120, grid: 'eighth' },
    { ...START, measure: 1 },
  )
  // Four quarters in the second measure, none in the third, and one in a fourth.
  const notes = [...quarters(1, 79, 81, 83, 84), ...quarters(5, 79)]
  const into = intoScore(
    toWrite(notes, { score: old, at: { ...START, measure: 1 } }),
  )
  assert.deepEqual(written(into?.score), [
    ['rest whole'],
    ['G5 quarter', 'A5 quarter', 'B5 quarter', 'C6 quarter'],
    ['rest whole'],
    ['G5 quarter', 'rest quarter', 'rest half'],
  ])
  assert.deepEqual(into?.changed, [1, 3])
  assert.deepEqual(into.over, [1])
  assert.equal(into.added, 1)
  assert.equal(into.missing, 0)
  assert.equal(into.octaves, 0)
})

test('a take goes under the chord names that are there, and says how many it has no note for', () => {
  const named = ['C', 'F', 'G', 'C'].map((chordSymbol): Event => ({
    duration: { base: 'quarter', dots: 0 },
    notes: [],
    chordSymbol,
  }))
  const lead = writeEvents(blank(), { ...START, tick: 0 }, named).score
  const half = { midi: 79, start: 2, end: 2.95 }
  const into = intoScore(
    toWrite([...quarters(1, 79, 81), half], { score: lead }),
  )
  assert.ok(into)
  assert.deepEqual(
    voiceAt(into.score, START).events.map(({ chordSymbol }) => chordSymbol),
    ['C', 'F', 'G'],
  )
  assert.deepEqual([into.over, into.removed], [[], { 'chord symbol': 1 }])
})

test('what was played on a guitar goes into a recorder’s part as one line, in the octave a recorder has', () => {
  const low = [...quarters(1, 55, 57, 59, 60), { midi: 52, start: 1, end: 1.2 }]
  const into = intoScore(toWrite(low, { played: 'guitar' }))
  assert.deepEqual(written(into?.score)?.[0], [
    'G5 quarter',
    'A5 quarter',
    'B5 quarter',
    'C6 quarter',
  ])
  assert.equal(into?.octaves, 2)
  assert.equal(into.missing, 1)
})

test('a note played before the first beat of a take to the click is left out, and that is said', () => {
  const into = intoScore(toWrite([...quarters(0.5, 84), ...quarters(1, 79)]))
  assert.deepEqual(written(into?.score)?.[0]?.[0], 'G5 quarter')
  assert.equal(into?.missing, 1)
})

test('an upbeat to a take that was played freely has a measure of its own', () => {
  const into = intoScore(
    toWrite([...quarters(0.5, 84), ...quarters(1, 79)], { isFree: true }),
  )
  assert.deepEqual(written(into?.score)?.slice(0, 2), [
    ['rest half', 'rest quarter', 'C6 quarter'],
    ['G5 quarter', 'rest quarter', 'rest half'],
  ])
  assert.equal(into?.missing, 0)
})

test('what is played before the first whole measure goes into the pickup the take starts in', () => {
  const oneNote = {
    notes: quarters(0, 72),
    tempo: 120,
    grid: 'eighth' as const,
  }
  const pickup = setPickup(writeLine(blank(), oneNote, START), 0, true)
  const into = intoScore(
    toWrite([...quarters(0.5, 84), ...quarters(1, 79)], { score: pickup }),
  )
  assert.deepEqual(written(into?.score)?.slice(0, 2), [
    ['C6 quarter'],
    ['G5 quarter', 'rest quarter', 'rest half'],
  ])
})

test('what is whistled is moved by whole octaves to where the instrument has it, and what is played is not', () => {
  const whistled = intoScore(
    toWrite(quarters(1, 91, 93), {
      played: 'voice',
      score: blank('guitar'),
    }),
  )
  assert.equal(whistled?.octaves, -1)
  assert.deepEqual(written(whistled.score)?.[0]?.slice(0, 2), [
    'G5 quarter',
    'A5 quarter',
  ])
  const played = intoScore(
    toWrite(quarters(1, 91), { played: 'midi', score: blank('piano') }),
  )
  assert.equal(played?.octaves, 0)
})

test('a take on a piano goes to one staff or to both', () => {
  const notes = [...quarters(1, 48), ...quarters(1, 72)]
  const choice = { played: 'midi', score: blank('piano') } as const
  const one = intoScore(toWrite(notes, choice))
  assert.equal(written(one?.score)?.[0]?.[0], 'C3+C5 quarter')
  assert.equal(written(one?.score, 1)?.[0]?.[0], 'rest whole')
  const both = intoScore(toWrite(notes, { ...choice, hands: 'hands' }))
  assert.equal(written(both?.score)?.[0]?.[0], 'C5 quarter')
  assert.equal(written(both?.score, 1)?.[0]?.[0], 'C3 quarter')
})

test('a note held under others goes into the second voice, or is said to be shorter where that has music', () => {
  // A C held for four quarters under three that start after it.
  const held = [{ midi: 48, start: 1, end: 2.95 }, ...quarters(1.5, 55, 57, 59)]
  const choice = { played: 'midi', score: blank('piano') } as const
  const at = { ...START, staff: 1 }
  const free = intoScore(toWrite(held, { ...choice, at }))
  assert.deepEqual(written(free?.score, 1)?.[0], [
    'rest quarter',
    'G3 quarter',
    'A3 quarter',
    'B3 quarter',
  ])
  const second = free?.score.parts[0]?.staves[1]?.measures[0]?.voices[1]
  assert.equal(second?.events[0]?.duration.base, 'whole')
  assert.deepEqual(free?.changed, [0])
  assert.deepEqual(free.over, [])
  assert.equal(free.missing, 0)
  assert.equal(free.shorter, 0)

  const again = intoScore(toWrite(held, { ...choice, at, score: free.score }))
  assert.deepEqual(written(again?.score, 1)?.[0], [
    'C3 quarter',
    'G3 quarter',
    'A3 quarter',
    'B3 quarter',
  ])
  assert.equal(again?.score.parts[0]?.staves[1]?.measures[0]?.voices[1], second)
  assert.deepEqual(again?.over, [0])
  assert.equal(again.missing, 0)
  assert.equal(again.shorter, 1)
})

test('a picture of some measures has those of the one part alone', () => {
  const into = intoScore(
    toWrite(quarters(1, 79, 81, 83, 84), { at: { ...START, measure: 2 } }),
  )
  assert.ok(into)
  assert.deepEqual(written(excerpt(into.score, 0, 2, 3)), [
    ['G5 quarter', 'A5 quarter', 'B5 quarter', 'C6 quarter'],
    ['rest whole'],
  ])
})
