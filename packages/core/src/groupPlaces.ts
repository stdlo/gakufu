// Where in a measure there may be groups with no figure over them. The beams
// of the file show them. One beam can go over two groups or more, but six
// eighths under a beam are also three plain beats. In a voice whose beams the
// file doesn't say, three eighths may as well be one too many, so only a row of
// notes alike that is longer than the whole measure can be groups.

import { isEmpty } from './measures.ts'
import {
  measureMetaAt,
  type Beam,
  type Event,
  type Part,
  type Score,
  type Voice,
} from './model.ts'
import { plainLength } from './rereadVoice.ts'
import {
  beatOf,
  durationTicks,
  eventStarts,
  measureTicks,
  TICKS_PER_QUARTER,
  voiceTicks,
} from './ticks.ts'

export type Kind = 'six' | 'three'

// Where there may be groups, this many one after another, and whether that is
// sure of its notes, as it is where the group has a beam to itself. Others may
// be plain beats in a time signature that was read wrong.
export type Place = {
  from: number
  count: number
  kind: Kind
  isSure: boolean
}

// A voice, the staff it is on, and the places where it may have groups.
export type Line = {
  voice: Voice
  staff: number
  isFirstVoice: boolean
  length: number
  places: Place[]
}

// What groups of this length are, when these are their notes: all of one plain
// length, six or three to the group. They are notes that take a beam: of
// longer ones, nothing shows on the page that they are a group.
function kindOf(notes: Event[], length: number): Kind | undefined {
  const lasts = (count: number) =>
    notes.every(
      ({ duration }) =>
        duration.dots === 0 &&
        !duration.tuplet &&
        durationTicks(duration) === length / count,
    )
  if (lasts(6)) return 'six'
  return lasts(3) && length / 3 < TICKS_PER_QUARTER ? 'three' : undefined
}

export function linesOf(
  part: Part,
  measure: number,
  { whole, plain }: { whole: number; plain: number },
): Line[] {
  const lines = part.staves.flatMap((staff, staffIndex) => {
    const held = staff.measures[measure]
    if (!held || isEmpty(held)) return []
    return held.voices.flatMap((voice, index): Line[] =>
      voice.events.length === 0
        ? []
        : [
            {
              voice,
              staff: staffIndex,
              isFirstVoice: index === 0,
              length: voiceTicks(voice),
              places: [],
            },
          ],
    )
  })
  for (const line of lines) {
    if (line.voice.beams) addBeamed(line, lines, plain)
    else addRows(line, whole, plain)
  }
  return lines
}

type Under = { event: Event; start: number; end: number }

// The notes of a line that are under a beam from one tick up to another.
function notesUnder({ voice }: Line, { from, to }: Beam): Under[] {
  const starts = eventStarts(voice)
  return voice.events.flatMap((event, index) => {
    const start = starts[index] ?? 0
    const isUnder = event.notes.length > 0 && from <= start && start < to
    return isUnder ? [{ event, start, end: starts[index + 1] ?? 0 }] : []
  })
}

// The groups that a line's beams show. A beam can go over to another staff,
// whose voice then has it too, with the notes that this one lacks. One whose
// notes were changed since, so that they no longer fill it, shows nothing.
function addBeamed(line: Line, lines: Line[], plain: number) {
  for (const beam of line.voice.beams ?? []) {
    const { from, to } = beam
    const fills = (notes: Under[]) =>
      notes.some(({ start }) => start === from) &&
      Math.max(...notes.map(({ end }) => end)) === to
    const own = notesUnder(line, beam)
    const sharing = lines.filter(({ voice }) =>
      voice.beams?.some((other) => other.from === from && other.to === to),
    )
    const notes = fills(own)
      ? own
      : sharing.flatMap((other) => notesUnder(other, beam))
    const count = (to - from) / plain
    if (!fills(notes) || !Number.isInteger(count)) continue
    const events = notes.map(({ event }) => event)
    const kind = kindOf(events, plain)
    if (kind) line.places.push({ from, count, kind, isSure: count === 1 })
  }
}

// The notes in a row that are all of one length that can be of a group, each
// row as long as it goes on.
function rowsOf(voice: Voice, plain: number): (Under & { kind: Kind })[] {
  const starts = eventStarts(voice)
  const rows: (Under & { kind: Kind })[] = []
  voice.events.forEach((event, index) => {
    const start = starts[index] ?? 0
    const end = starts[index + 1] ?? 0
    const kind = event.notes.length > 0 ? kindOf([event], plain) : undefined
    const row = rows.at(-1)
    if (kind && row?.kind === kind && row.end === start) row.end = end
    else if (kind) rows.push({ event, start, end, kind })
  })
  return rows
}

// The groups there may be in a line whose beams are not known: a row of notes
// that a whole measure has no room for, and that comes out even by sixes or by
// threes.
function addRows({ voice, places }: Line, whole: number, plain: number) {
  for (const { start: from, end, kind } of rowsOf(voice, plain)) {
    const count = (end - from) / plain
    if (end - from <= whole || !Number.isInteger(count)) continue
    places.push({ from, count, kind, isSure: false })
  }
}

