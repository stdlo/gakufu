import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  deleteMeasures,
  insertMeasures,
  newScore,
  odeToJoy,
  setClef,
  setKey,
  setMeasureMeta,
  setRecorderSize,
  setRecorderSystem,
  setTime,
  voiceAt,
  writeEvents,
  type Score,
} from '../src/index.ts'

function waltz(measures: number): Score {
  return newScore({
    id: 'test',
    title: 'Waltz',
    instrument: 'piano',
    key: { fifths: -1, mode: 'major' },
    time: { beats: 3, beatType: 4 },
    measures,
  })
}

// Two measures for a soprano recorder, whose first note sounds G5.
function recorderTune(): Score {
  const score = newScore({
    id: 'test',
    title: 'Tune',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  })
  return writeEvents(
    score,
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    [
      {
        duration: { base: 'quarter', dots: 0 },
        notes: [{ step: 'G', alter: 0, octave: 5 }],
      },
    ],
  ).score
}

test('a new piano score has two staves of rests that fill each measure', () => {
  const score = waltz(4)
  assert.equal(score.measures.length, 4)
  assert.deepEqual(
    score.parts[0]?.staves.map((staff) => staff.measures[0]?.clef),
    ['treble', 'bass'],
  )
  const rests = voiceAt(score, { part: 0, staff: 1, measure: 3, voice: 0 })
  assert.deepEqual(
    rests.events.map((event) => [event.duration.base, event.notes.length]),
    [
      ['half', 0],
      ['quarter', 0],
    ],
  )
})

test('inserted measures take the time and key of the measure before', () => {
  const changed = setTime(waltz(2), 1, { beats: 4, beatType: 4 })
  const score = insertMeasures(changed, 1, 2)
  assert.deepEqual(
    score.measures.map((meta) => meta.time.beats),
    [3, 3, 3, 4],
  )
  assert.equal(score.parts[0]?.staves[1]?.measures.length, 4)
})

test('deleting every measure leaves one empty measure', () => {
  const score = deleteMeasures(odeToJoy(), 0, 16)
  assert.equal(score.measures.length, 1)
  const left = voiceAt(score, { part: 0, staff: 0, measure: 0, voice: 0 })
  assert.deepEqual(
    left.events.map((event) => [event.duration.base, event.notes.length]),
    [['whole', 0]],
  )
})

test('a new key reaches to the next key change and no further', () => {
  const twoKeys = setKey(waltz(6), 4, { fifths: 2, mode: 'major' })
  const score = setKey(twoKeys, 1, { fifths: 3, mode: 'major' })
  assert.deepEqual(
    score.measures.map((meta) => meta.key.fifths),
    [-1, 3, 3, 3, 2, 2],
  )
})

test('a new clef reaches to the end of its staff and leaves the other', () => {
  const score = setClef(waltz(3), { part: 0, staff: 1, measure: 1 }, 'treble')
  assert.deepEqual(
    score.parts[0]?.staves[1]?.measures.map((measure) => measure.clef),
    ['bass', 'treble', 'treble'],
  )
  assert.deepEqual(
    score.parts[0]?.staves[0]?.measures.map((measure) => measure.clef),
    ['treble', 'treble', 'treble'],
  )
})

test('a new recorder score is for a soprano, on the clef an octave up', () => {
  const part = recorderTune().parts[0]
  assert.deepEqual(part?.recorder, { size: 'soprano', system: 'baroque' })
  assert.deepEqual(
    part?.staves[0]?.measures.map((measure) => measure.clef),
    ['treble8va', 'treble8va'],
  )
})

// The clef and the first note of a part's first measure.
function firstRead(score: Score | undefined) {
  const measure = score?.parts[0]?.staves[0]?.measures[0]
  const note = measure?.voices[0]?.events[0]?.notes[0]
  return [measure?.clef, `${note?.step}${note?.octave}`]
}

