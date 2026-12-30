// What a part takes on and leaves behind when it becomes another
// instrument's, in its own score or in a new one.

import type { Draft } from 'immer'
import { emptyStaffMeasure, rest } from './fill.ts'
import { dropMarksOfAnother } from './markTable.ts'
import { newPartSettings } from './measures.ts'
import type {
  Clef,
  Event,
  Instrument,
  Note,
  Part,
  Pitch,
  Score,
  Staff,
  StaffMeasure,
} from './model.ts'
import { splitSpan, voiceTicks } from './ticks.ts'

export function notesIn({ voices }: StaffMeasure): Note[] {
  return voices.flatMap(({ events }) => events.flatMap(({ notes }) => notes))
}

// The pitches a measure is written with: its notes, and the small notes
// before them.
export function pitchesIn({ voices }: StaffMeasure): Pitch[] {
  return voices.flatMap(({ events }) =>
    events.flatMap(({ notes, grace }) => [...notes, ...(grace?.pitches ?? [])]),
  )
}

function eventsOf(staff: Staff): Event[] {
  return staff.measures.flatMap((measure) =>
    measure.voices.flatMap((voice) => voice.events),
  )
}

// Makes a part another instrument's, with the settings a new part for it
// starts with. `staff` is the one whose music it keeps, which loses what
// only the old instrument has.
export function giveInstrument(
  part: Draft<Part>,
  staff: Draft<Staff>,
  instrument: Instrument,
): void {
  // A string and fret are a guitar's, and a new guitar part's are worked
  // out from its tuning. Fingers are the old instrument's too: a piano's
  // five mean nothing on a recorder, which has a chart for each note, and
  // a guitar counts its fretting fingers from the index, not the thumb.
  // The sustain pedal is the piano's. Hairpins, like dynamics, are any
  // instrument's and stay.
  for (const event of eventsOf(staff)) dropMarksOfAnother(event, instrument)
  part.instrument = instrument
  delete part.hand
  delete part.tuning
  delete part.capo
  delete part.showTab
  delete part.recorder
  // The sound chosen was one for the old instrument's part.
  delete part.sound
  delete part.importedSound
  Object.assign(part, newPartSettings(instrument))
}

// A staff of rests under `clef` beside another. A pickup measure is as long
// as its notes, so its rests are as long as the other staff's.
export function emptyStaffBeside(
  score: Score,
  beside: Staff,
  clef: Clef,
): Staff {
  return {
    measures: score.measures.map((meta, index) => {
      if (!meta.pickup) return emptyStaffMeasure(clef, meta.time)
      const length = Math.max(
        0,
        ...(beside.measures[index]?.voices ?? []).map(voiceTicks),
      )
      const events = splitSpan(0, length).durations.map(rest)
      return { clef, voices: [{ events }] }
    }),
  }
}
