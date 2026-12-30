// Which notes are joined by a beam.

import {
  beatOf,
  durationTicks,
  eventStarts,
  isRest,
  TICKS_PER_QUARTER,
  type TimeSignature,
  type Voice,
} from '@gakufu/core'

// How long the stretches of a measure are that a beam stays inside: a beat,
// or where the time signature counts short notes, two of them, and in 3/8
// the whole measure.
function beamSpan(time: TimeSignature): number {
  const beat = beatOf(time)
  const ticks = durationTicks(beat)
  if (beat.dots > 0 || time.beatType < 8) return ticks
  return ticks * (time.beats === 3 ? 3 : 2)
}

// The middle line of a staff, in half spaces from the top one.
const MIDDLE_LINE = 4

// Whether the stems under one beam go up: the way most of its notes lie from
// the middle line, given where each is in half spaces from the top line.
export function beamGoesUp(lines: number[]): boolean {
  return lines.reduce((sum, line) => sum + line - MIDDLE_LINE, 0) > 0
}

// The runs of notes short enough for a beam that start in the same stretch
// of the measure with nothing longer and no rest between them, as index
// ranges of the voice's events. A run may be a single note.
export function beamRuns(
  voice: Voice,
  time: TimeSignature,
): { from: number; to: number }[] {
  const span = beamSpan(time)
  const starts = eventStarts(voice)
  const runs: { from: number; to: number; stretch: number }[] = []
  voice.events.forEach((event, index) => {
    const { base } = event.duration
    const isShort = durationTicks({ base, dots: 0 }) < TICKS_PER_QUARTER
    if (isRest(event) || event.slash === 'beat' || !isShort) return
    const stretch = Math.floor((starts[index] ?? 0) / span)
    const run = runs.at(-1)
    if (run && run.to === index && run.stretch === stretch) run.to = index + 1
    else runs.push({ from: index, to: index + 1, stretch })
  })
  return runs
}

// The beam that joins all of some events, if one does. A run of a single note
// has none.
export function beamOver(
  runs: { from: number; to: number }[],
  { from, to }: { from: number; to: number },
): { from: number; to: number } | undefined {
  return runs.find(
    (run) => run.to - run.from > 1 && run.from <= from && run.to >= to,
  )
}
