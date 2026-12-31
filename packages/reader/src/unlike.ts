// Whether a score that was read from pictures of its pages has what something
// else says is on them: the notes that a notation program's own signs show, or
// all of a second reading.

import {
  DURATION_BASES,
  eventStarts,
  type Duration,
  type MeasureMeta,
  type Pitch,
  type Score,
} from '@gakufu/core'
import { MARKS, type EngravedMeasure } from './engravedNotes.ts'

// What is written in a measure, each thing in words, staff by staff and in no
// order.
type InWords = Pick<EngravedMeasure, 'staves'>

// What a score is compared with. A second reading of pages in which nothing was
// read is none.
export type SecondLook = { engraved: InWords[] } | { again: Score | undefined }

const pitchInWords = ({ step, alter, octave }: Pitch) =>
  step.toLowerCase() + MARKS[alter] + octave

const lengthInWords = ({ base, dots }: Duration) =>
  2 ** DURATION_BASES.indexOf(base) + '.'.repeat(dots)

// The notes of each measure in the words that an engraved measure has them in,
// which say nothing of voices, of time, or of any sign but a note's own.
function notesOf(score: Score): InWords[] {
  const staves = score.parts.flatMap((part) => part.staves)
  return score.measures.map((_, measure) => ({
    staves: staves.map((staff) =>
      (staff.measures[measure]?.voices ?? []).flatMap(({ events }) =>
        events.flatMap(({ duration, notes }) =>
          notes.map(
            (note) => `${pitchInWords(note)} ${lengthInWords(duration)}`,
          ),
        ),
      ),
    ),
  }))
}

function repeatsIn(meta: MeasureMeta): string[] {
  const { repeatStart, repeatEnd, ending = [] } = meta
  return [
    ...(repeatStart ? ['repeat from'] : []),
    ...(repeatEnd ? ['repeat to'] : []),
    ...ending.map((pass) => `ending ${pass}`),
  ]
}

// All that is compared of two readings: each note with its tie, the small notes
// before it, and each rest, in its voice and at its time, and the repeats. As
// each has its time, two voices with the same words have them in the same order.
function eventsOf(score: Score): InWords[] {
  const staves = score.parts.flatMap((part) => part.staves)
  return score.measures.map((meta, measure) => ({
    staves: [
      ...staves.map((staff) =>
        (staff.measures[measure]?.voices ?? []).flatMap((voice, number) => {
          const starts = eventStarts(voice)
          return voice.events.flatMap((event, index) => {
            const { duration, notes, grace, hidden } = event
            if (hidden) return []
            const at = `voice ${number} at ${starts[index]}:`
            const length = lengthInWords(duration)
            if (notes.length === 0) return [`${at} rest ${length}`]
            const small = grace?.pitches.map(pitchInWords) ?? []
            return [
              ...(small.length > 0 ? [`${at} small ${small.join(' ')}`] : []),
              ...notes.map((note) => {
                const tie = note.tieToNext ? ' tied' : ''
                return `${at} ${pitchInWords(note)} ${length}${tie}`
              }),
            ]
          })
        }),
      ),
      repeatsIn(meta),
    ],
  }))
}

// How many words two lists share.
function shared(one: string[], other: string[]): number {
  const left = [...other]
  return one.filter((word) => {
    const at = left.indexOf(word)
    if (at !== -1) left.splice(at, 1)
    return at !== -1
  }).length
}

// How far apart two measures are, from 0 for the same words to 1 for none
// shared. A line of music may leave out a staff that is silent, and its words
// are then compared without regard to their staves.
function apart({ staves: one }: InWords, { staves: other }: InWords): number {
  const [first, second] =
    one.length === other.length ? [one, other] : [[one.flat()], [other.flat()]]
  const both = first.reduce(
    (sum, words, staff) => sum + shared(words, second[staff] ?? []),
    0,
  )
  const all = one.flat().length + other.flat().length
  return all === 0 ? 0 : 1 - (2 * both) / all
}

// A measure that is in only one of the two costs as much as one that shares no
// word with the other's.
const LEFT_OUT = 1

// The measures of a score, from 0, that are not as the second look has them, once
// the two are laid beside each other so that they agree the most. A measure on
// either side of one that the score has none for is among them. Where the second
// look has nothing, all are.
export function measuresUnlike(score: Score, look: SecondLook): Set<number> {
  const [read, others] =
    'engraved' in look
      ? [notesOf(score), look.engraved]
      : [eventsOf(score), look.again ? eventsOf(look.again) : []]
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
