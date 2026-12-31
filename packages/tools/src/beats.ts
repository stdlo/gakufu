// The beats of a metronome, as times on its clock. Each is worked out from one
// moment and never from the beat before it, so that nothing adds up over an
// hour.

import type { ClickBeat } from '@gakufu/core'

// Beats a minute, from the slowest that is still felt as a beat to the
// fastest that can be told apart.
export const TEMPO_RANGE = { min: 30, max: 300 }

// Into how many parts each beat is divided.
export type Between = 1 | 2 | 3 | 4

export type Pace = {
  tempo: number
  // How many beats a measure has.
  beats: number
  between: Between
}

// Beats at a pace, counted from one that falls at `from`, in seconds, and is
// the measure's `first`, with 0 for its downbeat.
export type Counting = Pace & { from: number; first: number }

export type Tick = ClickBeat & { isBetween: boolean }

// Where in its measure the metronome is: the beat, from 0, and how much of it
// is over, from 0 up to 1.
export type BeatNow = { beat: number; share: number }

// The ticks from one time up to, but not at, another.
export function ticksIn(counting: Counting, from: number, to: number): Tick[] {
  const { tempo, beats, between, first } = counting
  const seconds = 60 / tempo / between
  const ticks: Tick[] = []
  const start = Math.floor((from - counting.from) / seconds)
  for (let index = Math.max(0, start); ; index += 1) {
    const time = counting.from + index * seconds
    if (time >= to) return ticks
    if (time < from) continue
    const isBetween = index % between !== 0
    const beat = (first + index / between) % beats
    ticks.push({ time, isDownbeat: !isBetween && beat === 0, isBetween })
  }
}

export function beatAt(counting: Counting, time: number): BeatNow | undefined {
  if (time < counting.from) return undefined
  const passed = ((time - counting.from) * counting.tempo) / 60
  const whole = Math.floor(passed)
  return {
    beat: (counting.first + whole) % counting.beats,
    share: passed - whole,
  }
}

// The same beats at another pace from a time on: the beat that sounds then
// stands, and the next one comes as the new pace has it.
export function paced(counting: Counting, pace: Pace, time: number): Counting {
  const now = beatAt(counting, time)
  if (!now) return { ...counting, ...pace }
  const from = time - (now.share * 60) / counting.tempo
  return { ...pace, from, first: now.beat % pace.beats }
}

// A tempo by taps, from the last few of them.
const TAPS = 6

export class Taps {
  #times: number[] = []

  // The tempo so far, after a tap at a time in seconds. Taps further apart than
  // the slowest tempo begin anew, and the first of them says no tempo yet.
  tap(time: number): number | undefined {
    const last = this.#times.at(-1)
    const isNext =
      last !== undefined && time - last <= 60 / TEMPO_RANGE.min + 0.25
    this.#times = isNext ? [...this.#times, time].slice(-TAPS) : [time]
    const [first = time] = this.#times
    const gaps = this.#times.length - 1
    if (gaps === 0 || time === first) return undefined
    const tempo = Math.round((60 * gaps) / (time - first))
    return Math.min(TEMPO_RANGE.max, Math.max(TEMPO_RANGE.min, tempo))
  }
}
