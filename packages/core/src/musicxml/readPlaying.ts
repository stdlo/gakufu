// Reads how a `note` element says it is played: where on a guitar's neck,
// with which fingers, and whether it is held.

import {
  fingersOf,
  PLUCKING_FINGERS,
  SIDES,
  type Event,
  type Note,
  type Side,
} from '../model.ts'
import type { MeasureReader } from './rawPart.ts'
import { childrenNamed, toNumber, type XmlElement } from './xml.ts'

// The technical marks read here.
export const READ_WITH_THE_NOTE = ['string', 'fret', 'fingering', 'pluck']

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
  for (const mark of marks.filter(({ name }) => name === 'fingering')) {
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
        'Finger changes, and fingerings that are no one finger of the hand',
        index,
      )
    } else {
      note.finger = finger
      const side = placementOf(mark)
      if (instrument === 'piano' && side) note.fingerSide = side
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
