// The fingers a pianist's hand would take a passage with: of all the ways to
// play it, the one that costs least from its first note to its last.
//
// The costs are the rules of Parncutt and others' model for a line (1997),
// with the change for chords that Al Kasimi, Nichols, and Raphael made to it
// (2007): a chord costs what its neighbouring fingers do, and going from one
// to the next what each finger does on the average. How much each rule costs is
// set so that the answers are those of method books and fingered editions.

import type { Hand } from '@gakufu/core'
import { modulo } from '../pitchClass.ts'
import { shiftFor, strainOf, WIDEST_REACH, type PianoFinger } from './reach.ts'

export type PlayedKey = {
  midi: number
  // The finger the score gives it.
  finger?: PianoFinger
  // It is down already, from a note that is still held.
  isHeld?: boolean
}

// The keys that are down at one moment.
export type Handful = {
  keys: PlayedKey[]
  // The hand was off the keys before it, and could go anywhere.
  isAfterRest?: boolean
  // The key's own note, in semitones above C.
  tonic?: number
}

// A key as the hand meets it: its place is counted from the thumb's side.
type Key = {
  index: number
  place: number
  isBlack: boolean
  isHeld: boolean
  isTonic: boolean
  given?: PianoFinger
}

type Moment = { keys: Key[]; isAfterRest: boolean }

// A finger for each key from the thumb's side, or none on some.
type Grip = { fingers: (PianoFinger | undefined)[]; cost: number }

type Placed = { finger: PianoFinger; key: Key }

const FINGERS: readonly PianoFinger[] = [1, 2, 3, 4, 5]
const BLACK_KEYS = new Set([1, 3, 6, 8, 10])

// The fourth finger is the weakest in a line. In a chord it is passed over
// only where another finger does as well.
const FOURTH_ALONE = 1.5
const FOURTH_IN_TWO = 0.5
const FOURTH_IN_CHORD = 1.5
// A chord of thirds is learned as 1 3 5, or 1 2 3 5 with four notes, whatever
// comes before it.
const FOURTH_IN_THIRDS = 5
const THUMB_ON_BLACK_IN_CHORD = 2
// Two notes a fourth apart or more are held from the thumb, which leaves
// fingers for what comes next.
const WIDE_WITHOUT_THUMB = 10
const WIDE = 5
// Of the fingers that reach the other note, those past the second lie nearer it.
const SECOND_ON_WIDE = 0.5
// Three notes a fifth apart or more are held out to the little finger.
const OPEN_WITHOUT_FIFTH = 2
const OPEN = 7

// The short fingers are kept off a black key in a run, where the hand would
// have to go in among the black keys and out again.
const STEP = 2
const THUMB_ON_BLACK = 10
const FIFTH_ON_BLACK = 3

// Passing the thumb under a finger, or a finger over it. A finger on a black
// key leaves the thumb room under it.
const PASS = 3
const PASS_FROM_BLACK = 1
// The little finger is too short to go over the thumb.
const PASS_OF_FIFTH = 10
// Scales are learned with the thumb on the key's own note, coming from the
// fourth finger above all, so they are the same in every octave.
const PASS_AT_TONIC = 2
const PASS_FROM_FOURTH_AT_TONIC = 6

const OTHER_FINGER_ON_SAME_KEY = 1
const OTHER_FINGER_WHILE_HELD = 20
const SAME_FINGER_ON_OTHER_KEY = 30
// More than any fingering within reach costs, so one is taken where there is
// one.
const OUT_OF_REACH = 100

// Lifting the hand to another place, and each semitone it moves.
const LIFT = 1.5
const LIFT_PER_SEMITONE = 0.75
const FARTHEST_LIFT = 9

// What a third note does to the hand of the first: to turn it over the thumb
// or draw it to another place costs, and so does another finger on the same
// key again, or fingers spread or crowded over the three.
const TURN = 2
const TURN_OVER_THUMB = 4
const FARTHEST_TURN = 4
const OTHER_FINGER_ON_RETURN = 2
const SPREAD_OVER_THREE = 0.5

function keysFrom({ keys, tonic }: Handful, hand: Hand): Key[] {
  return keys
    .map(({ midi, finger, isHeld = false }, index) => ({
      index,
      place: hand === 'right' ? midi : -midi,
      isBlack: BLACK_KEYS.has(modulo(midi, 12)),
      isHeld,
      isTonic: modulo(midi, 12) === tonic,
      ...(finger && { given: finger }),
    }))
    .toSorted((a, b) => a.place - b.place)
}

function areThirds(keys: Key[]): boolean {
  return keys.every(({ place }, index) => {
    const below = keys[index - 1]
    return !below || place - below.place === 3 || place - below.place === 4
  })
}

