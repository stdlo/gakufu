// Puts the pedals of a file, which are down from one time to another, on the
// events of a piano's part. The file's times need not be where a note of any
// one voice starts or ends, and the foot of a player is behind the hands.

import { produce } from 'immer'
import { isRest, type Event, type Score } from './model.ts'
import { eventStarts } from './ticks.ts'

// A pedal in ticks from the start of the score, with the staff and the voice
// the file has it on, if it says.
export type TimedPedal = {
  down: number
  up: number
  staff?: number | undefined
  voice?: number | undefined
}

// A voice of the part all through the score, its printed events with their
// times.
type Line = {
  staff: number
  voice: number
  events: { event: Event; start: number; end: number }[]
  // How many of its events are under the pedals put on it so far.
  used: number
  // How many of its first events no later pedal catches.
  passed: number
}

// This late in a note, as a part of its length, the foot is early for the
// next one.
const EARLY = 1 / 8

// Which events of a voice a pedal would run from and to, and how far that is
// from its own times. The foot that goes down after a note is struck catches
// it, so the pedal starts from the note still sounding then. It ends with the
// event that ends nearest to where it lifts. No pedal comes before one that
// goes down earlier.
function placeOn(
  line: Line,
  { down, up }: TimedPedal,
): { from: number; to: number; off: number } | undefined {
  const { events } = line
  const isPassed = ({ start, end }: Line['events'][number]) =>
    end - (end - start) * EARLY <= down
  let next = events[line.passed]
  while (next && isPassed(next)) {
    line.passed += 1
    next = events[line.passed]
  }
  let from = line.passed
  while (
    next &&
    (isPassed(next) || (isRest(next.event) && next.start < down))
  ) {
    from += 1
    next = events[from]
  }
  const first = events[from]
  if (!first || from < line.used || first.start >= up) return undefined
  let to = from
  const missesBy = (index: number) =>
    Math.abs((events[index]?.end ?? Infinity) - up)
  while (missesBy(to + 1) < missesBy(to)) to += 1
  return { from, to, off: Math.abs(first.start - down) + missesBy(to) }
}

// `starts` are the times the score's measures start at. A piano has one
// pedal, so each goes on the voice of either staff that has notes nearest to
// where it goes down and lifts: of several as near, the one the file has it
// on, and else the lower staff's. `onLost` is told of one with no note.
export function placePedals(
  score: Score,
  part: number,
  pedals: TimedPedal[],
  starts: number[],
  onLost: (pedal: TimedPedal) => void,
): Score {
  if (pedals.length === 0) return score
  return produce(score, (draft) => {
    const lines = (draft.parts[part]?.staves ?? []).flatMap(
      ({ measures }, staff): Line[] => {
        const most = Math.max(...measures.map(({ voices }) => voices.length))
        return Array.from({ length: most }, (_, voice) => ({
          staff,
          voice,
          used: 0,
          passed: 0,
          events: measures.flatMap(({ voices }, measure) => {
            const written = voices[voice] ?? { events: [] }
            const ticks = eventStarts(written)
            const at = (index: number) =>
              (starts[measure] ?? 0) + (ticks[index] ?? 0)
            return written.events
              .map((event, index) => ({
                event,
                start: at(index),
                end: at(index + 1),
              }))
              .filter(({ event }) => !event.hidden)
          }),
        }))
      },
    )
    for (const pedal of pedals.toSorted((a, b) => a.down - b.down)) {
      const isNamed = ({ staff, voice }: Line) =>
        staff === pedal.staff && voice === (pedal.voice ?? 0)
      const [best] = lines
        .toSorted(
          (a, b) =>
            Number(isNamed(b)) - Number(isNamed(a)) ||
            b.staff - a.staff ||
            a.voice - b.voice,
        )
        .flatMap((line) => {
          const place = placeOn(line, pedal)
          return place ? [{ line, ...place }] : []
        })
        .toSorted((a, b) => a.off - b.off)
      const first = best?.line.events[best.from]
      const last = best?.line.events[best.to]
      if (!best || !first || !last) {
        onLost(pedal)
        continue
      }
      first.event.pedalStart = true
      last.event.pedalEnd = true
      best.line.used = best.to + 1
    }
  })
}
