import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  eventAt,
  jumpProblem,
  newScore,
  odeToJoy,
  performScore,
  setKey,
  setMeasureMeta,
  tempoAt,
  setPickup,
  ticksPlayed,
  timeOfEvent,
  toggleOctaveLine,
  toggleSlur,
  writeEvents,
  type DurationBase,
  type Event,
  type EventRef,
  type Instrument,
  type MeasureMeta,
  type Performance,
  type Score,
  type Step,
} from '../src/index.ts'
import { numbersFrom } from './numbers.ts'

function note(step: Step, base: DurationBase, tieToNext = false): Event {
  return {
    duration: { base, dots: 0 },
    notes: [{ step, alter: 0, octave: 4, ...(tieToNext && { tieToNext }) }],
  }
}

const FIRST: EventRef = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }

function melody(
  measures: number,
  events: Event[],
  instrument: Instrument = 'recorder',
): Score {
  const score = newScore({
    id: 'test',
    title: 'Test',
    instrument,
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

test("a measure's tempo is the last one set at or before it, or 120", () => {
  const score = setMeasureMeta(wholeNotes('C', 'D', 'E'), 1, { tempo: 60 })
  assert.equal(tempoAt(score, 0), 120)
  assert.equal(tempoAt(score, 1), 60)
  assert.equal(tempoAt(score, 2), 60)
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

test('a score that its endings would play for hours is played once through', () => {
  const long = (pass: number) => {
    let score = melody(
      150,
      Array.from({ length: 2400 }, () => note('C', '16th')),
    )
    score = setMeasureMeta(score, 149, { ending: [pass], repeatEnd: true })
    return performScore(score).measures.length
  }
  // The last measure is played on its own pass alone.
  assert.equal(long(9), 149 * 9 + 1)
  assert.equal(long(99), 150)
})

test('a score whose endings hold more numbers than a call takes is still played', () => {
  let score = wholeNotes(...Array.from({ length: 4000 }, () => 'C' as const))
  const ending = Array.from({ length: 99 }, () => 1)
  score = {
    ...score,
    measures: score.measures.map((meta) => ({ ...meta, ending })),
  }
  score = setMeasureMeta(score, 3999, { repeatEnd: true })
  assert.equal(performScore(score).measures.length, 4000)
})

test('a score with a pedal on each of many notes is played at once', () => {
  const pedalled: Event = {
    ...note('C', '16th'),
    pedalStart: true,
    pedalEnd: true,
  }
  const score = melody(
    1,
    Array.from({ length: 16 }, () => pedalled),
    'piano',
  )
  const [meta] = score.measures
  const [part] = score.parts
  const [staff] = part?.staves ?? []
  const [measure] = staff?.measures ?? []
  assert.ok(meta && part && staff && measure)
  const often = <T>(one: T) => Array.from({ length: 5000 }, () => one)
  const long = {
    ...score,
    measures: often(meta),
    parts: [{ ...part, staves: [{ ...staff, measures: often(measure) }] }],
  }
  const from = performance.now()
  assert.equal(performScore(long).pedals.length, 80_000)
  // Each note was looked for among all the pedals, for half a minute in all.
  assert.ok(performance.now() - from < 8000)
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

test('a third ending in which the next repeat starts is a third pass', () => {
  let score = wholeNotes('C', 'D', 'E', 'F')
  score = setMeasureMeta(score, 1, { ending: [1], repeatEnd: true })
  score = setMeasureMeta(score, 2, { ending: [2], repeatEnd: true })
  score = setMeasureMeta(score, 3, {
    ending: [3],
    repeatStart: true,
    repeatEnd: true,
  })
  assert.deepEqual(order(score), [
    [0, 0],
    [1, 2],
    [0, 4],
    [2, 6],
    [0, 8],
    [3, 10],
    [3, 12],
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

function held(event: Event): Event {
  return { ...event, fermata: true }
}

const QUARTER_REST: Event = {
  duration: { base: 'quarter', dots: 0 },
  notes: [],
}

test('a fermata holds its note twice as long, and what follows waits', () => {
  const score = melody(2, [
    note('C', 'quarter'),
    note('D', 'quarter'),
    held(note('E', 'quarter')),
    note('F', 'quarter'),
    note('G', 'whole'),
  ])
  const performance = performScore(score)
  assert.deepEqual(heard(performance), [
    [60, 0, 0.5],
    [62, 0.5, 0.5],
    [64, 1, 1],
    [65, 2, 0.5],
    [67, 2.5, 2],
  ])
  assert.deepEqual(
    performance.measures.map((m) => [m.start, m.length]),
    [
      [0, 2.5],
      [2.5, 2],
    ],
  )
  assert.equal(performance.length, 4.5)
})

test('a fermata on a rest holds the silence', () => {
  const score = melody(1, [
    note('C', 'quarter'),
    held(QUARTER_REST),
    note('E', 'half'),
  ])
  assert.deepEqual(heard(performScore(score)), [
    [60, 0, 0.5],
    [64, 1.5, 1],
  ])
})

test('a fermata holds until the next note of any voice, and both voices go on together', () => {
  const upper = melody(1, [held(note('G', 'half')), note('A', 'half')])
  const second = { part: 0, staff: 0, measure: 0, voice: 1, tick: 0 }
  const { score } = writeEvents(upper, second, [
    note('C', 'quarter'),
    note('D', 'quarter'),
    note('E', 'half'),
  ])
  // Only the first quarter is held: the half note sounds on through the
  // second, and both voices reach the third beat at a second and a half.
  assert.deepEqual(heard(performScore(score)), [
    [67, 0, 1.5],
    [60, 0, 1],
    [62, 1, 0.5],
    [69, 1.5, 1],
    [64, 1.5, 1],
  ])
})

test('a fermata in one hand of a piano holds the other hand with it', () => {
  const piano = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 2, beatType: 4 },
    measures: 2,
  })
  const right = { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }
  let { score } = writeEvents(piano, right, [
    note('E', 'quarter'),
    note('F', 'quarter'),
    note('G', 'half'),
  ])
  score = writeEvents(score, { ...right, staff: 1 }, [
    note('C', 'quarter'),
    held(note('D', 'quarter')),
    note('E', 'half'),
  ]).score
  assert.deepEqual(heard(performScore(score)), [
    [64, 0, 0.5],
    [60, 0, 0.5],
    [65, 0.5, 1],
    [62, 0.5, 1],
    [67, 1.5, 1],
    [64, 1.5, 1],
  ])
})

test('fermatas at the same time in two voices hold it once', () => {
  const upper = melody(1, [held(note('G', 'whole'))])
  const second = { part: 0, staff: 0, measure: 0, voice: 1, tick: 0 }
  const { score } = writeEvents(upper, second, [held(note('C', 'whole'))])
  assert.deepEqual(heard(performScore(score)), [
    [67, 0, 4],
    [60, 0, 4],
  ])
})

test('half speed doubles a held note as it does every other', () => {
  const score = melody(1, [held(note('C', 'half')), note('D', 'half')])
  assert.deepEqual(heard(performScore(score, 0.5)), [
    [60, 0, 4],
    [62, 4, 2],
  ])
})

test('an event after a fermata is found at the time it is played, and the time in its measure', () => {
  const score = melody(1, [
    held(note('C', 'quarter')),
    note('D', 'quarter'),
    note('E', 'half'),
  ])
  const performance = performScore(score)
  const [measure] = performance.measures
  assert.ok(measure)
  assert.equal(timeOfEvent(score, performance, { ...FIRST, event: 2 }), 1.5)
  // Ticks into the measure, of 6,720 to a quarter: half way through the
  // held quarter, at its end, and a quarter of a second after it.
  assert.equal(ticksPlayed(measure, 0.5), 3360)
  assert.equal(ticksPlayed(measure, 1), 6720)
  assert.equal(ticksPlayed(measure, 1.25), 10080)
})

// A piano's two hands written from the start, in four-four.
function piano(measures: number, right: Event[], left: Event[]): Score {
  const score = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures,
  })
  const start = { part: 0, measure: 0, voice: 0, tick: 0 }
  const upper = writeEvents(score, { ...start, staff: 0 }, right).score
  return writeEvents(upper, { ...start, staff: 1 }, left).score
}

// Each note as [MIDI note, start, how long its key is down, how long it
// sounds], the last undefined where the pedal does not hold it.
function sounding(performance: Performance): (number | undefined)[][] {
  return performance.notes.map((n) => [n.midi, n.start, n.length, n.sounds])
}

test('the pedal holds every note of both hands until it lifts, and a retake lets go and catches again', () => {
  const score = piano(
    1,
    [
      note('C', 'quarter'),
      note('D', 'quarter'),
      note('E', 'quarter'),
      note('F', 'quarter'),
    ],
    [
      { ...note('G', 'half'), pedalStart: true, pedalEnd: true },
      { ...note('A', 'half'), pedalStart: true, pedalEnd: true },
    ],
  )
  const performance = performScore(score)
  assert.deepEqual(performance.pedals, [
    { part: 0, down: 0, up: 1 },
    { part: 0, down: 1, up: 2 },
  ])
  // The C is let go at half a second and sounds on until the pedal lifts
  // at one second. The D and the G end as it lifts, so nothing holds them:
  // the pedal that goes down then is too late for them.
  assert.deepEqual(sounding(performance), [
    [60, 0, 0.5, 1],
    [67, 0, 1, undefined],
    [62, 0.5, 0.5, undefined],
    [64, 1, 0.5, 1],
    [69, 1, 1, undefined],
    [65, 1.5, 0.5, undefined],
  ])
})

test('a key struck again under the pedal ends the note it held, so no key sounds twice', () => {
  const held = piano(
    1,
    [
      note('C', 'quarter'),
      note('D', 'quarter'),
      note('C', 'quarter'),
      note('D', 'quarter'),
    ],
    [{ ...note('G', 'whole'), pedalStart: true, pedalEnd: true }],
  )
  assert.deepEqual(sounding(performScore(held)), [
    [60, 0, 0.5, 1],
    [67, 0, 2, undefined],
    [62, 0.5, 0.5, 1],
    [60, 1, 0.5, 1],
    [62, 1.5, 0.5, undefined],
  ])
})

test('a pedal with no end written lifts where the playing turns back, and at the end', () => {
  // An edit never leaves a pedal without its end, but a file may.
  const score = structuredClone(
    setMeasureMeta(piano(2, [note('C', 'quarter'), note('D', 'half')], []), 0, {
      repeatEnd: true,
    }),
  )
  eventAt(score, FIRST).pedalStart = true
  assert.deepEqual(performScore(score).pedals, [
    { part: 0, down: 0, up: 2 },
    { part: 0, down: 2, up: 6 },
  ])
})

// Each note as [MIDI note, how hard it is struck].
function struck(performance: Performance): (number | undefined)[][] {
  return performance.notes.map((n) => [n.midi, n.velocity])
}

test('a hairpin moves the loudness evenly from the dynamic before it to the one after', () => {
  const score = melody(2, [
    { ...note('C', 'quarter'), dynamic: 'p', hairpinStart: 'crescendo' },
    note('D', 'quarter'),
    note('E', 'quarter'),
    { ...note('F', 'quarter'), hairpinEnd: true },
    { ...note('G', 'whole'), dynamic: 'f' },
  ])
  // From piano, 49, to forte, 96, over four quarters, each rounded down:
  // these are the numbers in MuseScore's MIDI file of the same measure.
  assert.deepEqual(struck(performScore(score)), [
    [60, 49],
    [62, 60],
    [64, 72],
    [65, 84],
    [67, 96],
  ])
})

test('a hairpin with no dynamic after it moves the loudness by one step of dynamic, and it stays there', () => {
  const score = melody(2, [
    { ...note('C', 'quarter'), hairpinStart: 'diminuendo' },
    note('D', 'quarter'),
    note('E', 'quarter'),
    { ...note('F', 'quarter'), hairpinEnd: true },
    note('G', 'whole'),
  ])
  // From mezzo forte, 80, which music with no dynamic is played at, to
  // mezzo piano, 64.
  assert.deepEqual(struck(performScore(score)), [
    [60, 80],
    [62, 76],
    [64, 72],
    [65, 68],
    [67, 64],
  ])
})

test('a dynamic inside a hairpin is led to, and the hairpin goes on from it', () => {
  const score = melody(2, [
    { ...note('C', 'quarter'), dynamic: 'p', hairpinStart: 'crescendo' },
    note('D', 'quarter'),
    { ...note('E', 'quarter'), dynamic: 'mf' },
    { ...note('F', 'quarter'), hairpinEnd: true },
    { ...note('G', 'whole'), dynamic: 'f' },
  ])
  // From piano, 49, to mezzo forte, 80, and on from there to forte, 96.
  assert.deepEqual(struck(performScore(score)), [
    [60, 49],
    [62, 64],
    [64, 80],
    [65, 88],
    [67, 96],
  ])
})

test('a hairpin whose last note has a dynamic has got there with it, and goes no further', () => {
  const score = melody(2, [
    { ...note('C', 'half'), dynamic: 'p', hairpinStart: 'crescendo' },
    note('D', 'half'),
    { ...note('E', 'half'), dynamic: 'f', hairpinEnd: true },
    note('F', 'half'),
  ])
  assert.deepEqual(struck(performScore(score)), [
    [60, 49],
    [62, 72],
    [64, 96],
    [65, 96],
  ])
})

test('a dynamic the wrong way for its hairpin is played after it, not led to', () => {
  const score = melody(2, [
    { ...note('C', 'half'), dynamic: 'f', hairpinStart: 'crescendo' },
    { ...note('D', 'half'), hairpinEnd: true },
    { ...note('E', 'whole'), dynamic: 'p' },
  ])
  assert.deepEqual(struck(performScore(score)), [
    [60, 96],
    [62, 104],
    [64, 49],
  ])
})

test('notes before any dynamic or hairpin say nothing of how hard they are struck', () => {
  const score = melody(1, [
    note('C', 'half'),
    { ...note('D', 'half'), dynamic: 'pp' },
  ])
  assert.deepEqual(struck(performScore(score)), [
    [60, undefined],
    [62, 33],
  ])
})

// Each note as [MIDI note, start, length], to a thousandth of a second.
function heardRounded(performance: Performance): number[][] {
  const rounded = (seconds: number) => Math.round(seconds * 1000) / 1000
  return performance.notes.map((n) => [
    n.midi,
    rounded(n.start),
    rounded(n.length),
  ])
}

function withMarks(score: Score, marks: Partial<MeasureMeta>[]): Score {
  return marks.reduce(
    (marked, mark, measure) => setMeasureMeta(marked, measure, mark),
    score,
  )
}

test('a tempo word alone plays at its usual number, and a number with it wins', () => {
  const score = withMarks(wholeNotes('C', 'D', 'E'), [
    { tempoWords: 'Allegro' },
    { tempoWords: 'Andante', tempo: 72 },
    { tempoWords: 'Lento' },
  ])
  assert.deepEqual(
    [0, 1, 2].map((measure) => tempoAt(score, measure)),
    [144, 72, 52.5],
  )
  // A whole note lasts 240 seconds divided by the tempo.
  assert.deepEqual(heardRounded(performScore(score)), [
    [60, 0, 1.667],
    [62, 1.667, 3.333],
    [64, 5, 4.571],
  ])
})

test('a rit. slows to three quarters of the tempo by the next tempo mark, and a tempo returns', () => {
  const score = withMarks(wholeNotes('C', 'D', 'E', 'F'), [
    {},
    { tempoWords: 'rit.' },
    { tempoWords: 'a tempo' },
  ])
  const performance = performScore(score)
  // The measure under the rit. is played in eight steps of an eighth note,
  // at 120, 116.25, 112.5, 108.75, 105, 101.25, 97.5, and 93.75.
  assert.deepEqual(performance.measures[1]?.steps, [
    { from: 3360, tempo: 116.25 },
    { from: 6720, tempo: 112.5 },
    { from: 10080, tempo: 108.75 },
    { from: 13440, tempo: 105 },
    { from: 16800, tempo: 101.25 },
    { from: 20160, tempo: 97.5 },
    { from: 23520, tempo: 93.75 },
  ])
  assert.deepEqual(heardRounded(performance), [
    [60, 0, 2],
    [62, 2, 2.26],
    [64, 4.26, 2],
    [65, 6.26, 2],
  ])
})

test('an accel. with nothing after it ends a third faster and the music stays there', () => {
  const score = withMarks(wholeNotes('C', 'D', 'E'), [
    { tempo: 60 },
    { tempoWords: 'accel.' },
  ])
  const performance = performScore(score)
  // Two measures in eight steps of a quarter note, from 60 toward 79.8:
  // 60, 62.475, 64.95, and 67.425 in the first, then 69.9, 72.375, 74.85,
  // and 77.325.
  assert.deepEqual(
    performance.measures.map((m) => Math.round(m.tempo * 1000) / 1000),
    [60, 60, 69.9],
  )
  assert.deepEqual(heardRounded(performance), [
    [60, 0, 4],
    [62, 4, 3.774],
    [64, 7.774, 3.265],
  ])
})

// The tempo each measure starts at, in a score of whole notes.
function tempos(marks: Partial<MeasureMeta>[]): number[] {
  const steps = marks.map(() => 'C' as const)
  const score = withMarks(wholeNotes(...steps), marks)
  return marks.map((_, measure) => Math.round(tempoAt(score, measure)))
}

test('a rit. is over where the music comes to a close, and what follows is at the tempo before it', () => {
  const rit = [{}, { tempoWords: 'rit.' }]
  assert.deepEqual(tempos([...rit, { fine: true }, {}]), [120, 120, 105, 120])
  assert.deepEqual(
    tempos([...rit, { repeatEnd: true }, {}]),
    [120, 120, 105, 120],
  )
  assert.deepEqual(
    tempos([...rit, {}, { repeatStart: true }]),
    [120, 120, 105, 120],
  )
  assert.deepEqual(tempos([...rit, {}, { coda: true }]), [120, 120, 105, 120])
  assert.deepEqual(
    tempos([{ segno: true }, ...rit, { jump: 'ds' }, {}]),
    [120, 120, 120, 105, 120],
  )
  // Before a new key stands a double barline.
  const score = withMarks(wholeNotes('C', 'D', 'E', 'F'), rit)
  assert.equal(tempoAt(setKey(score, 3, { fifths: 2, mode: 'major' }), 3), 120)
  // A plain barline ends nothing.
  assert.deepEqual(tempos([...rit, {}, {}]), [120, 120, 110, 100])
})

test('a repeat with a rit. in its last measure slows there each time and nowhere else', () => {
  const score = withMarks(wholeNotes('C', 'D', 'E', 'F'), [
    {},
    { tempoWords: 'rit.', repeatEnd: true },
  ])
  assert.deepEqual(
    performScore(score).measures.map((m) => [
      m.measure,
      m.tempo,
      m.steps?.length ?? 0,
    ]),
    [
      [0, 120, 0],
      [1, 120, 7],
      [0, 120, 0],
      [1, 120, 7],
      [2, 120, 0],
      [3, 120, 0],
    ],
  )
})

test('"Tempo I" goes back to the first tempo of the score, and other words end a rit. at the tempo before it', () => {
  for (const words of ['Tempo I', 'tempo primo', 'Tempo 1°']) {
    assert.deepEqual(
      tempos([
        { tempo: 100 },
        { tempo: 60 },
        { tempoWords: 'rit.' },
        { tempoWords: words },
      ]),
      [100, 60, 60, 100],
      words,
    )
  }
  assert.deepEqual(
    tempos([
      { tempo: 100 },
      { tempoWords: 'rit.' },
      { tempoWords: 'Moderately' },
    ]),
    [100, 100, 100],
  )
})

test('a number and a "rit." over one measure slow from that number', () => {
  assert.deepEqual(
    tempos([{ tempo: 160, tempoWords: 'rit.' }, { tempoWords: 'a tempo' }, {}]),
    [160, 160, 160],
  )
  const score = withMarks(wholeNotes('C', 'D'), [
    { tempo: 160, tempoWords: 'rit.' },
  ])
  assert.equal(Math.round(tempoAt(score, 1)), 140)
})

test('a rit. is understood however it is written, and words that give no speed are not', () => {
  // Three quarters of the tempo by the end of two measures is 105 of 120
  // after the first, 1.33 times is 139.8, and one and a half times is 150.
  const after = (tempoWords: string) => tempos([{ tempoWords }, {}])[1]
  for (const words of [
    ...['rit.', 'riten.', 'ritenuto', 'poco rit.', 'molto rit.'],
    ...['rit. poco a poco', 'rall.', 'poco rallentando', 'allarg.'],
  ]) {
    assert.equal(after(words), 105, words)
  }
  assert.equal(after('accelerando poco a poco'), 140)
  assert.equal(after('stringendo'), 150)
  for (const words of [
    ...['Moderately', 'Slowly', 'Lively', 'Gravely', 'Con moto'],
    ...['senza rit.', 'Tempo di minuetto', 'Spirited'],
  ]) {
    assert.deepEqual(tempos([{ tempoWords: words }, {}]), [120, 120], words)
  }
})

test('a moment inside a rit. is found in its measure, and the measure in the time', () => {
  const score = withMarks(wholeNotes('C', 'D'), [{ tempoWords: 'rit.' }])
  const [first] = performScore(score).measures
  assert.ok(first)
  // Two measures slow in eight steps of a quarter note. A quarter at 120,
  // one at 116.25, and half of one at 112.5 are two and a half quarters.
  const seconds = 0.5 + 60 / 116.25 + 30 / 112.5
  assert.equal(Math.round(ticksPlayed(first, seconds)), 16800)
})

test('D.C. al Fine goes back to the start and stops at Fine', () => {
  const score = withMarks(wholeNotes('C', 'D', 'E', 'F'), [
    {},
    { fine: true },
    {},
    { jump: 'dcAlFine' },
  ])
  assert.equal(jumpProblem(score.measures), undefined)
  assert.deepEqual(order(score), [
    [0, 0],
    [1, 2],
    [2, 4],
    [3, 6],
    [0, 8],
    [1, 10],
  ])
})

test('D.S. al Coda goes back to the segno, on to To Coda, and then to the coda', () => {
  const score = withMarks(wholeNotes('C', 'D', 'E', 'F', 'G', 'A'), [
    {},
    { segno: true },
    { toCoda: true },
    { jump: 'dsAlCoda' },
    { coda: true },
  ])
  assert.equal(jumpProblem(score.measures), undefined)
  assert.deepEqual(order(score), [
    [0, 0],
    [1, 2],
    [2, 4],
    [3, 6],
    [1, 8],
    [2, 10],
    [4, 12],
    [5, 14],
  ])
})

test('a plain D.C. or D.S. stops at a Fine it plays again, and goes to the end past one it does not', () => {
  const numbers = (marks: Partial<MeasureMeta>[]) =>
    order(withMarks(wholeNotes('C', 'D', 'E', 'F'), marks)).map(
      ([measure = 0]) => measure + 1,
    )
  assert.deepEqual(
    numbers([{}, { fine: true }, {}, { jump: 'dc' }]),
    [1, 2, 3, 4, 1, 2],
  )
  assert.deepEqual(
    numbers([{}, { segno: true }, { fine: true }, { jump: 'ds' }]),
    [1, 2, 3, 4, 2, 3],
  )
  assert.deepEqual(
    numbers([{}, {}, { jump: 'dc' }, { fine: true }]),
    [1, 2, 3, 1, 2, 3, 4],
  )
})

test('after a D.C. a repeat is not taken again, and only its last ending is played', () => {
  const score = withMarks(wholeNotes('C', 'D', 'E', 'F'), [
    {},
    { ending: [1], repeatEnd: true },
    { ending: [2] },
    { jump: 'dc' },
  ])
  assert.deepEqual(order(score), [
    [0, 0],
    [1, 2],
    [0, 4],
    [2, 6],
    [3, 8],
    [0, 10],
    [2, 12],
    [3, 14],
  ])
})

test('a D.S. inside a repeat is taken on the last pass, and the coda takes its own repeats', () => {
  const score = withMarks(wholeNotes('C', 'D', 'E', 'F', 'G'), [
    { segno: true, toCoda: true },
    { jump: 'dsAlCoda', repeatEnd: true },
    { coda: true },
    { repeatEnd: true },
  ])
  assert.deepEqual(
    order(score).map(([measure]) => measure),
    [0, 1, 0, 1, 0, 2, 3, 2, 3, 4],
  )
})

test('a score whose jumps cannot be followed plays straight through and says why', () => {
  const broken: [Partial<MeasureMeta>[], string][] = [
    [[{}, {}, {}, { jump: 'ds' }], 'the D.S. has no segno before it.'],
    [
      [{}, { toCoda: true }, {}, { jump: 'dcAlCoda' }],
      'the To Coda has no coda sign after it.',
    ],
    [[{}, {}, {}, { jump: 'dcAlFine' }], 'there is no Fine to play back to.'],
    [
      [{ coda: true }, {}, {}, { jump: 'dsAlCoda', segno: true }],
      'there is no To Coda to play back to.',
    ],
    [
      [{}, { jump: 'dc' }, {}, { jump: 'dc' }],
      'there is more than one D.C. or D.S.',
    ],
    [
      [{ segno: true }, { segno: true }, {}, { jump: 'ds' }],
      'there is more than one segno.',
    ],
    [
      [
        {},
        { ending: [1], repeatEnd: true, fine: true },
        { ending: [2] },
        { jump: 'dcAlFine' },
      ],
      'the Fine is under an ending the jump skips.',
    ],
    [
      [
        {},
        { ending: [1], repeatEnd: true, toCoda: true },
        { ending: [2], jump: 'dcAlCoda' },
        { coda: true },
      ],
      'the To Coda is under an ending the jump skips.',
    ],
    [
      [
        {},
        { ending: [1], repeatEnd: true, segno: true },
        { ending: [2] },
        { jump: 'ds' },
      ],
      'the segno is under an ending the jump skips.',
    ],
  ]
  for (const [marks, why] of broken) {
    const score = withMarks(wholeNotes('C', 'D', 'E', 'F'), marks)
    assert.equal(jumpProblem(score.measures), why)
    const hasRepeat = marks.some(({ repeatEnd }) => repeatEnd)
    assert.deepEqual(
      order(score).map(([measure]) => measure),
      hasRepeat ? [0, 1, 0, 2, 3] : [0, 1, 2, 3],
    )
  }
})

const JUMPS = [
  'dc',
  'dcAlCoda',
  'dcAlFine',
  'ds',
  'dsAlCoda',
  'dsAlFine',
] as const

test('playing always ends, with every jump followed, whatever the marks', () => {
  // Six measures with repeats and endings anywhere, one jump, and each sign
  // on one of them or on none.
  const plain = wholeNotes('C', 'D', 'E', 'F', 'G', 'A')
  let longest = 0
  const followed = new Set<string>()
  for (let seed = 0; seed < 20_000; seed += 1) {
    const pick = numbersFrom(seed * 7919)
    const marks = Array.from({ length: 6 }, () => {
      const mark: Partial<MeasureMeta> = {}
      if (pick(5) === 0) mark.repeatStart = true
      if (pick(4) === 0) mark.repeatEnd = true
      const ending = [[1], [2], undefined, undefined][pick(4)]
      if (ending) mark.ending = ending
      return mark
    })
    for (const sign of ['segno', 'coda', 'toCoda', 'fine'] as const) {
      const mark = marks[pick(8)]
      if (mark) mark[sign] = true
    }
    const jump = JUMPS[pick(JUMPS.length)]
    Object.assign(marks[pick(6)] ?? {}, { jump })
    const score = withMarks(plain, marks)
    if (jump && !jumpProblem(score.measures)) followed.add(jump)
    longest = Math.max(longest, performScore(score).measures.length)
  }
  assert.deepEqual([...followed].toSorted(), [...JUMPS])
  // Two passes through all six, once more after the jump, and the coda's
  // own two passes.
  assert.ok(longest <= 30, `${longest} measures were played`)
})

test('a score plays the same with octave lines over its notes as without them', () => {
  const right = ['C', 'D', 'E', 'F'].map((step) =>
    note(step as Step, 'quarter'),
  )
  const score = piano(2, [...right, ...right], [...right, ...right])
  const stretch = (ticks: number) => ({
    from: { measure: 0, tick: 6720 },
    to: { measure: 1, tick: ticks },
  })
  let lined = toggleOctaveLine(
    score,
    { part: 0, staff: 0 },
    stretch(13440),
    '8va',
  )
  lined = toggleOctaveLine(lined, { part: 0, staff: 1 }, stretch(6720), '15mb')
  assert.deepEqual(performScore(lined), performScore(score))
})

// A quarter note with small notes before it.
function graced(step: Step, grace: Event['grace'], dots: 0 | 1 = 0): Event {
  return {
    ...note(step, 'quarter'),
    duration: { base: 'quarter', dots },
    grace,
  }
}

test('an acciaccatura is played before the beat, a 32nd for each small note', () => {
  const score = melody(1, [
    note('C', 'quarter'),
    graced('E', {
      pitches: [{ step: 'D', alter: 0, octave: 4 }],
      slashed: true,
    }),
    graced('G', {
      pitches: [
        { step: 'E', alter: 0, octave: 4 },
        { step: 'F', alter: 1, octave: 4 },
      ],
      slashed: true,
    }),
  ])
  assert.deepEqual(heard(performScore(score)), [
    [60, 0, 0.5],
    [62, 0.4375, 0.0625],
    [64, 0.5, 0.5],
    [64, 0.875, 0.0625],
    [66, 0.9375, 0.0625],
    [67, 1, 0.5],
  ])
})

test('an acciaccatura before the first note of the score takes its time from that note', () => {
  const score = melody(1, [
    graced('E', {
      pitches: [{ step: 'D', alter: 0, octave: 4 }],
      slashed: true,
    }),
  ])
  assert.deepEqual(heard(performScore(score)).slice(0, 2), [
    [62, 0, 0.0625],
    [64, 0.0625, 0.4375],
  ])
})

test('an appoggiatura takes half of its note on the beat, and two thirds of a dotted one', () => {
  const small = { pitches: [{ step: 'D', alter: 0, octave: 4 } as const] }
  const score = melody(1, [graced('C', small), graced('C', small, 1)])
  assert.deepEqual(heard(performScore(score)), [
    [62, 0, 0.25],
    [60, 0.25, 0.25],
    [62, 0.5, 0.5],
    [60, 1, 0.25],
  ])
})

test('several small notes with no stroke are played quickly on the beat', () => {
  const score = melody(1, [
    graced('G', {
      pitches: [
        { step: 'E', alter: 0, octave: 4 },
        { step: 'F', alter: 0, octave: 4 },
      ],
    }),
  ])
  assert.deepEqual(heard(performScore(score)), [
    [64, 0, 0.0625],
    [65, 0.0625, 0.0625],
    [67, 0.125, 0.375],
  ])
})

// A note of the first octave with an ornament over it.
function ornamented(
  step: Step,
  base: DurationBase,
  ornament: Event['ornament'],
): Event {
  return { ...note(step, base), ornament }
}

test('a trill goes between its note and the note above for as long as the note lasts, and ends on its note', () => {
  const score = melody(1, [ornamented('E', 'half', { kind: 'trill' })])
  assert.deepEqual(heard(performScore(score)), [
    [64, 0, 0.125],
    [65, 0.125, 0.125],
    [64, 0.25, 0.125],
    [65, 0.375, 0.125],
    [64, 0.5, 0.125],
    [65, 0.625, 0.125],
    [64, 0.75, 0.25],
  ])
})

test('a mordent goes to the note below, an inverted mordent to the note above, and the turns through both', () => {
  const score = melody(1, [
    ornamented('E', 'quarter', { kind: 'mordent' }),
    ornamented('E', 'quarter', { kind: 'invertedMordent' }),
    ornamented('E', 'quarter', { kind: 'turn' }),
    ornamented('E', 'quarter', { kind: 'invertedTurn' }),
  ])
  assert.deepEqual(heard(performScore(score)), [
    [64, 0, 0.125],
    [62, 0.125, 0.125],
    [64, 0.25, 0.25],
    [64, 0.5, 0.125],
    [65, 0.625, 0.125],
    [64, 0.75, 0.25],
    [65, 1, 0.125],
    [64, 1.125, 0.125],
    [62, 1.25, 0.125],
    [64, 1.375, 0.125],
    [62, 1.5, 0.125],
    [64, 1.625, 0.125],
    [65, 1.75, 0.125],
    [64, 1.875, 0.125],
  ])
})

test('the notes of an ornament are sixteenths at 120, thirty-seconds at 60, and sixty-fourths at 40', () => {
  const lengths = (tempo: number) => {
    const score = setMeasureMeta(
      melody(1, [ornamented('E', 'half', { kind: 'mordent' })]),
      0,
      { tempo },
    )
    return heardRounded(performScore(score)).map(([, , length]) => length)
  }
  assert.deepEqual(lengths(120), [0.125, 0.125, 0.75])
  assert.deepEqual(lengths(60), [0.125, 0.125, 1.75])
  assert.deepEqual(lengths(40), [0.094, 0.094, 2.813])
})

test('a score played at half speed has the same ornament notes, twice as long', () => {
  const score = melody(1, [ornamented('E', 'quarter', { kind: 'mordent' })])
  assert.deepEqual(heard(performScore(score, 0.5)), [
    [64, 0, 0.25],
    [62, 0.25, 0.25],
    [64, 0.5, 0.5],
  ])
})

test('the note an ornament goes to is as the key has it, or as the accidental over the sign says', () => {
  const figures = (score: Score) =>
    heard(performScore(score)).map(([midi]) => midi)
  const inG = setKey(
    melody(1, [ornamented('E', 'quarter', { kind: 'invertedMordent' })]),
    0,
    { fifths: 1, mode: 'major' },
  )
  assert.deepEqual(figures(inG), [64, 66, 64])
  const signed = melody(1, [
    ornamented('E', 'quarter', { kind: 'turn', alter: 1 }),
    ornamented('E', 'quarter', { kind: 'mordent', alter: 1 }),
  ])
  assert.deepEqual(figures(signed), [66, 64, 62, 64, 64, 63, 64])
})

test('a sharp earlier in the measure is the sharp of the note an ornament goes to, and in the next measure it is not', () => {
  const sharp: Event = {
    duration: { base: 'half', dots: 0 },
    notes: [{ step: 'F', alter: 1, octave: 4 }],
  }
  const score = melody(2, [
    sharp,
    ornamented('E', 'half', { kind: 'invertedMordent' }),
    ornamented('E', 'whole', { kind: 'invertedMordent' }),
  ])
  assert.deepEqual(
    heard(performScore(score)).map(([midi]) => midi),
    [66, 64, 66, 64, 64, 65, 64],
  )
})

test('an ornament is on the top note of a chord, lasts through a tie, and a note too short for it is played plain', () => {
  const chord: Event = {
    duration: { base: 'quarter', dots: 0 },
    notes: [
      { step: 'C', alter: 0, octave: 4 },
      { step: 'E', alter: 0, octave: 4 },
    ],
    ornament: { kind: 'mordent' },
  }
  assert.deepEqual(heard(performScore(melody(1, [chord]))), [
    [60, 0, 0.5],
    [64, 0, 0.125],
    [62, 0.125, 0.125],
    [64, 0.25, 0.25],
  ])
  const tied = melody(1, [
    { ...note('E', 'half', true), ornament: { kind: 'trill' } },
    note('E', 'half'),
  ])
  const trilled = heard(performScore(tied))
  assert.equal(trilled.length, 15)
  assert.deepEqual(trilled.at(-1), [64, 1.75, 0.25])
  const short = melody(1, [ornamented('E', '64th', { kind: 'turn' })])
  assert.deepEqual(heard(performScore(short)), [[64, 0, 0.03125]])
})

function chordOf(steps: Step[], base: DurationBase): Event {
  return {
    duration: { base, dots: 0 },
    notes: steps.map((step) => ({ step, alter: 0, octave: 4 })),
  }
}

test('a spread chord’s notes come a fifteenth of a second apart, from the lowest, or under an arrow down from the highest, and end together', () => {
  const score = melody(1, [
    { ...chordOf(['C', 'E', 'G'], 'half'), arpeggio: 'up' },
    { ...chordOf(['C', 'E', 'G'], 'half'), arpeggio: 'down' },
  ])
  assert.deepEqual(heardRounded(performScore(score)), [
    [60, 0, 1],
    [64, 0.067, 0.933],
    [67, 0.133, 0.867],
    [67, 1, 1],
    [64, 1.067, 0.933],
    [60, 1.133, 0.867],
  ])
})

test('the notes of a spread chord too short for that take half of its length between them', () => {
  const score = melody(1, [
    { ...chordOf(['C', 'E', 'G'], '16th'), arpeggio: 'up' },
  ])
  assert.deepEqual(heard(performScore(score)), [
    [60, 0, 0.125],
    [64, 0.03125, 0.09375],
    [67, 0.0625, 0.0625],
  ])
})

test('a spread chord after an appoggiatura is spread over the time that is left to it, and ends together', () => {
  const small = { pitches: [{ step: 'D', alter: 0, octave: 5 } as const] }
  const score = melody(1, [
    {
      ...chordOf(['C', 'E', 'G'], 'eighth'),
      duration: { base: 'eighth', dots: 1 },
      grace: small,
      arpeggio: 'up',
    },
    { ...chordOf(['C', 'E', 'G'], '16th'), grace: small, arpeggio: 'down' },
  ])
  assert.deepEqual(heardRounded(performScore(score)), [
    [74, 0, 0.25],
    [60, 0.25, 0.125],
    [64, 0.281, 0.094],
    [67, 0.313, 0.063],
    [74, 0.375, 0.063],
    [67, 0.438, 0.063],
    [64, 0.453, 0.047],
    [60, 0.469, 0.031],
  ])
})

test('a tremolo strikes its note again and again, in notes a beam shorter for each stroke', () => {
  const score = melody(1, [
    { ...note('E', 'quarter'), tremolo: 1 },
    { ...note('F', 'eighth'), tremolo: 1 },
    { ...note('G', 'eighth'), tremolo: 2 },
  ])
  assert.deepEqual(heard(performScore(score)), [
    [64, 0, 0.25],
    [64, 0.25, 0.25],
    [65, 0.5, 0.125],
    [65, 0.625, 0.125],
    [67, 0.75, 0.0625],
    [67, 0.8125, 0.0625],
    [67, 0.875, 0.0625],
    [67, 0.9375, 0.0625],
  ])
})

test('a tremolo on a tied note is struck through all of its length', () => {
  const score = melody(1, [
    { ...note('E', 'quarter', true), tremolo: 1 },
    { ...note('E', 'quarter'), tremolo: 1 },
  ])
  assert.deepEqual(heard(performScore(score)), [
    [64, 0, 0.25],
    [64, 0.25, 0.25],
    [64, 0.5, 0.25],
    [64, 0.75, 0.25],
  ])
})

test('a tremolo between two notes plays the two in turn through the time of both, and one with no second note of its length plays nothing', () => {
  const between = melody(1, [
    { ...note('C', 'quarter'), tremoloToNext: 2 },
    note('E', 'quarter'),
  ])
  assert.deepEqual(heard(performScore(between)), [
    [60, 0, 0.125],
    [64, 0.125, 0.125],
    [60, 0.25, 0.125],
    [64, 0.375, 0.125],
    [60, 0.5, 0.125],
    [64, 0.625, 0.125],
    [60, 0.75, 0.125],
    [64, 0.875, 0.125],
  ])
  const loose = melody(1, [
    { ...note('C', 'quarter'), tremoloToNext: 2 },
    note('E', 'half'),
  ])
  assert.deepEqual(heard(performScore(loose)), [
    [60, 0, 0.5],
    [64, 0.5, 1],
  ])
})

test('a tremolo between two notes whose second is tied on ends on it, held through the tie', () => {
  const score = melody(2, [
    { ...note('C', 'half'), tremoloToNext: 1 },
    note('E', 'half', true),
    note('E', 'whole'),
  ])
  assert.deepEqual(heard(performScore(score)), [
    [60, 0, 0.25],
    [64, 0.25, 0.25],
    [60, 0.5, 0.25],
    [64, 0.75, 0.25],
    [60, 1, 0.25],
    [64, 1.25, 0.25],
    [60, 1.5, 0.25],
    [64, 1.75, 2.25],
  ])
})

test('a glissando holds its note for two thirds of its length, then plays each half step on the way to the next note, up or down', () => {
  const score = melody(1, [
    { ...note('C', 'quarter'), glissando: 'straight' },
    { ...note('E', 'quarter'), glissando: 'wavy' },
    note('C', 'half'),
  ])
  assert.deepEqual(heardRounded(performScore(score)), [
    [60, 0, 0.333],
    [61, 0.333, 0.056],
    [62, 0.389, 0.056],
    [63, 0.444, 0.056],
    [64, 0.5, 0.333],
    [63, 0.833, 0.056],
    [62, 0.889, 0.056],
    [61, 0.944, 0.056],
    [60, 1, 1],
  ])
})

test('a glissando is from the top note of a chord, and to a rest it plays nothing', () => {
  const score = melody(1, [
    { ...chordOf(['C', 'E'], 'quarter'), glissando: 'straight' },
    note('G', 'quarter'),
    { ...note('C', 'quarter'), glissando: 'straight' },
    { duration: { base: 'quarter', dots: 0 }, notes: [] },
  ])
  assert.deepEqual(heardRounded(performScore(score)), [
    [60, 0, 0.5],
    [64, 0, 0.333],
    [65, 0.333, 0.083],
    [66, 0.417, 0.083],
    [67, 0.5, 0.5],
    [60, 1, 0.5],
  ])
})

// A score of so many measures of quarter notes, each with these marks.
function markedThroughout(measures: number, marks: Partial<Event>): Score {
  const score = structuredClone(melody(measures, []))
  for (const measure of score.parts[0]?.staves[0]?.measures ?? []) {
    const events = (['C', 'D', 'E', 'F'] as const).map((step) => ({
      ...note(step, 'quarter'),
      ...marks,
    }))
    measure.voices = [{ events }]
  }
  return score
}

// The least time of the processor's that playing a score took in three
// tries, which other work on the machine adds little to.
function workToPlay(score: Score): number {
  const tries = Array.from({ length: 3 }, () => {
    const before = process.cpuUsage()
    performScore(score)
    return process.cpuUsage(before).user
  })
  return Math.min(...tries)
}

test('the work of playing a score grows with its length and not with its square, whatever marks are on every note', () => {
  for (const marks of [
    { ornament: { kind: 'trill' } },
    { dynamic: 'sfz' },
    { dynamic: 'fp' },
    { hairpinStart: 'crescendo', hairpinEnd: true, dynamic: 'p' },
  ] satisfies Partial<Event>[]) {
    const short = workToPlay(markedThroughout(400, marks))
    const long = workToPlay(markedThroughout(6400, marks))
    // Sixteen times the notes are sixteen times the work, or 256 times if
    // each note looks at all the others.
    const times = long / short
    assert.ok(times < 64, `${JSON.stringify(marks)}: ${times} times the work`)
  }
})

test('ppp and fff are as soft and as loud as MuseScore plays them', () => {
  const score = melody(1, [
    { ...note('C', 'half'), dynamic: 'ppp' },
    { ...note('D', 'half'), dynamic: 'fff' },
  ])
  assert.deepEqual(struck(performScore(score)), [
    [60, 16],
    [62, 126],
  ])
})

test('fp strikes its note forte and leaves the music piano', () => {
  const score = melody(1, [
    { ...note('C', 'quarter'), dynamic: 'ff' },
    { ...note('D', 'quarter'), dynamic: 'fp' },
    note('E', 'quarter'),
    note('F', 'quarter'),
  ])
  assert.deepEqual(struck(performScore(score)), [
    [60, 112],
    [62, 96],
    [64, 49],
    [65, 49],
  ])
})

test('sf, sfz, fz, and rfz strike their note as hard as fortissimo, or a step harder where the music is that loud, and leave it as loud as it was', () => {
  const soft = melody(2, [
    { ...note('C', 'quarter'), dynamic: 'p' },
    { ...note('D', 'quarter'), dynamic: 'sf' },
    note('E', 'quarter'),
    { ...note('F', 'quarter'), dynamic: 'sfz' },
    { ...note('G', 'quarter'), dynamic: 'fz' },
    { ...note('A', 'quarter'), dynamic: 'rfz' },
    note('B', 'half'),
  ])
  assert.deepEqual(struck(performScore(soft)), [
    [60, 49],
    [62, 112],
    [64, 49],
    [65, 112],
    [67, 112],
    [69, 112],
    [71, 49],
  ])
  const loud = melody(1, [
    { ...note('C', 'quarter'), dynamic: 'ff' },
    { ...note('D', 'quarter'), dynamic: 'sf' },
    note('E', 'half'),
  ])
  assert.deepEqual(struck(performScore(loud)), [
    [60, 112],
    [62, 127],
    [64, 112],
  ])
  const unmarked = melody(1, [
    { ...note('C', 'half'), dynamic: 'sfz' },
    note('D', 'half'),
  ])
  assert.deepEqual(struck(performScore(unmarked)), [
    [60, 112],
    [62, undefined],
  ])
})

test('a piano’s note in parentheses is not struck, nor what it is tied to, and one that a struck note is tied to sounds on, while a guitar’s and a recorder’s sound as any other', () => {
  const quiet = (event: Event): Event => ({
    ...event,
    notes: event.notes.map((one) => ({ ...one, inParentheses: true })),
  })
  const [c, d] = [note('C', 'quarter'), note('D', 'quarter')]
  const heardOn = (instrument: Instrument) => {
    const events = [
      { ...c, notes: [...c.notes, ...quiet(note('G', 'quarter')).notes] },
      quiet(note('E', 'half', true)),
      note('E', 'quarter'),
      note('F', 'half', true),
      quiet(note('F', 'quarter')),
      d,
    ]
    return heard(performScore(melody(2, events, instrument)))
  }
  assert.deepEqual(heardOn('piano'), [
    [60, 0, 0.5],
    [65, 2, 1.5],
    [62, 3.5, 0.5],
  ])
  for (const instrument of ['guitar', 'recorder'] as const) {
    assert.deepEqual(heardOn(instrument), [
      [60, 0, 0.5],
      [67, 0, 0.5],
      [64, 0.5, 1.5],
      [65, 2, 1.5],
      [62, 3.5, 0.5],
    ])
  }
})

test('a note brought out of its chord is struck a step of dynamic harder than the others, whatever says how loud they are', () => {
  const [c, e] = [note('C', 'quarter'), note('E', 'quarter')]
  const chord: Event = {
    ...c,
    notes: [
      ...c.notes,
      ...e.notes.map((one) => ({ ...one, broughtOut: true })),
    ],
  }
  const score = melody(2, [
    chord,
    { ...chord, dynamic: 'p' },
    { ...chord, dynamic: 'fff' },
    { ...chord, dynamic: 'p', tremolo: 1 },
  ])
  assert.deepEqual(struck(performScore(score)), [
    [60, undefined],
    [64, 96],
    [60, 49],
    [64, 65],
    [60, 126],
    [64, 127],
    [60, 49],
    [64, 65],
    [60, 49],
    [64, 65],
  ])
})