// What the choice of fingers costs a chord, besides how far they are apart.
function chordCost(keys: Key[], fingers: PianoFinger[]): number {
  const [lowest] = keys
  const highest = keys.at(-1)
  if (!lowest || !highest) return 0
  let cost = 0
  if (fingers.includes(4)) {
    if (keys.length === 1) cost += FOURTH_ALONE
    else if (keys.length === 2) cost += FOURTH_IN_TWO
    else if (areThirds(keys)) cost += FOURTH_IN_THIRDS
    else cost += FOURTH_IN_CHORD
  }
  const hasThumb = fingers[0] === 1
  if (keys.length > 1 && hasThumb && lowest.isBlack) {
    cost += THUMB_ON_BLACK_IN_CHORD
  }
  if (highest.place - lowest.place >= WIDE) {
    if (!hasThumb) cost += WIDE_WITHOUT_THUMB
    else if (fingers.at(-1) === 2) cost += SECOND_ON_WIDE
  }
  if (
    keys.length > 2 &&
    highest.place - lowest.place >= OPEN &&
    !fingers.includes(5)
  ) {
    cost += OPEN_WITHOUT_FIFTH
  }
  return cost
}

// Every way to hold some keys down together: a finger for each, in order, and
// no two farther apart than they reach.
function gripsOn(keys: Key[]): Grip[] {
  const grips: Grip[] = []
  const add = (fingers: PianoFinger[], strain: number): void => {
    const key = keys[fingers.length]
    if (!key) {
      grips.push({ fingers, cost: strain + chordCost(keys, fingers) })
      return
    }
    const last = fingers.at(-1) ?? 0
    for (const finger of FINGERS) {
      if (finger <= last || (key.given && key.given !== finger)) continue
      const strains = fingers.map((other, index) =>
        strainOf(other, finger, key.place - (keys[index]?.place ?? 0)),
      )
      if (strains.includes(Infinity)) continue
      add([...fingers, finger], strain + (strains.at(-1) ?? 0))
    }
  }
  add([], 0)
  return grips
}

// The ways to take one moment. Notes still held are let go where the hand
// can't keep them down with what it plays, and what it can't play at all has
// only the fingers the score gives.
function gripsAt(all: Key[]): { keys: Key[]; grips: Grip[] } {
  const grips = gripsOn(all)
  if (grips.length > 0) return { keys: all, grips }
  const struck = all.filter(({ isHeld }) => !isHeld)
  if (struck.length < all.length) return gripsAt(struck)
  const given = all.map((key) => key.given)
  return { keys: all, grips: [{ fingers: given, cost: 0 }] }
}

function placedOf(
  keys: Key[],
  { fingers }: Grip,
  isWanted: (key: Key) => boolean,
): Placed[] {
  return keys.flatMap((key, index) => {
    const finger = fingers[index]
    return finger && isWanted(key) ? [{ finger, key }] : []
  })
}

// What passing the thumb costs, if two notes in turn do.
function passCost(from: Placed, to: Placed): number {
  const isUp = to.key.place > from.key.place
  const thumb = isUp ? to : from
  if (thumb.finger !== 1) return 0
  const over = isUp ? from : to
  if (over.finger === 5) return PASS_OF_FIFTH
  const pass = over.key.isBlack && !thumb.key.isBlack ? PASS_FROM_BLACK : PASS
  if (!thumb.key.isTonic || thumb.key.isBlack) return pass
  return pass - (over.finger === 4 ? PASS_FROM_FOURTH_AT_TONIC : PASS_AT_TONIC)
}

// What going from one single note to the next costs.
function lineCost(from: Placed, to: Placed): number {
  const distance = to.key.place - from.key.place
  const isSame = from.finger === to.finger
  if (distance === 0) return isSame ? 0 : OTHER_FINGER_ON_SAME_KEY
  const shift = shiftFor(from.finger, to.finger, distance)
  if (Math.abs(distance) > WIDEST_REACH) return liftCost(shift)
  if (isSame) return SAME_FINGER_ON_OTHER_KEY
  const strain = strainOf(from.finger, to.finger, distance)
  let cost = strain === Infinity ? OUT_OF_REACH + shift : strain
  if (Math.abs(distance) <= STEP) {
    for (const { finger, key } of [from, to]) {
      if (finger === 1 && key.isBlack) cost += THUMB_ON_BLACK
      if (finger === 5 && key.isBlack) cost += FIFTH_ON_BLACK
    }
  }
  return cost + passCost(from, to)
}

function liftCost(shift: number): number {
  return shift > 0
    ? LIFT + LIFT_PER_SEMITONE * Math.min(FARTHEST_LIFT, shift)
    : 0
}

