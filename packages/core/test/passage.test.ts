import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  beatsBefore,
  deleteMeasures,
  newScore,
  odeToJoy,
  passageBetween,
  passageWithin,
  performPassage,
  setDynamic,
  setGlissando,
  setGraceNotes,
  setMeasureMeta,
  setPickup,
  setTremoloToNext,
  TICKS_PER_QUARTER,
  toggleSlur,
  wholeMeasures,
  writeEvents,
  setBend,
  setLegato,
  setSlideOut,
  type DurationBase,
  type Event,
  type EventRef,
  type Instrument,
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

function at(measure: number, event: number): EventRef {
  return { part: 0, staff: 0, measure, voice: 0, event }
}

// With no tempo written, a quarter note lasts half a second.
function melody(
  measures: number,
  events: Event[],
  beats = 4,
  instrument: Instrument = 'recorder',
): Score {
  const score = newScore({
    id: 'test',
    title: 'Test',
    instrument,
    key: { fifths: 0, mode: 'major' },
    time: { beats, beatType: 4 },
    measures,
  })
  const start = { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }
  return writeEvents(score, start, events).score
}

function quarters(...steps: Step[]): Event[] {
  return steps.map((step) => note(step, 'quarter'))
}

// Each note as [MIDI note, start, length].
function heard(performance: Performance): number[][] {
  return performance.notes.map((n) => [n.midi, n.start, n.length])
}

const TWO = melody(2, quarters('C', 'D', 'E', 'F', 'G', 'A', 'B', 'C'))

test('a passage of notes is from the start of the first to the end of the last, over a barline too', () => {
  const passage = passageBetween(TWO, at(0, 2), at(1, 1))
  assert.deepEqual(passage, {
    first: 0,
    from: 2 * TICKS_PER_QUARTER,
    last: 1,
    to: 2 * TICKS_PER_QUARTER,
  })
  const performance = performPassage(TWO, passage)
  assert.deepEqual(heard(performance), [
    [64, 0, 0.5],
    [65, 0.5, 0.5],
    [67, 1, 0.5],
    [69, 1.5, 0.5],
  ])
  assert.equal(performance.length, 2)
  // Its measures are where they would be, so a place in one can be told.
  assert.deepEqual(
    performance.measures.map(({ measure, start }) => [measure, start]),
    [
      [0, -1],
      [1, 1],
    ],
  )
})

test('a passage up to the last note of a measure is up to its end, whatever is written there later', () => {
  const passage = passageBetween(TWO, at(1, 0), at(1, 3))
  assert.deepEqual(passage, wholeMeasures(1, 1))
})

test('repeats, endings, and jumps in a passage are passed over', () => {
  let score = melody(
    4,
    (['C', 'D', 'E', 'F'] as const).map((step) => note(step, 'whole')),
  )
  score = setMeasureMeta(score, 0, { repeatStart: true })
  score = setMeasureMeta(score, 1, { ending: [1], repeatEnd: true })
  score = setMeasureMeta(score, 2, { ending: [2] })
  score = setMeasureMeta(score, 3, { jump: 'dc' })
  assert.deepEqual(heard(performPassage(score, wholeMeasures(0, 3))), [
    [60, 0, 2],
    [62, 2, 2],
    [64, 4, 2],
    [65, 6, 2],
  ])
})

test('a note tied over the end of a passage stops there, and one tied into its start is struck', () => {
  const tied = melody(3, [
    note('C', 'half'),
    note('G', 'half', true),
    note('G', 'whole', true),
    note('G', 'whole'),
  ])
  assert.deepEqual(heard(performPassage(tied, wholeMeasures(0, 1))), [
    [60, 0, 1],
    [67, 1, 3],
  ])
  assert.deepEqual(heard(performPassage(tied, wholeMeasures(1, 1))), [
    [67, 0, 2],
  ])
})

test('a note of the other hand that is under way where a passage starts is struck there', () => {
  const ode = odeToJoy()
  delete ode.measures[0]?.tempo
  const passage = passageBetween(ode, at(0, 2), at(0, 3))
  assert.deepEqual(heard(performPassage(ode, passage)), [
    [48, 0, 1],
    [52, 0, 1],
    [55, 0, 1],
    [65, 0, 0.5],
    [67, 0.5, 0.5],
  ])
})

const D_BEFORE = {
  pitches: [{ step: 'D' as const, alter: 0 as const, octave: 4 }],
  slashed: true as const,
}

