// Where each tie leads. The model only says that a note is tied on; which
// note it is tied to follows from where the notes of its part stand.

import {
  eventStarts,
  midiNumber,
  voiceTicks,
  type Event,
  type Note,
  type Part,
} from '@gakufu/core'

// A note's place among those of one measure of a part. A slash is the one note
// of its event, with no pitch.
export type NotePlace = {
  staff: number
  voice: number
  event: number
  note: number
  pitch: Note | undefined
}

export type Tie = {
  from: NotePlace
  // The note it leads to, and whether that is in the next measure. None
  // when the two measures have no such note.
  to: (NotePlace & { isInNext: boolean }) | undefined
}

type Tieable = { pitch: Note | undefined; isTied: boolean }

type Placed = NotePlace &
  Tieable & {
    isInNext: boolean
    start: number
    end: number
  }

function tieablesOf({ notes, slash, slashTied }: Event): Tieable[] {
  if (slash) return [{ pitch: undefined, isTied: slashTied === true }]
  return notes.map((pitch) => ({ pitch, isTied: pitch.tieToNext === true }))
}

// Whether a tie from one could hold on to the other: the two sound the same,
// or are both slashes.
function isSameSound(a: Tieable, b: Tieable): boolean {
  if (!a.pitch || !b.pitch) return a.pitch === b.pitch
  return midiNumber(a.pitch) === midiNumber(b.pitch)
}

function placedNotes(part: Part, measure: number): Omit<Placed, 'isInNext'>[] {
  return part.staves.flatMap(({ measures }, staff) =>
    (measures[measure]?.voices ?? []).flatMap((inVoice, voice) => {
      const starts = eventStarts(inVoice)
      return inVoice.events.flatMap((written, event) =>
        tieablesOf(written).map((tieable, note) => ({
          ...tieable,
          staff,
          voice,
          event,
          note,
          start: starts[event] ?? 0,
          end: starts[event + 1] ?? 0,
        })),
      )
    }),
  )
}

// How far off a note is as the end of a tie: the first one after it, and
// of several at one time, the one in its own voice or else on its staff.
function compareEnds(from: NotePlace, a: Placed, b: Placed): number {
  const strangeness = (to: NotePlace) =>
    (to.staff === from.staff ? 0 : 2) + (to.voice === from.voice ? 0 : 1)
  return a.start - b.start || strangeness(a) - strangeness(b)
}

// The ties that leave the notes of a measure. A tie goes to the next note
// of the same sound in the part, in that measure or the one after it. That
// may be in another voice, or come after other notes, as when a chord is
// built up note by note.
export function tiesFrom(part: Part, measure: number): Tie[] {
  const here = placedNotes(part, measure)
  const tied = here.filter(({ isTied }) => isTied)
  if (tied.length === 0) return []
  const length = Math.max(
    ...part.staves.flatMap(({ measures }) =>
      (measures[measure]?.voices ?? []).map(voiceTicks),
    ),
  )
  const all: Placed[] = [
    ...here.map((note) => ({ ...note, isInNext: false })),
    ...placedNotes(part, measure + 1).map((note) => ({
      ...note,
      isInNext: true,
      start: note.start + length,
    })),
  ]
  return tied.map((from) => ({
    from,
    to: all
      .filter((to) => to.start >= from.end && isSameSound(to, from))
      .toSorted((a, b) => compareEnds(from, a, b))[0],
  }))
}
