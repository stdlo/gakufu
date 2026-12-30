// Which notes of a measure show an accidental.

import {
  eventStarts,
  keyAlter,
  staffPosition,
  type Alter,
  type KeySignature,
  type Pitch,
  type Score,
} from '@gakufu/core'
import { measuresOf, partOf, type StaffSlot } from './staff.ts'
import { tiesFrom, type NotePlace } from './ties.ts'

// A note of a measure, or one of the small notes before an event, which
// `note` then counts among.
type Placed = Omit<NotePlace, 'staff' | 'pitch'> & {
  pitch: Pitch
  isGrace?: true
}

function placeKey({
  voice,
  event,
  note,
}: Pick<NotePlace, 'voice' | 'event' | 'note'>): string {
  return `${voice}:${event}:${note}`
}

// A measure's notes in the order they sound, across its voices, the small
// notes before an event ahead of its own.
function inOrder(score: Score, slot: StaffSlot, measure: number): Placed[] {
  return (measuresOf(score, slot)[measure]?.voices ?? [])
    .flatMap((inVoice, voice) => {
      const starts = eventStarts(inVoice)
      return inVoice.events.map(({ notes, grace }, event) => ({
        voice,
        event,
        notes,
        grace: grace?.pitches ?? [],
        start: starts[event] ?? 0,
      }))
    })
    .toSorted((a, b) => a.start - b.start)
    .flatMap(({ voice, event, notes, grace }) => [
      ...grace.map((pitch, note): Placed => ({
        voice,
        event,
        note,
        pitch,
        isGrace: true,
      })),
      ...notes.map((pitch, note) => ({ voice, event, note, pitch })),
    ])
}

// The places on the staff whose last note in a measure was raised or
// lowered against the key, with that alteration.
function alteredIn(
  score: Score,
  slot: StaffSlot,
  measure: number,
): Map<number, Alter> {
  const key = score.measures[measure]?.key
  const altered = new Map<number, Alter>()
  if (!key) return altered
  for (const { pitch } of inOrder(score, slot, measure)) {
    if (pitch.alter === keyAlter(key, pitch.step)) {
      altered.delete(staffPosition(pitch))
    } else {
      altered.set(staffPosition(pitch), pitch.alter)
    }
  }
  return altered
}

// The notes of a staff's measure that a tie leads to from a note written
// the same way.
function tiedInto(score: Score, slot: StaffSlot, measure: number): Set<string> {
  const part = partOf(score, slot)
  const ends = [measure - 1, measure].flatMap((start) =>
    tiesFrom(part, start).flatMap(({ from, to }) => {
      const isHere = to?.staff === slot.staff && to.isInNext === start < measure
      return isHere && to.pitch?.step === from.pitch?.step ? [to] : []
    }),
  )
  return new Set(ends.map(placeKey))
}

// Whether each note of each event of each voice of a measure shows its
// accidental, and each small note before each event. One lasts to the end of
// its measure, on its own line or space, and the first note there of the next
// measure shows that it no longer holds. A note a tie leads to takes none and
// changes nothing for the notes after it.
export function accidentalsOf(
  score: Score,
  slot: StaffSlot,
  measure: number,
  key: KeySignature,
): { notes: boolean[][][]; grace: boolean[][][] } {
  const voices = measuresOf(score, slot)[measure]?.voices ?? []
  const notes = voices.map(({ events }) =>
    events.map((event) => event.notes.map(() => false)),
  )
  const grace = voices.map(({ events }) =>
    events.map((event) => (event.grace?.pitches ?? []).map(() => false)),
  )
  const tied = tiedInto(score, slot, measure)
  const before = alteredIn(score, slot, measure - 1)
  const inForce = new Map<number, Alter>()
  for (const place of inOrder(score, slot, measure)) {
    if (!place.isGrace && tied.has(placeKey(place))) continue
    const { pitch } = place
    const position = staffPosition(pitch)
    const now = inForce.get(position)
    const isNeeded = pitch.alter !== (now ?? keyAlter(key, pitch.step))
    // The barline has already done this, and it is easily missed.
    const isReminder =
      now === undefined &&
      before.has(position) &&
      before.get(position) !== pitch.alter
    inForce.set(position, pitch.alter)
    const shown = (place.isGrace ? grace : notes)[place.voice]?.[place.event]
    if (shown) shown[place.note] = isNeeded || isReminder
  }
  return { notes, grace }
}
