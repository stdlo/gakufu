// The notes that a mark makes of the note it is on, once the note has its
// time: an ornament's figure, a spread chord, a tremolo, and a glissando.

import { isTremoloPair } from './betweenNotes.ts'
import type { KeySignature, Pitch } from './model.ts'
import type { Played, PerformedMeasure, PerformedNote } from './performance.ts'
import { midiNumber, stepInKey } from './pitch.ts'
import {
  alternatingCount,
  arpeggioDelay,
  halfStepsBetween,
  HELD_BEFORE_GLISSANDO,
  tremoloCount,
} from './playedFigures.ts'
import { ornamentNotes } from './playedOrnament.ts'

// Far shorter than any note: it only forgives rounding.
const SAME_TIME = 1e-6

// The two events of a tremolo between two notes.
type Pair = { first: Played; second: Played }

// What a part's figures are worked out from besides their notes: the key
// of each measure, how many times the written tempo the score is played
// at, the events of each playing of a measure in the order they start, which
// have its accidentals, and what leads from one event to the next.
export type Figuring = {
  keyAt: (measure: number) => KeySignature
  tempoScale: number
  inMeasure: Map<PerformedMeasure, Played[]>
  pairs: Map<Played, Pair>
  // The event each glissando leads to.
  glides: Map<Played, Played>
  // The event that starts where each one ends, in its voice.
  next: Map<Played, Played>
}

// The event after each of a part's events in its voice, and the tremolos
// between two notes and the glissandos that lead to it.
export function betweenEvents(
  events: Played[],
): Pick<Figuring, 'pairs' | 'glides' | 'next'> {
  const pairs = new Map<Played, Pair>()
  const glides = new Map<Played, Played>()
  const next = new Map<Played, Played>()
  const last = new Map<string, Played>()
  for (const played of events) {
    const voice = `${played.source.staff}:${played.source.voice}`
    const before = last.get(voice)
    last.set(voice, played)
    if (!before || played.event.notes.length === 0) continue
    const follows = Math.abs(before.end - played.start) < SAME_TIME
    if (follows) next.set(before, played)
    if (before.event.glissando && follows) glides.set(before, played)
    if (
      before.event.tremoloToNext !== undefined &&
      !pairs.has(before) &&
      before.measure === played.measure &&
      before.source.event + 1 === played.source.event &&
      isTremoloPair(before.event, played.event)
    ) {
      const pair = { first: before, second: played }
      pairs.set(before, pair)
      pairs.set(played, pair)
    }
  }
  return { pairs, glides, next }
}

// Whether the notes an event's playing makes differ from its written ones.
export function isFigured(played: Played, figuring: Figuring): boolean {
  const { ornament, arpeggio, tremolo } = played.event
  return (
    ornament !== undefined ||
    arpeggio !== undefined ||
    tremolo !== undefined ||
    figuring.pairs.has(played) ||
    figuring.glides.has(played)
  )
}

// Whether an event is struck once and rings, spread or not, so that a
// guitarist's finger can go on along its strings.
export function ringsPlainly(played: Played, figuring: Figuring): boolean {
  const { ornament, tremolo } = played.event
  return (
    ornament === undefined &&
    tremolo === undefined &&
    !figuring.pairs.has(played) &&
    !figuring.glides.has(played)
  )
}

// The note a number of steps from a note of an event, as it is read there:
// with the sharp, flat, or natural that a note on its line or space has
// earlier in the measure on the same staff, or in the event itself, and
// else as the key has it.
function readBeside(
  written: Pitch,
  steps: number,
  played: Played,
  { keyAt, inMeasure }: Figuring,
): Pitch {
  const inKey = stepInKey(written, steps, keyAt(played.measure.measure))
  let { alter } = inKey
  for (const other of inMeasure.get(played.measure) ?? []) {
    const isBefore =
      other.source.staff === played.source.staff && other.tick <= played.tick
    if (!isBefore) continue
    for (const note of other.event.notes) {
      if (note.step === inKey.step && note.octave === inKey.octave) {
        alter = note.alter
      }
    }
  }
  return { ...inKey, alter }
}

