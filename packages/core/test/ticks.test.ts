import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  durationTicks,
  eventStarts,
  amazingGrace,
  guitarStudy,
  isSupportedTuplet,
  measureMetaAt,
  measureNumbers,
  measureTicks,
  odeToJoy,
  splitNote,
  splitSpan,
  unevenMeasures,
  voiceFullness,
  type Event,
  type Score,
  type Voice,
} from '../src/index.ts'

test('a note value lasts a whole number of ticks, dotted or not', () => {
  assert.equal(durationTicks({ base: 'quarter', dots: 0 }), 6720)
  assert.equal(durationTicks({ base: 'quarter', dots: 1 }), 10080)
  assert.equal(durationTicks({ base: 'half', dots: 2 }), 23520)
  assert.equal(durationTicks({ base: '64th', dots: 2 }), 735)
})

test('three triplet eighths last exactly one quarter', () => {
  const triplet = { actual: 3, normal: 2 }
  const eighth = durationTicks({ base: 'eighth', dots: 0, tuplet: triplet })
  assert.equal(eighth, 2240)
  assert.equal(eighth * 3, 6720)
})

test('a septuplet of double-dotted 64ths still counts in whole ticks', () => {
  const ticks = durationTicks({
    base: '64th',
    dots: 2,
    tuplet: { actual: 7, normal: 4 },
  })
  assert.equal(ticks, 420)
})

test('a tuplet that would need a fraction of a tick is refused', () => {
  assert.equal(isSupportedTuplet({ actual: 9, normal: 8 }), false)
  assert.throws(
    () =>
      durationTicks({
        base: 'eighth',
        dots: 0,
        tuplet: { actual: 9, normal: 8 },
      }),
    RangeError,
  )
})

test('a measure lasts what its time signature says', () => {
  assert.equal(measureTicks({ beats: 4, beatType: 4 }), 26880)
  assert.equal(measureTicks({ beats: 6, beatType: 8 }), 20160)
  assert.equal(measureTicks({ beats: 2, beatType: 2 }), 26880)
})

test('each event starts where the one before it ends', () => {
  const voice: Voice = {
    events: [
      { duration: { base: 'quarter', dots: 1 }, notes: [] },
      { duration: { base: 'eighth', dots: 0 }, notes: [] },
      { duration: { base: 'half', dots: 0 }, notes: [] },
    ],
  }
  assert.deepEqual(eventStarts(voice), [0, 10080, 13440, 26880])
})

test('a span is filled with note values that start on their own beat', () => {
  assert.deepEqual(splitSpan(6720, 20160), {
    durations: [
      { base: 'quarter', dots: 0 },
      { base: 'half', dots: 0 },
    ],
    remainder: 0,
  })
  assert.deepEqual(splitSpan(3360, 6720), {
    durations: [
      { base: 'eighth', dots: 0 },
      { base: 'eighth', dots: 0 },
    ],
    remainder: 0,
  })
})

test('ticks no note value fits are left over, not rounded away', () => {
  assert.deepEqual(splitSpan(0, 2240), {
    durations: [
      { base: '16th', dots: 0 },
      { base: '64th', dots: 0 },
    ],
    remainder: 140,
  })
})

test('a voice is under, over, or exactly its measure', () => {
  const time = { beats: 3, beatType: 4 }
  const half: Event = { duration: { base: 'half', dots: 0 }, notes: [] }
  const quarter: Event = {
    duration: { base: 'quarter', dots: 0 },
    notes: [],
  }
  assert.equal(voiceFullness({ events: [half] }, time), 'under')
  assert.equal(voiceFullness({ events: [half, quarter] }, time), 'full')
  assert.equal(voiceFullness({ events: [half, half] }, time), 'over')
  assert.equal(voiceFullness({ events: [] }, time), 'full')
})

function everyVoiceIsFull(score: Score): boolean {
  return score.parts.every((part) =>
    part.staves.every((staff) =>
      staff.measures.every((measure, index) =>
        measure.voices.every(
          (voice) =>
            voiceFullness(voice, measureMetaAt(score, index).time) === 'full',
        ),
      ),
    ),
  )
}

test('the sample scores fill every measure of every staff', () => {
  const ode = odeToJoy()
  assert.equal(ode.measures.length, 16)
  assert.equal(ode.parts[0]?.staves.length, 2)
  assert.equal(everyVoiceIsFull(ode), true)

  const study = guitarStudy()
  assert.equal(study.measures.length, 8)
  assert.equal(everyVoiceIsFull(study), true)

  // Its pickup and its last measure make a whole one together.
  const hymn = amazingGrace()
  assert.equal(hymn.measures.length, 17)
  assert.deepEqual(unevenMeasures(hymn), [])
})

