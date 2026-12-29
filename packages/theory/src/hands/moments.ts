// What a staff plays one moment after another, for telling where the hand
// that plays it stays put.

import {
  durationTicks,
  measureMetaAt,
  measureTicks,
  type EventRef,
  type MeasureRef,
  type Note,
  type Score,
  type StaffTime,
  type TimeSignature,
} from '@gakufu/core'

export type Moment = StaffTime & {
  // The events that start then, in the order of their voices. The tick at
  // which one ends is counted from the same measure's start.
  events: { at: EventRef; notes: Note[]; end: number }[]
  // The chord symbol that stands there.
  symbol?: string
  // How weak a place of the measure it is for a hand to move at: 0 at the
  // barline, 1 on the middle beat, 2 on another beat, and 3 off the beat.
  weakness: number
}

function weaknessOf(tick: number, time: TimeSignature): number {
  if (tick === 0) return 0
  const whole = measureTicks(time)
  if (time.beats % 2 === 0 && tick === whole / 2) return 1
  return tick % (whole / time.beats) === 0 ? 2 : 3
}

function momentsOf(score: Score, ref: MeasureRef): Moment[] {
  const { part, staff, measure } = ref
  const { time } = measureMetaAt(score, measure)
  const moments = new Map<number, Moment>()
  const { voices = [] } =
    score.parts[part]?.staves[staff]?.measures[measure] ?? {}
  for (const [voice, { events }] of voices.entries()) {
    let tick = 0
    for (const [event, { notes, duration, chordSymbol }] of events.entries()) {
      const end = tick + durationTicks(duration)
      // A rest leaves the hand where it is, unless it has a chord's name.
      if (notes.length > 0 || chordSymbol) {
        const moment: Moment = moments.get(tick) ?? {
          measure,
          tick,
          events: [],
          weakness: weaknessOf(tick, time),
        }
        moment.events.push({ at: { ...ref, voice, event }, notes, end })
        moment.symbol ??= chordSymbol
        moments.set(tick, moment)
      }
      tick = end
    }
  }
  return [...moments.values()].toSorted((a, b) => a.tick - b.tick)
}

// The moments of a staff in some of its measures, from the first up to the
// one before the last given.
export function staffMoments(
  score: Score,
  staff: Pick<MeasureRef, 'part' | 'staff'>,
  from: number,
  to: number,
): Moment[] {
  const count = Math.max(0, Math.min(to, score.measures.length) - from)
  return Array.from({ length: count }, (_, index) =>
    momentsOf(score, { ...staff, measure: from + index }),
  ).flat()
}

// The notes that began before a moment and are still held at it. None is held
// over a barline: a tie writes it again there.
export function ringingAt(moments: Moment[], index: number): Note[] {
  const now = moments[index]
  if (!now) return []
  return moments
    .slice(0, index)
    .filter(({ measure }) => measure === now.measure)
    .flatMap(({ events }) => events.filter(({ end }) => end > now.tick))
    .flatMap(({ notes }) => notes)
}
