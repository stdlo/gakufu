// The marks printed over or under a note or rest besides its
// articulations: a keyboard player's finger numbers, a guitarist's plucking
// fingers, ornaments, and fermatas. Which stand on which side, and how much room they
// may need, worked out from the notes alone so a system's height is known
// before it is drawn.

import {
  clefsOfEvents,
  durationTicks,
  fermataSide,
  fingerSide,
  legatoSlurs,
  MAX_VOICES,
  midiNumber,
  pluckSide,
  slashLine,
  staffLine,
  TICKS_PER_QUARTER,
  voicesIn,
  type Alter,
  type Clef,
  type Event,
  type Hand,
  type Instrument,
  type MeasureMeta,
  type OrnamentKind,
  type Side,
  type StaffMeasure,
} from '@gakufu/core'
import { BEND_HEIGHT } from './bends.ts'
import { beamGoesUp, beamOver, beamRuns } from './beams.ts'
import { bracketSide, tupletRuns } from './tuplets.ts'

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
export const CIRCLED_FINGER_HEIGHT = 1.6
export const PLUCK_HEIGHT = 1.3
export const FERMATA_HEIGHT = 1.5
// A trill's letters are taller than the sign of a mordent or a turn, and
// the accidental over any of them is small.
export const ORNAMENT_HEIGHT: Record<OrnamentKind, number> = {
  trill: 1.5,
  mordent: 1.4,
  invertedMordent: 1,
  turn: 1,
  invertedTurn: 1,
}
export const ORNAMENT_SIGN_HEIGHT = 1.9
export const MARK_GAP = 0.5
// The room a tuplet's number takes, with its bracket.
const TUPLET_HEIGHT = 1.7
// The most a beam lengthens a stem, an articulation takes, and a slur
// rises over the notes under it, in spaces.
const BEAM_SLACK = 1.5
const ARTICULATION_ROOM = 1.5
const SLUR_ROOM = 2
// How far a sharp or a flat before a head stands over or under the middle
// of the head, which is farther than the head does.
const SIGN_REACH = 1.8
const HEAD_REACH = 0.5
const SLASH_REACH = 1
// How far a rest shifted for a second voice reaches out of the staff.
const SHIFTED_REST = 1.5

// Whose hand and voice a note or rest is in, which decides the sides of its
// marks. The hand is a piano's.
export type MarkPlace = {
  instrument: Instrument
  hand: Hand
  voice: number
  voices: number
}

export type WrittenMark =
  | { kind: 'finger'; text: string; isCircled?: true }
  | { kind: 'pluck'; text: string }
  | { kind: 'bend' }
  | { kind: 'ornament'; ornament: OrnamentKind }
  | { kind: 'ornamentSign'; alter: Alter }
  | { kind: 'fermata' }
export type MarkKind = WrittenMark['kind']

// A guitar's bend goes up beside its note, over the stem and the staff.
function bendOn({ notes }: Event, side: Side): WrittenMark[] {
  return side === 'above' && notes.some(({ bend }) => bend)
    ? [{ kind: 'bend' }]
    : []
}

// An ornament is over its note whichever way the stem points, with its
// accidental over it.
function ornamentOn({ ornament }: Event, side: Side): WrittenMark[] {
  if (!ornament || side === 'below') return []
  return [
    { kind: 'ornament', ornament: ornament.kind },
    ...(ornament.alter === undefined
      ? []
      : [{ kind: 'ornamentSign' as const, alter: ornament.alter }]),
  ]
}

// The marks on one side of a note or rest, from the nearest to it outward.
// The numbers of a chord read as its notes do, the lowest note's at the
// bottom, a bend is nearest its note, an ornament is outside the fingers, and a fermata is outside
// everything.
export function marksOn(
  event: Event,
  side: Side,
  place: MarkPlace,
): WrittenMark[] {
  const upward = event.notes.toSorted((a, b) => midiNumber(a) - midiNumber(b))
  const outward = side === 'above' ? upward : upward.toReversed()
  const fingers =
    place.instrument === 'piano'
      ? outward.filter((note) => fingerSide(note, place) === side)
      : []
  const plucks = outward.filter((note) => pluckSide(note, place.voice) === side)
  const isHeld = event.fermata && fermataSide(event, place.voice) === side
  return [
    ...bendOn(event, side),
    ...fingers.flatMap(({ finger, fingerCircled }) =>
      finger === undefined
        ? []
        : [
            {
              kind: 'finger' as const,
              text: String(finger),
              ...(fingerCircled && { isCircled: true as const }),
            },
          ],
    ),
    ...plucks.flatMap(({ pluck }) =>
      pluck ? [{ kind: 'pluck' as const, text: pluck }] : [],
    ),
    ...ornamentOn(event, side),
    ...(isHeld ? [{ kind: 'fermata' as const }] : []),
  ]
}