test('a measure is uneven when a voice is long, or short without being a pickup', () => {
  const score = odeToJoy()
  const staff = score.parts[0]?.staves[0]
  const half: Event = { duration: { base: 'half', dots: 0 }, notes: [] }
  if (!staff) throw new Error('The sample has no staff')
  staff.measures[2] = { clef: 'treble', voices: [{ events: [half] }] }
  staff.measures[5] = {
    clef: 'treble',
    voices: [{ events: [half, half, half] }],
  }
  staff.measures[0] = { clef: 'treble', voices: [{ events: [half] }] }
  score.measures[0] = { ...measureMetaAt(score, 0), pickup: true }
  assert.deepEqual(unevenMeasures(score), [2, 5])
})

test('a measure may be short by the pickup that follows it', () => {
  const score = odeToJoy()
  const staff = score.parts[0]?.staves[0]
  if (!staff) throw new Error('The sample has no staff')
  score.parts = [{ instrument: 'recorder', staves: [staff] }]
  const halves = (count: number): Event[] =>
    Array.from({ length: count }, () => ({
      duration: { base: 'half', dots: 0 },
      notes: [],
    }))
  const shorten = (measure: number, count: number) => {
    staff.measures[measure] = {
      clef: 'treble',
      voices: [{ events: halves(count) }],
    }
  }
  for (const measure of [0, 7, 8, 15]) shorten(measure, 1)
  assert.deepEqual(unevenMeasures(score), [0, 7, 8, 15])
  for (const measure of [0, 8]) {
    score.measures[measure] = { ...measureMetaAt(score, measure), pickup: true }
  }
  assert.deepEqual(unevenMeasures(score), [])
  assert.deepEqual(
    measureNumbers(score.measures),
    [0, 1, 2, 3, 4, 5, 6, 7, 7, 8, 9, 10, 11, 12, 13, 14],
  )
})

test('a second voice may end before the barline, and a first voice may not', () => {
  const quarter: Event = {
    duration: { base: 'quarter', dots: 0 },
    notes: [{ step: 'C', alter: 0, octave: 4 }],
  }
  const whole: Event = { duration: { base: 'whole', dots: 0 }, notes: [] }
  const score = odeToJoy()
  const staff = score.parts[0]?.staves[0]
  if (!staff) throw new Error('The sample has no staff')
  staff.measures[1] = {
    clef: 'treble',
    voices: [{ events: [whole] }, { events: [quarter] }],
  }
  staff.measures[3] = {
    clef: 'treble',
    voices: [{ events: [quarter] }, { events: [whole] }],
  }
  assert.deepEqual(unevenMeasures(score), [3])
})

test('a held note is written so that the beats of its measure show', () => {
  const EIGHTH = 3360
  const written = (time: string, start: number, length: number) => {
    const [beats = 4, beatType = 4] = time.split('/').map(Number)
    const split = splitNote(start * EIGHTH, length * EIGHTH, {
      beats,
      beatType,
    })
    assert.equal(split.remainder, 0)
    return split.durations
      .map(({ base, dots }) => base + '.'.repeat(dots))
      .join(' ')
  }
  // Each from an eighth of its measure, counted from 0, for so many eighths.
  const cases: [string, number, number, string][] = [
    ['4/4', 0, 6, 'half.'],
    ['4/4', 0, 5, 'half eighth'],
    ['4/4', 1, 2, 'quarter'],
    ['4/4', 1, 4, 'quarter. eighth'],
    ['4/4', 2, 3, 'quarter eighth'],
    ['4/4', 2, 4, 'half'],
    ['4/4', 2, 6, 'quarter half'],
    ['4/4', 3, 2, 'eighth eighth'],
    ['4/4', 4, 3, 'quarter.'],
    ['3/4', 0, 5, 'half eighth'],
    ['3/4', 1, 5, 'eighth half'],
    ['3/4', 2, 4, 'half'],
    ['6/8', 0, 4, 'quarter. eighth'],
    ['6/8', 0, 5, 'quarter. quarter'],
    ['6/8', 0, 6, 'half.'],
    ['6/8', 1, 2, 'quarter'],
    ['6/8', 1, 4, 'quarter quarter'],
    ['6/8', 2, 2, 'eighth eighth'],
    ['9/8', 0, 9, 'half. quarter.'],
    ['12/8', 0, 9, 'half. quarter.'],
    ['12/8', 0, 12, 'whole.'],
    ['12/8', 3, 6, 'quarter. quarter.'],
  ]
  for (const [time, start, length, expected] of cases) {
    assert.equal(
      written(time, start, length),
      expected,
      `${length} eighths from ${start} in ${time}`,
    )
  }
})
