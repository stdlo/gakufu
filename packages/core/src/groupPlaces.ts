// Where in a measure there may be groups with no figure over them. The beams
// of the file show them. One beam can go over two groups or more, but six
// eighths under a beam are also three plain beats. A voice whose beams the
// file doesn't say may have groups wherever sixteenths follow one another by
// sixes, or eighths by threes, with no other of their length beside them.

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

// Where there may be groups, this many one after another, and whether the file
// has them under one beam.
export type Place = {
  from: number
  count: number
  kind: Kind
  isOneBeam: boolean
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

export function linesOf(part: Part, measure: number, plain: number): Line[] {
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
    else addRows(line, plain)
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
    if (kind) line.places.push({ from, count, kind, isOneBeam: true })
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

// The groups there may be in a line whose beams are not known: rows of notes
// that come out even by sixes or by threes.
function addRows({ voice, places }: Line, plain: number) {
  for (const { start: from, end, kind } of rowsOf(voice, plain)) {
    const count = (end - from) / plain
    if (!Number.isInteger(count)) continue
    places.push({ from, count, kind, isOneBeam: false })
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

// Whether a measure may be too long for groups with no figure, though nothing
// says which notes they are: each voice that is too long has as many notes
// alike in a row as it would take, or empty time that such a voice left.
export function mayHaveUnsaidGroups(score: Score, measure: number): boolean {
  const { time } = measureMetaAt(score, measure)
  const beat = beatOf(time)
  if (beat.dots > 0) return false
  const whole = measureTicks(time)
  const plain = plainLength(durationTicks(beat))
  const tooLong = score.parts.flatMap(({ staves }) =>
    staves.flatMap((staff) =>
      (staff.measures[measure]?.voices ?? []).filter(
        (voice) => voiceTicks(voice) > whole,
      ),
    ),
  )
  const hasGroups = (voice: Voice) => {
    const count = rowsOf(voice, plain).reduce(
      (sum, { start, end }) => sum + Math.floor((end - start) / plain),
      0,
    )
    const wanted = groupsToFit(voiceTicks(voice), whole, durationTicks(beat))
    return wanted !== undefined && count >= wanted
  }
  return (
    tooLong.some(hasGroups) &&
    tooLong.every(
      (voice) =>
        hasGroups(voice) ||
        voice.events.some(({ notes }) => notes.length === 0),
    )
  )
}
