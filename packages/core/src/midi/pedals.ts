// Writes the sustain pedal of a MIDI file on a piano part: each stretch it
// is down for becomes a pedal mark from the first event at or after it goes
// down to the last event that starts before it lifts.

import { produce } from 'immer'
import type { Event, Score } from '../model.ts'
import type { Reporter } from '../musicxml/report.ts'
import { eventStarts, TICKS_PER_QUARTER } from '../ticks.ts'
import { barAt, type Bar } from './bars.ts'
import type { MidiPedal } from './read.ts'

// Notes are moved to a thirty-second at the nearest, and a foot is no more
// exact than that.
const NEAR = TICKS_PER_QUARTER / 16

// The pedal is written under a piano's lower staff, on its first voice.
export function writePedals(
  score: Score,
  part: number,
  pedals: MidiPedal[],
  bars: Bar[],
  reporter: Reporter,
): Score {
  if (pedals.length === 0) return score
  return produce(score, (draft) => {
    const lower = draft.parts[part]?.staves.at(-1)
    const events: { event: Event; start: number }[] = (
      lower?.measures ?? []
    ).flatMap((measure, index) => {
      const [voice] = measure.voices
      if (!voice) return []
      const starts = eventStarts(voice)
      return voice.events.map((event, place) => ({
        event,
        start: (bars[index]?.start ?? 0) + (starts[place] ?? 0),
      }))
    })
    let lastEnd = -1
    for (const { down, up } of pedals) {
      const from = events.findIndex(({ start }) => start >= down - NEAR)
      const to = events.findLastIndex(({ start }) => start < up - NEAR)
      const first = events[from]?.event
      const last = events[to]?.event
      if (!first || !last || to < from || from <= lastEnd) {
        reporter.dropped(
          'Pedal marks too short to write on a note',
          barAt(bars, down),
        )
        continue
      }
      first.pedalStart = true
      last.pedalEnd = true
      lastEnd = to
    }
  })
}
