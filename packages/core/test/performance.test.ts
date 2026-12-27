import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  newScore,
  odeToJoy,
  performScore,
  setMeasureMeta,
  setPickup,
  timeOfEvent,
  toggleSlur,
  writeEvents,
  type DurationBase,
  type Event,
  type EventRef,
  type Performance,
  type Score,
  type Step,
} from '../src/index.ts'

function note(step: Step, base: DurationBase, tieToNext = false): Event {
  return {
    duration: { base, dots: 0 },
    notes: [{ step, alter: 0, octave: 4, ...(tieToNext && { tieToNext }) }],
  }
}

const FIRST: EventRef = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }

function melody(measures: number, events: Event[]): Score {
  const score = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures,
  })
  const start = { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }
  return writeEvents(score, start, events).score
}

// One whole note a measure.
function wholeNotes(...steps: Step[]): Score {
  return melody(
    steps.length,
    steps.map((step) => note(step, 'whole')),
  )
}

// Each note as [MIDI note, start, length].
function heard(performance: Performance): number[][] {
  return performance.notes.map((n) => [n.midi, n.start, n.length])
}

// Each measure as played, as [measure, start].
function order(score: Score): number[][] {
  return performScore(score).measures.map((m) => [m.measure, m.start])
}

test('a score with no tempo plays at 120 quarter notes a minute', () => {
  const score = melody(1, [note('C', 'quarter'), note('D', 'half')])
  const performance = performScore(score)
  assert.deepEqual(heard(performance), [
    [60, 0, 0.5],
    [62, 0.5, 1],
  ])
  assert.equal(performance.length, 2)
})

test('a tempo holds from its measure on', () => {
  const score = setMeasureMeta(wholeNotes('C', 'D', 'E'), 1, { tempo: 60 })
  assert.deepEqual(heard(performScore(score)), [
    [60, 0, 2],
    [62, 2, 4],
    [64, 6, 4],
  ])
})

test('half speed doubles every time and length', () => {
  const score = setMeasureMeta(wholeNotes('C', 'D'), 1, { tempo: 60 })
  const performance = performScore(score, 0.5)
  assert.deepEqual(heard(performance), [
    [60, 0, 4],
    [62, 4, 8],
  ])
  assert.equal(performance.length, 12)
})

test('a tie across a barline into a new tempo sounds once', () => {
  const tied = melody(2, [
    note('C', 'half'),
    note('G', 'half', true),
    note('G', 'quarter'),
    note('G', 'quarter'),
  ])
  const performance = performScore(setMeasureMeta(tied, 1, { tempo: 60 }))
  assert.deepEqual(heard(performance), [
    [60, 0, 1],
    [67, 1, 2],
    [67, 3, 1],
  ])
  assert.deepEqual(performance.notes[1]?.source, { ...FIRST, event: 1 })
})

test('notes under a slur say which neighbours the slur joins them to', () => {
  const quarters = (['C', 'D', 'E', 'F'] as const).map((step) =>
    note(step, 'quarter'),
  )
  const slurred = toggleSlur(melody(1, quarters), FIRST, { ...FIRST, event: 2 })
  assert.deepEqual(
    performScore(slurred).notes.map(({ slur }) => slur),
    [
      { fromBefore: false, toNext: true },
      { fromBefore: true, toNext: true },
      { fromBefore: true, toNext: false },
      undefined,
    ],
  )
})

test('a tie to a different note leaves both sounding', () => {
  const score = melody(1, [note('C', 'half', true), note('D', 'half')])
  assert.deepEqual(heard(performScore(score)), [
    [60, 0, 1],
    [62, 1, 1],
  ])
})

test('first and second endings each play on their own pass', () => {
  let score = wholeNotes('C', 'D', 'E', 'F', 'G')
  score = setMeasureMeta(score, 1, { repeatStart: true })
  score = setMeasureMeta(score, 2, { ending: [1], repeatEnd: true })
  score = setMeasureMeta(score, 3, { ending: [2] })
  const performance = performScore(score)
  assert.deepEqual(heard(performance), [
    [60, 0, 2],
    [62, 2, 2],
    [64, 4, 2],
    [62, 6, 2],
    [65, 8, 2],
    [67, 10, 2],
  ])
  assert.equal(performance.length, 12)
})

test('an ending for two passes and one for a third make three passes', () => {
  let score = wholeNotes('C', 'D', 'E')
  score = setMeasureMeta(score, 1, { ending: [1, 2], repeatEnd: true })
  score = setMeasureMeta(score, 2, { ending: [3] })
  assert.deepEqual(order(score), [
    [0, 0],
    [1, 2],
    [0, 4],
    [1, 6],
    [0, 8],
    [2, 10],
  ])
})

