import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  guitarStudy,
  handOf,
  newScore,
  odeToJoy,
  partAt,
  performScore,
  scoreFromFile,
  scoreToFile,
  setClef,
  setDynamic,
  setInstrument,
  setPickup,
  setRecorderSize,
  setRecorderSystem,
  setSound,
  setStaffCount,
  soundOf,
  STANDARD_GUITAR_TUNING,
  toggleFermata,
  writeEvents,
  type ImportedSound,
  type Instrument,
  type Score,
} from '../src/index.ts'

// Two measures in C for an instrument, whose first note is a quarter at
// the octave given.
function tune(instrument: Instrument, octave: number): Score {
  const score = newScore({
    id: 'test',
    title: 'Tune',
    instrument,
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
        notes: [{ step: 'G', alter: 0, octave }],
      },
    ],
  ).score
}

// Two measures for a soprano recorder, whose first note sounds G5.
function recorderTune(): Score {
  return tune('recorder', 5)
}

// The clef and the first note of a part's first measure.
function firstRead(score: Score | undefined) {
  const measure = score?.parts[0]?.staves[0]?.measures[0]
  const note = measure?.voices[0]?.events[0]?.notes[0]
  return [measure?.clef, `${note?.step}${note?.octave}`]
}

// A score an instrument change gave, which a test expects not refused.
function changed(score: Score, instrument: Instrument): Score {
  const result = setInstrument(score, 0, instrument)
  assert.ok(result)
  return result
}

test('a piano tune becomes a recorder part that reads the same and sounds an octave up', () => {
  const recorder = changed(tune('piano', 4), 'recorder')
  assert.deepEqual(firstRead(recorder), ['treble8va', 'G5'])
  const part = recorder.parts[0]
  assert.equal(part?.instrument, 'recorder')
  assert.equal(part?.staves.length, 1)
  assert.deepEqual(part?.recorder, { size: 'soprano', system: 'baroque' })
})

test('a recorder tune becomes a piano part that has one staff as before', () => {
  const piano = changed(recorderTune(), 'piano')
  assert.deepEqual(firstRead(piano), ['treble', 'G4'])
  assert.equal(piano.parts[0]?.recorder, undefined)
  assert.equal(piano.parts[0]?.staves.length, 1)
})

// The clef each staff of a part starts in, and how many notes it has.
function stavesOf(score: Score | undefined) {
  return score?.parts[0]?.staves.map(({ measures }) => [
    measures[0]?.clef,
    measures.flatMap(({ voices }) =>
      voices.flatMap(({ events }) => events.flatMap(({ notes }) => notes)),
    ).length,
  ])
}

test('a piano part gains the empty staff of the other hand, and gives up the one with nothing on it', () => {
  const right = changed(recorderTune(), 'piano')
  const both = setStaffCount(right, 0, 2)
  assert.deepEqual(stavesOf(both), [
    ['treble', 1],
    ['bass', 0],
  ])
  assert.ok(both)
  assert.deepEqual(setStaffCount(both, 0, 1), right)
  const left = setClef(right, { part: 0, staff: 0, measure: 0 }, 'bass')
  const beside = setStaffCount(left, 0, 2)
  assert.deepEqual(stavesOf(beside), [
    ['treble', 0],
    ['bass', 1],
  ])
  assert.ok(beside)
  assert.deepEqual(setStaffCount(beside, 0, 1), left)
})

