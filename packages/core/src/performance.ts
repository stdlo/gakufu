// A score as it sounds: repeats unrolled, ties joined, and every note
// given its time in seconds.

import { MOST } from './fileValues.ts'
import {
  accented,
  broughtOut,
  countUpTo,
  DEFAULT_VELOCITY,
  dynamicMarks,
  hasMoment,
  isAccent,
  loudness,
} from './loudness.ts'
import {
  measureMetaAt,
  partAt,
  voiceAt,
  type Event,
  type EventRef,
  type ImportedSound,
  type Instrument,
  type Part,
  type Score,
  type Sound,
  type Voice,
} from './model.ts'
import {
  DEFAULT_TEMPO,
  measureTempos,
  tempoAtStart,
  type TempoStep,
} from './pace.ts'
import { midiNumber } from './pitch.ts'
import {
  holdByPedal,
  pedalsOf,
  swellsOf,
  type PedalSpan,
} from './playedSpans.ts'
import { neckOf } from './legato.ts'
import type { Neck } from './neck.ts'
import { graceOffsets } from './playedGrace.ts'
import {
  betweenEvents,
  figured,
  isFigured,
  ringsPlainly,
  type Figuring,
} from './performedFigures.ts'
import { onStrings, type PitchMove, type Strung } from './playedString.ts'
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
  sound?: Sound | ImportedSound
  // The event the note is written in: the first one, when it is tied.
  source: EventRef
  // For a note under a slur: whether the slur joins it to the note
  // before it in its voice, and to the note after. A wind player tongues
  // only the first note of a slur and breathes only after the last.
  slur?: { fromBefore: boolean; toNext: boolean }
  // How hard it is struck, of 127, once a dynamic, a hairpin, or a head that
  // brings it out has said.
  velocity?: number
  // Seconds it sounds for when the pedal holds it past its own length.
  sounds?: number
  // How its pitch goes on to others while it sounds, in their order, as a
  // guitar's string does under a finger that hammers on, pulls off, or
  // slides. The length is that of all of them.
  moves?: PitchMove[]
  // Struck a little harder than the notes round it.
  isBroughtOut?: true
  // One of the small notes before its event's own, which may be played before
  // the time the event is written at.
  isGrace?: true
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
export function playedTicks(score: Score, measure: number): number {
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

// The ticks that playing a measure up to a tick takes as long as at its
// first tempo, with what is held or slowed on the way counted at the
// length it has.
function ticksAtFirstTempo(pace: Pace): (tick: number) => number {
  const all = stretches(pace)
  return (tick) =>
    all.reduce((ticks, { from, lasts }, index) => {
      const to = Math.min(tick, all[index + 1]?.from ?? Infinity)
      return ticks + Math.max(0, to - from) * lasts
    }, 0)
}

// The moment each tick of a measure is played.
function clockOf(measure: PerformedMeasure): (tick: number) => number {
  const { start, tempo } = measure
  const ticksAt = ticksAtFirstTempo(measure)
  return (tick) => start + ticksToSeconds(ticksAt(tick), tempo)
}

// The moment a tick of a measure is played.
export function secondsAt(measure: PerformedMeasure, tick: number): number {
  return clockOf(measure)(tick)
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
  const ticksAt = ticksAtFirstTempo(measure)
  const begins = all.map(({ from }) => ticksAt(from))
  const index = Math.max(
    0,
    begins.findLastIndex((begun) => begun <= played),
  )
  const { from, lasts } = all[index] ?? { from: 0, lasts: 1 }
  return from + (played - (begins[index] ?? 0)) / lasts
}

function performMeasures(
  score: Score,
  order: number[],
  tempoScale: number,
  from: number,
): PerformedMeasure[] {
  const ticks = score.measures.map((_, measure) => playedTicks(score, measure))
  const tempos = measureTempos(score.measures, (measure) => ticks[measure] ?? 0)
  // However often a measure is repeated, it is played at one pace.
  const paces = score.measures.map((_, measure) => {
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
    const length = ticksToSeconds(ticksAtFirstTempo(pace)(end), pace.tempo)
    return { measure, length, ...pace }
  })
  let start = from
  return order.flatMap((measure) => {
    const paced = paces[measure]
    if (!paced) return []
    const played = { start, ...paced }
    start += paced.length
    return [played]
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
    .flatMap((played) => {
      const at = clockOf(played)
      return staves.flatMap(({ measures: staffMeasures }, staff) =>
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
            start: at(starts[index] ?? 0),
            end: at(starts[index + 1] ?? 0),
            measure: played,
            tick: starts[index] ?? 0,
          }))
        }),
      )
    })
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
      isGrace: true,
    }
  })
}

