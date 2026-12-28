import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  ACCIDENTAL_TEXT,
  newScore,
  setPickup,
  setRecorderSize,
  takeBars,
  takeClick,
  takePlace,
  TICKS_PER_QUARTER,
  writeEvents,
  writeLine,
  writeTake,
  writeTwoHands,
  type Event,
  type Instrument,
  type PlayedNote,
  type Score,
  type TimeSignature,
} from '../src/index.ts'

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
