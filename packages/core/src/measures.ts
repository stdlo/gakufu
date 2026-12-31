// A new score, and changes to its measures as a whole.

import { produce } from 'immer'
import { isLine, LONGEST_TEXT } from './fileValues.ts'
import { hasWrittenMark } from './markTable.ts'
import { withMarksOfGone } from './marksLeft.ts'
import {
  isRest,
  measureMetaAt,
  SCHEMA_VERSION,
  staffMeasureAt,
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
import {
  octaveLinesWithMeasures,
  octaveLinesWithoutMeasures,
} from './octaveLines.ts'
import { repairAtMeasure } from './repair.ts'
import { endClef, endClefChangesAt } from './clefs.ts'
import { withMeasures, withoutMeasures } from './repeats.ts'
import { cutAtMeasures } from './spans.ts'
import { areTempoWords } from './tempoWords.ts'
import { eventStarts, measureTicks, voiceTicks } from './ticks.ts'
import {
  asFirstVoice,
  emptyStaffMeasure,
  endedVoice,
  restsFor,
} from './fill.ts'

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
// `at` is the number of measures), in the time, key, and clefs that the
// measure they follow ends in, or those the first one starts in when they go
// before it, and under an ending where they go in among those of a repeat.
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
        const before = staff.measures[at - 1]
        const clef = before
          ? endClef(before)
          : (staff.measures[at]?.clef ?? 'treble')
        staff.measures.splice(
          at,
          0,
          ...metas.map((meta) => emptyStaffMeasure(clef, meta.time)),
        )
        // An octave line is counted in measures, so it is moved to stay
        // over the notes it was over.
        if (staff.octaveLines) {
          staff.octaveLines = octaveLinesWithMeasures(
            staff.octaveLines,
            at,
            count,
          )
        }
      }
    }
  })
  // A tie or slur that ran across the place no longer joins anything.
  return repairAtMeasure(inserted, at)
}

// Removes measures. A score keeps at least one: when every measure is
// removed, one empty measure is left in the first one's time, key, and
// clefs. What is left is played in the order and at the speed it was, so the
// tempo marks and the signs of repeats and jumps move to what is left, and a
// hairpin, a pedal, or an octave line that ran into the removed measures
// ends at them.
export function deleteMeasures(
  score: Score,
  from: number,
  count: number,
): Score {
  const removed = produce(cutAtMeasures(score, from, count), (draft) => {
    const first = measureMetaAt(draft, from)
    const kept = { time: { ...first.time }, key: { ...first.key } }
    const left = withoutMeasures(score.measures, from, count)
    draft.measures = withMarksOfGone(score.measures, left, from, count)
    if (draft.measures.length === 0) draft.measures.push(kept)
    for (const part of draft.parts) {
      for (const staff of part.staves) {
        const clef = staff.measures[from]?.clef ?? 'treble'
        staff.measures.splice(from, count)
        if (staff.measures.length === 0) {
          staff.measures.push(emptyStaffMeasure(clef, kept.time))
        }
        // An octave line keeps what it had outside the measures that are
        // gone, and goes with them when it had nothing else.
        const lines = octaveLinesWithoutMeasures(
          staff.octaveLines ?? [],
          from,
          count,
        )
        if (lines.length > 0) staff.octaveLines = lines
        else delete staff.octaveLines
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

export function isSameTime(a: TimeSignature, b: TimeSignature): boolean {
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
      (event) => event.notes.length === 0 && !hasWrittenMark(event),
    ),
  )
}

const knownLengths = new WeakMap<StaffMeasure, number[]>()

// How long each voice of a measure is, and none for a measure that is empty.
// Only for a measure of a finished score, not of a draft that still changes:
// an edit leaves nearly every measure as it was, so each is counted once.
export function lengthsIn(measure: StaffMeasure): number[] {
  const known = knownLengths.get(measure)
  if (known) return known
  const lengths = isEmpty(measure) ? [] : measure.voices.map(voiceTicks)
  knownLengths.set(measure, lengths)
  return lengths
}

// Fills the first voice of each of these measures out to its barline with
// rests.
export function fillWithRests(score: Score, measures: MeasureRef[]): Score {
  return produce(score, (draft) => {
    for (const ref of measures) {
      const { time } = measureMetaAt(draft, ref.measure)
      const [first] = staffMeasureAt(draft, ref).voices
      if (!first) continue
      first.events = asFirstVoice(first.events, measureTicks(time), time)
    }
  })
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
            measure.voices = emptyStaffMeasure(measure.clef, time).voices
            endClefChangesAt(measure, measureTicks(time))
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

// Makes a measure a pickup, which lasts only as long as its notes: every
// voice is cut back to where the last note of the measure ends, the rests
// after it gone. Taking the pickup off fills each first voice out with rests
// again; a voice after it may end before the barline. A measure with no notes at all can't be a pickup.
export function setPickup(score: Score, measure: number, on: boolean): Score {
  const meta = measureMetaAt(score, measure)
  const staffMeasures = score.parts.flatMap((part) =>
    part.staves.flatMap((staff) => staff.measures[measure] ?? []),
  )
  const ends = staffMeasures.flatMap((staffMeasure) =>
    staffMeasure.voices.flatMap((voice) => {
      const starts = eventStarts(voice)
      const last = voice.events.findLastIndex((event) => !isRest(event))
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
        const staffMeasure = staff.measures[measure]
        if (staffMeasure && on) endClefChangesAt(staffMeasure, length)
        for (const [index, voice] of (staffMeasure?.voices ?? []).entries()) {
          if (voice.events.length === 0) continue
          const starts = eventStarts(voice)
          const kept = voice.events.filter(
            (_, event) => (starts[event + 1] ?? 0) <= length,
          )
          if (index > 0) {
            voice.events = endedVoice(kept)
            continue
          }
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
// words, rehearsal mark, repeat barlines, ending, or the signs and words of
// a jump. A value given as undefined or false is removed; one not given
// stays.
export function setMeasureMeta(
  score: Score,
  measure: number,
  change: Partial<
    Pick<
      MeasureMeta,
      | (typeof FLAGS)[number]
      | 'tempo'
      | 'tempoWords'
      | 'rehearsal'
      | 'ending'
      | 'jump'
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
    if (meta.tempoWords && !areTempoWords(meta.tempoWords)) {
      throw new RangeError('Tempo words are one line, and not empty')
    }
    if ('rehearsal' in change) {
      if (change.rehearsal === undefined) delete meta.rehearsal
      else if (isLine(change.rehearsal, LONGEST_TEXT.rehearsal)) {
        meta.rehearsal = change.rehearsal
      } else {
        throw new RangeError(
          'A rehearsal mark is a letter, a number, or a name',
        )
      }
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
