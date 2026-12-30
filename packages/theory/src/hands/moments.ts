// What a staff plays one moment after another, for telling where the hand
// that plays it stays put.

import {
  chordsByTick,
  durationTicks,
  FRETS_IN_REACH,
  legatoPairs,
  measureMetaAt,
  measureTicks,
  neckOf,
  partAt,
  staffMeasureAt,
  tremoloEnds,
  type Event,
  type EventRef,
  type MeasureRef,
  type Neck,
  type Note,
  type Score,
  type StaffTime,
  type TimeSignature,
} from '@gakufu/core'

export type Struck = {
  at: EventRef
  notes: Note[]
  // Everything struck when the event is, by voice, which a guitarist places
  // together.
  among: Note[][]
  end: number
  // The hand goes on to these from the notes before them without a new
  // shape: along strings that ring, or to and fro in a tremolo.
  isLed?: true
}

export type Moment = StaffTime & {
  // The events that start then, in the order of their voices, and those that
  // the same shape of the hand plays after them. The tick at which one ends is
  // counted from the same measure's start.
  events: Struck[]
  // The chord symbol that stands there.
  symbol?: string
  // How weak a place of the measure it is for a hand to move at: 0 at the
  // barline, 1 on the middle beat, 2 on another beat, and 3 off the beat.
  weakness: number
}

function weaknessOf(tick: number, time: TimeSignature): number {
  if (tick === 0) return 0
  const whole = measureTicks(time)
  if (time.beats % 2 === 0 && tick === whole / 2) return 1
  return tick % (whole / time.beats) === 0 ? 2 : 3
}

// The last events that a voice's hand played, for those it plays without
// moving: the one before, and for a guitar the notes a finger may go on from.
type Before = {
  event: Event
  moment: Moment
  // The frets on each string that a finger has gone through without a new
  // stroke, for each note of the event.
  frets: Map<Note, number[]>
}

// Whether a hand that stays where it is can reach all of these frets.
function isInOneReach(frets: number[]): boolean {
  const pressed = frets.filter((fret) => fret > 0)
  return Math.max(...pressed) - Math.min(...pressed) < FRETS_IN_REACH
}

// The notes of an event that the hand plays from the shape it has: those a
// finger goes on to along a string, from a note it can hold down with them.
function ledFrom(
  before: Before | undefined,
  event: Event,
  neck: Neck | undefined,
): { notes: Note[]; frets: Map<Note, number[]> } {
  const frets = new Map<Note, number[]>()
  const pairs = before && neck ? legatoPairs(before.event, event, neck) : []
  for (const { from, to, frets: fret } of pairs) {
    const [source, note] = [before?.event.notes[from], event.notes[to]]
    if (!source || !note) continue
    const through = before?.frets.get(source) ?? [fret.from]
    const all = [...through, fret.to]
    if (isInOneReach(all)) frets.set(note, all)
  }
  return { notes: event.notes.filter((note) => frets.has(note)), frets }
}

// The moments of one measure of a staff. `before` has what each voice played
// last, and is left with what it plays last here.
function momentsOf(
  score: Score,
  ref: MeasureRef,
  before: Map<number, Before>,
): Moment[] {
  const { part, measure } = ref
  const { time } = measureMetaAt(score, measure)
  const neck = neckOf(partAt(score, part))
  const moments = new Map<number, Moment>()
  const inStaff = staffMeasureAt(score, ref)
  const { voices } = inStaff
  const together = chordsByTick(inStaff)
  for (const [voice, { events }] of voices.entries()) {
    const pairs = tremoloEnds(events)
    let tick = 0
    for (const [index, event] of events.entries()) {
      const { notes, duration, chordSymbol } = event
      const at = { ...ref, voice, event: index }
      const among = together.get(tick) ?? []
      const end = tick + durationTicks(duration)
      const last = before.get(voice)
      // The two notes of a tremolo between them are played in turn, so the
      // hand is over both.
      const isTogether = pairs[index] === 'stop' && !chordSymbol
      const led = chordSymbol ? undefined : ledFrom(last, event, neck)
      const own = isTogether
        ? []
        : notes.filter((note) => !led?.notes.includes(note))
      const goneOnTo = isTogether ? notes : (led?.notes ?? [])
      if (last && goneOnTo.length > 0) {
        last.moment.events.push({
          at,
          notes: goneOnTo,
          among,
          end,
          isLed: true,
        })
      }
      // A rest leaves the hand where it is, unless it has a chord's name.
      let moment = last?.moment
      if (own.length > 0 || chordSymbol) {
        moment = moments.get(tick) ?? {
          measure,
          tick,
          events: [],
          weakness: weaknessOf(tick, time),
        }
        moment.events.push({ at, notes: own, among, end })
        moment.symbol ??= chordSymbol
        moments.set(tick, moment)
      }
      if (moment && notes.length > 0) {
        before.set(voice, { event, moment, frets: led?.frets ?? new Map() })
      } else {
        before.delete(voice)
      }
      tick = end
    }
  }
  return [...moments.values()].toSorted((a, b) => a.tick - b.tick)
}

// The moments of a staff in some of its measures, from the first up to the
// one before the last given.
export function staffMoments(
  score: Score,
  staff: Pick<MeasureRef, 'part' | 'staff'>,
  from: number,
  to: number,
): Moment[] {
  const count = Math.max(0, Math.min(to, score.measures.length) - from)
  const before = new Map<number, Before>()
  return Array.from({ length: count }, (_, index) =>
    momentsOf(score, { ...staff, measure: from + index }, before),
  ).flat()
}

// The events that began before a moment and are still held at it. None is held
// over a barline: a tie writes it again there.
export function ringingAt(moments: Moment[], index: number): Struck[] {
  const now = moments[index]
  if (!now) return []
  return moments
    .slice(0, index)
    .filter(({ measure }) => measure === now.measure)
    .flatMap(({ events }) => events.filter(({ end }) => end > now.tick))
}
