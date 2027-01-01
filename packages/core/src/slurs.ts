// Slurs drawn and taken off. One joins two events of a voice; none lies in
// another or runs into it, and where one ends the next may start.

import { produce } from 'immer'
import {
  eventAt,
  type EventRef,
  type Score,
  type SpanFields,
  type VoiceRef,
} from './model.ts'
import { eventsOf, repairVoice, spansAmong } from './repair.ts'

const SLUR: SpanFields = { start: 'slurStart', end: 'slurEnd' }

type Slur = { from: EventRef; to: EventRef }

// Whether an event comes before another of its voice.
function isBefore(a: EventRef, b: EventRef): boolean {
  return a.measure === b.measure ? a.event < b.event : a.measure < b.measure
}

function isSame(a: EventRef, b: EventRef): boolean {
  return a.measure === b.measure && a.event === b.event
}

// The slurs of a voice, in order, without marks joined to nothing.
function slursIn(score: Score, voice: VoiceRef): Slur[] {
  return spansAmong(eventsOf(score, voice), SLUR).map(({ from, to }) => ({
    from: from.ref,
    to: to.ref,
  }))
}

// The slur over an event. Where one ends and the next starts, it is the one
// that starts.
export function slurOver(score: Score, ref: EventRef): Slur | undefined {
  return slursIn(score, ref).findLast(
    ({ from, to }) => !isBefore(ref, from) && !isBefore(to, ref),
  )
}

// Draws a slur from one event to a later one of its voice, in place of any
// that it would run into, or removes the slur that already runs between
// exactly those two.
export function toggleSlur(score: Score, from: EventRef, to: EventRef): Score {
  const over = slursIn(score, from).filter(
    (slur) => isBefore(slur.from, to) && isBefore(from, slur.to),
  )
  const exists = over.some(
    (slur) => isSame(slur.from, from) && isSame(slur.to, to),
  )
  const changed = produce(score, (draft) => {
    for (const slur of over) {
      delete eventAt(draft, slur.from).slurStart
      delete eventAt(draft, slur.to).slurEnd
    }
    if (exists) return
    eventAt(draft, from).slurStart = true
    eventAt(draft, to).slurEnd = true
  })
  return repairVoice(changed, from, () => false)
}
