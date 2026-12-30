// Reads how a `note` element says it is played: where on a guitar's neck,
// with which fingers, how its string is bent, and whether it is held.

import {
  BENT_BY,
  fingersOf,
  PLUCKING_FINGERS,
  SIDES,
  type Event,
  type Note,
  type Side,
} from '../model.ts'
import { isCircled } from './circledFinger.ts'
import type { MeasureReader } from './rawPart.ts'
import { elementName } from './report.ts'
import {
  child,
  childNumber,
  childrenNamed,
  toNumber,
  type XmlElement,
} from './xml.ts'

// The technical marks read here.
export const READ_WITH_THE_NOTE = [
  'string',
  'fret',
  'fingering',
  'pluck',
  'bend',
]

function technicalMarks(element: XmlElement): XmlElement[] {
  return childrenNamed(element, 'notations')
    .flatMap((notation) => childrenNamed(notation, 'technical'))
    .flatMap((technical) => technical.children)
}

export function readNeckPosition(element: XmlElement): {
  string: number | undefined
  fret: number | undefined
} {
  const marks = technicalMarks(element)
  const last = (name: string) =>
    marks
      .filter((mark) => mark.name === name)
      .map((mark) => toNumber(mark.text))
      .findLast((number) => number !== undefined)
  return { string: last('string'), fret: last('fret') }
}

// The side of the staff a mark is printed on, if the file says so.
function placementOf(mark: XmlElement): Side | undefined {
  return SIDES.find((side) => side === mark.attributes['placement'])
}

// The fingers a note is played with. A note has one finger here, so one
// to change to, or to use instead, is left out. A piano's finger and a
// guitar's plucking one keep the side the file prints them on until
// `assembleStaves` knows their own.
export function readFingers(
  { part, index }: MeasureReader,
  element: XmlElement,
  note: Note,
): void {
  const { reporter, instrument } = part
  const marks = technicalMarks(element)
  const fingers = fingersOf(instrument)
  const isFinger = ({ name }: XmlElement) =>
    name === 'fingering' || (name === 'string' && instrument === 'piano')
  for (const mark of marks.filter(isFinger)) {
    const finger = fingers.find((one) => String(one) === mark.text.trim())
    const isSecond =
      note.finger !== undefined ||
      mark.attributes['substitution'] === 'yes' ||
      mark.attributes['alternate'] === 'yes'
    if (fingers.length === 0) {
      reporter.dropped(
        'Fingerings on a part that is no piano’s or guitar’s',
        index,
      )
    } else if (finger === undefined || isSecond) {
      reporter.dropped(
        'Finger changes, and fingerings that name no one finger',
        index,
      )
    } else {
      note.finger = finger
      const side = placementOf(mark)
      if (instrument === 'piano') {
        if (side) note.fingerSide = side
        if (isCircled(element, mark)) note.fingerCircled = true
      }
    }
  }
  for (const mark of marks.filter(({ name }) => name === 'pluck')) {
    const pluck = PLUCKING_FINGERS.find((one) => one === mark.text.trim())
    if (instrument !== 'guitar') {
      reporter.dropped('Plucking fingers on a part that is no guitar’s', index)
    } else if (!pluck || note.pluck) {
      reporter.dropped(
        'Plucking fingers other than one of p, i, m, and a',
        index,
      )
    } else {
      note.pluck = pluck
      const side = placementOf(mark)
      if (side) note.pluckSide = side
    }
  }
}

// How a guitar's string is bent under a note: up, before the note is plucked,
// and back. A file has a bend for each, and one with more of them, or by other
// amounts, is read as near as the model has it.
export function readBend(
  { part, index }: MeasureReader,
  element: XmlElement,
  note: Note,
): void {
  const { reporter } = part
  const all = technicalMarks(element).filter(({ name }) => name === 'bend')
  const read = all.filter((bend) => !child(bend, 'with-bar'))
  // One with less than no half steps is a release too, but for a bend before
  // its note.
  const isRelease = (bend: XmlElement) =>
    child(bend, 'release') !== undefined ||
    (!child(bend, 'pre-bend') && (childNumber(bend, 'bend-alter') ?? 0) < 0)
  const up = read.find((bend) => !isRelease(bend))
  const alter = Math.abs(childNumber(up, 'bend-alter') ?? 0)
  if (!up || alter === 0 || part.instrument !== 'guitar') {
    if (all.length > 0) reporter.dropped(elementName('bend'), index, all.length)
    return
  }
  const [by] = BENT_BY.toSorted(
    (a, b) => Math.abs(a - alter) - Math.abs(b - alter),
  )
  if (by === undefined) return
  const released = read.some(isRelease)
  note.bend = {
    by,
    ...(child(up, 'pre-bend') && { before: true }),
    ...(released && { released: true }),
  }
  if (by !== alter) {
    reporter.changed('Bends by other amounts, now the nearest', index)
  }
  const others = all.length - (released ? 2 : 1)
  if (others > 0) {
    reporter.dropped('Bends after a note’s first, and those of a bar', index)
  }
}

// A fermata on a note, a chord, or a rest. It keeps the side the file
// prints it on until `assembleStaves` knows its voice's own. The model has
// the one sign, so an angled or a square one becomes it.
export function readFermata(
  { part, index }: MeasureReader,
  fermata: XmlElement,
  event: Event,
): void {
  const side = fermata.attributes['type'] === 'inverted' ? 'below' : 'above'
  if (event.fermata) {
    // The notes of a chord may each say the same fermata again.
    if (event.fermataSide !== side) {
      part.reporter.dropped('Second fermatas on one note', index)
    }
    return
  }
  event.fermata = true
  event.fermataSide = side
  const shape = fermata.text.trim()
  if (shape !== '' && shape !== 'normal') {
    part.reporter.changed('Fermatas of other shapes, now plain ones', index)
  }
}
