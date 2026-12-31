// What on the time line is under a hand.

import { beatAtTime, timeOfBeat, type TakeNote } from '@gakufu/tools'
import type { Beats } from './drawTimeline.ts'
import { RULER, type Viewport } from './viewport.ts'

export type Place = { x: number; y: number }

// What a hand can take hold of.
export type Within = {
  view: Viewport
  notes: TakeNote[]
  selected: ReadonlySet<number>
  // Where the beats are, which are taken hold of where they are what is set.
  beats: Beats | undefined
}

export type Touch = 'fine' | 'coarse'

// How far from a thing a press may be and still be on it, for a mouse and for a
// finger.
export const REACH = { fine: 4, coarse: 20 }
// An end of a note is taken hold of within this of it: for a mouse on both
// sides of the edge, and for a finger outside the note, where its grip is.
const EDGE = { fine: 6, coarse: 28 }

export function reachOf(event: PointerEvent): Touch {
  return event.pointerType === 'touch' ? 'coarse' : 'fine'
}

// The note at a place, or the nearest within reach.
export function noteAt(
  { view, notes }: Within,
  { x, y }: Place,
  reach: number,
): TakeNote | undefined {
  let best: { note: TakeNote; off: number } | undefined
  for (const note of notes) {
    const left = view.x(note.start)
    const right = view.x(note.end)
    if (left - reach > x || right + reach < x) continue
    const top = view.y(note.midi)
    const across = Math.max(left - x, 0, x - right)
    const down = Math.max(top - y, 0, y - top - view.row)
    const off = Math.hypot(across, down)
    if (off <= reach && (!best || off <= best.off)) best = { note, off }
  }
  return best?.note
}

// Which end of a note a press takes hold of, if either.
export function endAt(
  { view, selected }: Within,
  note: TakeNote,
  { x }: Place,
  touch: Touch,
): 'start' | 'end' | undefined {
  const left = view.x(note.start)
  const right = view.x(note.end)
  if (touch === 'coarse') {
    if (!selected.has(note.id)) return undefined
    if (x < left) return 'start'
    return x > right ? 'end' : undefined
  }
  const edge = Math.min(EDGE.fine, (right - left) / 4)
  if (x < left + edge) return 'start'
  return x > right - edge ? 'end' : undefined
}

// The selected note whose grip a finger is on, which it is given before a note
// that lies there.
export function gripAt(within: Within, { x, y }: Place): TakeNote | undefined {
  const { view, notes, selected } = within
  return notes.find((note) => {
    if (!selected.has(note.id)) return false
    const top = view.y(note.midi)
    if (y < top - REACH.coarse || y > top + view.row + REACH.coarse) {
      return false
    }
    const before = view.x(note.start) - x
    const after = x - view.x(note.end)
    const outside = Math.max(before, after)
    return outside > 0 && outside <= EDGE.coarse
  })
}

export function beatNear(
  { view, beats }: Within,
  { x, y }: Place,
  reach: number,
): { kind: 'beat' | 'first'; beat: number } | undefined {
  if (!beats?.isSet) return undefined
  const { map } = beats
  if (y < RULER && Math.abs(view.x(timeOfBeat(map, 0)) - x) <= reach + 12) {
    return { kind: 'first', beat: 0 }
  }
  const beat = Math.round(beatAtTime(map, view.time(x)))
  const isNear = Math.abs(view.x(timeOfBeat(map, beat)) - x) <= reach + 2
  return isNear ? { kind: 'beat', beat } : undefined
}