// What going from one moment to the next costs: along a line, or for the
// average of the fingers where either is a chord.
function stepCost(
  [before, grip]: [Moment, Grip],
  [after, next]: [Moment, Grip],
): number {
  if (after.isAfterRest) return 0
  const held = placedOf(after.keys, next, ({ isHeld }) => isHeld)
  const wasOn = (place: number): PianoFinger | undefined =>
    grip.fingers[before.keys.findIndex((key) => key.place === place)]
  const changed = held.filter(({ finger, key }) => {
    const was = wasOn(key.place)
    return was && was !== finger
  })
  const kept = OTHER_FINGER_WHILE_HELD * changed.length
  const from = placedOf(
    before.keys,
    grip,
    ({ place }) => !held.some(({ key }) => key.place === place),
  )
  const to = placedOf(after.keys, next, ({ isHeld }) => !isHeld)
  const [first] = from
  const [second] = to
  if (!first || !second) return kept
  if (from.length === 1 && to.length === 1) {
    return kept + lineCost(first, second)
  }
  const shifts = from.flatMap((a) =>
    to.map((b) =>
      Math.min(
        FARTHEST_LIFT,
        shiftFor(a.finger, b.finger, b.key.place - a.key.place),
      ),
    ),
  )
  const mean = shifts.reduce((sum, shift) => sum + shift, 0) / shifts.length
  return kept + liftCost(mean)
}

// What three single notes in a row cost besides what each two of them do.
function turnCost(first: Placed, second: Placed, third: Placed): number {
  const distance = third.key.place - first.key.place
  if (distance === 0) {
    return first.finger === third.finger ? 0 : OTHER_FINGER_ON_RETURN
  }
  const shift = shiftFor(first.finger, third.finger, distance)
  if (shift === 0) {
    return SPREAD_OVER_THREE * strainOf(first.finger, third.finger, distance)
  }
  const isBetween =
    (second.key.place - first.key.place) *
      (third.key.place - second.key.place) >
    0
  const isFar =
    first.finger === third.finger ||
    strainOf(first.finger, third.finger, distance) === Infinity
  const isOverThumb = second.finger === 1 && isBetween && isFar
  return (isOverThumb ? TURN_OVER_THUMB : TURN) + Math.min(FARTHEST_TURN, shift)
}

function onlyOne({ keys }: Moment, { fingers }: Grip): Placed | undefined {
  const [key] = keys
  const [finger] = fingers
  return keys.length === 1 && key && finger ? { key, finger } : undefined
}

// A way to play up to some moment, with its last grip.
type Way = { grip: Grip; cost: number; before?: Way }

type Choice = Moment & { grips: Grip[] }

// The way that costs least through some moments. What it costs to go on
// depends on the last two grips, so the best way is kept for every two that
// one may end with: `ends` has them by the last grip.
function cheapestWay(choices: Choice[]): Way | undefined {
  let ends: Way[][] = []
  for (const [index, now] of choices.entries()) {
    const before = choices[index - 1]
    const earlier = choices[index - 2]
    if (!before) {
      ends = now.grips.map((grip) => [{ grip, cost: grip.cost }])
      continue
    }
    const isTurn = earlier && !before.isAfterRest && !now.isAfterRest
    ends = now.grips.map((grip) =>
      ends.flatMap((ways) => {
        const [last] = ways
        if (!last) return []
        const step = stepCost([before, last.grip], [now, grip])
        const second = isTurn && onlyOne(before, last.grip)
        const third = second && onlyOne(now, grip)
        const costs = ways.map(({ cost, before: way }) => {
          const first = third && way && onlyOne(earlier, way.grip)
          return cost + (first ? turnCost(first, second, third) : 0)
        })
        const least = Math.min(...costs)
        const way = ways[costs.indexOf(least)] ?? last
        return [{ grip, cost: least + step + grip.cost, before: way }]
      }),
    )
  }
  const last = ends.flat()
  const least = Math.min(...last.map(({ cost }) => cost))
  return last.find(({ cost }) => cost === least)
}

// The finger of each key of each handful. A key has none where one hand can't
// hold what is struck, or can't go on holding the key.
export function chooseFingers(
  handfuls: Handful[],
  hand: Hand,
): (PianoFinger | undefined)[][] {
  const choices = handfuls.map((handful) => ({
    ...gripsAt(keysFrom(handful, hand)),
    isAfterRest: handful.isAfterRest ?? false,
  }))
  const chosen: Grip[] = []
  for (let way = cheapestWay(choices); way; way = way.before) {
    chosen.unshift(way.grip)
  }
  return handfuls.map(({ keys }, moment) => {
    const taken = new Map(
      choices[moment]?.keys.map(({ index }, place) => [
        index,
        chosen[moment]?.fingers[place],
      ]),
    )
    return keys.map((_, index) => taken.get(index))
  })
}
