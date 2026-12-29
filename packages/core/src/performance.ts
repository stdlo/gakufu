// A score as it sounds: repeats unrolled, ties joined, and every note
// given its time in seconds.

import { DYNAMIC_VELOCITIES, loudness } from './loudness.ts'
import {
  measureMetaAt,
  partAt,
  voiceAt,
  type Event,
  type EventRef,
  type Instrument,
  type KeySignature,
  type Part,
  type Pitch,
  type Score,
  type Sound,
  type Voice,
} from './model.ts'
import { DEFAULT_TEMPO, measureTempos, type TempoStep } from './pace.ts'
import { midiNumber, stepInKey } from './pitch.ts'
import {
  holdByPedal,
  pedalsOf,
  swellsOf,
  type PedalSpan,
} from './playedSpans.ts'
import { graceOffsets } from './playedGrace.ts'
import { ornamentNotes } from './playedOrnament.ts'
import { playedOrder } from './unfold.ts'
import {
  eventStarts,
  measureTicks,
  TICKS_PER_QUARTER,
  voiceTicks,
} from './ticks.ts'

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
  // The sound chosen for its part, when one is: without one it is played
  // in its instrument's own.
  sound?: Sound
  // The event the note is written in: the first one, when it is tied.
  source: EventRef
  // For a note under a slur: whether the slur joins it to the note
  // before it in its voice, and to the note after. A wind player tongues
  // only the first note of a slur and breathes only after the last.
  slur?: { fromBefore: boolean; toNext: boolean }
  // How hard it is struck, of 127, once a dynamic or a hairpin has said.
  velocity?: number
  // Seconds it sounds for when the pedal holds it past its own length.
  sounds?: number
}

// One playing of a measure. A repeated measure has one for each pass.
export type PerformedMeasure = {
  measure: number
  start: number
  length: number
  // Quarter notes a minute, as played, at its start.
  tempo: number
  // The tempo from each tick on where a "rit." or an "accel." changes it
  // inside the measure.
  steps?: TempoStep[]
  // In the order they come, none inside another.
  holds: Hold[]
}

