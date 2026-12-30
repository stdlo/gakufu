// Where notes sit on a guitar's neck, with those struck together placed as
// one hand holds them.

import type { EventRef, Note, StaffMeasure } from './model.ts'
import { midiNumber } from './pitch.ts'
import { eventStarts } from './ticks.ts'

export type TabPosition = { string: number; fret: number }

// The highest fret a guitar has, counted from the nut.
export const HIGHEST_FRET = 24

// A hand covers four frets without moving, and holds five at a stretch.
export const FRETS_IN_REACH = 4
export const FRETS_AT_A_STRETCH = 5
const FINGERS = 4

// How many frets there are from the lowest that is pressed to the highest,
// both included. An open string needs no finger, so it counts for nothing.
export function fretsSpanned(places: TabPosition[]): number {
  const pressed = places.map(({ fret }) => fret).filter((fret) => fret > 0)
  if (pressed.length === 0) return 0
  return Math.max(...pressed) - Math.min(...pressed) + 1
}

// Whether one hand can hold all of these down at once: with a finger for each,
// or with the first finger lying across the strings at the lowest fret, where
// no string under it has to ring open.
export function canHold(places: TabPosition[]): boolean {
  const strings = new Set(places.map(({ string }) => string))
  if (strings.size < places.length) return false
  if (fretsSpanned(places) > FRETS_AT_A_STRETCH) return false
  const pressed = places.filter(({ fret }) => fret > 0)
  if (pressed.length <= FINGERS) return true
  const lowest = Math.min(...pressed.map(({ fret }) => fret))
  const across = pressed
    .filter(({ fret }) => fret === lowest)
    .map(({ string }) => string)
  const isOpenUnder = places.some(
    ({ string, fret }) =>
      fret === 0 &&
      string > Math.min(...across) &&
      string < Math.max(...across),
  )
  return !isOpenUnder && pressed.length - across.length < FINGERS
}

type Way = (TabPosition | undefined)[]

// Every place a string can play a note at, the lowest fret first.
function placesFor(note: Note, tuning: number[], capo: number): TabPosition[] {
  return tuning
    .map((open, index) => ({
      string: tuning.length - index,
      fret: midiNumber(note) - open - capo,
    }))
    .filter(({ fret }) => fret >= 0 && fret + capo <= HIGHEST_FRET)
    .toSorted((a, b) => a.fret - b.fret)
}

// Every way to give each of some notes one of its places, on a string that no
// other has, or none where its strings are all taken.
function waysToPlace(places: TabPosition[][]): Way[] {
  return places.reduce<Way[]>(
    (ways, choices) =>
      ways.flatMap((way) => {
        const free = choices.filter(
          ({ string }) => !way.some((other) => other?.string === string),
        )
        return free.length > 0
          ? free.map((place) => [...way, place])
          : [[...way, undefined]]
      }),
    [[]],
  )
}

// How many silent strings there are between those that sound.
function stringsPassed(places: TabPosition[]): number {
  if (places.length === 0) return 0
  const strings = places.map(({ string }) => string)
  return Math.max(...strings) - Math.min(...strings) + 1 - strings.length
}

// What a guitarist would rather not have in a way to play some notes, the
// worst first: a note left out, more than a hand can hold or else the frets it
// is spread over, a place far from the nut, a stretch, and strings to strum
// past.
function drawbacks(way: Way): number[] {
  const places = way.filter((place) => place !== undefined)
  const frets = places.map(({ fret }) => fret)
  const spread = fretsSpanned(places)
  return [
    way.length - places.length,
    canHold(places) ? 0 : spread,
    Math.max(0, ...frets),
    Math.max(FRETS_IN_REACH, spread),
    stringsPassed(places),
    frets.reduce((sum, fret) => sum + fret, 0),
  ]
}

function compare(one: number[], other: number[]): number {
  const differences = one.map((drawback, i) => drawback - (other[i] ?? 0))
  return differences.find((difference) => difference !== 0) ?? 0
}

// A long score has the same few chords many times over, and some take a
// hundred ways to look through.
const keptWays = new Map<string, Way>()

