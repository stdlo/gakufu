// Changes to events that are already in the score. Each returns a new
// score and leaves the one it was given untouched.

import { produce, type Draft } from 'immer'
import {
  eventAt,
  isRest,
  measureMetaAt,
  partAt,
  voiceAt,
  type Duration,
  type Event,
  type EventRef,
  type Instrument,
  type KeySignature,
  type Note,
  type Pitch,
  type Score,
} from './model.ts'
import { keepLegatos } from './legato.ts'
import { allRemoved, type MarksRemoved } from './marksRemoved.ts'
import { cursorAt } from './navigate.ts'
import {
  intervalFittingKeys,
  intervalForSemitones,
  midiNumber,
  staffPosition,
  stepInKey,
  transposeChordSymbol,
  transposeKey,
  transposePitch,
  type Interval,
} from './pitch.ts'
import { signedNeighbor } from './playedOrnament.ts'
import { repairEvents } from './repair.ts'
import { moveUnchecked } from './take/unsure.ts'
import { durationTicks, eventStarts } from './ticks.ts'
import { barTicks, withoutMarks, writeEvents } from './write.ts'
import { fillerRests, lasting } from './fill.ts'

export function editEvents(
  score: Score,
  refs: EventRef[],
  change: (event: Draft<Event>, ref: EventRef) => void,
): Score {
  return produce(score, (draft) => {
    for (const ref of refs) change(eventAt(draft, ref), ref)
  })
}

// Changes the pitches of events. A tie that no longer joins two notes of
// one pitch goes, and notes that a guitarist's finger joins on a string stay
// on one.
function repitchEvents(
  score: Score,
  refs: EventRef[],
  change: (event: Draft<Event>, ref: EventRef) => void,
): Score {
  const changed = keepLegatos(score, editEvents(score, refs, change))
  return repairEvents(changed, refs)
}

// A note at a new pitch. Its place on the guitar's neck no longer holds,
// so it goes, and the finger that fretted it there goes with it. The
// finger that plucks it stays, and so does a piano's: a hand keeps its
// shape where the music moves, and the few fingers that change with the
// new keys are for whoever moved it to mend. How a guitar's note is bent, slid to,
// and leads to the next on its string stays too.
function repitched(note: Note, pitch: Pitch, instrument: Instrument): Note {
  const moved: Note = { ...pitch }
  if (note.tieToNext) moved.tieToNext = true
  if (note.inParentheses) moved.inParentheses = true
  if (note.broughtOut) moved.broughtOut = true
  if (note.pluck) moved.pluck = note.pluck
  if (note.pluckSide) moved.pluckSide = note.pluckSide
  if (note.legato) moved.legato = note.legato
  if (note.bend) moved.bend = note.bend
  if (note.slideIn) moved.slideIn = note.slideIn
  if (note.slideOut) moved.slideOut = note.slideOut
  if (instrument === 'guitar' || note.finger === undefined) return moved
  moved.finger = note.finger
  if (note.fingerSide) moved.fingerSide = note.fingerSide
  if (note.fingerCircled) moved.fingerCircled = true
  return moved
}

export function sortLowToHigh(notes: Note[]): void {
  notes.sort(
    (a, b) =>
      midiNumber(a) - midiNumber(b) || staffPosition(a) - staffPosition(b),
  )
}

// Turns events into rests of the same length, each as many rests as it
// takes for the beats to show. A tie into one of them, or a slur, a
// hairpin, or a pedal that ended or started on one, goes with it: what is
// deleted takes what was hung on it. A rest that is not printed stays so.
export function deleteEvents(score: Score, refs: EventRef[]): Score {
  const rested = produce(score, (draft) => {
    for (const ref of refs) {
      const voice = voiceAt(draft, ref)
      const { duration, hidden } = eventAt(draft, ref)
      voice.events[ref.event] = hidden
        ? { duration, notes: [], hidden }
        : { duration, notes: [] }
    }
  })
  // From the last on, so that one turned into several moves no other.
  const backwards = refs.toSorted((a, b) => b.event - a.event)
  return produce(repairEvents(rested, refs), (draft) => {
    for (const ref of backwards) {
      const voice = voiceAt(draft, ref)
      const { duration, hidden } = eventAt(draft, ref)
      if (duration.tuplet || hidden) continue
      const { time } = measureMetaAt(draft, ref.measure)
      const { tick } = cursorAt(draft, ref)
      const { rests, remainder } = fillerRests(
        tick,
        durationTicks(duration),
        time,
        undefined,
      )
      if (remainder === 0) voice.events.splice(ref.event, 1, ...rests)
    }
  })
}

