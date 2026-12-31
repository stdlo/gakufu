// A line of a part taken out of its score into a new one, for the same
// instrument or for another: one hand of a piano, or one voice of it.

import { produce } from 'immer'
import { mapClefs } from './clefs.ts'
import { asFirstVoice } from './fill.ts'
import {
  emptyStaffBeside,
  giveInstrument,
  pitchesIn,
} from './instrumentChange.ts'
import { HOME_CLEFS } from './measures.ts'
import {
  eventAt,
  isRest,
  measureMetaAt,
  partAt,
  type Event,
  type Instrument,
  type Note,
  type Score,
  type StaffMeasure,
  type VoiceRef,
} from './model.ts'
import { isBefore } from './navigate.ts'
import { midiNumber } from './pitch.ts'
import { eventsOf, repairVoice, type Placed } from './repair.ts'
import { CLEF_SOUNDS } from './staff.ts'
import { heldSyllables, sungIn } from './sungPlaces.ts'
import { moveUnchecked } from './take/unsure.ts'
import { measureTicks, voiceTicks } from './ticks.ts'
import { MAX_VOICES } from './write.ts'

// A staff of a part, and one of its voices or, with none named, all of them.
export type Line = { part: number; staff: number; voice?: number }

// Which note of a chord an instrument that sounds one at a time is given.
export type ChordNote = 'highest' | 'lowest'

// The voices of a staff that have notes or slashes, the upper one first.
function voicesWithNotes(measures: StaffMeasure[]): number[] {
  const voices = new Set(
    measures.flatMap((measure) =>
      measure.voices.flatMap(({ events }, voice) =>
        events.some((event) => !isRest(event)) ? [voice] : [],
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

// The score with one note left of each chord of a staff.
function withOneNote(score: Score, staff: number, which: ChordNote): Score {
  return produce(score, (draft) => {
    for (const measure of partAt(draft, 0).staves[staff]?.measures ?? []) {
      moveUnchecked(measure, () => {
        for (const event of measure.voices.flatMap(({ events }) => events)) {
          event.notes = oneNote(event, which)
          // One note is not rolled.
          delete event.arpeggio
        }
      })
    }
  })
}

// Mends what a voice's chords held together, once each has one note left. A
// tie goes where the next chord had its note and gave another: a repair after
// an edit leaves such a tie at a repeat's end, as one that may lead back to
// the start. A syllable still lasts to the note it lasted to, over more
// places or fewer, since a tie gone makes a place to sing at and a chord
// reduced to its tied note takes one away.
function joinAsInChords(chords: Score, single: Score, at: VoiceRef): Score {
  const before = eventsOf(chords, at)
  const after = eventsOf(single, at)
  const isIn = (next: Placed | undefined, note: Note) =>
    next?.event.notes.some((one) => midiNumber(one) === midiNumber(note))
  const measuresOf = (score: Score) =>
    partAt(score, at.part).staves[at.staff]?.measures ?? []
  const places = sungIn(measuresOf(single), at.voice)
  return produce(single, (draft) => {
    after.forEach(({ ref, event }, index) => {
      event.notes.forEach((note, noteIndex) => {
        const isLost =
          note.tieToNext &&
          isIn(before[index + 1], note) &&
          !isIn(after[index + 1], note)
        if (isLost) delete eventAt(draft, ref).notes[noteIndex]?.tieToNext
      })
    })
    for (const held of heldSyllables(measuresOf(chords), at.voice)) {
      const { from, to, over, lyric } = held
      const { length } = places.filter(
        (place) => isBefore(from, place) && !isBefore(to, place),
      )
      const syllable = eventAt(draft, { ...at, ...from }).lyrics?.find(
        ({ verse }) => verse === lyric.verse,
      )
      if (!syllable || length === over.length) continue
      if (length > 0) syllable.heldOver = length
      else delete syllable.heldOver
    }
  })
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
  // A piano's line keeps the staff it was on, and any other has one alone.
  const place = isSame ? line.staff : 0
  const chords = produce(score, (draft) => {
    const part = partAt(draft, line.part)
    const staff = part.staves[line.staff]
    if (!staff) return
    staff.measures.forEach((measure, index) => {
      moveUnchecked(measure, () => {
        if (line.voice !== undefined) {
          const events = alone(draft, index, measure, line.voice)
          measure.voices = [{ events }]
        }
        for (const pitch of pitchesIn(measure)) {
          pitch.octave += sounds + octaves
        }
      })
      if (!isSame) mapClefs(measure, () => home)
      // What was passed as right was so for the old instrument.
      delete measure.passed
    })
    if (!isSame) {
      delete staff.octaveLines
      giveInstrument(part, staff, instrument)
    }
    // A hand of a piano that has two staves stands beside an empty one.
    part.staves = isSame
      ? part.staves.map((_, index) =>
          index === place
            ? staff
            : emptyStaffBeside(draft, staff, HOME_CLEFS.piano[index] ?? home),
        )
      : [staff]
    draft.parts = [part]
    // The pages the score was read from stay with it alone, and so does which
    // measures were compared with them.
    for (const meta of draft.measures) {
      delete meta.recognized
      delete meta.compared
    }
  })
  let taken = chordNote ? withOneNote(chords, place, chordNote) : chords
  for (let voice = 0; voice < MAX_VOICES; voice += 1) {
    const at = { part: 0, staff: place, measure: 0, voice }
    if (chordNote) taken = joinAsInChords(chords, taken, at)
    // A mark whose other end was in another voice is joined to nothing.
    taken = repairVoice(taken, at, () => true)
  }
  return taken
}
