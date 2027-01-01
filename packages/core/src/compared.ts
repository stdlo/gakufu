// The measures a person compared with the original page and ticked as being as
// the page has them. A tick holds for as long as the measure stays as it was
// then: its notes, marks, words, and signs, in every part.

import { produce } from 'immer'
import { hashOf } from './hash.ts'
import { isSameTime } from './measures.ts'
import type { MeasureMeta, Score, StaffMeasure } from './model.ts'
import { octaveLinesKey } from './writtenMeasures.ts'

// A value as text that is the same whatever order its fields were set in.
function plainText(value: unknown): string {
  return JSON.stringify(value, (_, held: unknown) =>
    typeof held === 'object' && held !== null && !Array.isArray(held)
      ? Object.fromEntries(
          Object.entries(held).toSorted(([one], [other]) =>
            one < other ? -1 : 1,
          ),
        )
      : held,
  )
}

// What a staff's measure is known by. An edit makes a new object of each
// measure it changes, so the others are not read again.
const known = new WeakMap<StaffMeasure, number>()

function staffMeasureHash(measure: StaffMeasure): number {
  const found = known.get(measure)
  if (found !== undefined) return found
  const { clef, clefChanges, voices } = measure
  const events = voices.map((voice) => voice.events)
  const hash = hashOf(plainText([clef, clefChanges, events]))
  known.set(measure, hash)
  return hash
}

// What is printed of a measure over all its staves. Where a line starts is how
// the score is laid out, and a time signature is printed only where it is a new
// one.
function printedMeta(score: Score, measure: number, meta: MeasureMeta) {
  const {
    time,
    starts: _starts,
    recognized: _recognized,
    compared: _compared,
    ...printed
  } = meta
  const before = score.measures[measure - 1]
  const isNewTime = !before || !isSameTime(before.time, time)
  return { ...printed, ...(isNewTime && { time }) }
}

// A number that stands for all a page has of a measure: the same while nothing
// of it is changed, and all but surely another once something is.
function fingerprint(score: Score, measure: number, meta: MeasureMeta): number {
  const staves = score.parts.flatMap((part) =>
    part.staves.map((staff) => {
      const held = staff.measures[measure]
      return [held && staffMeasureHash(held), octaveLinesKey(staff, measure)]
    }),
  )
  return hashOf(plainText([printedMeta(score, measure, meta), staves]))
}

// Which measures of a score are ticked, which the screen asks at every key.
const ticks = new WeakMap<Score, boolean[]>()

function ticksOf(score: Score): boolean[] {
  const found = ticks.get(score)
  if (found) return found
  const read = score.measures.map(
    (meta, measure) =>
      meta.compared !== undefined &&
      meta.compared === fingerprint(score, measure, meta),
  )
  ticks.set(score, read)
  return read
}

export function isCompared(score: Score, measure: number): boolean {
  return ticksOf(score)[measure] === true
}

export function comparedCount(score: Score): number {
  return ticksOf(score).filter(Boolean).length
}

// The score with these measures ticked as they are now, or with their ticks
// taken off.
export function setCompared(
  score: Score,
  measures: number[],
  isTicked: boolean,
): Score {
  return produce(score, (draft) => {
    for (const measure of measures) {
      const meta = score.measures[measure]
      const changed = draft.measures[measure]
      if (!meta || !changed) continue
      if (isTicked) changed.compared = fingerprint(score, measure, meta)
      else delete changed.compared
    }
  })
}

export function withoutTicks(score: Score): Score {
  return setCompared(
    score,
    score.measures.map((_, measure) => measure),
    false,
  )
}

// Whether an edit changed what is printed of one measure alone.
function changesOnly(before: Score, after: Score, measure: number): boolean {
  return (
    before.measures.length === after.measures.length &&
    after.measures.every((meta, at) => {
      const was = before.measures[at]
      return (
        at === measure ||
        (was !== undefined &&
          fingerprint(before, at, was) === fingerprint(after, at, meta))
      )
    })
  )
}

// A score after an edit without the ticks of the measures the edit changed. The
// measure at hand, which is being compared, keeps its tick where it alone was
// changed: it was mended by the page. An edit that changes others too is no
// mending of it.
export function dropStaleCompared(
  before: Score,
  after: Score,
  atHand?: number,
): Score {
  const stale = after.measures.flatMap(({ compared }, measure) =>
    compared === undefined || isCompared(after, measure) ? [] : [measure],
  )
  const isMended =
    atHand !== undefined &&
    stale.includes(atHand) &&
    changesOnly(before, after, atHand)
  const dropped = setCompared(after, stale, false)
  return isMended ? setCompared(dropped, [atHand], true) : dropped
}

// Whether another version of a score has a tick on the measure that is this
// one, or nothing where the measure is not the same there. A measure read from
// a page is known by which one it was, since others may have been added or
// deleted before it.
function tickedIn(
  other: Score,
): (score: Score, measure: number) => boolean | undefined {
  const read = new Map(
    other.measures.map(({ recognized }, at) => [recognized, at]),
  )
  return (score, measure) => {
    const meta = score.measures[measure]
    if (!meta) return undefined
    const { recognized } = meta
    const at = recognized === undefined ? measure : read.get(recognized)
    const there = at === undefined ? undefined : other.measures[at]
    if (at === undefined || !there) return undefined
    const isSame =
      fingerprint(other, at, there) === fingerprint(score, measure, meta)
    return isSame ? isCompared(other, at) : undefined
  }
}

function withTicks(
  score: Score,
  isTicked: (measure: number) => boolean,
): Score {
  const measures = score.measures.map((_, measure) => measure)
  const on = new Set(measures.filter(isTicked))
  const off = measures.filter((measure) => !on.has(measure))
  return setCompared(setCompared(score, [...on], true), off, false)
}

const hasTicks = ({ measures }: Score): boolean =>
  measures.some(({ compared }) => compared !== undefined)

// A score as it was before or after an edit, with the ticks of now: each
// measure that is the same in both has the one it has now.
export function withComparedOf(score: Score, now: Score): Score {
  if (!hasTicks(score) && !hasTicks(now)) return score
  const inNow = tickedIn(now)
  return withTicks(
    score,
    (measure) => inNow(score, measure) ?? isCompared(score, measure),
  )
}

// The music of a score alone, without its ticks.
function untickedText({ measures, ...score }: Score): string {
  const metas = measures.map(({ compared: _, ...meta }) => meta)
  return plainText({ ...score, measures: metas })
}

// Two versions of a score that were set apart since `base`, if that is known,
// made one with the ticks of both, or nothing where both changed the music. A
// tick that only one of the two set or took off is as that one has it.
export function joinCompared(
  ours: Score,
  theirs: Score,
  base: Score | undefined,
): Score | undefined {
  const [our, their] = [untickedText(ours), untickedText(theirs)]
  const before = base && untickedText(base)
  if (our !== their && our !== before && their !== before) return undefined
  const score = our === before ? theirs : ours
  const [inOurs, inTheirs] = [tickedIn(ours), tickedIn(theirs)]
  const inBase = base && tickedIn(base)
  return withTicks(score, (measure) => {
    const isOurs = inOurs(score, measure)
    const isTheirs = inTheirs(score, measure)
    if (isOurs === undefined) return isTheirs ?? false
    if (isTheirs === undefined) return isOurs
    const wasTicked = inBase?.(score, measure) ?? false
    return isOurs === wasTicked ? isTheirs : isOurs
  })
}
