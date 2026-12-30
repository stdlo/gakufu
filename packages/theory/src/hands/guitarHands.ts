// The shapes a guitarist's fretting hand holds one after another: which notes
// picked in turn are one shape, and where its fingers go.

import {
  canHold,
  FRETS_AT_A_STRETCH,
  FRETS_IN_REACH,
  fretsSpanned,
  placesTogether,
  type EventRef,
  type Note,
  type StaffTime,
  type TabPosition,
} from '@gakufu/core'
import { parseChord, type Chord } from '../chord.ts'
import { guitarVoicings } from '../guitar.ts'
import { withFingers } from '../guitarSearch.ts'
import { nameChords } from '../nameChords.ts'
import { semitoneOf } from '../pitchClass.ts'
import { namesShape, soundingChord } from '../strumShapes.ts'
import type { Guitar, Shape, Voicing } from '../voicing.ts'
import { ringingAt, type Moment, type Struck } from './moments.ts'
import { fewestRuns } from './runs.ts'

// Where a finger goes, or an open string that sounds: its fret is 0. A place
// has no finger where none is known.
export type HandPlace = TabPosition & { finger?: number }

export type GuitarHand = StaffTime & {
  // The first event of the shape.
  at: EventRef
  // Every place the hand holds while it stays put.
  places: HandPlace[]
  // One hand can't hold them all. They are where the tablature has them, with
  // no fingers but those the score gives.
  isBeyondHand?: true
  chord?: {
    name: string
    // Whether a chord symbol of the score says the name. Any other is worked
    // out from the notes.
    isWritten: boolean
    // The chord's own shape: the one held, or the usual one where the notes
    // under its symbol are a melody that is no part of it.
    places: HandPlace[]
  }
}

type PlacedNote = {
  place: TabPosition
  note: Note
  // A finger goes on to it along a string that rings.
  isLed?: true
}
type PlacedMoment = Moment & {
  placed: PlacedNote[]
  // Whether notes that began before it are held on through it.
  hasRinging: boolean
  // The symbol over it, or the last one before it.
  inForce?: string
  // Whether another chord than the one before is named there.
  startsChord: boolean
}

function samePlace(a: TabPosition, b: TabPosition): boolean {
  return a.string === b.string && a.fret === b.fret
}

function has(places: TabPosition[], place: TabPosition): boolean {
  return places.some((other) => samePlace(place, other))
}

function withPlaces<T extends TabPosition>(places: T[], more: T[]): T[] {
  return more.reduce(
    (all, place) => (has(all, place) ? all : [...all, place]),
    places,
  )
}

// From the lowest string and its lowest fret.
function inOrder<T extends TabPosition>(places: T[]): T[] {
  return places.toSorted((a, b) => b.string - a.string || a.fret - b.fret)
}

// Every place once, in order.
function placesOf(placed: PlacedNote[]): TabPosition[] {
  return inOrder(
    withPlaces(
      [],
      placed.map(({ place }) => place),
    ),
  )
}

// Of the notes a finger goes through along a string, those behind the highest:
// the finger that presses that one leaves them under other fingers, or open.
function behind(placed: PlacedNote[]): TabPosition[] {
  const strings = new Set(
    placed.filter(({ isLed }) => isLed).map(({ place }) => place.string),
  )
  return placesOf(placed).filter(
    ({ string, fret }) =>
      strings.has(string) &&
      placed.some(({ place }) => place.string === string && place.fret > fret),
  )
}

// The notes of a run as one shape may hold them, a fret for each string: with
// the highest that a finger goes to along a string, or with the one it goes
// from.
function waysToHold(run: PlacedMoment[]): PlacedNote[][] {
  const placed = run.flatMap((moment) => moment.placed)
  if (!placed.some(({ isLed }) => isLed)) return [placed]
  const lower = run.flatMap((moment) => behind(moment.placed))
  return [
    placed.filter(({ place }) => !has(lower, place)),
    placed.filter(({ isLed }) => !isLed),
  ]
}

// The notes of an event that the hand plays then, each where the tablature
// has it beside the others struck with it.
function placeNotes(
  { at, notes, among }: Struck,
  guitar: Guitar,
): PlacedNote[] {
  const places = placesTogether(among, guitar)[at.voice] ?? []
  return (among[at.voice] ?? []).flatMap((note, index) => {
    const place = places[index]
    return place && notes.includes(note) ? [{ place, note }] : []
  })
}

function placeMoments(moments: Moment[], guitar: Guitar): PlacedMoment[] {
  let inForce: string | undefined
  return moments.map((moment, index) => {
    const startsChord = moment.symbol !== undefined && moment.symbol !== inForce
    inForce = moment.symbol ?? inForce
    const struck = moment.events.flatMap((event) =>
      placeNotes(event, guitar).map((one) => ({ ...one, isLed: event.isLed })),
    )
    // A string that is picked again rings no more as it did.
    const ringing = ringingAt(moments, index)
      .flatMap((event) => placeNotes(event, guitar))
      .filter(
        ({ place }) => !struck.some((one) => one.place.string === place.string),
      )
    return {
      ...moment,
      placed: [...struck, ...ringing],
      hasRinging: ringing.length > 0,
      inForce,
      startsChord,
    }
  })
}

