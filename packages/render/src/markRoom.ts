// The marks printed over or under a note or rest besides its
// articulations: a keyboard player's finger numbers, a guitarist's plucking
// fingers, and fermatas. Which stand on which side, and how much room they
// may need, worked out from the notes alone so a system's height is known
// before it is drawn.

import {
  durationTicks,
  fermataSide,
  fingerSide,
  midiNumber,
  pluckSide,
  staffLine,
  TICKS_PER_QUARTER,
  type Clef,
  type Event,
  type Instrument,
  type Side,
  type StaffMeasure,
} from '@gakufu/core'

// How far a stem reaches from its note's head, in spaces.
const STEM = 3.5

// A fingering's letters are 1.3 staff spaces high, between LilyPond's size
// and MuseScore's, so the numbers beside a chord's heads, a third apart,
// stay apart.
export const FINGER_SIZE = '13px'

// The room each mark over or under a note takes, in spaces: a finger's
// number, a plucking finger's letter with its tail, and a fermata, with
// this gap between one and the next.
export const FINGER_HEIGHT = 1
export const PLUCK_HEIGHT = 1.3
export const FERMATA_HEIGHT = 1.5
export const MARK_GAP = 0.5
// The most a beam lengthens a stem, an articulation takes, and a slur
// rises over the notes under it, in spaces.
const BEAM_SLACK = 1.5
const ARTICULATION_ROOM = 1.5
const SLUR_ROOM = 2
// How far a sharp or a flat before a head stands over or under the middle
// of the head, which is farther than the head does.
const SIGN_REACH = 1.8
// How far a rest shifted for a second voice reaches out of the staff.
const SHIFTED_REST = 1.5

// A note's or rest's place among the staves and voices, which decides the
// sides of its marks.
export type MarkPlace = {
  instrument: Instrument
  staff: number
  voice: number
  voices: number
}

export type MarkKind = 'finger' | 'pluck' | 'fermata'

// The marks on one side of a note or rest, from the nearest to it outward.
// The numbers of a chord read as its notes do, the lowest note's at the
// bottom, and a fermata is outside everything.
export function marksOn(
  event: Event,
  side: Side,
  place: MarkPlace,
): { kind: MarkKind; text: string }[] {
  const upward = event.notes.toSorted((a, b) => midiNumber(a) - midiNumber(b))
  const outward = side === 'above' ? upward : upward.toReversed()
  const fingers =
    place.instrument === 'piano'
      ? outward.filter((note) => fingerSide(note, place) === side)
      : []
  const plucks = outward.filter((note) => pluckSide(note, place.voice) === side)
  const isHeld = event.fermata && fermataSide(event, place.voice) === side
  return [
    ...fingers.flatMap(({ finger }) =>
      finger === undefined
        ? []
        : [{ kind: 'finger' as const, text: String(finger) }],
    ),
    ...plucks.flatMap(({ pluck }) =>
      pluck ? [{ kind: 'pluck' as const, text: pluck }] : [],
    ),
    ...(isHeld ? [{ kind: 'fermata' as const, text: '' }] : []),
  ]
}

const MARK_HEIGHT: Record<MarkKind, number> = {
  finger: FINGER_HEIGHT,
  pluck: PLUCK_HEIGHT,
  fermata: FERMATA_HEIGHT,
}

type Placed = { event: Event; clef: Clef; at: MarkPlace }

const OTHER_SIDE: Record<Side, Side> = { above: 'below', below: 'above' }

function linesOf({ event, clef }: Placed): number[] {
  return event.notes.map((note) => staffLine(clef, note))
}

function isBeamed({ duration }: Event): boolean {
  return durationTicks(duration) < TICKS_PER_QUARTER
}

// Whether a note's stem may point to a side. Which way a beam turns its
// stems is only known once it is drawn, so a beamed note's may point
// either way.
function mayPointTo(placed: Placed, side: Side): boolean {
  const { event, at } = placed
  const lines = linesOf(placed)
  if (lines.length === 0 || event.duration.base === 'whole') return false
  if (at.voices > 1) return (at.voice === 0) === (side === 'above')
  if (isBeamed(event)) return true
  const middle = (Math.min(...lines) + Math.max(...lines)) / 2
  return side === 'above' ? middle >= 4 : middle <= 4
}

// The farthest a note's or rest's own shapes may reach on a side, in
// spaces out from the staff's line on that side: its heads with their
// signs, its stem as long as a beam may make it, and its articulations.
function reachOf(placed: Placed, side: Side): number {
  const { event, at } = placed
  const lines = linesOf(placed)
  if (lines.length === 0) return at.voices > 1 ? SHIFTED_REST : 0
  // Half spaces out from the staff's line on this side.
  const outermost =
    side === 'above' ? -Math.min(...lines) : Math.max(...lines) - 8
  const stem = mayPointTo(placed, side)
    ? STEM + (isBeamed(event) ? BEAM_SLACK : 0)
    : 0
  // Articulations stand by the heads, on the side the stem leaves free.
  const isStemSide =
    mayPointTo(placed, side) && !mayPointTo(placed, OTHER_SIDE[side])
  const articulations = isStemSide ? 0 : (event.articulations ?? []).length
  return (
    Math.max(0, outermost / 2 + Math.max(SIGN_REACH, stem)) +
    articulations * ARTICULATION_ROOM
  )
}

// The slurs of a voice across a system, each as the notes it runs over.
// One that comes from the system before starts with the system.
function slurSpans(events: Placed[]): Placed[][] {
  const spans: Placed[][] = []
  let from: number | undefined = 0
  events.forEach(({ event }, index) => {
    if (event.slurEnd) {
      spans.push(events.slice(from ?? index, index + 1))
      from = undefined
    }
    if (event.slurStart) from = index
  })
  if (from !== undefined && from > 0) spans.push(events.slice(from))
  return spans
}

// How far a slur may reach on a side over each of its notes, or 0 when it
// lies on the other side. It lies along the heads when all its stems go
// one way, and over the notes when they are mixed.
function slurReach(span: Placed[], side: Side): number {
  const mayLieHere =
    side === 'above'
      ? span.some((placed) => mayPointTo(placed, 'below'))
      : span.every(
          (placed) =>
            mayPointTo(placed, 'above') || !mayPointTo(placed, 'below'),
        )
  if (!mayLieHere) return 0
  return Math.max(...span.map((placed) => reachOf(placed, side))) + SLUR_ROOM
}

// How far the marks of a staff's notes may reach over and under it on one
// system, in spaces out from its top and bottom lines.
export function marksReach(
  measures: StaffMeasure[],
  place: Pick<MarkPlace, 'instrument' | 'staff'>,
): Record<Side, number> {
  const reach = { above: 0, below: 0 }
  for (let voice = 0; voice < 2; voice += 1) {
    const events = measures.flatMap(({ clef, voices }) => {
      const sounding = voices.filter((one) => one.events.length > 0).length
      const at = { ...place, voice, voices: sounding }
      return (voices[voice]?.events ?? []).map((event) => ({ event, clef, at }))
    })
    const spans = slurSpans(events)
    for (const side of ['above', 'below'] as const) {
      for (const placed of events) {
        const marks = marksOn(placed.event, side, placed.at)
        if (marks.length === 0) continue
        const stack = marks.reduce(
          (height, { kind }) => height + MARK_GAP + MARK_HEIGHT[kind],
          0,
        )
        const slurs = spans
          .filter((span) => span.includes(placed))
          .map((span) => slurReach(span, side))
        const from = Math.max(reachOf(placed, side), ...slurs)
        reach[side] = Math.max(reach[side], from + stack)
      }
    }
  }
  return reach
}