test('small notes before the first note of a passage come before its start, the first of the score too, and those of the note after its end are left out', () => {
  let score = setGraceNotes(TWO, at(0, 0), D_BEFORE)
  score = setGraceNotes(score, at(0, 2), D_BEFORE)
  score = setGraceNotes(score, at(1, 0), D_BEFORE)
  const from = (first: EventRef, last: EventRef) =>
    heard(performPassage(score, passageBetween(score, first, last)))
  assert.deepEqual(from(at(0, 0), at(0, 1)), [
    [62, -0.0625, 0.0625],
    [60, 0, 0.5],
    [62, 0.5, 0.5],
  ])
  assert.deepEqual(from(at(0, 2), at(0, 3)), [
    [62, -0.0625, 0.0625],
    [64, 0, 0.5],
    [65, 0.5, 0.5],
  ])
})

test('small notes before the first note of a passage come before a note that is under way there', () => {
  const ode = odeToJoy()
  delete ode.measures[0]?.tempo
  const score = setGraceNotes(ode, at(0, 2), D_BEFORE)
  const passage = passageBetween(score, at(0, 2), at(0, 2))
  assert.deepEqual(heard(performPassage(score, passage)), [
    [62, -0.0625, 0.0625],
    [48, 0, 0.5],
    [52, 0, 0.5],
    [55, 0, 0.5],
    [65, 0, 0.5],
  ])
})

test('a passage that starts or ends in the middle of a tremolo between two notes has the strikes of both that fall in it', () => {
  const halves = melody(1, [note('C', 'half'), note('G', 'half')])
  const score = setTremoloToNext(halves, at(0, 0), 1)
  for (const event of [0, 1]) {
    const passage = passageBetween(score, at(0, event), at(0, event))
    const performance = performPassage(score, passage)
    assert.deepEqual(heard(performance), [
      [60, 0, 0.25],
      [67, 0.25, 0.25],
      [60, 0.5, 0.25],
      [67, 0.75, 0.25],
    ])
    assert.equal(performance.length, 1)
  }
})

test('a passage that ends on a glissando has all of its half steps, and one that starts where it leads has none', () => {
  const halves = melody(1, [note('C', 'half'), note('E', 'half')])
  const score = setGlissando(halves, at(0, 0), 'straight')
  const played = (event: number) =>
    heard(
      performPassage(score, passageBetween(score, at(0, event), at(0, event))),
    ).map((one) => one.map((value) => Number(value.toFixed(6))))
  assert.deepEqual(played(0), [
    [60, 0, 0.666667],
    [61, 0.666667, 0.111111],
    [62, 0.777778, 0.111111],
    [63, 0.888889, 0.111111],
  ])
  assert.deepEqual(played(1), [[64, 0, 1]])
})

test('a passage is as loud and as fast as the marks before it make it', () => {
  const marked = setMeasureMeta(setDynamic(TWO, at(0, 0), 'p'), 0, {
    tempo: 60,
  })
  const { notes, length } = performPassage(marked, wholeMeasures(1, 1))
  assert.equal(notes[0]?.velocity, 49)
  assert.equal(length, 4)
})

test('a slur over an end of a passage joins nothing there', () => {
  const slurred = toggleSlur(TWO, at(0, 2), at(1, 1))
  const slurs = (first: number) =>
    performPassage(slurred, wholeMeasures(first, first)).notes.map(
      ({ slur }) => slur,
    )
  const [, , third, fourth] = slurs(0)
  assert.deepEqual(third, { fromBefore: false, toNext: true })
  assert.deepEqual(fourth, { fromBefore: true, toNext: false })
  const [first, second] = slurs(1)
  assert.deepEqual(first, { fromBefore: false, toNext: true })
  assert.deepEqual(second, { fromBefore: true, toNext: false })
})

test('the pedal lifts at the end of a passage, and what it holds stops', () => {
  const score = structuredClone(TWO)
  const events = (measure: number) =>
    score.parts[0]?.staves[0]?.measures[measure]?.voices[0]?.events ?? []
  Object.assign(events(0)[1] ?? {}, { pedalStart: true })
  Object.assign(events(1)[2] ?? {}, { pedalEnd: true })
  const { notes, pedals } = performPassage(score, wholeMeasures(0, 0))
  assert.deepEqual(
    notes.map(({ start, sounds }) => [start, sounds]),
    [
      [0, undefined],
      [0.5, 1.5],
      [1, 1],
      [1.5, 0.5],
    ],
  )
  assert.deepEqual(pedals, [{ part: 0, down: 0.5, up: 2 }])
})

