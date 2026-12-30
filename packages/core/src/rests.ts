// Taking rests out of what is written: a rest deleted, and notes held
// through the rests after them or cut back to leave one. Each returns a
// new score and says what it could not do, so that whoever asked can be
// told in words.

import { produce, type Draft } from 'immer'
import { joinVoices, type VoicesJoined } from './joinVoices.ts'
import { settled, type MarksRemoved } from './marksRemoved.ts'
import {
  eventAt,
  isRest,
  isTiedOn,
  measureMetaAt,
  staffMeasureAt,
  type Event,
  type EventRef,
  type MeasureRef,
  type Score,
  type TimeSignature,
} from './model.ts'
import { previousEvent } from './navigate.ts'
import {
  DURATION_BASES,
  durationTicks,
  eventStarts,
  splitNote,
  voiceTicks,
} from './ticks.ts'
import {
  asFirstVoice,
  endedVoice,
  lasting,
  rest,
  restsFor,
  unprinted,
} from './fill.ts'
import { barTicks, tiedPieces } from './write.ts'

// The selected events of each voice of each measure, last first, so that
// one made into several moves none still to come.
function byVoice(refs: EventRef[]): { ref: EventRef; events: number[] }[] {
  const groups = Map.groupBy(
    refs,
    ({ part, staff, measure, voice }) => `${part}:${staff}:${measure}:${voice}`,
  )
  return [...groups.values()].flatMap((group) => {
    const [ref] = group
    const events = group.map(({ event }) => event).toSorted((a, b) => b - a)
    return ref ? [{ ref, events }] : []
  })
}

// Whether a voice has anything to play: a note, or a slash.
function isPlayed(events: Event[]): boolean {
  return events.some((event) => !isRest(event))
}

// What ended on a rest that is taken out ends on the note before it. A slur
// that would start and end on that one note goes.
function endOnNote(note: Event, taken: Event): void {
  if (taken.hairpinEnd) note.hairpinEnd = true
  if (taken.pedalEnd) note.pedalEnd = true
  if (!taken.slurEnd) return
  if (note.slurStart) delete note.slurStart
  else note.slurEnd = true
}

function endOnNoteBefore(draft: Draft<Score>, ref: EventRef): void {
  let before = previousEvent(draft, ref)
  while (before && isRest(eventAt(draft, before))) {
    before = previousEvent(draft, before)
  }
  if (before) endOnNote(eventAt(draft, before), eventAt(draft, ref))
}

// Makes the note at `from` last through the rests after it, up to the one
// at `to`. Returns whether it could: a note or a rest of a tuplet keeps its
// length.
function holdThrough(
  events: Event[],
  from: number,
  to: number,
  time: TimeSignature,
): boolean {
  const note = events[from]
  const taken = events.slice(from, to + 1)
  if (!note || taken.some((event) => event.duration.tuplet)) return false
  const start = eventStarts({ events })[from] ?? 0
  const split = splitNote(start, voiceTicks({ events: taken }), time)
  if (split.remainder > 0) return false
  const held: Event = { ...note }
  for (const after of taken.slice(1)) endOnNote(held, after)
  events.splice(
    from,
    taken.length,
    ...tiedPieces(held, split.durations, true, true),
  )
  return true
}

// Why a rest that was to be deleted is still there.
export type RestKept = {
  ref: EventRef
  why:
    | 'starts its measure'
    | 'alone in its measure'
    | 'in a tuplet'
    | 'beside a voice that goes on'
}

export type RestsDeleted = {
  score: Score
  // How many went into the note before them, and how many are not printed
  // now, or were in a voice of nothing but rests that is gone.
  held: number
  unprinted: number
  kept: RestKept[]
  removed: MarksRemoved
}

// Stops printing rests of a voice after the first, which ends with its last
// note or printed rest then. Unprinted time carries nothing.
function unprint(
  draft: Draft<Score>,
  ref: EventRef,
  picked: number[],
  keep: (event: number, why: RestKept['why']) => void,
): void {
  const voice = staffMeasureAt(draft, ref).voices[ref.voice]
  if (!voice) return
  for (const index of picked) {
    const taken = voice.events[index]
    if (!taken) continue
    if (taken.duration.tuplet && isPlayed(voice.events)) {
      keep(index, 'in a tuplet')
      continue
    }
    endOnNoteBefore(draft, { ...ref, event: index })
    voice.events[index] = unprinted(taken)
  }
  voice.events = isPlayed(voice.events) ? endedVoice(voice.events) : []
}