// The groups there are at a place, each by the tick it starts at.
export function startsAt({ from, count }: Place, plain: number): number[] {
  return Array.from({ length: count }, (_, index) => from + index * plain)
}

// The only way to pick places with this many groups in all, each on a beat
// once the groups before it last a beat, and none over another.
export function onlyChoice(
  places: Place[],
  count: number,
  beat: number,
): Place[] | undefined {
  type Choice = { ways: number; picked: Place[] }
  const plain = plainLength(beat)
  const inOrder = places.toSorted((a, b) => a.from - b.from)
  const known = new Map<string, Choice>()
  const pick = (index: number, before: number): Choice => {
    const place = inOrder[index]
    if (before === count) return { ways: 1, picked: [] }
    if (!place || before > count) return { ways: 0, picked: [] }
    const key = `${index} ${before}`
    const found = known.get(key)
    if (found) return found
    const without = pick(index + 1, before)
    const isOnBeat = (place.from - (before * beat) / 2) % beat === 0
    const end = place.from + place.count * plain
    const after = inOrder.findIndex(({ from }) => from >= end)
    const taking = isOnBeat
      ? pick(after === -1 ? inOrder.length : after, before + place.count)
      : { ways: 0, picked: [] }
    const result = {
      ways: without.ways + taking.ways,
      picked: taking.ways > 0 ? [place, ...taking.picked] : without.picked,
    }
    known.set(key, result)
    return result
  }
  const { ways, picked } = pick(0, 0)
  return ways === 1 ? picked : undefined
}

// How many groups shorten a line of one length to another, each by half a
// beat.
export function groupsToFit(from: number, to: number, beat: number) {
  const count = (from - to) / (beat / 2)
  return Number.isInteger(count) && count >= 0 ? count : undefined
}

// The places of every line, each once. Where one line has a long beam and
// others have a beam for each group of it, the short ones say it.
export function placesOf(lines: Line[], plain: number): Place[] {
  const all = lines.flatMap(({ places }) => places)
  const short = new Map(
    all.filter(({ count }) => count === 1).map((place) => [place.from, place]),
  )
  const long = new Map(
    all
      .filter((place) =>
        startsAt(place, plain).some((start) => !short.has(start)),
      )
      .map((place) => [`${place.from} ${place.count}`, place]),
  )
  return [...short.values(), ...long.values()]
}

// How many groups a voice has room for, one after another: six sixteenths,
// some of which may be rests, or three eighths, which with a rest are as often
// a beat of 6/8. A beam that goes on over the end of one says it is none, unless
// that beam is groups from end to end.
function mostGroups({ events, beams = [] }: Voice, plain: number): number {
  const isCut = (tick: number) =>
    beams.some(
      ({ from, to }) =>
        from < tick &&
        tick < to &&
        ((tick - from) % plain !== 0 || (to - from) % plain !== 0),
    )
  const notesAt = (index: number): number => {
    const isKind = (kind: Kind, count: number) => {
      const group = events.slice(index, index + count)
      return group.length === count && kindOf(group, plain) === kind
    }
    const hasNote = ({ notes }: Event) => notes.length > 0
    if (isKind('six', 6) && events.slice(index, index + 6).some(hasNote)) {
      return 6
    }
    const isThree = events.slice(index, index + 3).every(hasNote)
    return isThree && isKind('three', 3) ? 3 : 0
  }
  const starts = eventStarts({ events })
  let count = 0
  let index = 0
  while (index < events.length) {
    const start = starts[index] ?? 0
    const isUncut = !isCut(start) && !isCut(start + plain)
    const notes = isUncut ? notesAt(index) : 0
    if (notes > 0) count += 1
    index += Math.max(notes, 1)
  }
  return count
}

// Whether a measure may be too long for groups with no figure, though nothing
// says which notes they are: each voice that is too long has room for as many
// as it would take, or empty time that such a voice left. A dotted note is of
// neither, and says that the beats divide in three.
export function mayHaveUnsaidGroups(score: Score, measure: number): boolean {
  const { time } = measureMetaAt(score, measure)
  const beat = beatOf(time)
  if (beat.dots > 0) return false
  const whole = measureTicks(time)
  const beatTicks = durationTicks(beat)
  const tooLong = score.parts.flatMap(({ staves }) =>
    staves.flatMap((staff) =>
      (staff.measures[measure]?.voices ?? []).filter(
        (voice) => voiceTicks(voice) > whole,
      ),
    ),
  )
  const hasGroups = (voice: Voice) => {
    const wanted = groupsToFit(voiceTicks(voice), whole, beatTicks)
    return (
      wanted !== undefined &&
      mostGroups(voice, plainLength(beatTicks)) >= wanted
    )
  }
  const hasEmptyTime = ({ events }: Voice) =>
    events.some(({ notes }) => notes.length === 0) &&
    events.every(({ notes, duration }) => notes.length === 0 || !duration.dots)
  return (
    tooLong.some(hasGroups) &&
    tooLong.every((voice) => hasGroups(voice) || hasEmptyTime(voice))
  )
}
