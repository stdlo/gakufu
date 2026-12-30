// A staff's measures as they are written under its octave lines.

import type {
  OctaveLine,
  OctaveLineKind,
  Staff,
  StaffMeasure,
} from './model.ts'
import { isEarlier, OCTAVES_ABOVE_WRITTEN } from './octaveLines.ts'
import { eventStarts } from './ticks.ts'

// A line's part in one measure, from one tick up to another, which is
// infinite where the line reaches the barline, whether it comes from the
// measure before, and whether it goes on into the next.
type Under = {
  kind: OctaveLineKind
  from: number
  to: number
  isOpen: boolean
  goesOn: boolean
}

function underIn(lines: OctaveLine[], measure: number): Under[] {
  const next = { measure: measure + 1, tick: 0 }
  return lines
    .filter(
      ({ from, to }) =>
        from.measure <= measure &&
        (to.measure > measure || (to.measure === measure && to.tick > 0)),
    )
    .map(({ kind, from, to }) => ({
      kind,
      from: from.measure === measure ? from.tick : 0,
      to: to.measure === measure ? to.tick : Infinity,
      isOpen: from.measure < measure,
      goesOn: isEarlier(next, to),
    }))
}

// What decides how a measure is written and drawn under a staff's octave
// lines, as text: the same text is the same drawing. A line that ends at
// the measure's barline has its hook there and one that goes on has none,
// so the text says which.
export function octaveLinesKey(staff: Staff, measure: number): string {
  if (!staff.octaveLines) return ''
  return underIn(staff.octaveLines, measure)
    .map(
      ({ kind, from, to, isOpen, goesOn }) =>
        `${kind} ${isOpen} ${from} ${to} ${goesOn}`,
    )
    .join()
}

// Each measure as it was last written, where on its staff, and under which
// lines, so that a measure nobody changed is the same object every time it
// is asked for. An edit to the notes leaves a staff's list of lines the
// very same list, and then a measure in its place is written as it was
// without its lines being read again.
const written = new WeakMap<
  StaffMeasure,
  {
    lines: OctaveLine[] | undefined
    index: number
    key: string
    measure: StaffMeasure
  }
>()

// A measure with the notes that start under a line written an octave or two
// from where they sound.
function writtenUnder(sounding: StaffMeasure, under: Under[]): StaffMeasure {
  return {
    ...sounding,
    voices: sounding.voices.map((voice) => {
      const starts = eventStarts(voice)
      return {
        events: voice.events.map((event, at) => {
          const start = starts[at] ?? 0
          const line = under.find(({ from, to }) => start >= from && start < to)
          if (!line || event.notes.length === 0) return event
          const octaves = OCTAVES_ABOVE_WRITTEN[line.kind]
          const written = {
            ...event,
            notes: event.notes.map((note) => ({
              ...note,
              octave: note.octave - octaves,
            })),
          }
          if (!event.grace) return written
          const pitches = event.grace.pitches.map((pitch) => ({
            ...pitch,
            octave: pitch.octave - octaves,
          }))
          return { ...written, grace: { ...event.grace, pitches } }
        }),
      }
    }),
  }
}

function writtenMeasure(
  staff: Staff,
  sounding: StaffMeasure,
  index: number,
): StaffMeasure {
  const lines = staff.octaveLines
  const kept = written.get(sounding)
  if (kept && kept.lines === lines && kept.index === index) return kept.measure
  const under = underIn(lines ?? [], index)
  const key = octaveLinesKey(staff, index)
  let measure = sounding
  if (under.length > 0) {
    measure = kept?.key === key ? kept.measure : writtenUnder(sounding, under)
  }
  written.set(sounding, { lines, index, key, measure })
  return measure
}

const writtenStaves = new WeakMap<Staff, StaffMeasure[]>()

// A staff's measures as they are written: the notes under an octave line an
// octave or two from where they sound, and every other measure as it is.
export function writtenMeasures(staff: Staff): StaffMeasure[] {
  if (!staff.octaveLines?.length) return staff.measures
  const kept = writtenStaves.get(staff)
  if (kept) return kept
  const measures = staff.measures.map((measure, index) =>
    writtenMeasure(staff, measure, index),
  )
  writtenStaves.set(staff, measures)
  return measures
}
