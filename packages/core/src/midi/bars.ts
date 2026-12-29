// The measures a MIDI file's notes go into, with the tempo and the key of
// each. A file says only where those change, so its measures are laid out
// from its first tick. Places are in the model's ticks.

import {
  FASTEST_TEMPO,
  SLOWEST_TEMPO,
  type KeySignature,
  type MeasureMeta,
  type TimeSignature,
} from '../model.ts'
import type { Reporter } from '../musicxml/report.ts'
import { reportPickup } from '../pickup.ts'
import { keyAlter, midiNumber, STEPS } from '../pitch.ts'
import { measureTicks, TICKS_PER_QUARTER } from '../ticks.ts'
import { MidiError, type At, type MidiFile } from './read.ts'

export type Bar = {
  start: number
  end: number
  time: TimeSignature
  // It lasts less than its time signature says, on purpose.
  isPickup?: true
}

// As many measures as a Gakufu file may hold.
const MOST_BARS = 10_000
const MOST_BEATS = 64
const SHORTEST_BEAT = 64

// Every measure starts on a whole 64th, the shortest note there is.
const SIXTY_FOURTH = TICKS_PER_QUARTER / 16

function toSixtyFourth(tick: number): number {
  return Math.round(tick / SIXTY_FOURTH) * SIXTY_FOURTH
}

function isRealTime({ beats, beatType }: TimeSignature): boolean {
  return beats >= 1 && beats <= MOST_BEATS && beatType <= SHORTEST_BEAT
}

// The time signature a measure of this length is full in, counted in
// quarters when it can be.
export function timeLasting(ticks: number): TimeSignature | undefined {
  return [4, 8, 16, 32, 64]
    .map((beatType) => ({
      beats: (ticks * beatType) / (4 * TICKS_PER_QUARTER),
      beatType,
    }))
    .find(({ beats }) => Number.isInteger(beats))
}

// Which of some measures in a row a moment is in, whatever their starts are
// counted in. One past the last measure is in the last.
export function barAt(bars: { start: number }[], moment: number): number {
  let [low, high] = [0, bars.length - 1]
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if ((bars[middle]?.start ?? 0) <= moment) low = middle
    else high = middle - 1
  }
  return low
}

function lasts({ start, end }: Bar): number {
  return end - start
}

// Measures from the start of the file up to where its notes end. A time
// signature that changes inside a measure starts a new one there. MIDI has
// no pickup: a file has one as a first measure in a shorter time of its own,
// or cut short by the time signature after it, and it is read as one again.
export function layBars(
  times: At<TimeSignature>[],
  notes: { from: number; to: number },
  reporter: Reporter,
): Bar[] {
  const changes = times
    .filter(isRealTime)
    .map((change) => ({ ...change, tick: toSixtyFourth(change.tick) }))
  if (changes.length === 0) {
    reporter.changed('Time signatures: the file has none, so 4/4', 0)
  }
  const bars: Bar[] = []
  let time: TimeSignature = { beats: 4, beatType: 4 }
  let start = 0
  let next = 0
  while (start < notes.to || bars.length === 0) {
    if (bars.length === MOST_BARS) {
      throw new MidiError('The MIDI file is too long to import.')
    }
    for (; (changes[next]?.tick ?? Infinity) <= start; next += 1) {
      const { beats, beatType } = changes[next] ?? time
      time = { beats, beatType }
    }
    const whole = start + measureTicks(time)
    const cut = changes[next]?.tick ?? Infinity
    const short = cut < whole ? timeLasting(cut - start) : undefined
    if (short && !(bars.length === 0 && notes.from < cut)) {
      reporter.changed(
        'Measures a new time signature cuts short, now in a time of their own',
        bars.length,
      )
    }
    const bar = { start, end: short ? cut : whole, time: short ?? time }
    bars.push(bar)
    start = bar.end
  }
  const [first, second] = bars
  const hasNotes = first && notes.from < first.end
  if (second && hasNotes && lasts(first) < lasts(second)) {
    first.time = second.time
    first.isPickup = true
    reportPickup(reporter)
  }
  for (const wrong of times.filter((change) => !isRealTime(change))) {
    reporter.dropped(
      'Time signatures no score can have',
      barAt(bars, wrong.tick),
    )
  }
  return bars
}

