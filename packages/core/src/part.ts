// Changes to what a part is written for: its instrument, and which
// recorder.

import { produce } from 'immer'
import { clefsIn, mapClefs } from './clefs.ts'
import { dropMarksOfAnother } from './markTable.ts'
import { HOME_CLEFS, isEmpty, newPartSettings } from './measures.ts'
import {
  type Clef,
  type Event,
  HIGHEST_OCTAVE,
  type ImportedSound,
  type Instrument,
  LOWEST_OCTAVE,
  type Note,
  type Part,
  type Pitch,
  type Score,
  type Sound,
  type Staff,
  type StaffMeasure,
} from './model.ts'
import { CLEF_SOUNDS } from './staff.ts'
import { moveUnchecked } from './take/unsure.ts'
import { splitSpan, voiceTicks } from './ticks.ts'
import { emptyStaffMeasure, rest } from './fill.ts'

// Why a part can't become another instrument's.
export type InstrumentRefusal =
  | 'lower staff is in use'
  | 'clef changes'
  | 'bass clef'
  | 'out of range'

// Changes the instrument a part is written for. The page reads the same
// and the notes move to where the new instrument sounds them: a guitar an
// octave below a plain treble clef, a soprano recorder an octave above.
// A piano part gains an empty lower staff, and gives up the staff that has
// nothing written on it, when one has not. A recorder or guitar part is not
// written in the bass clef, and a part whose staff changes clef along
// the way has no one octave to move by, so both are refused. A staff keeps
// its octave lines, which move what is written under them as before, and a
// staff that is given up takes its own with it.
export function setInstrument(
  score: Score,
  partIndex: number,
  instrument: Instrument,
): Score | InstrumentRefusal {
  const part = score.parts[partIndex]
  if (!part) throw new RangeError(`No part ${partIndex}`)
  if (part.instrument === instrument) return score
  const inUse = part.staves.filter((staff) => !staff.measures.every(isEmpty))
  const music = inUse[0] ?? part.staves[0]
  const [home] = HOME_CLEFS[instrument]
  if (!music || !home) throw new RangeError(`Part ${partIndex} has no staff`)
  if (instrument !== 'piano') {
    if (inUse.length > 1) return 'lower staff is in use'
    if (clefsOf(music).includes('bass')) return 'bass clef'
  }
  const moves = new Set(
    clefsOf(music).map((clef) =>
      clef === 'bass' ? 0 : CLEF_SOUNDS[home] - CLEF_SOUNDS[clef],
    ),
  )
  const [octaves = 0] = moves
  if (moves.size > 1) return 'clef changes'
  if (!staysInRange(music, octaves)) return 'out of range'
  return produce(score, (draft) => {
    const changed = draft.parts[partIndex]
    const staff = changed?.staves[part.staves.indexOf(music)]
    if (!changed || !staff) return
    moveOctaves(staff, octaves, (clef) => (clef === 'bass' ? clef : home))
    // A string and fret are a guitar's, and a new guitar part's are worked
    // out from its tuning. Fingers are the old instrument's too: a piano's
    // five mean nothing on a recorder, which has a chart for each note, and
    // a guitar counts its fretting fingers from the index, not the thumb.
    // The sustain pedal is the piano's. Hairpins, like dynamics, are any
    // instrument's and stay.
    for (const event of eventsOf(staff)) dropMarksOfAnother(event, instrument)
    changed.instrument = instrument
    delete changed.tuning
    delete changed.capo
    delete changed.showTab
    delete changed.recorder
    // The sound chosen was one for the old instrument's part.
    delete changed.sound
    delete changed.importedSound
    Object.assign(changed, newPartSettings(instrument))
    changed.staves =
      instrument === 'piano'
        ? [staff, changed.staves[1] ?? emptyBassStaff(draft, staff)]
        : [staff]
  })
}

function notesIn({ voices }: StaffMeasure): Note[] {
  return voices.flatMap(({ events }) => events.flatMap(({ notes }) => notes))
}

// The pitches a measure is written with: its notes, and the small notes
// before them.
function pitchesIn({ voices }: StaffMeasure): Pitch[] {
  return voices.flatMap(({ events }) =>
    events.flatMap(({ notes, grace }) => [...notes, ...(grace?.pitches ?? [])]),
  )
}

function eventsOf(staff: Staff): Event[] {
  return staff.measures.flatMap((measure) =>
    measure.voices.flatMap((voice) => voice.events),
  )
}

// Every clef a staff is under, at a barline or inside a measure.
function clefsOf(staff: Staff): Clef[] {
  return staff.measures.flatMap(clefsIn)
}

function notesOf(staff: Staff): Note[] {
  return staff.measures.flatMap(notesIn)
}

// Which way an edit has put a note past the octaves one can be written in.
// Only the measures the edit changed are looked at: it left the others as
// they were.
export function pastWritableOctaves(
  score: Score,
  before: Score,
): 'low' | 'high' | undefined {
  const octaves = score.parts.flatMap((part, partIndex) =>
    part.staves.flatMap((staff, staffIndex) => {
      const old = before.parts[partIndex]?.staves[staffIndex]
      if (staff === old) return []
      return staff.measures
        .filter((measure, index) => measure !== old?.measures[index])
        .flatMap(notesIn)
        .map(({ octave }) => octave)
    }),
  )
  if (octaves.some((octave) => octave < LOWEST_OCTAVE)) return 'low'
  return octaves.some((octave) => octave > HIGHEST_OCTAVE) ? 'high' : undefined
}

function staysInRange(staff: Staff, octaves: number): boolean {
  return notesOf(staff).every(
    ({ octave }) =>
      octave + octaves >= LOWEST_OCTAVE && octave + octaves <= HIGHEST_OCTAVE,
  )
}

// Moves every note of a staff by octaves, and gives each measure the
// clef `clefFor` makes of its own.
function moveOctaves(
  staff: Staff,
  octaves: number,
  clefFor: (clef: Clef) => Clef,
): void {
  for (const measure of staff.measures) {
    mapClefs(measure, clefFor)
    moveUnchecked(measure, () => {
      for (const pitch of pitchesIn(measure)) pitch.octave += octaves
    })
  }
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
  const clefs = new Set(part.staves.flatMap(clefsOf))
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
    for (const staff of changed.staves) moveOctaves(staff, octaves, () => to)
  })
}

// The sound a part is played in: the one chosen for it, or else its
// instrument's own.
export function soundOf(part: Part): Sound | ImportedSound {
  return part.importedSound ?? part.sound ?? part.instrument
}

// Chooses the sound a part is played in. Its instrument's own is kept as
// no choice, so a part that goes back to it is as one that never chose.
export function setSound(
  score: Score,
  partIndex: number,
  sound: Sound | ImportedSound,
): Score {
  return produce(score, (draft) => {
    const part = draft.parts[partIndex]
    if (!part) throw new RangeError(`No part ${partIndex}`)
    delete part.sound
    delete part.importedSound
    if (typeof sound === 'object') part.importedSound = sound
    else if (sound !== part.instrument) part.sound = sound
  })
}
