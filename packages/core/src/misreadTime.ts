// A time signature that an import read wrong: most measures agree on another
// length than the one it says.

import { produce } from 'immer'
import { isEmpty, setTime } from './measures.ts'
import type { Event, MeasureMeta, Score, TimeSignature } from './model.ts'
import {
  beatOf,
  durationTicks,
  eventStarts,
  measureTicks,
  pickupAfter,
  TICKS_PER_QUARTER,
  voiceTicks,
} from './ticks.ts'
import { mayHaveUnsaidGroups } from './groupPlaces.ts'
import { unsaidGroupsIn } from './unsaidGroups.ts'

export type MisreadTime = {
  // The measures the time signature is for: from its own up to the next one.
  from: number
  end: number
  // The time that most of them add up to.
  time: TimeSignature
  // How long that is, in ticks.
  length: number
  // Whether all of them do that hold notes.
  isOfAll: boolean
  // Whether half of them may instead be right in the time that was read, with
  // groups that have no figure: nothing says then which of the two it is.
  isDoubtful: boolean
}

// Fewer measures than this can be wrong alike by chance. Two of them have to be
// neither a pickup nor what completes one.
const FEWEST = 3
const FEWEST_BOUND = 2

function hasTime(meta: MeasureMeta | undefined, time: TimeSignature): boolean {
  return meta?.time.beats === time.beats && meta.time.beatType === time.beatType
}

// The stretches of a score that are in one time each.
function stretches(measures: MeasureMeta[]): { from: number; end: number }[] {
  const starts = measures.flatMap(({ time }, index) =>
    hasTime(measures[index - 1], time) ? [] : [index],
  )
  return starts.map((from, index) => ({
    from,
    end: starts[index + 1] ?? measures.length,
  }))
}

// How long a measure is, when every staff with notes in it says the same. A
// voice after the first may end early.
function lengthOf(score: Score, measure: number): number | undefined {
  const staves = score.parts.flatMap((part) =>
    part.staves.flatMap((staff) => {
      const held = staff.measures[measure]
      return held && !isEmpty(held) ? [held.voices.map(voiceTicks)] : []
    }),
  )
  const [[length = 0] = []] = staves
  const agree = staves.every(
    ([first, ...others]) =>
      first === length && others.every((ticks) => ticks <= length),
  )
  return agree && length > 0 ? length : undefined
}

function hasNotes(score: Score, measure: number): boolean {
  return score.parts.some((part) =>
    part.staves.some((staff) => {
      const held = staff.measures[measure]
      return held !== undefined && !isEmpty(held)
    }),
  )
}

// How many notes of a measure hide a beat of a time: each that sounds over one
// without being whole beats itself.
function hiddenBeats(events: Event[], time: TimeSignature): number {
  const beat = durationTicks(beatOf(time))
  const starts = eventStarts({ events })
  return events.filter(({ notes }, index) => {
    const start = starts[index] ?? 0
    const end = starts[index + 1] ?? 0
    const isWhole = start % beat === 0 && end % beat === 0
    const nextBeat = start - (start % beat) + beat
    return notes.length > 0 && !isWhole && end > nextBeat
  }).length
}

// The time signature for measures of this length: in quarters or in halves,
// or in eighths where the beats divide in three. Where two are as long, as 3/4
// and 6/8 are, it is the one whose beats the notes show, and then the one
// nearer the time that was read. Lengths like 11/8 are far more often a
// mistake in the notes, so there is none for them.
function timeOf(
  length: number,
  read: TimeSignature,
  voices: Event[][],
): TimeSignature | undefined {
  const inBeats = (beatType: number): TimeSignature[] => {
    const beats = (length * beatType) / (4 * TICKS_PER_QUARTER)
    return Number.isInteger(beats) && beats > 1 ? [{ beats, beatType }] : []
  }
  const compound = inBeats(8).filter(({ beats }) => beats % 3 === 0)
  const simple = inBeats(4)
  const choices =
    read.beatType === 8
      ? [...compound, ...simple]
      : [...(read.beatType === 2 ? inBeats(2) : []), ...simple, ...compound]
  const hidden = choices.map((time) =>
    voices.reduce((sum, events) => sum + hiddenBeats(events, time), 0),
  )
  return choices[hidden.indexOf(Math.min(...hidden))]
}

