// A score as it sounds: repeats unrolled, ties joined, and every note
// given its time in seconds.

import {
  measureMetaAt,
  voiceAt,
  type EventRef,
  type Instrument,
  type MeasureMeta,
  type Score,
} from './model.ts'
import { midiNumber } from './pitch.ts'
import { MAX_VOICES } from './write.ts'
import {
  eventStarts,
  measureTicks,
  TICKS_PER_QUARTER,
  voiceTicks,
} from './ticks.ts'

const DEFAULT_TEMPO = 120

export type PerformedNote = {
  // Seconds from the start of the performance.
  start: number
  // Seconds, up to the end of the last note tied to this one.
  length: number
  midi: number
  instrument: Instrument
  // The event the note is written in: the first one, when it is tied.
  source: EventRef
}

// One playing of a measure. A repeated measure has one for each pass.
export type PerformedMeasure = {
  measure: number
  start: number
  length: number
  // Quarter notes a minute, as played.
  tempo: number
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
// times.
type Section = { start: number; end: number; passes: number }

// A repeat barline with no start of its own goes back to the end of the
// repeat before it, or to the start of the score.
function sections(measures: MeasureMeta[]): Section[] {
  const found: Section[] = []
  let start = 0
  while (start < measures.length) {
    const end = sectionEnd(measures, start)
    const section = measures.slice(start, end)
    const endings = section.flatMap((meta) => meta.ending ?? [])
    const passes = section.some((meta) => meta.repeatEnd)
      ? Math.max(2, ...endings)
      : 1
    found.push({ start, end, passes })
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
  return sections(measures).flatMap(({ start, end, passes }) => {
    const section = measures
      .slice(start, end)
      .map(({ ending }, index) => ({ ending, measure: start + index }))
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

// A measure lasts as long as its longest voice, so a pickup and a measure
// still being written are played without a gap. One with no events at all
// lasts what its time signature says.
function playedTicks(score: Score, measure: number): number {
  const voices = score.parts.flatMap((part) =>
    part.staves.flatMap((staff) => staff.measures[measure]?.voices ?? []),
  )
  const longest = voices
    .map(voiceTicks)
    .reduce((most, ticks) => Math.max(most, ticks), 0)
  return longest > 0
    ? longest
    : measureTicks(measureMetaAt(score, measure).time)
}

function ticksToSeconds(ticks: number, tempo: number): number {
  return (ticks * 60) / (tempo * TICKS_PER_QUARTER)
}

function secondsAt(measure: PerformedMeasure, tick: number): number {
  return measure.start + ticksToSeconds(tick, measure.tempo)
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
    const played = { measure, start, tempo: tempos[measure] ?? tempo }
    const length = ticksToSeconds(playedTicks(score, measure), played.tempo)
    start += length
    return { ...played, length }
  })
}

// The notes of one voice of a staff through the whole performance.
function performVoice(
  score: Score,
  measures: PerformedMeasure[],
  place: { part: number; staff: number; voice: number },
  instrument: Instrument,
): PerformedNote[] {
  const staff = score.parts[place.part]?.staves[place.staff]
  const performed: PerformedNote[] = []
  // The notes of the event before that are tied to this one, by MIDI note.
  let tied = new Map<number, PerformedNote>()
  for (const played of measures) {
    const voice = staff?.measures[played.measure]?.voices[place.voice]
    if (!voice || voice.events.length === 0) {
      // A tie holds only into the voice's next event, and here is none.
      tied = new Map()
      continue
    }
    const starts = eventStarts(voice)
    for (const [index, event] of voice.events.entries()) {
      const start = secondsAt(played, starts[index] ?? 0)
      const end = secondsAt(played, starts[index + 1] ?? 0)
      const tiedOn = new Map<number, PerformedNote>()
      for (const note of event.notes) {
        const midi = midiNumber(note)
        let sounding = tied.get(midi)
        if (sounding) {
          sounding.length = end - sounding.start
        } else {
          const source = { ...place, measure: played.measure, event: index }
          sounding = { start, length: end - start, midi, instrument, source }
          performed.push(sounding)
        }
        if (note.tieToNext) tiedOn.set(midi, sounding)
      }
      tied = tiedOn
    }
  }
  return performed
}

// `tempoScale` multiplies every tempo: 0.5 is half speed.
export function performScore(score: Score, tempoScale = 1): Performance {
  const measures = performMeasures(score, tempoScale)
  const notes = score.parts
    .flatMap(({ staves, instrument }, part) =>
      staves.flatMap((_, staff) =>
        Array.from({ length: MAX_VOICES }, (_voice, voice) =>
          performVoice(score, measures, { part, staff, voice }, instrument),
        ).flat(),
      ),
    )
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
