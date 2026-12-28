// The repeat signs and endings of a score that measures are added to or
// taken from. What is left is played in the order it was, without what is
// gone and any pass with no ending left of its own, under signs that print
// has: every repeat has music and its end sign, and its endings follow one
// another, each but the last with an end sign.

import type { MeasureMeta } from './model.ts'
import { sections } from './performance.ts'

// Measures that follow one another, by their indexes, under one ending.
type Ending = { passes: number[]; measures: number[] }

type Repeat = {
  // From its start to its last end sign or ending.
  measures: number[]
  // Those before its endings.
  body: number[]
  endings: Ending[]
}

function endingsOf(
  measures: MeasureMeta[],
  start: number,
  own: (number[] | undefined)[],
): Ending[] {
  const endings: Ending[] = []
  own.forEach((passes, offset) => {
    if (!passes) return
    const last = endings.at(-1)
    if (last?.passes.join() === passes.join()) {
      last.measures.push(start + offset)
    } else endings.push({ passes, measures: [start + offset] })
  })
  // A last ending in which the next repeat starts goes on into that one.
  let next = start + own.length
  if (endings.length > 0 && measures[next]?.repeatStart) {
    const passes = measures[next]?.ending
    const carried: number[] = []
    while (passes && measures[next]?.ending?.join() === passes.join()) {
      carried.push(next)
      next += 1
    }
    if (passes && !passes.includes(1))
      endings.push({ passes, measures: carried })
  }
  return endings
}

function repeatsIn(measures: MeasureMeta[]): Repeat[] {
  return sections(measures).flatMap(({ start, end, endings: own }) => {
    const all = own.map((_, offset) => start + offset)
    if (!all.some((index) => measures[index]?.repeatEnd)) return []
    // An opened file may have music after an ending and before the end sign.
    // Its signs are then all that holds the repeat together.
    if (!measures[end - 1]?.ending || !own.at(-1)) {
      return [{ measures: all, body: all, endings: [] }]
    }
    const body = all.filter((_, offset) => !own[offset])
    return [{ measures: all, body, endings: endingsOf(measures, start, own) }]
  })
}

// The endings with the measures that are left of them, and their passes
// counted from one again. When all of the last is gone, the measure `after`
// it is played in its place, if there is one.
function endingsLeft(
  endings: Ending[],
  isLeft: (index: number) => boolean,
  after: number | undefined,
): Ending[] {
  const left = endings
    .map((ending) => ({ ...ending, measures: ending.measures.filter(isLeft) }))
    .filter(({ measures }) => measures.length > 0)
  const last = endings.at(-1)
  if (
    last &&
    left.length > 0 &&
    after !== undefined &&
    !last.measures.some(isLeft)
  ) {
    left.push({ passes: last.passes, measures: [after] })
  }
  const passes = [...new Set(left.flatMap((ending) => ending.passes))].toSorted(
    (a, b) => a - b,
  )
  return left.map((ending) => ({
    ...ending,
    passes: ending.passes.map((pass) => passes.indexOf(pass) + 1),
  }))
}

// Signs what is left of a repeat anew. With no music left before its endings
// there is nothing to repeat, and what is left is plain.
function signRepeat(
  signed: MeasureMeta[],
  repeat: Repeat,
  isLeft: (index: number) => boolean,
  after: number | undefined,
): void {
  const { measures, endings } = repeat
  const at = (index: number | undefined) =>
    index === undefined ? undefined : signed[index]
  const signEnd = (index: number | undefined) => {
    const meta = at(index)
    if (meta) meta.repeatEnd = true
  }
  const hadStartSign = at(measures[0])?.repeatStart
  const hadLastSign = at(measures.at(-1))?.repeatEnd
  for (const index of measures.filter(isLeft)) {
    delete signed[index]?.repeatStart
    delete signed[index]?.repeatEnd
  }
  for (const index of endings.flatMap((ending) => ending.measures)) {
    delete signed[index]?.ending
  }
  const body = repeat.body.filter(isLeft)
  const first = at(body[0])
  if (!first) return
  if (hadStartSign) first.repeatStart = true

  const left = endingsLeft(endings, isLeft, after)
  const last = left.at(-1)
  const [start] = last?.measures ?? []
  const isOldLast =
    start !== undefined && endings.at(-1)?.measures.includes(start) === true
  if (!last || (left.length === 1 && endings.length > 1)) {
    // An ending left alone is played each time, as music after the repeat
    // when it was the last and as a part of the repeat when it was not.
    signEnd(!last || isOldLast ? body.at(-1) : last.measures.at(-1))
    return
  }
  for (const ending of left) {
    for (const index of ending.measures) {
      const meta = at(index)
      if (meta) meta.ending = [...ending.passes]
    }
    const isSigned =
      ending !== last || left.length === 1 || (isOldLast && hadLastSign)
    if (isSigned) signEnd(ending.measures.at(-1))
  }
}

// What the measures that are left say once `count` of them from `from` on
// are gone. A sign on a measure that is gone moves to the nearest one left
// of its repeat.
export function withoutMeasures(
  measures: MeasureMeta[],
  from: number,
  count: number,
): MeasureMeta[] {
  const isLeft = (index: number) => index < from || index >= from + count
  const signed = measures.map((meta) => ({ ...meta }))
  const repeats = repeatsIn(measures)
  // Where the next repeat goes back to when it has no start sign.
  let start = 0
  for (const repeat of repeats) {
    const all = [
      ...repeat.measures,
      ...repeat.endings.flatMap((ending) => ending.measures),
    ]
    if (!all.every(isLeft)) {
      const next = Math.max(...all.map((index) => index + 1), from + count)
      const { ending, repeatStart } = measures[next] ?? {}
      const isFree =
        next < measures.length &&
        !ending &&
        !repeatStart &&
        !repeats.some((other) => other.measures.includes(next))
      signRepeat(signed, repeat, isLeft, isFree ? next : undefined)
    }
    const left = repeat.measures.filter(isLeft)
    const first = signed[left[0] ?? -1]
    const end = left.findLast((index) => {
      const { ending, repeatEnd } = signed[index] ?? {}
      return ending || repeatEnd
    })
    if (!first || end === undefined) continue
    const isAfterOthers = measures
      .slice(start, left[0])
      .some((_, offset) => isLeft(start + offset))
    if (isAfterOthers) first.repeatStart = true
    start = end + 1
  }
  return signed.filter((_, index) => isLeft(index))
}

// The ending that measures put in at an index are under: that of the one
// they go before, when they go in among a repeat's endings.
export function endingAt(
  measures: MeasureMeta[],
  at: number,
): number[] | undefined {
  const after = measures[at]
  return measures[at - 1]?.ending && !after?.repeatStart
    ? after?.ending
    : undefined
}
