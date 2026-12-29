// What a guitar's string does while it rings: a note that a finger hammers
// on, pulls off, or slides to is not plucked again, so it is the note
// before it that goes on sounding at another pitch.

import { legatoPairs, type Neck } from './legato.ts'
import type { EventRef } from './model.ts'
import type { PerformedNote, Played } from './performance.ts'
import { HELD_BEFORE_GLISSANDO } from './playedFigures.ts'

// A note's pitch going from where it was to another while it sounds, in a
// straight line from one moment of the performance to another, or at once
// where the two are the same.
export type PitchMove = {
  from: number
  to: number
  // In half steps, as a MIDI number counts them, which may lie between two.
  midi: number
  // The event of the written note it arrives at, where it is one.
  source?: EventRef
}

// A performed note with the first and the last of the written notes that
// ties join into it, each as its event and its place in it.
export type Strung = {
  note: PerformedNote
  first: Played
  firstPlace: number
  last: Played
  lastPlace: number
}

// The notes of a guitar's part as its strings sound them: each note that a
// finger goes on to is taken into the note it goes on from. An event that is
// not struck once to ring, as one with a tremolo is not, is left as it is.
export function onStrings(
  strung: Strung[],
  next: Map<Played, Played>,
  neck: Neck,
  ringsPlainly: (played: Played) => boolean,
): PerformedNote[] {
  const byPlace = new Map<Played, Strung[]>()
  for (const one of strung) {
    byPlace.set(one.first, [...(byPlace.get(one.first) ?? []), one])
  }
  // The note that sounds each written note, where that is not its own.
  const soundedBy = new Map<PerformedNote, PerformedNote>()
  for (const { note, last, lastPlace } of strung) {
    const after = next.get(last)
    if (!after || !ringsPlainly(last) || !ringsPlainly(after)) continue
    if (after.event.grace) continue
    const pair = legatoPairs(last.event, after.event, neck).find(
      ({ from }) => from === lastPlace,
    )
    const reached = byPlace
      .get(after)
      ?.find(({ firstPlace }) => firstPlace === pair?.to)
    if (!pair || !reached) continue
    const sounding = soundedBy.get(note) ?? note
    const to = reached.note.start
    const from =
      pair.legato === 'slide'
        ? note.start + note.length * HELD_BEFORE_GLISSANDO
        : to
    const { midi, source } = reached.note
    sounding.moves = [...(sounding.moves ?? []), { from, to, midi, source }]
    sounding.length = reached.note.start + reached.note.length - sounding.start
    soundedBy.set(reached.note, sounding)
  }
  return strung.map(({ note }) => note).filter((note) => !soundedBy.has(note))
}

// A written note as it is heard in a performed one, which goes on to
// others where a finger does.
export type SoundedNote = Pick<PerformedNote, 'midi' | 'source'> & {
  start: number
  end: number
}

// The written notes that a performed note sounds, one after another: itself,
// and each that a finger goes on to.
export function soundedNotes(note: PerformedNote): SoundedNote[] {
  const { midi, source, start, length } = note
  const arrivals = (note.moves ?? []).flatMap((move) =>
    move.source ? [{ midi: move.midi, source: move.source, at: move.to }] : [],
  )
  return [{ midi, source, at: start }, ...arrivals].map((one, index) => ({
    midi: one.midi,
    source: one.source,
    start: one.at,
    end: arrivals[index]?.at ?? start + length,
  }))
}
