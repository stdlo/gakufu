// Slashes put in place of what is written, and taken off again. Each returns
// a new score and what marks went, so that whoever asked can be told in words.

import { produce } from 'immer'
import { dropUnfitMarks, keepPieceMarks } from './markTable.ts'
import { settled, type MarksRemoved } from './marksRemoved.ts'
import {
  eventAt,
  isRest,
  isTiedOn,
  measureMetaAt,
  partAt,
  staffMeasureAt,
  voiceAt,
  type Event,
  type EventRef,
  type NoteValue,
  type Score,
  type Voice,
} from './model.ts'
import { beatOf, durationTicks, eventStarts } from './ticks.ts'

// Whether a score has a slash anywhere.
export function hasSlashes({ parts }: Score): boolean {
  return parts.some(({ staves }) =>
    staves.some(({ measures }) =>
      measures.some(({ voices }) =>
        voices.some(({ events }) => events.some(({ slash }) => slash)),
      ),
    ),
  )
}

export type Slashed = { score: Score; removed: MarksRemoved }

type Placed = { event: Event; start: number; end: number }

// The events of a voice from the first of these to the last.
function runOf(voice: Voice, events: number[]): Placed[] {
  const starts = eventStarts(voice)
  const [first, last] = [Math.min(...events), Math.max(...events)]
  return voice.events.slice(first, last + 1).map((event, index) => ({
    event,
    start: starts[first + index] ?? 0,
    end: starts[first + index + 1] ?? 0,
  }))
}

// Takes off an event what says how its own notes are played. What is left
// belongs to the time it takes, such as a chord's name or a hairpin.
function dropPlaying(event: Event): void {
  delete event.articulations
  delete event.slurStart
  delete event.slurEnd
}

// The slash on a beat, with what the events over that beat say of its start
// and its end. Where the voices of a staff both say something, the first
// voice's stands.
function slashOver(taken: Placed[], start: number, beat: NoteValue): Event {
  const slash: Event = { duration: { ...beat }, notes: [] }
  const end = start + durationTicks(beat)
  for (const { event, ...at } of taken.toReversed()) {
    const isOver = at.start < end && start < at.end
    if (!isOver) continue
    const startsHere = at.start === start
    keepPieceMarks({ ...event, notes: [] }, slash, startsHere, at.end <= end)
  }
  dropPlaying(slash)
  delete slash.slashTied
  slash.slash = 'beat'
  return slash
}

// The voices of a staff's measure with a slash on each beat that these events
// of it take, or undefined when they take part of a beat.
function slashedVoices(score: Score, refs: EventRef[]): Voice[] | undefined {
  const [ref] = refs
  if (!ref) return undefined
  const { voices } = staffMeasureAt(score, ref)
  const byVoice = Map.groupBy(refs, ({ voice }) => voice)
  const taken = [...byVoice].flatMap(([voice, events]) =>
    runOf(
      voices[voice] ?? { events: [] },
      events.map(({ event }) => event),
    ),
  )
  const beat = beatOf(measureMetaAt(score, ref.measure).time)
  const beatTicks = durationTicks(beat)
  const start = Math.min(...taken.map((placed) => placed.start))
  const end = Math.max(...taken.map((placed) => placed.end))
  if (start % beatTicks !== 0 || end % beatTicks !== 0) return undefined
  const slashes = Array.from(
    { length: (end - start) / beatTicks },
    (_, beats) => slashOver(taken, start + beats * beatTicks, beat),
  )
  // Both voices are taken only with their whole measure, and one line of
  // slashes stands for them.
  if (byVoice.size > 1) return [{ events: slashes }]
  const first = Math.min(...refs.map(({ event }) => event))
  return voices.map((voice, index) =>
    index === ref.voice
      ? {
          ...voice,
          events: voice.events.toSpliced(first, taken.length, ...slashes),
        }
      : voice,
  )
}

// Writes a slash on each beat of the time these events take, in place of
// them. Returns undefined when in some measure that is not whole beats.
export function slashBeats(
  score: Score,
  refs: EventRef[],
): Slashed | undefined {
  const measures = Map.groupBy(
    refs,
    ({ part, staff, measure }) => `${part}:${staff}:${measure}`,
  )
  let edited = score
  for (const inMeasure of measures.values()) {
    const voices = slashedVoices(score, inMeasure)
    const [ref] = inMeasure
    if (!ref || !voices) return undefined
    edited = produce(edited, (draft) => {
      staffMeasureAt(draft, ref).voices = voices
    })
  }
  return settled(score, edited, refs)
}

// Writes a slash in place of each of these notes, as long as it was and tied
// as it was. Rests among them stay, and where there are only rests each of
// them is a slash.
export function slashRhythm(score: Score, refs: EventRef[]): Slashed {
  const played = refs.filter((ref) => !isRest(eventAt(score, ref)))
  const edited = produce(score, (draft) => {
    for (const ref of played.length > 0 ? played : refs) {
      const event = eventAt(score, ref)
      const slash: Event = { ...event, notes: [], slash: 'rhythm' }
      if (isTiedOn(event)) slash.slashTied = true
      dropUnfitMarks(slash, partAt(score, ref.part).instrument)
      voiceAt(draft, ref).events[ref.event] = slash
    }
  })
  return settled(score, edited, refs)
}

// Makes each of these slashes a rest, under the chord's name and the other
// marks that a rest can have.
export function removeSlashes(score: Score, refs: EventRef[]): Slashed {
  const edited = produce(score, (draft) => {
    for (const ref of refs) {
      const event = eventAt(draft, ref)
      delete event.slash
      delete event.slashTied
      dropPlaying(event)
    }
  })
  return settled(score, edited, refs)
}
