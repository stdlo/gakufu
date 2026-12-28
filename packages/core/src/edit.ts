// Changes to events that are already in the score. Each returns a new
// score and leaves the one it was given untouched.

import { produce, type Draft } from 'immer'
import {
  eventAt,
  fingersOf,
  measureMetaAt,
  partAt,
  voiceAt,
  type Articulation,
  type Duration,
  type Dynamic,
  type Event,
  type EventRef,
  type Finger,
  type Instrument,
  type KeySignature,
  type Note,
  type Pitch,
  type PluckingFinger,
  type Score,
  type Side,
} from './model.ts'
import { cursorAt, previousEvent, touchingEvent } from './navigate.ts'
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
import { repairEvents } from './repair.ts'
import { moveUnchecked } from './take/unsure.ts'
import { durationTicks, eventStarts } from './ticks.ts'
import { barTicks, fillerRests, writeEvents } from './write.ts'

function editEvents(
  score: Score,
  refs: EventRef[],
  change: (event: Draft<Event>, ref: EventRef) => void,
): Score {
  return produce(score, (draft) => {
    for (const ref of refs) change(eventAt(draft, ref), ref)
  })
}

// Changes the pitches of events. A tie that no longer joins two notes of
// one pitch goes.
function repitchEvents(
  score: Score,
  refs: EventRef[],
  change: (event: Draft<Event>, ref: EventRef) => void,
): Score {
  return repairEvents(editEvents(score, refs, change), refs)
}

