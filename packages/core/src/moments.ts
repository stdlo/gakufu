// What a voice has at a moment and not on a note: a chord's name, a syllable,
// a dynamic, words, a fermata over a rest, and the ends of slurs, hairpins, and
// pedals. It stays when other events are written over the one it stood on: it
// goes on the new event at its moment, or on the one that sounds there where
// none begins. What says how the old note was played, as its fingers and its
// staccato do, goes with that note.

import { produce } from 'immer'
import { rest } from './fill.ts'
import { LONGEST_TEXT } from './fileValues.ts'
import { joinLyrics } from './lyricText.ts'
import {
  copyMark,
  EVENT_MARKS,
  keepPieceMarks,
  type MarkName,
} from './markTable.ts'
import {
  eventAt,
  isRest,
  measureMetaAt,
  partAt,
  SPANS,
  voiceAt,
  type Event,
  type Lyric,
  type Score,
  type SpanFields,
  type TimeSignature,
  type VoiceRef,
} from './model.ts'
import {
  eventsOf,
  repairVoice,
  spansAmong,
  type Placed,
  type Span,
} from './repair.ts'
import { heldSyllables, sungIn, type VoiceEvent } from './sungPlaces.ts'
import { splitRest } from './ticks.ts'

type Moment = { measure: number; tick: number }

function isEarlier(a: Moment, b: Moment): boolean {
  return a.measure < b.measure || (a.measure === b.measure && a.tick < b.tick)
}

function startOf({ ref, start }: Placed): Moment {
  return { measure: ref.measure, tick: start }
}

function endOf({ ref, end }: Placed): Moment {
  return { measure: ref.measure, tick: end }
}

// Which of a voice's events sounds at a moment.
function indexAt(events: Placed[], moment: Moment): number {
  return events.findLastIndex((placed) => !isEarlier(moment, startOf(placed)))
}

// Whether an event has something at its moment that a rest can have too. A
// slur joins notes.
function standsOnRest(event: Event): boolean {
  const { chordSymbol, dynamic, words, lyrics, fermata } = event
  return (
    [chordSymbol, dynamic, words, lyrics].some((mark) => mark !== undefined) ||
    (fermata === true && isRest(event)) ||
    SPANS.some(
      ({ start, end }) =>
        start !== 'slurStart' && Boolean(event[start] || event[end]),
    )
  )
}

// The events of a voice that had something at their moment that a rest can have
// too, and are no longer there.
function replacedIn(before: Placed[], after: Placed[]): Placed[] {
  const keyOf = ({ ref, start }: Placed) => `${ref.measure}:${start}`
  const now = new Map(after.map((placed) => [keyOf(placed), placed.event]))
  return before.filter(
    (placed) =>
      standsOnRest(placed.event) && now.get(keyOf(placed)) !== placed.event,
  )
}

// A rest cut at each of these ticks of its measure, so that what stands there
// stays on its beat. One of a tuplet is left whole.
function cutRest(
  { event, start, end }: Placed,
  ticks: number[],
  time: TimeSignature,
): Event[] {
  const cuts = ticks.filter((tick) => tick > start && tick < end)
  if (cuts.length === 0 || !isRest(event) || event.duration.tuplet) {
    return [event]
  }
  const edges = [start, ...cuts, end]
  const parts = edges.slice(1).map((to, index) => {
    const from = edges[index] ?? start
    return splitRest(from, to - from, time)
  })
  if (parts.some(({ remainder }) => remainder > 0)) return [event]
  const durations = parts.flatMap((part) => part.durations)
  return durations.map((duration, index) => {
    const piece = rest(duration)
    if (event.hidden) piece.hidden = true
    keepPieceMarks(event, piece, index === 0, index === durations.length - 1)
    return piece
  })
}

// The score with the rests of a voice cut wherever one of these events stood
// during them.
function withRestsCut(score: Score, at: VoiceRef, moments: Placed[]): Score {
  const measures = Map.groupBy(moments, ({ ref }) => ref.measure)
  const events = eventsOf(score, at)
  return produce(score, (draft) => {
    for (const [measure, there] of measures) {
      const { time } = measureMetaAt(score, measure)
      const ticks = there.map(({ start }) => start)
      voiceAt(draft, { ...at, measure }).events = events
        .filter(({ ref }) => ref.measure === measure)
        .flatMap((placed) => cutRest(placed, ticks, time))
    }
  })
}