test('a hand whose staff starts in the other’s clef is still that hand’s once its staff is alone, and beside the other again', () => {
  const at = { part: 0, staff: 1, measure: 0 }
  const blank = newScore({
    id: 'test',
    title: 'Left hand alone',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  const high = writeEvents(
    setClef(blank, at, 'treble'),
    { ...at, voice: 0, tick: 0 },
    [
      {
        duration: { base: 'quarter', dots: 0 },
        notes: [{ step: 'G', alter: 0, octave: 4 }],
      },
    ],
  ).score
  const alone = setStaffCount(high, 0, 1)
  assert.ok(alone)
  assert.deepEqual(stavesOf(alone), [['treble', 1]])
  assert.equal(handOf(partAt(alone, 0), 0), 'left')
  assert.deepEqual(scoreFromFile(scoreToFile(alone), 'test'), alone)
  assert.deepEqual(stavesOf(setStaffCount(alone, 0, 2)), [
    ['treble', 0],
    ['treble', 1],
  ])
  assert.equal(changed(alone, 'recorder').parts[0]?.hand, undefined)

  const low = setClef(tune('piano', 3), { ...at, staff: 0 }, 'bass')
  const right = setStaffCount(low, 0, 1)
  assert.ok(right)
  assert.equal(handOf(partAt(right, 0), 0), 'right')
  assert.deepEqual(setStaffCount(right, 0, 2), low)
})

test('a piano part with notes on both staves keeps them, and one with none keeps the upper', () => {
  assert.equal(setStaffCount(odeToJoy(), 0, 1), undefined)
  const blank = newScore({
    id: 'test',
    title: 'Blank',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  assert.deepEqual(stavesOf(setStaffCount(blank, 0, 1)), [['treble', 0]])
  assert.equal(setStaffCount(blank, 0, 2), blank)
})

test('a tune for guitar reads the same and sounds an octave below a piano', () => {
  const guitar = changed(tune('piano', 4), 'guitar')
  assert.deepEqual(firstRead(guitar), ['treble8vb', 'G3'])
  assert.deepEqual(guitar.parts[0]?.tuning, STANDARD_GUITAR_TUNING)
  assert.deepEqual(firstRead(changed(recorderTune(), 'guitar')), [
    'treble8vb',
    'G3',
  ])
})

test('a guitar part made a piano part gives up its tuning, strings, and frets', () => {
  const piano = changed(guitarStudy(), 'piano')
  const part = piano.parts[0]
  assert.equal(part?.tuning, undefined)
  assert.equal(part?.showTab, undefined)
  assert.deepEqual(part?.staves[0]?.measures[0]?.voices[0]?.events[0]?.notes, [
    { step: 'A', alter: 0, octave: 3 },
  ])
})

test('a part an import left under a plain treble clef becomes a piano part unmoved', () => {
  const asImported = setClef(
    recorderTune(),
    { part: 0, staff: 0, measure: 0 },
    'treble',
  )
  assert.deepEqual(firstRead(changed(asImported, 'piano')), ['treble', 'G5'])
})

test('a piano part with anything written on its lower staff keeps both staves', () => {
  assert.equal(setInstrument(odeToJoy(), 0, 'recorder'), undefined)
  const marked = setDynamic(
    tune('piano', 4),
    { part: 0, staff: 1, measure: 0, voice: 0, event: 0 },
    'p',
  )
  assert.equal(setInstrument(marked, 0, 'guitar'), undefined)
})

test('a piano part with music on its lower staff alone is changed by that staff', () => {
  const leftHand = { part: 0, staff: 1, measure: 0 }
  const low = writeEvents(
    newScore({
      id: 'test',
      title: 'Left hand',
      instrument: 'piano',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 1,
    }),
    { ...leftHand, voice: 0, tick: 0 },
    [
      {
        duration: { base: 'quarter', dots: 0 },
        notes: [{ step: 'G', alter: 0, octave: 3 }],
      },
    ],
  ).score
  assert.equal(setInstrument(low, 0, 'guitar'), undefined)
  const treble = setClef(low, leftHand, 'treble')
  const guitar = changed(treble, 'guitar')
  assert.deepEqual(firstRead(guitar), ['treble8vb', 'G2'])
  assert.equal(guitar.parts[0]?.staves.length, 1)
})

test('a part that changes clef inside a measure keeps to the rules of one that changes at a barline', () => {
  const first = { part: 0, staff: 0, measure: 0 }
  const toBass = setClef(tune('piano', 4), first, 'bass', 6720)
  assert.equal(setInstrument(toBass, 0, 'guitar'), undefined)
  const toOctave = setClef(tune('piano', 4), first, 'treble8vb', 6720)
  assert.equal(setInstrument(toOctave, 0, 'guitar'), undefined)
  assert.equal(
    setRecorderSize(setClef(recorderTune(), first, 'treble', 6720), 0, 'alto'),
    undefined,
  )
})

test('a part in the bass clef does not become a recorder or guitar part', () => {
  const low = setClef(
    tune('piano', 3),
    { part: 0, staff: 0, measure: 0 },
    'bass',
  )
  assert.equal(setInstrument(low, 0, 'recorder'), undefined)
  assert.equal(setInstrument(low, 0, 'guitar'), undefined)
})

test('a note that would fall below the lowest octave stops the change', () => {
  assert.equal(setInstrument(tune('piano', 0), 0, 'guitar'), undefined)
})

test('a tied chord keeps its tie, and another part is left as it was', () => {
  const whole = { base: 'whole', dots: 0 } as const
  const tied = writeEvents(
    tune('piano', 4),
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    [
      {
        duration: whole,
        notes: [
          { step: 'C', alter: 0, octave: 4, tieToNext: true },
          { step: 'E', alter: 0, octave: 4 },
        ],
      },
      { duration: whole, notes: [{ step: 'C', alter: 0, octave: 4 }] },
    ],
  ).score
  const duet: Score = { ...tied, parts: [...tied.parts, ...tied.parts] }
  const result = changed(duet, 'recorder')
  const firstNotes = (part: number, measure: number) =>
    result.parts[part]?.staves[0]?.measures[measure]?.voices[0]?.events[0]
      ?.notes
  assert.deepEqual(firstNotes(0, 0), [
    { step: 'C', alter: 0, octave: 5, tieToNext: true },
    { step: 'E', alter: 0, octave: 5 },
  ])
  assert.deepEqual(firstNotes(0, 1), [{ step: 'C', alter: 0, octave: 5 }])
  assert.equal(result.parts[1]?.instrument, 'piano')
  assert.deepEqual(firstNotes(1, 1), [{ step: 'C', alter: 0, octave: 4 }])
})

test('a part that changes clef along the way is not given another instrument', () => {
  const mixed = setClef(
    recorderTune(),
    { part: 0, staff: 0, measure: 1 },
    'treble',
  )
  assert.equal(setInstrument(mixed, 0, 'guitar'), undefined)
})

test('the staff a piano part gains is as short as a pickup measure', () => {
  const pickup = setPickup(recorderTune(), 0, true)
  const both = setStaffCount(changed(pickup, 'piano'), 0, 2)
  const lower = both?.parts[0]?.staves[1]
  assert.deepEqual(
    lower?.measures.map((measure) =>
      measure.voices[0]?.events.map((event) => event.duration.base),
    ),
    [['quarter'], ['whole']],
  )
})

test('the instrument a part already has changes nothing', () => {
  const score = recorderTune()
  assert.equal(setInstrument(score, 0, 'recorder'), score)
})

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

test("a piano's fingers go when the part becomes a recorder's or a guitar's, and a guitar's when it becomes a piano's", () => {
  const start = { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }
  const quarter = { base: 'quarter', dots: 0 } as const
  const firstNote = (score: Score | undefined) => {
    assert.ok(score)
    return score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events[0]
      ?.notes[0]
  }
  const piano = writeEvents(tune('piano', 4), start, [
    {
      duration: quarter,
      notes: [
        { step: 'G', alter: 0, octave: 4, finger: 5, fingerSide: 'below' },
      ],
    },
  ]).score
  assert.deepEqual(firstNote(setInstrument(piano, 0, 'recorder')), {
    step: 'G',
    alter: 0,
    octave: 5,
  })
  assert.deepEqual(firstNote(setInstrument(piano, 0, 'guitar')), {
    step: 'G',
    alter: 0,
    octave: 3,
  })
  const guitar = writeEvents(tune('guitar', 3), start, [
    {
      duration: quarter,
      notes: [
        {
          step: 'G',
          alter: 0,
          octave: 3,
          finger: 0,
          pluck: 'i',
          pluckSide: 'below',
        },
      ],
    },
  ]).score
  assert.deepEqual(firstNote(setInstrument(guitar, 0, 'piano')), {
    step: 'G',
    alter: 0,
    octave: 4,
  })
})

test('a fermata stays where it is when the instrument changes, and one on the lower staff keeps the staff', () => {
  const first = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }
  const held = toggleFermata(tune('recorder', 5), [first])
  const piano = setStaffCount(changed(held, 'piano'), 0, 2)
  assert.ok(piano)
  assert.equal(
    piano.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events[0]?.fermata,
    true,
  )
  const lower = toggleFermata(piano, [{ ...first, staff: 1 }])
  assert.equal(setInstrument(lower, 0, 'recorder'), undefined)
})

test("a part is played in its instrument's own sound until another is chosen", () => {
  const piano = tune('piano', 4)
  const [part] = piano.parts
  assert.ok(part)
  assert.equal(soundOf(part), 'piano')
  assert.equal(performScore(piano).notes[0]?.sound, undefined)
  const [chosen] = setSound(piano, 0, 'grand-piano').parts
  assert.ok(chosen)
  assert.equal(chosen.sound, 'grand-piano')
  assert.equal(soundOf(chosen), 'grand-piano')
  const [recorder] = recorderTune().parts
  assert.ok(recorder)
  assert.equal(soundOf(recorder), 'recorder')
})

test("every note of a part is played in the sound chosen for it, and no other part's", () => {
  const [recorder] = recorderTune().parts
  const piano = tune('piano', 4)
  assert.ok(recorder)
  const duet: Score = { ...piano, parts: [...piano.parts, recorder] }
  const played = performScore(setSound(duet, 1, 'flute')).notes
  assert.deepEqual(
    [...new Set(played.map((note) => `${note.source.part} ${note.sound}`))],
    ['0 undefined', '1 flute'],
  )
})

test("a part that goes back to its instrument's own sound is as one that never chose", () => {
  const piano = tune('piano', 4)
  const back = setSound(setSound(piano, 0, 'flute'), 0, 'piano')
  assert.deepEqual(back, piano)
})

// A sound of a soundfont that the user imported.
const IMPORTED: ImportedSound = {
  font: '4b2-9zk1f',
  fontName: 'Test tones',
  bank: 0,
  program: 24,
  name: 'Pluck',
}

test("a part has an imported sound or one of the app's, never both", () => {
  const piano = tune('piano', 4)
  const imported = setSound(setSound(piano, 0, 'flute'), 0, IMPORTED)
  const [part] = imported.parts
  assert.ok(part)
  assert.equal(part.sound, undefined)
  assert.deepEqual(soundOf(part), IMPORTED)
  assert.deepEqual(performScore(imported).notes[0]?.sound, IMPORTED)
  assert.deepEqual(setSound(imported, 0, 'flute'), setSound(piano, 0, 'flute'))
  assert.deepEqual(setSound(imported, 0, 'piano'), piano)
  assert.equal(changed(imported, 'guitar').parts[0]?.importedSound, undefined)
})

test("a part given another instrument is played in that instrument's own sound", () => {
  const guitar = changed(setSound(tune('piano', 4), 0, 'grand-piano'), 'guitar')
  const [part] = guitar.parts
  assert.ok(part)
  assert.equal(part.sound, undefined)
  assert.equal(soundOf(part), 'guitar')
})
