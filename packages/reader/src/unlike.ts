// Whether a score that was read from pictures of its pages has the notes that
// something else says are on them: a notation program's own signs, or a second
// reading.

import { DURATION_BASES, type Score } from '@gakufu/core'
import { MARKS, type EngravedMeasure } from './engravedNotes.ts'

// The notes of each staff in a measure, in the words that an engraved measure
// has them in.
export type MeasureNotes = Pick<EngravedMeasure, 'staves'>

export function notesOf(score: Score): MeasureNotes[] {
  const staves = score.parts.flatMap((part) => part.staves)
  return score.measures.map((_, measure) => ({
    staves: staves.map((staff) =>
      (staff.measures[measure]?.voices ?? []).flatMap(({ events }) =>
        events.flatMap(({ duration: { base, dots }, notes }) => {
          const length = 2 ** DURATION_BASES.indexOf(base) + '.'.repeat(dots)
          return notes.map(
            ({ step, alter, octave }) =>
              `${step.toLowerCase()}${MARKS[alter]}${octave} ${length}`,
          )
        }),
      ),
    ),
  }))
}

// How many notes two lists share.
function shared(one: string[], other: string[]): number {
  const left = [...other]
  return one.filter((note) => {
    const at = left.indexOf(note)
    if (at !== -1) left.splice(at, 1)
    return at !== -1
  }).length
}

// How far apart two measures are, from 0 for the same notes to 1 for none
// shared. A line of music may leave out a staff that is silent, and its notes
// are then compared without regard to their staves.
function apart(
  { staves: one }: MeasureNotes,
  { staves: other }: MeasureNotes,
): number {
  const [first, second] =
    one.length === other.length ? [one, other] : [[one.flat()], [other.flat()]]
  const both = first.reduce(
    (sum, notes, staff) => sum + shared(notes, second[staff] ?? []),
    0,
  )
  const all = one.flat().length + other.flat().length
  return all === 0 ? 0 : 1 - (2 * both) / all
}

// A measure that is in only one of the two costs as much as one that shares no
// note with the other's.
const LEFT_OUT = 1

// The measures of a score, from 0, that don't have the notes of the others, once
// the two are laid beside each other so that they agree the most. A measure on
// either side of one that the score has none for is among them.
export function measuresUnlike(
  score: Score,
  others: MeasureNotes[],
): Set<number> {
  const read = notesOf(score)
  const differences = read.map((measure) =>
    others.map((other) => apart(measure, other)),
  )
  // What it costs at least to lay the measures from one place on beside those
  // from another on.
  const costs = Array.from({ length: read.length + 1 }, () =>
    Array.from({ length: others.length + 1 }, () => 0),
  )
  const costAt = (at: number, other: number) => costs[at]?.[other] ?? Infinity
  const choicesAt = (at: number, other: number) => ({
    together:
      (differences[at]?.[other] ?? Infinity) + costAt(at + 1, other + 1),
    alone: LEFT_OUT + costAt(at + 1, other),
    missing: LEFT_OUT + costAt(at, other + 1),
  })
  for (let at = read.length; at >= 0; at -= 1) {
    for (let other = others.length; other >= 0; other -= 1) {
      const row = costs[at]
      if (!row || (at === read.length && other === others.length)) continue
      const { together, alone, missing } = choicesAt(at, other)
      row[other] = Math.min(together, alone, missing)
    }
  }

  const unlike = new Set<number>()
  let [at, other] = [0, 0]
  while (at < read.length || other < others.length) {
    const { together, alone, missing } = choicesAt(at, other)
    if (together <= alone && together <= missing) {
      if (differences[at]?.[other] !== 0) unlike.add(at)
      at += 1
      other += 1
    } else if (alone <= missing) {
      unlike.add(at)
      at += 1
    } else {
      for (const beside of [at - 1, at]) {
        if (beside >= 0 && beside < read.length) unlike.add(beside)
      }
      other += 1
    }
  }
  return unlike
}