test('a passage keeps to the measures a score still has', () => {
  const passage = passageBetween(TWO, at(0, 1), at(1, 1))
  assert.deepEqual(passageWithin(TWO, passage), passage)
  assert.deepEqual(passageWithin(deleteMeasures(TWO, 1, 1), passage), {
    first: 0,
    from: TICKS_PER_QUARTER,
    last: 0,
    to: 'end',
  })
  assert.deepEqual(
    passageWithin(melody(1, []), passageBetween(TWO, at(1, 1), at(1, 2))),
    wholeMeasures(0, 0),
  )
  // A pickup of one quarter note has no second one to start at.
  const short = setPickup(melody(2, quarters('C')), 0, true)
  assert.deepEqual(passageWithin(short, passage), { ...passage, from: 0 })
})

// The beats as [seconds before the passage, whether a measure starts there].
function counted(score: Score, first: EventRef): [number, boolean][] {
  return beatsBefore(score, passageBetween(score, first, first)).map(
    ({ time, isDownbeat }) => [time, isDownbeat],
  )
}

test('a passage is counted in for one measure, on the beats that lead to its start', () => {
  assert.deepEqual(counted(TWO, at(1, 0)), [
    [-2, true],
    [-1.5, false],
    [-1, false],
    [-0.5, false],
  ])
  assert.deepEqual(counted(TWO, at(1, 2)), [
    [-2, false],
    [-1.5, false],
    [-1, true],
    [-0.5, false],
  ])
  const pickup = setPickup(melody(2, quarters('C')), 0, true)
  assert.deepEqual(counted(pickup, at(0, 0)), [
    [-2, false],
    [-1.5, true],
    [-1, false],
    [-0.5, false],
  ])
})

test('a passage is counted in by the beats of its time and at its tempo, off the beat too', () => {
  const eighths = melody(1, [note('C', 'eighth'), note('D', 'eighth')], 3)
  const slow = setMeasureMeta(eighths, 0, { tempo: 60 })
  assert.deepEqual(counted(slow, at(0, 1)), [
    [-2.5, false],
    [-1.5, false],
    [-0.5, true],
  ])
})

// Each note as [MIDI note, start, length, how its pitch moves], where a move
// is [MIDI note, from, to].
function strung(performance: Performance) {
  const round = (seconds: number) => Number(seconds.toFixed(3))
  return performance.notes.map(({ midi, start, length, moves = [] }) => [
    midi,
    round(start),
    round(length),
    moves.map((move) => [move.midi, round(move.from), round(move.to)]),
  ])
}

test('a passage from the note a finger goes on to strikes that note there, and goes on from it as it was', () => {
  const plain = melody(1, quarters('C', 'D', 'E', 'D'), 4, 'guitar')
  const hammered = setLegato(plain, at(0, 0), 0, 'hammerOn')
  const slid = setLegato(hammered, at(0, 1), 0, 'slide')
  const bent = setBend(slid, at(0, 2), 0, { by: 2 })
  const from = (event: number) =>
    performPassage(bent, passageBetween(bent, at(0, event), at(0, 3)))
  assert.deepEqual(strung(from(0)), [
    [
      60,
      0,
      1.5,
      [
        [62, 0.5, 0.5],
        [64, 0.833, 1],
        [66, 1, 1.125],
      ],
    ],
    [62, 1.5, 0.5, []],
  ])
  assert.deepEqual(strung(from(1)), [
    [
      62,
      0,
      1,
      [
        [64, 0.333, 0.5],
        [66, 0.5, 0.625],
      ],
    ],
    [62, 1, 0.5, []],
  ])
  assert.deepEqual(strung(from(2)), [
    [64, 0, 0.5, [[66, 0, 0.125]]],
    [62, 0.5, 0.5, []],
  ])
  assert.deepEqual(from(2).notes[0]?.source, at(0, 2))
})

test('a finger that would go on past the end of a passage hammers on to nothing, and slides as far as the end', () => {
  const plain = melody(1, quarters('C', 'D', 'E', 'D'), 4, 'guitar')
  const first = passageBetween(plain, at(0, 0), at(0, 0))
  const hammered = setLegato(plain, at(0, 0), 0, 'hammerOn')
  assert.deepEqual(strung(performPassage(hammered, first)), [[60, 0, 0.5, []]])
  const slid = setLegato(plain, at(0, 0), 0, 'slide')
  assert.deepEqual(strung(performPassage(slid, first)), [
    [60, 0, 0.5, [[62, 0.333, 0.5]]],
  ])
  const off = setSlideOut(plain, at(0, 0), 0, 'up')
  assert.deepEqual(strung(performPassage(off, first)), [
    [60, 0, 0.5, [[63, 0.35, 0.5]]],
  ])
})
