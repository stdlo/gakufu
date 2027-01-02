// A line that notes are being written in, or were last, kept still: what is
// written stays where it is on the page, and only what follows makes room.

import type { Part, Score } from '@gakufu/core'

import { justify, sumOf, type Line } from './breakLines.ts'
import {
  CLOSEST,
  inputsOf,
  lineWidth,
  musicOf,
  openFrom,
  planned,
  roomToWrite,
  widthIn,
  withPlan,
  type Shape,
  type System,
} from './columnLine.ts'
import { sameInputs, type Measures } from './measures.ts'
import { keepingPlaces, onsetsOf, roomTaken, type Onset } from './onsets.ts'

// Less of a difference between two widths is one of rounding.
const SAME_WIDTH = 0.01

// A measure of a line that is kept still: how wide it was, how wide it has to
// be for what is in it now, and what stands in it.
type StillMeasure = {
  width: number
  needed: number
  now: Onset[]
}

function stillMeasure(
  measures: Measures,
  shape: Shape,
  { plan, music, before: drawnThen }: System,
  offset: number,
  isWritten: boolean,
): StillMeasure {
  const index = plan.line.first + offset
  const width = plan.widths[offset]
  const before = plan.spacings[offset]
  if (width === undefined || !before) {
    return { width: 0, needed: widthIn(measures, shape, index), now: [] }
  }
  const isSame =
    sameInputs(music[offset], measures.inputsOf(index)) &&
    sameInputs(drawnThen[offset], measures.drawnBefore(index))
  const now = isSame
    ? before.onsets
    : onsetsOf(measures.engravedAt(index).formatter)
  const start = offset === 0 ? measures.startWidth(index) : 0
  const taken = roomTaken(keepingPlaces(now, before, before.room))
  const { last, next } = shape.writing ?? {}
  // The last measure written gives back what it was made wider by, once it is
  // full and the next note goes in another.
  if (index === last && index !== next && index === measures.writtenEnd - 1) {
    const own = start + measures.widthOf(index)
    return { width, needed: Math.max(own, width + taken - before.room), now }
  }
  // Notes may have been closer to the barline than they have to be.
  const had = Math.max(before.room, roomTaken(before.onsets))
  // Room for all that is to be written is made before the first note is.
  const isBlank = !before.onsets.some(({ hasNote }) => hasNote)
  const toWrite =
    isWritten && isBlank && index === next && index >= measures.writtenEnd - 1
      ? start + roomToWrite(measures, index)
      : 0
  const needed = Math.max(width + Math.max(0, taken - had), toWrite)
  return { width, needed, now }
}

// How wide the measures of a line that is kept still are. All stay as they were
// where that is what each needs. Otherwise those before the first that needs
// another width stay, and those after it share what it leaves them. Undefined
// where that is too little.
function stillWidths(
  measures: Measures,
  shape: Shape,
  line: Line,
  own: StillMeasure[],
): number[] | undefined {
  const end = line.first + line.count
  const isLast = end === measures.count
  const room = lineWidth(shape) - measures.warningWidth(end)
  const changes = own.map(
    ({ width, needed }) => Math.abs(needed - width) > SAME_WIDTH,
  )
  const from = changes.includes(true) ? changes.indexOf(true) : own.length
  const settled = own.map(({ needed }, at) =>
    at < from || changes[at] ? needed : 0,
  )
  const others = settled.map((width, at) =>
    width > 0 ? 0 : measures.widthOf(line.first + at),
  )
  const left = room - sumOf(settled)
  if (sumOf(others) * CLOSEST > left + SAME_WIDTH) return undefined
  const open = openFrom(measures, shape, line)
  const isAnyOpen = others.slice(open).some((width) => width > 0)
  const shares = justify(others, left, 0, isLast, isAnyOpen ? open : 0)
  const widths = settled.map((width, at) => width + (shares[at] ?? 0))
  // With no other to take it, what is left is the last one's.
  const last = widths.at(-1)
  const isTaken = isLast || others.some((width) => width > 0)
  return isTaken || last === undefined ? widths : widths.with(-1, last + left)
}

function isSame(before: unknown, now: unknown): boolean {
  return before === now || JSON.stringify(before) === JSON.stringify(now)
}

