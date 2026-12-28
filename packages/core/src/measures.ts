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
import { withMeasures, withoutMeasures } from './repeats.ts'
import { areTempoWords, readTempoWords } from './tempoWords.ts'
import { eventStarts, measureTicks } from './ticks.ts'
import { emptyStaffMeasure, restsFor } from './write.ts'

// The clefs a new part for each instrument is written on, a staff each.
export const HOME_CLEFS: Record<Instrument, Clef[]> = {
  piano: ['treble', 'bass'],
  // A new recorder score is for a soprano, whose music sounds an octave
  // above where it is written.
  recorder: ['treble8va'],
  guitar: ['treble8vb'],
}

// What a new part for an instrument starts with besides its staves: a
// guitar in standard tuning, a soprano recorder in baroque fingering.
export function newPartSettings(
  instrument: Instrument,
): Pick<Part, 'tuning' | 'recorder'> {
  if (instrument === 'guitar') return { tuning: [...STANDARD_GUITAR_TUNING] }
  return instrument === 'recorder'
    ? { recorder: { size: 'soprano', system: 'baroque' } }
    : {}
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
    staves: HOME_CLEFS[options.instrument].map((clef) => ({
      measures: Array.from({ length: count }, () =>
        emptyStaffMeasure(clef, options.time),
      ),
    })),
  }
  Object.assign(part, newPartSettings(options.instrument))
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
// measure they follow, and under an ending where they go in among those of a
// repeat.
export function insertMeasures(score: Score, at: number, count: number): Score {
  const inserted = produce(score, (draft) => {
    const model = measureMetaAt(draft, Math.max(0, at - 1))
    const metas: MeasureMeta[] = Array.from({ length: count }, () => ({
      time: { ...model.time },
      key: { ...model.key },
    }))
    draft.measures = withMeasures(score.measures, at, metas)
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

// Whether a measure says how fast the music is from there on: by a number,
// or by a word such as "Allegro" that is played at its usual one.
function setsSpeed({ tempo, tempoWords }: MeasureMeta): boolean {
  return (
    tempo !== undefined ||
    (tempoWords !== undefined && readTempoWords(tempoWords)?.kind === 'tempo')
  )
}

// Removes measures. A score keeps at least one: when every measure is
// removed, one empty measure is left in the first one's time, key, and
// clefs. A tempo set in a removed measure, with the words that stand with
// it, carries on from the measure that follows, unless that one sets its
// own, and the signs of a repeat move to what is left of it. A "rit." or an
// "a tempo" and the signs and words of a jump go with their measure: they
// are about that place in the music, and would say something else anywhere
// else.
export function deleteMeasures(
  score: Score,
  from: number,
  count: number,
): Score {
  const removed = produce(score, (draft) => {
    const first = measureMetaAt(draft, from)
    const kept = { time: { ...first.time }, key: { ...first.key } }
    const gone = score.measures.slice(from, from + count)
    draft.measures = withoutMeasures(score.measures, from, count)
    const set = gone.findLast(setsSpeed)
    if (draft.measures.length === 0) draft.measures.push(kept)
    const following = draft.measures[from]
    if (set && following && !setsSpeed(following)) {
      if (set.tempo !== undefined) following.tempo = set.tempo
      if (set.tempoBeat) following.tempoBeat = set.tempoBeat
      // The measure's own "rit." or "a tempo" is not written over.
      if (set.tempoWords && !following.tempoWords) {
        following.tempoWords = set.tempoWords
      }
    }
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

function isSameTime(a: TimeSignature, b: TimeSignature): boolean {
  return a.beats === b.beats && a.beatType === b.beatType
}

function isSameKey(a: KeySignature, b: KeySignature): boolean {
  return a.fifths === b.fifths && a.mode === b.mode
}

// Whether a staff's measure holds only rests with nothing marked on them.
// A hairpin or a pedal that starts or ends on a rest is something written,
// so its measure is not refilled or given up as empty.
export function isEmpty(measure: StaffMeasure): boolean {
  return measure.voices.every((voice) =>
    voice.events.every(
      (event) =>
        event.notes.length === 0 &&
        !event.chordSymbol &&
        !event.dynamic &&
        !event.lyrics &&
        !event.fermata &&
        !event.hairpinStart &&
        !event.hairpinEnd &&
        !event.pedalStart &&
        !event.pedalEnd,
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
  if (isSameTime(measureMetaAt(score, from).time, time)) return score
  return produce(score, (draft) => {
    const end = reach(
      draft.measures.map((meta) => meta.time),
      from,
      isSameTime,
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
  if (isSameKey(measureMetaAt(score, from).key, key)) return score
  return produce(score, (draft) => {
    const end = reach(
      draft.measures.map((meta) => meta.key),
      from,
      isSameKey,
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
          voice.events = [...kept, ...restsFor(end, length - end, meta.time)]
        }
      }
    }
  })
}

const FLAGS = [
  'repeatStart',
  'repeatEnd',
  'segno',
  'coda',
  'toCoda',
  'fine',
] as const

// Changes what the parts share about one measure: its tempo and tempo
// words, repeat barlines, ending, or the signs and words of a jump. A
// value given as undefined or false is removed; one not given stays.
// Tempo words that name no speed need a number to stand with.
export function setMeasureMeta(
  score: Score,
  measure: number,
  change: Partial<
    Pick<
      MeasureMeta,
      (typeof FLAGS)[number] | 'tempo' | 'tempoWords' | 'ending' | 'jump'
    >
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
      if (change.tempo === undefined) {
        delete meta.tempo
        delete meta.tempoBeat
      } else meta.tempo = change.tempo
    }
    if ('tempoWords' in change) {
      if (change.tempoWords === undefined) delete meta.tempoWords
      else meta.tempoWords = change.tempoWords
    }
    if (meta.tempoWords && !areTempoWords(meta.tempoWords, meta.tempo)) {
      throw new RangeError(`"${meta.tempoWords}" names no tempo`)
    }
    if ('jump' in change) {
      if (change.jump === undefined) delete meta.jump
      else meta.jump = change.jump
    }
    if ('ending' in change) {
      if (change.ending === undefined) delete meta.ending
      else meta.ending = [...change.ending]
    }
  })
}
