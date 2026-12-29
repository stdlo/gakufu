// The shapes a guitarist's fretting hand holds one after another: which notes
// picked in turn are one shape, and where its fingers go.

import {
  tabPositions,
  type EventRef,
  type Note,
  type StaffTime,
  type TabPosition,
} from '@gakufu/core'
import { parseChord, type Chord } from '../chord.ts'
import { guitarVoicings } from '../guitar.ts'
import { FRETS_IN_REACH, withFingers } from '../guitarSearch.ts'
import { nameChords } from '../nameChords.ts'
import { semitoneOf } from '../pitchClass.ts'
import { namesShape, soundingChord } from '../strumShapes.ts'
import type { Guitar, Shape, Voicing } from '../voicing.ts'
import { ringingAt, type Moment } from './moments.ts'
import { fewestRuns } from './runs.ts'

// Where a finger goes, or an open string that sounds: its fret is 0. A place
// has no finger where none is known.
export type HandPlace = TabPosition & { finger?: number }

export type GuitarHand = StaffTime & {
  // The first event of the shape.
  at: EventRef
  // Every place the hand holds while it stays put.
  places: HandPlace[]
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

type PlacedNote = { place: TabPosition; note: Note }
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

// Every place once, from the lowest string and its lowest fret.
function placesOf(placed: PlacedNote[]): TabPosition[] {
  return withPlaces(
    [],
    placed.map(({ place }) => place),
  ).toSorted((a, b) => b.string - a.string || a.fret - b.fret)
}

function placeNotes(notes: Note[], guitar: Guitar): PlacedNote[] {
  const places = tabPositions(notes, guitar.tuning, guitar.capo)
  return notes.flatMap((note, index) => {
    const place = places[index]
    return place ? [{ place, note }] : []
  })
}

function placeMoments(moments: Moment[], guitar: Guitar): PlacedMoment[] {
  let inForce: string | undefined
  return moments.map((moment, index) => {
    const startsChord = moment.symbol !== undefined && moment.symbol !== inForce
    inForce = moment.symbol ?? inForce
    const struck = moment.events.flatMap(({ notes }) =>
      placeNotes(notes, guitar),
    )
    // A string that is picked again rings no more as it did.
    const ringing = placeNotes(ringingAt(moments, index), guitar).filter(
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
  const pressed = places.flatMap(({ fret }) => (fret > 0 ? [fret] : []))
  return Math.max(...pressed) - Math.min(...pressed) < FRETS_IN_REACH
}

// Whether one hand can hold all of these down at once.
function canHold(places: TabPosition[], guitar: Guitar): boolean {
  const frets = fretsOf(places, guitar)
  return (
    frets !== undefined && withFingers(frets) !== undefined && isInReach(places)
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
        placed.length === 1 && !hasRinging && measure === run[0]?.measure,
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
    // What is struck at once is held, however far it stretches.
    if (end > start && places.length > before.length) {
      isHeld &&= canHold(places, guitar)
    }
    if (!isHeld && !isPosition(run, places)) return
    const isOneChord = () => {
      const notes = run.flatMap(({ placed }) => placed.map(({ note }) => note))
      const chord = chordNamed(moment.inForce, notes, guitar)
      return chord && shapeWith(chord, places, guitar) !== undefined
    }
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

// A finger for each fret of a position.
function fingersByFret(places: TabPosition[]): HandPlace[] {
  const pressed = places.flatMap(({ fret }) => (fret > 0 ? [fret] : []))
  const first =
    Math.max(...pressed) <= LAST_OPEN_FRET ? 1 : Math.min(...pressed)
  return places.map((place) =>
    place.fret > 0 ? { ...place, finger: place.fret - first + 1 } : place,
  )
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
  const notes = placed.map(({ note }) => note)
  const own = placesOf(placed)
  const start = { at, measure: first.measure, tick: first.tick }

  const symbol = first.inForce
  const named = chordNamed(symbol, notes, guitar)
  const ofSymbol = named && shapeWith(named, own, guitar)
  if (symbol && ofSymbol) {
    const places = withWrittenFingers(ofSymbol, placed)
    return {
      ...start,
      places,
      chord: { name: symbol, isWritten: true, places },
    }
  }

  const frets = fretsOf(own, guitar)
  const made = frets && chordMade(run, notes)
  const fingered = frets
    ? ((made && shapeWith(made, own, guitar)?.filter((p) => has(own, p))) ??
      placesHeld(withFingers(frets) ?? { frets, fingers: [] }))
    : fingersByFret(own)
  const places = withWrittenFingers(fingered, placed)
  if (symbol && first.symbol) {
    const [usual] = named ? voicingsOf(named, guitar) : []
    const shape = usual ? placesHeld(usual) : places
    return {
      ...start,
      places,
      chord: { name: symbol, isWritten: true, places: shape },
    }
  }
  return {
    ...start,
    places,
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