// Whether a part is drawn with the same staves and rows under them.
function hasSameRows(before: Part, now: Part | undefined): boolean {
  if (!now || before.staves.length !== now.staves.length) return false
  const { staves: _, ...own } = before
  const { staves: __, ...others } = now
  return isSame(own, others)
}

// Whether a measure of one score is in the next where it was, with its key and
// its time, whatever notes it now has. What a staff has in a measure that has
// moved along the score is the same object elsewhere.
function isSameMeasure(before: Score, now: Score, index: number): boolean {
  const [was, is] = [before.measures[index], now.measures[index]]
  const stavesNow = now.parts.flatMap(({ staves }) => staves)
  const hasMoved = before.parts
    .flatMap(({ staves }) => staves)
    .some(({ measures }, staff) => {
      const others = stavesNow[staff]?.measures ?? []
      const [old, own] = [measures[index], others[index]]
      return (
        old !== own &&
        old !== undefined &&
        own !== undefined &&
        (others.includes(old) || measures.includes(own))
      )
    })
  return !hasMoved && isSame([was?.key, was?.time], [is?.key, is?.time])
}

// Whether a line of one score is there in the next. It is not once a measure has
// come into it or gone from it but at the end of the score, once the score says
// another end of it, or once other rows are shown under a staff.
function isSameLine(
  before: Measures,
  now: Measures,
  { first, count }: Line,
): boolean {
  const end = Math.min(first + count, before.count, now.count)
  const indexes = Array.from({ length: end - first }, (_, at) => first + at)
  return (
    (before.lineEnd(first) === now.lineEnd(first) ||
      before.count !== now.count) &&
    indexes.every((index) => isSameMeasure(before.score, now.score, index)) &&
    before.score.parts.length === now.score.parts.length &&
    before.score.parts.every((part, index) =>
      hasSameRows(part, now.score.parts[index]),
    )
  )
}

// The system of a line that notes are being written in, with what is written
// where it was as far as there is room for the new. Measures that are left with
// too little at its end go to the next line, but never the one last written in.
// While none are written, a line that was kept so still is, with all of its
// measures. Undefined where there is no way to keep it, the line is gone from
// the score since `before`, or notes are written in another, and it is laid out
// as any other is.
export function stillSystem(
  measures: Measures,
  shape: Shape,
  old: System,
  before: Measures,
): System | undefined {
  const { writing } = shape
  const { first, count } = old.plan.line
  if (!writing && !old.isStill) return undefined
  if (!isSameLine(before, measures, old.plan.line)) return undefined
  // A line that ends the score goes on with a measure that is added to it.
  const lineEnd = measures.lineEnd(first) ?? measures.count
  const most = old.isLast ? lineEnd - first : Math.min(count, lineEnd - first)
  const written = writing
    ? [writing.last, writing.next].find(
        (index) => index >= first && index < first + most,
      )
    : first + Math.min(count, most) - 1
  if (written === undefined) return undefined
  for (let held = most; first + held > written; held -= 1) {
    const system = stillLine(measures, shape, old, held)
    if (system) return system
  }
  return undefined
}

function stillLine(
  measures: Measures,
  shape: Shape,
  old: System,
  count: number,
): System | undefined {
  const line = { first: old.plan.line.first, count }
  const inputs = inputsOf(measures, line, shape, true)
  const { element, plan } = old
  if (sameInputs(old.inputs, inputs)) {
    return withPlan(measures, shape, old, inputs, old, element, true)
  }
  const music = musicOf(measures, line)
  const isWritten =
    count !== plan.line.count ||
    !sameInputs(old.before[0], measures.drawnBefore(line.first)) ||
    !sameInputs(old.music.flat(), music.flat())
  const own = music.map((_, offset) =>
    stillMeasure(measures, shape, old, offset, isWritten),
  )
  const widths = stillWidths(measures, shape, line, own)
  if (!widths) return undefined
  // The notes of a measure that has become too narrow for them are spaced anew.
  const onsets = own.map(({ width, now }, offset) => {
    const wider = (widths[offset] ?? 0) - width
    const before = plan.spacings[offset]
    if (!before) return undefined
    const room = before.room + wider
    const kept = keepingPlaces(now, before, room)
    const fits = wider > -SAME_WIDTH || roomTaken(kept) <= room
    return fits ? kept : undefined
  })
  const place = { line, widths, onsets }
  const still = planned(measures, shape, place, old, plan.rooms)
  return withPlan(measures, shape, still, inputs, old, element, true)
}