export type Lasting = { score: Score; removed: MarksRemoved }

// Gives an event a new length, written from where the event starts: a
// longer one takes the place of what follows, a shorter one leaves a
// rest.
export function setDuration(
  score: Score,
  ref: EventRef,
  duration: Duration,
): Lasting {
  const event = eventAt(score, ref)
  const { score: changed, removed } = writeEvents(
    withoutMarks(score, [ref]),
    cursorAt(score, ref),
    [lasting(event, duration)],
  )
  return { score: changed, removed }
}

// Gives each of these notes the length that `to` makes of its own, as
// `setDuration` gives one. A longer note takes the place of the rests after it,
// and of nothing else: where it would run into another note or past its
// barline, nothing changes and the measure is handed back. Rests among the
// events are passed over. A note of a tuplet keeps its tuplet.
export function setDurations(
  score: Score,
  refs: EventRef[],
  to: (from: Duration) => Duration,
): Lasting | { runsOnIn: number } {
  // The last of each measure first, so that one made shorter, with a rest
  // after it, moves none still to come.
  const notes = refs
    .filter((ref) => !isRest(eventAt(score, ref)))
    .toSorted((a, b) => b.event - a.event)
  let changed = score
  let removed: MarksRemoved = {}
  for (const ref of notes) {
    const has = eventAt(changed, ref).duration
    const { tuplet } = has
    const duration = to(has)
    const fitted =
      tuplet && !duration.tuplet ? { ...duration, tuplet } : duration
    const { events } = voiceAt(changed, ref)
    const starts = eventStarts({ events })
    const end = (starts[ref.event] ?? 0) + durationTicks(fitted)
    const runsOn =
      end > barTicks(changed, ref) ||
      events.some(
        (event, index) =>
          index > ref.event && (starts[index] ?? 0) < end && !isRest(event),
      )
    if (runsOn) return { runsOnIn: ref.measure }
    const longer = setDuration(changed, ref, fitted)
    changed = longer.score
    removed = allRemoved(removed, longer.removed)
  }
  return { score: changed, removed }
}

function samePitch(a: Pitch, b: Pitch): boolean {
  return a.step === b.step && a.alter === b.alter && a.octave === b.octave
}

// Moves notes up or down the staff by steps, onto the notes of the key.
// Two notes of a chord that land on one pitch become one note.
export function shiftSteps(
  score: Score,
  refs: EventRef[],
  steps: number,
): Score {
  return repitchEvents(score, refs, (event, ref) => {
    const key = measureMetaAt(score, ref.measure).key
    const { instrument } = partAt(score, ref.part)
    const moved = event.notes.map((note) =>
      repitched(note, stepInKey(note, steps, key), instrument),
    )
    event.notes = moved.filter(
      (note, index) =>
        moved.findIndex((other) => samePitch(other, note)) === index,
    )
  })
}

// Sharpens or flattens notes by semitones, each staying on its staff
// line. Chord symbols are left alone.
export function alterNotes(score: Score, refs: EventRef[], by: number): Score {
  return repitchEvents(score, refs, (event, ref) => {
    const { instrument } = partAt(score, ref.part)
    const sharpened = { steps: 0, semitones: by }
    event.notes = event.notes.map((note) =>
      repitched(note, transposePitch(note, sharpened), instrument),
    )
  })
}

// Moves notes by an interval, keeping its spelling. The small notes before
// them, the accidentals over their ornaments, and the chord symbols on the
// events move too.
export function transposeEvents(
  score: Score,
  refs: EventRef[],
  interval: Interval,
): Score {
  return repitchEvents(score, refs, (event, ref) =>
    transposeEvent(event, interval, partAt(score, ref.part).instrument),
  )
}

