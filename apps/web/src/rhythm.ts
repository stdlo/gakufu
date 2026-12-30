// Measures that don't add up to their time signature, and what an import most
// often misread where many of them don't: groups printed with no figure, and
// the time signature itself.

import {
  isEmpty,
  measureFullness,
  misreadTimes,
  staffMeasureAt,
  unsaidGroupsIn,
  type MeasureRef,
  type MisreadTime,
  type Score,
  type UnsaidGroups,
} from '@gakufu/core'
import { wrongLength } from './findings.ts'

export type Rhythm = {
  // The measures that are right once their groups with no figure are played
  // as groups.
  groups: Map<number, UnsaidGroups>
  // Each time signature that was read wrong, with the staves' measures that
  // the right one makes right.
  misread: { time: MisreadTime; at: MeasureRef[] }[]
  // Whether a staff's measure is one of those.
  isMisread: (at: MeasureRef) => boolean
}

function keyOf({ part, staff, measure }: MeasureRef): string {
  return `${part} ${staff} ${measure}`
}

function stavesAt(score: Score, measure: number): MeasureRef[] {
  return score.parts.flatMap(({ staves }, part) =>
    staves.map((_, staff) => ({ part, staff, measure })),
  )
}

// Whether a measure's length was passed as right on one of its staves.
function isPassed(score: Score, measure: number): boolean {
  return stavesAt(score, measure).some((at) => {
    const { passed } = staffMeasureAt(score, at)
    const wrong = passed && wrongLength(score, at)
    return wrong !== undefined && passed?.includes(wrong.words) === true
  })
}

const NOTHING_WRONG: Rhythm = {
  groups: new Map(),
  misread: [],
  isMisread: () => false,
}

export function rhythmOf(score: Score): Rhythm {
  const wrong = score.measures.flatMap((_, measure) =>
    stavesAt(score, measure).filter((at) => wrongLength(score, at)),
  )
  if (wrong.length === 0) return NOTHING_WRONG
  const passed = (measure: number) => isPassed(score, measure)
  const times = misreadTimes(score, passed)
  const sure = times.filter(({ isDoubtful }) => !isDoubtful)
  const misread = sure.map((time) => {
    // A measure with no notes gets rests of the new length.
    const comesRight = (at: MeasureRef) =>
      isEmpty(staffMeasureAt(score, at)) ||
      measureFullness(score, at, time.time) === undefined
    const at = wrong.filter(
      (one) =>
        time.from <= one.measure &&
        one.measure < time.end &&
        !passed(one.measure) &&
        comesRight(one),
    )
    return { time, at }
  })
  const groups = new Map<number, UnsaidGroups>()
  new Set(wrong.map(({ measure }) => measure)).forEach((measure) => {
    // Under a time signature that may be wrong nothing says how long it is to
    // be.
    const isTimeWrong = times.some(
      (time) => time.from <= measure && measure < time.end,
    )
    const found = isTimeWrong ? undefined : unsaidGroupsIn(score, measure)
    if (found && !passed(measure)) groups.set(measure, found)
  })
  const keys = new Set(misread.flatMap(({ at }) => at.map(keyOf)))
  return { groups, misread, isMisread: (at) => keys.has(keyOf(at)) }
}