// A note at a new pitch. Its place on the guitar's neck no longer holds,
// so it goes, and the finger that fretted it there goes with it. The
// finger that plucks it stays, and so does a piano's: a hand keeps its
// shape where the music moves, and the few fingers that change with the
// new keys are for whoever moved it to mend.
function repitched(note: Note, pitch: Pitch, instrument: Instrument): Note {
  const moved: Note = { ...pitch }
  if (note.tieToNext) moved.tieToNext = true
  if (note.pluck) moved.pluck = note.pluck
  if (note.pluckSide) moved.pluckSide = note.pluckSide
  if (instrument === 'guitar' || note.finger === undefined) return moved
  moved.finger = note.finger
  if (note.fingerSide) moved.fingerSide = note.fingerSide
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

// Gives an event a new length, written from where the event starts: a
// longer one takes the place of what follows, a shorter one leaves a
// rest.
export function setDuration(
  score: Score,
  ref: EventRef,
  duration: Duration,
): Score {
  const event = eventAt(score, ref)
  return writeEvents(score, cursorAt(score, ref), [{ ...event, duration }])
    .score
}

// Gives each of these notes a new length, as `setDuration` gives one. A
// longer note takes the place of the rests after it, and of nothing else:
// where it would run into another note or past its barline, nothing
// changes and the measure is handed back. Rests among the events are
// passed over. A note of a tuplet keeps its tuplet.
export function setDurations(
  score: Score,
  refs: EventRef[],
  duration: Duration,
): Score | { runsOnIn: number } {
  // The last of each measure first, so that one made shorter, with a rest
  // after it, moves none still to come.
  const notes = refs
    .filter((ref) => eventAt(score, ref).notes.length > 0)
    .toSorted((a, b) => b.event - a.event)
  let changed = score
  for (const ref of notes) {
    const { tuplet } = eventAt(changed, ref).duration
    const fitted =
      tuplet && !duration.tuplet ? { ...duration, tuplet } : duration
    const { events } = voiceAt(changed, ref)
    const starts = eventStarts({ events })
    const end = (starts[ref.event] ?? 0) + durationTicks(fitted)
    const runsOn =
      end > barTicks(changed, ref) ||
      events.some(
        (event, index) =>
          index > ref.event &&
          (starts[index] ?? 0) < end &&
          event.notes.length > 0,
      )
    if (runsOn) return { runsOnIn: ref.measure }
    changed = setDuration(changed, ref, fitted)
  }
  return changed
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

// Moves notes by an interval, keeping its spelling. Chord symbols on the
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
  event.notes = event.notes.map((note) =>
    repitched(note, transposePitch(note, interval), instrument),
  )
  if (event.chordSymbol) {
    event.chordSymbol = transposeChordSymbol(event.chordSymbol, interval)
  }
}

// Moves every note, chord symbol, and key signature of the score, each
// measure by the interval chosen for its key.
function transposeMeasures(
  score: Score,
  intervalFor: (key: KeySignature) => Interval,
): Score {
  return produce(score, (draft) => {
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

// Adds a note to an event, making a rest a note and a note a chord. A
// pitch the event already has is not added twice.
export function addNote(score: Score, ref: EventRef, added: Note): Score {
  return editEvents(score, [ref], (event) => {
    const has = event.notes.some((note) => samePitch(note, added))
    if (has) return
    event.notes.push({ ...added })
    sortLowToHigh(event.notes)
  })
}

// Gives an event these notes in place of its own, lowest first. Its
// length, its lyrics, and its marks stay.
export function setNotes(score: Score, ref: EventRef, notes: Note[]): Score {
  return repitchEvents(score, [ref], (event) => {
    event.notes = notes.map((note) => ({ ...note }))
    sortLowToHigh(event.notes)
  })
}

// Ties each note of an event to the same pitch in the event after it,
// or unties them when they are tied. Returns the score unchanged when
// the next event has none of its pitches, or time lies between the two.
export function toggleTie(score: Score, ref: EventRef): Score {
  const next = touchingEvent(score, ref)
  if (!next) return score
  const following = eventAt(score, next).notes.map(midiNumber)
  return editEvents(score, [ref], (event) => {
    const tieable = event.notes.filter((note) =>
      following.includes(midiNumber(note)),
    )
    const allTied = tieable.every((note) => note.tieToNext)
    for (const note of tieable) {
      if (allTied) delete note.tieToNext
      else note.tieToNext = true
    }
  })
}

// Takes off the ties out of an event or, when it has none, those that reach
// its notes from the event before it. Returns the score unchanged when it is
// not tied.
export function removeTies(score: Score, ref: EventRef): Score {
  const { notes } = eventAt(score, ref)
  if (notes.some((note) => note.tieToNext)) {
    return editEvents(score, [ref], (event) => {
      for (const note of event.notes) delete note.tieToNext
    })
  }
  const before = previousEvent(score, ref)
  if (!before) return score
  const pitches = notes.map(midiNumber)
  return editEvents(score, [before], (event) => {
    for (const note of event.notes) {
      if (pitches.includes(midiNumber(note))) delete note.tieToNext
    }
  })
}

// Puts an articulation on every one of these notes, or takes it off
// when they all have it. Rests are left alone.
export function toggleArticulation(
  score: Score,
  refs: EventRef[],
  articulation: Articulation,
): Score {
  const sounding = refs.filter((ref) => eventAt(score, ref).notes.length > 0)
  const allHave = sounding.every((ref) =>
    eventAt(score, ref).articulations?.includes(articulation),
  )
  return editEvents(score, sounding, (event) => {
    const others = (event.articulations ?? []).filter(
      (existing) => existing !== articulation,
    )
    const articulations = allHave ? others : [...others, articulation]
    if (articulations.length > 0) event.articulations = articulations
    else delete event.articulations
  })
}

// The note of an event that an edit names, counted from the lowest.
function noteOf(event: Draft<Event>, note: number): Draft<Note> {
  const found = event.notes[note]
  if (!found) throw new RangeError(`The event has no note ${note}`)
  return found
}

// Says which finger plays a note of an event, counted from its lowest,
// or takes the finger off. A piano's fingers are 1 to 5 and a guitar's
// fretting fingers 0 to 4; a recorder's note takes none.
export function setFinger(
  score: Score,
  ref: EventRef,
  note: number,
  finger: Finger | undefined,
): Score {
  const { instrument } = partAt(score, ref.part)
  if (finger !== undefined && !fingersOf(instrument).includes(finger)) {
    throw new RangeError(`A ${instrument} note has no finger ${finger}`)
  }
  return editEvents(score, [ref], (event) => {
    const played = noteOf(event, note)
    if (finger === undefined) {
      delete played.finger
      delete played.fingerSide
    } else {
      played.finger = finger
    }
  })
}

// Says which side of the staff the finger of a note of an event is
// printed on, when that is not its hand's own, or with no side leaves it
// to the hand's. A note with no finger has no side to say.
export function setFingerSide(
  score: Score,
  ref: EventRef,
  note: number,
  side: Side | undefined,
): Score {
  return editEvents(score, [ref], (event) => {
    const played = noteOf(event, note)
    if (side && played.finger !== undefined) played.fingerSide = side
    else delete played.fingerSide
  })
}

// Says which finger plucks a note of a guitar's event, counted from its
// lowest, or takes the finger off.
export function setPluck(
  score: Score,
  ref: EventRef,
  note: number,
  pluck: PluckingFinger | undefined,
): Score {
  const { instrument } = partAt(score, ref.part)
  if (pluck && instrument !== 'guitar') {
    throw new RangeError(`A ${instrument} note is not plucked`)
  }
  return editEvents(score, [ref], (event) => {
    const played = noteOf(event, note)
    if (pluck) {
      played.pluck = pluck
    } else {
      delete played.pluck
      delete played.pluckSide
    }
  })
}

// Puts a fermata on every one of these events, notes and rests alike, or
// takes it off when they all have one.
export function toggleFermata(score: Score, refs: EventRef[]): Score {
  const allHave = refs.every((ref) => eventAt(score, ref).fermata)
  return editEvents(score, refs, (event) => {
    if (allHave) {
      delete event.fermata
      delete event.fermataSide
    } else {
      event.fermata = true
    }
  })
}

export function setDynamic(
  score: Score,
  ref: EventRef,
  dynamic: Dynamic | undefined,
): Score {
  return editEvents(score, [ref], (event) => {
    if (dynamic) event.dynamic = dynamic
    else delete event.dynamic
  })
}

// Sets the chord symbol above an event; empty text removes it.
export function setChordSymbol(
  score: Score,
  ref: EventRef,
  text: string,
): Score {
  return editEvents(score, [ref], (event) => {
    if (text.trim()) event.chordSymbol = text.trim()
    else delete event.chordSymbol
  })
}

// Sets one verse's syllable under an event, as it is typed: "glo-" is a
// syllable whose word goes on under the next note. Empty text removes
// the syllable.
export function setLyric(
  score: Score,
  ref: EventRef,
  verse: number,
  typed: string,
): Score {
  return editEvents(score, [ref], (event) => {
    const others = (event.lyrics ?? []).filter((lyric) => lyric.verse !== verse)
    const trimmed = typed.trim()
    const hyphenAfter = trimmed.endsWith('-') && trimmed.length > 1
    const text = hyphenAfter ? trimmed.slice(0, -1) : trimmed
    if (text) {
      others.push(hyphenAfter ? { verse, text, hyphenAfter } : { verse, text })
      others.sort((a, b) => a.verse - b.verse)
    }
    if (others.length > 0) event.lyrics = others
    else delete event.lyrics
  })
}
