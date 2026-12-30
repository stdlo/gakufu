// Groups that a page prints with no figure over them: six sixteenths to a
// beat with no "6", or three eighths with no "3". An import reads them as
// plain notes, and the measure comes out too long. Here they are found, where
// playing them as groups makes the measure right, and played so.
//
// A measure is read only where there is one way to do it: with two ways to pick
// the groups, nothing says which the page has.

import { produce } from 'immer'
import { setClefChanges } from './clefs.ts'
import { restsFor } from './fill.ts'
import {
  groupsToFit,
  linesOf,
  onlyChoice,
  placesOf,
  startsAt,
  type Kind,
  type Line,
  type Place,
} from './groupPlaces.ts'
import { lengthsIn } from './measures.ts'
import {
  measureMetaAt,
  staffMeasureAt,
  type Event,
  type MeasureMeta,
  type Score,
  type StaffTime,
  type TimeSignature,
  type Voice,
} from './model.ts'
import { movedBy, plainLength, rereadVoice } from './rereadVoice.ts'
import { moveUnchecked } from './take/unsure.ts'
import {
  beatOf,
  durationTicks,
  eventStarts,
  measureTicks,
  pickupAfter,
  voiceTicks,
} from './ticks.ts'

// How many notes the groups of a measure have.
export type UnsaidGroups = 'six' | 'three' | 'both'

// A line read again: what it holds, and where each moment of it went.
type Read = { line: Line; events: Event[]; moved: (tick: number) => number }

// The voices of a part's measure read again, and what was found in them:
// which groups, whether all are sure, and whether a voice that has none is
// filled by its notes, without being as long as the ones that are too long: it
// then says how long the measure is.
type Reading = {
  lines: Read[]
  kinds: Set<Kind>
  isSure: boolean
  isFilled: boolean
}

// A staff's measure put right.
type Mended = {
  part: number
  staff: number
  voices: Voice[]
  moved: (tick: number) => number
  length: number
}

type Found = { groups: UnsaidGroups; staves: Mended[] }

type Wanted = {
  length: number
  // How long the longest voice of the measure is as it was read.
  longest: number
  time: TimeSignature
  beat: number
}

// The lines with the groups of these places played in each.
function readWith(
  lines: Line[],
  placesFor: (line: Line) => Place[] | undefined,
  { length, longest, time, beat }: Wanted,
): Reading | undefined {
  const plain = plainLength(beat)
  const kinds = new Set<Kind>()
  let isSure = true
  let isFilled = false
  const read = lines.flatMap((line): Read[] => {
    const places = placesFor(line)
    if (!places) return []
    const groups = places.flatMap((place) => startsAt(place, plain))
    const kindAt = (group: number) =>
      line.places.find((place) => startsAt(place, plain).includes(group))?.kind
    const events =
      groups.length === 0
        ? line.voice.events
        : rereadVoice(line.voice, {
            groups,
            own: (group) => kindAt(group) !== undefined,
            isFirstVoice: line.isFirstVoice,
            length,
            time,
          })
    if (!events) return []
    const own = groups.flatMap((group) => kindAt(group) ?? [])
    own.forEach((kind) => kinds.add(kind))
    isSure &&= places.every((place) => place.isSure)
    isFilled ||=
      own.length === 0 &&
      line.length < longest &&
      voiceTicks({ events }) === length &&
      events.every(({ notes }) => notes.length > 0)
    return [{ line, events, moved: movedBy(groups, beat) }]
  })
  return read.length === lines.length
    ? { lines: read, kinds, isSure, isFilled }
    : undefined
}

// The lines read as a program writes them that goes by what is printed over
// what: a note of one hand starts where the notes over it do, with empty time
// before it where they were read too long. A group then takes its time in
// every voice.
function readTogether(lines: Line[], wanted: Wanted): Reading | undefined {
  const { length, beat } = wanted
  const isShort = lines.some(
    (line) => line.isFirstVoice && line.length < length,
  )
  const longest = Math.max(0, ...lines.map((line) => line.length))
  const count = groupsToFit(longest, length, beat)
  if (isShort || count === undefined) return undefined
  const places = onlyChoice(placesOf(lines, plainLength(beat)), count, beat)
  return places && readWith(lines, () => places, wanted)
}

// The lines read each by itself, as a program writes them that counts every
// voice from the barline. One that adds up stays as it is.
function readApart(lines: Line[], wanted: Wanted): Reading | undefined {
  const { length, beat } = wanted
  return readWith(
    lines,
    ({ places, isFirstVoice, length: own }) => {
      // A voice after the first may end early, but with a group in it there
      // is no telling where.
      if (own < length)
        return isFirstVoice || places.length > 0 ? undefined : []
      const count = groupsToFit(own, length, beat)
      return count === undefined ? undefined : onlyChoice(places, count, beat)
    },
    wanted,
  )
}

function hasSameNotes(a: Reading, b: Reading): boolean {
  const [first, second] = [a, b].map(({ lines }) =>
    JSON.stringify(lines.map(({ events }) => events)),
  )
  return first === second
}