export type Performance = {
  // In the order they start.
  notes: PerformedNote[]
  measures: PerformedMeasure[]
  // In the order they go down, those of one part never overlapping.
  pedals: PedalSpan[]
  // Seconds.
  length: number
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

// What sets the speed inside a measure as it is played.
type Pace = Pick<PerformedMeasure, 'tempo' | 'steps' | 'holds'>

// The stretches of a measure that are each played at one speed: where one
// starts, and how many times as long its ticks last as they would at the
// measure's first tempo.
function stretches({ tempo, steps = [], holds }: Pace) {
  const edges = new Set([
    0,
    ...steps.map(({ from }) => from),
    ...holds.flatMap(({ from, to }) => [from, to]),
  ])
  return [...edges]
    .toSorted((a, b) => a - b)
    .map((from) => {
      const step = steps.findLast((one) => one.from <= from)
      const isHeld = holds.some((hold) => hold.from <= from && from < hold.to)
      const slowed = tempo / (step?.tempo ?? tempo)
      return { from, lasts: slowed * (isHeld ? FERMATA_STRETCH : 1) }
    })
}

// The tempo a measure is played at from each tick on where it changes: at
// a step of a "rit." or an "accel.", and where a fermata's hold starts and
// ends.
export function tempoChanges(measure: PerformedMeasure): TempoStep[] {
  return stretches(measure).map(({ from, lasts }) => ({
    from,
    tempo: measure.tempo / lasts,
  }))
}

// The ticks that playing a measure up to `tick` takes as long as at its
// first tempo, with what is held or slowed on the way counted at the
// length it has.
function ticksAtFirstTempo(pace: Pace, tick: number): number {
  const all = stretches(pace)
  return all.reduce((ticks, { from, lasts }, index) => {
    const to = Math.min(tick, all[index + 1]?.from ?? Infinity)
    return ticks + Math.max(0, to - from) * lasts
  }, 0)
}

function secondsAt(measure: PerformedMeasure, tick: number): number {
  const { start, tempo } = measure
  return start + ticksToSeconds(ticksAtFirstTempo(measure, tick), tempo)
}

// How far into a measure, in ticks, a moment of the performance is.
export function ticksPlayed(
  measure: PerformedMeasure,
  seconds: number,
): number {
  const { start, tempo } = measure
  // The ticks that would have gone by had nothing been held or slowed.
  const played = ((seconds - start) * tempo * TICKS_PER_QUARTER) / 60
  const all = stretches(measure)
  const begins = all.map(({ from }) => ticksAtFirstTempo(measure, from))
  const index = Math.max(
    0,
    begins.findLastIndex((begun) => begun <= played),
  )
  const { from, lasts } = all[index] ?? { from: 0, lasts: 1 }
  return from + (played - (begins[index] ?? 0)) / lasts
}

function performMeasures(score: Score, tempoScale: number): PerformedMeasure[] {
  const ticks = score.measures.map((_, measure) => playedTicks(score, measure))
  const tempos = measureTempos(score.measures, ticks)
  let start = 0
  return playedOrder(score.measures).map((measure) => {
    const end = ticks[measure] ?? 0
    const [first, ...later] = tempos[measure] ?? []
    const pace: Pace = {
      tempo: (first?.tempo ?? DEFAULT_TEMPO) * tempoScale,
      holds: holdsIn(score, measure, end),
    }
    if (later.length > 0) {
      pace.steps = later.map(({ from, tempo }) => ({
        from,
        tempo: tempo * tempoScale,
      }))
    }
    const length = ticksToSeconds(ticksAtFirstTempo(pace, end), pace.tempo)
    const played = { measure, start, length, ...pace }
    start += length
    return played
  })
}

// An event of a part as it is played: once for each pass through it.
export type Played = {
  event: Event
  source: EventRef
  start: number
  end: number
  // The playing of its measure that it is in, and its tick there.
  measure: PerformedMeasure
  tick: number
}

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
            measure: played,
            tick: starts[index] ?? 0,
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

// The moments the playing leaves the order the measures are written in,
// and its end.
function turnsOf(measures: PerformedMeasure[]): number[] {
  return measures.flatMap((played, index) => {
    const next = measures[index + 1]
    const goesOn = next && next.measure === played.measure + 1
    return goesOn ? [] : [played.start + played.length]
  })
}

// How each event of a voice lies under a slur, if it does.
function slursOver(events: Played[]): Map<Played, PerformedNote['slur']> {
  const slurring = new Set<string>()
  return new Map(
    events.map((played) => {
      const { event, source } = played
      const voice = `${source.staff}:${source.voice}`
      const fromBefore = slurring.has(voice)
      if (event.slurEnd) slurring.delete(voice)
      if (event.slurStart) slurring.add(voice)
      const toNext = slurring.has(voice)
      return [played, fromBefore || toNext ? { fromBefore, toNext } : undefined]
    }),
  )
}

// When the small notes before an event are played, and when its own notes
// then start, in seconds. Those before the first beat of a measure are
// played at the measure's tempo, in the end of the measure before. Nothing
// comes before the start of the performance, so there they take their time
// from the note.
function graceTimes(
  played: Played,
): { starts: number[]; note: number } | undefined {
  const { event, measure, tick } = played
  if (!event.grace) return undefined
  const offsets = graceOffsets(event.grace, event.duration)
  const before = (ticks: number) =>
    measure.start - ticksToSeconds(ticks, measure.tempo)
  const earliest = tick + (offsets.starts[0] ?? 0)
  const late = earliest < 0 && before(-earliest) < 0 ? -earliest : 0
  const at = (offset: number) => {
    const from = tick + offset + late
    return from >= 0 ? secondsAt(measure, from) : before(-from)
  }
  return { starts: offsets.starts.map(at), note: at(offsets.note) }
}

// The small notes before an event as they are played, each until the next
// starts.
function graceNotes(
  played: Played,
  times: { starts: number[]; note: number },
  instrument: Instrument,
): PerformedNote[] {
  const pitches = played.event.grace?.pitches ?? []
  return pitches.map((pitch, index) => {
    const start = times.starts[index] ?? times.note
    const end = times.starts[index + 1] ?? times.note
    return {
      start,
      length: end - start,
      midi: midiNumber(pitch),
      instrument,
      source: played.source,
    }
  })
}

// What an ornament's notes are worked out from besides the note: the key of
// each measure, how many times the written tempo the score is played at,
// and the part's events, which have the accidentals of each measure.
type Figuring = {
  keyAt: (measure: number) => KeySignature
  tempoScale: number
  events: Played[]
}

// The note a number of steps from a note of an event, as it is read there:
// with the sharp, flat, or natural that a note on its line or space has
// earlier in the measure on the same staff, or in the event itself, and
// else as the key has it. The events are in the order they start.
function readBeside(
  written: Pitch,
  steps: number,
  played: Played,
  { keyAt, events }: Figuring,
): Pitch {
  const inKey = stepInKey(written, steps, keyAt(played.measure.measure))
  let { alter } = inKey
  for (const other of events) {
    const isBefore =
      other.measure === played.measure &&
      other.source.staff === played.source.staff &&
      other.tick <= played.tick
    if (!isBefore) continue
    for (const note of other.event.notes) {
      if (note.step === inKey.step && note.octave === inKey.octave) {
        alter = note.alter
      }
    }
  }
  return { ...inKey, alter }
}

// The notes an ornament makes of the note it is over, once the note is as
// long as its ties make it. They are played in one breath, as one slur
// would have them, and are the notes the tempo written for the note's
// measure gives, so that a score played slower to practise has the same
// notes, slower.
function ornamented(
  note: PerformedNote,
  played: Played,
  figuring: Figuring,
): PerformedNote[] {
  const { event, measure } = played
  const { tempoScale } = figuring
  const written = event.notes.find((one) => midiNumber(one) === note.midi)
  const figure =
    event.ornament &&
    written &&
    ornamentNotes(
      event.ornament,
      written,
      (steps) => readBeside(written, steps, played, figuring),
      note.length * tempoScale,
      measure.tempo / tempoScale,
    )
  if (!figure) return [note]
  return figure.map(({ start, length, midi }, index) => ({
    ...note,
    start: note.start + start / tempoScale,
    length: length / tempoScale,
    midi,
    slur: {
      fromBefore: index > 0 || (note.slur?.fromBefore ?? false),
      toNext: index < figure.length - 1 || (note.slur?.toNext ?? false),
    },
  }))
}

// A part's notes in the order they are written, each with those tied to it
// joined into it, the small notes before a note ahead of it, and the notes
// of an ornament in place of the top note it is over.
function joinTied(
  events: Played[],
  instrument: Instrument,
  figuring: Omit<Figuring, 'events'>,
): PerformedNote[] {
  const performed: PerformedNote[] = []
  const withOrnament = new Map<PerformedNote, Played>()
  const slurs = slursOver(events)
  let tied: Tie[] = []
  for (const played of events) {
    const { event, source, end } = played
    const slur = slurs.get(played)
    const grace = graceTimes(played)
    if (grace) performed.push(...graceNotes(played, grace, instrument))
    const start = grace?.note ?? played.start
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
            toNext: slur?.toNext ?? false,
          }
        }
        tied = tied.filter((other) => other !== tie)
      } else {
        note = { start, length: end - start, midi, instrument, source }
        if (slur) note.slur = slur
        performed.push(note)
        // A chord's notes are kept from the lowest to the highest.
        if (event.ornament && written === event.notes.at(-1)) {
          withOrnament.set(note, played)
        }
      }
      if (written.tieToNext) tied.push({ note, from: played })
    }
    tied = tied.filter(({ from }) => from.end > played.start - SAME_TIME)
  }
  return performed.flatMap((note) => {
    const played = withOrnament.get(note)
    return played ? ornamented(note, played, { ...figuring, events }) : [note]
  })
}