// Whether an event that was written brought another syllable of a verse than
// the one that stood at its start. Nothing that was there is sung after it.
function singsAnew(
  written: Event,
  atStart: Event | undefined,
  verse: number,
): boolean {
  const [own, old] = [written, atStart].map((event) =>
    event?.lyrics?.find((lyric) => lyric.verse === verse),
  )
  return own !== undefined && old !== undefined && own.text !== old.text
}

// A written event with what stood at its start and while it sounds, earliest
// first. Its own marks stay, and of two that can't both stand the first does.
// Syllables of one verse are sung one after the other.
// `joined` has for each syllable made of several the last of them.
function withMoments(
  { event: written, start }: Placed,
  moments: Placed[],
  joined: Map<Lyric, Lyric>,
): { event: Event; removed: MarkName[] } {
  const event = { ...written }
  const removed: MarkName[] = []
  // Time that is not printed carries nothing.
  delete event.hidden
  const lyrics = new Map(event.lyrics?.map((lyric) => [lyric.verse, lyric]))
  const atStart = moments.find((moment) => moment.start === start)?.event
  for (const { event: from, start: tick } of moments) {
    if (from.chordSymbol !== undefined) {
      event.chordSymbol ??= from.chordSymbol
      if (event.chordSymbol !== from.chordSymbol) removed.push('chord symbol')
    }
    if (from.dynamic !== undefined) {
      event.dynamic ??= from.dynamic
      if (event.dynamic !== from.dynamic) removed.push('dynamic')
    }
    if (from.words !== undefined && event.words === undefined) {
      event.words = from.words
      if (from.wordsBelow) event.wordsBelow = true
    }
    if (from.words !== undefined && event.words !== from.words) {
      removed.push('words')
    }
    if (from.fermata && isRest(from) && !event.fermata) {
      event.fermata = true
      if (from.fermataSide) event.fermataSide = from.fermataSide
    }
    for (const lyric of from.lyrics ?? []) {
      const { verse, heldOver } = lyric
      const before = lyrics.get(verse)
      if (!before) lyrics.set(verse, lyric)
      else if (singsAnew(written, atStart, verse)) {
        removed.push('lyric')
      } else if (tick > start) {
        const both = joinLyrics(before, lyric)
        if (both.text.length > LONGEST_TEXT.lyric) {
          removed.push('lyric')
          continue
        }
        const sung = { verse, ...both, ...(heldOver && { heldOver }) }
        lyrics.set(verse, sung)
        joined.set(sung, lyric)
      }
    }
  }
  if (lyrics.size > 0) {
    event.lyrics = [...lyrics.values()].toSorted((a, b) => a.verse - b.verse)
  }
  return { event, removed }
}

// A slur, a hairpin, or a pedal with its ends on the events that are there now,
// or nothing where they no longer span any. An end of a slur that would be on a
// rest goes in to the nearest note.
function spanNow(
  events: Placed[],
  { from, to }: Span,
  { start }: SpanFields,
): Span | undefined {
  const first = indexAt(events, startOf(from))
  // A slur reaches to the start of its last note, and the others to the end.
  const last =
    start === 'slurStart'
      ? indexAt(events, startOf(to))
      : events.findLastIndex((one) => isEarlier(startOf(one), endOf(to)))
  const over = events.slice(first, last + 1)
  if (start !== 'slurStart') {
    const [begins, ends] = [over[0], over.at(-1)]
    return begins && ends && { from: begins, to: ends }
  }
  const sounding = over.filter(({ event }) => !isRest(event))
  const [begins, ends] = [sounding[0], sounding.at(-1)]
  return begins && ends && begins !== ends
    ? { from: begins, to: ends }
    : undefined
}

function isSameEvent({ ref: one }: Placed, { ref: other }: Placed): boolean {
  return one.measure === other.measure && one.event === other.event
}

