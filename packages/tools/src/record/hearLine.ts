// Hears one line of notes in a whole recording. The tracker that follows a
// player as they play cuts a note where its pitch moves, or where it is attacked
// again. One that is whistled or blown twice with the tongue barely between has
// neither, and only its loudness dips. The dip is seen once both its sides are.

import { LineTracker, type PlayedNote, type Range } from '@gakufu/core'

const FRAME_SECONDS = 0.01
// Between two notes the sound falls to less than this share of what it is on
// both sides, within this many frames. In made takes of a whistle and a
// recorder a vibrato falls less far, and a tongued note further.
const DIP_SHARE = 0.3
const REACH = 12
// A dip is the quietest of this many frames on each side.
const AROUND = 5
// What sounds on after a dip, softer than this share of what was before it, is
// the end of a breath or the room, and no note.
const NOTE_SHARE = 0.35
// What is left of a note on each side of a dip is at least this long.
const SHORTEST_SECONDS = 0.07
// A note shorter than this is as often a slip of the voice as a note.
const DOUBTFUL_SECONDS = 0.12

// How loud each hundredth of a second is. At some rates that is no whole number
// of samples, and each starts at the sample nearest to its own time, so that a
// late one is where the note it is part of is.
function loudness(samples: Float32Array, sampleRate: number): Float32Array {
  const size = sampleRate * FRAME_SECONDS
  const loud = new Float32Array(Math.floor(samples.length / size))
  for (let frame = 0; frame < loud.length; frame += 1) {
    const from = Math.round(frame * size)
    const to = Math.round((frame + 1) * size)
    let energy = 0
    for (let index = from; index < to; index += 1) {
      const sample = samples[index] ?? 0
      energy += sample * sample
    }
    loud[frame] = Math.sqrt(energy / (to - from))
  }
  return loud
}

function loudest(loud: Float32Array, from: number, to: number): number {
  return Math.max(...loud.subarray(Math.max(0, from), to))
}

function isDip(loud: Float32Array, frame: number): boolean {
  const now = loud[frame] ?? 0
  const around = loud.subarray(Math.max(0, frame - AROUND), frame + AROUND + 1)
  if (around.some((other) => other < now)) return false
  const before = loudest(loud, frame - REACH, frame)
  const after = loudest(loud, frame + 1, frame + 1 + REACH)
  return (
    after > NOTE_SHARE * before && now < DIP_SHARE * Math.min(before, after)
  )
}

function cutAtDips(note: PlayedNote, loud: Float32Array): PlayedNote[] {
  const pieces: PlayedNote[] = []
  let { start } = note
  const last = note.end - SHORTEST_SECONDS
  const frameOf = (time: number) => Math.ceil(time / FRAME_SECONDS)
  for (let frame = frameOf(start); frame * FRAME_SECONDS <= last; frame += 1) {
    const time = frame * FRAME_SECONDS
    if (time - start < SHORTEST_SECONDS || !isDip(loud, frame)) continue
    pieces.push({ ...note, start, end: time })
    start = time
  }
  return [...pieces, { ...note, start }]
}

export function hearLine(
  samples: Float32Array,
  sampleRate: number,
  range: Range,
): PlayedNote[] {
  const tracker = new LineTracker({ sampleRate, ...range })
  tracker.hear(samples)
  const loud = loudness(samples, sampleRate)
  return tracker.notes
    .flatMap((note) => cutAtDips(note, loud))
    .map((note) =>
      note.end - note.start < DOUBTFUL_SECONDS
        ? { ...note, isUnsure: true }
        : note,
    )
}