function performPart(
  score: Score,
  index: number,
  measures: PerformedMeasure[],
  tempoScale: number,
): { notes: PerformedNote[]; pedals: PedalSpan[] } {
  const part = partAt(score, index)
  const events = playedEvents(part, index, measures)
  const turns = turnsOf(measures)
  const notes = joinTied(events, part.instrument, {
    keyAt: (measure) => measureMetaAt(score, measure).key,
    tempoScale,
  })
  if (part.sound) for (const note of notes) note.sound = part.sound
  const pedals = pedalsOf(events, turns)
  holdByPedal(notes, pedals)
  const dynamics = events.flatMap(({ event: { dynamic }, start }) =>
    dynamic ? [{ time: start, velocity: DYNAMIC_VELOCITIES[dynamic] }] : [],
  )
  const loudnessAt = loudness(dynamics, swellsOf(events, turns))
  for (const note of notes) {
    const velocity = loudnessAt(note.start)
    if (velocity !== undefined) note.velocity = velocity
  }
  return { notes, pedals: pedals.map((pedal) => ({ part: index, ...pedal })) }
}

// The tempo a measure starts at, in quarter notes a minute: what the last
// number or words at or before it make it.
export function tempoAt(score: Score, measure: number): number {
  const ticks = score.measures.map((_, index) => playedTicks(score, index))
  const [first] = measureTempos(score.measures, ticks)[measure] ?? []
  return first?.tempo ?? DEFAULT_TEMPO
}

// `tempoScale` multiplies every tempo: 0.5 is half speed.
export function performScore(score: Score, tempoScale = 1): Performance {
  const measures = performMeasures(score, tempoScale)
  const parts = score.parts.map((_, index) =>
    performPart(score, index, measures, tempoScale),
  )
  const notes = parts
    .flatMap((part) => part.notes)
    .toSorted((a, b) => a.start - b.start)
  const pedals = parts
    .flatMap((part) => part.pedals)
    .toSorted((a, b) => a.down - b.down)
  const last = measures.at(-1)
  const length = last ? last.start + last.length : 0
  return { notes, measures, pedals, length }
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
