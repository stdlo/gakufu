// When everything in a staff happens. A MuseScore file gives most elements
// no time of their own: each stands where the notes and rests before it in
// its voice end, or where a `location` has moved to.

import type { Tuplet } from '../model.ts'
import {
  child,
  childNumber,
  childrenNamed,
  childText,
  type XmlElement,
} from '../musicxml/xml.ts'
import { valueLasting } from '../musicxml/readValues.ts'
import { TICKS_PER_QUARTER } from '../ticks.ts'

const TICKS_PER_WHOLE = TICKS_PER_QUARTER * 4
const MOST_DOTS = 4

// A place in a staff: a measure, and the ticks from its start.
export type Point = { measure: number; tick: number }

// An element of a voice with where it stands in its measure.
export type Placed = {
  element: XmlElement
  tick: number
  // How long a note or rest takes, and 0 for anything else.
  ticks: number
  // The value a note or rest is written with, unless it fills its measure.
  value: NoteValue | undefined
  // The tuplet it is in, with any around that one multiplied in.
  tuplet: Tuplet | undefined
  // For a grace note, how many come before it at the same note.
  grace: number | undefined
}

type NoteValue = { type: string; dots: number }

export type TimedMeasure = { element: XmlElement; voices: Placed[][] }

// A line over some music, such as an octave line or an ending.
export type Span = { element: XmlElement; from: Point; to: Point }

const QUARTERS: Record<string, number> = {
  long: 16,
  breve: 8,
  whole: 4,
  half: 2,
  quarter: 1,
  eighth: 1 / 2,
}

// Notes that lead into another take none of the measure's time. MuseScore
// names each kind of them, and writes those that follow a note ahead of it
// too.
const GRACE_BEFORE = [
  'acciaccatura',
  'appoggiatura',
  'grace4',
  'grace16',
  'grace32',
]
const GRACE_AFTER = ['grace8after', 'grace16after', 'grace32after']

function isGrace(chord: XmlElement): boolean {
  return chord.children.some(
    ({ name }) => GRACE_BEFORE.includes(name) || GRACE_AFTER.includes(name),
  )
}

// Whether a small note is played after the note it is written with.
export function isGraceAfter(chord: XmlElement): boolean {
  return chord.children.some(({ name }) => GRACE_AFTER.includes(name))
}

export function isBefore(a: Point, b: Point): boolean {
  return a.measure < b.measure || (a.measure === b.measure && a.tick < b.tick)
}

// The measures of a `Staff`. A rest over several measures is written as one
// more measure beside those it stands for, and is left out.
export function timeStaff(staff: XmlElement): TimedMeasure[] {
  const measures = childrenNamed(staff, 'Measure')
    .filter((element) => !child(element, 'multiMeasureRest'))
    .map((element) => ({
      element,
      voices: childrenNamed(element, 'voice').map(timeVoice),
    }))
  writeOutRepeats(measures)
  return measures
}

export function isMeasureRepeat({ name }: XmlElement): boolean {
  // MuseScore 4's name for it, and MuseScore 3's.
  return name === 'MeasureRepeat' || name === 'RepeatMeasure'
}

const MOST_REPEATED = 4
const REPEATED = ['Chord', 'Rest', 'Dynamic']

// Puts the notes that a sign repeats beside the sign, which may stand for
// the last measure or for the last several.
function writeOutRepeats(measures: TimedMeasure[]): void {
  for (const [index, { element, voices }] of measures.entries()) {
    const sign = voices.flat().find((placed) => isMeasureRepeat(placed.element))
    if (!sign) continue
    const count = Math.min(
      MOST_REPEATED,
      childNumber(sign.element, 'subtype') ?? 1,
    )
    // The sign stands in one measure of those it fills, which are numbered.
    const first = index + 1 - (childNumber(element, 'measureRepeatCount') ?? 1)
    for (let place = first; place < first + count; place += 1) {
      const repeated = measures[place - count]
      const filled = measures[place]
      if (repeated && filled) repeatNotes(repeated, filled)
    }
  }
}