function transposeEvent(
  event: Draft<Event>,
  interval: Interval,
  instrument: Instrument,
): void {
  // The accidental over an ornament is for the note beside the top one, and
  // changes as that note does.
  const top = event.notes.at(-1)
  const signed = event.ornament && top && signedNeighbor(event.ornament, top)
  if (event.ornament && signed) {
    event.ornament.alter = transposePitch(signed, interval).alter
  }
  event.notes = event.notes.map((note) =>
    repitched(note, transposePitch(note, interval), instrument),
  )
  if (event.grace) {
    event.grace.pitches = event.grace.pitches.map((pitch) =>
      transposePitch(pitch, interval),
    )
  }
  if (event.chordSymbol) {
    event.chordSymbol = transposeChordSymbol(event.chordSymbol, interval)
  }
}

// Moves every note, chord symbol, and key signature of the score, each
// measure by the interval chosen for its key. An octave line stays over the
// same notes, which are then written as far from their new pitch as before.
function transposeMeasures(
  score: Score,
  intervalFor: (key: KeySignature) => Interval,
): Score {
  const moved = produce(score, (draft) => {
    draft.measures.forEach((meta, index) => {
      const interval = intervalFor(meta.key)
      meta.key = transposeKey(meta.key, interval).key
      for (const part of draft.parts) {
        for (const staff of part.staves) {
          const measure = staff.measures[index]
          if (!measure) continue
          moveUnchecked(measure, () => {
            for (const event of measure.voices.flatMap(
              ({ events }) => events,
            )) {
              transposeEvent(event, interval, part.instrument)
            }
          })
        }
      }
    })
  })
  return keepLegatos(score, moved)
}

// Moves the whole score by an interval. Where the interval's own
// spelling would take a measure's key past seven sharps or flats, that
// measure uses its other spelling.
export function transposeScore(score: Score, interval: Interval): Score {
  return transposeMeasures(score, (key) => intervalFittingKeys(interval, [key]))
}

// Moves the whole score by a number of semitones, each stretch of it to
// the simplest key that many semitones from its own.
export function transposeScoreBy(score: Score, semitones: number): Score {
  return transposeMeasures(score, (key) => intervalForSemitones(semitones, key))
}

// Moves one note of an event to another pitch and leaves the others: the
// note at a place counted from the lowest. It stays a note of its own
// wherever it lands, so whoever moves it finds it a free place.
export function repitchNote(
  score: Score,
  ref: EventRef,
  place: number,
  pitch: Pitch,
): Score {
  return repitchEvents(score, [ref], (event, at) => {
    const note = event.notes[place]
    if (!note) return
    const { instrument } = partAt(score, at.part)
    event.notes[place] = repitched(note, pitch, instrument)
    sortLowToHigh(event.notes)
  })
}

// Adds a note to an event, making a rest or a slash a note and a note a
// chord. A pitch the event already has is not added twice.
export function addNote(score: Score, ref: EventRef, added: Note): Score {
  return editEvents(score, [ref], (event) => {
    const has = event.notes.some((note) => samePitch(note, added))
    if (has) return
    dropSlash(event)
    event.notes.push({ ...added })
    sortLowToHigh(event.notes)
  })
}

function dropSlash(event: Draft<Event>): void {
  delete event.slash
  delete event.slashTied
}

// Gives chords other notes to be played as, such as another inversion. The notes
// of a name keep the marks they had, but not the fingers, since the hand takes
// another shape. A chord that is tied whole stays so.
export function revoiceEvents(
  score: Score,
  refs: EventRef[],
  voiced: (notes: Note[]) => Note[],
): Score {
  return repitchEvents(score, refs, (event) => {
    const { notes } = event
    const isTied = notes.every((note) => note.tieToNext)
    event.notes = voiced(notes).map((note) => {
      const was = notes.find(
        ({ step, alter }) => step === note.step && alter === note.alter,
      )
      return {
        ...(was && repitched(was, note, 'guitar')),
        ...(isTied && { tieToNext: true }),
        ...note,
      }
    })
    sortLowToHigh(event.notes)
  })
}

// Gives an event these notes in place of its own, lowest first. Its
// length, its lyrics, and its marks stay.
export function setNotes(score: Score, ref: EventRef, notes: Note[]): Score {
  return repitchEvents(score, [ref], (event) => {
    dropSlash(event)
    event.notes = notes.map((note) => ({ ...note }))
    sortLowToHigh(event.notes)
  })
}