test('a part changed to the other recorder reads the same and sounds an octave away', () => {
  const alto = setRecorderSize(recorderTune(), 0, 'alto')
  assert.deepEqual(firstRead(alto), ['treble', 'G4'])
  assert.equal(alto?.parts[0]?.recorder?.size, 'alto')
  assert.ok(alto)
  const soprano = setRecorderSize(alto, 0, 'soprano')
  assert.deepEqual(soprano, recorderTune())
})

test('a soprano part under a plain treble clef is moved up to where it sounds', () => {
  const asImported = setClef(
    recorderTune(),
    { part: 0, staff: 0, measure: 0 },
    'treble',
  )
  const soprano = setRecorderSize(asImported, 0, 'soprano')
  assert.deepEqual(firstRead(soprano), ['treble8va', 'G6'])
  const alto = setRecorderSize(asImported, 0, 'alto')
  assert.deepEqual(firstRead(alto), ['treble', 'G5'])
})

test('a recorder part that changes clef along the way is not moved', () => {
  const mixed = setClef(
    recorderTune(),
    { part: 0, staff: 0, measure: 1 },
    'treble',
  )
  assert.equal(setRecorderSize(mixed, 0, 'alto'), undefined)
  const inBass = setClef(
    recorderTune(),
    { part: 0, staff: 0, measure: 0 },
    'bass',
  )
  assert.equal(setRecorderSize(inBass, 0, 'soprano'), undefined)
})

test('the recorder a part already has changes nothing', () => {
  const tune = recorderTune()
  assert.equal(setRecorderSize(tune, 0, 'soprano'), tune)
  assert.equal(setRecorderSystem(tune, 0, 'baroque'), tune)
})

test('a new fingering system moves no note, whatever the clef', () => {
  const plain = setClef(
    recorderTune(),
    { part: 0, staff: 0, measure: 0 },
    'treble',
  )
  for (const tune of [recorderTune(), plain]) {
    const german = setRecorderSystem(tune, 0, 'german')
    assert.deepEqual(german.parts[0]?.staves, tune.parts[0]?.staves)
    assert.deepEqual(german.parts[0]?.recorder, {
      size: 'soprano',
      system: 'german',
    })
  }
})

test('a repeat, an ending, and a tempo are set on a measure and removed', () => {
  const marked = setMeasureMeta(waltz(2), 1, {
    repeatEnd: true,
    ending: [1],
    tempo: 90,
  })
  assert.deepEqual(marked.measures[1], {
    time: { beats: 3, beatType: 4 },
    key: { fifths: -1, mode: 'major' },
    repeatEnd: true,
    ending: [1],
    tempo: 90,
  })
  const cleared = setMeasureMeta(marked, 1, {
    repeatEnd: false,
    ending: undefined,
  })
  assert.deepEqual(cleared.measures[1], {
    time: { beats: 3, beatType: 4 },
    key: { fifths: -1, mode: 'major' },
    tempo: 90,
  })
})

test('a new time signature refills empty measures and leaves notes alone', () => {
  const withNote = writeEvents(
    waltz(2),
    { part: 0, staff: 0, measure: 1, voice: 0, tick: 0 },
    [
      {
        duration: { base: 'half', dots: 0 },
        notes: [{ step: 'C', alter: 0, octave: 5 }],
      },
    ],
  ).score
  const score = setTime(withNote, 0, { beats: 4, beatType: 4 })
  const lengths = (measure: number) =>
    voiceAt(score, { part: 0, staff: 0, measure, voice: 0 }).events.map(
      (event) => event.duration.base,
    )
  assert.deepEqual(lengths(0), ['whole'])
  assert.deepEqual(lengths(1), ['half', 'quarter'])
})

test('deleting the measure that set the tempo keeps the tempo', () => {
  const score = deleteMeasures(odeToJoy(), 0, 1)
  assert.equal(score.measures[0]?.tempo, 108)
})