test('endings with no repeat barline are each played once', () => {
  let score = wholeNotes('C', 'D', 'E', 'F')
  score = setMeasureMeta(score, 1, { ending: [1] })
  score = setMeasureMeta(score, 2, { ending: [2] })
  assert.deepEqual(order(score), [
    [0, 0],
    [1, 2],
    [2, 4],
    [3, 6],
  ])
})

test('a repeat with no start goes back to the last repeat or the top', () => {
  let score = wholeNotes('C', 'D', 'E')
  score = setMeasureMeta(score, 0, { repeatEnd: true })
  score = setMeasureMeta(score, 2, { repeatEnd: true })
  assert.deepEqual(order(score), [
    [0, 0],
    [0, 2],
    [1, 4],
    [2, 6],
    [1, 8],
    [2, 10],
  ])
})

test('a repeat goes back to the tempo written at its start', () => {
  let score = wholeNotes('C', 'D')
  score = setMeasureMeta(score, 1, { tempo: 60, repeatEnd: true })
  assert.deepEqual(order(score), [
    [0, 0],
    [1, 2],
    [0, 6],
    [1, 8],
  ])
})

test('a tie joins the note that is played next on each pass', () => {
  let score = melody(3, [
    note('C', 'whole', true),
    note('C', 'whole'),
    note('D', 'whole'),
  ])
  score = setMeasureMeta(score, 1, { ending: [1], repeatEnd: true })
  score = setMeasureMeta(score, 2, { ending: [2] })
  assert.deepEqual(heard(performScore(score)), [
    [60, 0, 4],
    [60, 4, 2],
    [62, 6, 2],
  ])
})

test('a tie at a repeat barline carries on at the start of the repeat', () => {
  const tied = melody(2, [note('C', 'whole'), note('C', 'whole', true)])
  const score = setMeasureMeta(tied, 1, { repeatEnd: true })
  assert.deepEqual(heard(performScore(score)), [
    [60, 0, 2],
    [60, 2, 4],
    [60, 6, 2],
  ])
})

test('a tie ends where its voice has nothing in the next measure', () => {
  for (const nothing of [[], [{ events: [] }]]) {
    const score = structuredClone(wholeNotes('C', 'D', 'E'))
    const measures = score.parts[0]?.staves[0]?.measures ?? []
    measures[0]?.voices.push({ events: [note('G', 'whole', true)] })
    measures[1]?.voices.push(...nothing)
    measures[2]?.voices.push({ events: [note('G', 'whole')] })
    const second = performScore(score).notes.filter(({ midi }) => midi === 67)
    assert.deepEqual(
      second.map(({ start, length }) => [start, length]),
      [
        [0, 2],
        [4, 2],
      ],
    )
  }
})

test('a pickup measure lasts as long as the notes in it', () => {
  const start = { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }
  const written = writeEvents(wholeNotes('C', 'D'), start, [
    note('G', 'quarter'),
  ]).score
  const score = setPickup(written, 0, true)
  assert.deepEqual(heard(performScore(score)), [
    [67, 0, 0.5],
    [62, 0.5, 2],
  ])
})

test('a measure with no events lasts what its time signature says', () => {
  const score = structuredClone(wholeNotes('C', 'D'))
  score.parts[0]?.staves[0]?.measures[0]?.voices.splice(0, 1, { events: [] })
  assert.deepEqual(heard(performScore(score)), [[62, 2, 2]])
})

test('notes of both hands come in the order they start, with their source', () => {
  const { notes } = performScore(odeToJoy())
  assert.deepEqual(
    notes.slice(0, 5).map((n) => [n.midi, n.source.staff, n.source.event]),
    [
      [64, 0, 0],
      [48, 1, 0],
      [52, 1, 0],
      [55, 1, 0],
      [64, 0, 1],
    ],
  )
  assert.equal(notes[0]?.instrument, 'piano')
})

test('an event is found at the time it is first played', () => {
  let score = melody(2, [
    note('C', 'whole'),
    note('D', 'quarter'),
    { duration: { base: 'quarter', dots: 0 }, notes: [] },
    note('E', 'half'),
  ])
  score = setMeasureMeta(score, 1, { repeatEnd: true })
  const rest: EventRef = { ...FIRST, measure: 1, event: 1 }
  assert.equal(timeOfEvent(score, performScore(score), rest), 2.5)
})

test('an event in a measure added since the performance has no time', () => {
  const performance = performScore(wholeNotes('C'))
  const added: EventRef = { ...FIRST, measure: 1 }
  const now = wholeNotes('C', 'D')
  assert.equal(timeOfEvent(now, performance, added), undefined)
})