const DEFAULT_MICROSECONDS = 500_000

// The tempo of each measure in quarter notes a minute: the one it takes as
// long at as in the file, so that where the tempo changes inside a measure,
// the measures after it still start on time.
export function barTempos(
  bars: Bar[],
  tempos: MidiFile['tempos'],
  reporter: Reporter,
): number[] {
  let microseconds = DEFAULT_MICROSECONDS
  let next = 0
  return bars.map((bar, index) => {
    let from = bar.start
    let lasts = 0
    let changesInside = false
    for (;;) {
      const change = tempos[next]
      if (!change || change.tick >= bar.end - SIXTY_FOURTH / 2) break
      const tick = Math.max(toSixtyFourth(change.tick), from)
      changesInside ||= tick > bar.start && change.microseconds !== microseconds
      lasts += (tick - from) * microseconds
      from = tick
      microseconds = change.microseconds
      next += 1
    }
    lasts += (bar.end - from) * microseconds
    if (changesInside) {
      reporter.changed(
        'Tempo changes inside a measure, now one tempo all through it',
        index,
      )
    }
    const exact = ((bar.end - bar.start) * 60_000_000) / lasts
    const tempo = Math.min(FASTEST_TEMPO, Math.max(SLOWEST_TEMPO, exact))
    if (tempo !== exact) {
      reporter.changed('Tempos too slow or too fast for a score', index)
    }
    // A file counts a quarter in whole microseconds, so that its 132 a
    // minute is 132.0001.
    return Math.round(tempo * 100) / 100
  })
}

function isRealKey({ fifths }: KeySignature): boolean {
  return Math.abs(fifths) <= 7
}

// The key signature that leaves the fewest of these notes with an
// accidental, and of several the one with the fewest sharps or flats.
export function likelyKey(midis: number[]): KeySignature {
  const counts = Array.from({ length: 12 }, () => 0)
  for (const midi of midis) counts[midi % 12] = (counts[midi % 12] ?? 0) + 1
  const inKey = (key: KeySignature) =>
    STEPS.map((step) =>
      midiNumber({ step, alter: keyAlter(key, step), octave: 4 }),
    ).reduce((sum, midi) => sum + (counts[midi % 12] ?? 0), 0)
  return Array.from({ length: 15 }, (_, index) => index - 7)
    .toSorted((a, b) => Math.abs(a) - Math.abs(b) || b - a)
    .map((fifths): KeySignature => ({ fifths, mode: 'major' }))
    .reduce((best, key) => (inKey(key) > inKey(best) ? key : best))
}

// The key signature of each measure. Every track may repeat the changes, and
// the first to say one is taken.
export function barKeys(
  bars: Bar[],
  keys: MidiFile['keys'],
  midis: number[],
  reporter: Reporter,
): KeySignature[] {
  const changes = keys
    .filter(isRealKey)
    .filter(({ tick }, index, all) => all[index - 1]?.tick !== tick)
  let key: KeySignature = { fifths: 0, mode: 'major' }
  if (changes.length === 0) {
    key = likelyKey(midis)
    reporter.changed(
      'Key signatures: the file has none, so the one that fits the notes best',
      0,
    )
  }
  let next = 0
  return bars.map((bar, index) => {
    for (;;) {
      const change = changes[next]
      if (!change || toSixtyFourth(change.tick) > bar.start) return { ...key }
      key = { fifths: change.fifths, mode: change.mode }
      if (toSixtyFourth(change.tick) < bar.start) {
        reporter.changed(
          'Key signatures that change inside a measure, moved to the next',
          index,
        )
      }
      next += 1
    }
  })
}

// What the parts share about each measure. A tempo is written where it is
// not the one before.
export function barMetas(
  bars: Bar[],
  tempos: number[],
  keys: KeySignature[],
): MeasureMeta[] {
  return bars.map(({ time, isPickup }, index) => {
    const meta: MeasureMeta = {
      time: { ...time },
      key: keys[index] ?? { fifths: 0, mode: 'major' },
      ...(isPickup && { pickup: true }),
    }
    const tempo = tempos[index]
    if (tempo !== undefined && tempo !== tempos[index - 1]) meta.tempo = tempo
    return meta
  })
}
