// Writing events into a voice, the way notes are typed: what is written
// takes the place of whatever was there for as long as it lasts, the rest
// of a shortened event becomes rests, and an event that runs past a
// barline carries on in the next measure, tied.

import { produce, type Draft } from 'immer'
import {
  measureMetaAt,
  staffMeasureAt,
  unfingered,
  type Duration,
  type Event,
  type MeasureRef,
  type Score,
  type StaffMeasure,
  type TimeSignature,
  type Tuplet,
  type Voice,
  type VoiceRef,
} from './model.ts'
import { repairVoice } from './repair.ts'
import {
  durationTicks,
  eventStarts,
  measureTicks,
  splitNote,
  splitRest,
  splitSpan,
  tupletGroups,
  voiceTicks,
} from './ticks.ts'

// Where the next event will be written: a tick in one voice of one
// measure. The tick is where an event of that voice starts, or at or
// past the voice's end.
export type Cursor = VoiceRef & { tick: number }

export const MAX_VOICES = 2

// Thrown when what is asked can't be written without moving the notes
// after it: a length that doesn't fit the tuplet it lands in, or a
// tuplet that would cross a barline. The score is left as it was.
export class WriteRefused extends Error {}

export function rest(duration: Duration): Event {
  return { duration, notes: [] }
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

export function emptyStaffMeasure(
  clef: StaffMeasure['clef'],
  time: TimeSignature,
): StaffMeasure {
  return { clef, voices: [{ events: restsFor(0, measureTicks(time), time) }] }
}

// Adds a measure at the end that carries on the last one's time, key,
// and clefs.
export function appendMeasure(draft: Draft<Score>): void {
  const last = measureMetaAt(draft, draft.measures.length - 1)
  draft.measures.push({ time: { ...last.time }, key: { ...last.key } })
  for (const part of draft.parts) {
    for (const staff of part.staves) {
      const clef = staff.measures[staff.measures.length - 1]?.clef ?? 'treble'
      staff.measures.push(emptyStaffMeasure(clef, last.time))
    }
  }
}

function voiceFor(draft: Draft<Score>, ref: VoiceRef): Draft<Voice> {
  if (ref.voice < 0 || ref.voice >= MAX_VOICES) {
    throw new RangeError(`A staff has voices 0 to ${MAX_VOICES - 1}`)
  }
  const measure = staffMeasureAt(draft, ref)
  while (measure.voices.length <= ref.voice) measure.voices.push({ events: [] })
  const voice = measure.voices[ref.voice]
  if (!voice) throw new RangeError(`No voice ${ref.voice}`)
  return voice
}

// The one tuplet every one of these events is in, if there is one.
function sharedTuplet(events: Event[]): Tuplet | undefined {
  const first = events[0]?.duration.tuplet
  if (!first) return undefined
  const shared = events.every(
    (event) =>
      event.duration.tuplet?.actual === first.actual &&
      event.duration.tuplet.normal === first.normal,
  )
  return shared ? first : undefined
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

// A rest that carries nothing and is in no tuplet.
function isPlainRest(event: Event): boolean {
  const { duration, notes, ...marks } = event
  return (
    notes.length === 0 && !duration.tuplet && Object.keys(marks).length === 0
  )
}

// Puts events into a voice from a tick on, in place of what was there.
// The tick is the start of an event, inside a rest, or at or past the
// voice's end. Every event after what is replaced keeps its place. Time
// between the end of a voice that stopped before its barline and the tick
// was not printed, and is not now.
function overwrite(
  voice: Draft<Voice>,
  tick: number,
  length: number,
  events: Event[],
  time: TimeSignature,
  isLaterVoice: boolean,
): void {
  const starts = eventStarts(voice)
  const startOf = (index: number) => starts[index] ?? 0
  const end = startOf(voice.events.length)
  if (tick >= end) {
    const gap = splitRest(end, tick - end, time)
    if (gap.remainder > 0) {
      throw new WriteRefused('The voice ends inside a tuplet')
    }
    const between = gap.durations.map(rest)
    voice.events.push(
      ...(end > 0 && isLaterVoice ? between.map(unprinted) : between),
      ...events,
    )
    return
  }
  // The event the tick is in, and rests for the part of it before the
  // tick when the tick is not at its start.
  const first = starts.findLastIndex((start) => start <= tick)
  const head = splitRest(startOf(first), tick - startOf(first), time)
  const isRest = voice.events[first]?.notes.length === 0
  if (tick > startOf(first) && (!isRest || head.remainder > 0)) {
    throw new RangeError(`Tick ${tick} is inside a note of the voice`)
  }
  let after = first
  while (startOf(after) < tick + length && after < voice.events.length) {
    after += 1
  }
  const removed = voice.events.slice(first, after)
  const tuplet = sharedTuplet([...events, ...removed])
  // Rests to the end of the voice are only what is still empty, and are
  // written anew from where the events now end.
  if (!tuplet && voice.events.slice(after).every(isPlainRest)) {
    after = voice.events.length
  }
  // When what is left can't be written as rests (the cut fell inside a
  // tuplet), take in the events that follow until it can: that dissolves
  // the tuplet group.
  const leftover = () => startOf(after) - (tick + length)
  let filler = fillerRests(tick + length, leftover(), time, tuplet)
  while (filler.remainder > 0 && after < voice.events.length) {
    after += 1
    filler = fillerRests(tick + length, leftover(), time, undefined)
  }
  if (filler.remainder > 0) {
    throw new WriteRefused('The length does not fit the tuplet it lands in')
  }
  // What is left of time that was not printed is not printed either.
  const wasHidden = voice.events
    .slice(first, after)
    .every((event) => event.hidden)
  const left = (rests: Event[]) => (wasHidden ? rests.map(unprinted) : rests)
  voice.events.splice(
    first,
    after - first,
    ...left(head.durations.map(rest)),
    ...events,
    ...left(filler.rests),
  )
}

// One event cut into the note values that fill a span, tied together.
// What marks the event's start stays on its first piece, and what marks
// its end on its last. A note is fingered where it is struck, on the first
// piece, and held where it ends, so a fermata goes on the last. A hairpin
// and a pedal start with the first piece and end with the last.
export function tiedPieces(
  event: Event,
  durations: Duration[],
  isStart: boolean,
  isEnd: boolean,
): Event[] {
  return durations.map((duration, index) => {
    const first = isStart && index === 0
    const last = isEnd && index === durations.length - 1
    const piece: Event = {
      duration,
      notes: event.notes.map((note) => {
        const held = first ? { ...note } : unfingered(note)
        return last ? held : { ...held, tieToNext: true }
      }),
    }
    if (event.hidden) piece.hidden = true
    if (first) {
      if (event.articulations) piece.articulations = [...event.articulations]
      if (event.dynamic) piece.dynamic = event.dynamic
      if (event.chordSymbol) piece.chordSymbol = event.chordSymbol
      if (event.lyrics) piece.lyrics = event.lyrics.map((l) => ({ ...l }))
      if (event.slurStart) piece.slurStart = true
      if (event.hairpinStart) piece.hairpinStart = event.hairpinStart
      if (event.pedalStart) piece.pedalStart = true
    }
    if (last && event.slurEnd) piece.slurEnd = true
    if (last && event.hairpinEnd) piece.hairpinEnd = true
    if (last && event.pedalEnd) piece.pedalEnd = true
    if (last && event.fermata) {
      piece.fermata = true
      if (event.fermataSide) piece.fermataSide = event.fermataSide
    }
    return piece
  })
}

// How long a measure of a staff is for what is written in it: what its time
// signature says, or for a pickup, as long as the longest voice of its
// staff already is.
export function barTicks(score: Score, ref: MeasureRef): number {
  const meta = measureMetaAt(score, ref.measure)
  const whole = measureTicks(meta.time)
  if (!meta.pickup) return whole
  const longest = Math.max(
    ...staffMeasureAt(score, ref).voices.map(
      (voice) => eventStarts(voice).at(-1) ?? 0,
    ),
  )
  return longest > 0 ? longest : whole
}

// A voice that had nothing gets rests after what was written, to the end
// of its bar, so a second voice is whole from its first note.
function fillNewVoice(
  voice: Draft<Voice>,
  bar: number,
  time: TimeSignature,
): void {
  const end = eventStarts(voice).at(-1) ?? 0
  voice.events.push(...restsFor(end, Math.max(0, bar - end), time))
}

// A cursor at or past the end of its measure moves to the start of the
// next one. At the end of the score it stays, unless `extend` adds a
// measure for it to move into.
function settle(draft: Draft<Score>, cursor: Cursor, extend: boolean): Cursor {
  const whole = barTicks(draft, cursor)
  const voiceEnd = eventStarts(voiceFor(draft, cursor)).at(-1) ?? 0
  // Inside an over-full voice the cursor is past the barline and stays.
  if (cursor.tick < whole || cursor.tick < voiceEnd) return cursor
  if (cursor.measure === draft.measures.length - 1) {
    if (!extend) return cursor
    appendMeasure(draft)
  }
  return { ...cursor, measure: cursor.measure + 1, tick: 0 }
}

function writeOne(draft: Draft<Score>, at: Cursor, event: Event): Cursor {
  let remaining = durationTicks(event.duration)
  let cursor = settle(draft, at, true)
  let isStart = true
  while (remaining > 0) {
    const room = barTicks(draft, cursor) - cursor.tick
    const voiceEnd = eventStarts(voiceFor(draft, cursor)).at(-1) ?? 0
    // A voice that already runs past its barline has no barline to cut
    // at: what is written into it stays in one piece.
    const isOverFull = voiceEnd > cursor.tick + room
    const length =
      room > 0 && !isOverFull ? Math.min(remaining, room) : remaining
    const isEnd = length === remaining
    const { time } = measureMetaAt(draft, cursor.measure)
    const splitAs = event.notes.length > 0 ? splitNote : splitRest
    const split = splitAs(cursor.tick, length, time)
    if (!(isStart && isEnd) && split.remainder > 0) {
      throw new WriteRefused('The length cannot be cut at the barline')
    }
    const voice = voiceFor(draft, cursor)
    const isNewVoice = voice.events.length === 0
    overwrite(
      voice,
      cursor.tick,
      length,
      tiedPieces(
        event,
        isStart && isEnd ? [event.duration] : split.durations,
        isStart,
        isEnd,
      ),
      time,
      cursor.voice > 0,
    )
    if (isNewVoice) fillNewVoice(voice, barTicks(draft, cursor), time)
    remaining -= length
    isStart = false
    cursor = settle(
      draft,
      { ...cursor, tick: cursor.tick + length },
      remaining > 0,
    )
  }
  return cursor
}

// A run of tuplet events goes in as one piece and is never cut at a
// barline: only the whole group ends on a tick that rests can follow.
function writeTupletRun(draft: Draft<Score>, at: Cursor, run: Event[]): Cursor {
  const cursor = settle(draft, at, true)
  let length = 0
  for (const event of run) length += durationTicks(event.duration)
  const bar = barTicks(draft, cursor)
  if (cursor.tick < bar && cursor.tick + length > bar) {
    throw new WriteRefused('A tuplet does not cross a barline')
  }
  const voice = voiceFor(draft, cursor)
  const isNewVoice = voice.events.length === 0
  const { time } = measureMetaAt(draft, cursor.measure)
  overwrite(voice, cursor.tick, length, run, time, cursor.voice > 0)
  if (isNewVoice) fillNewVoice(voice, bar, time)
  return settle(draft, { ...cursor, tick: cursor.tick + length }, false)
}

function isBefore(a: Cursor, b: Cursor): boolean {
  return a.measure < b.measure || (a.measure === b.measure && a.tick < b.tick)
}

// An event as the first voice has it: printed.
function printed(event: Event): Event {
  const { hidden: _, ...shown } = event
  return shown
}

// A rest that is not printed, which carries nothing.
export function unprinted({ duration }: Event): Event {
  return { duration, notes: [], hidden: true }
}

// Writes events one after another from the cursor, and returns the score
// with the cursor after the last of them. Throws `WriteRefused`, leaving
// the score as it was, when they can't go in without moving later notes.
// A rest that is not printed is printed when it goes into the first voice,
// whose rests show the beats.
export function writeEvents(
  score: Score,
  at: Cursor,
  given: Event[],
): { score: Score; cursor: Cursor } {
  let cursor = at
  const events = at.voice === 0 ? given.map(printed) : given
  const groups = tupletGroups(events)
  const written = produce(score, (draft) => {
    let index = 0
    while (index < events.length) {
      const event = events[index]
      const group = groups.find((found) => found.from === index)
      if (!event) break
      if (group) {
        cursor = writeTupletRun(draft, cursor, events.slice(index, group.to))
        index = group.to
      } else {
        cursor = writeOne(draft, cursor, event)
        index += 1
      }
    }
    if (at.voice === 0) return
    for (let { measure } = at; measure <= cursor.measure; measure += 1) {
      const voice = staffMeasureAt(draft, { ...at, measure }).voices[at.voice]
      const ended = endedVoice(voice?.events ?? [])
      if (voice && ended.length < voice.events.length) voice.events = ended
    }
  })
  const end = cursor
  const repaired = repairVoice(written, at, ({ ref, start }) => {
    const place = { ...at, measure: ref.measure, tick: start }
    return !isBefore(place, at) && isBefore(place, end)
  })
  return { score: repaired, cursor }
}
