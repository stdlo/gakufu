// How hard the notes of a part are struck as its dynamics and hairpins
// say.

import type { Dynamic, Hairpin } from './model.ts'

// How hard a note under each dynamic is struck, of 127: MuseScore's.
export const DYNAMIC_VELOCITIES: Record<Dynamic, number> = {
  pp: 33,
  p: 49,
  mp: 64,
  mf: 80,
  f: 96,
  ff: 112,
}

// Music with no dynamic yet is played mezzo forte.
export const DEFAULT_VELOCITY = DYNAMIC_VELOCITIES.mf

// A hairpin with no dynamic to lead to changes the loudness by one step
// of dynamic, as from mezzo forte to forte.
const HAIRPIN_STEP = 16
const LOUDEST = 127

// Far shorter than any note: it only forgives rounding.
const SAME_TIME = 1e-6

// A dynamic at its moment of the performance, in seconds.
export type DynamicMark = { time: number; velocity: number }

// A hairpin from one moment of the performance to another.
export type Swell = { start: number; end: number; hairpin: Hairpin }

type Ramp = Swell & { from: number; to: number }

function partedAt(swell: Swell, dynamics: DynamicMark[]): Swell[] {
  const inside = dynamics
    .map(({ time }) => time)
    .filter(
      (time, index, times) =>
        time > swell.start + SAME_TIME &&
        time < swell.end - SAME_TIME &&
        times.indexOf(time) === index,
    )
  const edges = [swell.start, ...inside, swell.end]
  return edges.slice(1).map((end, index) => ({
    ...swell,
    start: edges[index] ?? swell.start,
    end,
  }))
}

// The loudness at each moment, or undefined before any dynamic or hairpin
// has said. `dynamics` are in the order they come.
//
// Under a hairpin the loudness moves evenly from what it was to the
// dynamic that stands where the hairpin ends, when that is louder for a
// crescendo and softer for a diminuendo, and by one step of dynamic
// otherwise. That is what MuseScore plays. A dynamic inside a hairpin parts it
// in two, as it does on the page: the first leads to it, and the second goes
// on from it.
export function loudness(
  dynamics: DynamicMark[],
  swells: Swell[],
): (time: number) => number | undefined {
  const ramps: Ramp[] = []
  const at = (time: number): number | undefined => {
    const dynamic = dynamics.findLast((mark) => mark.time <= time + SAME_TIME)
    const ramp = ramps.findLast(({ start }) => start <= time + SAME_TIME)
    if (!ramp || (dynamic && dynamic.time > ramp.start + SAME_TIME)) {
      return dynamic?.velocity
    }
    const share = Math.min(1, (time - ramp.start) / (ramp.end - ramp.start))
    // Rounded down, as MuseScore's MIDI files have it.
    return Math.floor(ramp.from + (ramp.to - ramp.from) * share)
  }
  const parted = swells.flatMap((swell) => partedAt(swell, dynamics))
  for (const swell of parted.toSorted((a, b) => a.start - b.start)) {
    const from = at(swell.start) ?? DEFAULT_VELOCITY
    const isLouder = swell.hairpin === 'crescendo'
    const after = dynamics.find(
      (mark) => Math.abs(mark.time - swell.end) < SAME_TIME,
    )?.velocity
    const leadsThere =
      after !== undefined && (isLouder ? after > from : after < from)
    const stepped = from + (isLouder ? HAIRPIN_STEP : -HAIRPIN_STEP)
    const to = leadsThere ? after : Math.min(LOUDEST, Math.max(1, stepped))
    ramps.push({ ...swell, from, to })
  }
  return at
}