function repeatNotes(from: TimedMeasure, to: TimedMeasure): void {
  const isRepeated = ({ element }: Placed) => REPEATED.includes(element.name)
  const others = to.voices.flat().filter((placed) => !isRepeated(placed))
  const notes = from.voices.map((voice) => voice.filter(isRepeated))
  to.voices = [[...others, ...(notes[0] ?? [])], ...notes.slice(1)]
}

export function measureEnd({ voices }: TimedMeasure): number {
  return voices
    .flat()
    .reduce((end, { tick, ticks }) => Math.max(end, tick + ticks), 0)
}

// The spans of one type that start in a staff, such as every `Ottava`.
export function spansOf(measures: TimedMeasure[], type: string): Span[] {
  return measures.flatMap(({ voices }, measure) =>
    voices.flat().flatMap(({ element, tick }) => {
      if (element.name !== 'Spanner') return []
      const line = child(element, type)
      const from = { measure, tick }
      const to = otherEnd(element, 'next', from)
      return line && to ? [{ element: line, from, to }] : []
    }),
  )
}

// Where a `Spanner` that stands at `here` goes on to, or comes from.
export function otherEnd(
  spanner: XmlElement,
  side: 'next' | 'prev',
  here: Point,
): Point | undefined {
  const location = child(child(spanner, side), 'location')
  if (!location) return undefined
  return {
    measure: here.measure + (childNumber(location, 'measures') ?? 0),
    tick: here.tick + fractionTicks(childText(location, 'fractions')),
  }
}

function timeVoice(voice: XmlElement): Placed[] {
  const placed: Placed[] = []
  const tuplets: Tuplet[] = []
  let tick = 0
  let graceNotes = 0
  for (const element of voice.children) {
    const tuplet = tuplets.at(-1)
    if (element.name === 'location') {
      tick += fractionTicks(childText(element, 'fractions'))
    } else if (element.name === 'Tuplet') {
      tuplets.push(readTuplet(element, tuplet))
    } else if (element.name === 'endTuplet') {
      tuplets.pop()
    } else if (isGrace(element)) {
      const value = valueOf(element)
      placed.push({ element, tick, ticks: 0, value, tuplet, grace: graceNotes })
      graceNotes += 1
    } else {
      const value = valueOf(element)
      const ticks = lengthOf(element, value, tuplet)
      placed.push({ element, tick, ticks, value, tuplet, grace: undefined })
      tick += ticks
      if (ticks > 0) graceNotes = 0
    }
  }
  return placed
}

function readTuplet(element: XmlElement, outer: Tuplet | undefined): Tuplet {
  const count = (name: string) => Math.max(1, childNumber(element, name) ?? 1)
  return {
    actual: count('actualNotes') * (outer?.actual ?? 1),
    normal: count('normalNotes') * (outer?.normal ?? 1),
  }
}

function valueOf(element: XmlElement): NoteValue | undefined {
  const type = childText(element, 'durationType')
  if (!type || type === 'measure') return undefined
  // The two notes of a tremolo each show the length of both, and have a
  // length of their own beside it.
  const own = valueLasting(fractionTicks(childText(element, 'duration')))
  if (own) return { type: own.base, dots: own.dots }
  const dots = childNumber(element, 'dots') ?? 0
  return { type, dots: Math.min(MOST_DOTS, Math.max(0, dots)) }
}

function lengthOf(
  element: XmlElement,
  value: NoteValue | undefined,
  tuplet: Tuplet | undefined,
): number {
  if (!value) return fractionTicks(childText(element, 'duration'))
  const { type, dots } = value
  const part = /^(\d+)(?:th|nd)$/.exec(type)?.[1]
  const quarters = part ? 4 / Number(part) : (QUARTERS[type] ?? 0)
  const dotted = quarters * (2 - 1 / 2 ** dots)
  const ratio = tuplet ? tuplet.normal / tuplet.actual : 1
  return dotted * ratio * TICKS_PER_QUARTER
}

// Ticks from a fraction of a whole note, such as "-5/12".
function fractionTicks(text: string | undefined): number {
  const [numerator, denominator] = (text ?? '').split('/').map(Number)
  const ticks = ((numerator ?? 0) * TICKS_PER_WHOLE) / (denominator ?? 1)
  return Number.isFinite(ticks) ? ticks : 0
}
