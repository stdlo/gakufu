// Three short scores written for Gakufu, one for each instrument, used by
// its tests and as the scores a new library opens with.

import {
  SCHEMA_VERSION,
  STANDARD_GUITAR_TUNING,
  type Duration,
  type DurationBase,
  type Event,
  type MeasureMeta,
  type Note,
  type Score,
  type StaffMeasure,
  type Step,
} from './model.ts'

const C_MAJOR_COMMON_TIME: MeasureMeta = {
  time: { beats: 4, beatType: 4 },
  key: { fifths: 0, mode: 'major' },
}

function duration(base: DurationBase, dots: 0 | 1 = 0): Duration {
  return { base, dots }
}

const STEPS: Step[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B']

// 'E4' or 'G3': a natural note and its octave.
function natural(name: string): Note {
  const step = STEPS.find((candidate) => name.startsWith(candidate))
  if (!step) throw new RangeError(`${name} names no note`)
  return { step, alter: 0, octave: Number(name.slice(1)) }
}

function play(names: string, base: DurationBase, dots: 0 | 1 = 0): Event {
  return {
    duration: duration(base, dots),
    notes: names.split(' ').map(natural),
  }
}

// The same, tied to the same notes after it.
function held(names: string, base: DurationBase, dots: 0 | 1 = 0): Event {
  const event = play(names, base, dots)
  return {
    ...event,
    notes: event.notes.map((note) => ({ ...note, tieToNext: true })),
  }
}

function measure(clef: StaffMeasure['clef'], events: Event[]): StaffMeasure {
  return { clef, voices: [{ events }] }
}

function quarters(names: string): Event[] {
  return names.split(' ').map((name) => play(name, 'quarter'))
}

const ODE_OPENING = [
  quarters('E4 E4 F4 G4'),
  quarters('G4 F4 E4 D4'),
  quarters('C4 C4 D4 E4'),
]

function odeCadence(first: string, second: string): Event[] {
  return [
    play(first, 'quarter', 1),
    play(second, 'eighth'),
    play(second, 'half'),
  ]
}

const C_CHORD = 'C3 E3 G3'
const G_CHORD = 'B2 D3 G3'

function wholeChord(names: string): Event[] {
  return [play(names, 'whole')]
}

function halfChords(first: string, second: string): Event[] {
  return [play(first, 'half'), play(second, 'half')]
}

export function odeToJoy(): Score {
  const rightHand: Event[][] = [
    ...ODE_OPENING,
    odeCadence('E4', 'D4'),
    ...ODE_OPENING,
    odeCadence('D4', 'C4'),
    quarters('D4 D4 E4 C4'),
    [
      play('D4', 'quarter'),
      play('E4', 'eighth'),
      play('F4', 'eighth'),
      play('E4', 'quarter'),
      play('C4', 'quarter'),
    ],
    [
      play('D4', 'quarter'),
      play('E4', 'eighth'),
      play('F4', 'eighth'),
      play('E4', 'quarter'),
      play('D4', 'quarter'),
    ],
    [play('C4', 'quarter'), play('D4', 'quarter'), play('G3', 'half')],
    ...ODE_OPENING,
    odeCadence('D4', 'C4'),
  ]
  const leftHand: Event[][] = [
    wholeChord(C_CHORD),
    wholeChord(G_CHORD),
    wholeChord(C_CHORD),
    wholeChord(G_CHORD),
    wholeChord(C_CHORD),
    wholeChord(G_CHORD),
    wholeChord(C_CHORD),
    halfChords(G_CHORD, C_CHORD),
    wholeChord(G_CHORD),
    wholeChord(C_CHORD),
    wholeChord(G_CHORD),
    wholeChord(G_CHORD),
    wholeChord(C_CHORD),
    wholeChord(G_CHORD),
    wholeChord(C_CHORD),
    halfChords(G_CHORD, C_CHORD),
  ]
  return {
    id: 'sample-ode-to-joy',
    schemaVersion: SCHEMA_VERSION,
    title: 'Ode to Joy',
    composer: 'Ludwig van Beethoven',
    parts: [
      {
        instrument: 'piano',
        staves: [
          { measures: rightHand.map((events) => measure('treble', events)) },
          { measures: leftHand.map((events) => measure('bass', events)) },
        ],
      },
    ],
    measures: rightHand.map((_, index) =>
      index === 0
        ? { ...C_MAJOR_COMMON_TIME, tempo: 108 }
        : C_MAJOR_COMMON_TIME,
    ),
  }
}

type Fretted = [name: string, string: number, fret: number]

function fretted([name, string, fret]: Fretted): Note {
  return { ...natural(name), string, fret }
}

const A_MINOR: Fretted[] = [
  ['A2', 5, 0],
  ['E3', 4, 2],
  ['A3', 3, 2],
  ['C4', 2, 1],
  ['E4', 1, 0],
]
const C_MAJOR: Fretted[] = [
  ['C3', 5, 3],
  ['E3', 4, 2],
  ['G3', 3, 0],
  ['C4', 2, 1],
  ['E4', 1, 0],
]
const G_MAJOR: Fretted[] = [
  ['G2', 6, 3],
  ['D3', 4, 0],
  ['G3', 3, 0],
  ['B3', 2, 0],
  ['G4', 1, 3],
]
const E_MINOR: Fretted[] = [
  ['E2', 6, 0],
  ['E3', 4, 2],
  ['G3', 3, 0],
  ['B3', 2, 0],
  ['E4', 1, 0],
]

// Up the five chord tones and back down three: eight eighth notes.
function arpeggio(chord: Fretted[]): Event[] {
  const order = [0, 1, 2, 3, 4, 3, 2, 1]
  return order.map((index) => {
    const tone = chord[index]
    if (!tone) throw new RangeError(`The chord has no tone ${index}`)
    return { duration: duration('eighth'), notes: [fretted(tone)] }
  })
}

export function guitarStudy(): Score {
  const bars: Event[][] = [
    arpeggio(A_MINOR),
    arpeggio(C_MAJOR),
    arpeggio(G_MAJOR),
    arpeggio(E_MINOR),
    arpeggio(A_MINOR),
    arpeggio(C_MAJOR),
    arpeggio(G_MAJOR),
    [{ duration: duration('whole'), notes: A_MINOR.map(fretted) }],
  ]
  return {
    id: 'sample-guitar-study',
    schemaVersion: SCHEMA_VERSION,
    title: 'Study in A minor',
    parts: [
      {
        instrument: 'guitar',
        staves: [
          { measures: bars.map((events) => measure('treble8vb', events)) },
        ],
        tuning: STANDARD_GUITAR_TUNING,
        showTab: true,
      },
    ],
    measures: bars.map((_, index) => ({
      time: { beats: 4, beatType: 4 },
      key: { fifths: 0, mode: 'minor' as const },
      ...(index === 0 ? { tempo: 80 } : {}),
    })),
  }
}

function longThenTwo(first: string, second: string, third: string): Event[] {
  return [play(first, 'half'), play(second, 'eighth'), play(third, 'eighth')]
}

function longThenShort(first: string, second: string): Event[] {
  return [play(first, 'half'), play(second, 'quarter')]
}

// The tune is called New Britain. A soprano recorder plays it from its low
// D to the D above, with no sharp or flat.
export function amazingGrace(): Score {
  const lines: Event[][] = [
    [play('D5', 'quarter')],
    longThenTwo('G5', 'B5', 'G5'),
    longThenShort('B5', 'A5'),
    longThenShort('G5', 'E5'),
    longThenShort('D5', 'D5'),
    longThenTwo('G5', 'B5', 'G5'),
    longThenShort('B5', 'A5'),
    [held('D6', 'half', 1)],
    longThenShort('D6', 'B5'),
    longThenTwo('D6', 'B5', 'G5'),
    longThenShort('B5', 'A5'),
    longThenShort('G5', 'E5'),
    longThenShort('D5', 'D5'),
    longThenTwo('G5', 'B5', 'G5'),
    longThenShort('B5', 'A5'),
    [held('G5', 'half', 1)],
    [play('G5', 'half')],
  ]
  return {
    id: 'sample-amazing-grace',
    schemaVersion: SCHEMA_VERSION,
    title: 'Amazing Grace',
    composer: 'Traditional',
    parts: [
      {
        instrument: 'recorder',
        staves: [
          { measures: lines.map((events) => measure('treble8va', events)) },
        ],
        recorder: { size: 'soprano', system: 'baroque' },
        showFingerings: true,
      },
    ],
    measures: lines.map((_, index) => ({
      time: { beats: 3, beatType: 4 },
      key: { fifths: 1, mode: 'major' as const },
      ...(index === 0 ? { pickup: true, tempo: 88 } : {}),
    })),
  }
}