function heightOf(mark: WrittenMark): number {
  switch (mark.kind) {
    case 'finger':
      return mark.isCircled ? CIRCLED_FINGER_HEIGHT : FINGER_HEIGHT
    case 'pluck':
      return PLUCK_HEIGHT
    case 'bend':
      return BEND_HEIGHT
    case 'ornament':
      return ORNAMENT_HEIGHT[mark.ornament]
    case 'ornamentSign':
      return ORNAMENT_SIGN_HEIGHT
    case 'fermata':
      return FERMATA_HEIGHT
  }
}

// A note or rest with its clef and place, which way the stems under its
// beam go, where a beam's run says, and whether a sharp, flat, or natural
// stands before one of its heads, where the caller has worked that out.
type Placed = {
  event: Event
  clef: Clef
  at: MarkPlace
  beamUp?: boolean
  hasSign?: boolean
}

const OTHER_SIDE: Record<Side, Side> = { above: 'below', below: 'above' }

function linesOf({ event, clef, at }: Placed): number[] {
  if (event.slash) return [slashLine(at.voice, at.voices)]
  return event.notes.map((note) => staffLine(clef, note))
}

function isBeamed({ duration }: Event): boolean {
  return durationTicks({ base: duration.base, dots: 0 }) < TICKS_PER_QUARTER
}

// Whether a note's stem may point to a side. A beam turns the stems under
// it the way most of its notes lie from the middle line.
function mayPointTo(placed: Placed, side: Side): boolean {
  const { event, at, beamUp } = placed
  const lines = linesOf(placed)
  const isStemless = event.duration.base === 'whole' || event.slash === 'beat'
  if (lines.length === 0 || isStemless) return false
  if (at.voices > 1) return (at.voice === 0) === (side === 'above')
  if (isBeamed(event))
    return beamUp === undefined || beamUp === (side === 'above')
  const middle = (Math.min(...lines) + Math.max(...lines)) / 2
  return side === 'above' ? middle >= 4 : middle <= 4
}

// How far a stem may reach from the middle of its note's head. One starts at
// the end of a slash.
function stemOf({ slash }: Event): number {
  return slash ? SLASH_REACH + STEM : STEM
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
    ? stemOf(event) + (isBeamed(event) ? BEAM_SLACK : 0)
    : 0
  // Articulations stand by the heads, on the side the stem leaves free.
  const isStemSide =
    mayPointTo(placed, side) && !mayPointTo(placed, OTHER_SIDE[side])
  const articulations = isStemSide ? 0 : (event.articulations ?? []).length
  // Any head may have a sign before it, unless it is known that none has.
  const signed = placed.hasSign === false ? HEAD_REACH : SIGN_REACH
  const heads = event.slash ? SLASH_REACH : signed
  return (
    Math.max(0, outermost / 2 + Math.max(heads, stem)) +
    articulations * ARTICULATION_ROOM
  )
}

// The slurs of a voice across a system, each as the notes it runs over, those
// over a guitar's hammer-ons, pull-offs, and slides among them. One that comes from the system before starts with the system.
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
  return [...spans, ...legatoSpans(events)]
}

