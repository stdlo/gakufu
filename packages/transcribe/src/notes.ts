// Makes notes of the model's likelihoods, by the steps of Basic Pitch's own
// note-making (Apache-2.0, Copyright 2022 Spotify AB), written again for
// flat arrays: a note starts where the likelihood of a start peaks, lasts
// while the likelihood that it sounds stays up, and what sounds clearly
// with no start found is made a note last.

import {
  frameCount,
  KEYS,
  LOWEST_MIDI,
  type Likelihoods,
} from './likelihoods.ts'
import { frameSeconds } from './windows.ts'

// A note as it was heard, with its times in seconds from the start of the
// recording.
export type TranscribedNote = {
  midi: number
  start: number
  end: number
  // How likely the model held the note to be sounding, from 0 to 1, on
  // average over its length,
  confidence: number
  // and to be starting, at its most, where the note starts.
  attack: number
}

// Basic Pitch's own settings: a start counts from this likelihood,
const START_LINE = 0.5
// a note sounds while its likelihood is at least this,
const SOUNDING_LINE = 0.3
// through gaps of fewer frames than this,
const GAP_FRAMES = 11
// and a note of this many frames or fewer, about an eighth of a second,
// is none.
const SHORTEST_FRAMES = 11

// The likelihood of a start, raised to where the note's own likelihood
// jumps: a start the model missed still shows as a sudden rise.
function withRises({ sounding, starting }: Likelihoods): Float32Array {
  const rises = new Float32Array(sounding.length)
  let highestRise = 0
  let highestStart = 0
  for (let at = 0; at < sounding.length; at += 1) {
    highestStart = Math.max(highestStart, starting[at] ?? 0)
    // The first two frames have nothing before them to rise from.
    if (at < 2 * KEYS) continue
    const now = sounding[at] ?? 0
    const rise = Math.min(
      now - (sounding[at - KEYS] ?? 0),
      now - (sounding[at - 2 * KEYS] ?? 0),
    )
    rises[at] = Math.max(0, rise)
    highestRise = Math.max(highestRise, rises[at] ?? 0)
  }
  if (highestRise === 0) return starting
  const scale = highestStart / highestRise
  return rises.map((rise, at) => Math.max(starting[at] ?? 0, rise * scale))
}

// Where a note starts: each peak of the likelihood over the line, as its
// frame and key, the last first.
function startsOf(likely: Float32Array, frames: number): [number, number][] {
  const starts: [number, number][] = []
  for (let frame = frames - 1; frame >= 0; frame -= 1) {
    for (let key = KEYS - 1; key >= 0; key -= 1) {
      const at = frame * KEYS + key
      const here = likely[at] ?? 0
      const isPeak =
        (frame === 0 || here > (likely[at - KEYS] ?? 0)) &&
        (frame === frames - 1 || here > (likely[at + KEYS] ?? 0))
      if (isPeak && here > START_LINE) starts.push([frame, key])
    }
  }
  return starts
}

// Where a note sounds clearly, the strongest first.
function strongestFirst(likely: Float32Array): number[] {
  const clear: number[] = []
  likely.forEach((here, at) => {
    if (here > SOUNDING_LINE) clear.push(at)
  })
  return clear.toSorted((a, b) => (likely[b] ?? 0) - (likely[a] ?? 0) || a - b)
}

// The notes of a recording, in the order they start.
export function notesOf(likelihoods: Likelihoods): TranscribedNote[] {
  const { sounding, starting } = likelihoods
  const frames = frameCount(likelihoods)
  // What no note accounts for yet.
  const left = sounding.slice()
  const found: { from: number; to: number; key: number }[] = []
  // A note takes its own key and, since a strong note also shows faintly
  // on the keys beside it, those as well.
  const take = (frame: number, key: number) => {
    const at = frame * KEYS + key
    left[at] = 0
    if (key > 0) left[at - 1] = 0
    if (key < KEYS - 1) left[at + 1] = 0
  }

  for (const [from, key] of startsOf(withRises(likelihoods), frames)) {
    if (from >= frames - 1) continue
    let to = from + 1
    let quiet = 0
    while (to < frames - 1 && quiet < GAP_FRAMES) {
      quiet = (left[to * KEYS + key] ?? 0) < SOUNDING_LINE ? quiet + 1 : 0
      to += 1
    }
    to -= quiet
    if (to - from <= SHORTEST_FRAMES) continue
    for (let frame = from; frame < to; frame += 1) take(frame, key)
    found.push({ from, to, key })
  }

  // What still sounds clearly had no start found: from its strongest
  // moment, the note is followed on and back until it stops.
  for (const peak of strongestFirst(left)) {
    // A stronger one's note has taken it.
    if (left[peak] === 0) continue
    const key = peak % KEYS
    const middle = (peak - key) / KEYS
    left[peak] = 0
    let frame = middle + 1
    let quiet = 0
    while (frame < frames - 1 && quiet < GAP_FRAMES) {
      quiet = (left[frame * KEYS + key] ?? 0) < SOUNDING_LINE ? quiet + 1 : 0
      take(frame, key)
      frame += 1
    }
    const to = frame - 1 - quiet
    frame = middle - 1
    quiet = 0
    while (frame > 0 && quiet < GAP_FRAMES) {
      quiet = (left[frame * KEYS + key] ?? 0) < SOUNDING_LINE ? quiet + 1 : 0
      take(frame, key)
      frame -= 1
    }
    const from = frame + 1 + quiet
    if (to - from > SHORTEST_FRAMES) found.push({ from, to, key })
  }

  return found
    .map(({ from, to, key }) => {
      let sum = 0
      for (let frame = from; frame < to; frame += 1) {
        sum += sounding[frame * KEYS + key] ?? 0
      }
      // A start is seldom heard in one frame alone.
      const around = [from - 1, from, from + 1]
      return {
        midi: key + LOWEST_MIDI,
        start: frameSeconds(from),
        end: frameSeconds(to),
        confidence: sum / (to - from),
        attack: Math.max(
          ...around.map((frame) => starting[frame * KEYS + key] ?? 0),
        ),
      }
    })
    .toSorted((a, b) => a.start - b.start || a.midi - b.midi)
}
