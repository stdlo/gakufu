// Changes to what a part is written for: its instrument, and which
// recorder.

import { produce } from 'immer'
import { HOME_CLEFS } from './measures.ts'
import {
  STANDARD_GUITAR_TUNING,
  type Clef,
  type Instrument,
  type Part,
  type Score,
  type Staff,
} from './model.ts'
import { splitSpan, voiceTicks } from './ticks.ts'
import { emptyStaffMeasure, rest } from './write.ts'

// How many octaves above a plain treble clef's reading a treble clef's
// notes sound. Other clefs have no entry.
const TREBLE_SOUNDS: Partial<Record<Clef, number>> = {
  treble8vb: -1,
  treble: 0,
  treble8va: 1,
}

// Why a part can't become another instrument's.
export type InstrumentRefusal = 'lower staff has notes' | 'clef changes'

// Changes the instrument a part is written for. The page reads the same
// and the notes move to where the new instrument sounds them: a guitar an
// octave below a plain treble clef, a soprano recorder an octave above.
// A piano part gains an empty lower staff, and gives its lower staff up
// only when that holds no notes. A part whose staff changes clef along
// the way has no one octave to move by, and is refused too.
export function setInstrument(
  score: Score,
  partIndex: number,
  instrument: Instrument,
): Score | InstrumentRefusal {
  const part = score.parts[partIndex]
  if (!part) throw new RangeError(`No part ${partIndex}`)
  if (part.instrument === instrument) return score
  const [upper, ...lower] = part.staves
  const [home] = HOME_CLEFS[instrument]
  if (!upper || !home) throw new RangeError(`Part ${partIndex} has no staff`)
  if (instrument !== 'piano' && lower.some(hasNotes)) {
    return 'lower staff has notes'
  }
  const moves = new Set(upper.measures.map(({ clef }) => octavesTo(home, clef)))
  const [octaves = 0] = moves
  if (moves.size > 1) return 'clef changes'
  return produce(score, (draft) => {
    const changed = draft.parts[partIndex]
    const staff = changed?.staves[0]
    if (!changed || !staff) return
    for (const measure of staff.measures) {
      if (TREBLE_SOUNDS[measure.clef] !== undefined) measure.clef = home
      for (const voice of measure.voices) {
        for (const event of voice.events) {
          for (const note of event.notes) {
            note.octave += octaves
            // A string and fret are a guitar's, and a new guitar part's
            // are worked out from its tuning.
            delete note.string
            delete note.fret
          }
        }
      }
    }
    changed.instrument = instrument
    delete changed.tuning
    delete changed.capo
    delete changed.showTab
    delete changed.recorder
    if (instrument === 'guitar') changed.tuning = [...STANDARD_GUITAR_TUNING]
    if (instrument === 'recorder') {
      changed.recorder = { size: 'soprano', system: 'baroque' }
    }
    changed.staves =
      instrument === 'piano'
        ? [staff, changed.staves[1] ?? emptyBassStaff(draft, staff)]
        : [staff]
  })
}

function hasNotes(staff: Staff): boolean {
  return staff.measures.some((measure) =>
    measure.voices.some((voice) =>
      voice.events.some((event) => event.notes.length > 0),
    ),
  )
}

// How many octaves the notes under `clef` move for the page to read the
// same under the treble clef `home`. Notes under another clef stay.
function octavesTo(home: Clef, clef: Clef): number {
  const from = TREBLE_SOUNDS[clef]
  return from === undefined ? 0 : (TREBLE_SOUNDS[home] ?? 0) - from
}

// A staff of rests in the bass clef beside `upper`. A pickup measure is
// as long as its notes, so its rests are as long as the upper staff's.
function emptyBassStaff(score: Score, upper: Staff): Staff {
  return {
    measures: score.measures.map((meta, index) => {
      if (!meta.pickup) return emptyStaffMeasure('bass', meta.time)
      const length = Math.max(
        0,
        ...(upper.measures[index]?.voices ?? []).map(voiceTicks),
      )
      const events = splitSpan(0, length).durations.map(rest)
      return { clef: 'bass', voices: [{ events }] }
    }),
  }
}

type RecorderOf = NonNullable<Part['recorder']>

// Says how a recorder part is fingered. A part that is not a recorder's
// is left as it is.
export function setRecorderSystem(
  score: Score,
  partIndex: number,
  system: RecorderOf['system'],
): Score {
  return produce(score, (draft) => {
    const recorder = draft.parts[partIndex]?.recorder
    if (recorder) recorder.system = system
  })
}

// Changes which recorder a part is for. A soprano's music is written an
// octave below where it sounds and an alto's where it sounds, so the
// whole part moves an octave and its clef changes with it: the page
// reads the same, and it sounds as that recorder does. A soprano part
// under a plain treble clef, as an import leaves one, is taken as
// written and moved up to where it sounds. Undefined for a part that is
// not all under one of those two clefs, whose notes have no one octave
// to move by.
export function setRecorderSize(
  score: Score,
  partIndex: number,
  size: RecorderOf['size'],
): Score | undefined {
  const part = score.parts[partIndex]
  if (!part?.recorder) {
    throw new RangeError(`Part ${partIndex} is not a recorder part`)
  }
  const clefs = new Set(
    part.staves.flatMap((staff) => staff.measures.map(({ clef }) => clef)),
  )
  const [from] = clefs
  if (clefs.size !== 1 || (from !== 'treble' && from !== 'treble8va')) {
    return undefined
  }
  const to = size === 'soprano' ? 'treble8va' : 'treble'
  const octaves = from === to ? 0 : size === 'soprano' ? 1 : -1
  return produce(score, (draft) => {
    const changed = draft.parts[partIndex]
    if (!changed?.recorder) return
    changed.recorder.size = size
    if (octaves === 0) return
    for (const staff of changed.staves) {
      for (const measure of staff.measures) {
        measure.clef = to
        for (const voice of measure.voices) {
          for (const event of voice.events) {
            for (const note of event.notes) note.octave += octaves
          }
        }
      }
    }
  })
}
