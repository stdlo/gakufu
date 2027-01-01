// A take written into a score that is there, and what that changes in it.

import {
  deleteMeasures,
  instrumentRange,
  isRest,
  measureTicks,
  mostEarly,
  octavesInto,
  partAt,
  staffMeasureAt,
  TICKS_PER_QUARTER,
  writeLine,
  WriteRefused,
  writeTake,
  writeTwoHands,
  type MarksRemoved,
  type PlayedNote,
  type Score,
  type VoiceRef,
} from '@gakufu/core'
import { inBeats } from '@gakufu/tools'
import { pickupQuarters, type PlayedIn } from './playedIn.ts'
import { isOneLine, type Played, type Worked } from './takes.ts'
import { beatsOf, quartersInBeat } from './writing.ts'

const OCTAVE = 12
// At this tempo a quarter lasts a second, so that seconds are quarters.
const QUARTER_A_SECOND = 60

export type IntoScore = {
  score: Score
  // The measures the take is in, and those of them that had notes it replaces.
  changed: number[]
  over: number[]
  // What of the score is written over and has no place on the take's notes.
  removed: MarksRemoved
  // How many measures the score got at its end.
  added: number
  // How many notes of the take are not written.
  missing: number
  // How many are written shorter than they were held.
  shorter: number
  // How far it was moved to be on the instrument, in octaves up.
  octaves: number
}

export type ToWrite = Pick<PlayedIn, 'score' | 'at' | 'hands'> & {
  worked: Worked
  // What its notes were heard as.
  played: Played
  // Whether it was played to no click, so that nothing says which measure its
  // first notes are in.
  isFree: boolean
}

// The quarters from the start of the measure the take starts in to the beat
// that it counts from: the first of a whole measure.
function quartersBefore(
  { score, at, worked, isFree }: ToWrite,
  notes: PlayedNote[],
): number {
  const pickup = pickupQuarters(score, at.measure)
  if (pickup > 0 || !isFree) return pickup
  // An upbeat has a measure of its own, before the first whole one.
  const whole = measureTicks(worked.time) / TICKS_PER_QUARTER
  const first = Math.min(...notes.map(({ start }) => start))
  return first < -mostEarly(worked.grid) ? Math.ceil(-first / whole) * whole : 0
}

function eventsAt(score: Score, at: VoiceRef) {
  return staffMeasureAt(score, at).voices[at.voice]?.events ?? []
}

// The notes that start in a measure, without those that only go on in it.
function startsIn(score: Score, at: VoiceRef): number {
  return eventsAt(score, at)
    .flatMap(({ notes }) => notes)
    .reduce((starts, { tieToNext }) => starts + (tieToNext ? 0 : 1), 0)
}

// The score with the take from its place on, in the score's own time, key, and
// tempo, or nothing where the take does not fit over what is written there.
export function intoScore(toWrite: ToWrite): IntoScore | undefined {
  const { score, at, hands, worked, played } = toWrite
  const quarters = quartersInBeat(worked.time)
  const counted = inBeats(worked.notes, beatsOf(worked)).map((note) => ({
    ...note,
    start: note.start * quarters,
    end: note.end * quarters,
  }))
  const counting = quartersBefore(toWrite, counted)
  const part = partAt(score, at.part)
  // Somebody who whistles, sings, or plays another instrument than the part's
  // does so at any height. The keys of a MIDI keyboard are the notes that are
  // meant.
  const isAnyHeight = played !== 'midi' && played !== part.instrument
  const octaves = isAnyHeight ? octavesInto(instrumentRange(part), counted) : 0
  const take = {
    notes: counted.map((note) => ({
      ...note,
      midi: note.midi + octaves * OCTAVE,
      start: note.start + counting,
      end: note.end + counting,
    })),
    tempo: QUARTER_A_SECOND,
    grid: worked.grid,
  }
  const isLine =
    isOneLine(played) || (isAnyHeight && part.instrument === 'recorder')
  const write = isLine
    ? writeLine
    : hands === 'hands'
      ? writeTwoHands
      : writeTake
  let written: Score
  let shorter = 0
  let removed: MarksRemoved = {}
  try {
    written = write(score, take, at, {
      onShorter: (count) => (shorter = count),
      onRemoved: (marks) => (removed = marks),
    })
  } catch (error) {
    if (error instanceof WriteRefused) return undefined
    throw error
  }
  const staves = partAt(written, at.part).staves
  const before = score.parts[at.part]?.staves
  // What the take did not write is the very voice that was there.
  const places = staves.flatMap(({ measures }, staff) =>
    measures.flatMap(({ voices }, measure) =>
      voices.flatMap((events, voice) =>
        events === before?.[staff]?.measures[measure]?.voices[voice]
          ? []
          : [{ ...at, staff, measure, voice }],
      ),
    ),
  )
  const isOver = (place: VoiceRef) =>
    place.measure < score.measures.length &&
    eventsAt(score, place).some((event) => !isRest(event))
  const measuresOf = (found: VoiceRef[]) =>
    [...new Set(found.map(({ measure }) => measure))].toSorted((a, b) => a - b)
  const starts = places.reduce(
    (sum, place) => sum + startsIn(written, place),
    0,
  )
  return {
    score: written,
    changed: measuresOf(places),
    over: measuresOf(places.filter(isOver)),
    removed,
    added: written.measures.length - score.measures.length,
    missing: Math.max(0, take.notes.length - starts),
    shorter,
    octaves,
  }
}

// One part of a score from one measure to another, or up to its end, for a
// picture of it.
export function excerpt(
  score: Score,
  part: number,
  first: number,
  last: number,
): Score {
  const after = score.measures.length - last - 1
  const upTo = after > 0 ? deleteMeasures(score, last + 1, after) : score
  const from = first > 0 ? deleteMeasures(upTo, 0, first) : upTo
  return { ...from, parts: [partAt(from, part)] }
}