function misreadIn(
  score: Score,
  { from, end }: { from: number; end: number },
  isPassed: (measure: number) => boolean,
): MisreadTime | undefined {
  const { time: read } = score.measures[from] ?? {}
  if (!read) return undefined
  const whole = measureTicks(read)
  // An empty measure says nothing. A pickup and the measure that completes it
  // may be as long as they are for that reason, so they are held to no length,
  // though they can be of the one the others agree on.
  const held = Array.from({ length: end - from }, (_, at) => from + at)
    .filter((measure) => hasNotes(score, measure))
    .map((measure) => ({
      measure,
      length: isPassed(measure) ? whole : lengthOf(score, measure),
      isFree:
        score.measures[measure]?.pickup === true ||
        pickupAfter(score, measure) > 0,
    }))
  const bound = held.filter(({ isFree }) => !isFree)
  const fits = ({ length }: { length: number | undefined }) => length === whole
  // The signature is right where it stands if its first measure fits it, and
  // so it is in a passage that does.
  const isInTime = bound.some(
    (one, index) =>
      fits(one) &&
      (index === 0 ||
        bound.some(
          (other) => other.measure === one.measure + 1 && fits(other),
        )),
  )
  if (isInTime) return undefined
  const byLength = Object.values(
    Object.groupBy(
      held.filter(({ length }) => length !== undefined),
      ({ length }) => String(length),
    ),
  )
  const against = (length: number | undefined) =>
    bound.filter((one) => one.length !== length).length
  const agreeing = byLength.find(
    (alike = []) =>
      alike.length >= FEWEST &&
      alike.filter(({ isFree }) => !isFree).length >= FEWEST_BOUND &&
      alike.length > against(alike[0]?.length),
  )
  const length = agreeing?.[0]?.length
  // Measures as long as the signature says are no sign that it is wrong.
  if (!agreeing || length === undefined || length === whole) return undefined
  // Where all of them are right once their groups are played, it is the groups
  // that make them long, and the time signature is right.
  const areGroups = ({ measure }: { measure: number }) =>
    unsaidGroupsIn(score, measure) !== undefined
  if (agreeing.every(areGroups)) return undefined
  const ofGroups = agreeing.filter(
    (one) => areGroups(one) || mayHaveUnsaidGroups(score, one.measure),
  )
  const voices = agreeing.flatMap(({ measure }) =>
    score.parts.flatMap(({ staves }) =>
      staves.flatMap((staff) =>
        (staff.measures[measure]?.voices ?? []).map(({ events }) => events),
      ),
    ),
  )
  const time = timeOf(length, read, voices)
  const isOfAll = against(length) === 0
  const isDoubtful = ofGroups.length * 2 >= agreeing.length
  return time && { from, end, time, length, isOfAll, isDoubtful }
}

// The time signatures of a score that most of their measures do not fit, each
// with the one they do. `isPassed` says of a measure whether it was passed as
// right in the length it has.
export function misreadTimes(
  score: Score,
  isPassed: (measure: number) => boolean,
): MisreadTime[] {
  return stretches(score.measures).flatMap(
    (stretch) => misreadIn(score, stretch, isPassed) ?? [],
  )
}

// The score with a time signature that was read wrong put right. An import
// takes a first measure that is short of the time it read for a pickup: one
// that fills the right time is none.
export function correctTime(score: Score, { from, time }: MisreadTime): Score {
  const whole = measureTicks(time)
  return produce(setTime(score, from, time), (draft) => {
    const meta = draft.measures[from]
    if (meta?.pickup && lengthOf(score, from) === whole) delete meta.pickup
  })
}