// The notes an ornament makes of the note it is over, once the note is as
// long as its ties make it. They are played in one breath, as one slur
// would have them, and are the notes the tempo written for the note's
// measure gives, so that a score played slower to practise has the same
// notes, slower.
function ornamented(
  note: PerformedNote,
  played: Played,
  figuring: Figuring,
): PerformedNote[] {
  const { event, measure } = played
  const { tempoScale } = figuring
  const written = event.notes.find((one) => midiNumber(one) === note.midi)
  const figure =
    event.ornament &&
    written &&
    ornamentNotes(
      event.ornament,
      written,
      (steps) => readBeside(written, steps, played, figuring),
      note.length * tempoScale,
      measure.tempo / tempoScale,
    )
  if (!figure) return [note]
  return figure.map(({ start, length, midi }, index) => ({
    ...note,
    start: note.start + start / tempoScale,
    length: length / tempoScale,
    midi,
    slur: {
      fromBefore: index > 0 || (note.slur?.fromBefore ?? false),
      toNext: index < figure.length - 1 || (note.slur?.toNext ?? false),
    },
  }))
}

// A note struck again and again from a moment on, each time for so long.
function struckAgain(
  note: PerformedNote,
  from: number,
  each: number,
  count: number,
  every = 1,
): PerformedNote[] {
  const { midi, instrument, source, isBroughtOut } = note
  return Array.from({ length: count }, (_, index) => ({
    start: from + index * every * each,
    length: each,
    midi,
    instrument,
    source,
    ...(isBroughtOut && { isBroughtOut }),
  }))
}

// A note of a spread chord, as much later as its place in the chord makes
// it. The chord has the time that the small notes before it leave, and its
// notes all end together.
function spread(
  note: PerformedNote,
  place: number,
  played: Played,
  { tempoScale }: Figuring,
): PerformedNote {
  const { event, end } = played
  const count = event.notes.length
  const turn = event.arpeggio === 'down' ? count - 1 - place : place
  const delay =
    arpeggioDelay(turn, count, (end - note.start) * tempoScale) / tempoScale
  return { ...note, start: note.start + delay, length: note.length - delay }
}

// A note with a glissando from it: held, and then each half step on the
// way to the note it leads to, in one breath.
function glided(note: PerformedNote, to: Played): PerformedNote[] {
  const top = to.event.notes.at(-1)
  const between = top ? halfStepsBetween(note.midi, midiNumber(top)) : []
  if (between.length === 0) return [note]
  const held = note.length * HELD_BEFORE_GLISSANDO
  const each = (note.length - held) / between.length
  const fromBefore = note.slur?.fromBefore ?? false
  return [
    { ...note, length: held, slur: { fromBefore, toNext: true } },
    ...between.map((midi, index) => ({
      ...note,
      start: note.start + held + index * each,
      length: each,
      midi,
      slur: { fromBefore: true, toNext: true },
    })),
  ]
}

// What is played for one note of an event that has a figure. `place` is
// the note's place in its chord, from the lowest. An ornament and a
// glissando are the top note's alone.
export function figured(
  note: PerformedNote,
  place: number,
  played: Played,
  figuring: Figuring,
): PerformedNote[] {
  const { event } = played
  const pair = figuring.pairs.get(played)
  if (pair?.first.event.tremoloToNext) {
    // The two notes take turns through the time of both, the first one
    // first.
    const count = alternatingCount(
      event.duration,
      pair.first.event.tremoloToNext,
    )
    const each = (pair.second.end - pair.first.start) / count
    const isFirst = played === pair.first
    const from = pair.first.start + (isFirst ? 0 : each)
    const strikes = struckAgain(note, from, each, count / 2, 2)
    // A second note that is tied on sounds on from the last time it is
    // struck.
    const last = strikes.at(-1)
    if (last && !isFirst) last.length = note.start + note.length - last.start
    return strikes
  }
  const struck = event.arpeggio ? spread(note, place, played, figuring) : note
  if (event.tremolo) {
    const written = tremoloCount(event.duration, event.tremolo)
    const each = (played.end - played.start) / written
    // A note tied on is struck through all its length.
    const count = Math.max(1, Math.round(struck.length / each))
    return struckAgain(struck, struck.start, struck.length / count, count)
  }
  const isTop = place === event.notes.length - 1
  if (!isTop) return [struck]
  if (event.ornament) return ornamented(struck, played, figuring)
  const glide = figuring.glides.get(played)
  return glide ? glided(struck, glide) : [struck]
}
