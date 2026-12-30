// A line of a part taken out of its score into a new one, for the same
// instrument or for another: one hand of a piano, or one voice of it.

import { produce } from 'immer'
import { mapClefs } from './clefs.ts'
import { asFirstVoice } from './fill.ts'
import {
  emptyStaffBeside,
  giveInstrument,
  notesIn,
} from './instrumentChange.ts'
import { HOME_CLEFS } from './measures.ts'
import {
  measureMetaAt,
  partAt,
  type Event,
  type Instrument,
  type Note,
  type Score,
  type StaffMeasure,
} from './model.ts'
import { midiNumber } from './pitch.ts'
import { repairVoice } from './repair.ts'
import { CLEF_SOUNDS } from './staff.ts'
import { moveUnchecked } from './take/unsure.ts'
import { measureTicks, voiceTicks } from './ticks.ts'
import { MAX_VOICES } from './write.ts'

// A staff of a part, and one of its voices or, with none named, all of them.
export type Line = { part: number; staff: number; voice?: number }

// Which note of a chord an instrument that sounds one at a time is given.
export type ChordNote = 'highest' | 'lowest'

// The voices of a staff that have notes, the upper one first.
function voicesWithNotes(measures: StaffMeasure[]): number[] {
  const voices = new Set(
    measures.flatMap((measure) =>
      measure.voices.flatMap(({ events }, voice) =>
        events.some(({ notes }) => notes.length > 0) ? [voice] : [],
      ),
    ),
  )
  return [...voices].toSorted((a, b) => a - b)
}

// Every line of a score that can be taken, from the top of the page down:
// each voice that has notes, and after the voices of a staff that has two,
// the whole staff. A score with no notes has its first staff.
export function linesOfScore(score: Score): Line[] {
  const lines = score.parts.flatMap((part, partIndex) =>
    part.staves.flatMap(({ measures }, staff): Line[] => {
      const at = { part: partIndex, staff }
      const voices = voicesWithNotes(measures)
      const each = voices.map((voice) => ({ ...at, voice }))
      return voices.length > 1 ? [...each, at] : each
    }),
  )
  return lines.length > 0 ? lines : [{ part: 0, staff: 0, voice: 0 }]
}

// One voice of a measure, as the first of a staff of its own: it has rests
// where it was silent and the voice beside it was not. A pickup measure is as
// long as its longest voice.
function alone(
  score: Score,
  index: number,
  measure: StaffMeasure,
  voice: number,
): Event[] {
  const events = measure.voices[voice]?.events ?? []
  if (voice === 0) return events
  const { pickup, time } = measureMetaAt(score, index)
  const length = pickup
    ? Math.max(...measure.voices.map(voiceTicks))
    : measureTicks(time)
  return asFirstVoice(events, length, time)
}

function oneNote({ notes }: Event, which: ChordNote): Note[] {
  const sorted = notes.toSorted((a, b) => midiNumber(a) - midiNumber(b))
  const note = which === 'highest' ? sorted.at(-1) : sorted[0]
  return note ? [note] : []
}

// A new score, under the old one's id, of one line alone: what is written on
// its notes stays with them, and its measures keep their times, keys, tempos,
// and repeats. The line of a part for the same instrument is as it was, a
// piano's hand on its own staff. For another instrument it is written under
// that one's clef from end to end, whatever clefs it changed between, with no
// octave lines. From a treble clef the page reads as it did under the first of
// them. From a bass clef no other instrument's page can, so the notes stay
// where they sound. `octaves` moves them from there. With `chordNote` each
// chord gives that note alone.
export function takeLine(
  score: Score,
  line: Line,
  to: { instrument: Instrument; octaves?: number; chordNote?: ChordNote },
): Score {
  const { instrument, octaves = 0, chordNote } = to
  const from = partAt(score, line.part)
  const [home] = HOME_CLEFS[instrument]
  const first = from.staves[line.staff]?.measures[0]
  if (!home || !first) throw new RangeError(`No staff ${line.staff}`)
  const isSame = from.instrument === instrument
  const keepsSound = isSame || first.clef === 'bass'
  const sounds = keepsSound ? 0 : CLEF_SOUNDS[home] - CLEF_SOUNDS[first.clef]
  // A piano's line keeps the staff it was on, and any other goes on the
  // upper one.
  const place = isSame ? line.staff : 0
  const taken = produce(score, (draft) => {
    const part = partAt(draft, line.part)
    const staff = part.staves[line.staff]
    if (!staff) return
    staff.measures.forEach((measure, index) => {
      moveUnchecked(measure, () => {
        if (line.voice !== undefined) {
          const events = alone(draft, index, measure, line.voice)
          measure.voices = [{ events }]
        }
        if (chordNote) {
          for (const event of measure.voices.flatMap(({ events }) => events)) {
            event.notes = oneNote(event, chordNote)
          }
        }
        for (const note of notesIn(measure)) note.octave += sounds + octaves
      })
      if (!isSame) mapClefs(measure, () => home)
      // What was passed as right was so for the old instrument.
      delete measure.passed
    })
    if (!isSame) {
      delete staff.octaveLines
      giveInstrument(part, staff, instrument)
    }
    part.staves = HOME_CLEFS[instrument].map((clef, index) =>
      index === place ? staff : emptyStaffBeside(draft, staff, clef),
    )
    draft.parts = [part]
    // The pages the score was read from stay with it alone.
    for (const meta of draft.measures) delete meta.recognized
  })
  // A tie to a note that was not taken, and a mark whose other end was in
  // another voice, are joined to nothing.
  let repaired = taken
  for (let voice = 0; voice < MAX_VOICES; voice += 1) {
    const at = { part: 0, staff: place, measure: 0, voice }
    repaired = repairVoice(repaired, at, () => true)
  }
  return repaired
}