// The score with the slurs, hairpins, and pedals that ran into these measures
// or from them, and the names of those that could not stay.
function withSpans(
  before: Score,
  after: Score,
  at: VoiceRef,
  last: number,
): { score: Score; removed: MarkName[] } {
  const had = eventsOf(before, at)
  const events = eventsOf(after, at)
  const spans = SPANS.flatMap((fields) =>
    spansAmong(had, fields)
      .filter(
        ({ from, to }) =>
          from.ref.measure <= last && to.ref.measure >= at.measure,
      )
      .map((span) => ({ fields, span, now: spanNow(events, span, fields) })),
  )
  if (spans.length === 0) return { score: after, removed: [] }
  const places = new Map(events.map(({ event, ref }) => [event, ref]))
  // Without them, what was written is rid of each end that came without its
  // other one, which would take one of theirs for it.
  const bare = produce(after, (draft) => {
    for (const { fields, span } of spans) {
      for (const [{ event }, field] of [
        [span.from, fields.start],
        [span.to, fields.end],
      ] as const) {
        const there = places.get(event)
        if (there) delete eventAt(draft, there)[field]
      }
    }
  })
  const score = produce(
    repairVoice(bare, at, () => false),
    (draft) => {
      for (const { fields, span, now } of spans) {
        if (!now) continue
        const [begins, ends] = [now.from, now.to].map(({ ref }) =>
          eventAt(draft, ref),
        )
        if (!begins || !ends) continue
        // Time that is not printed carries nothing.
        delete begins.hidden
        delete ends.hidden
        if (begins[fields.start] === undefined) {
          copyMark(span.from.event, begins, fields.start)
        }
        ends[fields.end] = true
      }
    },
  )
  const has = eventsOf(score, at)
  const removed = spans.flatMap(({ fields, span, now }) => {
    const isThere = spansAmong(has, fields).some(
      ({ from, to }) =>
        now !== undefined &&
        from.event[fields.start] === span.from.event[fields.start] &&
        isSameEvent(from, now.from) &&
        isSameEvent(to, now.to),
    )
    return isThere ? [] : (EVENT_MARKS[fields.start].counted ?? [])
  })
  return { score, removed }
}

// The events of a voice by where each is in it.
function byPlace(events: Placed[]): (place: VoiceEvent) => Placed | undefined {
  const keyOf = ({ measure, event }: VoiceEvent) => `${measure}:${event}`
  const places = new Map(events.map((placed) => [keyOf(placed.ref), placed]))
  return (place) => places.get(keyOf(place))
}

// The score with each syllable that was held into these measures, or from
// them, held to the moment it was, over as many notes as there are now on the
// way.
function heldAsLong(
  before: Score,
  after: Score,
  at: VoiceRef,
  last: number,
  joined: Map<Lyric, Lyric>,
): Score {
  const measuresOf = (score: Score) =>
    partAt(score, at.part).staves[at.staff]?.measures ?? []
  const held = heldSyllables(measuresOf(before), at.voice).filter(
    ({ from, over, to }) =>
      over.length > 0 && from.measure <= last && to.measure >= at.measure,
  )
  if (held.length === 0) return after
  const had = byPlace(eventsOf(before, at))
  const events = eventsOf(after, at)
  const has = byPlace(events)
  const sung = sungIn(measuresOf(after), at.voice).flatMap(
    (place) => has(place) ?? [],
  )
  return produce(after, (draft) => {
    for (const { lyric, from, over, to } of held) {
      const [first, end] = [had(from), had(to)]
      const start = first && events[indexAt(events, startOf(first))]
      if (!start || !end) continue
      const index = (start.event.lyrics ?? []).findIndex(
        (one) => one === lyric || joined.get(one) === lyric,
      )
      const syllable = eventAt(draft, start.ref).lyrics?.[index]
      const count = sung.filter(
        (placed) =>
          isEarlier(startOf(start), startOf(placed)) &&
          isEarlier(startOf(placed), endOf(end)),
      ).length
      if (!syllable || count === over.length) continue
      if (count > 0) syllable.heldOver = count
      else delete syllable.heldOver
    }
  })
}

// The score after events were written into a voice, from the measure of `at` to
// the `last`, with what stood at the moments of those they replaced, and what
// of that had no place left.
export function keepMoments(
  before: Score,
  written: Score,
  at: VoiceRef,
  last: number,
): { score: Score; removed: MarkName[] } {
  const isWritten = ({ ref }: Placed) =>
    ref.measure >= at.measure && ref.measure <= last
  const moments = replacedIn(
    eventsOf(before, at).filter(isWritten),
    eventsOf(written, at).filter(isWritten),
  )
  const cut = withRestsCut(written, at, moments)
  const events = eventsOf(cut, at)
  const removed: MarkName[] = []
  const joined = new Map<Lyric, Lyric>()
  const marked = produce(cut, (draft) => {
    const landed = Map.groupBy(moments, (from) =>
      indexAt(events, startOf(from)),
    )
    for (const [index, there] of landed) {
      const onto = events[index]
      if (!onto) continue
      const { event, removed: gone } = withMoments(onto, there, joined)
      voiceAt(draft, onto.ref).events[onto.ref.event] = event
      removed.push(...gone)
    }
  })
  const spanned = withSpans(before, marked, at, last)
  return {
    score: heldAsLong(before, spanned.score, at, last, joined),
    removed: [...removed, ...spanned.removed],
  }
}
