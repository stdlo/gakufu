// One line of the column of systems: whether its measures fit the page,
// and the system they make.

import { justify, type Line } from './breakLines.ts'
import type { SystemGeometry } from './geometry.ts'
import { sameInputs, type Measures } from './measures.ts'
import {
  heldVerses,
  planSystem,
  SYSTEM_INDENT,
  type SystemPlan,
} from './system.ts'

// How the score is drawn, as the owner has set it.
export type Look = {
  // 1 is the plain size; 1.2 draws everything a fifth larger.
  scale: number
  measureNumbers: boolean
  // The small 8 on a guitar's and a soprano recorder's clef.
  octaveMarks: boolean
}

export type System = {
  element: HTMLDivElement
  plan: SystemPlan
  // How tall it is on the page, in CSS pixels.
  height: number
  // The number printed at its start, if one is.
  number: number | undefined
  // What decides the plan, but for the verses held into it: its measures
  // and the hairpins and pedals that run into them. The plan is kept while
  // this is the same.
  plannedFrom: unknown[]
  // What decides the drawing, and what the drawing on screen was made
  // from: the system is redrawn when the two differ.
  inputs: unknown[]
  drawnFrom: unknown[] | undefined
  geometry: SystemGeometry | undefined
  // On or near the screen, as the observer last said. It tells of a new
  // system only once a frame has shown it, and until then this is
  // undefined, or what the system's place down the column says.
  near: boolean | undefined
  // The score's last line. It is stretched less than the others, and is
  // filled afresh once measures are added after it.
  isLast: boolean
  // Whether the line was broken from its measures as they are now. One
  // that was not is a line from before a change, away from the screen and
  // not measured since: its plan, height, and drawing are as they were.
  isChecked: boolean
}

// The page the lines are laid out for: its width in CSS pixels, and how
// the score is drawn on it.
export type Shape = { width: number; look: Look }

// The measure a line starts at, or one past every measure for no line.
export function startOf(system: System | undefined): number {
  return system?.plan.line.first ?? Infinity
}

export function endOf({ plan }: System): number {
  return plan.line.first + plan.line.count
}

export function holds(system: System, measure: number): boolean {
  return measure >= startOf(system) && measure < endOf(system)
}

// The width the measures of a line share, in drawing units.
export function lineWidth({ width, look }: Shape): number {
  return width / look.scale - SYSTEM_INDENT - 2
}

// Whether a line of `count` measures from `first` fits the page. Without
// `mayMeasure`, it is undefined where that takes a width nobody has
// measured.
export function fits(
  measures: Measures,
  line: Line,
  shape: Shape,
  mayMeasure: true,
): boolean
export function fits(
  measures: Measures,
  line: Line,
  shape: Shape,
  mayMeasure: boolean,
): boolean | undefined
export function fits(
  measures: Measures,
  { first, count }: Line,
  shape: Shape,
  mayMeasure: boolean,
): boolean | undefined {
  let sum = 0
  for (let index = first; index < first + count; index += 1) {
    const width = mayMeasure
      ? measures.widthOf(index)
      : measures.knownWidth(index)
    if (width === undefined) return undefined
    sum += width
  }
  const margins =
    measures.startWidth(first) + measures.warningWidth(first + count)
  return sum <= lineWidth(shape) - margins
}

// The system of a line: that of the system that was there before, with
// its element, where its plan and drawing still hold, and else a new one
// on `element`.
export function systemFor(
  measures: Measures,
  line: Line,
  shape: Shape,
  old: System | undefined,
  element: HTMLDivElement,
): System {
  const { width, look } = shape
  const end = line.first + line.count
  const score = measures.drawnTo(end)
  const isLast = end === measures.count
  const warning = measures.warningWidth(end)
  const own: number[] = []
  const plannedFrom: unknown[] = [
    width,
    look.scale,
    line.first,
    line.count,
    isLast,
    warning,
    measures.runningInto(line.first),
  ]
  for (let index = line.first; index < end; index += 1) {
    own.push(measures.widthOf(index))
    plannedFrom.push(...measures.inputsOf(index))
  }
  // Planning reads every note of the system, so the plan of a system
  // that an edit left alone is kept, however long the score is.
  const plan =
    old && sameInputs(old.plannedFrom, plannedFrom)
      ? { ...old.plan, heldVerses: heldVerses(score, old.plan.rows, line) }
      : planSystem(
          score,
          line.first,
          justify(
            own,
            lineWidth(shape) - warning,
            measures.startWidth(line.first),
            isLast,
          ),
          warning,
        )
  const isPickup = score.measures[line.first]?.pickup
  const number =
    look.measureNumbers && line.first > 0 && !isPickup
      ? measures.number(line.first)
      : undefined
  return {
    element,
    plan,
    height: plan.height * look.scale,
    number,
    plannedFrom,
    inputs: [
      number,
      plan.heldVerses.flat().join('|'),
      look.octaveMarks,
      ...plannedFrom,
    ],
    drawnFrom: old?.drawnFrom,
    geometry: old?.geometry,
    near: old?.near,
    isLast,
    isChecked: true,
  }
}
