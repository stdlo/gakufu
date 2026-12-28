// A score as it sounds: repeats unrolled, ties joined, and every note
// given its time in seconds.

import {
  measureMetaAt,
  voiceAt,
  type Event,
  type EventRef,
  type Instrument,
  type MeasureMeta,
  type Part,
  type Score,
  type Voice,
} from './model.ts'
import { midiNumber } from './pitch.ts'
import {
  eventStarts,
  measureTicks,
  TICKS_PER_QUARTER,
  voiceTicks,
} from './ticks.ts'

const DEFAULT_TEMPO = 120

// How many times as long a fermata makes the time it holds. MuseScore plays
// one twice as long unless told otherwise.
export const FERMATA_STRETCH = 2

// What a fermata holds of a measure, in ticks from the measure's start:
// the time from its note or rest to the next one that starts in any voice
// of any staff, or to the barline. Everything that sounds then is held
// with it, so the voices and staves stay together.
export type Hold = { from: number; to: number }

export type PerformedNote = {
  // Seconds from the start of the performance.
  start: number
  // Seconds, up to the end of the last note tied to this one.
  length: number
  midi: number
  instrument: Instrument
  // The event the note is written in: the first one, when it is tied.
  source: EventRef
  // For a note under a slur: whether the slur joins it to the note
  // before it in its voice, and to the note after. A wind player tongues
  // only the first note of a slur and breathes only after the last.
  slur?: { fromBefore: boolean; toNext: boolean }
}

// One playing of a measure. A repeated measure has one for each pass.
export type PerformedMeasure = {
  measure: number
  start: number
  length: number
  // Quarter notes a minute, as played.
  tempo: number
  // In the order they come, none inside another.
  holds: Hold[]
}

export type Performance = {
  // In the order they start.
  notes: PerformedNote[]
  measures: PerformedMeasure[]
  // Seconds.
  length: number
}

// Where the repeated section, or the stretch without repeats, that begins
// at `start` stops: the index of the first measure after it. The endings
// that follow a repeat barline still belong to its section.
function sectionEnd(measures: MeasureMeta[], start: number): number {
  const next = measures.findIndex(
    (meta, index) =>
      index > start && (meta.repeatStart || measures[index - 1]?.repeatEnd),
  )
  if (next === -1) return measures.length
  if (!measures[next - 1]?.repeatEnd) return next
  const after = measures.findIndex(
    (meta, index) => index >= next && (meta.repeatStart || !meta.ending),
  )
  return after === -1 ? measures.length : after
}

// Measures from `start` up to but not including `end`, played this many
// times, and for each of them the passes it is played on when not on all.
export type Section = {
  start: number
  end: number
  passes: number
  endings: (number[] | undefined)[]
}

// The last ending of the repeat before `start`, when the next repeat starts
// in it. It says nothing about that one's passes.
function carriedEnding(
  measures: MeasureMeta[],
  start: number,
): number[] | undefined {
  const ending = measures[start]?.ending
  return measures[start - 1]?.repeatEnd && !ending?.includes(1)
    ? ending
    : undefined
}

// Each measure's ending, as far as it is one of this section's own.
function ownEndings(
  measures: MeasureMeta[],
  start: number,
  end: number,
): (number[] | undefined)[] {
  const written = measures.slice(start, end).map(({ ending }) => ending)
  const carried = carriedEnding(measures, start)
  if (!carried) return written
  const after = written.findIndex((ending) => ending?.join() !== carried.join())
  const carriedOver = after === -1 ? written.length : after
  return written.map((ending, index) =>
    index < carriedOver ? undefined : ending,
  )
}

// A repeat barline with no start of its own goes back to the end of the
// repeat before it, or to the start of the score.
export function sections(measures: MeasureMeta[]): Section[] {
  const found: Section[] = []
  let start = 0
  while (start < measures.length) {
    const end = sectionEnd(measures, start)
    const section = measures.slice(start, end)
    const endings = ownEndings(measures, start, end)
    const numbered = endings.flatMap((ending) => ending ?? [])
    // The pass that goes on into the next repeat is one of this one's.
    const last = numbered.length > 0 ? carriedEnding(measures, end) : undefined
    const passes = section.some((meta) => meta.repeatEnd)
      ? Math.max(2, ...numbered, ...(last ?? []))
      : 1
    found.push({ start, end, passes, endings })
    start = end
  }
  return found
}

