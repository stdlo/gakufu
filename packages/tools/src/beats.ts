// The beats of a metronome, as times on its clock. Each is worked out from one
// moment and never from the beat before it, so that nothing adds up over an
// hour.

import type { ClickBeat } from '@gakufu/core'

// Beats a minute, from the slowest that is still felt as a beat to the
// fastest that can be told apart.
export const TEMPO_RANGE = { min: 30, max: 300 }

// The word a metronome has beside each tempo, by the first tempo that is past
// it, as the dials of mechanical ones have them.
const TEMPO_WORDS: [under: number, word: string][] = [
  [60, 'Largo'],
  [66, 'Larghetto'],
  [76, 'Adagio'],
  [108, 'Andante'],
  [120, 'Moderato'],
  [168, 'Allegro'],
  [200, 'Presto'],
]

export function tempoWord(tempo: number): string {
  const [, word] = TEMPO_WORDS.find(([under]) => tempo < under) ?? []
  return word ?? 'Prestissimo'
}

// Into how many parts each beat is divided.
export type Between = 1 | 2 | 3 | 4

export type Pace = {
  tempo: number
  // How many beats a measure has.
  beats: number
  between: Between
}

// Ticks at a pace, counted from one that falls at `from`, in seconds, and is
// the measure's `first`, with 0 for its downbeat. The parts of the beats count
// too.
export type Counting = Pace & { from: number; first: number }

export type Tick = ClickBeat & { isBetween: boolean }

// Where in its measure the metronome is: the beat, from 0, and how much of it
// is over, from 0 up to 1.
export type BeatNow = { beat: number; share: number }

function secondsBetween({ tempo, between }: Pace): number {
  return 60 / tempo / between
}

function timeOf(counting: Counting, index: number): number {
  return counting.from + index * secondsBetween(counting)
}

// Which tick, counted from the one at `from`, is the first that is not before
// a time.
function firstFrom(counting: Counting, time: number): number {
  const near = Math.floor((time - counting.from) / secondsBetween(counting))
  let index = Math.max(0, near - 1)
  while (timeOf(counting, index) < time) index += 1
  return index
}

// The ticks from one time up to, but not at, another.
export function ticksIn(counting: Counting, from: number, to: number): Tick[] {
  const { beats, between, first } = counting
  const ticks: Tick[] = []
  for (let index = firstFrom(counting, from); ; index += 1) {
    const time = timeOf(counting, index)
    if (time >= to) return ticks
    const tick = (first + index) % (beats * between)
    ticks.push({
      time,
      isDownbeat: tick === 0,
      isBetween: tick % between !== 0,
    })
  }
}

export function beatAt(counting: Counting, time: number): BeatNow | undefined {
  const { from, first, beats, between } = counting
  if (time < from) return undefined
  const passed = (first + (time - from) / secondsBetween(counting)) / between
  const whole = Math.floor(passed)
  return { beat: whole % beats, share: passed - whole }
}

// The same beats at another pace from a time on, whose own tick is still to
// come. What has sounded stands, and the next tick is the one that comes after
// it, at once where the new pace would have had it already. Where the beats are
// divided anew it goes by the beat. A beat that the measure no longer has is
// its last, so that the next one is the first.
export function paced(counting: Counting, pace: Pace, time: number): Counting {
  if (time < counting.from) return { ...counting, ...pace }
  const { beats, between } = counting
  const last = firstFrom(counting, time) - 1
  const tick = (counting.first + last + beats * between) % (beats * between)
  const part = tick % between
  const isDividedAnew = pace.between !== between
  const beat = Math.min((tick - part) / between, pace.beats - 1)
  const sounded: Counting = {
    ...pace,
    from: timeOf(counting, isDividedAnew ? last - part : last),
    first: beat * pace.between + (isDividedAnew ? 0 : part),
  }
  const next = isDividedAnew ? pace.between : 1
  return timeOf(sounded, next) < time
    ? { ...pace, from: time, first: sounded.first + next }
    : sounded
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
