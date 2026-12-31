// What the marks that run along a part's notes come to as it is played: when
// the sustain pedal is down and what it holds, and where hairpins swell.

import { countUpTo, type Swell } from './loudness.ts'
import type { SPANS } from './model.ts'
import type { PerformedNote, Played } from './performance.ts'

// The sustain pedal of a part, held down from one moment to another, in
// seconds. One that goes down as another lifts is a retake.
export type PedalSpan = { part: number; down: number; up: number }

// From when to when a mark runs, and the event it starts on.
type Marked = { from: Played; start: number; end: number }
type Fields = Exclude<(typeof SPANS)[number], { start: 'slurStart' }>

// Far shorter than any note: it only forgives rounding.
const SAME_TIME = 1e-6

// The stretches that one kind of mark runs for, voice by voice, each with
// the event it starts on. One that is still open where the next starts stops
// there. `turns` are the moments the playing leaves the order the measures
// are written in, and its end: a mark still open then stops there, as its
// end is written somewhere the playing does not go next.
function stretchesOf(
  events: Played[],
  fields: Fields,
  turns: number[],
): Marked[] {
  const stretches: Marked[] = []
  const open = new Map<string, Played>()
  const close = (voice: string, end = Infinity) => {
    const from = open.get(voice)
    if (!from) return
    open.delete(voice)
    const turn = turns[countUpTo(turns, from.start + SAME_TIME)]
    stretches.push({
      from,
      start: from.start,
      end: Math.min(end, turn ?? end),
    })
  }
  for (const played of events) {
    const { event, source, start, end } = played
    const voice = `${source.staff}:${source.voice}`
    if (event[fields.start]) {
      close(voice, start)
      open.set(voice, played)
    }
    // A hairpin whose last note has a dynamic has got there with it.
    const isLedTo =
      fields.end === 'hairpinEnd' && event.dynamic && !event.hairpinStart
    if (event[fields.end]) close(voice, isLedTo ? start : end)
  }
  for (const voice of open.keys()) close(voice)
  return stretches
}

// When a part's pedal is down. Pedals that are down at the same time in two
// voices are one pedal.
export function pedalsOf(
  events: Played[],
  turns: number[],
): Omit<PedalSpan, 'part'>[] {
  const joined: Omit<PedalSpan, 'part'>[] = []
  const written = stretchesOf(
    events,
    { start: 'pedalStart', end: 'pedalEnd' },
    turns,
  )
  for (const { start, end } of written.toSorted((a, b) => a.start - b.start)) {
    const last = joined.at(-1)
    if (last && start < last.up - SAME_TIME) last.up = Math.max(last.up, end)
    else joined.push({ down: start, up: end })
  }
  return joined
}

export function swellsOf(events: Played[], turns: number[]): Swell[] {
  const fields = { start: 'hairpinStart', end: 'hairpinEnd' } as const
  return stretchesOf(events, fields, turns).flatMap(({ from, start, end }) => {
    const hairpin = from.event.hairpinStart
    return hairpin ? [{ start, end, hairpin }] : []
  })
}

// The pedal holds a note whose key is let go while it is down, until it
// lifts or the key is struck again, as on a piano, where a key has one set
// of strings. So a pedal held for pages sounds no more notes at once than
// the piano has keys, beyond those that are written to sound together. A
// retake lets go of what the pedal before it held: the pedal that goes down
// as a note ends does not catch it.
export function holdByPedal(
  notes: PerformedNote[],
  pedals: Omit<PedalSpan, 'part'>[],
): void {
  if (pedals.length === 0) return
  // For each key, its next strike, and the one after for a note that is
  // struck together with that.
  const lifts = pedals.map(({ up }) => up)
  const strikes = new Map<number, { next: number; after: number }>()
  for (const note of notes.toSorted((a, b) => b.start - a.start)) {
    const { start, midi } = note
    const known = strikes.get(midi) ?? { next: Infinity, after: Infinity }
    const isTogether = known.next < start + SAME_TIME
    const again = isTogether ? known.after : known.next
    strikes.set(midi, { next: start, after: again })
    const end = start + note.length
    // No two are down at once, so the first that lifts later is the only one
    // that may hold it.
    const next = pedals[countUpTo(lifts, end + SAME_TIME)]
    const lift = next && next.down < end - SAME_TIME ? next.up : end
    const until = Math.min(lift, again)
    if (until > end + SAME_TIME) note.sounds = until - start
  }
}
