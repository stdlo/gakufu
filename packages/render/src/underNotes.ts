// What a learner's rows say under each note of a part's first staff: its
// name, and how it is fingered on a recorder.

import {
  clefsOfEvents,
  eventStarts,
  midiNumber,
  staffMeasureAt,
  type Note,
  type Part,
  type Score,
  type StaffMeasure,
} from '@gakufu/core'
import {
  recorderNote,
  soundedOnRecorder,
  type Fingering,
  type Recorder,
} from '@gakufu/theory'
import { pitchName } from './accidentalSigns.ts'
import { partOf, type StaffSlot } from './staff.ts'
import { tiesFrom } from './ties.ts'

// The recorder most beginners have, for a part that names none.
const SOPRANO: Recorder = { size: 'soprano', system: 'baroque' }

export type UnderNote = {
  // The event it stands under.
  voice: number
  event: number
  // The highest note's first.
  names: string[]
  // Nothing where no note is struck, or the row is off.
  fingering: Fingering | 'off the instrument' | undefined
}

type PlacedNote = { voice: number; event: number; note: number; pitch: Note }

// The notes of a measure that start together, in whichever voice, highest
// first: whoever plays from the staff reads them as one chord.
function struckTogether({ voices }: StaffMeasure): PlacedNote[][] {
  const placed = voices.flatMap((inVoice, voice) => {
    const starts = eventStarts(inVoice)
    return inVoice.events.flatMap(({ notes }, event) =>
      notes.map((pitch, note) => ({
        start: starts[event] ?? 0,
        at: { voice, event, note, pitch },
      })),
    )
  })
  return [...Map.groupBy(placed, ({ start }) => start).values()].map((chord) =>
    chord
      .map(({ at }) => at)
      .toSorted((a, b) => midiNumber(b.pitch) - midiNumber(a.pitch)),
  )
}

// The names of a chord's notes. Two voices on one note name it once.
function namesOf(chord: PlacedNote[]): string[] {
  const byPitch = new Map(
    chord.map(({ pitch }) => {
      const name = pitchName(pitch)
      return [`${name}${pitch.octave}`, name]
    }),
  )
  return [...byPitch.values()]
}

// The most names any note of a measure has under it.
export function mostNames(measure: StaffMeasure): number {
  return Math.max(
    0,
    ...struckTogether(measure).map((chord) => namesOf(chord).length),
  )
}

function placeKey(at: { voice: number; event: number; note: number }): string {
  return `${at.voice} ${at.event} ${at.note}`
}

// The notes of a measure of a staff that a tie holds on from a note before.
function heldNotes(part: Part, staff: number, measure: number): Set<string> {
  return new Set(
    [
      ...tiesFrom(part, measure - 1).filter(({ to }) => to?.isInNext),
      ...tiesFrom(part, measure).filter(({ to }) => to && !to.isInNext),
    ].flatMap(({ to }) => (to?.staff === staff ? [placeKey(to)] : [])),
  )
}

export function underNotes(
  score: Score,
  slot: StaffSlot,
  index: number,
): UnderNote[] {
  const part = partOf(score, slot)
  if (slot.staff > 0 || (!part.showNoteNames && !part.showFingerings)) return []
  const measure = staffMeasureAt(score, { ...slot, measure: index })
  const recorder = part.recorder ?? SOPRANO
  const held = part.showFingerings
    ? heldNotes(part, slot.staff, index)
    : new Set<string>()
  const clefs = measure.voices.map((voice) => clefsOfEvents(measure, voice))
  const fingeringOf = (top: PlacedNote): UnderNote['fingering'] => {
    if (!part.showFingerings || held.has(placeKey(top))) return undefined
    const clef = clefs[top.voice]?.[top.event] ?? measure.clef
    const { problem, fingerings } = recorderNote(
      soundedOnRecorder(top.pitch, recorder, clef),
      recorder,
    )
    return problem ? 'off the instrument' : fingerings[0]
  }
  return struckTogether(measure).flatMap((chord) => {
    const [top] = chord
    if (!top) return []
    return {
      voice: top.voice,
      event: top.event,
      names: part.showNoteNames ? namesOf(chord) : [],
      fingering: fingeringOf(top),
    }
  })
}
