// A score as it sounds: repeats unrolled, ties joined, and every note
// given its time in seconds.

import {
  DYNAMIC_VELOCITIES,
  loudness,
  type DynamicMark,
  type Swell,
} from './loudness.ts'
import {
  measureMetaAt,
  voiceAt,
  type Event,
  type EventRef,
  type Hairpin,
  type Instrument,
  type Part,
  type Score,
  type Voice,
} from './model.ts'
import { DEFAULT_TEMPO, measureTempos, type TempoStep } from './pace.ts'
import { midiNumber } from './pitch.ts'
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

// The sustain pedal of a part, held down from one moment to another, in
// seconds. One that goes down as another lifts is a retake.
export type PedalSpan = { part: number; down: number; up: number }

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

// The moments the playing leaves the order the measures are written in,
// and its end. A pedal or a hairpin still open then ends there: its end is
// written somewhere the playing does not go next.
function turnsOf(measures: PerformedMeasure[]): number[] {
  return measures.flatMap((played, index) => {
    const next = measures[index + 1]
    const goesOn = next && next.measure === played.measure + 1
    return goesOn ? [] : [played.start + played.length]
  })
}

// What the marks that run from one event to another come to in a part's
// playing: when its pedal is down, and where its hairpins swell.
type Spans = { pedals: Omit<PedalSpan, 'part'>[]; swells: Swell[] }

// Pedals that are down at the same time in two voices are one pedal.
function asOnePedal(pedals: Spans['pedals']): Spans['pedals'] {
  const joined: Spans['pedals'] = []
  for (const pedal of pedals.toSorted((a, b) => a.down - b.down)) {
    const last = joined.at(-1)
    if (last && pedal.down < last.up - SAME_TIME) {
      last.up = Math.max(last.up, pedal.up)
    } else {
      joined.push({ ...pedal })
    }
  }
  return joined
}

// The pedal holds a note whose key is let go while it is down, until it
// lifts. A retake lets go of what the pedal before it held: the pedal that
// goes down as a note ends does not catch it.
function heldByPedal(notes: PerformedNote[], pedals: Spans['pedals']): void {
  for (const note of notes) {
    const end = note.start + note.length
    const holding = pedals.find(
      ({ down, up }) => down < end - SAME_TIME && up > end + SAME_TIME,
    )
    if (holding) note.sounds = holding.up - note.start
  }
}

function performPart(
  part: Part,
  index: number,
  measures: PerformedMeasure[],
): { notes: PerformedNote[]; pedals: PedalSpan[] } {
  const performed: PerformedNote[] = []
  const events = playedEvents(part, index, measures)
  const turns = turnsOf(measures)
  const endOf = (start: number, end = Infinity) =>
    Math.min(end, turns.find((turn) => turn > start + SAME_TIME) ?? end)
  let tied: Tie[] = []
  // The voices that are inside a slur as the events go by, and for those
  // with the pedal down or under a hairpin, since when.
  const slurring = new Set<string>()
  const pedalling = new Map<string, number>()
  const swelling = new Map<string, { start: number; hairpin: Hairpin }>()
  const spans: Spans = { pedals: [], swells: [] }
  const dynamics: DynamicMark[] = []
  for (const played of events) {
    const { event, source, start, end } = played
    const voice = `${source.staff}:${source.voice}`
    const fromBefore = slurring.has(voice)
    if (event.slurEnd) slurring.delete(voice)
    if (event.slurStart) slurring.add(voice)
    const toNext = slurring.has(voice)
    const slur = fromBefore || toNext ? { fromBefore, toNext } : undefined
    if (event.dynamic) {
      dynamics.push({
        time: start,
        velocity: DYNAMIC_VELOCITIES[event.dynamic],
      })
    }
    // A pedal or a hairpin that is still open where the next one starts,
    // or where this event ends it, stops there.
    const down = pedalling.get(voice)
    const closesPedal = event.pedalStart
      ? start
      : event.pedalEnd
        ? end
        : undefined
    if (down !== undefined && closesPedal !== undefined) {
      spans.pedals.push({ down, up: endOf(down, closesPedal) })
      pedalling.delete(voice)
    }
    const swell = swelling.get(voice)
    const closesSwell = event.hairpinStart
      ? start
      : event.hairpinEnd
        ? end
        : undefined
    if (swell && closesSwell !== undefined) {
      spans.swells.push({ ...swell, end: endOf(swell.start, closesSwell) })
      swelling.delete(voice)
    }
    if (event.pedalStart) {
      if (event.pedalEnd) spans.pedals.push({ down: start, up: end })
      else pedalling.set(voice, start)
    }
    if (event.hairpinStart) {
      const opened = { start, hairpin: event.hairpinStart }
      if (event.hairpinEnd) spans.swells.push({ ...opened, end })
      else swelling.set(voice, opened)
    }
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
  for (const down of pedalling.values()) {
    spans.pedals.push({ down, up: endOf(down) })
  }
  for (const swell of swelling.values()) {
    spans.swells.push({ ...swell, end: endOf(swell.start) })
  }
  const pedals = asOnePedal(spans.pedals)
  heldByPedal(performed, pedals)
  const loudnessAt = loudness(dynamics, spans.swells)
  for (const note of performed) {
    const velocity = loudnessAt(note.start)
    if (velocity !== undefined) note.velocity = velocity
  }
  return {
    notes: performed,
    pedals: pedals.map((pedal) => ({ part: index, ...pedal })),
  }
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
  const parts = score.parts.map((part, index) =>
    performPart(part, index, measures),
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
