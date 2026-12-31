// The marks printed over or under a note or rest besides its
// articulations: a keyboard player's finger numbers, a guitarist's plucking
// fingers, ornaments, and fermatas. Which stand on which side, and how tall
// each is.

import {
  fermataSide,
  fingerSide,
  midiNumber,
  pluckSide,
  type Alter,
  type Event,
  type Hand,
  type Instrument,
  type OrnamentKind,
  type Side,
} from '@gakufu/core'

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

// Whose hand and voice a note or rest is in, which decides the sides of its
// marks. The hand is a piano's.
export type MarkPlace = {
  instrument: Instrument
  hand: Hand
  voice: number
  voices: number
}

// `note` is which of the event's notes a finger is for.
export type WrittenMark =
  | { kind: 'finger'; text: string; note: number; isCircled?: true }
  | { kind: 'pluck'; text: string; note: number }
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
// bottom, a bend is nearest its note, an ornament is outside the fingers, and
// a fermata is outside everything.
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
    ...fingers.flatMap((note) =>
      note.finger === undefined
        ? []
        : [
            {
              kind: 'finger' as const,
              text: String(note.finger),
              note: event.notes.indexOf(note),
              ...(note.fingerCircled && { isCircled: true as const }),
            },
          ],
    ),
    ...plucks.flatMap((note) =>
      note.pluck
        ? [
            {
              kind: 'pluck' as const,
              text: note.pluck,
              note: event.notes.indexOf(note),
            },
          ]
        : [],
    ),
    ...ornamentOn(event, side),
    ...(isHeld ? [{ kind: 'fermata' as const }] : []),
  ]
}
