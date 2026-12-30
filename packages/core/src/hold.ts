// Holding a chord for one measure more, and for one less. It is for a
// measure of one strummed chord, or of one chord name over rests, as a chord
// sheet makes them.

import { produce } from 'immer'
import { endClef } from './clefs.ts'
import { deleteMeasures, isEmpty } from './measures.ts'
import { joinLyrics } from './lyricText.ts'
import {
  isRest,
  measureMetaAt,
  type Clef,
  type Event,
  type Lyric,
  type Note,
  type OctaveLine,
  type Score,
  type StaffMeasure,
  type Voice,
} from './model.ts'
import { octaveLinesWithMeasures } from './octaveLines.ts'
import { midiNumber } from './pitch.ts'
import { withMeasureHeld } from './repeats.ts'
import { emptyStaffMeasure } from './fill.ts'

// The notes of an event as they sound.
function soundOf({ notes }: Event): string {
  return notes.map(midiNumber).join(' ')
}

// The events of a voice when they are one chord and nothing else: a strum,
// with the notes it is tied to in the measure, or rests or slashes under a
// chord name.
function chordEvents({ events }: Voice): Event[] | undefined {
  const [first, ...others] = events
  if (!first || others.some(({ chordSymbol }) => chordSymbol)) return undefined
  const isStrum =
    first.notes.length > 1 &&
    others.every((event) => soundOf(event) === soundOf(first)) &&
    events.every(({ notes }, index) =>
      notes.every(
        ({ tieToNext }) => Boolean(tieToNext) === index < events.length - 1,
      ),
    )
  const isName =
    first.chordSymbol !== undefined &&
    (events.every(isRest) || events.every(({ slash }) => slash))
  return isStrum || isName ? events : undefined
}

// Where in the score's staves the one chord of a measure is.
type ChordPlace = { staff: number; events: Event[] }

function stavesOf(score: Score) {
  return score.parts.flatMap((part) => part.staves)
}

// The chord a measure is, when it is one chord and nothing else in any part.
function chordAt(score: Score, measure: number): ChordPlace | undefined {
  if (score.measures[measure]?.pickup) return undefined
  const filled = stavesOf(score).flatMap(({ measures }, staff) => {
    const here = measures[measure]
    return here && !isEmpty(here) ? [{ staff, here }] : []
  })
  const [only] = filled
  if (!only || filled.length > 1) return undefined
  const voices = only.here.voices.filter(({ events }) => events.length > 0)
  const [voice] = voices
  const events = voice && voices.length === 1 ? chordEvents(voice) : undefined
  return events && { staff: only.staff, events }
}

// Whether a measure holds the chord of the one before it.
function isHeldFrom(score: Score, measure: number): boolean {
  const before = chordAt(score, measure - 1)
  const here = chordAt(score, measure)
  const [first] = before?.events ?? []
  const [held] = here?.events ?? []
  return (
    first !== undefined &&
    held !== undefined &&
    before?.staff === here?.staff &&
    soundOf(first) === soundOf(held) &&
    (held.chordSymbol ?? first.chordSymbol) === first.chordSymbol
  )
}

// A note with its place on the neck and nothing of how it is fingered.
function plainNote(note: Note): Note {
  const { step, alter, octave, string, fret, tieToNext } = note
  return {
    ...{ step, alter, octave },
    ...(string !== undefined && { string }),
    ...(fret !== undefined && { fret }),
    ...(tieToNext && { tieToNext }),
  }
}

// The chord once more: its name and its strum, or the name over rests or
// slashes.
function chordAgain(
  clef: Clef,
  events: Event[],
  score: Score,
  measure: number,
): StaffMeasure {
  const [first] = events
  const empty = emptyStaffMeasure(clef, measureMetaAt(score, measure).time)
  const again =
    first && isRest(first)
      ? (empty.voices[0]?.events ?? [])
      : events.map(({ duration, notes, slash, slashTied }): Event => ({
          duration: { ...duration },
          notes: notes.map(plainNote),
          ...(slash && { slash }),
          ...(slashTied && { slashTied }),
        }))
  const [start, ...others] = again
  if (!start) return empty
  const named = first?.chordSymbol
    ? { ...start, chordSymbol: first.chordSymbol }
    : start
  return { clef, voices: [{ events: [named, ...others] }] }
}

// A staff's octave lines once the chord of a measure is held for one more. A
// line over the end of the chord goes on over the measure it is held for.
function octaveLinesHeld(lines: OctaveLine[], measure: number): OctaveLine[] {
  const next = measure + 1
  return octaveLinesWithMeasures(lines, next, 1).map((line) =>
    line.to.measure === next && line.to.tick === 0
      ? { ...line, to: { measure: next + 1, tick: 0 } }
      : line,
  )
}

// Holds the chord of a measure for one more after it, or returns the score as
// it was when the measure is anything but one chord.
export function holdMeasure(score: Score, measure: number): Score {
  const chord = chordAt(score, measure)
  if (!chord) return score
  return produce(score, (draft) => {
    draft.measures = withMeasureHeld(score.measures, measure)
    stavesOf(draft).forEach((draftStaff, staff) => {
      const here = stavesOf(score)[staff]?.measures[measure]
      if (!here) return
      const { time } = measureMetaAt(score, measure)
      const added =
        staff === chord.staff
          ? chordAgain(endClef(here), chord.events, score, measure)
          : emptyStaffMeasure(endClef(here), time)
      draftStaff.measures.splice(measure + 1, 0, added)
      if (draftStaff.octaveLines) {
        draftStaff.octaveLines = octaveLinesHeld(
          draftStaff.octaveLines,
          measure,
        )
      }
    })
  })
}

function wordsAt(score: Score, measure: number): Lyric[] {
  const events = chordAt(score, measure)?.events ?? []
  return events.flatMap(({ lyrics }) => lyrics ?? [])
}

// Words sung after those an event has, together under it.
function addWords(event: Event, more: Lyric[]): void {
  const lyrics = [...(event.lyrics ?? [])]
  for (const lyric of more) {
    const index = lyrics.findIndex(({ verse }) => verse === lyric.verse)
    const before = lyrics[index]
    if (!before) lyrics.push(lyric)
    else lyrics[index] = { verse: lyric.verse, ...joinLyrics(before, lyric) }
  }
  if (lyrics.length > 0) event.lyrics = lyrics
}

// Which measure is taken away to hold the chord at a measure for one less: the
// next, when it holds this one's chord, or this one, when it holds the chord
// before it.
export function heldMeasure(score: Score, measure: number): number | undefined {
  return [measure + 1, measure].find((held) => isHeldFrom(score, held))
}

// Holds the chord at a measure for one less, or returns the score as it was
// when it is held for one. Words sung in the measure that goes are kept, under
// the end of the one before.
export function shortenHold(score: Score, measure: number): Score {
  const held = heldMeasure(score, measure)
  if (held === undefined) return score
  const words = wordsAt(score, held)
  const chord = chordAt(score, held - 1)
  const withWords = produce(score, (draft) => {
    const before = stavesOf(draft)[chord?.staff ?? 0]?.measures[held - 1]
    const last = before?.voices
      .find(({ events }) => events.length > 0)
      // Words go where a strum starts, or on the last rest.
      ?.events.findLast(
        (event, index) => index === 0 || event.notes.length === 0,
      )
    if (last) addWords(last, words)
  })
  return deleteMeasures(withWords, held, 1)
}
