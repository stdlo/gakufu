// What a guitar's string does while it rings: a note that a finger hammers
// on, pulls off, or slides to is not plucked again, so it is the note
// before it that goes on sounding at another pitch.

import { legatoPairs } from './legato.ts'
import type { Bend, EventRef, SlideWay } from './model.ts'
import type { Neck } from './neck.ts'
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

// How far a slide that starts or ends at no fret in particular goes, in half
// steps, how long it takes, in seconds, and the most of its note it takes.
const SLIDE = { by: 3, seconds: 0.15, share: 1 / 3 }

function slideSeconds({ length }: PerformedNote, tempoScale: number): number {
  return Math.min(SLIDE.seconds / tempoScale, length * SLIDE.share)
}

// A note struck off its pitch and slid to it: from below where the pitch goes
// up.
function slidInto(
  note: PerformedNote,
  way: SlideWay,
  tempoScale: number,
): PitchMove[] {
  const { start, midi } = note
  const by = way === 'up' ? -SLIDE.by : SLIDE.by
  const arrives = start + slideSeconds(note, tempoScale)
  return [
    { from: start, to: start, midi: midi + by },
    { from: start, to: arrives, midi },
  ]
}

// The shares of its note that a bend takes to go up, and to go back where it
// is released. In between the string is held at the pitch it is bent to.
const BEND = { up: 1 / 4, back: { from: 1 / 2, to: 3 / 4 } }

// A note's string pushed aside once it is pressed, so many seconds from its
// start, or before it is plucked.
function bent(
  { start, length, midi }: PerformedNote,
  { by, before, released }: Bend,
  pressed: number,
): PitchMove[] {
  const at = (share: number) => start + share * length
  const from = start + pressed
  const up = before ? start : Math.max(from, at(BEND.up))
  const back = {
    from: at(BEND.back.from),
    to: at(BEND.back.to),
    midi,
  }
  return [
    { from: before ? start : from, to: up, midi: midi + by },
    ...(released ? [back] : []),
  ]
}

// A note slid off its pitch as it ends.
function slidOff(
  note: PerformedNote,
  way: SlideWay,
  tempoScale: number,
): PitchMove[] {
  const { start, length, midi } = note
  const to = start + length
  const by = way === 'up' ? SLIDE.by : -SLIDE.by
  return [{ from: to - slideSeconds(note, tempoScale), to, midi: midi + by }]
}

// The notes of a guitar's part as its strings sound them: each note that a
// finger goes on to is taken into the note it goes on from. An event that is
// not struck once to ring, as one with a tremolo is not, is left as it is.
export function onStrings(
  strung: Strung[],
  {
    next,
    neck,
    tempoScale,
    ringsPlainly,
  }: {
    // The event that starts where each one ends, in its voice.
    next: Map<Played, Played>
    neck: Neck
    // How many times the written tempo the score is played at.
    tempoScale: number
    ringsPlainly: (played: Played) => boolean
  },
): PerformedNote[] {
  const byPlace = new Map<Played, Strung[]>()
  for (const one of strung) {
    byPlace.set(one.first, [...(byPlace.get(one.first) ?? []), one])
  }
  // The note that sounds each written note, where that is not its own.
  const soundedBy = new Map<PerformedNote, PerformedNote>()
  const addTo = (note: PerformedNote, moves: PitchMove[]) => {
    if (moves.length > 0) note.moves = [...(note.moves ?? []), ...moves]
  }
  for (const { note, first, firstPlace, last, lastPlace } of strung) {
    const isLedTo = soundedBy.has(note)
    const { slideIn, bend } = first.event.notes[firstPlace] ?? {}
    const isSlidTo = slideIn && !isLedTo && ringsPlainly(first)
    if (isSlidTo) addTo(note, slidInto(note, slideIn, tempoScale))
    if (bend && ringsPlainly(first)) {
      const pressed = isSlidTo ? slideSeconds(note, tempoScale) : 0
      addTo(soundedBy.get(note) ?? note, bent(note, bend, pressed))
    }
    const { slideOut } = last.event.notes[lastPlace] ?? {}
    if (slideOut && ringsPlainly(last)) {
      const off = slidOff(note, slideOut, tempoScale)
      addTo(soundedBy.get(note) ?? note, off)
    }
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
    addTo(sounding, [{ from, to, midi, source }])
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