// The best way to play some notes beside the places that others carry.
function bestWay(
  notes: Note[],
  carried: TabPosition[],
  tuning: number[],
  capo: number,
): Way {
  const taken = carried.map(({ string, fret }) => `${string}:${fret}`)
  const key = [notes.map(midiNumber), taken, tuning, capo].join(' ')
  const kept = keptWays.get(key)
  if (kept) return kept
  const places = notes.map((note) =>
    placesFor(note, tuning, capo).filter(
      ({ string }) => !carried.some((other) => other.string === string),
    ),
  )
  const [best] = waysToPlace(places)
    .map((way) => ({ way, drawbacks: drawbacks([...carried, ...way]) }))
    .toSorted((a, b) => compare(a.drawbacks, b.drawbacks))
  const way = best?.way ?? []
  keptWays.set(key, way)
  return way
}

// Where each note of an event is played on the neck: the place the note
// carries, or else the one it has where a hand holds the event's notes
// together, as low on the neck as that can be done. Where no hand can hold
// them all, they are as close together as they can be. String 1 is the
// highest. A note no free string can reach gets no place.
export function tabPositions(notes: Note[], tuning: number[], capo = 0): Way {
  const own = notes.map(({ string, fret }) =>
    string !== undefined && fret !== undefined ? { string, fret } : undefined,
  )
  const carried = own.filter((place) => place !== undefined)
  const free = notes.filter((_, index) => !own[index])
  if (free.length === 0) return own
  const found = bestWay(free, carried, tuning, capo).values()
  return own.map((place) => place ?? found.next().value)
}

// The open strings of a guitar, lowest first, and its capo.
export type Neck = { tuning: number[]; capo: number }

// Whether a note of one voice and one of another are the same string struck
// once: the same pitch, unless each says a place of its own.
function isOneStroke(a: Note, b: Note): boolean {
  if (midiNumber(a) !== midiNumber(b)) return false
  if (a.fret === undefined || b.fret === undefined) return true
  return a.string === b.string && a.fret === b.fret
}

// Where the notes of several voices struck together are played on the neck,
// each voice's in their order: all of them are one hand's.
export function placesTogether(
  chords: Note[][],
  { tuning, capo }: Neck,
): Way[] {
  const struck: Note[] = []
  const strokes = chords.map((notes) => {
    const others = struck.length
    const own = new Set<number>()
    return notes.map((note) => {
      const shared = struck.findIndex(
        (other, index) =>
          index < others && !own.has(index) && isOneStroke(other, note),
      )
      const stroke = shared >= 0 ? shared : struck.length
      if (shared < 0 || note.fret !== undefined) struck[stroke] = note
      own.add(stroke)
      return stroke
    })
  })
  const places = tabPositions(struck, tuning, capo)
  return strokes.map((own) => own.map((stroke) => places[stroke]))
}

// The notes of a measure of a staff by the tick they are struck at: each
// voice's in order, and none for a voice that starts nothing there.
export function chordsByTick({ voices }: StaffMeasure): Map<number, Note[][]> {
  const chords = new Map<number, Note[][]>()
  for (const [index, voice] of voices.entries()) {
    const starts = eventStarts(voice)
    for (const [event, { notes }] of voice.events.entries()) {
      const tick = starts[event] ?? 0
      const together = chords.get(tick) ?? voices.map(() => [])
      together[index] = notes
      chords.set(tick, together)
    }
  }
  return chords
}

type EventInMeasure = Pick<EventRef, 'voice' | 'event'>

// The notes struck with an event of a measure, its own among them, by voice.
export function struckWith(
  measure: StaffMeasure,
  { voice, event }: EventInMeasure,
): Note[][] {
  const own = measure.voices[voice]
  const tick = own && eventStarts(own)[event]
  if (tick === undefined) return []
  return chordsByTick(measure).get(tick) ?? []
}

// Where each note of an event of a measure is on the neck, placed with
// everything that is struck with it.
export function neckPlaces(
  measure: StaffMeasure,
  at: EventInMeasure,
  neck: Neck,
): Way {
  return placesTogether(struckWith(measure, at), neck)[at.voice] ?? []
}
