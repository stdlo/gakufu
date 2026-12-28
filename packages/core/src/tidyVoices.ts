// Takes off a score's voices of nothing but rests, as an import does those of
// a file, for a score that was imported before. The rests a score has are all
// printed, so nothing else an import does for a file's voices is left to do.

import { produce } from 'immer'
import {
  SPANS,
  staffMeasureAt,
  type Event,
  type MeasureRef,
  type Score,
  type Voice,
} from './model.ts'
import { eventsOf, repairVoice } from './repair.ts'

export type TidiedVoices = {
  score: Score
  // The measures that have one voice now.
  tidied: MeasureRef[]
  // Those whose voice of rests stays: it has a mark of its own, or a slur, a
  // hairpin, or a pedal would be parted from its other end without it.
  left: MeasureRef[]
}

// Tidies some measures, those of a staff in their order. The notes that a mark
// joins over a barline are in one voice, so their measures are tidied
// together or not at all.
export function tidyVoices(score: Score, measures: MeasureRef[]): TidiedVoices {
  const result: TidiedVoices = { score, tidied: [], left: [] }
  for (const run of linkedRuns(
    score,
    measures.filter(hasRestingVoice(score)),
  )) {
    const changed = produce(result.score, (draft) => {
      for (const ref of run) {
        const measure = staffMeasureAt(draft, ref)
        measure.voices = soundingVoices(measure.voices, ({ events }) => events)
      }
    })
    const isWhole = run.every(
      (ref) =>
        staffMeasureAt(changed, ref).voices.length === 1 &&
        [0, 1].every(
          (voice) =>
            repairVoice(changed, { ...ref, voice }, () => false) === changed,
        ),
    )
    if (isWhole) result.score = changed
    result[isWhole ? 'tidied' : 'left'].push(...run)
  }
  return result
}

// The voices of a staff's measure without those of nothing but rests, unless
// a rest has a mark. Where all of them only rest, one is left.
export function soundingVoices<Line>(
  voices: Line[],
  eventsIn: (voice: Line) => Event[],
): Line[] {
  const sounding = voices.filter((voice) =>
    eventsIn(voice).some((event) => event.notes.length > 0 || hasMarks(event)),
  )
  return sounding.length > 0 ? sounding : voices.slice(0, 1)
}

// Whether an event has anything but its notes and its length.
export function hasMarks({ notes: _, duration: __, ...marks }: Event): boolean {
  return Object.keys(marks).length > 0
}

function hasRestingVoice(score: Score): (ref: MeasureRef) => boolean {
  const onlyRests = ({ events }: Voice) =>
    events.every(({ notes }) => notes.length === 0)
  return (ref) => {
    const voices = staffMeasureAt(score, ref).voices.filter(
      ({ events }) => events.length > 0,
    )
    return voices.length > 1 && voices.some(onlyRests)
  }
}

// Measures as runs of those that a mark of the second voice, whose notes may
// move, joins over the barlines between them.
function linkedRuns(score: Score, measures: MeasureRef[]): MeasureRef[][] {
  const runs: MeasureRef[][] = []
  for (const ref of measures) {
    const run = runs.at(-1)
    const before = run?.at(-1)
    const isNext =
      before?.part === ref.part &&
      before.staff === ref.staff &&
      before.measure === ref.measure - 1
    if (run && isNext && goesOn(score, before)) run.push(ref)
    else runs.push([ref])
  }
  return runs
}

// Whether a slur, a hairpin, or a pedal of a staff's second voice goes on past
// the end of a measure.
function goesOn(score: Score, ref: MeasureRef): boolean {
  const events = eventsOf(score, { ...ref, voice: 1 })
    .filter((placed) => placed.ref.measure <= ref.measure)
    .map(({ event }) => event)
  return SPANS.some(({ start, end }) => {
    const last = events.findLast((event) => event[start] || event[end])
    // On one event a slur ends before the next starts, and the others start
    // before they end.
    return last?.[start] && (start === 'slurStart' || !last[end])
  })
}
