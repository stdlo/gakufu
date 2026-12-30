// What a voice's empty time is filled with: rests, printed or not.

import type {
  Duration,
  Event,
  StaffMeasure,
  TimeSignature,
  Tuplet,
} from './model.ts'
import {
  durationTicks,
  isSameLength,
  measureTicks,
  splitRest,
  splitSpan,
  tupletGroups,
  voiceTicks,
} from './ticks.ts'

export function rest(duration: Duration): Event {
  return { duration, notes: [] }
}

// An event with a length given to it. A slash that is given another than it
// has is on a written rhythm, and no longer on a beat.
export function lasting(event: Event, duration: Duration): Event {
  const isOffBeat = event.slash && !isSameLength(event.duration, duration)
  return { ...event, duration, ...(isOffBeat && { slash: 'rhythm' }) }
}

// The rests that fill a span of a measure in this time.
export function restsFor(
  start: number,
  length: number,
  time: TimeSignature,
): Event[] {
  return splitRest(start, length, time).durations.map(rest)
}

// Rests for time a voice leaves empty: plain ones, or where those don't
// fit, ones of the tuplet beside it.
export function gapRests(
  start: number,
  length: number,
  time: TimeSignature,
  tuplet: Tuplet | undefined,
): Event[] {
  const plain = fillerRests(start, length, time, undefined)
  return plain.remainder === 0
    ? plain.rests
    : fillerRests(start, length, time, tuplet).rests
}

// The rests that a tuplet at the end of a voice still needs to be whole.
export function restsToWholeTuplet(
  events: Event[],
  time: TimeSignature,
): Event[] {
  const group = tupletGroups(events).at(-1)
  if (!group || group.complete || group.to < events.length) return []
  const inGroup = events.slice(group.from)
  const shortest = Math.min(
    ...inGroup.map(({ duration }) =>
      durationTicks({ base: duration.base, dots: 0 }),
    ),
  )
  const whole = shortest * group.tuplet.normal
  const { rests } = fillerRests(
    0,
    whole - (voiceTicks({ events: inGroup }) % whole),
    time,
    group.tuplet,
  )
  return rests
}

// A voice's events as the first voice of a measure has them: every rest
// printed, and rests to the barline after the last of them.
export function asFirstVoice(
  events: Event[],
  bar: number,
  time: TimeSignature,
): Event[] {
  const shown = events.map(printed)
  const whole = [...shown, ...restsToWholeTuplet(shown, time)]
  const end = voiceTicks({ events: whole })
  return [...whole, ...restsFor(end, Math.max(0, bar - end), time)]
}

// A voice after the first as it is kept: it ends with its last note or
// printed rest, or with the tuplet that is in, and is gone with none.
export function endedVoice(events: Event[]): Event[] {
  const end = events.findLastIndex((event) => !event.hidden) + 1
  const group = tupletGroups(events).find(
    ({ from, to }) => from < end && end < to,
  )
  return events.slice(0, group?.to ?? end)
}

// Events as a second voice has them that sounds only now and then: its rests
// are time left empty, and are not printed.
export function asSecondVoice(events: Event[]): Event[] {
  return endedVoice(
    events.map((event) => (event.notes.length > 0 ? event : unprinted(event))),
  )
}

export function emptyStaffMeasure(
  clef: StaffMeasure['clef'],
  time: TimeSignature,
): StaffMeasure {
  return { clef, voices: [{ events: restsFor(0, measureTicks(time), time) }] }
}

// Rests for what is left of a shortened event. Inside a tuplet they are
// rests of that tuplet, so the group still adds up.
export function fillerRests(
  start: number,
  length: number,
  time: TimeSignature,
  tuplet: Tuplet | undefined,
): { rests: Event[]; remainder: number } {
  if (tuplet) {
    const unscaled = (length * tuplet.actual) / tuplet.normal
    const split = splitSpan(0, unscaled)
    if (Number.isInteger(unscaled) && split.remainder === 0) {
      return {
        rests: split.durations.map((duration) =>
          rest({ ...duration, tuplet: { ...tuplet } }),
        ),
        remainder: 0,
      }
    }
  }
  const split = splitRest(start, length, time)
  return { rests: split.durations.map(rest), remainder: split.remainder }
}

// An event as the first voice has it: printed.
export function printed(event: Event): Event {
  const { hidden: _, ...shown } = event
  return shown
}

// A rest that is not printed, which carries nothing.
export function unprinted({ duration }: Event): Event {
  return { duration, notes: [], hidden: true }
}