// Deletes rests, as print allows each to go. One of the first voice is
// taken into the note before it in its measure, which lasts through it
// and through any rest between them; one with no note before it there
// stays, since the first voice's rests show where the beats are. One of a
// voice after the first is no longer printed. A voice left with nothing but
// rests is gone: when that is the first, the other voice's notes are the
// staff's first voice from then on. What ended on a rest that goes ends on
// the note before it, and any other mark on it goes too and is counted.
export function deleteRests(score: Score, refs: EventRef[]): RestsDeleted {
  const kept: RestKept[] = []
  const rests = refs.filter((ref) => {
    const { voices } = staffMeasureAt(score, ref)
    const event = voices[ref.voice]?.events[ref.event]
    return event !== undefined && isRest(event)
  })
  const isIdle = (ref: EventRef) => {
    const [first, ...others] = staffMeasureAt(score, ref).voices
    return (
      ref.voice === 0 &&
      !isPlayed(first?.events ?? []) &&
      others.some(({ events }) => isPlayed(events))
    )
  }
  const { score: given, apart } = withoutIdleVoices(score, rests.filter(isIdle))
  const edited = produce(given, (draft) => {
    for (const { ref, events: picked } of byVoice(rests)) {
      const keep = (event: number, why: RestKept['why']) => {
        kept.push({ ref: { ...ref, event }, why })
      }
      if (isIdle(ref)) {
        if (apart.some((left) => isSameMeasure(left, ref))) {
          for (const index of picked) keep(index, 'beside a voice that goes on')
        }
        continue
      }
      if (ref.voice > 0) {
        unprint(draft, ref, picked, keep)
        continue
      }
      const events = staffMeasureAt(draft, ref).voices[0]?.events ?? []
      if (!isPlayed(events)) {
        for (const index of picked) keep(index, 'alone in its measure')
        continue
      }
      const { time } = measureMetaAt(draft, ref.measure)
      for (const index of picked) {
        // One between a note and a rest already taken went with that one.
        const taken = events[index]
        if (!taken || !isRest(taken)) continue
        const from = events.findLastIndex(
          (event, at) => at < index && !isRest(event),
        )
        if (from === -1) keep(index, 'starts its measure')
        else if (!holdThrough(events, from, index, time)) {
          keep(index, 'in a tuplet')
        }
      }
    }
  })
  const isKept = (ref: EventRef) =>
    kept.some(
      (one) =>
        isSameMeasure(one.ref, ref) &&
        one.ref.voice === ref.voice &&
        one.ref.event === ref.event,
    )
  const gone = rests.filter((ref) => !isKept(ref))
  const held = gone.filter((ref) => ref.voice === 0 && !isIdle(ref)).length
  return {
    ...settled(score, edited, rests),
    held,
    unprinted: gone.length - held,
    kept,
  }
}

function isSameMeasure(a: MeasureRef, b: MeasureRef): boolean {
  return a.part === b.part && a.staff === b.staff && a.measure === b.measure
}

// The score with the second voice as the only one in these measures, whose
// first voice has only rests, but for those named in `apart`: there the
// second voice goes on to a measure that keeps two.
function withoutIdleVoices(
  score: Score,
  refs: EventRef[],
): Pick<VoicesJoined, 'score' | 'apart'> {
  if (refs.length === 0) return { score, apart: [] }
  const measures = refs.filter(
    (ref, index) => refs.findIndex((one) => isSameMeasure(one, ref)) === index,
  )
  // The marks on the rests go with them.
  const bare = produce(score, (draft) => {
    for (const ref of measures) {
      const [first] = staffMeasureAt(draft, ref).voices
      if (first) {
        first.events = first.events.map(({ duration }) => rest(duration))
      }
    }
  })
  const { joined, apart } = joinVoices(bare, measures)
  return {
    score: produce(score, (draft) => {
      for (const ref of joined) {
        const { voices } = staffMeasureAt(draft, ref)
        for (const event of (voices[0]?.events ?? []).keys()) {
          endOnNoteBefore(draft, { ...ref, voice: 0, event })
        }
        const { time } = measureMetaAt(draft, ref.measure)
        const events = asFirstVoice(
          voices[1]?.events ?? [],
          barTicks(draft, ref),
          time,
        )
        staffMeasureAt(draft, ref).voices = [{ events }]
      }
    }),
    apart,
  }
}

export type NotesHeld = { score: Score; held: number; removed: MarksRemoved }

// Makes each of these notes last through the rests that follow it in its
// measure, up to the next note of its voice, time that is not printed, or
// the barline. Rests among the events are passed over, and so is a note with
// no rest after it or one of a tuplet.
export function holdNotes(score: Score, refs: EventRef[]): NotesHeld {
  let held = 0
  const edited = produce(score, (draft) => {
    for (const { ref, events: picked } of byVoice(refs)) {
      const events = staffMeasureAt(draft, ref).voices[ref.voice]?.events
      if (!events) continue
      const { time } = measureMetaAt(draft, ref.measure)
      const isPrintedRest = (event: Event | undefined) =>
        event !== undefined && isRest(event) && !event.hidden
      for (const index of picked) {
        const note = events[index]
        if (!note || isRest(note)) continue
        let last = index
        while (isPrintedRest(events[last + 1])) last += 1
        if (last > index && holdThrough(events, index, last, time)) held += 1
      }
    }
  })
  return { ...settled(score, edited, refs), held }
}

export type NotesHalved = {
  score: Score
  halved: number
  removed: MarksRemoved
}

// Cuts each of these notes back to half its length, with a rest for the
// other half, which is what holding it through that rest undoes. Only a
// note whose half is plain to write is cut: one with no dot, in no tuplet,
// and tied to nothing after it. What led from one to the note that came
// after it, a glissando or a tremolo, goes.
export function halveNotes(score: Score, refs: EventRef[]): NotesHalved {
  let halved = 0
  const edited = produce(score, (draft) => {
    for (const { ref, events: picked } of byVoice(refs)) {
      const events = staffMeasureAt(draft, ref).voices[ref.voice]?.events
      if (!events) continue
      const { time } = measureMetaAt(draft, ref.measure)
      for (const index of picked) {
        const event = events[index]
        if (!event || isRest(event)) continue
        const { base, dots, tuplet } = event.duration
        const half = DURATION_BASES[DURATION_BASES.indexOf(base) + 1]
        if (!half || dots > 0 || tuplet || isTiedOn(event)) continue
        const length = durationTicks({ base: half, dots: 0 })
        const start = eventStarts({ events })[index] ?? 0
        events.splice(
          index,
          1,
          lasting(event, { base: half, dots: 0 }),
          ...restsFor(start + length, length, time),
        )
        halved += 1
      }
    }
  })
  return { ...settled(score, edited, refs), halved }
}