// The places as one fret for each string, lowest string first, or undefined
// when a string has two.
function fretsOf(
  places: TabPosition[],
  { tuning }: Guitar,
): Shape['frets'] | undefined {
  const strings = new Set(places.map(({ string }) => string))
  if (strings.size < places.length) return undefined
  return tuning.map(
    (_, index) =>
      places.find(({ string }) => string === tuning.length - index)?.fret,
  )
}

function isInReach(places: TabPosition[]): boolean {
  return fretsSpanned(places) <= FRETS_IN_REACH
}

// Whether one hand plays all of a run: what it strikes at once it can hold,
// and where a finger goes on from there is no further than a stretch.
function isOneHand(run: PlacedMoment[], places: TabPosition[]): boolean {
  return (
    fretsSpanned(places) <= FRETS_AT_A_STRETCH &&
    run.every(({ placed }) =>
      canHold(placesOf(placed.filter(({ isLed }) => !isLed))),
    )
  )
}

// Shapes in a tuning that isn't standard can take 20 ms to work out, and the
// same few chords are asked for at every change to a score.
const keptVoicings = new Map<string, Voicing[]>()

function voicingsOf(chord: Chord, guitar: Guitar): Voicing[] {
  const key = [chord.name, guitar.capo, ...guitar.tuning].join(' ')
  const kept = keptVoicings.get(key) ?? guitarVoicings(chord, guitar)
  keptVoicings.set(key, kept)
  return kept
}

function placesHeld({ frets, fingers }: Shape): HandPlace[] {
  return frets.flatMap((fret, index) => {
    if (fret === undefined) return []
    const finger = fingers[index]
    return [{ string: frets.length - index, fret, ...(finger && { finger }) }]
  })
}

// The first of a chord's shapes that has all of these places.
function shapeWith(
  chord: Chord,
  places: TabPosition[],
  guitar: Guitar,
): HandPlace[] | undefined {
  return voicingsOf(chord, guitar)
    .map(placesHeld)
    .find((held) => places.every((place) => has(held, place)))
}

// The chord a symbol stands for over some notes, as it sounds.
function chordNamed(
  symbol: string | undefined,
  notes: Note[],
  guitar: Guitar,
): Chord | undefined {
  const chord = symbol === undefined ? undefined : parseChord(symbol)
  if (!chord) return undefined
  return namesShape(chord, notes, guitar) ? soundingChord(chord, guitar) : chord
}

// Whether notes are walked along the strings, as a melody is, and not picked
// across them, as a chord is: no three in a row are on three strings.
function isWalked(run: PlacedMoment[]): boolean {
  const strings = run.map(({ placed }) => placed[0]?.place.string)
  return strings.every(
    (string, index) =>
      index < 2 ||
      new Set([string, strings[index - 1], strings[index - 2]]).size < 3,
  )
}

// Whether the notes of a run are a melody the hand plays from one position:
// one at a time, none ringing on, in one measure, with a finger for each fret.
function isPosition(run: PlacedMoment[], places: TabPosition[]): boolean {
  return (
    run.every(
      ({ placed, hasRinging, measure }) =>
        placed.filter(({ isLed }) => !isLed).length === 1 &&
        !hasRinging &&
        measure === run[0]?.measure,
    ) &&
    isInReach(places) &&
    isWalked(run)
  )
}

// Whether one of the measures that a run goes through has all of its places.
// The hand may hold on over the barline then. Otherwise the next measure
// brings something new, which is most often the next chord.
function isWholeInOneMeasure(
  run: PlacedMoment[],
  places: TabPosition[],
): boolean {
  const measures = Map.groupBy(run, ({ measure }) => measure)
  return [...measures.values()].some(
    (inMeasure) =>
      placesOf(inMeasure.flatMap(({ placed }) => placed)).length ===
      places.length,
  )
}

// Where a shape that starts at a moment may end.
function* shapeEnds(
  moments: PlacedMoment[],
  start: number,
  guitar: Guitar,
): Generator<number> {
  let places: TabPosition[] = []
  let isHeld = true
  for (let end = start; end < moments.length; end += 1) {
    const moment = moments[end]
    if (!moment || (end > start && moment.startsChord)) return
    const run = moments.slice(start, end + 1)
    const before = places
    places = withPlaces(places, placesOf(moment.placed))
    // What is struck at once is one shape, however far apart it is.
    if (end > start && places.length > before.length) {
      const [held = []] = waysToHold(run)
      isHeld &&= canHold(placesOf(held)) && isInReach(places)
    }
    if (!isHeld && !isPosition(run, places)) return
    const isOneChord = () =>
      waysToHold(run).some((held) => {
        const notes = held.map(({ note }) => note)
        const chord = chordNamed(moment.inForce, notes, guitar)
        return chord && shapeWith(chord, placesOf(held), guitar) !== undefined
      })
    if (
      moment.measure === run[0]?.measure ||
      isWholeInOneMeasure(run, places) ||
      isOneChord()
    ) {
      yield end + 1
    }
  }
}

