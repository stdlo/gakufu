// Ties, slurs, hairpins, and pedals join two events, so an edit to one end
// can leave the other end's mark joined to nothing. After an edit, those
// loose marks are removed: a tie out of an edited event, or into one, that
// no longer has its pitch after it, and the start or end of a slur, a
// hairpin, or a pedal left without its partner. Ties away from the edit
// are left as they are. So are removed a glissando with no note to lead
// to, and a tremolo between two notes that has lost its second note. An
// octave line joins no two events: its staff holds
// it from one moment to another, so no edit to a note leaves it loose.

import { produce } from 'immer'
import { glissandoEnd, isTremoloPair } from './betweenNotes.ts'
import {
  eventAt,
  SPANS,
  type Event,
  type EventRef,
  type Score,
  type SpanFields,
  type Voice,
  type VoiceRef,
} from './model.ts'
import { touchingEvent } from './navigate.ts'
import { midiNumber } from './pitch.ts'
import { eventStarts } from './ticks.ts'

type BetweenNotes = 'tremoloToNext' | 'glissando'

type Loose =
  | {
      ref: EventRef
      mark: SpanFields['start'] | SpanFields['end'] | BetweenNotes
    }
  | { ref: EventRef; mark: 'slashTied' }
  | { ref: EventRef; mark: 'tie'; note: number }

// An event of a voice with where it lies in its measure.
export type Placed = { ref: EventRef; event: Event; start: number; end: number }

// The events of one measure's voice as they were last placed, and where
// the voice was then. An edit leaves nearly every measure's voice the
// object it was, where it was, so a long score is not gone through event
// by event for each changed note.
const lastPlaced = new WeakMap<Voice, { at: VoiceRef; placed: Placed[] }>()

function placedIn(inVoice: Voice, voice: VoiceRef, measure: number): Placed[] {
  const last = lastPlaced.get(inVoice)
  const isWhereItWas =
    last !== undefined &&
    last.at.part === voice.part &&
    last.at.staff === voice.staff &&
    last.at.voice === voice.voice &&
    last.at.measure === measure
  if (isWhereItWas) return last.placed
  const at = { ...voice, measure }
  const starts = eventStarts(inVoice)
  const placed = inVoice.events.map((event, index) => ({
    ref: { ...at, event: index },
    event,
    start: starts[index] ?? 0,
    end: starts[index + 1] ?? 0,
  }))
  lastPlaced.set(inVoice, { at, placed })
  return placed
}

export function eventsOf(score: Score, voice: VoiceRef): Placed[] {
  const measures = score.parts[voice.part]?.staves[voice.staff]?.measures ?? []
  return measures.flatMap((measure, measureIndex) => {
    const inVoice = measure.voices[voice.voice]
    return inVoice ? placedIn(inVoice, voice, measureIndex) : []
  })
}

// The starts and ends of one kind of mark that have no partner in a voice.
// A slur may end on the note the next one starts on. A hairpin or a pedal
// lasts to the end of its last event, so one that starts and ends on the
// same event is that event long.
function looseEnds(events: Placed[], { start, end }: SpanFields): Loose[] {
  const loose: Loose[] = []
  let open: EventRef | undefined
  const close = (ref: EventRef) => {
    if (!open) loose.push({ ref, mark: end })
    open = undefined
  }
  for (const { ref, event } of events) {
    if (event[end] && start === 'slurStart') close(ref)
    if (event[start]) {
      if (open) loose.push({ ref: open, mark: start })
      open = ref
    }
    if (event[end] && start !== 'slurStart') close(ref)
  }
  if (open) loose.push({ ref: open, mark: start })
  return loose
}

// A mark that runs from one event of a voice to another, or is on one alone.
export type Span = { from: Placed; to: Placed }

// The marks of one kind among these events of a voice, in order, without those
// joined to nothing.
export function spansAmong(
  events: Placed[],
  { start, end }: SpanFields,
): Span[] {
  const spans: Span[] = []
  let from: Placed | undefined
  for (const placed of events) {
    const { event } = placed
    // A slur may end on the note the next one starts on.
    if (event[end] && start === 'slurStart') {
      if (from) spans.push({ from, to: placed })
      from = undefined
    }
    if (event[start]) from = placed
    if (event[end] && start !== 'slurStart') {
      if (from) spans.push({ from, to: placed })
      from = undefined
    }
  }
  return spans
}

// The glissandos of a voice with no note to lead to, and its tremolos
// between two notes with no second note of their length after them in the
// measure.
function looseBetween(
  score: Score,
  events: Placed[],
): { ref: EventRef; mark: BetweenNotes }[] {
  const loose: { ref: EventRef; mark: BetweenNotes }[] = []
  // Whether the event before started a tremolo that this one ends.
  let ends = false
  events.forEach(({ ref, event }, index) => {
    const next = events[index + 1]
    const starts =
      event.tremoloToNext !== undefined &&
      !ends &&
      next?.ref.measure === ref.measure &&
      isTremoloPair(event, next.event)
    if (event.tremoloToNext !== undefined && !starts) {
      loose.push({ ref, mark: 'tremoloToNext' })
    }
    ends = starts
    if (event.glissando && !glissandoEnd(score, ref)) {
      loose.push({ ref, mark: 'glissando' })
    }
  })
  return loose
}

