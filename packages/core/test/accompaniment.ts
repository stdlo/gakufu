// A piano score of the shape an accompaniment read from a page often has,
// for the tests of taking rests out: 37 measures in 4/4. The right hand
// has a quarter rest, a three-note chord, a rest, and a chord, written low
// under the treble staff, and the left hand a low quarter note, a rest, a
// note, and a rest, far under the bass staff. Measures 21 to 28 have a
// melody in eighths and sixteenths, tied over each barline, over a left
// hand in quarters. Measure 1 has its chords in a second voice under a
// first voice of rests, and measure 32 has one chord in each voice.

import {
  newScore,
  type Duration,
  type DurationBase,
  type Event,
  type Note,
  type Score,
  type Step,
} from '../src/index.ts'

function value(base: DurationBase): Duration {
  return { base, dots: 0 }
}

// A note by its name: 'C3'.
function note(name: string): Note {
  return {
    step: name.charAt(0) as Step,
    alter: 0,
    octave: Number(name.slice(1)),
  }
}

// An event by its notes and its length: 'C3 E3 G3' and 'quarter'. No notes
// is a rest.
export function event(names: string, base: DurationBase): Event {
  const notes = names === '' ? [] : names.split(' ').map(note)
  return { duration: value(base), notes }
}

function rest(base: DurationBase): Event {
  return event('', base)
}

// The chord of each measure of the four-measure round, in two shapes, and
// the two notes under it.
const ROUND = [
  { chords: ['C3 E3 G3', 'E3 G3 C4'], bass: ['C1', 'G1'] },
  { chords: ['C3 E3 A3', 'E3 A3 C4'], bass: ['A0', 'E1'] },
  { chords: ['C3 F3 A3', 'F3 A3 C4'], bass: ['F1', 'C2'] },
  { chords: ['B2 D3 G3', 'D3 G3 B3'], bass: ['G1', 'D2'] },
]

function chordsOf(measure: number): Event[] {
  const [first = '', second = ''] = ROUND[measure % 4]?.chords ?? []
  return [
    rest('quarter'),
    event(first, 'quarter'),
    rest('quarter'),
    event(second, 'quarter'),
  ]
}

function bassOf(measure: number): Event[] {
  const [first = '', second = ''] = ROUND[measure % 4]?.bass ?? []
  return [
    event(first, 'quarter'),
    rest('quarter'),
    event(second, 'quarter'),
    rest('quarter'),
  ]
}

// The melody's two measures, each ending on the note the other starts on.
const TUNE = [
  ['D4', 'E4', 'G4', 'A4', 'G4', 'E4', 'C4'],
  ['C4', 'D4', 'E4', 'G4', 'E4', 'D4', 'D4'],
]
const TUNE_VALUES: DurationBase[] = [
  'quarter',
  'eighth',
  'eighth',
  'eighth',
  '16th',
  '16th',
  'quarter',
]

function tuneOf(measure: number, isLast: boolean): Event[] {
  const names = TUNE[measure % 2] ?? []
  return names.map((name, index) => {
    const one = event(name, TUNE_VALUES[index] ?? 'quarter')
    const isTied = index === names.length - 1 && !isLast
    return isTied
      ? { ...one, notes: [{ ...note(name), tieToNext: true }] }
      : one
  })
}

function walkingBassOf(measure: number): Event[] {
  const [first = '', second = ''] = ROUND[measure % 4]?.bass ?? []
  return [first, second, first, second].map((name) => event(name, 'quarter'))
}

const MELODY = { first: 20, last: 27 }

export function accompaniment(): Score {
  const score = newScore({
    id: 'accompaniment',
    title: 'Accompaniment',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 37,
  })
  const [upper, lower] = score.parts[0]?.staves ?? []
  upper?.measures.forEach((measure, index) => {
    const isMelody = index >= MELODY.first && index <= MELODY.last
    measure.voices = [
      {
        events: isMelody
          ? tuneOf(index, index === MELODY.last)
          : chordsOf(index),
      },
    ]
  })
  lower?.measures.forEach((measure, index) => {
    const isMelody = index >= MELODY.first && index <= MELODY.last
    measure.voices = [
      { events: isMelody ? walkingBassOf(index) : bassOf(index) },
    ]
  })
  const opening = upper?.measures[0]
  const split = upper?.measures[31]
  if (opening) {
    opening.voices = [
      {
        events: [rest('eighth'), rest('eighth'), rest('quarter'), rest('half')],
      },
      { events: chordsOf(0) },
    ]
  }
  if (split) {
    const [, early, , late] = chordsOf(31)
    split.voices = [
      { events: [rest('half'), rest('quarter'), ...(late ? [late] : [])] },
      { events: [rest('quarter'), ...(early ? [early] : []), rest('half')] },
    ]
  }
  return score
}