// The one reading of a part's measure that makes it this long.
function readingOf(lines: Line[], wanted: Wanted): Reading | undefined {
  const together = readTogether(lines, wanted)
  const apart = readApart(lines, wanted)
  if (!together || !apart) return together ?? apart
  return hasSameNotes(together, apart) ? together : undefined
}

function mendedStaves(
  count: number,
  part: number,
  reading: Reading,
  { length, time }: Wanted,
): Mended[] {
  return Array.from({ length: count }, (_, staff) => {
    const read = reading.lines.filter(({ line }) => line.staff === staff)
    // A moment of a staff goes where the note of it goes that starts there.
    const lineAt = (tick: number) =>
      read.find(({ line }) => eventStarts(line.voice).includes(tick)) ?? read[0]
    return {
      part,
      staff,
      voices:
        read.length > 0
          ? read.map(({ events }) => ({ events }))
          : [{ events: restsFor(0, length, time) }],
      moved: (tick) => lineAt(tick)?.moved(tick) ?? tick,
      length,
    }
  })
}

function findIn(score: Score, measure: number): Found | undefined {
  const { time, pickup } = measureMetaAt(score, measure)
  const beat = beatOf(time)
  // Three to a beat is plain where the beat is dotted, and how long a pickup
  // is to be, its measure does not say.
  if (beat.dots > 0 || pickup) return undefined
  const whole = measureTicks(time)
  const beatTicks = durationTicks(beat)
  const plain = plainLength(beatTicks)
  const lines = score.parts.map((part) =>
    linesOf(part, measure, { whole, plain }),
  )
  const longest = Math.max(...lines.flat().map((line) => line.length))
  // The measure is whole, or makes a whole one with the pickup after it.
  const lengths = new Set([whole, whole - pickupAfter(score, measure)])
  const found = [...lengths].flatMap((length): Found[] => {
    const wanted = { length, longest, time, beat: beatTicks }
    const readings = lines.flatMap((held) => readingOf(held, wanted) ?? [])
    const kinds = new Set(readings.flatMap((reading) => [...reading.kinds]))
    const [kind] = kinds
    if (readings.length < score.parts.length || !kind) return []
    const isDoubtful =
      readings.some(({ isSure }) => !isSure) &&
      !readings.some(({ isFilled }) => isFilled)
    if (isDoubtful) return []
    return [
      {
        groups: kinds.size > 1 ? 'both' : kind,
        staves: readings.flatMap((reading, index) =>
          mendedStaves(
            score.parts[index]?.staves.length ?? 0,
            index,
            reading,
            wanted,
          ),
        ),
      },
    ]
  })
  return found.length === 1 ? found[0] : undefined
}

// What was last found in a measure, and what it was found from. An edit leaves
// nearly every measure as it was, so a long score is not read whole for it.
const lastFound = new WeakMap<
  MeasureMeta,
  { from: unknown[]; found: Found | undefined }
>()

function foundIn(score: Score, measure: number): Found | undefined {
  const meta = measureMetaAt(score, measure)
  const staves = score.parts.flatMap((part) =>
    part.staves.flatMap((staff) => staff.measures[measure] ?? []),
  )
  const whole = measureTicks(meta.time)
  const isTooLong = staves.some((staff) =>
    lengthsIn(staff).some((length) => length > whole),
  )
  if (!isTooLong) return undefined
  const from = [pickupAfter(score, measure), ...staves]
  const last = lastFound.get(meta)
  const isSame =
    last?.from.length === from.length &&
    from.every((one, index) => one === last.from[index])
  if (isSame) return last.found
  const found = findIn(score, measure)
  lastFound.set(meta, { from, found })
  return found
}

// The groups with no figure in a measure that is too long, where playing them
// as groups makes it right on every staff.
export function unsaidGroupsIn(
  score: Score,
  measure: number,
): UnsaidGroups | undefined {
  return foundIn(score, measure)?.groups
}

// The score with the groups that have no figure played as sixes and threes in
// these measures. What a measure was unsure of, it still is: how long its
// notes are says nothing of whether they are the right ones.
export function playUnsaidGroups(score: Score, measures: number[]): Score {
  return produce(score, (draft) => {
    for (const measure of measures) {
      for (const mended of foundIn(score, measure)?.staves ?? []) {
        const { part, staff: index, voices, moved, length } = mended
        const held = staffMeasureAt(draft, { part, staff: index, measure })
        moveUnchecked(held, () => {
          held.voices = voices
        })
        const changes = (held.clefChanges ?? []).map(({ at, clef }) => ({
          at: Math.round(moved(at)),
          clef,
        }))
        setClefChanges(
          held,
          changes.filter(({ at }) => at < length),
        )
        const staff = draft.parts[part]?.staves[index]
        const movedTime = (time: StaffTime): StaffTime =>
          time.measure === measure
            ? { measure, tick: Math.round(moved(time.tick)) }
            : time
        staff?.octaveLines?.forEach((line) => {
          line.from = movedTime(line.from)
          line.to = movedTime(line.to)
        })
      }
    }
  })
}
