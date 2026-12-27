// Changes to events that are already in the score. Each returns a new
// score and leaves the one it was given untouched.

import { produce, type Draft } from 'immer'
import {
  eventAt,
  measureMetaAt,
  voiceAt,
  type Articulation,
  type Duration,
  type Dynamic,
  type Event,
  type EventRef,
  type KeySignature,
  type Note,
  type Pitch,
  type Score,
} from './model.ts'
import { cursorAt, nextEvent } from './navigate.ts'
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
import { durationTicks } from './ticks.ts'
import { fillerRests, writeEvents } from './write.ts'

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
// so it goes.
function repitched(note: Note, pitch: Pitch): Note {
  const moved: Note = { ...pitch }
  if (note.tieToNext) moved.tieToNext = true
  return moved
}

export function sortLowToHigh(notes: Note[]): void {
  notes.sort(
    (a, b) =>
      midiNumber(a) - midiNumber(b) || staffPosition(a) - staffPosition(b),
  )
}

// Turns events into rests of the same length, each as many rests as it
// takes for the beats to show. A tie into one of them, or a slur that
// ended or started on one, goes with it.
export function deleteEvents(score: Score, refs: EventRef[]): Score {
  const rested = produce(score, (draft) => {
    for (const ref of refs) {
      const voice = voiceAt(draft, ref)
      voice.events[ref.event] = {
        duration: eventAt(draft, ref).duration,
        notes: [],
      }
    }
  })
  // From the last on, so that one turned into several moves no other.
  const backwards = refs.toSorted((a, b) => b.event - a.event)
  return produce(repairEvents(rested, refs), (draft) => {
    for (const ref of backwards) {
      const voice = voiceAt(draft, ref)
      const { duration } = eventAt(draft, ref)
      if (duration.tuplet) continue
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
    const moved = event.notes.map((note) =>
      repitched(note, stepInKey(note, steps, key)),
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
  return repitchEvents(score, refs, (event) => {
    event.notes = event.notes.map((note) =>
      repitched(note, transposePitch(note, { steps: 0, semitones: by })),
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
  return repitchEvents(score, refs, (event) => transposeEvent(event, interval))
}

function transposeEvent(event: Draft<Event>, interval: Interval): void {
  event.notes = event.notes.map((note) =>
    repitched(note, transposePitch(note, interval)),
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
          for (const voice of staff.measures[index]?.voices ?? []) {
            for (const event of voice.events) transposeEvent(event, interval)
          }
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
// the next event has none of its pitches.
export function toggleTie(score: Score, ref: EventRef): Score {
  const next = nextEvent(score, ref)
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

// Draws a slur from one event to another, or removes the slur that
// already runs between exactly those two.
export function toggleSlur(score: Score, from: EventRef, to: EventRef): Score {
  const exists = eventAt(score, from).slurStart && eventAt(score, to).slurEnd
  return produce(score, (draft) => {
    const first = eventAt(draft, from)
    const last = eventAt(draft, to)
    if (exists) {
      delete first.slurStart
      delete last.slurEnd
    } else {
      first.slurStart = true
      last.slurEnd = true
    }
  })
}
