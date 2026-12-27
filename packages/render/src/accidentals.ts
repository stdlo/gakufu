// Which notes of a measure show an accidental.

import {
  eventStarts,
  keyAlter,
  staffPosition,
  type Alter,
  type KeySignature,
  type Score,
} from '@gakufu/core'
import { measuresOf, partOf, type StaffSlot } from './staff.ts'
import { tiesFrom, type NotePlace } from './ties.ts'

// A courtesy accidental says again what the barline has already done: that
// an accidental of the measure before no longer holds.
export type Accidental = 'needed' | 'courtesy' | undefined

type Placed = Omit<NotePlace, 'staff'>

function placeKey({ voice, event, note }: Placed): string {
  return `${voice}:${event}:${note}`
}

// A measure's notes in the order they sound, across its voices.
function inOrder(score: Score, slot: StaffSlot, measure: number): Placed[] {
  return (measuresOf(score, slot)[measure]?.voices ?? [])
    .flatMap((inVoice, voice) => {
      const starts = eventStarts(inVoice)
      return inVoice.events.map(({ notes }, event) => ({
        voice,
        event,
        notes,
        start: starts[event] ?? 0,
      }))
    })
    .toSorted((a, b) => a.start - b.start)
    .flatMap(({ voice, event, notes }) =>
      notes.map((pitch, note) => ({ voice, event, note, pitch })),
    )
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
      return isHere && to.pitch.step === from.pitch.step ? [to] : []
    }),
  )
  return new Set(ends.map(placeKey))
}

// The accidental of each note of each event of each voice of a measure.
// One lasts to the end of its measure, on its own line or space. A note a
// tie leads to takes none and changes nothing for the notes after it.
export function accidentalsOf(
  score: Score,
  slot: StaffSlot,
  measure: number,
  key: KeySignature,
): Accidental[][][] {
  const voices = measuresOf(score, slot)[measure]?.voices ?? []
  const shown = voices.map(({ events }) =>
    events.map(({ notes }) => notes.map((): Accidental => undefined)),
  )
  const tied = tiedInto(score, slot, measure)
  const before = alteredIn(score, slot, measure - 1)
  const inForce = new Map<number, Alter>()
  for (const place of inOrder(score, slot, measure)) {
    if (tied.has(placeKey(place))) continue
    const { voice, event, note, pitch } = place
    const position = staffPosition(pitch)
    const now = inForce.get(position)
    let accidental: Accidental
    if (pitch.alter !== (now ?? keyAlter(key, pitch.step))) {
      accidental = 'needed'
    } else if (now === undefined && before.has(position)) {
      accidental = before.get(position) === pitch.alter ? undefined : 'courtesy'
    }
    inForce.set(position, pitch.alter)
    const notes = shown[voice]?.[event]
    if (notes) notes[note] = accidental
  }
  return shown
}