// A part's notes in the order they are written, each with those tied to it
// joined into it, the small notes before a note ahead of it, and in place
// of a note with an ornament, a tremolo, or a glissando, or of a spread
// chord, the notes that makes of it. With a guitar's neck, the notes a finger
// goes on to along a string are joined too. A piano's note in parentheses is
// held down and not struck, so it is left out, with those it is tied to.
function joinTied(
  events: Played[],
  instrument: Instrument,
  neck: Neck | undefined,
  figuring: Figuring,
): PerformedNote[] {
  const small: PerformedNote[] = []
  const strung = new Map<PerformedNote, Strung>()
  // The notes whose event has a figure, each with its place in its chord.
  const figures = new Map<PerformedNote, { played: Played; place: number }>()
  const silent = new Set<PerformedNote>()
  const slurs = slursOver(events)
  const starts = events.map(({ start }) => start)
  const startingAt = (moment: number) =>
    events.slice(
      countUpTo(starts, moment - SAME_TIME),
      countUpTo(starts, moment + SAME_TIME),
    )
  let tied: Tie[] = []
  for (const played of events) {
    const { event, source, end } = played
    const slur = slurs.get(played)
    const grace = graceTimes(played)
    if (grace) small.push(...graceNotes(played, grace, instrument))
    const start = grace?.note ?? played.start
    const hasFigure = isFigured(played, figuring)
    for (const [place, written] of event.notes.entries()) {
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
            !startingAt(one.from.end).some(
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
        const joined = strung.get(note)
        if (joined)
          strung.set(note, { ...joined, last: played, lastPlace: place })
      } else {
        note = { start, length: end - start, midi, instrument, source }
        if (slur) note.slur = slur
        if (written.broughtOut) note.isBroughtOut = true
        if (written.inParentheses && instrument === 'piano') silent.add(note)
        const at = { first: played, firstPlace: place }
        strung.set(note, { note, ...at, last: played, lastPlace: place })
        if (hasFigure) figures.set(note, { played, place })
      }
      if (written.tieToNext) tied.push({ note, from: played })
    }
    tied = tied.filter(({ from }) => from.end > played.start - SAME_TIME)
  }
  const performed = neck
    ? onStrings([...strung.values()], {
        next: figuring.next,
        neck,
        tempoScale: figuring.tempoScale,
        ringsPlainly: (played) => ringsPlainly(played, figuring),
      })
    : [...strung.keys()]
  return [
    ...small,
    ...performed.flatMap((note) => {
      if (silent.has(note)) return []
      const figure = figures.get(note)
      if (!figure) return [note]
      return figured(note, figure.place, figure.played, figuring)
    }),
  ]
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
  const notes = joinTied(events, part.instrument, neckOf(part), {
    keyAt: (measure) => measureMetaAt(score, measure).key,
    tempoScale,
    inMeasure: Map.groupBy(events, ({ measure }) => measure),
    ...betweenEvents(events),
  })
  const sound = part.importedSound ?? part.sound
  if (sound) for (const note of notes) note.sound = sound
  const pedals = pedalsOf(events, turns)
  holdByPedal(notes, pedals)
  const marked = events.flatMap(({ event: { dynamic }, start, end }) =>
    dynamic ? [{ dynamic, start, end }] : [],
  )
  const dynamics = marked
    .flatMap(({ dynamic, start, end }) => dynamicMarks(dynamic, start, end))
    .toSorted((a, b) => a.time - b.time)
  const accents = marked
    .filter(({ dynamic }) => isAccent(dynamic))
    .map(({ start }) => start)
  const loudnessAt = loudness(dynamics, swellsOf(events, turns))
  for (const note of notes) {
    const written = loudnessAt(note.start)
    const velocity = hasMoment(accents, note.start)
      ? accented(written ?? DEFAULT_VELOCITY)
      : written
    if (note.isBroughtOut) {
      note.velocity = broughtOut(velocity ?? DEFAULT_VELOCITY)
    } else if (velocity !== undefined) {
      note.velocity = velocity
    }
  }
  return { notes, pedals: pedals.map((pedal) => ({ part: index, ...pedal })) }
}

// The tempo a measure starts at, in quarter notes a minute: what the last
// number or words at or before it make it.
export function tempoAt(score: Score, measure: number): number {
  return tempoAtStart(score.measures, measure, (index) =>
    playedTicks(score, index),
  )
}

// The first measure in the order starts at `from`, in seconds.
function performInOrder(
  score: Score,
  order: number[],
  tempoScale: number,
  from: number,
): Performance {
  const measures = performMeasures(score, order, tempoScale, from)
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

function writtenOrder({ measures }: Score): number[] {
  return measures.map((_, measure) => measure)
}

// The measures in the order they are played. An ending may say it is for the
// 99th time, so where repeats make more of a score than the longest one has,
// which no music does, each measure is played once.
function orderOf(score: Score): number[] {
  const order = playedOrder(score.measures)
  const events = score.measures.map((_, measure) =>
    allVoices(score, measure).reduce(
      (sum, voice) => sum + voice.events.length,
      0,
    ),
  )
  const played = order.reduce((sum, measure) => sum + (events[measure] ?? 0), 0)
  return played > MOST.eventsInScore ? writtenOrder(score) : order
}

// `tempoScale` multiplies every tempo: 0.5 is half speed.
export function performScore(score: Score, tempoScale = 1): Performance {
  return performInOrder(score, orderOf(score), tempoScale, 0)
}

// More than the small notes before a note last at any tempo.
const LEAD_IN_SECONDS = 60

// The score with each measure played once, from the first to the last, as it
// stands on the page: no repeat is taken, no ending passed over, and no jump
// followed. The first measure starts late enough that small notes before its
// first beat are played before it, as they are before any other.
export function performAsPrinted(score: Score): Performance {
  return performInOrder(score, writtenOrder(score), 1, LEAD_IN_SECONDS)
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