// The same of the slurs over a guitar's hammer-ons, pull-offs, and slides
// alone.
function legatoSpans(events: Placed[]): Placed[][] {
  return legatoSlurs(events.map(({ event }) => event)).map(({ from, to }) =>
    events.slice(Math.max(0, from), to + 1),
  )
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

// The room marks take one outside the other, each with its gap.
function stackHeight(marks: WrittenMark[]): number {
  return marks.reduce((height, mark) => height + MARK_GAP + heightOf(mark), 0)
}

// Whether a tuplet has its bracket on a side, which it has only when no beam
// joins its notes.
function hasBracket(tuplet: Placed[], side: Side): boolean {
  const [first] = tuplet
  return (
    first !== undefined &&
    side === bracketSide(first.at.voice, first.at.voices) &&
    !tuplet.every(({ event }) => isBeamed(event))
  )
}

// Whether a tuplet's number may stand on a side. Beamed notes have it by their
// stems.
function mayHoldTuplet(tuplet: Placed[], side: Side): boolean {
  return (
    hasBracket(tuplet, side) ||
    tuplet.some((placed) => isBeamed(placed.event) && mayPointTo(placed, side))
  )
}

// The notes and rests of one voice of a staff across a system, and the
// tuplets among them.
function eventsOf(
  measures: StaffMeasure[],
  metas: MeasureMeta[],
  place: Omit<MarkPlace, 'voices'>,
  signed?: ReadonlySet<Event>,
): { events: Placed[]; tuplets: Placed[][] } {
  const inMeasures = measures.map((measure, index) => {
    const here = { ...place, voices: voicesIn(measure) }
    const voice = measure.voices[place.voice]
    const written = voice?.events ?? []
    const clefs = voice ? clefsOfEvents(measure, voice) : []
    const events: Placed[] = written.map((event, at) => ({
      event,
      clef: clefs[at] ?? measure.clef,
      at: here,
      ...(signed ? { hasSign: signed.has(event) } : {}),
    }))
    const time = metas[index]?.time
    for (const { from, to } of time
      ? beamRuns({ events: written }, time)
      : []) {
      const run = events.slice(from, to)
      const beamUp = beamGoesUp(run.flatMap(linesOf))
      for (const placed of run) placed.beamUp = beamUp
    }
    const tuplets = tupletRuns(written).map(({ from, to }) =>
      events.slice(from, to),
    )
    return { events, tuplets }
  })
  return {
    events: inMeasures.flatMap(({ events }) => events),
    tuplets: inMeasures.flatMap(({ tuplets }) => tuplets),
  }
}

// How far the marks and tuplets of one voice may reach on a side.
function voiceReach(
  { events, tuplets }: { events: Placed[]; tuplets: Placed[][] },
  side: Side,
): number {
  const spans = slurSpans(events)
  const marks = (placed: Placed) => marksOn(placed.event, side, placed.at)
  const isHeld = (placed: Placed) =>
    marks(placed).some(({ kind }) => kind === 'fermata')
  const pastFingers = (placed: Placed) => {
    const slurs = spans
      .filter((span) => span.includes(placed))
      .map((span) => slurReach(span, side))
    const fingers = marks(placed).filter(({ kind }) => kind !== 'fermata')
    return Math.max(reachOf(placed, side), ...slurs) + stackHeight(fingers)
  }
  // A tuplet's number stands out past the fingers of all its notes.
  const around = tuplets
    .filter((tuplet) => mayHoldTuplet(tuplet, side))
    .map((tuplet) => ({
      tuplet,
      reach: Math.max(...tuplet.map(pastFingers)) + MARK_GAP + TUPLET_HEIGHT,
    }))
  const reaches = events.map((placed, index) => {
    if (marks(placed).length === 0) return 0
    const own = around.find(({ tuplet }) => tuplet.includes(placed))
    const from = own?.reach ?? pastFingers(placed)
    if (!isHeld(placed)) return from
    // Where notes stand close, a fermata reaches over the ones beside its own,
    // and those of two in a row take turns to stand farther out.
    const beside = events.filter((_, other) => Math.abs(other - index) === 1)
    return (
      Math.max(from, ...beside.map(pastFingers)) +
      (beside.some(isHeld) ? 2 : 1) * (MARK_GAP + FERMATA_HEIGHT)
    )
  })
  // The side of a number by a beam is not known yet. With no marks by its
  // notes, it stands in the room every staff has.
  const brackets = around
    .filter(({ tuplet }) => hasBracket(tuplet, side))
    .map(({ reach }) => reach)
  return Math.max(0, ...reaches, ...brackets)
}

// How far the marks and tuplets of a staff may reach over and under it on one
// system, in spaces out from its top and bottom lines. `signed` has the
// notes that show a sharp, flat, or natural, where the caller knows them:
// without it any note may.
export function marksReach(
  measures: StaffMeasure[],
  metas: MeasureMeta[],
  place: Pick<MarkPlace, 'instrument' | 'hand'>,
  signed?: ReadonlySet<Event>,
): Record<Side, number> {
  const voices = Array.from({ length: MAX_VOICES }, (_, voice) =>
    eventsOf(measures, metas, { ...place, voice }, signed),
  )
  const reach = (side: Side) =>
    Math.max(...voices.map((voice) => voiceReach(voice, side)))
  return { above: reach('above'), below: reach('below') }
}

// How far the slurs and articulations of a staff's notes may reach over and
// under it on one system, in spaces out from its top and bottom lines,
// whether or not a mark stands by them.
export function curvesReach(
  measures: StaffMeasure[],
  metas: MeasureMeta[],
  place: Pick<MarkPlace, 'instrument' | 'hand'>,
  signed?: ReadonlySet<Event>,
): Record<Side, number> {
  const voices = Array.from({ length: MAX_VOICES }, (_, voice) =>
    eventsOf(measures, metas, { ...place, voice }, signed),
  )
  const reach = (side: Side) =>
    Math.max(
      0,
      ...voices.flatMap(({ events }) => [
        ...slurSpans(events).map((span) => slurReach(span, side)),
        ...events
          .filter(({ event }) => event.articulations?.length)
          .map((placed) => reachOf(placed, side)),
      ]),
    )
  return { above: reach('above'), below: reach('below') }
}

// The room every staff has over and under its notes, whatever stands there.
const ROOM_BY_NOTES = 2

// How much more room than every staff has the slurs over a guitar's
// hammer-ons, pull-offs, and slides need over it and under it on one system,
// in spaces. Those are drawn over every stem that points up, and there is
// nothing else by their notes that would make the room.
export function legatosReach(
  measures: StaffMeasure[],
  metas: MeasureMeta[],
  place: Pick<MarkPlace, 'instrument' | 'hand'>,
): Record<Side, number> {
  const spans = Array.from({ length: MAX_VOICES }, (_, voice) =>
    legatoSpans(eventsOf(measures, metas, { ...place, voice }).events),
  ).flat()
  const reach = (side: Side) =>
    Math.max(0, ...spans.map((span) => slurReach(span, side) - ROOM_BY_NOTES))
  return { above: reach('above'), below: reach('below') }
}

// From the end of a beam to the far side of the number of the tuplet under
// it, and how far out of the staff such a beam counts as ending at the least,
// in spaces: where VexFlow puts the number.
const NUMBER_ROOM = 2
const NEAREST_BEAM = 1

// How far one tuplet of a voice reaches, and on which side of its staff. With
// a beam over all its notes it is a number at their stems, and without one a
// bracket.
function tupletReach(
  tuplet: Placed[],
  beamed: Placed[] | undefined,
): { side: Side; reach: number } {
  const [first] = tuplet
  const { voice, voices } = first?.at ?? { voice: 0, voices: 1 }
  if (!beamed) {
    const side = bracketSide(voice, voices)
    const reaches = tuplet.map((placed) => reachOf(placed, side))
    return { side, reach: Math.max(...reaches) + MARK_GAP + TUPLET_HEIGHT }
  }
  const lines = beamed.flatMap(linesOf)
  const goesUp = voices > 1 ? voice === 0 : beamGoesUp(lines)
  const outermost = goesUp ? -Math.min(...lines) : Math.max(...lines) - 8
  return {
    side: goesUp ? 'above' : 'below',
    reach: Math.max(NEAREST_BEAM, outermost / 2 + STEM) + NUMBER_ROOM,
  }
}

// How far the numbers and brackets of a staff's tuplets reach over and under
// it on one system, in spaces out from its top and bottom lines.
export function tupletsReach(
  measures: StaffMeasure[],
  metas: MeasureMeta[],
  place: Pick<MarkPlace, 'instrument' | 'hand'>,
  signed?: ReadonlySet<Event>,
): Record<Side, number> {
  const reach = { above: 0, below: 0 }
  measures.forEach((measure, index) => {
    const time = metas[index]?.time
    const voices = voicesIn(measure)
    measure.voices.forEach((written, voice) => {
      const runs = tupletRuns(written.events)
      if (!time || runs.length === 0) return
      const at = { ...place, voice, voices }
      const clefs = clefsOfEvents(measure, written)
      const events = written.events.map((event, index) => ({
        event,
        clef: clefs[index] ?? measure.clef,
        at,
        ...(signed ? { hasSign: signed.has(event) } : {}),
      }))
      const beams = beamRuns(written, time)
      for (const { from, to } of runs) {
        const beam = beamOver(beams, { from, to })
        const own = tupletReach(
          events.slice(from, to),
          beam && events.slice(beam.from, beam.to),
        )
        reach[own.side] = Math.max(reach[own.side], own.reach)
      }
    })
  })
  return reach
}
