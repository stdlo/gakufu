import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  ACCIDENTAL_TEXT,
  newScore,
  newTakeScore,
  clearUnsure,
  playedNotes,
  setChordSymbol,
  setInstrument,
  setPickup,
  setRecorderSize,
  takeBars,
  takeClick,
  takePlace,
  TICKS_PER_QUARTER,
  toggleArticulation,
  transposeScoreBy,
  unsureOfTakes,
  voiceAt,
  wasUnsureFrom,
  writeEvents,
  writeLine,
  writeTake,
  writeTwoHands,
  type Event,
  type Instrument,
  type MarksRemoved,
  type Part,
  type PlayedNote,
  type Score,
  type Take,
  type TimeSignature,
  type TranscribedNote,
} from '../src/index.ts'
import { markUnsure } from '../src/take/unsure.ts'

function describeEvent({ duration, notes }: Event): string {
  const names = notes.map(
    ({ step, alter, octave, tieToNext }) =>
      `${step}${ACCIDENTAL_TEXT[alter]}${octave}${tieToNext ? '~' : ''}`,
  )
  const value = `${duration.base}${'.'.repeat(duration.dots)}`
  const tuplet = duration.tuplet ? ' triplet' : ''
  return `${names.join('+') || 'rest'} ${value}${tuplet}`
}

// What a staff's measures hold, voice by voice.
function written(score: Score, staff = 0): string[][][] {
  const measures = score.parts[0]?.staves[staff]?.measures ?? []
  return measures.map(({ voices }) =>
    voices.map(({ events }) => events.map(describeEvent)),
  )
}

function emptyScore(
  instrument: Instrument,
  measures: number,
  time: TimeSignature = { beats: 4, beatType: 4 },
): Score {
  return newScore({
    id: 'take',
    title: 'Take',
    instrument,
    key: { fifths: 0, mode: 'major' },
    time,
    measures,
  })
}

// An alto recorder's staff, which is written where it sounds.
function altoScore(measures: number): Score {
  const alto = setRecorderSize(emptyScore('recorder', measures), 0, 'alto')
  assert.ok(alto)
  return alto
}

const FIRST = { part: 0, staff: 0, measure: 0, voice: 0 }
const C5 = 72
const D5 = 74
const E5 = 76
const F5 = 77
const G5 = 79
const A5 = 81
const B5 = 83

// Two measures of four-four played to a click of 120, where a quarter
// lasts half a second. The D is 80 milliseconds late and the E 40 early,
// the keys of the chord go down a few milliseconds apart and are held
// over the barline, and nothing is played on the second beat of the
// second measure.
const PLAYED: PlayedNote[] = [
  { midi: C5, start: 0, end: 0.48 },
  { midi: D5, start: 0.58, end: 0.98 },
  { midi: E5, start: 0.96, end: 1.2 },
  { midi: F5, start: 1.25, end: 1.5 },
  { midi: C5, start: 1.5, end: 2.52 },
  { midi: E5, start: 1.506, end: 2.52 },
  { midi: G5, start: 1.512, end: 2.52 },
  { midi: A5, start: 3, end: 3.95 },
]

describe('a take is written on the grid chosen for it', () => {
  test('on eighths, a late and an early note are on their beats', () => {
    const take = { notes: PLAYED, tempo: 120, grid: 'eighth' as const }
    assert.deepEqual(written(writeTake(altoScore(2), take, FIRST)), [
      [
        [
          'C5 quarter',
          'D5 quarter',
          'E5 eighth',
          'F5 eighth',
          'C5~+E5~+G5~ quarter',
        ],
      ],
      [['C5+E5+G5 quarter', 'rest quarter', 'A5 half']],
    ])
  })

  test('on sixteenths, a note 80 milliseconds late is written a sixteenth late', () => {
    const take = { notes: PLAYED, tempo: 120, grid: 'sixteenth' as const }
    assert.deepEqual(written(writeTake(altoScore(2), take, FIRST)), [
      [
        [
          'C5 quarter',
          'rest 16th',
          'D5 eighth.',
          'E5 eighth',
          'F5 eighth',
          'C5~+E5~+G5~ quarter',
        ],
      ],
      [['C5+E5+G5 quarter', 'rest quarter', 'A5 half']],
    ])
  })

  test('on triplets, a beat is a triplet where three notes share it and eighths elsewhere', () => {
    const notes = [
      { midi: C5, start: 0, end: 0.5 },
      { midi: D5, start: 0.5, end: 0.75 },
      { midi: E5, start: 0.75, end: 1 },
      { midi: F5, start: 1.01, end: 1.16 },
      { midi: G5, start: 1.18, end: 1.32 },
      { midi: A5, start: 1.32, end: 1.5 },
      { midi: B5, start: 1.5, end: 2 },
    ]
    const take = { notes, tempo: 120, grid: 'triplet' as const }
    assert.deepEqual(written(writeTake(altoScore(1), take, FIRST)), [
      [
        [
          'C5 quarter',
          'D5 eighth',
          'E5 eighth',
          'F5 eighth triplet',
          'G5 eighth triplet',
          'A5 eighth triplet',
          'B5 quarter',
        ],
      ],
    ])
  })

  test('on triplets, a take with no triplet in it is written as on eighths', () => {
    const take = { notes: PLAYED, tempo: 120, grid: 'triplet' as const }
    assert.deepEqual(written(writeTake(altoScore(2), take, FIRST)), [
      [
        [
          'C5 quarter',
          'D5 quarter',
          'E5 eighth',
          'F5 eighth',
          'C5~+E5~+G5~ quarter',
        ],
      ],
      [['C5+E5+G5 quarter', 'rest quarter', 'A5 half']],
    ])
  })

  test('at a slower click the same notes take twice as long to play', () => {
    const notes = [
      { midi: C5, start: 0, end: 1 },
      { midi: D5, start: 1, end: 2 },
      { midi: E5, start: 2, end: 4 },
    ]
    const take = { notes, tempo: 60, grid: 'eighth' as const }
    assert.deepEqual(written(writeTake(altoScore(1), take, FIRST)), [
      [['C5 quarter', 'D5 quarter', 'E5 half']],
    ])
  })
})

