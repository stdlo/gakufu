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
import { repairAtMeasure } from './repair.ts'
import { eventStarts, measureTicks, splitSpan } from './ticks.ts'
import { emptyStaffMeasure, rest } from './write.ts'

const CLEFS: Record<Instrument, Clef[]> = {
  piano: ['treble', 'bass'],
  // A new recorder score is for a soprano, whose music sounds an octave
  // above where it is written.
  recorder: ['treble8va'],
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
  const inserted = produce(score, (draft) => {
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
  // A tie or slur that ran across the place no longer joins anything.
  return repairAtMeasure(inserted, at)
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
  const removed = produce(score, (draft) => {
    const first = measureMetaAt(draft, from)
    const kept = { time: { ...first.time }, key: { ...first.key } }
    const gone = draft.measures.splice(from, count)
    const tempo = gone.findLast((meta) => meta.tempo !== undefined)?.tempo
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
  return repairAtMeasure(removed, Math.min(from, removed.measures.length - 1))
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
// one with notes keeps them, and may end up over or under full. A pickup
// keeps the length it has.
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
          const isPickup = draft.measures[index]?.pickup
          if (measure && isEmpty(measure) && !isPickup) {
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

// Makes a measure a pickup, which lasts only as long as its notes: every
// voice is cut back to where the last note of the measure ends, the rests
// after it gone. Taking the pickup off fills each voice out with rests
// again. A measure with no notes at all can't be a pickup.
export function setPickup(score: Score, measure: number, on: boolean): Score {
  const meta = measureMetaAt(score, measure)
  const staffMeasures = score.parts.flatMap((part) =>
    part.staves.flatMap((staff) => staff.measures[measure] ?? []),
  )
  const ends = staffMeasures.flatMap((staffMeasure) =>
    staffMeasure.voices.flatMap((voice) => {
      const starts = eventStarts(voice)
      const last = voice.events.findLastIndex((event) => event.notes.length > 0)
      return last === -1 ? [] : [starts[last + 1] ?? 0]
    }),
  )
  const length = on ? Math.max(0, ...ends) : measureTicks(meta.time)
  if (length === 0) return score
  return produce(score, (draft) => {
    const draftMeta = measureMetaAt(draft, measure)
    if (on) draftMeta.pickup = true
    else delete draftMeta.pickup
    for (const part of draft.parts) {
      for (const staff of part.staves) {
        for (const voice of staff.measures[measure]?.voices ?? []) {
          if (voice.events.length === 0) continue
          const starts = eventStarts(voice)
          const kept = voice.events.filter(
            (_, index) => (starts[index + 1] ?? 0) <= length,
          )
          const end = eventStarts({ events: kept }).at(-1) ?? 0
          voice.events = [
            ...kept,
            ...splitSpan(end, length - end).durations.map(rest),
          ]
        }
      }
    }
  })
}

const FLAGS = ['repeatStart', 'repeatEnd'] as const

// Changes what the parts share about one measure: its tempo, repeat
// barlines, or ending. A value given as undefined or false is
// removed; one not given stays.
export function setMeasureMeta(
  score: Score,
  measure: number,
  change: Partial<
    Pick<MeasureMeta, 'tempo' | 'repeatStart' | 'repeatEnd' | 'ending'>
  >,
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

type RecorderOf = NonNullable<Part['recorder']>

// Says how a recorder part is fingered. A part that is not a recorder's
// is left as it is.
export function setRecorderSystem(
  score: Score,
  partIndex: number,
  system: RecorderOf['system'],
): Score {
  return produce(score, (draft) => {
    const recorder = draft.parts[partIndex]?.recorder
    if (recorder) recorder.system = system
  })
}

// Changes which recorder a part is for. A soprano's music is written an
// octave below where it sounds and an alto's where it sounds, so the
// whole part moves an octave and its clef changes with it: the page
// reads the same, and it sounds as that recorder does. A soprano part
// under a plain treble clef, as an import leaves one, is taken as
// written and moved up to where it sounds. Undefined for a part that is
// not all under one of those two clefs, whose notes have no one octave
// to move by.
export function setRecorderSize(
  score: Score,
  partIndex: number,
  size: RecorderOf['size'],
): Score | undefined {
  const part = score.parts[partIndex]
  if (!part?.recorder) {
    throw new RangeError(`Part ${partIndex} is not a recorder part`)
  }
  const clefs = new Set(
    part.staves.flatMap((staff) => staff.measures.map(({ clef }) => clef)),
  )
  const [from] = clefs
  if (clefs.size !== 1 || (from !== 'treble' && from !== 'treble8va')) {
    return undefined
  }
  const to = size === 'soprano' ? 'treble8va' : 'treble'
  const octaves = from === to ? 0 : size === 'soprano' ? 1 : -1
  return produce(score, (draft) => {
    const changed = draft.parts[partIndex]
    if (!changed?.recorder) return
    changed.recorder.size = size
    if (octaves === 0) return
    for (const staff of changed.staves) {
      for (const measure of staff.measures) {
        measure.clef = to
        for (const voice of measure.voices) {
          for (const event of voice.events) {
            for (const note of event.notes) note.octave += octaves
          }
        }
      }
    }
  })
}