// How many times the section a measure is in is played.
export function passesThrough(
  measures: MeasureMeta[],
  measure: number,
): number {
  return sections(measures).find(({ end }) => measure < end)?.passes ?? 1
}

// The measures in the order they are played. Endings with no repeat
// barline to go back from are all played, one after another: recognition
// can miss the barline, and leaving out music would hide that.
function playedOrder(measures: MeasureMeta[]): number[] {
  return sections(measures).flatMap(({ start, passes, endings }) => {
    const section = endings.map((ending, index) => ({
      ending,
      measure: start + index,
    }))
    return Array.from({ length: passes }, (_, index) => index + 1).flatMap(
      (pass) =>
        section
          .filter(
            ({ ending }) => passes === 1 || !ending || ending.includes(pass),
          )
          .map(({ measure }) => measure),
    )
  })
}

// Every voice of every staff and part in a measure.
function allVoices(score: Score, measure: number): Voice[] {
  return score.parts.flatMap((part) =>
    part.staves.flatMap((staff) => staff.measures[measure]?.voices ?? []),
  )
}

// A measure lasts as long as its longest voice, so a pickup and a measure
// still being written are played without a gap. One with no events at all
// lasts what its time signature says.
function playedTicks(score: Score, measure: number): number {
  const longest = allVoices(score, measure)
    .map(voiceTicks)
    .reduce((most, ticks) => Math.max(most, ticks), 0)
  return longest > 0
    ? longest
    : measureTicks(measureMetaAt(score, measure).time)
}

// Fermatas at the same time in several voices or staves hold it once.
function holdsIn(score: Score, measure: number, end: number): Hold[] {
  const voices = allVoices(score, measure)
  const starts = voices.flatMap(eventStarts)
  const held = voices.flatMap((voice) => {
    const own = eventStarts(voice)
    return voice.events.flatMap((event, index) =>
      event.fermata ? [own[index] ?? 0] : [],
    )
  })
  return [...new Set(held)]
    .toSorted((a, b) => a - b)
    .map((from) => ({
      from,
      to: Math.min(end, ...starts.filter((start) => start > from)),
    }))
}

function ticksToSeconds(ticks: number, tempo: number): number {
  return (ticks * 60) / (tempo * TICKS_PER_QUARTER)
}

// The ticks that playing a measure up to `tick` takes as long as, with
// what is held on the way counted at its full length.
function ticksWithHolds(holds: Hold[], tick: number): number {
  const held = holds.reduce(
    (ticks, { from, to }) => ticks + Math.max(0, Math.min(tick, to) - from),
    0,
  )
  return tick + held * (FERMATA_STRETCH - 1)
}

function secondsAt(measure: PerformedMeasure, tick: number): number {
  const { start, tempo, holds } = measure
  return start + ticksToSeconds(ticksWithHolds(holds, tick), tempo)
}

// How far into a measure, in ticks, a moment of the performance is.
export function ticksPlayed(
  measure: PerformedMeasure,
  seconds: number,
): number {
  const { start, tempo, holds } = measure
  // The ticks that would have gone by had nothing been held.
  const unheld = ((seconds - start) * tempo * TICKS_PER_QUARTER) / 60
  let added = 0
  for (const { from, to } of holds) {
    const begins = from + added
    if (unheld <= begins) break
    const lasts = (to - from) * FERMATA_STRETCH
    if (unheld < begins + lasts) {
      return from + (unheld - begins) / FERMATA_STRETCH
    }
    added += lasts - (to - from)
  }
  return unheld - added
}

function performMeasures(score: Score, tempoScale: number): PerformedMeasure[] {
  // A tempo belongs to the place in the score where it is written, so a
  // repeat goes back to the tempo its first measure had.
  let tempo = DEFAULT_TEMPO
  const tempos = score.measures.map((meta) => {
    tempo = meta.tempo ?? tempo
    return tempo * tempoScale
  })
  let start = 0
  return playedOrder(score.measures).map((measure) => {
    const ticks = playedTicks(score, measure)
    const holds = holdsIn(score, measure, ticks)
    const played = { measure, start, tempo: tempos[measure] ?? tempo, holds }
    const length = ticksToSeconds(ticksWithHolds(holds, ticks), played.tempo)
    start += length
    return { ...played, length }
  })
}

// An event of a part as it is played: once for each pass through it.
type Played = { event: Event; source: EventRef; start: number; end: number }

