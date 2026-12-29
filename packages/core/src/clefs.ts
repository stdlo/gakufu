// A staff's clef through time. A measure says the clef it starts under and
// each clef it changes to along the way, so the clef at any moment is read
// from its measure alone, and measures can be added and removed around it.

import { produce } from 'immer'
import {
  staffMeasureAt,
  type Clef,
  type ClefChange,
  type EventRef,
  type MeasureRef,
  type Score,
  type StaffMeasure,
  type Voice,
} from './model.ts'
import { cursorAt } from './navigate.ts'
import { eventStarts } from './ticks.ts'

// The clef a staff is under at a tick of a measure.
export function clefAt(measure: StaffMeasure, tick: number): Clef {
  const change = measure.clefChanges?.findLast(({ at }) => at <= tick)
  return change?.clef ?? measure.clef
}

// The clef a measure ends under, which a measure added after it goes on in.
export function endClef(measure: StaffMeasure): Clef {
  return measure.clefChanges?.at(-1)?.clef ?? measure.clef
}

// Every clef a measure is under, in order of time.
export function clefsIn(measure: StaffMeasure): Clef[] {
  return [measure.clef, ...(measure.clefChanges ?? []).map(({ clef }) => clef)]
}

// The clef each event of a voice of a measure is read under: the one in
// force where it starts.
export function clefsOfEvents(measure: StaffMeasure, voice: Voice): Clef[] {
  if (!measure.clefChanges) return voice.events.map(() => measure.clef)
  const starts = eventStarts(voice)
  return voice.events.map((_, event) => clefAt(measure, starts[event] ?? 0))
}

// The clef an event is read under.
export function clefOf(score: Score, ref: EventRef): Clef {
  return clefAt(staffMeasureAt(score, ref), cursorAt(score, ref).tick)
}

// Gives a measure its changes of clef, earliest first. One that repeats the
// clef before it says nothing and is left out, and of two at one tick the
// later stands.
export function setClefChanges(
  measure: StaffMeasure,
  changes: ClefChange[],
): void {
  const kept: ClefChange[] = []
  for (const change of changes) {
    if (kept.at(-1)?.at === change.at) kept.pop()
    const before = kept.at(-1)?.clef ?? measure.clef
    if (change.clef !== before) kept.push(change)
  }
  if (kept.length > 0) measure.clefChanges = kept
  else delete measure.clefChanges
}

// Takes out the changes of a measure at or after a tick, as when the
// measure is cut back to end there.
export function endClefChangesAt(measure: StaffMeasure, tick: number): void {
  const changes = measure.clefChanges ?? []
  setClefChanges(
    measure,
    changes.filter(({ at }) => at < tick),
  )
}

// Gives each clef of a measure the clef `clefFor` makes of it.
export function mapClefs(
  measure: StaffMeasure,
  clefFor: (clef: Clef) => Clef,
): void {
  measure.clef = clefFor(measure.clef)
  setClefChanges(
    measure,
    (measure.clefChanges ?? []).map(({ at, clef }) => ({
      at,
      clef: clefFor(clef),
    })),
  )
}

// Sets a staff's clef from a tick of a measure on, up to the next change:
// from the measure's start unless a later tick is given. Setting the clef
// that was in force before a change takes the change out.
export function setClef(
  score: Score,
  from: MeasureRef,
  clef: Clef,
  tick = 0,
): Score {
  const measures = score.parts[from.part]?.staves[from.staff]?.measures
  const old = clefAt(staffMeasureAt(score, from), tick)
  if (!measures || old === clef) return score
  return produce(score, (draft) => {
    const first = staffMeasureAt(draft, from)
    const changes = first.clefChanges ?? []
    const later = changes.filter(({ at }) => at > tick)
    if (tick === 0) first.clef = clef
    setClefChanges(first, [
      ...changes.filter(({ at }) => at < tick),
      ...(tick > 0 ? [{ at: tick, clef }] : []),
      ...later,
    ])
    if (later.length > 0) return
    const staff = draft.parts[from.part]?.staves[from.staff]
    for (const measure of staff?.measures.slice(from.measure + 1) ?? []) {
      if (measure.clef !== old) return
      const changesInside = measure.clefChanges
      measure.clef = clef
      if (changesInside) {
        setClefChanges(measure, changesInside)
        return
      }
    }
  })
}