describe('a take goes in from the measure it starts in', () => {
  test('a note struck just before the first beat is on it, and one let go before it is left out', () => {
    const notes = [
      { midi: B5, start: -0.6, end: -0.1 },
      { midi: C5, start: -0.04, end: 2 },
    ]
    const take = { notes, tempo: 120, grid: 'eighth' as const }
    assert.deepEqual(written(writeTake(altoScore(1), take, FIRST)), [
      [['C5 whole']],
    ])
  })

  test('a note struck earlier in the count is left out, though it is held into the first beat', () => {
    const notes = [
      { midi: B5, start: -0.5, end: 0.02 },
      { midi: C5, start: 0.03, end: 2 },
    ]
    const take = { notes, tempo: 120, grid: 'eighth' as const }
    assert.deepEqual(written(writeTake(altoScore(1), take, FIRST)), [
      [['C5 whole']],
    ])
  })

  test('measures are added when it runs past the last one', () => {
    const notes = [
      { midi: C5, start: 0, end: 2 },
      { midi: D5, start: 2, end: 4 },
      { midi: E5, start: 4, end: 5 },
    ]
    const take = { notes, tempo: 120, grid: 'eighth' as const }
    const score = writeTake(altoScore(1), take, FIRST)
    assert.equal(score.measures.length, 3)
    assert.deepEqual(written(score), [
      [['C5 whole']],
      [['D5 whole']],
      [['E5 half', 'rest half']],
    ])
  })

  test('a measure in which nothing was played keeps what it had', () => {
    const g4 = {
      duration: { base: 'whole' as const, dots: 0 as const },
      notes: [{ step: 'G' as const, alter: 0 as const, octave: 4 }],
    }
    const before = writeEvents(
      altoScore(3),
      { ...FIRST, measure: 1, tick: 0 },
      [g4],
    ).score
    const notes = [
      { midi: C5, start: 0, end: 2 },
      { midi: E5, start: 4, end: 6 },
    ]
    const take = { notes, tempo: 120, grid: 'eighth' as const }
    assert.deepEqual(written(writeTake(before, take, FIRST)), [
      [['C5 whole']],
      [['G4 whole']],
      [['E5 whole']],
    ])
  })

  test('over the rests of a lead sheet, its chord names and its words stay at their moments', () => {
    const named = (chordSymbol: string, text: string): Event => ({
      duration: { base: 'quarter', dots: 0 },
      notes: [],
      chordSymbol,
      lyrics: [{ verse: 1, text }],
    })
    const before = writeEvents(
      emptyScore('recorder', 1),
      { ...FIRST, tick: 0 },
      [
        named('C', 'one'),
        named('F', 'two'),
        named('G', 'three'),
        named('C7', 'four'),
      ],
    ).score
    // Nothing before the third beat, and a note from there to the end.
    const take: Take = {
      notes: [{ midi: C5, start: 1, end: 2 }],
      tempo: 120,
      grid: 'eighth',
    }
    let removed: MarksRemoved = {}
    const score = writeTake(before, take, FIRST, {
      onRemoved: (names) => (removed = names),
    })
    assert.deepEqual(
      voiceAt(score, FIRST).events.map(({ notes, chordSymbol, lyrics }) => [
        notes.length,
        chordSymbol,
        lyrics?.[0]?.text,
      ]),
      [
        [0, 'C', 'one'],
        [0, 'F', 'two'],
        [1, 'G', 'three four'],
      ],
    )
    assert.deepEqual(removed, { 'chord symbol': 1 })
  })

  // A bass note held for a measure under three that are struck after it.
  const HELD: PlayedNote[] = [
    { midi: 48, start: 0, end: 1.96 },
    { midi: 55, start: 0.5, end: 0.97 },
    { midi: 57, start: 1, end: 1.48 },
    { midi: 59, start: 1.5, end: 1.97 },
  ]

  // Writes it over what a guitar has there, and says what came of it.
  function writeHeld(before: Score) {
    let shorter = 0
    const take = { notes: HELD, tempo: 120, grid: 'eighth' as const }
    const score = writeTake(before, take, FIRST, {
      onShorter: (count) => (shorter = count),
    })
    return { shorter, measures: written(score) }
  }

  test('a note held under others is in the staff’s other voice, as long as it was held', () => {
    assert.deepEqual(writeHeld(emptyScore('guitar', 1)), {
      shorter: 0,
      measures: [
        [
          ['rest quarter', 'G3 quarter', 'A3 quarter', 'B3 quarter'],
          ['C3 whole'],
        ],
      ],
    })
  })

  test('a second voice that is there already is kept, and the held note is written shorter', () => {
    const half = { midi: 48, start: 0, end: 1 }
    const before = writeTake(
      emptyScore('guitar', 1),
      { notes: [half], tempo: 120, grid: 'eighth' },
      { ...FIRST, voice: 1 },
    )
    assert.deepEqual(writeHeld(before), {
      shorter: 1,
      measures: [
        [
          ['C3 quarter', 'G3 quarter', 'A3 quarter', 'B3 quarter'],
          ['C3 half', 'rest half'],
        ],
      ],
    })
  })

  test('what was written goes from a measure that only the held note sounds in', () => {
    const before = writeTake(
      emptyScore('guitar', 2),
      {
        notes: [{ midi: 64, start: 2, end: 4 }],
        tempo: 120,
        grid: 'eighth',
      },
      FIRST,
    )
    const notes = [
      { midi: 48, start: 0, end: 4 },
      { midi: 55, start: 1, end: 2 },
    ]
    const take = { notes, tempo: 120, grid: 'eighth' as const }
    assert.deepEqual(written(writeTake(before, take, FIRST)), [
      [['rest half', 'G3 half'], ['C3~ whole']],
      [['rest whole'], ['C3 whole']],
    ])
  })

  test('it starts at the measure given, in the voice given, in the time of that measure', () => {
    const waltz = emptyScore('recorder', 2, { beats: 3, beatType: 4 })
    const alto = setRecorderSize(waltz, 0, 'alto')
    assert.ok(alto)
    const notes = [
      { midi: C5, start: 0, end: 0.5 },
      { midi: D5, start: 0.5, end: 1.5 },
    ]
    const take = { notes, tempo: 120, grid: 'eighth' as const }
    const at = { part: 0, staff: 0, measure: 1, voice: 1 }
    assert.deepEqual(written(writeTake(alto, take, at)), [
      [['rest quarter', 'rest quarter', 'rest quarter']],
      [
        ['rest quarter', 'rest quarter', 'rest quarter'],
        ['C5 quarter', 'D5 half'],
      ],
    ])
  })

  test('a note is spelled in the key of its measure', () => {
    const inBFlat = newScore({
      id: 'take',
      title: 'Take',
      instrument: 'piano',
      key: { fifths: -2, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 1,
    })
    const notes = [
      { midi: 70, start: 0, end: 1 },
      { midi: 75, start: 1, end: 2 },
    ]
    const take = { notes, tempo: 120, grid: 'eighth' as const }
    assert.deepEqual(written(writeTake(inBFlat, take, FIRST)), [
      [['Bb4 half', 'Eb5 half']],
    ])
  })

  test('a take with no notes changes nothing', () => {
    const score = altoScore(1)
    const take = { notes: [], tempo: 120, grid: 'eighth' as const }
    assert.equal(writeTake(score, take, FIRST), score)
  })
})

describe('a take of one line has one note at each place', () => {
  // Two sixteenths and an eighth, and an A cut short by a slip at its
  // start, on a grid of eighths.
  const notes = [
    { midi: C5, start: 0, end: 0.1 },
    { midi: D5, start: 0.1, end: 0.24 },
    { midi: E5, start: 0.25, end: 0.5 },
    { midi: B5, start: 0.5, end: 0.57 },
    { midi: A5, start: 0.57, end: 1 },
  ]
  const take = { notes, tempo: 120, grid: 'eighth' as const }

  test('the longest played there', () => {
    assert.deepEqual(written(writeLine(altoScore(1), take, FIRST)), [
      [['D5 eighth', 'E5 eighth', 'A5 quarter', 'rest half']],
    ])
  })

  test('while from a keyboard they are a chord', () => {
    assert.deepEqual(written(writeTake(altoScore(1), take, FIRST)), [
      [['C5+D5 eighth', 'E5 eighth', 'A5+B5 quarter', 'rest half']],
    ])
  })
})

describe('a take played with both hands is split between the staves of a piano', () => {
  const notes = [
    { midi: 48, start: 0, end: 2 },
    { midi: 55, start: 0, end: 2 },
    { midi: 60, start: 0, end: 0.5 },
    { midi: 62, start: 0.5, end: 1 },
    { midi: 64, start: 1, end: 2 },
  ]
  const at = { part: 0, measure: 0, voice: 0 }

  test('middle C and above go to the upper staff and what is below to the lower', () => {
    const take = { notes, tempo: 120, grid: 'eighth' as const }
    const score = writeTwoHands(emptyScore('piano', 1), take, at)
    assert.deepEqual(written(score, 0), [
      [['C4 quarter', 'D4 quarter', 'E4 half']],
    ])
    assert.deepEqual(written(score, 1), [[['C3+G3 whole']]])
  })

  test('a hand that plays nothing leaves its staff as it was', () => {
    const upperOnly = {
      notes: notes.slice(4),
      tempo: 120,
      grid: 'eighth' as const,
    }
    const before = writeTake(
      emptyScore('piano', 1),
      { notes: notes.slice(0, 2), tempo: 120, grid: 'eighth' },
      { ...at, staff: 1 },
    )
    const score = writeTwoHands(before, upperOnly, at)
    assert.deepEqual(written(score, 0), [[['rest half', 'E4 half']]])
    assert.deepEqual(written(score, 1), [[['C3+G3 whole']]])
  })
})

function partOf(instrument: Instrument): Part {
  const [part] = emptyScore(instrument, 1).parts
  assert.ok(part)
  return part
}

// A note heard clearly, where and for as long as it is given.
function heard(midi: number, start: number, end: number): TranscribedNote {
  return { midi, start, end, confidence: 0.8, attack: 0.9 }
}

describe('what a transcriber heard is made into the notes of a take', () => {
  test('a note heard with a confidence under 0.45 is left out, and one under 0.5 is marked unsure', () => {
    const notes = [
      { ...heard(60, 0, 0.5), confidence: 0.44 },
      { ...heard(62, 0.5, 1), confidence: 0.45 },
      { ...heard(64, 1, 1.5), confidence: 0.49 },
      { ...heard(65, 1.5, 2), confidence: 0.5 },
    ]
    assert.deepEqual(playedNotes(notes, partOf('piano')), [
      { midi: 62, start: 0.5, end: 1, isUnsure: true },
      { midi: 64, start: 1, end: 1.5, isUnsure: true },
      { midi: 65, start: 1.5, end: 2 },
    ])
  })

  test('a note heard again as it ends, with no clear attack, is one note', () => {
    const notes = [
      heard(60, 0, 1),
      { ...heard(60, 1.02, 1.6), confidence: 0.3, attack: 0.69 },
    ]
    assert.deepEqual(playedNotes(notes, partOf('piano')), [
      { midi: 60, start: 0, end: 1.6 },
    ])
  })

  test('and is as sure as the surer of the two, so a faint start loses no strong note', () => {
    const notes = [
      { ...heard(60, 0, 0.2), confidence: 0.4 },
      { ...heard(60, 0.2, 1), confidence: 0.8, attack: 0.3 },
    ]
    assert.deepEqual(playedNotes(notes, partOf('piano')), [
      { midi: 60, start: 0, end: 1 },
    ])
  })

  test('a note struck again as it ends, with a clear attack, is two notes', () => {
    const notes = [heard(60, 0, 1), { ...heard(60, 1, 1.6), attack: 0.7 }]
    assert.deepEqual(playedNotes(notes, partOf('piano')), [
      { midi: 60, start: 0, end: 1 },
      { midi: 60, start: 1, end: 1.6 },
    ])
  })

  test('a note heard again a moment after it ended is two notes, whatever its attack', () => {
    const notes = [heard(60, 0, 1), { ...heard(60, 1.04, 1.6), attack: 0.2 }]
    assert.deepEqual(playedNotes(notes, partOf('piano')), [
      { midi: 60, start: 0, end: 1 },
      { midi: 60, start: 1.04, end: 1.6 },
    ])
  })

  test("a note outside the instrument's range is left out", () => {
    // A soprano recorder goes from C5 to D7, a guitar from E2 to E6, and a
    // piano from A0 to C8.
    const notes = [
      heard(20, 0, 1),
      heard(21, 1, 2),
      heard(39, 2, 3),
      heard(40, 3, 4),
      heard(71, 4, 5),
      heard(72, 5, 6),
      heard(88, 6, 7),
      heard(89, 7, 8),
      heard(98, 8, 9),
      heard(99, 9, 10),
      heard(108, 10, 11),
      heard(109, 11, 12),
    ]
    const midis = (instrument: Instrument) =>
      playedNotes(notes, partOf(instrument)).map(({ midi }) => midi)
    assert.deepEqual(midis('recorder'), [72, 88, 89, 98])
    assert.deepEqual(midis('guitar'), [40, 71, 72, 88])
    assert.deepEqual(midis('piano'), [21, 39, 40, 71, 72, 88, 89, 98, 99, 108])
  })

  test('a recorder has one note at a time: of two heard together, the one heard with more confidence', () => {
    const notes = [
      heard(76, 0, 1),
      // The same note an octave up, heard faintly inside it.
      { ...heard(88, 0.2, 0.8), confidence: 0.5 },
      // The next note, which starts a moment before the first has ended.
      heard(77, 0.96, 2),
    ]
    assert.deepEqual(playedNotes(notes, partOf('recorder')), [
      { midi: 76, start: 0, end: 1 },
      { midi: 77, start: 0.96, end: 2 },
    ])
  })

  test('a guitar has six notes at a time, and a piano as many as are heard', () => {
    const together = [40, 47, 52, 56, 59, 64, 68].map((midi, index) => ({
      ...heard(midi, 0, 1),
      confidence: 0.6 + index / 100,
    }))
    const midis = (instrument: Instrument) =>
      playedNotes(together, partOf(instrument)).map(({ midi }) => midi)
    assert.deepEqual(midis('guitar'), [47, 52, 56, 59, 64, 68])
    assert.deepEqual(midis('piano'), [40, 47, 52, 56, 59, 64, 68])
  })

  test('a guitar note held under seven that follow each other is kept', () => {
    const melody = [64, 66, 68, 69, 71, 73, 75].map((midi, index) =>
      heard(midi, index, index + 1),
    )
    const bass = { ...heard(40, 0, 7), confidence: 0.6 }
    assert.equal(playedNotes([...melody, bass], partOf('guitar')).length, 8)
  })
})

describe('the notes of a guitar chord that is strummed', () => {
  // Two strings heard well, and a third as weakly as is said.
  const strum = (at: number, weak: { confidence: number; attack: number }) => [
    heard(43, at, at + 1),
    heard(50, at + 0.02, at + 1),
    { ...heard(59, at + 0.04, at + 1), ...weak },
  ]
  const weak = { confidence: 0.4, attack: 0.5 }
  const midis = (notes: TranscribedNote[], instrument: Instrument) =>
    playedNotes(notes, partOf(instrument)).map(({ midi }) => midi)

  test('one heard weakly with two others is kept, and marked unsure', () => {
    const [, , third] = playedNotes(strum(0, weak), partOf('guitar'))
    assert.deepEqual(third, { midi: 59, start: 0.04, end: 1, isUnsure: true })
  })

  test('one heard more weakly still, or with no start of its own, is left out', () => {
    const faint = strum(0, { ...weak, confidence: 0.39 })
    assert.deepEqual(midis(faint, 'guitar'), [43, 50])
    const ringing = strum(0, { ...weak, attack: 0.49 })
    assert.deepEqual(midis(ringing, 'guitar'), [43, 50])
  })

  test('one heard weakly beside a single other, or on a piano, is left out', () => {
    assert.deepEqual(midis(strum(0, weak).slice(1), 'guitar'), [50])
    assert.deepEqual(midis(strum(0, weak), 'piano'), [43, 50])
  })

  test('the same chord strummed again as it ends is heard twice', () => {
    const again = [...strum(0, weak), ...strum(1, weak)]
    assert.deepEqual(midis(again, 'guitar'), [43, 50, 59, 43, 50, 59])
  })
})

describe('a take marks the measures it was unsure of', () => {
  // Two measures at a click of 120: a sure C, and in the second measure
  // a D the transcriber was not sure of.
  const notes = [
    { midi: C5, start: 0, end: 2 },
    { midi: D5, start: 2, end: 4, isUnsure: true },
  ]
  const take = { notes, tempo: 120, grid: 'eighth' as const }

  test('the measure an unsure note is written in, and no other', () => {
    const score = writeTake(altoScore(2), take, FIRST)
    assert.deepEqual(unsureOfTakes(score), [{ part: 0, staff: 0, measure: 1 }])
  })

  test('a take with no unsure note marks none', () => {
    const sure = { ...take, notes: notes.map(({ isUnsure, ...note }) => note) }
    assert.deepEqual(unsureOfTakes(writeTake(altoScore(2), sure, FIRST)), [])
  })

  test('on the staff of the hand that played it', () => {
    const hands = [
      { midi: 48, start: 2, end: 4, isUnsure: true },
      { midi: 64, start: 0, end: 4 },
    ]
    const at = { part: 0, measure: 0, voice: 0 }
    const score = writeTwoHands(
      emptyScore('piano', 2),
      { ...take, notes: hands },
      at,
    )
    assert.deepEqual(unsureOfTakes(score), [{ part: 0, staff: 1, measure: 1 }])
  })

  test('from the measure the take starts in', () => {
    const at = { ...FIRST, measure: 1 }
    const score = writeTake(altoScore(3), take, at)
    assert.deepEqual(unsureOfTakes(score), [{ part: 0, staff: 0, measure: 2 }])
  })

  test('until a note of the measure is changed', () => {
    const score = writeTake(altoScore(2), take, FIRST)
    const rest: Event = { duration: { base: 'half', dots: 0 }, notes: [] }
    const edited = writeEvents(score, { ...FIRST, measure: 1, tick: 0 }, [rest])
    assert.deepEqual(unsureOfTakes(edited.score), [])
  })

  // The second measure, whose D the transcriber was not sure of.
  const SECOND = [{ part: 0, staff: 0, measure: 1 }]

  test('until it is played again and heard surely, with the same notes too', () => {
    const score = writeTake(altoScore(2), take, FIRST)
    const again = [{ midi: D5, start: 0, end: 2 }]
    const at = { ...FIRST, measure: 1 }
    const replayed = writeTake(score, { ...take, notes: again }, at)
    assert.deepEqual(written(replayed), written(score))
    assert.deepEqual(unsureOfTakes(replayed), [])
  })

  test('whatever is written to its notes, their pitches and lengths being the same', () => {
    const score = writeTake(altoScore(2), take, FIRST)
    const ref = { ...FIRST, measure: 1, event: 0 }
    const marked = setChordSymbol(
      toggleArticulation(score, [ref], 'staccato'),
      ref,
      'Dm',
    )
    assert.notDeepEqual(marked, score)
    assert.deepEqual(unsureOfTakes(marked), SECOND)
  })

  test('with the whole score transposed', () => {
    const score = transposeScoreBy(writeTake(altoScore(2), take, FIRST), 2)
    assert.deepEqual(written(score), [[['D5 whole']], [['E5 whole']]])
    assert.deepEqual(unsureOfTakes(score), SECOND)
  })

  test('with the part given to a recorder of another size, or to another instrument', () => {
    const score = writeTake(altoScore(2), take, FIRST)
    const soprano = setRecorderSize(score, 0, 'soprano')
    assert.ok(soprano)
    assert.deepEqual(written(soprano), [[['C6 whole']], [['D6 whole']]])
    assert.deepEqual(unsureOfTakes(soprano), SECOND)
    const guitar = setInstrument(score, 0, 'guitar')
    assert.ok(guitar)
    assert.deepEqual(written(guitar), [[['C4 whole']], [['D4 whole']]])
    assert.deepEqual(unsureOfTakes(guitar), SECOND)
  })

  test('or until the measure is passed as right, which leaves the other measures unsure', () => {
    const both = notes.map((note) => ({ ...note, isUnsure: true }))
    const score = writeTake(altoScore(2), { ...take, notes: both }, FIRST)
    assert.deepEqual(
      unsureOfTakes(clearUnsure(score, [{ part: 0, staff: 0, measure: 1 }])),
      [{ part: 0, staff: 0, measure: 0 }],
    )
  })

  test('with a chord guessed over rests, until the chord is another', () => {
    const named = setChordSymbol(altoScore(2), { ...FIRST, event: 0 }, 'A')
    const first = [{ part: 0, staff: 0, measure: 0 }]
    const guessed = markUnsure(named, first, 'guess')
    assert.deepEqual(unsureOfTakes(guessed), first)
    const renamed = setChordSymbol(guessed, { ...FIRST, event: 0 }, 'D')
    assert.deepEqual(unsureOfTakes(renamed), [])
  })

  test('and once it is passed, that a take left it unsure is still known', () => {
    const score = writeTake(altoScore(2), take, FIRST)
    assert.equal(wasUnsureFrom(clearUnsure(score, SECOND), 'take'), true)
    assert.equal(wasUnsureFrom(score, 'page'), false)
  })
})

const QUARTER = TICKS_PER_QUARTER

describe('the click of a take', () => {
  // At 120 a quarter lasts half a second.
  const AT_120 = { tempo: 120, countIn: 1 }

  test('counts whole measures in before the first, a beat at a time', () => {
    const { start, between } = takeClick(emptyScore('piano', 2), 0, AT_120)
    assert.equal(start, -2)
    assert.deepEqual(between(start, 3), [
      { time: -2, isDownbeat: true },
      { time: -1.5, isDownbeat: false },
      { time: -1, isDownbeat: false },
      { time: -0.5, isDownbeat: false },
      { time: 0, isDownbeat: true },
      { time: 0.5, isDownbeat: false },
      { time: 1, isDownbeat: false },
      { time: 1.5, isDownbeat: false },
      { time: 2, isDownbeat: true },
      { time: 2.5, isDownbeat: false },
    ])
  })

  test('has two beats to a measure of six-eight, counted in for two measures', () => {
    const score = emptyScore('piano', 1, { beats: 6, beatType: 8 })
    const { start, between } = takeClick(score, 0, { tempo: 120, countIn: 2 })
    assert.equal(start, -3)
    assert.deepEqual(between(start, 1.5), [
      { time: -3, isDownbeat: true },
      { time: -2.25, isDownbeat: false },
      { time: -1.5, isDownbeat: true },
      { time: -0.75, isDownbeat: false },
      { time: 0, isDownbeat: true },
      { time: 0.75, isDownbeat: false },
    ])
  })

  // Beats in a measure of each time signature.
  const TIMES: [TimeSignature, number][] = [
    [{ beats: 2, beatType: 4 }, 2],
    [{ beats: 3, beatType: 4 }, 3],
    [{ beats: 4, beatType: 4 }, 4],
    [{ beats: 6, beatType: 8 }, 2],
    [{ beats: 9, beatType: 8 }, 3],
  ]
  for (const [time, beats] of TIMES) {
    test(`has every beat of the count and the measure after it in ${time.beats}/${time.beatType}, at every tempo, the first accented`, () => {
      const score = emptyScore('piano', 2, time)
      const accents = Array.from({ length: beats }, (_, beat) => beat === 0)
      for (let tempo = 30; tempo <= 240; tempo += 1) {
        const { start, between } = takeClick(score, 0, { tempo, countIn: 1 })
        // Asked for a tenth of a second at a time, as it is played.
        const clicks = []
        let from = start
        while (from < -start - 0.05) {
          const to = Math.min(from + 0.1, -start - 0.05)
          clicks.push(...between(from, to))
          from = to
        }
        assert.deepEqual(
          clicks.map(({ isDownbeat }) => isDownbeat),
          [...accents, ...accents],
          `at ${tempo}`,
        )
      }
    })
  }

  test('follows the time of each measure, and past the last goes on in its time', () => {
    const score = emptyScore('piano', 2)
    const second = score.measures[1]
    assert.ok(second)
    second.time = { beats: 3, beatType: 4 }
    assert.deepEqual(takeBars(score, 0, 10 * QUARTER), [
      { start: 0, end: 4 * QUARTER, time: { beats: 4, beatType: 4 } },
      { start: 4 * QUARTER, end: 7 * QUARTER, time: { beats: 3, beatType: 4 } },
      {
        start: 7 * QUARTER,
        end: 10 * QUARTER,
        time: { beats: 3, beatType: 4 },
      },
    ])
  })

  // A score that starts with a pickup of some quarters.
  function withPickup(quarters: number): Score {
    const notes = [{ midi: C5, start: 0, end: quarters / 2 }]
    const take = { notes, tempo: 120, grid: 'eighth' as const }
    const upbeat = writeTake(altoScore(2), take, FIRST)
    return setPickup(upbeat, 0, true)
  }

  test('leads up to a pickup of one beat with three, and the pickup is the fourth', () => {
    const { start, between } = takeClick(withPickup(1), 0, AT_120)
    assert.equal(start, -1.5)
    assert.deepEqual(between(start, 1), [
      { time: -1.5, isDownbeat: true },
      { time: -1, isDownbeat: false },
      { time: -0.5, isDownbeat: false },
      { time: 0, isDownbeat: false },
      { time: 0.5, isDownbeat: true },
    ])
  })

  test('counts a measure more before a pickup that leaves less than half of one', () => {
    const { start, between } = takeClick(withPickup(3), 0, AT_120)
    assert.equal(start, -2.5)
    assert.deepEqual(between(start, 0.5), [
      { time: -2.5, isDownbeat: true },
      { time: -2, isDownbeat: false },
      { time: -1.5, isDownbeat: false },
      { time: -1, isDownbeat: false },
      { time: -0.5, isDownbeat: true },
      { time: 0, isDownbeat: false },
    ])
  })

  test('a moment of the take is in a measure, some way into it', () => {
    const bars = takeBars(emptyScore('piano', 2), 0, 8 * QUARTER)
    assert.deepEqual(takePlace(bars, 5.5 * QUARTER), {
      measure: 1,
      tick: 1.5 * QUARTER,
    })
  })
})

describe('a take on its own', () => {
  const options = {
    id: 'take',
    title: 'Whistled',
    instrument: 'recorder',
    key: { fifths: 1, mode: 'major' },
    time: { beats: 3, beatType: 4 },
  } as const

  test('is written as a new score, in its time, its key, and its tempo', () => {
    const notes = [
      { midi: 79, start: 0.02, end: 0.45 },
      { midi: 78, start: 0.55, end: 0.7 },
      { midi: 76, start: 0.76, end: 0.98 },
      { midi: 74, start: 1.04, end: 1.5 },
      { midi: 79, start: 1.5, end: 2.9 },
    ]
    const taken = newTakeScore({ notes, tempo: 120, grid: 'eighth' }, options)
    assert.deepEqual(written(taken.score), [
      [['G5 quarter', 'F#5 eighth', 'E5 eighth', 'D5 quarter']],
      [['G5 half.']],
    ])
    assert.equal(taken.score.measures[0]?.tempo, 120)
    assert.equal(taken.score.title, 'Whistled')
    assert.equal(taken.missing, 0)
    assert.equal(Math.round(taken.moved * 1000), 50)
  })

  test('has a pickup for what is played before the first beat', () => {
    const notes = [
      { midi: 74, start: -0.52, end: -0.02 },
      { midi: 79, start: 0, end: 1.5 },
    ]
    const { score } = newTakeScore(
      { notes, tempo: 120, grid: 'eighth' },
      options,
    )
    assert.deepEqual(written(score), [[['D5 quarter']], [['G5 half.']]])
    assert.equal(score.measures[0]?.pickup, true)
  })

  test('leaves out the measures before its first note', () => {
    const notes = [{ midi: 79, start: 3.5, end: 4 }]
    const { score } = newTakeScore(
      { notes, tempo: 120, grid: 'eighth' },
      options,
    )
    assert.deepEqual(written(score), [
      [['rest quarter', 'G5 quarter', 'rest quarter']],
    ])
  })

  test('is moved by octaves onto its instrument, and says which notes gave way', () => {
    const notes = [
      { midi: 55, start: 0, end: 0.5 },
      { midi: 57, start: 0.05, end: 0.2 },
      { midi: 59, start: 0.5, end: 1 },
    ]
    const taken = newTakeScore({ notes, tempo: 120, grid: 'eighth' }, options)
    assert.equal(taken.octaves, 2)
    assert.equal(taken.missing, 1)
    assert.deepEqual(written(taken.score), [
      [['G5 quarter', 'B5 quarter', 'rest quarter']],
    ])
  })

  test('has its first note on the beat, a little early, whatever its shortest note', () => {
    const notes = [
      { midi: 79, start: -0.1, end: 0.5 },
      { midi: 81, start: 0.5, end: 1.5 },
    ]
    for (const grid of ['eighth', 'triplet'] as const) {
      const taken = newTakeScore({ notes, tempo: 120, grid }, options)
      assert.deepEqual(written(taken.score), [[['G5 quarter', 'A5 half']]])
      assert.equal(taken.missing, 0)
    }
  })

  test('keeps the longest of the notes that sound together, and counts those that are written shorter', () => {
    // Four notes of a chord, one after another, that all ring on to the end.
    const notes = [48, 52, 55, 59].map((midi, beat) => ({
      midi,
      start: beat * 0.5,
      end: 2,
    }))
    const take = { notes, tempo: 120, grid: 'eighth' as const }
    const time = { beats: 4, beatType: 4 } as const
    const key = { fifths: 0, mode: 'major' } as const
    const piano = newTakeScore(take, {
      ...options,
      instrument: 'piano',
      time,
      key,
    })
    assert.deepEqual(written(piano.score, 1), [
      [
        ['rest quarter', 'E3 quarter', 'G3 quarter', 'B3 quarter'],
        ['C3 whole'],
      ],
    ])
    assert.equal(piano.shorter, 2)
    const recorder = newTakeScore(take, { ...options, time, key })
    assert.deepEqual(written(recorder.score), [
      [['C5 quarter', 'E5 quarter', 'G5 quarter', 'B5 quarter']],
    ])
    assert.equal(recorder.shorter, 3)
  })

  test('has one voice for a chord whose keys are not let go at once', () => {
    const notes = [
      { midi: 60, start: 0, end: 0.5 },
      { midi: 64, start: 0.01, end: 0.27 },
      { midi: 67, start: 0.5, end: 1.5 },
    ]
    const { score, shorter } = newTakeScore(
      { notes, tempo: 120, grid: 'eighth' },
      { ...options, instrument: 'guitar' },
    )
    assert.deepEqual(written(score), [[['C4+E4 quarter', 'G4 half']]])
    assert.equal(shorter, 0)
  })

  test('is written in two hands for a piano', () => {
    const notes = [
      { midi: 48, start: 0, end: 1.4 },
      { midi: 72, start: 0, end: 0.5 },
      { midi: 76, start: 0.5, end: 1.4 },
    ]
    const { score } = newTakeScore(
      { notes, tempo: 120, grid: 'eighth' },
      { ...options, instrument: 'piano' },
    )
    assert.deepEqual(written(score, 0), [[['C5 quarter', 'E5 half']]])
    assert.deepEqual(written(score, 1), [[['C3 half.']]])
  })
})