// Beside open strings the first finger is at the first fret, and anywhere
// else at the lowest that is pressed.
const LAST_OPEN_FRET = 4

const FINGERS = 4

// A finger for each fret of a position, those at a stretch closer together
// than their frets are. A fret there is no finger left for has none.
function fingersByFret(places: TabPosition[]): HandPlace[] {
  const pressed = places.map(({ fret }) => fret).filter((fret) => fret > 0)
  const frets = [...new Set(pressed)].toSorted((a, b) => a - b)
  const [lowest = 0] = frets
  const first = Math.max(...frets) <= LAST_OPEN_FRET ? 1 : lowest
  const fingers = new Map<number, number>()
  let finger = 0
  for (const [index, fret] of frets.entries()) {
    const stillToPlace = frets.length - index - 1
    const own = Math.min(fret - first + 1, FINGERS - stillToPlace)
    finger = Math.max(finger + 1, own)
    if (finger <= FINGERS) fingers.set(fret, finger)
  }
  return places.map((place) => {
    const finger = fingers.get(place.fret)
    return finger ? { ...place, finger } : place
  })
}

// The places with the fingers the score gives. One worked out goes where the
// score has that finger at another fret.
function withWrittenFingers(
  places: HandPlace[],
  placed: PlacedNote[],
): HandPlace[] {
  const written = placed.filter(({ note }) => note.finger)
  return places.map(({ finger: workedOut, ...place }) => {
    const own = written.find((one) => samePlace(one.place, place))
    const isTaken = written.some(
      (one) => one.note.finger === workedOut && one.place.fret !== place.fret,
    )
    const finger = own?.note.finger ?? (isTaken ? undefined : workedOut)
    return { ...place, ...(finger && { finger }) }
  })
}

// The chord some notes make. Two notes alone, one after another, are too few
// to name one by.
function chordMade(run: PlacedMoment[], notes: Note[]): Chord | undefined {
  const isStrummed = run.some(({ placed }) => placed.length > 2)
  const sounds = new Set(notes.map(semitoneOf))
  return isStrummed || sounds.size > 2 ? nameChords(notes)[0] : undefined
}

function handOf(run: PlacedMoment[], guitar: Guitar): GuitarHand | undefined {
  const [first] = run
  const at = first?.events[0]?.at
  if (!first || !at) return undefined
  const placed = run.flatMap((moment) => moment.placed)
  const all = placesOf(placed)
  const start = { at, measure: first.measure, tick: first.tick }

  const symbol = first.inForce
  const ways = waysToHold(run)
  const ofSymbol = ways
    .map((held) => {
      const chord = chordNamed(
        symbol,
        held.map(({ note }) => note),
        guitar,
      )
      return chord && shapeWith(chord, placesOf(held), guitar)
    })
    .find((shape) => shape !== undefined)
  if (symbol && ofSymbol) {
    const places = withWrittenFingers(
      inOrder(withPlaces(ofSymbol, all)),
      placed,
    )
    return {
      ...start,
      places,
      chord: { name: symbol, isWritten: true, places },
    }
  }

  const [held = []] = ways
  const notes = held.map(({ note }) => note)
  const own = placesOf(held)
  const isBeyondHand = !isOneHand(run, all)
  // What no hand holds is no chord's shape, and has no fingers.
  const frets = isBeyondHand ? undefined : fretsOf(own, guitar)
  const made = frets && chordMade(run, notes)
  const ofChord =
    made && shapeWith(made, own, guitar)?.filter((place) => has(own, place))
  // Where a finger is hammered on over another, each fret has its own.
  const isOneEach = all.some((place) => place.fret > 0 && !has(own, place))
  const byFret = isBeyondHand ? all : fingersByFret(all)
  const fingered =
    ofChord ??
    (frets && !isOneEach
      ? placesHeld(withFingers(frets) ?? { frets, fingers: [] })
      : byFret)
  const places = withWrittenFingers(inOrder(withPlaces(fingered, all)), placed)
  const found = { ...start, places, ...(isBeyondHand && { isBeyondHand }) }
  if (symbol && first.symbol) {
    const named = chordNamed(symbol, notes, guitar)
    const [usual] = named ? voicingsOf(named, guitar) : []
    const shape = usual ? placesHeld(usual) : places
    return { ...found, chord: { name: symbol, isWritten: true, places: shape } }
  }
  return {
    ...found,
    ...(made && { chord: { name: made.name, isWritten: false, places } }),
  }
}

// The shapes a guitar's hand holds through some moments, in order.
export function guitarHands(moments: Moment[], guitar: Guitar): GuitarHand[] {
  const placed = placeMoments(moments, guitar)
  const starts = fewestRuns(placed, (start) => shapeEnds(placed, start, guitar))
  return starts.flatMap(
    (start, index) =>
      handOf(placed.slice(start, starts[index + 1]), guitar) ?? [],
  )
}
