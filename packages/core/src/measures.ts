// A new score, and changes to its measures as a whole.

import { produce } from 'immer'
import {
  measureMetaAt,
  SCHEMA_VERSION,
  STANDARD_GUITAR_TUNING,
  type Clef,
  type Instrument,
  type KeySignature,
  type MeasureMeta,
  type MeasureRef,
  type Part,
  type Score,
  type StaffMeasure,
  type TimeSignature,
} from './model.ts'
import { emptyStaffMeasure } from './write.ts'

const CLEFS: Record<Instrument, Clef[]> = {
  piano: ['treble', 'bass'],
  recorder: ['treble'],
  guitar: ['treble8vb'],
}

export function newScore(options: {
  id: string
  title: string
  instrument: Instrument
  key: KeySignature
  time: TimeSignature
  measures: number
}): Score {
  const count = Math.max(1, options.measures)
  const part: Part = {
    instrument: options.instrument,
    staves: CLEFS[options.instrument].map((clef) => ({
      measures: Array.from({ length: count }, () =>
        emptyStaffMeasure(clef, options.time),
      ),
    })),
  }
  if (options.instrument === 'guitar') {
    part.tuning = [...STANDARD_GUITAR_TUNING]
  }
  if (options.instrument === 'recorder') {
    part.recorder = { size: 'soprano', system: 'baroque' }
  }
  return {
    id: options.id,
    schemaVersion: SCHEMA_VERSION,
    title: options.title,
    parts: [part],
    measures: Array.from({ length: count }, () => ({
      time: { ...options.time },
      key: { ...options.key },
    })),
  }
}

// Adds empty measures before the measure at `at` (or at the end, when
// `at` is the number of measures), in the time, key, and clefs of the
// measure they follow.
export function insertMeasures(score: Score, at: number, count: number): Score {
  return produce(score, (draft) => {
    const model = measureMetaAt(draft, Math.max(0, at - 1))
    const metas: MeasureMeta[] = Array.from({ length: count }, () => ({
      time: { ...model.time },
      key: { ...model.key },
    }))
    draft.measures.splice(at, 0, ...metas)
    for (const part of draft.parts) {
      for (const staff of part.staves) {
        const clef = staff.measures[Math.max(0, at - 1)]?.clef ?? 'treble'
        staff.measures.splice(
          at,
          0,
          ...metas.map((meta) => emptyStaffMeasure(clef, meta.time)),
        )
      }
    }
  })
}

// Removes measures. A score keeps at least one: when every measure is
// removed, one empty measure is left in the first one's time, key, and
// clefs. A tempo set in a removed measure carries on from the measure
// that follows, unless that one sets its own.
export function deleteMeasures(
  score: Score,
  from: number,
  count: number,
): Score {
  return produce(score, (draft) => {
    const first = measureMetaAt(draft, from)
    const kept = { time: { ...first.time }, key: { ...first.key } }
    const removed = draft.measures.splice(from, count)
    const tempo = removed.findLast((meta) => meta.tempo !== undefined)?.tempo
    if (draft.measures.length === 0) draft.measures.push(kept)
    const following = draft.measures[from]
    if (following && tempo !== undefined) following.tempo ??= tempo
    for (const part of draft.parts) {
      for (const staff of part.staves) {
        const clef = staff.measures[from]?.clef ?? 'treble'
        staff.measures.splice(from, count)
        if (staff.measures.length === 0) {
          staff.measures.push(emptyStaffMeasure(clef, kept.time))
        }
      }
    }
  })
}

// How far a change made at a measure reaches: up to the next measure
// where the value already changes.
function reach<T>(values: T[], from: number, same: (a: T, b: T) => boolean) {
  const old = values[from]
  let end = from
  while (end < values.length && old !== undefined) {
    const value = values[end]
    if (value === undefined || !same(value, old)) break
    end += 1
  }
  return end
}

function isEmpty(measure: StaffMeasure): boolean {
  return measure.voices.every((voice) =>
    voice.events.every(
      (event) =>
        event.notes.length === 0 &&
        !event.chordSymbol &&
        !event.dynamic &&
        !event.lyrics,
    ),
  )
}

// Sets the time signature from a measure on, up to the next change. A
// measure with nothing in it is refilled with rests of the new length;
// one with notes keeps them, and may end up over or under full.
export function setTime(
  score: Score,
  from: number,
  time: TimeSignature,
): Score {
  return produce(score, (draft) => {
    const end = reach(
      draft.measures.map((meta) => meta.time),
      from,
      (a, b) => a.beats === b.beats && a.beatType === b.beatType,
    )
    for (const meta of draft.measures.slice(from, end)) meta.time = { ...time }
    for (const part of draft.parts) {
      for (const staff of part.staves) {
        for (let index = from; index < end; index += 1) {
          const measure = staff.measures[index]
          if (measure && isEmpty(measure)) {
            staff.measures[index] = emptyStaffMeasure(measure.clef, time)
          }
        }
      }
    }
  })
}

// Sets the key signature from a measure on, up to the next change. The
// notes keep their pitches.
export function setKey(score: Score, from: number, key: KeySignature): Score {
  return produce(score, (draft) => {
    const end = reach(
      draft.measures.map((meta) => meta.key),
      from,
      (a, b) => a.fifths === b.fifths && a.mode === b.mode,
    )
    for (const meta of draft.measures.slice(from, end)) meta.key = { ...key }
  })
}

// Sets a staff's clef from a measure on, up to the next change.
export function setClef(score: Score, from: MeasureRef, clef: Clef): Score {
  return produce(score, (draft) => {
    const measures = draft.parts[from.part]?.staves[from.staff]?.measures
    if (!measures) throw new RangeError(`No staff ${from.staff}`)
    const end = reach(
      measures.map((measure) => measure.clef),
      from.measure,
      (a, b) => a === b,
    )
    for (const measure of measures.slice(from.measure, end)) {
      measure.clef = clef
    }
  })
}

const FLAGS = ['pickup', 'repeatStart', 'repeatEnd'] as const

// Changes what the parts share about one measure: its tempo, pickup,
// repeat barlines, or ending. A value given as undefined or false is
// removed; one not given stays.
export function setMeasureMeta(
  score: Score,
  measure: number,
  change: Partial<Omit<MeasureMeta, 'time' | 'key'>>,
): Score {
  return produce(score, (draft) => {
    const meta = measureMetaAt(draft, measure)
    for (const flag of FLAGS) {
      if (!(flag in change)) continue
      if (change[flag]) meta[flag] = true
      else delete meta[flag]
    }
    if ('tempo' in change) {
      if (change.tempo === undefined) delete meta.tempo
      else meta.tempo = change.tempo
    }
    if ('ending' in change) {
      if (change.ending === undefined) delete meta.ending
      else meta.ending = [...change.ending]
    }
  })
}
