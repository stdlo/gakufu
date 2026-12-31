// Where in a measure its notes stand, by when they begin, and how they keep
// their places while others are written beside them.

import { StaveNote, type Formatter, type TickContext } from 'vexflow/bravura'

// The notes and rests of a measure that begin together: when, in VexFlow's
// ticks from the start of the measure, when the longest of them ends, and how
// far in they stand from where the first may. `left` and `right` are the room
// they take at least on either side of that place.
export type Onset = {
  tick: number
  end: number
  x: number
  left: number
  right: number
  hasNote: boolean
}

// How the notes of a measure are spaced: how far in from its left end the first
// may stand, how much room there is from there on, and what stands in it.
export type Spacing = { start: number; room: number; onsets: Onset[] }

type Moment = { tick: number; context: TickContext }

function momentsOf(formatter: Formatter): Moment[] {
  const contexts = formatter.getTickContexts()
  if (!contexts) return []
  const { list, map, resolutionMultiplier } = contexts
  return list.flatMap((at) => {
    const context = map[at]
    return context ? [{ tick: at / resolutionMultiplier, context }] : []
  })
}

function onsetOf({ tick, context }: Moment): Onset {
  const left = context.getMetrics().totalLeftPx
  const hasNote = context
    .getTickables()
    .some((one) => one instanceof StaveNote && !one.isRest())
  const right = context.getWidth() - left
  const end = tick + context.getMaxTicks().value()
  return { tick, end, x: context.getX(), left, right, hasNote }
}

// What stands in a measure once its formatter has measured it.
export function onsetsOf(formatter: Formatter): Onset[] {
  return momentsOf(formatter).map(onsetOf)
}

// Puts the notes of a measure at the places given, one for each onset. A rest
// in the middle of the measure stays there.
export function putOnsets(formatter: Formatter, onsets: Onset[]): void {
  momentsOf(formatter).forEach(({ context }, index) => {
    const to = onsets[index]?.x
    if (to === undefined) return
    const by = to - context.getX()
    context.setX(to)
    for (const rest of context.getCenterAlignedTickables()) {
      rest.setCenterXShift(rest.getCenterXShift() - by)
    }
  })
}

// How much is left clear after a note, besides what it takes, so that a run of
// short notes reads as it does on a line that is laid out anew.
const CLEAR_AFTER = 8

// How much room two onsets that follow one another need from one to the next.
// Two that stood so before, and take no more room now, stay as near, but for a
// rest that has become a note.
function gap(
  [from, to]: [Onset, Onset],
  [wasFrom, wasTo]: [Onset | undefined, Onset | undefined],
): number {
  const clear = from.hasNote ? CLEAR_AFTER : 0
  const needed = from.right + clear + to.left
  const isAsBefore =
    wasFrom !== undefined &&
    wasTo !== undefined &&
    from.right <= wasFrom.right &&
    to.left <= wasTo.left &&
    to.hasNote === wasTo.hasNote
  return isAsBefore ? Math.min(needed, wasTo.x - wasFrom.x) : needed
}

// Places the onsets of a measure where those before them stood. A new one goes
// between its neighbours by its time, and where it needs more room than that,
// what follows it gives way to the right. Where the measure has become wider,
// `room` now being what its notes have, the rests at its end are spread anew.
export function keepingPlaces(
  now: Onset[],
  before: Spacing,
  room: number,
): Onset[] {
  const lastNote = before.onsets.findLastIndex(({ hasNote }) => hasNote)
  const kept =
    room > before.room ? before.onsets.slice(0, lastNote + 1) : before.onsets
  const was = new Map(kept.map((onset) => [onset.tick, onset]))
  const end = Math.max(...now.map((onset) => onset.end))
  const stops = [...kept, { tick: end, x: room }]
  const placed: Onset[] = []
  for (const onset of now) {
    const previous = placed.at(-1)
    const least = previous
      ? previous.x +
        gap([previous, onset], [was.get(previous.tick), was.get(onset.tick)])
      : onset.left
    const wanted = was.get(onset.tick)?.x ?? newPlace(onset.tick, placed, stops)
    placed.push({ ...onset, x: Math.max(least, wanted) })
  }
  return placed
}

// Where a new moment goes after those placed: as far between the last of them
// and the next of the places that are known as its time says, but no further on
// than the two before it are apart for theirs. The last of a run of short notes
// stays with the run, however wide the measure is.
function newPlace(
  tick: number,
  placed: Onset[],
  stops: { tick: number; x: number }[],
): number {
  const previous = placed.at(-1)
  const next = stops.find((stop) => stop.tick > tick)
  if (!previous || !next) return 0
  const time = tick - previous.tick
  const byTime = (time * (next.x - previous.x)) / (next.tick - previous.tick)
  const earlier = placed.at(-2)
  const asBefore = earlier
    ? (time * (previous.x - earlier.x)) / (previous.tick - earlier.tick)
    : Infinity
  return previous.x + Math.min(byTime, asBefore)
}

// The room the onsets of a measure take, to the end of the last.
export function roomTaken(onsets: Onset[]): number {
  const last = onsets.at(-1)
  return last ? last.x + last.right : 0
}