// A part's events through the whole performance, in the order they start.
function playedEvents(
  { staves }: Part,
  part: number,
  measures: PerformedMeasure[],
): Played[] {
  return measures
    .flatMap((played) =>
      staves.flatMap(({ measures: staffMeasures }, staff) =>
        (staffMeasures[played.measure]?.voices ?? []).flatMap((voice, v) => {
          const starts = eventStarts(voice)
          return voice.events.map((event, index) => ({
            event,
            source: {
              part,
              staff,
              measure: played.measure,
              voice: v,
              event: index,
            },
            start: secondsAt(played, starts[index] ?? 0),
            end: secondsAt(played, starts[index + 1] ?? 0),
          }))
        }),
      ),
    )
    .toSorted((a, b) => a.start - b.start)
}

// Far shorter than any note: it only forgives rounding.
const SAME_TIME = 1e-6

// A note tied to one that is still to come, and the event the tie leaves.
type Tie = { note: PerformedNote; from: Played }

function isSameVoice(a: EventRef, b: EventRef): boolean {
  return a.staff === b.staff && a.voice === b.voice
}

function isArrival({ from }: Tie, played: Played, midi: number): boolean {
  return (
    Math.abs(from.end - played.start) < SAME_TIME &&
    played.event.notes.some((note) => midiNumber(note) === midi)
  )
}

function performPart(
  part: Part,
  index: number,
  measures: PerformedMeasure[],
): PerformedNote[] {
  const performed: PerformedNote[] = []
  const events = playedEvents(part, index, measures)
  let tied: Tie[] = []
  // The voices that are inside a slur as the events go by.
  const slurring = new Set<string>()
  for (const played of events) {
    const { event, source, start, end } = played
    const voice = `${source.staff}:${source.voice}`
    const fromBefore = slurring.has(voice)
    if (event.slurEnd) slurring.delete(voice)
    if (event.slurStart) slurring.add(voice)
    const toNext = slurring.has(voice)
    const slur = fromBefore || toNext ? { fromBefore, toNext } : undefined
    for (const written of event.notes) {
      const midi = midiNumber(written)
      // A tie goes to the note of the same sound that starts as it ends:
      // the one in its own voice, or if there is none, one in another voice
      // or staff.
      const arriving = tied.filter(
        (one) => one.note.midi === midi && isArrival(one, played, midi),
      )
      const tie =
        arriving.find(({ from }) => isSameVoice(from.source, source)) ??
        arriving.find(
          (one) =>
            !events.some(
              (other) =>
                isSameVoice(one.from.source, other.source) &&
                isArrival(one, other, midi),
            ),
        )
      let note = tie?.note
      if (note) {
        note.length = Math.max(note.length, end - note.start)
        // A tied note leaves its slur where its last piece does.
        if (note.slur ?? slur) {
          note.slur = {
            fromBefore: note.slur?.fromBefore ?? false,
            toNext,
          }
        }
        tied = tied.filter((other) => other !== tie)
      } else {
        const { instrument } = part
        note = { start, length: end - start, midi, instrument, source }
        if (slur) note.slur = slur
        performed.push(note)
      }
      if (written.tieToNext) tied.push({ note, from: played })
    }
    tied = tied.filter(({ from }) => from.end > start - SAME_TIME)
  }
  return performed
}

// The tempo a measure is played at, in quarter notes a minute: the last
// one set at or before it.
export function tempoAt(score: Score, measure: number): number {
  const set = score.measures
    .slice(0, measure + 1)
    .findLast((meta) => meta.tempo !== undefined)
  return set?.tempo ?? DEFAULT_TEMPO
}

// `tempoScale` multiplies every tempo: 0.5 is half speed.
export function performScore(score: Score, tempoScale = 1): Performance {
  const measures = performMeasures(score, tempoScale)
  const notes = score.parts
    .flatMap((part, index) => performPart(part, index, measures))
    .toSorted((a, b) => a.start - b.start)
  const last = measures.at(-1)
  return { notes, measures, length: last ? last.start + last.length : 0 }
}

// When an event, a rest included, is first played. Undefined for one in a
// measure the performance doesn't have, such as one added since.
export function timeOfEvent(
  score: Score,
  performance: Performance,
  ref: EventRef,
): number | undefined {
  const played = performance.measures.find((m) => m.measure === ref.measure)
  if (!played) return undefined
  return secondsAt(played, eventStarts(voiceAt(score, ref))[ref.event] ?? 0)
}
