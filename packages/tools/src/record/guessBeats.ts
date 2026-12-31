// A guess at the beats of a take that was played to none: first how fast they
// go, from how far apart the notes start, and then the beats themselves, by
// Ellis's way ("Beat Tracking by Dynamic Programming", 2007), which follows a
// player who speeds up and slows down.

import type { PlayedNote } from '@gakufu/core'
import {
  mapThrough,
  nearestStart,
  steadyBeats,
  type BeatMap,
  type BeatMark,
} from './beatMap.ts'

const FRAMES_A_SECOND = 100
// How long the start of a note is felt for, on either side of it.
const START_SECONDS = 0.02
// The tempos looked through, and the one that most tunes are near: how sure of
// it is said in octaves, so half and twice as fast are equally unlikely.
const SLOWEST = 45
const FASTEST = 200
const USUAL = 105
const USUAL_OCTAVES = 0.7
// How much a beat that comes early or late counts against the notes it meets.
const STEADINESS = 20
// A beat is on a note that starts this near to it.
const REACH_SECONDS = 0.07
// Fewer notes than this say nothing of a beat.
const FEWEST_NOTES = 4
const OTHERWISE = 100

// How strongly a note starts at each frame. A long one is felt more.
function strengths(notes: PlayedNote[], length: number): Float32Array {
  const felt = new Float32Array(length)
  const reach = Math.ceil(3 * START_SECONDS * FRAMES_A_SECOND)
  for (const { start, end } of notes) {
    const at = start * FRAMES_A_SECOND
    const weight = 0.4 + Math.min(1, end - start)
    const middle = Math.round(at)
    const from = Math.max(0, middle - reach)
    for (let frame = from; frame <= middle + reach; frame += 1) {
      const off = (frame - at) / FRAMES_A_SECOND / START_SECONDS
      const now = weight * Math.exp((-off * off) / 2)
      felt[frame] = Math.min(2, (felt[frame] ?? 0) + now)
    }
  }
  return felt
}

// How well the notes that start agree with those that start `lag` frames later.
function agreement(felt: Float32Array, lag: number): number {
  let sum = 0
  for (let frame = lag; frame < felt.length; frame += 1) {
    sum += (felt[frame] ?? 0) * (felt[frame - lag] ?? 0)
  }
  return sum
}

// The frames from one beat to the next, for the tempo that fits best. A beat is
// also a beat two and four on, which tells it from a chance.
function beatLength(felt: Float32Array): number {
  const longest = Math.round((60 * FRAMES_A_SECOND) / SLOWEST)
  const agreed = Array.from({ length: 4 * longest + 1 }, (_, lag) =>
    agreement(felt, lag),
  )
  const near = (lag: number) =>
    Math.max(agreed[lag - 1] ?? 0, agreed[lag] ?? 0, agreed[lag + 1] ?? 0)
  let best = { lag: (60 * FRAMES_A_SECOND) / OTHERWISE, score: 0 }
  const shortest = Math.round((60 * FRAMES_A_SECOND) / FASTEST)
  for (let lag = shortest; lag <= longest; lag += 1) {
    const octaves = Math.log2((60 * FRAMES_A_SECOND) / lag / USUAL)
    const usual = Math.exp(-((octaves / USUAL_OCTAVES) ** 2) / 2)
    const score =
      usual * ((agreed[lag] ?? 0) + near(2 * lag) / 2 + near(4 * lag) / 4)
    if (score > best.score) best = { lag, score }
  }
  return best.lag
}

// The frames of the beats that meet the most notes for how evenly they go.
function trackedBeats(felt: Float32Array, length: number): number[] {
  const best = new Float32Array(felt.length)
  const cameFrom = new Int32Array(felt.length).fill(-1)
  const nearest = Math.round(length / 2)
  const furthest = Math.round(length * 2)
  const cost = Array.from({ length: furthest + 1 }, (_, lag) =>
    lag < nearest ? 0 : STEADINESS * Math.log(lag / length) ** 2,
  )
  for (let frame = 0; frame < felt.length; frame += 1) {
    let most = 0
    for (let lag = nearest; lag <= Math.min(furthest, frame); lag += 1) {
      const score = (best[frame - lag] ?? 0) - (cost[lag] ?? 0)
      if (score > most) {
        most = score
        cameFrom[frame] = frame - lag
      }
    }
    best[frame] = most + (felt[frame] ?? 0)
  }
  const beats: number[] = []
  for (let at = best.indexOf(Math.max(...best)); at >= 0;) {
    beats.unshift(at)
    at = cameFrom[at] ?? -1
  }
  return beats
}

// The beats of a take as far as its notes tell. The first that a note starts on
// is taken to be the first of a measure.
export function guessedBeats(notes: PlayedNote[]): BeatMap {
  const starts = notes.map(({ start }) => start)
  const first = Math.min(...starts)
  if (notes.length < FEWEST_NOTES) {
    return steadyBeats(Number.isFinite(first) ? first : 0, OTHERWISE)
  }
  const seconds = Math.max(...starts) + 1
  const felt = strengths(notes, Math.ceil(seconds * FRAMES_A_SECOND))
  const beats = trackedBeats(felt, beatLength(felt)).map(
    (frame, beat): BeatMark & { isMet: boolean } => {
      const time = frame / FRAMES_A_SECOND
      const met = nearestStart(starts, time, REACH_SECONDS)
      return { beat, time: met ?? time, isMet: met !== undefined }
    },
  )
  // Where no note starts, the beats go evenly from one that is met to another.
  const met = beats.filter(({ isMet }) => isMet)
  const from = met[0]?.beat ?? 0
  const map = mapThrough(
    met.map(({ beat, time }) => ({ beat: beat - from, time })),
  )
  return map ?? steadyBeats(first, OTHERWISE)
}