// The same in every voice of a score.
export function looseBetweenNotes(
  score: Score,
): { ref: EventRef; mark: BetweenNotes }[] {
  return score.parts.flatMap((part, partIndex) =>
    part.staves.flatMap((staff, staffIndex) => {
      const voices = Math.max(
        0,
        ...staff.measures.map((measure) => measure.voices.length),
      )
      return Array.from({ length: voices }, (_, voice) =>
        looseBetween(
          score,
          eventsOf(score, {
            part: partIndex,
            staff: staffIndex,
            measure: 0,
            voice,
          }),
        ),
      ).flat()
    }),
  )
}

// The ties of the edited events, and of the event before each, that the
// event after no longer has the pitch for, or the slash, or no longer
// touches. A tie out of the last note before a repeat barline is left: it may
// lead back to the repeat's start. So is a tie with nothing after it in its
// voice.
function looseTies(
  score: Score,
  events: Placed[],
  isEdited: (placed: Placed) => boolean,
): Loose[] {
  const loose: Loose[] = []
  events.forEach((placed, index) => {
    const after = events[index + 1]
    if (!after || (!isEdited(placed) && !isEdited(after))) return
    const endsRepeat =
      after.ref.measure !== placed.ref.measure &&
      score.measures[placed.ref.measure]?.repeatEnd
    if (endsRepeat) return
    const touches = touchingEvent(score, placed.ref) !== undefined
    const held = touches ? after.event.notes.map(midiNumber) : []
    if (placed.event.slashTied && !(touches && after.event.slash)) {
      loose.push({ ref: placed.ref, mark: 'slashTied' })
    }
    placed.event.notes.forEach((note, noteIndex) => {
      if (note.tieToNext && !held.includes(midiNumber(note))) {
        loose.push({ ref: placed.ref, mark: 'tie', note: noteIndex })
      }
    })
  })
  return loose
}

// The score without the marks an edit left joined to nothing in one
// voice. `isEdited` says which of the voice's events the edit changed or
// wrote. A score with no loose mark is returned as it is.
export function repairVoice(
  score: Score,
  voice: VoiceRef,
  isEdited: (placed: Placed) => boolean,
): Score {
  const events = eventsOf(score, voice)
  const loose = [
    ...SPANS.flatMap((fields) => looseEnds(events, fields)),
    ...looseTies(score, events, isEdited),
    ...looseBetween(score, events),
  ]
  if (loose.length === 0) return score
  return produce(score, (draft) => {
    for (const found of loose) {
      const event = eventAt(draft, found.ref)
      if (found.mark === 'tie') delete event.notes[found.note]?.tieToNext
      else delete event[found.mark]
    }
  })
}

// The same after an edit to these events, whichever voices they are in.
export function repairEvents(score: Score, refs: EventRef[]): Score {
  // The edited events of each voice, by measure. Every event of a voice is
  // asked whether it was edited, so the answer takes no more than looking
  // up two numbers.
  const voices = new Map<
    string,
    { voice: VoiceRef; edited: Map<number, Set<number>> }
  >()
  for (const ref of refs) {
    const key = `${ref.part}:${ref.staff}:${ref.voice}`
    const entry = voices.get(key) ?? { voice: ref, edited: new Map() }
    const inMeasure = entry.edited.get(ref.measure) ?? new Set()
    inMeasure.add(ref.event)
    entry.edited.set(ref.measure, inMeasure)
    voices.set(key, entry)
  }
  let repaired = score
  for (const { voice, edited } of voices.values()) {
    repaired = repairVoice(
      repaired,
      voice,
      ({ ref }) => edited.get(ref.measure)?.has(ref.event) ?? false,
    )
  }
  return repaired
}

// The same after measures were added or removed at an index: in every
// voice, what now meets across that place is checked.
export function repairAtMeasure(score: Score, measure: number): Score {
  let repaired = score
  score.parts.forEach((part, partIndex) => {
    part.staves.forEach((staff, staffIndex) => {
      const voices = Math.max(
        ...staff.measures.map((staffMeasure) => staffMeasure.voices.length),
      )
      for (let voice = 0; voice < voices; voice += 1) {
        const ref = { part: partIndex, staff: staffIndex, measure, voice }
        repaired = repairVoice(
          repaired,
          ref,
          (placed) => placed.ref.measure === measure && placed.ref.event === 0,
        )
      }
    })
  })
  return repaired
}
