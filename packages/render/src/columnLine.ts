// One line of the column of systems: whether its measures fit the page,
// and the system they make.

import type { Score } from '@gakufu/core'
import { fillLine, justify, type Line } from './breakLines.ts'
import type { SystemGeometry } from './geometry.ts'
import { SYSTEM_INDENT, type SystemLayout, type SystemMarks } from './layOut.ts'
import { heldLinesKey } from './lyrics.ts'
import { sameInputs, type Measures } from './measures.ts'
import { heldLines, planSystem, type SystemPlan } from './system.ts'
import { leadingOut } from './tabMarks.ts'

// How the score is drawn, as the user has set it.
export type Look = {
  // 1 is the plain size; 1.2 draws everything a fifth larger.
  scale: number
  // How much smaller the music may be drawn than `scale` where the score says
  // which measures share a line and they need it: 0.5 is half the size.
  smallest: number
  measureNumbers: boolean
  // The small 8 on a guitar's and a soprano recorder's clef.
  octaveMarks: boolean
}

export type System = {
  element: HTMLDivElement
  plan: SystemPlan
  // What its plan was measured from, kept until its first drawing is made of
  // it, or it is clear that there is none for now.
  layout: SystemLayout | undefined
  // How tall it is on the page, in CSS pixels.
  height: number
  // What is drawn on it besides the music.
  marks: SystemMarks
  // What decides the plan and the drawing, and what the drawing on screen
  // was made from. The room a system has is measured from its drawing, so
  // whatever changes one changes the other: the plan is kept while this is
  // the same, and the system is redrawn when the two differ.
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

// How close the measures may stand on a line that the score says the end of, as
// a share of the widths they have where a line is filled with what fits.
const CLOSEST = 0.9

// A size is told in twentieths, so that a line which fills up as notes are
// written in it makes the music smaller now and then and not at each note.
const SIZES = 20

// How many lines are measured to tell the size of a score by, before any is
// laid out.
const LINES_MEASURED = 4

// The width the measures of a line share, in drawing units.
export function lineWidth({ width, look }: Shape): number {
  return width / look.scale - SYSTEM_INDENT - 2
}

// Whether a line of `count` measures from `first` fits the page, with each as
// wide as it is or, on a line whose end the score says, as `closeness` lets it
// be. Without `mayMeasure`, it is undefined where that takes a width nobody has
// measured.
function fits(
  measures: Measures,
  { first, count }: Line,
  shape: Shape,
  mayMeasure: boolean,
  closeness: number,
): boolean | undefined {
  const margins =
    measures.startWidth(first) + measures.warningWidth(first + count)
  const room = (lineWidth(shape) - margins) / closeness
  let sum = 0
  for (let index = first; index < first + count; index += 1) {
    const width = mayMeasure
      ? measures.widthOf(index)
      : measures.knownWidth(index)
    if (width === undefined) return undefined
    sum += width
    if (sum > room) return false
  }
  return true
}

// How many measures the line that starts at `first` holds. Where the score says
// which measure starts the next, it holds all before that one, or where they
// don't fit at the size the music is drawn at, part of them: never so many that
// one or two are left to a line of their own. Elsewhere it is filled, and
// `before`, how many it held when a line last started here, are kept while they
// fit.
//
// Without `mayMeasure`, it is undefined where that takes a width nobody has
// measured. The line ends before a measure that `isHeld` says another line may
// not lose.
export function countFrom(
  measures: Measures,
  first: number,
  shape: Shape,
  mayMeasure: true,
  before?: number,
  isHeld?: (measure: number) => boolean,
): number
export function countFrom(
  measures: Measures,
  first: number,
  shape: Shape,
  mayMeasure: boolean,
  before?: number,
  isHeld?: (measure: number) => boolean,
): number | undefined
export function countFrom(
  measures: Measures,
  first: number,
  shape: Shape,
  mayMeasure: boolean,
  before?: number,
  isHeld: (measure: number) => boolean = () => false,
): number | undefined {
  const end = measures.lineEnd(first)
  const closeness = end === undefined ? 1 : CLOSEST
  const fitsHere = (count: number) =>
    fits(measures, { first, count }, shape, mayMeasure, closeness)
  if (end === undefined) {
    return fillLine(first, measures.count, fitsHere, before, isHeld)
  }
  let wanted = 1
  while (first + wanted < end && !isHeld(first + wanted)) wanted += 1
  const fitsWhole = fitsHere(wanted)
  if (fitsWhole === undefined) return undefined
  if (fitsWhole) return wanted
  const most = fillLine(first, first + wanted, fitsHere)
  return most && Math.min(most, Math.ceil(wanted / 2))
}

// How large the music may be, as a share of the size it is asked for in, for a
// line whose end the score says to hold all its measures: 0 where that is
// smaller than may be. Without `mayMeasure`, it is undefined where that takes a
// width nobody has measured.
function shareFor(
  measures: Measures,
  { first, count }: Line,
  { width, look }: Shape,
  mayMeasure: boolean,
): number | undefined {
  let needed =
    SYSTEM_INDENT +
    2 +
    measures.startWidth(first) +
    measures.warningWidth(first + count)
  for (let index = first; index < first + count; index += 1) {
    const own = measures.writtenWidth(index, mayMeasure)
    if (own === undefined) return undefined
    needed += own * CLOSEST
    // One line of a hundred measures is not measured whole to say so.
    if (width / needed < look.scale * look.smallest) return 0
  }
  return Math.min(1, width / needed / look.scale)
}

// How much there is to put side by side in a measure: the notes and rests of
// the voice that has the most. It tells which lines are likely the widest with
// nothing measured.
function fullness({ parts }: Score, index: number): number {
  const counts = parts.flatMap(({ staves }) =>
    staves.flatMap(({ measures }) =>
      (measures[index]?.voices ?? []).map(({ events }) => events.length),
    ),
  )
  return Math.max(0, ...counts)
}

// The look the score is drawn with on a page of this shape. Where the score
// says which measures share a line, all of it is drawn smaller, as far as its
// widest line needs. Where that is smaller than may be, it is drawn at its
// full size, and the lines that don't fit are broken further.
//
// So that a long score is not measured whole to show its start, the widest is
// looked for among the lines with the most notes, which are measured, and those
// whose widths are known already. `needsOtherSize` says when a line that is
// laid out later turns out wider.
export function fittedLook(measures: Measures, shape: Shape): Look {
  const { look } = shape
  const lines = measures.wantedLines().map((line) => {
    const each = Array.from({ length: line.count }, (_, offset) =>
      fullness(measures.score, line.first + offset),
    )
    return { line, held: each.reduce((sum, one) => sum + one, 0) }
  })
  const shares = lines
    .toSorted((a, b) => b.held - a.held)
    .map(
      ({ line }, index) =>
        shareFor(measures, line, shape, index < LINES_MEASURED) ?? 1,
    )
  const share = Math.floor(Math.min(1, ...shares) * SIZES) / SIZES
  return share < look.smallest ? look : { ...look, scale: look.scale * share }
}

// Whether one of the systems just laid out is cut short of the line the score
// wants, and that line, now measured, changes the size the score is to be drawn
// at from `drawn`. `asked` is the shape before any such change.
export function needsOtherSize(
  measures: Measures,
  systems: System[],
  asked: Shape,
  drawn: Look,
): boolean {
  let isAnyCut = false
  for (const { plan, isChecked } of systems) {
    const { first, count } = plan.line
    const wanted = isChecked ? measures.wantedLine(first) : undefined
    if (!wanted || wanted.count <= count) continue
    shareFor(measures, wanted, asked, true)
    isAnyCut = true
  }
  return isAnyCut && fittedLook(measures, asked).scale !== drawn.scale
}

function marksOf(
  measures: Measures,
  { first }: Line,
  { look }: Shape,
): SystemMarks {
  const isPickup = measures.score.measures[first]?.pickup
  const hasNumber = look.measureNumbers && first > 0 && !isPickup
  return {
    number: hasNumber ? measures.number(first) : undefined,
    octaveMarks: look.octaveMarks,
  }
}

// What decides the plan of the system of a line, and its drawing.
function inputsOf(measures: Measures, line: Line, shape: Shape): unknown[] {
  const end = line.first + line.count
  const { number, octaveMarks } = marksOf(measures, line, shape)
  const inputs: unknown[] = [
    shape.width,
    shape.look.scale,
    number,
    octaveMarks,
    line.first,
    line.count,
    end === measures.count,
    measures.warningWidth(end),
    measures.runningInto(line.first),
    heldLinesKey(heldLines(measures.drawnTo(end), line)),
    leadingOut(measures.score, end),
  ]
  for (let index = line.first; index < end; index += 1) {
    inputs.push(...measures.inputsOf(index))
  }
  return inputs
}

type Planned = Pick<System, 'plan' | 'layout'>

// The plan of the system of a line, from its measures, and the layout that it
// was measured from.
function newPlan(measures: Measures, line: Line, shape: Shape): Planned {
  const end = line.first + line.count
  const warning = measures.warningWidth(end)
  const own: number[] = []
  for (let index = line.first; index < end; index += 1) {
    own.push(measures.widthOf(index))
  }
  const widths = justify(
    own,
    lineWidth(shape) - warning,
    measures.startWidth(line.first),
    end === measures.count,
  )
  const marks = marksOf(measures, line, shape)
  const engraved = own.map((_, offset) =>
    measures.takeEngraved(line.first + offset, marks.octaveMarks),
  )
  return planSystem(
    measures.drawnTo(end),
    measures.score,
    { line, widths, room: lineWidth(shape) },
    warning,
    marks,
    engraved,
  )
}

// The system of a line with a plan, on the element of the system that was
// there before, with its drawing, or on a new one.
function withPlan(
  measures: Measures,
  shape: Shape,
  { plan, layout }: Planned,
  inputs: unknown[],
  old: System | undefined,
  element: HTMLDivElement,
): System {
  const { line } = plan
  return {
    element,
    plan,
    layout,
    height: plan.height * shape.look.scale,
    marks: marksOf(measures, line, shape),
    inputs,
    drawnFrom: old?.drawnFrom,
    geometry: old?.geometry,
    near: old?.near,
    isLast: line.first + line.count === measures.count,
    isChecked: true,
  }
}

// The system of a line whose measures are as they were when the system
// that was there before was planned: that system, checked, which takes no
// measuring and no planning. Where they are not, there is none.
export function keptSystem(
  measures: Measures,
  line: Line,
  shape: Shape,
  old: System,
): System | undefined {
  const inputs = inputsOf(measures, line, shape)
  if (!sameInputs(old.inputs, inputs)) return undefined
  return withPlan(measures, shape, old, inputs, old, old.element)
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
  const inputs = inputsOf(measures, line, shape)
  // Planning lays the whole system out, so the plan of a system that an edit
  // left alone is kept, however long the score is.
  const planned =
    old && sameInputs(old.inputs, inputs) ? old : newPlan(measures, line, shape)
  return withPlan(measures, shape, planned, inputs, old, element)
}
