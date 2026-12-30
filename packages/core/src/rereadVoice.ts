// A voice of a measure read again with some of its time played faster: each
// group of six sixteenths, or of three eighths, that was read as plain notes
// and is one beat.

import { fillerRests, unprinted } from './fill.ts'
import {
  hasMarks,
  type Event,
  type TimeSignature,
  type Tuplet,
  type Voice,
} from './model.ts'
import { beatOf, durationTicks, eventStarts } from './ticks.ts'

const SIX: Tuplet = { actual: 6, normal: 4 }
const THREE: Tuplet = { actual: 3, normal: 2 }

// A group is as long as a beat and a half in plain notes, and lasts a beat.
export function plainLength(beat: number): number {
  return (beat * 3) / 2
}

// Where each moment of a measure goes once the groups that start at these
// ticks, earliest first, last a beat each.
export function movedBy(
  groups: number[],
  beat: number,
): (tick: number) => number {
  const plain = plainLength(beat)
  return (tick) => {
    const before = groups.filter((from) => from + plain <= tick).length
    const inside = groups.find((from) => from < tick && tick < from + plain)
    const moved = tick - (before * beat) / 2
    return inside === undefined ? moved : moved - (tick - inside) / 3
  }
}

type Placed = { event: Event; start: number; end: number }

export type Reread = {
  // The ticks at which the groups start, earliest first, and those of them
  // that are notes of this voice.
  groups: number[]
  own: (group: number) => boolean
  isFirstVoice: boolean
  // How long the measure is to be.
  length: number
  time: TimeSignature
}

// The events of a voice once the groups last a beat each, or undefined when
// they do not fit. Its own groups are played as sixes and threes. A note
// beside a group in another voice keeps its length, and where there is no room
// for it nothing says how it is played. An import fills the time a voice leaves
// empty with rests, so those over a group are written anew. The end of a first
// voice has to come out even as it is.
export function rereadVoice(
  voice: Voice,
  { groups, own, isFirstVoice, length, time }: Reread,
): Event[] | undefined {
  const beat = durationTicks(beatOf(time))
  const plain = plainLength(beat)
  const moved = movedBy(groups, beat)
  const starts = eventStarts(voice)
  const placed = voice.events.map((event, index): Placed => ({
    event,
    start: starts[index] ?? 0,
    end: starts[index + 1] ?? 0,
  }))
  const isGap = ({ event }: Placed) =>
    event.notes.length === 0 &&
    !hasMarks(event) &&
    (isFirstVoice || event.hidden === true)
  const kept = placed.filter((one) => !isGap(one))
  const faster = new Map<number, Tuplet>()
  for (const group of groups) {
    const inGroup = kept.filter(
      ({ start }) => group <= start && start < group + plain,
    )
    if (!own(group)) {
      const fits = inGroup.every(({ start, end }) => {
        const next = kept.find((other) => other.start >= end)
        const room = next ? moved(next.start) : length
        return moved(start) + end - start <= room
      })
      if (!fits) return undefined
      continue
    }
    // One note as long as the group says that the group is plain: a beat has a
    // note of its own.
    const isWritable = inGroup.every(
      ({ event, start, end }) =>
        !event.duration.tuplet && end <= group + plain && end - start < plain,
    )
    if (!isWritable) return undefined
    const hasShort = inGroup.some(({ start, end }) => end - start < beat / 2)
    faster.set(group, hasShort ? SIX : THREE)
  }
  const tupletAt = (tick: number) => {
    const group = groups.find((from) => from <= tick && tick < from + plain)
    return group === undefined ? undefined : faster.get(group)
  }
  const written = kept.map(({ event, start }): Placed => {
    const tuplet = tupletAt(start)
    const duration = tuplet
      ? { ...event.duration, tuplet: { ...tuplet } }
      : event.duration
    const from = moved(start)
    return {
      event: tuplet ? { ...event, duration } : event,
      start: from,
      end: from + durationTicks(duration),
    }
  })
  // A rest away from every group stays as it is printed.
  const rests = placed.filter(isGap).flatMap((one): Placed[] => {
    const isApart = groups.every(
      (from) => one.end <= from || from + plain <= one.start,
    )
    const start = moved(one.start)
    const end = start + one.end - one.start
    const isFree = written.every(
      (other) => end <= other.start || other.end <= start,
    )
    return isApart && isFree ? [{ event: one.event, start, end }] : []
  })
  const last = placed.at(-1)
  const endsEven =
    last !== undefined &&
    [moved(last.end), moved(last.start) + last.end - last.start].includes(
      length,
    )
  if (isFirstVoice && !endsEven) return undefined
  return withoutGaps(
    [...written, ...rests].toSorted((a, b) => a.start - b.start),
    {
      isFirstVoice,
      length,
      time,
      groups: [...faster].map(([group, tuplet]) => ({
        from: moved(group),
        to: moved(group) + beat,
        tuplet,
      })),
    },
  )
}

// Events one after another, with rests for the time between them: to the end
// of the measure in a first voice, and to the end of its last group in one
// after it. Undefined where two overlap or no rests fit between them.
function withoutGaps(
  placed: Placed[],
  line: {
    isFirstVoice: boolean
    length: number
    time: TimeSignature
    groups: { from: number; to: number; tuplet: Tuplet }[]
  },
): Event[] | undefined {
  const { isFirstVoice, length, time, groups } = line
  const events: Event[] = []
  let tick = 0
  // Whether the time up to a tick could be filled.
  const fillTo = (end: number): boolean => {
    while (tick < end) {
      const group = groups.find(({ from, to }) => from <= tick && tick < to)
      const next = groups.find(({ from }) => from > tick)
      const until = Math.min(end, group?.to ?? next?.from ?? end)
      const gap = fillerRests(tick, until - tick, time, group?.tuplet)
      if (gap.remainder > 0) return false
      events.push(...(isFirstVoice ? gap.rests : gap.rests.map(unprinted)))
      tick = until
    }
    return true
  }
  for (const { event, start, end } of placed) {
    if (!Number.isInteger(start) || start < tick || !fillTo(start)) {
      return undefined
    }
    events.push(event)
    tick = end
  }
  const last = groups.find(({ from, to }) => from < tick && tick < to)
  if (tick > length || !fillTo(isFirstVoice ? length : (last?.to ?? tick))) {
    return undefined
  }
  return events
}
