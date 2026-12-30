// Marks put on events that are already in the score, and taken off: ties,
// articulations, fingers, parentheses, grace notes, ornaments, arpeggios,
// tremolos, glissandos, breath marks, fermatas, dynamics, chord symbols, and
// lyrics.

import { produce, type Draft } from 'immer'
import { glissandoEnd, isTremoloPair } from './betweenNotes.ts'
import { editEvents } from './edit.ts'
import { lyricsWithin } from './file.ts'
import { LONGEST_TEXT } from './fileValues.ts'
import {
  eventAt,
  fingersOf,
  isRest,
  isTiedOn,
  voiceAt,
  partAt,
  type Arpeggio,
  type Articulation,
  type Break,
  type Dynamic,
  type Event,
  type EventRef,
  type Finger,
  type Glissando,
  type GraceNotes,
  type Ornament,
  type Note,
  type PluckingFinger,
  type Score,
  type Side,
  type TremoloStrokes,
} from './model.ts'
import { previousEvent, touchingEvent } from './navigate.ts'
import { midiNumber } from './pitch.ts'

// Ties each note of an event to the same pitch in the event after it,
// or unties them when they are tied. Returns the score unchanged when
// the next event has none of its pitches, or time lies between the two.
export function toggleTie(score: Score, ref: EventRef): Score {
  const next = touchingEvent(score, ref)
  if (!next) return score
  if (eventAt(score, ref).slash) return toggleSlashTie(score, ref, next)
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

// A slash is held into another slash, once it is on a written rhythm.
function toggleSlashTie(score: Score, ref: EventRef, next: EventRef): Score {
  const canTie =
    eventAt(score, ref).slash === 'rhythm' &&
    eventAt(score, next).slash !== undefined
  if (!canTie) return score
  return editEvents(score, [ref], (event) => {
    if (event.slashTied) delete event.slashTied
    else event.slashTied = true
  })
}

// Takes off the ties out of an event or, when it has none, those that reach
// its notes from the event before it. Returns the score unchanged when it is
// not tied.
export function removeTies(score: Score, ref: EventRef): Score {
  const { notes, slash } = eventAt(score, ref)
  if (isTiedOn(eventAt(score, ref))) {
    return editEvents(score, [ref], (event) => {
      delete event.slashTied
      for (const note of event.notes) delete note.tieToNext
    })
  }
  const before = previousEvent(score, ref)
  if (!before) return score
  const pitches = notes.map(midiNumber)
  return editEvents(score, [before], (event) => {
    if (slash) delete event.slashTied
    for (const note of event.notes) {
      if (pitches.includes(midiNumber(note))) delete note.tieToNext
    }
  })
}

// Puts an articulation on every one of these notes and slashes, or takes it
// off when they all have it. Rests are left alone.
export function toggleArticulation(
  score: Score,
  refs: EventRef[],
  articulation: Articulation,
): Score {
  const sounding = refs.filter((ref) => !isRest(eventAt(score, ref)))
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
      delete played.fingerCircled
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

// The marks a note of a chord has or has not: the parentheses round it, the
// larger head that brings it out, and the circle round its finger's number.
export type NoteFlag = 'inParentheses' | 'broughtOut' | 'fingerCircled'

// One note of an event, by its place counted from the lowest.
export type NoteRef = { at: EventRef; place: number }

// Puts one of those marks on every one of these notes, or takes it off them.
// A note with no finger has no number to circle.
export function setNoteFlag(
  score: Score,
  notes: NoteRef[],
  flag: NoteFlag,
  isOn: boolean,
): Score {
  return produce(score, (draft) => {
    for (const { at, place } of notes) {
      const note = noteOf(eventAt(draft, at), place)
      const canHave = flag !== 'fingerCircled' || note.finger !== undefined
      if (isOn && canHave) note[flag] = true
      else delete note[flag]
    }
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

// Puts small notes before a note or a chord, or with none takes them off.
export function setGraceNotes(
  score: Score,
  ref: EventRef,
  grace: GraceNotes | undefined,
): Score {
  if (grace && eventAt(score, ref).notes.length === 0) {
    throw new RangeError('A rest has no grace notes')
  }
  return editEvents(score, [ref], (event) => {
    if (grace) event.grace = grace
    else delete event.grace
  })
}

// Puts an ornament on every one of these events that has a note, in place
// of the one it has, or with none takes theirs off.
export function setOrnament(
  score: Score,
  refs: EventRef[],
  ornament: Ornament | undefined,
): Score {
  return editEvents(score, refs, (event) => {
    if (ornament && event.notes.length > 0) event.ornament = ornament
    else delete event.ornament
  })
}

// Puts an arpeggio sign on every one of these events that has a note, or
// with none takes theirs off.
export function setArpeggio(
  score: Score,
  refs: EventRef[],
  arpeggio: Arpeggio | undefined,
): Score {
  return editEvents(score, refs, (event) => {
    if (arpeggio && event.notes.length > 0) event.arpeggio = arpeggio
    else delete event.arpeggio
  })
}

// Puts a tremolo's strokes on the stem of every one of these events that
// has a note, in place of any tremolo it has, or with none takes theirs
// off.
export function setTremolo(
  score: Score,
  refs: EventRef[],
  strokes: TremoloStrokes | undefined,
): Score {
  return editEvents(score, refs, (event) => {
    delete event.tremoloToNext
    if (strokes && event.notes.length > 0) event.tremolo = strokes
    else delete event.tremolo
  })
}

// Puts a tremolo between an event and the next of its measure, in place of
// any tremolo the two have, or with no strokes takes it off.
export function setTremoloToNext(
  score: Score,
  ref: EventRef,
  strokes: TremoloStrokes | undefined,
): Score {
  const next = { ...ref, event: ref.event + 1 }
  const { events } = voiceAt(score, ref)
  const first = events[ref.event]
  if (strokes && !(first && isTremoloPair(first, events[next.event]))) {
    throw new RangeError('A tremolo goes between two notes of one length')
  }
  return editEvents(score, strokes ? [ref, next] : [ref], (event, at) => {
    delete event.tremolo
    if (strokes && at.event === ref.event) event.tremoloToNext = strokes
    else delete event.tremoloToNext
  })
}

// Draws a glissando from an event to the note after it, or with none
// takes it off.
export function setGlissando(
  score: Score,
  ref: EventRef,
  glissando: Glissando | undefined,
): Score {
  if (glissando && !glissandoEnd(score, ref)) {
    throw new RangeError('A glissando leads to the next note')
  }
  return editEvents(score, [ref], (event) => {
    if (glissando && event.notes.length > 0) event.glissando = glissando
    else delete event.glissando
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

// Puts a breath mark or a caesura after every one of these events that has
// a note, or with none takes theirs off.
export function setBreak(
  score: Score,
  refs: EventRef[],
  breakAfter: Break | undefined,
): Score {
  return editEvents(score, refs, (event) => {
    if (breakAfter && event.notes.length > 0) event.breakAfter = breakAfter
    else delete event.breakAfter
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

// Writes words at an event, over the staff or under it; empty text removes
// them.
export function setWords(
  score: Score,
  ref: EventRef,
  text: string,
  side: Side = 'above',
): Score {
  const words = text.trim().replaceAll(/\s+/g, ' ')
  if (words.length > LONGEST_TEXT.words) {
    throw new RangeError('Words at a note are one short line')
  }
  return editEvents(score, [ref], (event) => {
    delete event.words
    delete event.wordsBelow
    if (words === '') return
    event.words = words
    if (side === 'below') event.wordsBelow = true
  })
}

// Sets one verse's syllable under an event, as it is typed: "glo-" is a
// syllable whose word goes on under the next note. A syllable typed over
// another is held as long as that one was. Empty text removes the syllable.
export function setLyric(
  score: Score,
  ref: EventRef,
  verse: number,
  typed: string,
): Score {
  return editEvents(score, [ref], (event) => {
    const lyrics = event.lyrics ?? []
    const others = lyrics.filter((lyric) => lyric.verse !== verse)
    const heldOver = lyrics.find((lyric) => lyric.verse === verse)?.heldOver
    const trimmed = typed.trim()
    const hyphenAfter = trimmed.endsWith('-') && trimmed.length > 1
    const text = hyphenAfter ? trimmed.slice(0, -1) : trimmed
    if (text) {
      others.push({
        verse,
        text,
        ...(hyphenAfter && { hyphenAfter }),
        ...(heldOver !== undefined && { heldOver }),
      })
      others.sort((a, b) => a.verse - b.verse)
    }
    const kept = lyricsWithin(others)
    if (kept.length > 0) event.lyrics = kept
    else delete event.lyrics
  })
}
