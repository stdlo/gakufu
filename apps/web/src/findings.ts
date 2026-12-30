// What may be wrong in one staff's measure, worked out from its notes: that it
// does not add up, that the instrument cannot play them, and that the score
// jumps from it to nowhere.

import {
  dropStalePasses,
  jumpProblem,
  measureFullness,
  measureMetaAt,
  measureTicks,
  pickupAfter,
  staffMeasureAt,
  tabPositions,
  voiceTicks,
  type MeasureMeta,
  type MeasureRef,
  type Part,
  type Score,
  type StaffMeasure,
  type UnsaidGroups,
} from '@gakufu/core'
import { recorderNote } from '@gakufu/theory'

// What kind of thing is found, each with a word of its own on the page.
export type FindingKind =
  | 'short'
  | 'long'
  | 'page'
  | 'take'
  | 'guess'
  | 'unsure'
  | 'low'
  | 'high'
  | 'unplayable'
  | 'jump'

// One thing found in one staff's measure.
export type Finding = {
  kind: FindingKind
  // What it is known by where it is passed, and told from another by.
  words: string
  // What findings are one line under: every staff and measure in a row
  // that has the same.
  group: string
  // The notes it is about, for a finding that counts them.
  count: number
  ticks?: number
  groups?: UnsaidGroups | undefined
}

export type WrongLength = {
  kind: 'short' | 'long'
  // What it is known by where it is passed as right.
  words: string
  ticks: number
}

// What was last found of a staff's measure, and what besides the measure itself
// decided it. An edit leaves nearly every measure as it was.
const lastLength = new WeakMap<
  StaffMeasure,
  { meta: MeasureMeta; after: number; wrong: WrongLength | undefined }
>()

export function wrongLength(
  score: Score,
  at: MeasureRef,
): WrongLength | undefined {
  const measure = staffMeasureAt(score, at)
  const meta = measureMetaAt(score, at.measure)
  const after = pickupAfter(score, at.measure)
  const last = lastLength.get(measure)
  if (last?.meta === meta && last.after === after) return last.wrong
  const wrong = lengthWrongIn(score, at)
  lastLength.set(measure, { meta, after, wrong })
  return wrong
}

function lengthWrongIn(score: Score, at: MeasureRef): WrongLength | undefined {
  const fullness = measureFullness(score, at)
  if (!fullness) return undefined
  // Too long is said of the longest voice, and too short of the first,
  // since a voice after it may end early.
  const lengths = staffMeasureAt(score, at).voices.map(voiceTicks)
  const ticks = fullness === 'over' ? Math.max(...lengths) : (lengths[0] ?? 0)
  const whole = measureTicks(measureMetaAt(score, at.measure).time)
  const kind = fullness === 'over' ? 'long' : 'short'
  return { kind, words: `${kind} ${ticks} of ${whole}`, ticks }
}

// A measure of the wrong length, and the groups with no figure that make it
// so.
function lengthFinding(
  score: Score,
  at: MeasureRef,
  groups?: UnsaidGroups,
): Finding[] {
  const wrong = wrongLength(score, at)
  if (!wrong) return []
  const group = groups ? `${wrong.words} in ${groups}` : wrong.words
  return [{ ...wrong, group, count: 0, groups }]
}

// How many of a measure's notes its instrument cannot play, and whether
// they are all too low for it or all too high.
function rangeFinding(
  part: Part,
  measure: StaffMeasure,
  at: number,
): Finding[] {
  const events = measure.voices.flatMap((voice) =>
    voice.events.map(({ notes }) => notes),
  )
  const { recorder, tuning } = part
  let low = 0
  let high = 0
  let other = 0
  if (recorder) {
    for (const note of events.flat()) {
      const { problem } = recorderNote(note, recorder)
      if (problem === 'too low') low += 1
      else if (problem === 'too high') high += 1
      else if (problem) other += 1
    }
  } else if (tuning) {
    other = events
      .flatMap((notes) => tabPositions(notes, tuning, part.capo))
      .filter((place) => place === undefined).length
  }
  const count = low + high + other
  if (count === 0) return []
  const kind =
    count === low ? 'low' : count === high ? 'high' : ('unplayable' as const)
  return [{ kind, words: `${kind} ${count}`, group: `${kind} ${at}`, count }]
}

// Whether the instrument of each of these measures can play all its notes.
export function isInRange(score: Score, measures: MeasureRef[]): boolean {
  return measures.every((at) => {
    const part = score.parts[at.part]
    const measure = part?.staves[at.staff]?.measures[at.measure]
    return (
      !part || !measure || rangeFinding(part, measure, at.part).length === 0
    )
  })
}

export type BrokenJump = { measure: number; why: string }

// Where a score's jump is and why it cannot be followed, when that is so. A
// To Coda, a sign, or a Fine can be what is wrong with no jump in the score.
export function brokenJump(score: Score): BrokenJump | undefined {
  const why = jumpProblem(score.measures)
  if (!why) return undefined
  const jump = score.measures.findIndex((meta) => meta.jump !== undefined)
  const sign = score.measures.findIndex(
    ({ toCoda, segno, coda, fine }) => toCoda ?? segno ?? coda ?? fine,
  )
  return { measure: jump === -1 ? sign : jump, why }
}

// Everything the notes of a staff's measure give to check, passed or not.
export function workedOutAt(
  score: Score,
  at: MeasureRef,
  jump: BrokenJump | undefined,
  groups?: UnsaidGroups,
): Finding[] {
  const part = score.parts[at.part]
  const measure = part?.staves[at.staff]?.measures[at.measure]
  if (!part || !measure) return []
  const jumps: Finding[] =
    jump?.measure === at.measure
      ? [{ kind: 'jump', words: `jump ${jump.why}`, group: 'jump', count: 0 }]
      : []
  return [
    ...lengthFinding(score, at, groups),
    ...rangeFinding(part, measure, at.part),
    ...jumps,
  ]
}

// The score without the passes of findings that are no longer made.
export function withoutStalePasses(score: Score): Score {
  const jump = brokenJump(score)
  return dropStalePasses(score, (at, finding) =>
    workedOutAt(score, at, jump).some(({ words }) => words === finding),
  )
}
