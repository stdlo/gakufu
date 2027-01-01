// What an edit of whole measures takes away besides what it was asked to:
// the marks left joined to nothing are removed, and counted by kind, so
// that whoever asked can be told in words.

import { countMarks, MARK_NAMES, type MarkName } from './markTable.ts'
import type { MeasureRef, Score } from './model.ts'
import { repairVoice } from './repair.ts'
import { MAX_VOICES } from './write.ts'

// How many marks of each kind an edit removed. A kind it removed none of
// is left out.
export type MarksRemoved = Partial<Record<MarkName, number>>

// What two edits removed, one after the other.
export function allRemoved(one: MarksRemoved, other: MarksRemoved) {
  const all: MarksRemoved = { ...one }
  for (const name of MARK_NAMES) {
    const count = other[name]
    if (count) all[name] = (all[name] ?? 0) + count
  }
  return all
}

export type StaffRef = { part: number; staff: number }

function marksIn(score: Score, staves: StaffRef[]): Record<MarkName, number> {
  const total = countMarks({ duration: { base: 'whole', dots: 0 }, notes: [] })
  for (const { part, staff } of staves) {
    const measures = score.parts[part]?.staves[staff]?.measures ?? []
    const events = measures.flatMap((measure) =>
      measure.voices.flatMap((voice) => voice.events),
    )
    for (const event of events) {
      const own = countMarks(event)
      for (const name of MARK_NAMES) total[name] += own[name]
    }
  }
  return total
}

// Each staff these measures are on, once.
export function stavesOf(refs: StaffRef[]): StaffRef[] {
  const seen = new Set<string>()
  return refs
    .filter(({ part, staff }) => {
      const key = `${part}:${staff}`
      return !seen.has(key) && seen.add(key)
    })
    .map(({ part, staff }) => ({ part, staff }))
}

// An edit of some measures as it is handed back: the marks it left joined
// to nothing are removed, and every mark that went is counted.
export function settled(
  before: Score,
  edited: Score,
  touched: MeasureRef[],
): { score: Score; removed: MarksRemoved } {
  const staves = stavesOf(touched)
  let score = edited
  for (const staff of staves) {
    const measures = new Set(
      touched
        .filter((ref) => ref.part === staff.part && ref.staff === staff.staff)
        .map((ref) => ref.measure),
    )
    for (let voice = 0; voice < MAX_VOICES; voice += 1) {
      score = repairVoice(score, { ...staff, measure: 0, voice }, ({ ref }) =>
        measures.has(ref.measure),
      )
    }
  }
  const had = marksIn(before, staves)
  const has = marksIn(score, staves)
  const removed: MarksRemoved = {}
  for (const name of MARK_NAMES) {
    if (had[name] > has[name]) removed[name] = had[name] - has[name]
  }
  return { score, removed }
}
